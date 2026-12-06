"""Auxiliary 3D mesh extraction pipeline for Modo Morfo — Roteiro 1.

Follows .agent/rules/neuro-rules.md and .agent/rules/atlas-invariants.md:
- Unified MNI152 2009c stereotactic space (CerebrA 2009c)
- Strict IJK -> RAS affine transformation without baking Three.js rotation
- Left (X < 0) / Right (X > 0) hemisphere split (+ _extract_midline_split_meshes on midline ROIs)
- Mandatory Taubin smoothing (n_iter=50, pass_band=0.05) + quadric decimation
- glTF node `extras` metadata + @gltf-transform/cli (dedup -> weld -> draco)
- NEVER modifies mental_health_atlas.glb or centroids.json
"""

from __future__ import annotations

import json
import os
import subprocess
import tempfile
from pathlib import Path
from typing import Any

import nibabel as nib
import numpy as np
import trimesh

import build_brain_glb as bbg
from atlas_fetcher import REPO_ROOT, inspect_cerebra
from list_labels import voxel_x_ras_grid

WEB_PUBLIC = REPO_ROOT / "web" / "public"
OUT_CENTROIDS = WEB_PUBLIC / "data" / "morpho_r1_centroids.json"
OUT_GLB = WEB_PUBLIC / "models" / "morpho_r1.glb"
RAW_GLB = WEB_PUBLIC / "models" / "_morpho_r1.raw.glb"

CEREBELLUM_LABELS = [46, 97, 39, 90, 50, 101, 2, 53, 20, 71]
BRAINSTEM_LABELS = [11, 62]
OPTIC_CHIASM_LABELS = [17, 68]

MORPHO_R1_SPECS: dict[str, dict[str, Any]] = {
    # 1. Cerebral Arterial Territories
    "terr_aca": {
        "name": "Território Cerebral da ACA",
        "atlas": "CerebrA",
        "kind": "cerebral_labels",
        "target_faces": 3200,
        "rh_labels": [38, 16, 15, 8, 30, 47, 31],
        "lh_labels": [89, 67, 66, 59, 81, 98, 82],
    },
    "terr_acm": {
        "name": "Território Cerebral da ACM",
        "atlas": "CerebrA",
        "kind": "cerebral_labels",
        "target_faces": 3200,
        "rh_labels": [1, 42, 7, 44, 22, 32, 35, 13, 51, 10, 9, 45, 28, 14, 23, 21, 49, 27],
        "lh_labels": [52, 93, 58, 95, 73, 83, 86, 64, 102, 61, 60, 96, 79, 65, 74, 72, 100, 78],
    },
    "terr_acp": {
        "name": "Território Cerebral da ACP",
        "atlas": "CerebrA",
        "kind": "cerebral_labels",
        "target_faces": 3200,
        "rh_labels": [43, 6, 12, 34, 24, 18, 36, 3, 33, 40, 48],
        "lh_labels": [94, 57, 63, 85, 75, 69, 87, 54, 84, 91, 99],
    },
    # 2. Brainstem Vascular Territories (Midline split)
    "terr_mesencefalo": {
        "name": "Território do Mesencéfalo (ACP e Topo da Basilar)",
        "atlas": "CerebrA",
        "kind": "brainstem_z",
        "target_faces": 1200,
        "z_min": -20.0,
        "z_max": None,
    },
    "terr_ponte": {
        "name": "Território da Ponte (Basilar, AICA e SCA)",
        "atlas": "CerebrA",
        "kind": "brainstem_z",
        "target_faces": 1200,
        "z_min": -44.0,
        "z_max": -20.0,
    },
    "terr_bulbo": {
        "name": "Território do Bulbo (Vertebral, Espinhal Ant. e PICA)",
        "atlas": "CerebrA",
        "kind": "brainstem_z",
        "target_faces": 1200,
        "z_min": None,
        "z_max": -44.0,
    },
    # 3. Cerebellar Vascular Territories (Midline split)
    "terr_cerebelo_sca": {
        "name": "Território Cerebelar Superior (ACS / SCA)",
        "atlas": "CerebrA",
        "kind": "cerebellum_yz",
        "target_faces": 1800,
        "rule": "sca",
    },
    "terr_cerebelo_aica": {
        "name": "Território Cerebelar Anteroinferior (AICA)",
        "atlas": "CerebrA",
        "kind": "cerebellum_yz",
        "target_faces": 1800,
        "rule": "aica",
    },
    "terr_cerebelo_pica": {
        "name": "Território Cerebelar Posteroinferior (PICA)",
        "atlas": "CerebrA",
        "kind": "cerebellum_yz",
        "target_faces": 1800,
        "rule": "pica",
    },
    # 4. Parasellar Landmark (Midline split)
    "optic_chiasm": {
        "name": "Quiasma e Tratos Ópticos",
        "atlas": "CerebrA",
        "kind": "optic_chiasm",
        "target_faces": 800,
    },
}


