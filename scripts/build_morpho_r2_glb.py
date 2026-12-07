"""Auxiliary 3D mesh extraction pipeline for Modo Morfo — Roteiro 2.

Follows .agent/rules/neuro-rules.md and .agent/rules/atlas-invariants.md:
- Unified MNI152 2009c stereotactic space (CerebrA 2009c + CIT168_MNI152NLin2009cAsym)
- Strict IJK -> RAS affine transformation without baking Three.js rotation
- Left (X < 0) / Right (X > 0) hemisphere split (+ _extract_midline_split_meshes on midline ROIs)
- Mandatory Taubin smoothing (n_iter=50, pass_band=0.05) + quadric decimation
- glTF node `extras` metadata + @gltf-transform/cli (dedup -> weld -> draco)
- NEVER modifies mental_health_atlas.glb, centroids.json, or morpho_r1.glb
"""

from __future__ import annotations

import json
import tempfile
from pathlib import Path
from typing import Any

import nibabel as nib
import numpy as np
import trimesh

import build_brain_glb as bbg
import build_morpho_glb as r1_glb
from atlas_fetcher import REPO_ROOT, fetch_cit168, inspect_cerebra
from list_labels import parse_cit168_channels, voxel_x_ras_grid

WEB_PUBLIC = REPO_ROOT / "web" / "public"
OUT_CENTROIDS = WEB_PUBLIC / "data" / "morpho_r2_centroids.json"
OUT_GLB = WEB_PUBLIC / "models" / "morpho_r2.glb"
RAW_GLB = WEB_PUBLIC / "models" / "_morpho_r2.raw.glb"

CEREBELLUM_LABELS = [46, 97, 39, 90, 50, 101, 2, 53, 20, 71]
BRAINSTEM_LABELS = [11, 62]

MORPHO_R2_SPECS: dict[str, dict[str, Any]] = {
    # 1. Anatomia Macroscópica (CerebrA)
    "r2_lobe_frontal": {
        "name": "Lobo Frontal (excl. Giro Pré-Central)",
        "atlas": "CerebrA",
        "kind": "cerebral_labels",
        "target_faces": 2600,
        "rh_labels": [38, 1, 42, 32, 22, 44, 7, 15, 16],
        "lh_labels": [89, 52, 93, 83, 73, 95, 58, 66, 67],
    },
    "r2_gyrus_precentral": {
        "name": "Giro Pré-Central (Área Motora Primária)",
        "atlas": "CerebrA",
        "kind": "cerebral_labels",
        "target_faces": 2200,
        "rh_labels": [35],
        "lh_labels": [86],
    },
    "r2_gyrus_postcentral": {
        "name": "Giro Pós-Central (Área Somestésica Primária)",
        "atlas": "CerebrA",
        "kind": "cerebral_labels",
        "target_faces": 2200,
        "rh_labels": [13],
        "lh_labels": [64],
    },
    "r2_lobe_temporal": {
        "name": "Lobo Temporal",
        "atlas": "CerebrA",
        "kind": "cerebral_labels",
        "target_faces": 2600,
        "rh_labels": [45, 28, 3, 14, 24, 18, 36],
        "lh_labels": [96, 79, 54, 65, 75, 69, 87],
    },
    "r2_mesencefalo": {
        "name": "Mesencéfalo",
        "atlas": "CerebrA",
        "kind": "brainstem_z",
        "target_faces": 1200,
        "z_min": -20.0,
        "z_max": None,
    },
    "r2_ponte": {
        "name": "Ponte",
        "atlas": "CerebrA",
        "kind": "brainstem_z",
        "target_faces": 1200,
        "z_min": -44.0,
        "z_max": -20.0,
    },
    "r2_bulbo": {
        "name": "Bulbo (Medula Oblonga)",
        "atlas": "CerebrA",
        "kind": "brainstem_z",
        "target_faces": 1200,
        "z_min": None,
        "z_max": -44.0,
    },
    "r2_cerebelo": {
        "name": "Cerebelo",
        "atlas": "CerebrA",
        "kind": "cerebellum_full",
        "target_faces": 3200,
    },
    # 2. Sistema Límbico & Circuito de Papez (CerebrA + CIT168)
    "r2_cingulate_full": {
        "name": "Giro do Cíngulo (Completo)",
        "atlas": "CerebrA",
        "kind": "cerebral_labels",
        "target_faces": 2400,
        "rh_labels": [8, 30, 47, 33],
        "lh_labels": [59, 81, 98, 84],
    },
    "r2_parahippocampal": {
        "name": "Giro Para-hipocampal e Córtex Entorrinal",
        "atlas": "CerebrA",
        "kind": "cerebral_labels",
        "target_faces": 1800,
        "rh_labels": [18, 36],
        "lh_labels": [69, 87],
    },
    "mammillary": {
        "name": "Corpos Mamilares",
        "atlas": "CIT168",
        "kind": "cit168",
        "target_faces": 750,
        "channels": ["MN"],
    },
}


