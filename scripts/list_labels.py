"""Map and audit CerebrA, CIT168 (2009c), Harvard AAN, and MNI152 2009c anchors against data/problems_map.json."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

import nibabel as nib
import numpy as np

from atlas_fetcher import (
    REPO_ROOT,
    fetch_cit168,
    fetch_harvard_aan,
    inspect_cerebra,
)

PROBLEMS_MAP_PATH = REPO_ROOT / "data" / "problems_map.json"

# Standard Pauli et al. (2018) CIT168 4D probabilistic channel order (0-indexed)
DEFAULT_CIT168_CHANNELS: dict[str, int] = {
    "Pu": 0,
    "Ca": 1,
    "NAC": 2,
    "EXA": 3,
    "GPe": 4,
    "GPi": 5,
    "SNc": 6,
    "RN": 7,
    "SNr": 8,
    "PBP": 9,
    "VTA": 10,
    "VeP": 11,
    "HN": 12,
    "HTH": 13,
    "MN": 14,
    "STN": 15,
}

# CerebrA Label IDs verified from CerebrA_LabelDetails.csv
# RH Labels: 1..51 (X > 0), LH Labels: 52..102 (X < 0)
CEREBRA_VENTRICLES = {5, 29, 37, 41, 56, 80, 88, 92}
CEREBRA_BRAINSTEM = {11, 62}
# Exclude ventricles and brainstem from cortex_glass outer shell; optionally keep cerebellum/parenchyma or only cerebrum?
# Wait: "casca externa completa do encéfalo (CerebrA)" — let's include all supratentorial + cerebellar parenchyma or exclude brainstem & ventricles.
# Note: in CerebrA, cerebellar GM/WM + vermis are part of encephalon, while Brainstem is separate (`brainstem_ref`).
# Keeping all labels except Brainstem & Ventricles gives a clean encephalon outer shell!

STRUCTURE_SPECS: dict[str, dict[str, Any]] = {
    # --- Reference shells (CerebrA 2009c) ---
    "cortex_glass": {
        "name": "Casca Cortical",
        "atlas": "CerebrA",
        "source": "cerebra_shell",
        "exclude_labels": CEREBRA_VENTRICLES | CEREBRA_BRAINSTEM,
    },
    "brainstem_ref": {
        "name": "Tronco Encefálico",
        "atlas": "CerebrA",
        "source": "cerebra",
        "rh_labels": [11],
        "lh_labels": [62],
    },
    # --- Cortical & limbic structures (CerebrA 2009c) ---
    "dlpfc": {
        "name": "Córtex Pré-Frontal Dorsolateral",
        "atlas": "CerebrA",
        "source": "cerebra",
        "rh_labels": [1, 42],   # Rostral Middle Frontal, Caudal Middle Frontal
        "lh_labels": [52, 93],
    },
    "vmpfc": {
        "name": "Córtex Pré-Frontal Ventromedial (vmPFC)",
        "atlas": "CerebrA",
        "source": "cerebra",
        "rh_labels": [15],   # Medial Orbitofrontal (definição operacional vmPFC; ACC mantido separado)
        "lh_labels": [66],
    },
    "ofc": {
        "name": "Córtex Orbitofrontal Lateral (OFC)",
        "atlas": "CerebrA",
        "source": "cerebra",
        "rh_labels": [7],    # Lateral Orbitofrontal
        "lh_labels": [58],
    },
    "acc": {
        "name": "Córtex Cingulado Anterior",
        "atlas": "CerebrA",
        "source": "cerebra",
        "rh_labels": [8, 30],   # Rostral Anterior Cingulate, Caudal Anterior Cingulate
        "lh_labels": [59, 81],
    },
    "motor_sma": {
        "name": "Córtex Motor e Área Motora Suplementar",
        "atlas": "CerebrA",
        "source": "cerebra",
        "rh_labels": [16, 35],  # Paracentral, Precentral
        "lh_labels": [67, 86],
    },
    "insula": {
        "name": "Ínsula",
        "atlas": "CerebrA",
        "source": "cerebra",
        "rh_labels": [23],
        "lh_labels": [74],
    },
    "hippocampus": {
        "name": "Hipocampo",
        "atlas": "CerebrA",
        "source": "cerebra",
        "rh_labels": [48],
        "lh_labels": [99],
    },
    "amygdala": {
        "name": "Amígdala",
        "atlas": "CerebrA",
        "source": "cerebra",
        "rh_labels": [19],
        "lh_labels": [70],
    },
    "thalamus": {
        "name": "Tálamo",
        "atlas": "CerebrA",
        "source": "cerebra",
        "rh_labels": [40],
        "lh_labels": [91],
    },
    # --- Ventricular System (CerebrA 2009c) ---
    "lateral_ventricles": {
        "name": "Ventrículos Laterais",
        "atlas": "CerebrA",
        "source": "cerebra",
        "rh_labels": [41, 5],   # Lateral Ventricle + Inferior Lateral Ventricle (corno temporal)
        "lh_labels": [92, 56],
    },
    "third_ventricle": {
        "name": "Terceiro Ventrículo",
        "atlas": "CerebrA",
        "source": "cerebra",
        "rh_labels": [29],
        "lh_labels": [80],
    },
    "fourth_ventricle": {
        "name": "Quarto Ventrículo e Aqueduto",
        "atlas": "CerebrA",
        "source": "cerebra",
        "rh_labels": [37],
        "lh_labels": [88],
    },
    # --- Subcortical nuclei (CIT168 v1.1.0 MNI152NLin2009cAsym, p > 0.25) ---
    "caudate": {
        "name": "Núcleo Caudado",
        "atlas": "CIT168",
        "source": "cit168",
        "channels": ["Ca"],
    },
    "putamen": {
        "name": "Putâmen",
        "atlas": "CIT168",
        "source": "cit168",
        "channels": ["Pu"],
    },
    "accumbens": {
        "name": "Núcleo Accumbens",
        "atlas": "CIT168",
        "source": "cit168",
        "channels": ["NAC"],
    },
    "gpe": {
        "name": "Globo Pálido Externo",
        "atlas": "CIT168",
        "source": "cit168",
        "channels": ["GPe"],
    },
    "gpi": {
        "name": "Globo Pálido Interno",
        "atlas": "CIT168",
        "source": "cit168",
        "channels": ["GPi"],
    },
    "vep": {
        "name": "Pálido Ventral",
        "atlas": "CIT168",
        "source": "cit168",
        "channels": ["VeP"],
    },
    "stn": {
        "name": "Núcleo Subtalâmico",
        "atlas": "CIT168",
        "source": "cit168",
        "channels": ["STN"],
    },
    "snc": {
        "name": "Substância Negra pars compacta",
        "atlas": "CIT168",
        "source": "cit168",
        "channels": ["SNc"],
    },
    "snr": {
        "name": "Substância Negra pars reticulata",
        "atlas": "CIT168",
        "source": "cit168",
        "channels": ["SNr"],
    },
    "vta": {
        "name": "Área Tegmentar Ventral",
        "atlas": "CIT168",
        "source": "cit168",
        "channels": ["VTA", "PBP"],
    },
    "exa": {
        "name": "Amígdala Estendida",
        "atlas": "CIT168",
        "source": "cit168",
        "channels": ["EXA"],
    },
    # --- Brainstem & neuroendocrine anchors (CIT168 HTH / Harvard AAN 2009c / MNI152 2009c) ---
    "hypothalamus": {
        "name": "Hipotálamo",
        "atlas": "CIT168",
        "source": "cit168",
        "channels": ["HTH"],
        "fallback_anchor": {
            "midline": False,
            "centers_ras": {"left": (-4.5, -2.0, -11.0), "right": (4.5, -2.0, -11.0)},
            "radii_mm": (4.0, 5.5, 5.0),
        },
    },
    "raphe": {
        "name": "Núcleos da Rafe",
        "atlas": "HarvardAAN",
        "source": "aan_or_anchor",
        "aan_keywords": ["dr", "mnr", "raphe", "dorsal_raphe", "median_raphe"],
        "fallback_anchor": {
            "midline": True,
            "centers_ras": {"center": (0.0, -27.5, -12.0)},
            "radii_mm": (3.2, 3.5, 8.0),
        },
    },
    "lc": {
        "name": "Locus Coeruleus",
        "atlas": "HarvardAAN",
        "source": "aan_or_anchor",
        "aan_keywords": ["lc", "locus_coeruleus", "locus_ceruleus"],
        "fallback_anchor": {
            "midline": False,
            "centers_ras": {"left": (-4.2, -37.0, -24.0), "right": (4.2, -37.0, -24.0)},
            "radii_mm": (1.8, 2.0, 5.5),
        },
    },
    "pag": {
        "name": "Substância Cinzenta Periaquedutal",
        "atlas": "HarvardAAN",
        "source": "aan_or_anchor",
        "aan_keywords": ["pag", "periaqueductal"],
        "fallback_anchor": {
            "midline": True,
            "centers_ras": {"center": (0.0, -29.5, -8.5)},
            "radii_mm": (4.2, 5.0, 6.5),
        },
    },
    "pituitary": {
        "name": "Hipófise",
        "atlas": "MNI152_2009c",
        "source": "anchor",
        "fallback_anchor": {
            "midline": True,
            "centers_ras": {"center": (0.0, 2.0, -26.5)},
            "radii_mm": (5.0, 4.2, 3.8),
        },
    },
}


def collect_problems_map_ids() -> set[str]:
    """Extract all unique structure IDs referenced in structures and pathways[].nodes."""
    data = json.loads(PROBLEMS_MAP_PATH.read_text(encoding="utf-8"))
    ids: set[str] = set()
    for problem in data.get("problems", []):
        for sub in problem.get("submodules", []):
            ids.update(sub.get("structures", []))
            for pw in sub.get("pathways", []):
                ids.update(pw.get("nodes", []))
    return ids


def parse_cit168_channels(cit_manifest: dict[str, Any], n_channels: int) -> dict[str, int]:
    """Parse CIT168 label tables if present, falling back to verified Pauli 2018 16-channel order."""
    mapping: dict[str, int] = {}
    for lf in cit_manifest.get("label_files", []):
        p = Path(lf)
        if not p.exists():
            continue
        text = p.read_text(encoding="utf-8", errors="ignore")
        if p.suffix.lower() == ".json":
            try:
                arr = json.loads(text)
                if isinstance(arr, list) and len(arr) == n_channels:
                    for idx, item in enumerate(arr):
                        token = str(item).strip().split()[0]
                        mapping[token] = idx
                    if mapping:
                        return _normalize_cit_channel_keys(mapping)
            except Exception:
                pass
        else:
            lines = [ln.strip() for ln in text.splitlines() if ln.strip() and not ln.strip().startswith("#")]
            # Look for lines like "1 Pu ..." or "0: Pu"
            parsed: dict[str, int] = {}
            for line in lines:
                m = re.match(r"^(\d+)[\s,;:\t]+([A-Za-z0-9_+-]+)", line)
                if m:
                    idx_raw = int(m.group(1))
                    code = m.group(2).strip()
                    parsed[code] = idx_raw
            if len(parsed) == n_channels:
                min_idx = min(parsed.values())
                if min_idx == 1:
                    parsed = {k: v - 1 for k, v in parsed.items()}
                return _normalize_cit_channel_keys(parsed)

    if n_channels != 16:
        raise RuntimeError(f"Unexpected CIT168 channel count {n_channels}; cannot safely assign default 16 channels.")
    return dict(DEFAULT_CIT168_CHANNELS)


def _normalize_cit_channel_keys(raw: dict[str, int]) -> dict[str, int]:
    """Ensure canonical short keys (Ca, Pu, NAC, EXA, GPe, GPi, SNc, SNr, VTA, PBP, VeP, HTH, STN)."""
    canonical = dict(raw)
    aliases = {
        "caudate": "Ca",
        "putamen": "Pu",
        "nucleus_accumbens": "NAC",
        "accumbens": "NAC",
        "extended_amygdala": "EXA",
        "ventral_pallidum": "VeP",
        "hypothalamus": "HTH",
        "subthalamic_nucleus": "STN",
        "sth": "STN",
    }
    for k, v in raw.items():
        lk = k.lower()
        for prefix, target in aliases.items():
            if lk == prefix or lk.startswith(prefix):
                canonical.setdefault(target, v)
        for std_key in DEFAULT_CIT168_CHANNELS:
            if lk == std_key.lower():
                canonical[std_key] = v
    return canonical


def resolve_aan_labels(aan_manifest: dict[str, Any] | None) -> dict[str, Any]:
    """Inspect Harvard AAN NIfTI and label files if downloaded."""
    if not aan_manifest:
        return {"available": False, "rois": {}}

    nii_files = [Path(p) for p in aan_manifest.get("nii_files", []) if Path(p).exists()]
    meta_files = [Path(p) for p in aan_manifest.get("meta_files", []) if Path(p).exists()]
    rois: dict[str, dict[str, Any]] = {}

    # Check if individual ROI NIfTIs exist (e.g. AAN_DR_MNI152NLin2009cAsym.nii.gz) or combined atlas
    for nii in nii_files:
        lname = nii.name.lower()
        for target_id in ("raphe", "lc", "pag"):
            kws = STRUCTURE_SPECS[target_id]["aan_keywords"]
            if any(re.search(rf"(^|[_\-.]){re.escape(kw)}($|[_\-.])", lname) for kw in kws):
                rois.setdefault(target_id, {"nii_paths": [], "label_indices": None})
                rois[target_id]["nii_paths"].append(nii)

    # Also parse combined label table if any
    label_map: dict[str, list[int]] = {}
    for mf in meta_files:
        if mf.suffix.lower() in (".txt", ".csv", ".tsv"):
            for line in mf.read_text(encoding="utf-8", errors="ignore").splitlines():
                m = re.match(r"^\s*(\d+)[\s,;:\t]+(.+)$", line.strip())
                if m:
                    idx = int(m.group(1))
                    desc = m.group(2).strip().lower()
                    for target_id in ("raphe", "lc", "pag"):
                        kws = STRUCTURE_SPECS[target_id]["aan_keywords"]
                        if any(kw in desc for kw in kws):
                            label_map.setdefault(target_id, []).append(idx)

    if label_map and nii_files:
        # Pick combined atlas NIfTI (largest or without single-ROI tag)
        combined = sorted(nii_files, key=lambda p: len(p.name))[0]
        for target_id, idxs in label_map.items():
            if target_id not in rois:
                rois[target_id] = {"nii_paths": [combined], "label_indices": idxs}

    return {"available": bool(rois), "rois": rois, "nii_files": nii_files, "meta_files": meta_files}


def voxel_x_ras_grid(img: nib.Nifti1Image) -> np.ndarray:
    """Compute X_ras coordinate for every voxel along axis 0/1/2 cleanly."""
    nx, ny, nz = img.shape[:3]
    ii, jj, kk = np.meshgrid(
        np.arange(nx, dtype=np.float32),
        np.arange(ny, dtype=np.float32),
        np.arange(nz, dtype=np.float32),
        indexing="ij",
    )
    a = img.affine
    return a[0, 0] * ii + a[0, 1] * jj + a[0, 2] * kk + a[0, 3]


def audit_all() -> dict[str, Any]:
    """Run full inspection, cross-check against problems_map.json, and print voxel counts."""
    cerebra = inspect_cerebra()
    cit = fetch_cit168()
    aan_manifest = fetch_harvard_aan()
    aan_info = resolve_aan_labels(aan_manifest)

    required_ids = collect_problems_map_ids()
    defined_ids = set(STRUCTURE_SPECS.keys())
    missing = required_ids - defined_ids
    extra = defined_ids - required_ids

    print("\n=== Validation vs data/problems_map.json ===")
    print(f"Unique functional IDs in problems_map.json : {len(required_ids)}")
    print(f"Defined IDs (incl. cortex_glass/brainstem) : {len(defined_ids)}")
    print(f"Missing IDs                                : {sorted(missing)}")
    print(f"Extra reference IDs                        : {sorted(extra)}")
    assert not missing, f"Missing structure definitions for: {missing}"

    cerebra_img = cerebra["img"]
    cerebra_data = np.asarray(cerebra_img.dataobj)
    cerebra_x = voxel_x_ras_grid(cerebra_img)

    cit_img = nib.load(cit["prob_nii"])
    cit_data = cit_img.get_fdata(dtype=np.float32)
    cit_x = voxel_x_ras_grid(cit_img)
    cit_channels = parse_cit168_channels(cit, cit_data.shape[3])
    print(f"\nCIT168 channels ({cit_data.shape[3]}): {cit_channels}")

    print("\n=== Structure Coverage & Voxel Audit ===")
    print(f"{'ID':<15} {'Atlas':<12} {'LH Voxels':>10} {'RH Voxels':>10} {'Detail'}")
    print("-" * 78)

    for sid, spec in STRUCTURE_SPECS.items():
        src = spec["source"]
        if src == "cerebra_shell":
            mask = (cerebra_data > 0) & (~np.isin(cerebra_data, list(spec["exclude_labels"])))
            lh_vox = int(np.sum(mask & (cerebra_x < 0)))
            rh_vox = int(np.sum(mask & (cerebra_x > 0)))
            detail = "Parenchymal shell (excl. brainstem & ventricles)"
        elif src == "cerebra":
            lh_mask = np.isin(cerebra_data, spec["lh_labels"]) & (cerebra_x <= 0)
            rh_mask = np.isin(cerebra_data, spec["rh_labels"]) & (cerebra_x >= 0)
            lh_vox = int(np.sum(lh_mask))
            rh_vox = int(np.sum(rh_mask))
            detail = f"LH={spec['lh_labels']} RH={spec['rh_labels']}"
        elif src == "cit168":
            ch_names = spec["channels"]
            prob = np.zeros(cit_data.shape[:3], dtype=np.float32)
            for ch in ch_names:
                prob += cit_data[..., cit_channels[ch]]
            mask = prob > 0.25
            lh_vox = int(np.sum(mask & (cit_x < 0)))
            rh_vox = int(np.sum(mask & (cit_x > 0)))
            max_p = float(prob.max())
            detail = f"channels={ch_names}, p>0.25, max_p={max_p:.3f}"
        elif src == "aan_or_anchor":
            roi = aan_info["rois"].get(sid)
            if roi:
                lh_vox = 0
                rh_vox = 0
                for np_path in roi["nii_paths"]:
                    a_img = nib.load(str(np_path))
                    a_dat = np.asarray(a_img.dataobj)
                    if a_dat.ndim == 4:
                        a_dat = a_dat[..., 0]
                    a_x = voxel_x_ras_grid(a_img)
                    if roi["label_indices"] is not None:
                        m = np.isin(a_dat, roi["label_indices"])
                    else:
                        m = a_dat > (0.25 if a_dat.max() <= 1.0 else 0.0)
                    lh_vox += int(np.sum(m & (a_x < 0)))
                    rh_vox += int(np.sum(m & (a_x > 0)))
                detail = f"HarvardAAN ({len(roi['nii_paths'])} file(s))"
            else:
                lh_vox, rh_vox = -1, -1
                detail = "MNI152_2009c stereotactic anchor (0.5mm local grid)"
        else:
            lh_vox, rh_vox = -1, -1
            detail = "MNI152_2009c stereotactic anchor (0.5mm local grid)"

        print(f"{sid:<15} {spec['atlas']:<12} {lh_vox:>10} {rh_vox:>10} {detail}")

    return {
        "cerebra": cerebra,
        "cit": cit,
        "cit_channels": cit_channels,
        "aan_info": aan_info,
    }


if __name__ == "__main__":
    audit_all()
