"""Auxiliary 3D mesh extraction pipeline for Modo Morfo — Roteiro 5.

Follows .agent/rules/neuro-rules.md and .agent/rules/atlas-invariants.md:
- Unified MNI152 2009c stereotactic space (ICBM152 2009 WM + CerebrA 2009c)
- Strict IJK -> RAS affine transformation without baking Three.js rotation
- Left (X < 0) / Right (X > 0) hemisphere split (+ _extract_midline_split_meshes on midline ROI)
- Mandatory Taubin smoothing (n_iter=50, pass_band=0.05) + quadric decimation
- glTF node `extras` metadata + @gltf-transform/cli (dedup -> weld -> draco)
- NEVER modifies mental_health_atlas.glb, centroids.json, or morpho_r{1,2,3,4}.glb
"""

from __future__ import annotations

import json
import tempfile
from pathlib import Path
from typing import Any

import nibabel as nib
import numpy as np
import trimesh
from scipy.ndimage import label

import build_brain_glb as bbg
import build_morpho_glb as r1_glb
from atlas_fetcher import DATA_RAW, REPO_ROOT, inspect_cerebra
from list_labels import voxel_x_ras_grid

WEB_PUBLIC = REPO_ROOT / "web" / "public"
OUT_CENTROIDS = WEB_PUBLIC / "data" / "morpho_r5_centroids.json"
OUT_GLB = WEB_PUBLIC / "models" / "morpho_r5.glb"
RAW_GLB = WEB_PUBLIC / "models" / "_morpho_r5.raw.glb"

ICBM_WM_PATH = (
    DATA_RAW
    / "icbm152_2009"
    / "icbm152_2009"
    / "mni_icbm152_nlin_sym_09a"
    / "mni_icbm152_wm_tal_nlin_sym_09a.nii.gz"
)

MORPHO_R5_SPECS: dict[str, dict[str, Any]] = {
    "r5_cc_genu": {
        "name": "Joelho do Corpo Caloso (gcc)",
        "atlas": "ICBM152_2009_WM",
        "kind": "icbm_cc_genu",
        "target_faces": 1400,
    },
    "r5_pcc_precuneus": {
        "name": "Cíngulo Posterior e Pré-cúneo (Rede DMN)",
        "atlas": "CerebrA",
        "kind": "cerebral_labels",
        "target_faces": 2200,
        "rh_labels": [47, 31],
        "lh_labels": [98, 82],
    },
}


def _morpho_r5_target_faces(sid: str) -> int:
    return int(MORPHO_R5_SPECS.get(sid, {}).get("target_faces", 1400))


def verify_morpho_r5_glb(extras_by_node: dict[str, dict[str, str]]) -> None:
    final_json, _ = bbg._read_glb(OUT_GLB)
    extensions_used = final_json.get("extensionsUsed", [])
    nodes_by_name = {
        n.get("name"): n for n in final_json.get("nodes", []) if n.get("name") in extras_by_node
    }

    missing_extras = [
        name
        for name, expected in extras_by_node.items()
        if name not in nodes_by_name or nodes_by_name[name].get("extras") != expected
    ]
    if missing_extras:
        print(f"  [INFO] Re-attaching extras on {len(missing_extras)} nodes after gltf-transform...")
        bbg._inject_node_extras(OUT_GLB, extras_by_node)
        final_json, _ = bbg._read_glb(OUT_GLB)
        nodes_by_name = {
            n.get("name"): n for n in final_json.get("nodes", []) if n.get("name") in extras_by_node
        }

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
    print("\n=== Morpho R5 GLB Build Complete ===")
    print(f"Output GLB     : {OUT_GLB}")
    print(f"Nodes verified : {len(nodes_by_name)} ({len(centroids)} structures x 2 hemispheres)")
    print(f"Final GLB size : {final_mb:.3f} MB")
    assert final_mb < 1.0, f"morpho_r5.glb exceeded 1.0 MB limit: {final_mb:.3f} MB"


def build_morpho_r5_glb() -> None:
    if not ICBM_WM_PATH.exists():
        raise FileNotFoundError(f"ICBM152 2009 WM NIfTI not found at {ICBM_WM_PATH}")

    orig_target_faces = bbg._target_faces
    bbg._target_faces = _morpho_r5_target_faces
    bbg.SMALL_NUCLEI_IDS.add("r5_cc_genu")

    try:
        cerebra = inspect_cerebra()
        cerebra_img = cerebra["img"]
        cerebra_data = np.asarray(cerebra_img.dataobj)
        cerebra_x = voxel_x_ras_grid(cerebra_img)

        wm_img = nib.load(str(ICBM_WM_PATH))
        wm_data = np.asarray(wm_img.dataobj)
        wx = voxel_x_ras_grid(wm_img)
        wy, wz = r1_glb._voxel_ras_yz_grids(wm_img)

        scene = trimesh.Scene()
        extras_by_node: dict[str, dict[str, str]] = {}
        centroids_out: dict[str, Any] = {}

        print("\n=== Extracting Morpho R5 Meshes (Taubin n_iter=50, pass_band=0.05) ===")
        for sid, spec in MORPHO_R5_SPECS.items():
            kind = spec["kind"]
            hemi_meshes: dict[str, trimesh.Trimesh] = {}
            hemi_centroids: dict[str, np.ndarray] = {}

            if kind == "icbm_cc_genu":
                raw_mask = (
                    (wm_data > 0.78)
                    & (np.abs(wx) <= 16.0)
                    & (wy >= 12.0)
                    & (wy <= 36.0)
                    & (wz >= -6.0)
                    & (wz <= 24.0)
                )
                lbl, num_comp = label(raw_mask)
                assert num_comp > 0, "No connected component found for r5_cc_genu"
                sizes = [(int((lbl == i).sum()), i) for i in range(1, num_comp + 1)]
                sizes.sort(reverse=True)
                top_mask = lbl == sizes[0][1]
                hemi_meshes, hemi_centroids = bbg._extract_midline_split_meshes(
                    top_mask, wm_img.affine, sid=sid
                )
            elif kind == "cerebral_labels":
                for hemi, lbl_key, x_cond in [
                    ("left", "lh_labels", cerebra_x < 0),
                    ("right", "rh_labels", cerebra_x > 0),
                ]:
                    mask = np.isin(cerebra_data, spec[lbl_key]) & x_cond
                    tm, c_ras = bbg._extract_mesh_from_mask(mask, cerebra_img.affine, sid=sid, hemi=hemi)
                    hemi_meshes[hemi] = tm
                    hemi_centroids[hemi] = c_ras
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
                f"  {sid:<18} | faces L/R: "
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
            r1_glb._run_morpho_gltf_transform(["dedup", str(RAW_GLB), str(dedup_glb)])
            r1_glb._run_morpho_gltf_transform(["weld", str(dedup_glb), str(weld_glb)])
            r1_glb._run_morpho_gltf_transform(["draco", str(weld_glb), str(OUT_GLB)])

        verify_morpho_r5_glb(extras_by_node)
    finally:
        bbg._target_faces = orig_target_faces
        bbg.SMALL_NUCLEI_IDS.discard("r5_cc_genu")


if __name__ == "__main__":
    build_morpho_r5_glb()
