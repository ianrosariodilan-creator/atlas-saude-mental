"""Auxiliary 3D mesh extraction pipeline for Modo Morfo — Roteiro 4.

Follows .agent/rules/neuro-rules.md and .agent/rules/atlas-invariants.md:
- Unified MNI152 2009c stereotactic space (CerebrA 2009c)
- Strict IJK -> RAS affine transformation without baking Three.js rotation
- Left (X < 0) / Right (X > 0) hemisphere split
- Mandatory Taubin smoothing (n_iter=50, pass_band=0.05) + quadric decimation
- glTF node `extras` metadata + @gltf-transform/cli (dedup -> weld -> draco)
- NEVER modifies mental_health_atlas.glb, centroids.json, or morpho_r{1,2,3}.glb
"""

from __future__ import annotations

import json
import tempfile
from pathlib import Path
from typing import Any

import numpy as np
import trimesh

import build_brain_glb as bbg
import build_morpho_glb as r1_glb
from atlas_fetcher import REPO_ROOT, inspect_cerebra
from list_labels import voxel_x_ras_grid

WEB_PUBLIC = REPO_ROOT / "web" / "public"
OUT_CENTROIDS = WEB_PUBLIC / "data" / "morpho_r4_centroids.json"
OUT_GLB = WEB_PUBLIC / "models" / "morpho_r4.glb"
RAW_GLB = WEB_PUBLIC / "models" / "_morpho_r4.raw.glb"

MORPHO_R4_SPECS: dict[str, dict[str, Any]] = {
    "r4_ifg_orbitalis": {
        "name": "Giro Frontal Inferior — Parte Orbital (VLPFC)",
        "atlas": "CerebrA",
        "kind": "cerebral_labels",
        "target_faces": 1200,
        "rh_labels": [44],
        "lh_labels": [95],
    },
    "r4_temporal_pole": {
        "name": "Polo Temporal",
        "atlas": "CerebrA",
        "kind": "cerebral_y",
        "target_faces": 1800,
        "rh_labels": [45, 28, 3],
        "lh_labels": [96, 79, 54],
        "y_min": 6.0,
        "y_max": None,
    },
    "r4_entorhinal": {
        "name": "Córtex Entorrinal",
        "atlas": "CerebrA",
        "kind": "cerebral_labels",
        "target_faces": 1200,
        "rh_labels": [36],
        "lh_labels": [87],
    },
    "r4_parahippocampal_gyrus": {
        "name": "Giro Para-hipocampal",
        "atlas": "CerebrA",
        "kind": "cerebral_labels",
        "target_faces": 1200,
        "rh_labels": [18],
        "lh_labels": [69],
    },
}


def _morpho_r4_target_faces(sid: str) -> int:
    return int(MORPHO_R4_SPECS.get(sid, {}).get("target_faces", 1200))


def verify_morpho_r4_glb(extras_by_node: dict[str, dict[str, str]]) -> None:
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
    print("\n=== Morpho R4 GLB Build Complete ===")
    print(f"Output GLB     : {OUT_GLB}")
    print(f"Nodes verified : {len(nodes_by_name)} ({len(centroids)} structures x 2 hemispheres)")
    print(f"Final GLB size : {final_mb:.3f} MB")
    assert final_mb < 1.5, f"morpho_r4.glb exceeded 1.5 MB limit: {final_mb:.3f} MB"


def build_morpho_r4_glb() -> None:
    orig_target_faces = bbg._target_faces
    bbg._target_faces = _morpho_r4_target_faces
    small_ids = ("r4_ifg_orbitalis", "r4_entorhinal", "r4_parahippocampal_gyrus")
    for sid in small_ids:
        bbg.SMALL_NUCLEI_IDS.add(sid)

    try:
        cerebra = inspect_cerebra()
        cerebra_img = cerebra["img"]
        cerebra_data = np.asarray(cerebra_img.dataobj)
        cerebra_x = voxel_x_ras_grid(cerebra_img)
        cerebra_y, _ = r1_glb._voxel_ras_yz_grids(cerebra_img)

        scene = trimesh.Scene()
        extras_by_node: dict[str, dict[str, str]] = {}
        centroids_out: dict[str, Any] = {}

        print("\n=== Extracting Morpho R4 Meshes (Taubin n_iter=50, pass_band=0.05) ===")
        for sid, spec in MORPHO_R4_SPECS.items():
            kind = spec["kind"]
            hemi_meshes: dict[str, trimesh.Trimesh] = {}
            hemi_centroids: dict[str, np.ndarray] = {}

            if kind in ("cerebral_labels", "cerebral_y"):
                for hemi, lbl_key, x_cond in [
                    ("left", "lh_labels", cerebra_x < 0),
                    ("right", "rh_labels", cerebra_x > 0),
                ]:
                    mask = np.isin(cerebra_data, spec[lbl_key]) & x_cond
                    if kind == "cerebral_y":
                        if spec["y_min"] is not None:
                            mask &= cerebra_y >= spec["y_min"]
                        if spec["y_max"] is not None:
                            mask &= cerebra_y < spec["y_max"]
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
                f"  {sid:<24} | faces L/R: "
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

        verify_morpho_r4_glb(extras_by_node)
    finally:
        bbg._target_faces = orig_target_faces
        for sid in small_ids:
            bbg.SMALL_NUCLEI_IDS.discard(sid)


if __name__ == "__main__":
    build_morpho_r4_glb()