def _voxel_ras_yz_grids(img: nib.Nifti1Image) -> tuple[np.ndarray, np.ndarray]:
    nx, ny, nz = img.shape[:3]
    ii, jj, kk = np.meshgrid(
        np.arange(nx, dtype=np.float32),
        np.arange(ny, dtype=np.float32),
        np.arange(nz, dtype=np.float32),
        indexing="ij",
    )
    aff = img.affine
    y_ras = aff[1, 0] * ii + aff[1, 1] * jj + aff[1, 2] * kk + aff[1, 3]
    z_ras = aff[2, 0] * ii + aff[2, 1] * jj + aff[2, 2] * kk + aff[2, 3]
    return y_ras, z_ras


def _morpho_target_faces(sid: str) -> int:
    return int(MORPHO_R1_SPECS.get(sid, {}).get("target_faces", 1400))


def _find_local_gltf_transform() -> Path | None:
    local_bin = REPO_ROOT / "web" / "node_modules" / ".bin" / "gltf-transform.cmd"
    if local_bin.exists():
        return local_bin
    local_appdata = os.environ.get("LOCALAPPDATA")
    if local_appdata:
        npx_dir = Path(local_appdata) / "npm-cache" / "_npx"
        if npx_dir.exists():
            for match in npx_dir.glob("*/node_modules/.bin/gltf-transform.cmd"):
                return match
    return None


