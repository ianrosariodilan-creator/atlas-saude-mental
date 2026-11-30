"""Selective 3D mesh extraction pipeline for the Mental Health 3D Neuroanatomical Atlas.

Follows .agent/rules/neuro-rules.md strictly:
- Unified MNI152 2009c stereotactic space (CerebrA 2009c + CIT168_MNI152NLin2009cAsym)
- Strict IJK -> RAS affine transformation without baking Three.js rotation into meshes
- CIT168 probabilistic threshold p > 0.25
- Left (X < 0) / Right (X > 0) hemisphere split
- Mandatory Taubin smoothing (n_iter=50, pass_band=0.05) + topology-preserving quadric decimation
- glTF node `extras` metadata + @gltf-transform/cli (dedup -> weld -> draco)
"""

from __future__ import annotations

import argparse
import json
import shutil
import struct
import subprocess
import tempfile
from pathlib import Path
from typing import Any

import nibabel as nib
import numpy as np
import pyvista as pv
import trimesh
from scipy import ndimage

from atlas_fetcher import REPO_ROOT, fetch_cit168, fetch_harvard_aan, inspect_cerebra
from list_labels import (
    PROBLEMS_MAP_PATH,
    STRUCTURE_SPECS,
    parse_cit168_channels,
    resolve_aan_labels,
    voxel_x_ras_grid,
)

WEB_PUBLIC = REPO_ROOT / "web" / "public"
OUT_CENTROIDS = WEB_PUBLIC / "data" / "centroids.json"
OUT_PROBLEMS_MAP = WEB_PUBLIC / "data" / "problems_map.json"
OUT_GLB = WEB_PUBLIC / "models" / "mental_health_atlas.glb"
RAW_GLB = WEB_PUBLIC / "models" / "_mental_health_atlas.raw.glb"
EXTRAS_CACHE = WEB_PUBLIC / "models" / "_extras_manifest.json"

SMALL_NUCLEI_IDS = {"stn", "snc", "snr", "vep", "vta", "exa", "hypothalamus", "raphe", "lc", "pag", "pituitary"}
LARGE_CORTICAL_IDS = {"dlpfc", "vmpfc", "ofc", "acc", "motor_sma", "insula", "hippocampus", "thalamus", "caudate", "putamen", "brainstem_ref", "lateral_ventricles"}


def _ball_struct(radius: int) -> np.ndarray:
    grid = np.ogrid[-radius : radius + 1, -radius : radius + 1, -radius : radius + 1]
    return (grid[0] ** 2 + grid[1] ** 2 + grid[2] ** 2) <= radius**2


def _target_faces(sid: str) -> int:
    if sid == "cortex_glass":
        return 20000
    if sid in LARGE_CORTICAL_IDS:
        return 2600
    if sid in SMALL_NUCLEI_IDS:
        return 750
    return 1400


