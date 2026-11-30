"""Inspect CerebrA and fetch CIT168 v1.1.0 & Harvard AAN in MNI152NLin2009cAsym."""

from __future__ import annotations

import csv
import json
from pathlib import Path
from typing import Any

import nibabel as nib
import numpy as np
import requests

REPO_ROOT = Path(__file__).resolve().parent.parent
DATA_RAW = REPO_ROOT / "data" / "raw"
CEREBRA_DIR = DATA_RAW / "cerebra" / "10.12751_g-node.be5e62"
CIT168_DIR = DATA_RAW / "cit168"
AAN_DIR = DATA_RAW / "harvard_aan"

CANLAB_API_BASE = (
    "https://api.github.com/repos/canlab/Neuroimaging_Pattern_Masks/contents/"
    "Atlases_and_parcellations"
)
CANLAB_MEDIA_BASE = (
    "https://media.githubusercontent.com/media/canlab/Neuroimaging_Pattern_Masks/master/"
    "Atlases_and_parcellations"
)

FORBIDDEN_SPACE_TOKENS = ("nlin6", "fsl6", "fsaverage")


def is_forbidden_space(name: str) -> bool:
    lower = name.lower()
    return any(tok in lower for tok in FORBIDDEN_SPACE_TOKENS)


def compute_ras_bbox(img: nib.Nifti1Image) -> tuple[np.ndarray, np.ndarray]:
    """Compute exact 3D RAS bounding box from the 8 corners of the NIfTI volume."""
    shape = img.shape[:3]
    corners_ijk = np.array(
        [
            [0, 0, 0],
            [shape[0] - 1, 0, 0],
            [0, shape[1] - 1, 0],
            [0, 0, shape[2] - 1],
            [shape[0] - 1, shape[1] - 1, 0],
            [shape[0] - 1, 0, shape[2] - 1],
            [0, shape[1] - 1, shape[2] - 1],
            [shape[0] - 1, shape[1] - 1, shape[2] - 1],
        ],
        dtype=float,
    )
    corners_ras = nib.affines.apply_affine(img.affine, corners_ijk)
    return corners_ras.min(axis=0), corners_ras.max(axis=0)


def inspect_cerebra() -> dict[str, Any]:
    """Inspect CerebrA NIfTI header, RAS bounding box, and CSV labels."""
    nii_path = CEREBRA_DIR / "CerebrA.nii"
    csv_path = CEREBRA_DIR / "CerebrA_LabelDetails.csv"
    if not nii_path.exists():
        raise FileNotFoundError(f"CerebrA NIfTI not found at {nii_path}")
    if not csv_path.exists():
        raise FileNotFoundError(f"CerebrA label CSV not found at {csv_path}")

    img = nib.load(str(nii_path))
    bbox_min, bbox_max = compute_ras_bbox(img)
    zooms = img.header.get_zooms()[:3]

    rows: list[dict[str, Any]] = []
    with csv_path.open("r", encoding="utf-8-sig", newline="") as f:
        reader = csv.reader(f)
        header = next(reader, None)
        sub_header = next(reader, None)
        for row in reader:
            if not row or len(row) < 4:
                continue
            rows.append(
                {
                    "mindboggle_id": row[0].strip(),
                    "name": row[1].strip(),
                    "rh_label": int(row[2].strip()),
                    "lh_label": int(row[3].strip()),
                    "notes": row[4].strip() if len(row) > 4 else "",
                }
            )

    print("=== CerebrA Inspection (MNI152 ICBM 2009c) ===")
    print(f"File       : {nii_path}")
    print(f"Shape      : {img.shape}")
    print(f"Zooms (mm) : {tuple(round(float(z), 4) for z in zooms)}")
    print(f"RAS BBox   : min={np.round(bbox_min, 2).tolist()}, max={np.round(bbox_max, 2).tolist()}")
    print("Affine 4x4 :")
    print(np.round(img.affine, 4))
    print(f"CSV Labels : {len(rows)} bilateral entries ({header} / {sub_header})")

    return {
        "nii_path": nii_path,
        "csv_path": csv_path,
        "img": img,
        "bbox_min": bbox_min,
        "bbox_max": bbox_max,
        "labels": rows,
    }