def _morpho_r2_target_faces(sid: str) -> int:
    return int(MORPHO_R2_SPECS.get(sid, {}).get("target_faces", 1400))


def verify_morpho_r2_glb(extras_by_node: dict[str, dict[str, str]]) -> None:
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
    print("\n=== Morpho R2 GLB Build Complete ===")
    print(f"Output GLB     : {OUT_GLB}")
    print(f"Nodes verified : {len(nodes_by_name)} ({len(centroids)} structures x 2 hemispheres)")
    print(f"Final GLB size : {final_mb:.3f} MB")
    assert final_mb < 2.5, f"morpho_r2.glb exceeded 2.5 MB limit: {final_mb:.3f} MB"


def build_morpho_r2_glb() -> None:
    orig_target_faces = bbg._target_faces
    bbg._target_faces = _morpho_r2_target_faces
    bbg.SMALL_NUCLEI_IDS.add("mammillary")

    try:
        cerebra = inspect_cerebra()
        cerebra_img = cerebra["img"]
        cerebra_data = np.asarray(cerebra_img.dataobj)
        cerebra_x = voxel_x_ras_grid(cerebra_img)
        _, cerebra_z = r1_glb._voxel_ras_yz_grids(cerebra_img)

        cit = fetch_cit168()
        cit_img = nib.load(cit["prob_nii"])
        cit_data = cit_img.get_fdata(dtype=np.float32)
        cit_x = voxel_x_ras_grid(cit_img)
        cit_channels = parse_cit168_channels(cit, cit_data.shape[3])

        bbg._verify_alignment_cerebra_vs_cit168(
            cerebra_data,
            cerebra_img.affine,
            cerebra_x,
            cit_data,
            cit_img.affine,
            cit_x,
            cit_channels,
        )

        brainstem_mask = np.isin(cerebra_data, BRAINSTEM_LABELS)
        cerebellum_mask = np.isin(cerebra_data, CEREBELLUM_LABELS)

        scene = trimesh.Scene()
        extras_by_node: dict[str, dict[str, str]] = {}
        centroids_out: dict[str, Any] = {}

        print("\n=== Extracting Morpho R2 Meshes (Taubin n_iter=50, pass_band=0.05) ===")
        for sid, spec in MORPHO_R2_SPECS.items():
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

            elif kind == "cerebellum_full":
                hemi_meshes, hemi_centroids = bbg._extract_midline_split_meshes(
                    cerebellum_mask, cerebra_img.affine, sid=sid
                )

            elif kind == "cit168":
                prob = np.zeros(cit_data.shape[:3], dtype=np.float32)
                for ch in spec["channels"]:
                    prob += cit_data[..., cit_channels[ch]]
                mask = prob > 0.25
                for hemi, x_cond in [("left", cit_x < 0), ("right", cit_x > 0)]:
                    hemi_mask = mask & x_cond
                    if int(np.sum(hemi_mask)) < 4:
                        raise RuntimeError(f"CIT168 structure {sid} ({hemi}) has insufficient voxels (<4).")
                    tm, c_ras = bbg._extract_mesh_from_mask(
                        hemi_mask,
                        cit_img.affine,
                        sid=sid,
                        hemi=hemi,
                        scalar_field=prob,
                        threshold=0.25,
                    )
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
                f"  {sid:<22} | faces L/R: "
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

        verify_morpho_r2_glb(extras_by_node)
    finally:
        bbg._target_faces = orig_target_faces
        bbg.SMALL_NUCLEI_IDS.discard("mammillary")


if __name__ == "__main__":
    build_morpho_r2_glb()