def _upsample_subvolume_2x(subvol: np.ndarray, local_affine: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Interpolate a 3D scalar volume onto an exact 2x subgrid without shifting RAS coordinates."""
    nx, ny, nz = subvol.shape
    ii = np.arange(2 * nx, dtype=np.float32) * 0.5 - 0.25
    jj = np.arange(2 * ny, dtype=np.float32) * 0.5 - 0.25
    kk = np.arange(2 * nz, dtype=np.float32) * 0.5 - 0.25
    gi, gj, gk = np.meshgrid(ii, jj, kk, indexing="ij")
    upsampled = ndimage.map_coordinates(
        subvol.astype(np.float32),
        [gi, gj, gk],
        order=1,
        mode="constant",
        cval=0.0,
    )
    t_sub = np.array(
        [
            [0.5, 0.0, 0.0, -0.25],
            [0.0, 0.5, 0.0, -0.25],
            [0.0, 0.0, 0.5, -0.25],
            [0.0, 0.0, 0.0, 1.0],
        ],
        dtype=float,
    )
    return upsampled, local_affine @ t_sub


def _extract_midline_split_meshes(
    mask: np.ndarray,
    affine: np.ndarray,
    sid: str,
    scalar_field: np.ndarray | None = None,
    threshold: float = 0.5,
) -> tuple[dict[str, trimesh.Trimesh], dict[str, np.ndarray]]:
    """Split a midline-crossing ROI onto a 0.5mm subgrid straddling X=0 so L/R meet seamlessly."""
    coords = np.argwhere(mask)
    if coords.size == 0:
        raise ValueError(f"Empty voxel mask for {sid}")

    margin = 3
    mins = np.maximum(coords.min(axis=0) - margin, 0)
    maxs = np.minimum(coords.max(axis=0) + margin + 1, mask.shape)
    slices = tuple(slice(int(mins[d]), int(maxs[d])) for d in range(3))

    if scalar_field is not None:
        subvol = np.where(mask[slices], scalar_field[slices], 0.0).astype(np.float32)
        iso_level = threshold
    else:
        subvol = mask[slices].astype(np.float32)
        iso_level = 0.5

    t_crop = np.eye(4, dtype=float)
    t_crop[:3, 3] = mins.astype(float)
    local_affine = affine @ t_crop

    subvol_2x, affine_2x = _upsample_subvolume_2x(subvol, local_affine)
    nx, ny, nz = subvol_2x.shape
    ii, jj, kk = np.meshgrid(
        np.arange(nx, dtype=np.float32),
        np.arange(ny, dtype=np.float32),
        np.arange(nz, dtype=np.float32),
        indexing="ij",
    )
    x_2x = affine_2x[0, 0] * ii + affine_2x[0, 1] * jj + affine_2x[0, 2] * kk + affine_2x[0, 3]
    base_mask = subvol_2x > iso_level

    meshes: dict[str, trimesh.Trimesh] = {}
    centroids: dict[str, np.ndarray] = {}
    for hemi, x_cond in [("left", x_2x < 0), ("right", x_2x > 0)]:
        tm, c_ras = _extract_mesh_from_mask(
            base_mask & x_cond,
            affine_2x,
            sid=sid,
            hemi=hemi,
            scalar_field=subvol_2x,
            threshold=iso_level,
        )
        meshes[hemi] = tm
        centroids[hemi] = c_ras
    return meshes, centroids


def _extract_mesh_from_mask(
    mask: np.ndarray,
    affine: np.ndarray,
    sid: str,
    hemi: str,
    scalar_field: np.ndarray | None = None,
    threshold: float = 0.5,
) -> tuple[trimesh.Trimesh, np.ndarray]:
    """Extract a smoothed, decimated, outward-oriented Trimesh in RAS coordinates from a 3D ROI mask."""
    # Remove isolated 1-3 voxel noise specks while preserving genuine sub-components (e.g. DR+MnR, BNST+SLEA)
    labeled, n_comp = ndimage.label(mask)
    if n_comp > 1:
        comp_sizes = np.bincount(labeled.ravel())[1:]
        min_keep = max(4, int(0.015 * comp_sizes.max()))
        keep_ids = np.where(comp_sizes >= min_keep)[0] + 1
        if keep_ids.size > 0:
            mask = np.isin(labeled, keep_ids)

    coords = np.argwhere(mask)
    if coords.size == 0:
        raise ValueError(f"Empty voxel mask for {sid} ({hemi})")

    # Volumetric mask centroid in RAS coordinates (unbiased by triangle density)
    if scalar_field is not None:
        weights = np.clip(scalar_field[mask], 0.0, None)
        w_sum = float(weights.sum())
        if w_sum > 0:
            ijk_center = (coords * weights[:, None]).sum(axis=0) / w_sum
        else:
            ijk_center = coords.mean(axis=0)
    else:
        ijk_center = coords.mean(axis=0)
    mask_centroid_ras = nib.affines.apply_affine(affine, ijk_center)

    margin = 4 if sid == "cortex_glass" else 3
    mins = np.maximum(coords.min(axis=0) - margin, 0)
    maxs = np.minimum(coords.max(axis=0) + margin + 1, mask.shape)
    slices = tuple(slice(int(mins[d]), int(maxs[d])) for d in range(3))

    if scalar_field is not None:
        # Keep only masked voxels inside the cropped region so contralateral voxels stay zero
        sub_mask = mask[slices]
        subvol = np.where(sub_mask, scalar_field[slices], 0.0).astype(np.float32)
        iso_level = threshold
    else:
        subvol = mask[slices].astype(np.float32)
        iso_level = 0.5

    # Pad with 2 zero voxels on every face to guarantee watertight closed surfaces
    pad = 2
    subvol = np.pad(subvol, pad_width=pad, mode="constant", constant_values=0.0)
    shift = mins.astype(float) - float(pad)
    t_crop = np.eye(4, dtype=float)
    t_crop[:3, 3] = shift
    local_affine = affine @ t_crop

    if sid == "cortex_glass":
        bin_sub = subvol > 0.5
        bin_sub = ndimage.binary_closing(bin_sub, structure=_ball_struct(3))
        bin_sub = ndimage.binary_fill_holes(bin_sub)
        subvol = bin_sub.astype(np.float32)
        iso_level = 0.5
    elif int(np.sum(mask)) < 180 or sid in SMALL_NUCLEI_IDS:
        # Upsample 2x for smooth geometry on small subcortical nuclei
        subvol, local_affine = _upsample_subvolume_2x(subvol, local_affine)

    grid = pv.ImageData(dimensions=subvol.shape, spacing=(1.0, 1.0, 1.0), origin=(0.0, 0.0, 0.0))
    grid.point_data["values"] = subvol.ravel(order="F")
    mesh = grid.contour([iso_level], scalars="values")
    if mesh.n_cells == 0 or mesh.n_points == 0:
        raise ValueError(f"Marching cubes produced empty mesh for {sid} ({hemi})")

    if sid == "cortex_glass":
        mesh = mesh.extract_largest()

    # Apply exact IJK -> RAS 4x4 affine (NO Three.js rotation baked here)
    mesh.points = nib.affines.apply_affine(local_affine, mesh.points)

    # Ensure positive Jacobian orientation before smoothing
    if np.linalg.det(local_affine[:3, :3]) < 0:
        mesh = mesh.flip_faces()

    # Mandatory Taubin smoothing (n_iter=50, pass_band=0.05) — NEVER Laplacian smooth()
    mesh = mesh.smooth_taubin(n_iter=50, pass_band=0.05)
    mesh = mesh.triangulate()

    target = _target_faces(sid)
    n_faces = mesh.n_cells
    if n_faces > target and n_faces > 500:
        reduction = min(0.92, max(0.0, 1.0 - (target / float(n_faces))))
        if reduction > 0.05:
            try:
                dec = mesh.decimate_pro(reduction, preserve_topology=True)
                if dec.n_cells >= min(300, target // 2):
                    mesh = dec.triangulate()
            except Exception as exc:
                print(f"  [WARN] decimate_pro skipped for {sid}_{hemi}: {exc}")

    mesh = mesh.compute_normals(cell_normals=False, point_normals=True, auto_orient_normals=True)

    faces_raw = mesh.faces.reshape(-1, 4)
    if not np.all(faces_raw[:, 0] == 3):
        raise RuntimeError(f"Non-triangular faces detected for {sid}_{hemi}")
    faces = faces_raw[:, 1:4].astype(np.int64)
    vertices = np.asarray(mesh.points, dtype=np.float64)

    tm = trimesh.Trimesh(vertices=vertices, faces=faces, process=False)
    # Enforce outward winding via signed volume on closed meshes (without requiring optional networkx)
    if tm.is_volume and tm.volume < 0:
        tm.invert()
    _ = tm.vertex_normals

    if tm.is_volume and abs(float(tm.volume)) > 1e-3 and np.all(np.isfinite(tm.center_mass)):
        centroid = np.asarray(tm.center_mass, dtype=np.float64)
    else:
        centroid = np.asarray(mask_centroid_ras, dtype=np.float64)

    return tm, centroid


def _build_anchor_mesh(
    sid: str,
    spec: dict[str, Any],
    hemi: str,
) -> tuple[trimesh.Trimesh, np.ndarray]:
    """Generate an MNI152 2009c stereotactic anchor mesh on a 0.5mm local RAS grid."""
    anchor = spec["fallback_anchor"]
    radii = np.array(anchor["radii_mm"], dtype=np.float32)

    if anchor["midline"]:
        center = np.array(anchor["centers_ras"]["center"], dtype=np.float32)
    else:
        center = np.array(anchor["centers_ras"][hemi], dtype=np.float32)

    step = 0.5
    pad_mm = 3.0
    # Build grid whose voxel centers straddle X=0 cleanly at ±0.25mm so left (X<0) and right (X>0) meet seamlessly
    x_min = np.floor((center[0] - radii[0] - pad_mm) / step) * step + 0.25
    x_max = np.ceil((center[0] + radii[0] + pad_mm) / step) * step - 0.25
    y_min = np.floor((center[1] - radii[1] - pad_mm) / step) * step
    y_max = np.ceil((center[1] + radii[1] + pad_mm) / step) * step
    z_min = np.floor((center[2] - radii[2] - pad_mm) / step) * step
    z_max = np.ceil((center[2] + radii[2] + pad_mm) / step) * step

    xs = np.arange(x_min, x_max + step * 0.5, step, dtype=np.float32)
    ys = np.arange(y_min, y_max + step * 0.5, step, dtype=np.float32)
    zs = np.arange(z_min, z_max + step * 0.5, step, dtype=np.float32)

    gx, gy, gz = np.meshgrid(xs, ys, zs, indexing="ij")
    ellipsoid = (((gx - center[0]) / radii[0]) ** 2 + ((gy - center[1]) / radii[1]) ** 2 + ((gz - center[2]) / radii[2]) ** 2) <= 1.0
    if hemi == "left":
        mask = ellipsoid & (gx < 0.0)
    else:
        mask = ellipsoid & (gx > 0.0)

    local_affine = np.array(
        [
            [step, 0.0, 0.0, float(x_min)],
            [0.0, step, 0.0, float(y_min)],
            [0.0, 0.0, step, float(z_min)],
            [0.0, 0.0, 0.0, 1.0],
        ],
        dtype=float,
    )
    return _extract_mesh_from_mask(mask, local_affine, sid=sid, hemi=hemi)


def _read_glb(path: Path) -> tuple[dict[str, Any], bytes | None]:
    raw = path.read_bytes()
    magic, version, length = struct.unpack("<III", raw[:12])
    if magic != 0x46546C67 or version != 2:
        raise ValueError(f"Invalid GLB header in {path}")
    offset = 12
    json_data: dict[str, Any] | None = None
    bin_chunk: bytes | None = None
    while offset < len(raw):
        chunk_len, chunk_type = struct.unpack("<II", raw[offset : offset + 8])
        chunk_body = raw[offset + 8 : offset + 8 + chunk_len]
        if chunk_type == 0x4E4F534A:  # JSON
            json_data = json.loads(chunk_body.decode("utf-8").rstrip(" \x00"))
        elif chunk_type == 0x004E4942:  # BIN
            bin_chunk = chunk_body
        offset += 8 + chunk_len
    if json_data is None:
        raise ValueError(f"Missing JSON chunk in {path}")
    return json_data, bin_chunk


def _write_glb(path: Path, json_data: dict[str, Any], bin_chunk: bytes | None) -> None:
    json_bytes = json.dumps(json_data, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    json_pad = (4 - (len(json_bytes) % 4)) % 4
    json_bytes += b" " * json_pad

    chunks = [struct.pack("<II", len(json_bytes), 0x4E4F534A) + json_bytes]
    if bin_chunk is not None:
        bin_pad = (4 - (len(bin_chunk) % 4)) % 4
        bin_bytes = bin_chunk + (b"\x00" * bin_pad)
        chunks.append(struct.pack("<II", len(bin_bytes), 0x004E4942) + bin_bytes)

    body = b"".join(chunks)
    header = struct.pack("<III", 0x46546C67, 2, 12 + len(body))
    path.write_bytes(header + body)


def _inject_node_extras(glb_path: Path, extras_by_node_name: dict[str, dict[str, str]]) -> None:
    json_data, bin_chunk = _read_glb(glb_path)
    meshes = json_data.get("meshes", [])
    for node in json_data.get("nodes", []):
        name = node.get("name", "")
        if name in extras_by_node_name:
            meta = extras_by_node_name[name]
            node["extras"] = meta
            if "mesh" in node and 0 <= node["mesh"] < len(meshes):
                meshes[node["mesh"]]["extras"] = meta
    _write_glb(glb_path, json_data, bin_chunk)


def _run_gltf_transform(args: list[str]) -> None:
    cmd = ["npx.cmd", "--yes", "@gltf-transform/cli", *args]
    proc = subprocess.run(cmd, cwd=str(REPO_ROOT), capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        raise RuntimeError(
            f"@gltf-transform/cli {' '.join(args)} failed (code {proc.returncode}):\n"
            f"STDOUT:\n{proc.stdout}\nSTDERR:\n{proc.stderr}"
        )


def _verify_alignment_cerebra_vs_cit168(
    cerebra_data: np.ndarray,
    cerebra_affine: np.ndarray,
    cerebra_x: np.ndarray,
    cit_data: np.ndarray,
    cit_affine: np.ndarray,
    cit_x: np.ndarray,
    cit_channels: dict[str, int],
) -> None:
    """Verify MNI152 2009c alignment via affine/grid equality and Caudate/Putamen/Accumbens RAS centroids."""
    assert cerebra_data.shape == cit_data.shape[:3], (
        f"Grid shape mismatch: CerebrA {cerebra_data.shape} vs CIT168 {cit_data.shape[:3]}"
    )
    assert np.allclose(cerebra_affine, cit_affine, atol=1e-3), (
        f"Affine mismatch between CerebrA and CIT168:\n{cerebra_affine}\nvs\n{cit_affine}"
    )

    checks = [
        ("caudate", "Ca", 100, 49, 3.5),
        ("putamen", "Pu", 72, 21, 3.5),
        ("accumbens", "NAC", 55, 4, 5.0),
    ]
    print("\n=== MNI152 2009c Alignment Verification (CerebrA vs CIT168) ===")
    max_dist = 0.0
    for name, ch, lh_lbl, rh_lbl, limit_mm in checks:
        cit_prob = cit_data[..., cit_channels[ch]] > 0.25
        for hemi, lbl, x_cond_c, x_cond_p in [
            ("left", lh_lbl, cerebra_x < 0, cit_x < 0),
            ("right", rh_lbl, cerebra_x > 0, cit_x > 0),
        ]:
            c_ijk = np.argwhere((cerebra_data == lbl) & x_cond_c).mean(axis=0)
            p_ijk = np.argwhere(cit_prob & x_cond_p).mean(axis=0)
            c_ras = nib.affines.apply_affine(cerebra_affine, c_ijk)
            p_ras = nib.affines.apply_affine(cit_affine, p_ijk)
            dist = float(np.linalg.norm(c_ras - p_ras))
            max_dist = max(max_dist, dist)
            print(
                f"  {name:<10} {hemi:<5}: CerebrA={np.round(c_ras, 2).tolist()} "
                f"CIT168={np.round(p_ras, 2).tolist()} | dist={dist:.2f} mm (limit {limit_mm:.1f} mm)"
            )
            if dist > limit_mm:
                raise RuntimeError(
                    f"Space mismatch suspected for {name} ({hemi}): {dist:.2f} mm > {limit_mm:.1f} mm"
                )
    print(f"Alignment verified: identical MNI152 2009c grid/affine; max centroid delta = {max_dist:.2f} mm.")


def verify_final_glb(extras_by_node: dict[str, dict[str, str]] | None = None) -> None:
    """Verify Draco compression, node count, and glTF node extras on the final GLB."""
    if extras_by_node is None:
        if not EXTRAS_CACHE.exists():
            raise FileNotFoundError(f"Extras manifest not found at {EXTRAS_CACHE}")
        extras_by_node = json.loads(EXTRAS_CACHE.read_text(encoding="utf-8"))

    final_json, _ = _read_glb(OUT_GLB)
    extensions_used = final_json.get("extensionsUsed", [])
    nodes_by_name = {n.get("name"): n for n in final_json.get("nodes", []) if n.get("name") in extras_by_node}

    missing_extras = [
        name for name, expected in extras_by_node.items()
        if name not in nodes_by_name or nodes_by_name[name].get("extras") != expected
    ]
    if missing_extras:
        print(f"  [INFO] Re-attaching extras on {len(missing_extras)} nodes after gltf-transform...")
        _inject_node_extras(OUT_GLB, extras_by_node)
        final_json, _ = _read_glb(OUT_GLB)
        nodes_by_name = {n.get("name"): n for n in final_json.get("nodes", []) if n.get("name") in extras_by_node}

    assert "KHR_draco_mesh_compression" in extensions_used, (
        f"Draco extension missing! extensionsUsed={extensions_used}"
    )
    for mesh_idx, mesh_obj in enumerate(final_json.get("meshes", [])):
        for prim_idx, prim in enumerate(mesh_obj.get("primitives", [])):
            attrs = prim.get("attributes", {})
            assert "POSITION" in attrs and "NORMAL" in attrs, (
                f"Mesh {mesh_idx} primitive {prim_idx} missing POSITION or NORMAL: {attrs}"
            )
    assert len(nodes_by_name) == len(extras_by_node), (
        f"Expected {len(extras_by_node)} mesh nodes, found {len(nodes_by_name)}"
    )
    for name, expected in extras_by_node.items():
        assert nodes_by_name[name].get("extras") == expected, (
            f"Extras mismatch on {name}: {nodes_by_name[name].get('extras')}"
        )

    centroids = json.loads(OUT_CENTROIDS.read_text(encoding="utf-8"))
    for sid, entry in centroids.items():
        assert entry["left"]["x"] < 0, f"Expected left.x < 0 for {sid}, got {entry['left']}"
        assert entry["right"]["x"] > 0, f"Expected right.x > 0 for {sid}, got {entry['right']}"

    # Clean up temporary intermediate artifacts if present
    for tmp_file in (RAW_GLB, EXTRAS_CACHE, OUT_GLB.parent / "_step1_dedup.glb", OUT_GLB.parent / "_step2_weld.glb"):
        if tmp_file.exists():
            tmp_file.unlink()

    final_bytes = OUT_GLB.stat().st_size
    final_mb = final_bytes / (1024 * 1024)
    print("\n=== Phase 1 Build Complete ===")
    print(f"Output GLB      : {OUT_GLB}")
    print(f"Nodes verified  : {len(nodes_by_name)} ({len(centroids)} structures x 2 hemispheres)")
    print(f"Extensions      : {extensions_used}")
    print(f"Final GLB size  : {final_mb:.3f} MB ({final_bytes:,} bytes)")


def build_all(raw_only: bool = False) -> None:
    cerebra = inspect_cerebra()
    cit = fetch_cit168()
    aan_manifest = fetch_harvard_aan()
    aan_info = resolve_aan_labels(aan_manifest)

    cerebra_img = cerebra["img"]
    cerebra_data = np.asarray(cerebra_img.dataobj)
    cerebra_x = voxel_x_ras_grid(cerebra_img)

    cit_img = nib.load(cit["prob_nii"])
    cit_data = cit_img.get_fdata(dtype=np.float32)
    cit_x = voxel_x_ras_grid(cit_img)
    cit_channels = parse_cit168_channels(cit, cit_data.shape[3])

    _verify_alignment_cerebra_vs_cit168(
        cerebra_data,
        cerebra_img.affine,
        cerebra_x,
        cit_data,
        cit_img.affine,
        cit_x,
        cit_channels,
    )

    scene = trimesh.Scene()
    extras_by_node: dict[str, dict[str, str]] = {}
    centroids_out: dict[str, Any] = {}

    print("\n=== Extracting 3D Meshes (Taubin n_iter=50, pass_band=0.05) ===")
    for sid, spec in STRUCTURE_SPECS.items():
        src = spec["source"]
        actual_atlas = spec["atlas"]
        hemi_meshes: dict[str, trimesh.Trimesh] = {}
        hemi_centroids: dict[str, np.ndarray] = {}

        if src == "cerebra_shell":
            not_excluded = ~np.isin(cerebra_data, list(spec["exclude_labels"]))
            lh_mask = (cerebra_data >= 52) & (cerebra_data <= 102) & not_excluded & (cerebra_x < 0)
            rh_mask = (cerebra_data >= 1) & (cerebra_data <= 51) & not_excluded & (cerebra_x > 0)
            for hemi, h_mask in [("left", lh_mask), ("right", rh_mask)]:
                tm, c_ras = _extract_mesh_from_mask(h_mask, cerebra_img.affine, sid=sid, hemi=hemi)
                hemi_meshes[hemi] = tm
                hemi_centroids[hemi] = c_ras

        elif src == "cerebra":
            if sid in ("brainstem_ref", "third_ventricle", "fourth_ventricle"):
                mask = np.isin(cerebra_data, spec["lh_labels"] + spec["rh_labels"])
                hemi_meshes, hemi_centroids = _extract_midline_split_meshes(
                    mask, cerebra_img.affine, sid=sid
                )
            else:
                for hemi, lbl_key, x_cond in [
                    ("left", "lh_labels", cerebra_x < 0),
                    ("right", "rh_labels", cerebra_x > 0),
                ]:
                    mask = np.isin(cerebra_data, spec[lbl_key]) & x_cond
                    tm, c_ras = _extract_mesh_from_mask(mask, cerebra_img.affine, sid=sid, hemi=hemi)
                    hemi_meshes[hemi] = tm
                    hemi_centroids[hemi] = c_ras

        elif src == "cit168":
            prob = np.zeros(cit_data.shape[:3], dtype=np.float32)
            for ch in spec["channels"]:
                prob += cit_data[..., cit_channels[ch]]
            mask = prob > 0.25
            for hemi, x_cond in [("left", cit_x < 0), ("right", cit_x > 0)]:
                hemi_mask = mask & x_cond
                if int(np.sum(hemi_mask)) >= 4:
                    tm, c_ras = _extract_mesh_from_mask(
                        hemi_mask,
                        cit_img.affine,
                        sid=sid,
                        hemi=hemi,
                        scalar_field=prob,
                        threshold=0.25,
                    )
                    hemi_meshes[hemi] = tm
                    hemi_centroids[hemi] = c_ras
                elif "fallback_anchor" in spec:
                    actual_atlas = "MNI152_2009c"
                    tm, c_ras = _build_anchor_mesh(sid, spec, hemi)
                    hemi_meshes[hemi] = tm
                    hemi_centroids[hemi] = c_ras
                else:
                    raise RuntimeError(f"CIT168 structure {sid} ({hemi}) has insufficient voxels (<4).")

        elif src == "aan_or_anchor":
            roi = aan_info["rois"].get(sid)
            used_aan = False
            if roi:
                try:
                    # Combine ROI files if multiple
                    a_img = nib.load(str(roi["nii_paths"][0]))
                    a_dat = np.asarray(a_img.dataobj)
                    if a_dat.ndim == 4:
                        a_dat = a_dat[..., 0]
                    a_x = voxel_x_ras_grid(a_img)
                    if roi["label_indices"] is not None:
                        m = np.isin(a_dat, roi["label_indices"])
                    else:
                        m = a_dat > (0.25 if a_dat.max() <= 1.0 else 0.0)
                    for np_extra in roi["nii_paths"][1:]:
                        ex_img = nib.load(str(np_extra))
                        ex_dat = np.asarray(ex_img.dataobj)
                        if ex_dat.ndim == 4:
                            ex_dat = ex_dat[..., 0]
                        if ex_dat.shape == m.shape:
                            m = m | (ex_dat > (0.25 if ex_dat.max() <= 1.0 else 0.0))

                    lh_count = int(np.sum(m & (a_x <= 0)))
                    rh_count = int(np.sum(m & (a_x >= 0)))
                    if lh_count >= 4 and rh_count >= 4:
                        if sid in ("raphe", "pag"):
                            hemi_meshes, hemi_centroids = _extract_midline_split_meshes(
                                m, a_img.affine, sid=sid
                            )
                        else:
                            for hemi, x_cond in [("left", a_x < 0), ("right", a_x > 0)]:
                                tm, c_ras = _extract_mesh_from_mask(m & x_cond, a_img.affine, sid=sid, hemi=hemi)
                                hemi_meshes[hemi] = tm
                                hemi_centroids[hemi] = c_ras
                        used_aan = True
                except Exception as exc:
                    print(f"  [WARN] Harvard AAN extraction failed for {sid}: {exc}")

            if not used_aan:
                actual_atlas = "MNI152_2009c"
                for hemi in ("left", "right"):
                    tm, c_ras = _build_anchor_mesh(sid, spec, hemi)
                    hemi_meshes[hemi] = tm
                    hemi_centroids[hemi] = c_ras

        else:  # anchor
            actual_atlas = "MNI152_2009c"
            for hemi in ("left", "right"):
                tm, c_ras = _build_anchor_mesh(sid, spec, hemi)
                hemi_meshes[hemi] = tm
                hemi_centroids[hemi] = c_ras

        # Add both hemispheres to scene and record centroids + extras
        for hemi in ("left", "right"):
            node_name = f"{sid}_{hemi}"
            tm = hemi_meshes[hemi]
            scene.add_geometry(tm, node_name=node_name, geom_name=f"{node_name}_geom")
            extras_by_node[node_name] = {
                "id": sid,
                "name": spec["name"],
                "atlas": actual_atlas,
                "hemisphere": hemi,
            }

        c_l = hemi_centroids["left"]
        c_r = hemi_centroids["right"]
        c_mid = 0.5 * (c_l + c_r)
        assert c_l[0] < 0 and c_r[0] > 0, f"Invalid lateralization for {sid}: L={c_l}, R={c_r}"

        centroids_out[sid] = {
            "id": sid,
            "name": spec["name"],
            "atlas": actual_atlas,
            "left": {"x": round(float(c_l[0]), 2), "y": round(float(c_l[1]), 2), "z": round(float(c_l[2]), 2)},
            "right": {"x": round(float(c_r[0]), 2), "y": round(float(c_r[1]), 2), "z": round(float(c_r[2]), 2)},
            "center": {"x": round(float(c_mid[0]), 2), "y": round(float(c_mid[1]), 2), "z": round(float(c_mid[2]), 2)},
        }
        print(
            f"  {sid:<15} [{actual_atlas:<12}] | faces L/R: "
            f"{len(hemi_meshes['left'].faces):>5}/{len(hemi_meshes['right'].faces):>5} | "
            f"L={centroids_out[sid]['left']} R={centroids_out[sid]['right']}"
        )

    # Save centroids.json and copy problems_map.json
    OUT_CENTROIDS.parent.mkdir(parents=True, exist_ok=True)
    OUT_CENTROIDS.write_text(json.dumps(centroids_out, indent=2, ensure_ascii=False), encoding="utf-8")
    shutil.copy2(PROBLEMS_MAP_PATH, OUT_PROBLEMS_MAP)
    print(f"\nSaved centroids : {OUT_CENTROIDS} ({len(centroids_out)} structures)")
    print(f"Copied map      : {OUT_PROBLEMS_MAP}")

    # Export raw GLB, inject node extras, and run @gltf-transform/cli: dedup -> weld -> draco
    OUT_GLB.parent.mkdir(parents=True, exist_ok=True)
    RAW_GLB.write_bytes(scene.export(file_type="glb", include_normals=True))
    _inject_node_extras(RAW_GLB, extras_by_node)
    EXTRAS_CACHE.write_text(json.dumps(extras_by_node, indent=2, ensure_ascii=False), encoding="utf-8")
    raw_mb = RAW_GLB.stat().st_size / (1024 * 1024)
    print(f"\nRaw GLB saved   : {RAW_GLB} ({raw_mb:.3f} MB)")

    if raw_only:
        return

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        dedup_glb = tmp / "step1_dedup.glb"
        weld_glb = tmp / "step2_weld.glb"

        print("Running @gltf-transform/cli dedup -> weld -> draco ...")
        _run_gltf_transform(["dedup", str(RAW_GLB), str(dedup_glb)])
        _run_gltf_transform(["weld", str(dedup_glb), str(weld_glb)])
        _run_gltf_transform(["draco", str(weld_glb), str(OUT_GLB)])

    verify_final_glb(extras_by_node)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Build 3D Mental Health Atlas GLB.")
    parser.add_argument("--raw-only", action="store_true", help="Extract meshes and export raw GLB + JSONs only.")
    parser.add_argument("--verify-only", action="store_true", help="Verify final Draco GLB and clean intermediates.")
    args = parser.parse_args()
    if args.verify_only:
        verify_final_glb()
    else:
        build_all(raw_only=args.raw_only)