def _download_file(url: str, dest: Path, lfs_fallback_url: str | None = None) -> Path:
    """Download a file and transparently resolve Git LFS pointer files."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 1024:
        with dest.open("rb") as f:
            head = f.read(64)
        if not head.startswith(b"version https://git-lfs.github.com/spec/v1"):
            return dest

    resp = requests.get(url, timeout=60)
    resp.raise_for_status()
    content = resp.content

    if content.startswith(b"version https://git-lfs.github.com/spec/v1"):
        if not lfs_fallback_url:
            raise RuntimeError(f"Git LFS pointer returned for {url} without fallback URL.")
        print(f"  [LFS] Resolving {dest.name} via media.githubusercontent.com...")
        resp_lfs = requests.get(lfs_fallback_url, timeout=180)
        resp_lfs.raise_for_status()
        content = resp_lfs.content
        if content.startswith(b"version https://git-lfs.github.com/spec/v1"):
            raise RuntimeError(f"LFS download still returned pointer for {dest.name}")

    dest.write_bytes(content)
    return dest


def _list_github_dir(subpath: str) -> list[dict[str, Any]]:
    url = f"{CANLAB_API_BASE}/{subpath}"
    resp = requests.get(url, headers={"Accept": "application/vnd.github.v3+json"}, timeout=30)
    resp.raise_for_status()
    data = resp.json()
    if not isinstance(data, list):
        raise RuntimeError(f"Unexpected GitHub API response for {url}: {data}")
    return data


def _walk_github_tree(subpath: str, max_depth: int = 2) -> list[dict[str, Any]]:
    items = _list_github_dir(subpath)
    results: list[dict[str, Any]] = []
    for item in items:
        item_type = item.get("type")
        item_path = f"{subpath}/{item['name']}"
        if item_type == "file":
            results.append({**item, "rel_subpath": item_path})
        elif item_type == "dir" and max_depth > 0:
            results.extend(_walk_github_tree(item_path, max_depth=max_depth - 1))
    return results


def fetch_cit168() -> dict[str, Any]:
    """Ensure CIT168 v1.1.0 (MNI152NLin2009cAsym) 4D probabilistic NIfTI + labels exist locally."""
    CIT168_DIR.mkdir(parents=True, exist_ok=True)
    manifest_path = CIT168_DIR / "cit168_manifest.json"

    # Reuse already-downloaded valid files if present
    if manifest_path.exists():
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        prob_path = Path(manifest["prob_nii"])
        if prob_path.exists() and prob_path.stat().st_size > 1024 and not is_forbidden_space(prob_path.name):
            return manifest

    subpath = "2018_CIT168_Reinf_Learn_v1.1.0"
    prob_path: Path | None = None
    label_files: list[Path] = []
    source_note = "CANLab GitHub 2018_CIT168_Reinf_Learn_v1.1.0"

    try:
        print(f"\nQuerying CANLab GitHub: {subpath} ...")
        files = _walk_github_tree(subpath, max_depth=2)
        for f in files:
            print(f"  found: {f['rel_subpath']} ({f.get('size', 0)} bytes)")

        # Strictly select MNI152NLin2009cAsym / 2009c probabilistic 4D NIfTI
        nifti_candidates = [
            f for f in files
            if (f["name"].endswith(".nii.gz") or f["name"].endswith(".nii"))
            and not is_forbidden_space(f["rel_subpath"])
        ]
        prob_2009c = [
            f for f in nifti_candidates
            if ("2009c" in f["rel_subpath"].lower())
            and ("prob" in f["name"].lower() or "4d" in f["name"].lower() or "cit168" in f["name"].lower())
        ]
        # Prefer explicit prob volume
        prob_2009c.sort(
            key=lambda x: (
                "prob" not in x["name"].lower(),
                "2009casym" not in x["rel_subpath"].lower(),
                len(x["name"]),
            )
        )
        if not prob_2009c:
            raise RuntimeError("No MNI152NLin2009cAsym probabilistic CIT168 NIfTI found in CANLab listing.")

        chosen = prob_2009c[0]
        dest_nii = CIT168_DIR / chosen["name"]
        lfs_url = f"{CANLAB_MEDIA_BASE}/{chosen['rel_subpath']}"
        prob_path = _download_file(chosen["download_url"], dest_nii, lfs_fallback_url=lfs_url)

        # Download metadata / label tables (.txt, .csv, .tsv, .json, .md)
        for f in files:
            lname = f["name"].lower()
            if lname.endswith((".txt", ".csv", ".tsv", ".json", ".md")) and not is_forbidden_space(f["name"]):
                dest_meta = CIT168_DIR / f["name"]
                lfs_meta = f"{CANLAB_MEDIA_BASE}/{f['rel_subpath']}"
                label_files.append(_download_file(f["download_url"], dest_meta, lfs_fallback_url=lfs_meta))

    except Exception as exc:
        print(f"  [WARN] GitHub CANLab fetch failed ({exc}); falling back to nilearn.datasets.fetch_atlas_pauli_2017...")
        from nilearn import datasets

        pauli = datasets.fetch_atlas_pauli_2017(atlas_type="probabilistic", data_dir=str(CIT168_DIR))
        prob_path = Path(pauli.maps)
        source_note = "nilearn.datasets.fetch_atlas_pauli_2017"
        labels_txt = CIT168_DIR / "nilearn_pauli_labels.json"
        labels_txt.write_text(json.dumps(list(pauli.labels), indent=2), encoding="utf-8")
        label_files.append(labels_txt)

    assert prob_path is not None and prob_path.exists()
    img = nib.load(str(prob_path))
    if img.ndim != 4:
        raise ValueError(f"Expected 4D probabilistic CIT168 volume, got shape {img.shape} in {prob_path}")

    bbox_min, bbox_max = compute_ras_bbox(img)
    print("\n=== CIT168 Inspection ===")
    print(f"Source     : {source_note}")
    print(f"File       : {prob_path}")
    print(f"Shape      : {img.shape}")
    print(f"Zooms (mm) : {tuple(round(float(z), 4) for z in img.header.get_zooms()[:3])}")
    print(f"RAS BBox   : min={np.round(bbox_min, 2).tolist()}, max={np.round(bbox_max, 2).tolist()}")
    print("Affine 4x4 :")
    print(np.round(img.affine, 4))

    manifest = {
        "source": source_note,
        "prob_nii": str(prob_path),
        "label_files": [str(p) for p in label_files],
        "shape": list(img.shape),
        "bbox_min": np.round(bbox_min, 3).tolist(),
        "bbox_max": np.round(bbox_max, 3).tolist(),
    }
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    return manifest


def fetch_harvard_aan() -> dict[str, Any] | None:
    """Attempt to fetch Harvard AAN brainstem atlas in MNI152NLin2009cAsym."""
    AAN_DIR.mkdir(parents=True, exist_ok=True)
    manifest_path = AAN_DIR / "aan_manifest.json"
    if manifest_path.exists():
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        if manifest.get("nii_files") and all(Path(p).exists() for p in manifest["nii_files"]):
            return manifest

    subpath = "2023_harvard_aan_brainstem_atlas"
    try:
        print(f"\nQuerying CANLab GitHub: {subpath} ...")
        files = _walk_github_tree(subpath, max_depth=2)
        for f in files:
            print(f"  found: {f['rel_subpath']} ({f.get('size', 0)} bytes)")

        nii_2009c = [
            f for f in files
            if (f["name"].endswith(".nii.gz") or f["name"].endswith(".nii"))
            and not is_forbidden_space(f["rel_subpath"])
            and ("2009c" in f["rel_subpath"].lower() or "2009" in f["rel_subpath"].lower())
        ]
        if not nii_2009c:
            # Check if there are non-space-tagged NIfTIs in 2009c or README documenting space
            nii_2009c = [
                f for f in files
                if (f["name"].endswith(".nii.gz") or f["name"].endswith(".nii"))
                and not is_forbidden_space(f["rel_subpath"])
            ]

        downloaded_nii: list[str] = []
        downloaded_meta: list[str] = []
        for f in nii_2009c:
            dest = AAN_DIR / f["name"]
            lfs_url = f"{CANLAB_MEDIA_BASE}/{f['rel_subpath']}"
            _download_file(f["download_url"], dest, lfs_fallback_url=lfs_url)
            downloaded_nii.append(str(dest))

        for f in files:
            lname = f["name"].lower()
            if lname.endswith((".txt", ".csv", ".tsv", ".json", ".md")):
                dest = AAN_DIR / f["name"]
                lfs_url = f"{CANLAB_MEDIA_BASE}/{f['rel_subpath']}"
                _download_file(f["download_url"], dest, lfs_fallback_url=lfs_url)
                downloaded_meta.append(str(dest))

        if not downloaded_nii:
            print("  [WARN] No MNI152NLin2009cAsym NIfTI files found for Harvard AAN.")
            return None

        manifest = {
            "source": f"CANLab GitHub {subpath}",
            "nii_files": downloaded_nii,
            "meta_files": downloaded_meta,
        }
        manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
        return manifest
    except Exception as exc:
        print(f"  [WARN] Harvard AAN fetch skipped ({exc}). Will use MNI152 2009c stereotactic anchors.")
        return None


if __name__ == "__main__":
    inspect_cerebra()
    fetch_cit168()
    fetch_harvard_aan()