def _run_morpho_gltf_transform(args: list[str]) -> None:
    bin_path = _find_local_gltf_transform()
    if bin_path is not None:
        cmd = [str(bin_path), *args]
    else:
        cmd = ["npx.cmd", "--yes", "@gltf-transform/cli", *args]
    proc = subprocess.run(cmd, cwd=str(REPO_ROOT), capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        raise RuntimeError(
            f"@gltf-transform/cli {' '.join(args)} failed (code {proc.returncode}):\n"
            f"STDOUT:\n{proc.stdout}\nSTDERR:\n{proc.stderr}"
        )


def verify_morpho_glb(extras_by_node: dict[str, dict[str, str]]) -> None:
    final_json, _ = bbg._read_glb(OUT_GLB)
    extensions_used = final_json.get("extensionsUsed", [])
    nodes_by_name = {n.get("name"): n for n in final_json.get("nodes", []) if n.get("name") in extras_by_node}

    missing_extras = [
        name for name, expected in extras_by_node.items()
        if name not in nodes_by_name or nodes_by_name[name].get("extras") != expected
    ]
    if missing_extras:
        print(f"  [INFO] Re-attaching extras on {len(missing_extras)} nodes after gltf-transform...")
        bbg._inject_node_extras(OUT_GLB, extras_by_node)
        final_json, _ = bbg._read_glb(OUT_GLB)
        nodes_by_name = {n.get("name"): n for n in final_json.get("nodes", []) if n.get("name") in extras_by_node}

    assert "KHR_draco_mesh_compression" in extensions_used, f"Draco missing: {extensions_used}"
    assert len(nodes_by_name) == len(extras_by_node), (
        f"Expected {len(extras_by_node)} nodes, found {len(nodes_by_name)}"
    )
    for name, expected in extras_by_node.items():
        assert nodes_by_name[name].get("extras") == expected, f"Extras mismatch on {name}"

    centroids = json.loads(OUT_CENTROIDS.read_text(encoding="utf-8"))
    for sid, entry in centroids.items():
        assert entry["left"]["x"] < 0, f"Invalid left.x for {sid}: {entry['left']}"
        assert entry["right"]["x"] > 0, f"Invalid right.x for {sid}: {entry['right']}"

    if RAW_GLB.exists():
        RAW_GLB.unlink()

    final_mb = OUT_GLB.stat().st_size / (1024 * 1024)
    print(f"\n=== Morpho R1 GLB Build Complete ===")
    print(f"Output GLB     : {OUT_GLB}")
    print(f"Nodes verified : {len(nodes_by_name)} ({len(centroids)} structures x 2 hemispheres)")
    print(f"Final GLB size : {final_mb:.3f} MB")
    assert final_mb < 2.5, f"morpho_r1.glb exceeded 2.5 MB limit: {final_mb:.3f} MB"


def build_morpho_glb() -> None:
    # Parameterize target face counts on shared extractor without altering build_brain_glb.py
    orig_target_faces = bbg._target_faces
    bbg._target_faces = _morpho_target_faces
    bbg.SMALL_NUCLEI_IDS.add("optic_chiasm")

    try:
        cerebra = inspect_cerebra()
        cerebra_img = cerebra["img"]
        cerebra_data = np.asarray(cerebra_img.dataobj)
        cerebra_x = voxel_x_ras_grid(cerebra_img)
        cerebra_y, cerebra_z = _voxel_ras_yz_grids(cerebra_img)

        brainstem_mask = np.isin(cerebra_data, BRAINSTEM_LABELS)
        cerebellum_mask = np.isin(cerebra_data, CEREBELLUM_LABELS)
        chiasm_mask = np.isin(cerebra_data, OPTIC_CHIASM_LABELS)

        scene = trimesh.Scene()
        extras_by_node: dict[str, dict[str, str]] = {}
        centroids_out: dict[str, Any] = {}

        print("\n=== Extracting Morpho R1 Auxiliary Meshes (Taubin n_iter=50, pass_band=0.05) ===")
        for sid, spec in MORPHO_R1_SPECS.items():
            kind = spec["kind"]
            hemi_meshes: dict[str, trimesh.Trimesh] = {}
            hemi_centroids: dict[str, np.ndarray] = {}

            if kind == "cerebral_labels":
                for hemi, lbl_key, x_cond in [
                    ("left", "lh_labels", cerebra_x < 0),
                    ("right", "rh_labels", cerebra_x > 0),
                ]:
                    mask = np.isin(cerebra_data, spec[lbl_key]) & x_cond
                    tm, c_ras = bbg._extract_mesh_from_mask(mask, cerebra_img.affine, sid=sid, hemi=hemi)
                    hemi_meshes[hemi] = tm
                    hemi_centroids[hemi] = c_ras

            elif kind == "brainstem_z":
                mask = brainstem_mask.copy()
                if spec["z_min"] is not None:
                    mask &= cerebra_z >= spec["z_min"]
                if spec["z_max"] is not None:
                    mask &= cerebra_z < spec["z_max"]
                hemi_meshes, hemi_centroids = bbg._extract_midline_split_meshes(
                    mask, cerebra_img.affine, sid=sid
                )

            elif kind == "cerebellum_yz":
                rule = spec["rule"]
                if rule == "sca":
                    mask = cerebellum_mask & (cerebra_z >= -35.0)
                elif rule == "aica":
                    mask = cerebellum_mask & (cerebra_z < -35.0) & (cerebra_y >= -56.0)
                elif rule == "pica":
                    mask = cerebellum_mask & (cerebra_z < -35.0) & (cerebra_y < -56.0)
                else:
                    raise ValueError(f"Unknown cerebellum rule: {rule}")
                hemi_meshes, hemi_centroids = bbg._extract_midline_split_meshes(
                    mask, cerebra_img.affine, sid=sid
                )

            elif kind == "optic_chiasm":
                hemi_meshes, hemi_centroids = bbg._extract_midline_split_meshes(
                    chiasm_mask, cerebra_img.affine, sid=sid
                )

            else:
                raise ValueError(f"Unknown spec kind: {kind}")

            for hemi in ("left", "right"):
                node_name = f"{sid}_{hemi}"
                scene.add_geometry(hemi_meshes[hemi], node_name=node_name, geom_name=f"{node_name}_geom")
                extras_by_node[node_name] = {
                    "id": sid,
                    "name": spec["name"],
                    "atlas": spec["atlas"],
                    "hemisphere": hemi,
                }

            c_l = hemi_centroids["left"]
            c_r = hemi_centroids["right"]
            c_mid = 0.5 * (c_l + c_r)
            assert c_l[0] < 0 and c_r[0] > 0, f"Invalid lateralization for {sid}: L={c_l}, R={c_r}"

            centroids_out[sid] = {
                "id": sid,
                "name": spec["name"],
                "atlas": spec["atlas"],
                "left": {"x": round(float(c_l[0]), 2), "y": round(float(c_l[1]), 2), "z": round(float(c_l[2]), 2)},
                "right": {"x": round(float(c_r[0]), 2), "y": round(float(c_r[1]), 2), "z": round(float(c_r[2]), 2)},
                "center": {"x": round(float(c_mid[0]), 2), "y": round(float(c_mid[1]), 2), "z": round(float(c_mid[2]), 2)},
            }
            print(
                f"  {sid:<20} | faces L/R: "
                f"{len(hemi_meshes['left'].faces):>5}/{len(hemi_meshes['right'].faces):>5} | "
                f"L={centroids_out[sid]['left']} R={centroids_out[sid]['right']}"
            )

        OUT_CENTROIDS.parent.mkdir(parents=True, exist_ok=True)
        OUT_CENTROIDS.write_text(json.dumps(centroids_out, indent=2, ensure_ascii=False), encoding="utf-8")
        print(f"\nSaved centroids: {OUT_CENTROIDS} ({len(centroids_out)} structures)")

        OUT_GLB.parent.mkdir(parents=True, exist_ok=True)
        RAW_GLB.write_bytes(scene.export(file_type="glb", include_normals=True))
        bbg._inject_node_extras(RAW_GLB, extras_by_node)

        with tempfile.TemporaryDirectory() as tmpdir:
            tmp = Path(tmpdir)
            dedup_glb = tmp / "step1_dedup.glb"
            weld_glb = tmp / "step2_weld.glb"
            print("Running @gltf-transform/cli dedup -> weld -> draco ...")
            _run_morpho_gltf_transform(["dedup", str(RAW_GLB), str(dedup_glb)])
            _run_morpho_gltf_transform(["weld", str(dedup_glb), str(weld_glb)])
            _run_morpho_gltf_transform(["draco", str(weld_glb), str(OUT_GLB)])

        verify_morpho_glb(extras_by_node)
    finally:
        bbg._target_faces = orig_target_faces
        bbg.SMALL_NUCLEI_IDS.discard("optic_chiasm")


if __name__ == "__main__":
    build_morpho_glb()
