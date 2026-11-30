"""Preprocess official MNI152NLin2009bAsym 0.5 mm T1w & T2w MRI volumes aligned to CerebrA/CIT168.

Downloads/caches 0.5 mm T1w, T2w, and brain mask from TemplateFlow S3 into data/raw/mni2009b_05mm/,
resamples onto the exact 0.5 mm RAS grid (385 x 457 x 385, origin [-96, -132, -78]) matching
CerebrA 1 mm (193 x 229 x 193), applies light 3D unsharp masking + 1%-99.2% contrast normalization,
exports paginated WebP sprite sheets (<= 3850 x 3850 px) + 1 mm 2D structure segmentation PNGs +
mri_meta.json for Axial (Z), Coronal (Y), and Sagittal (X) planes into web/public/mri/.
"""

from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
from typing import Any

import nibabel as nib
import numpy as np
import requests
from nilearn import image
from PIL import Image
from scipy import ndimage

from atlas_fetcher import CEREBRA_DIR, DATA_RAW, REPO_ROOT, fetch_cit168, fetch_harvard_aan
from list_labels import STRUCTURE_SPECS, parse_cit168_channels, resolve_aan_labels

MRI_05MM_DIR = DATA_RAW / "mni2009b_05mm"
OUT_MRI_DIR = REPO_ROOT / "web" / "public" / "mri"

TEMPLATEFLOW_FILES = {
    "t1": (
        "tpl-MNI152NLin2009bAsym_res-1_T1w.nii.gz",
        "https://templateflow.s3.amazonaws.com/tpl-MNI152NLin2009bAsym/tpl-MNI152NLin2009bAsym_res-1_T1w.nii.gz",
    ),
    "t2": (
        "tpl-MNI152NLin2009bAsym_res-1_T2w.nii.gz",
        "https://templateflow.s3.amazonaws.com/tpl-MNI152NLin2009bAsym/tpl-MNI152NLin2009bAsym_res-1_T2w.nii.gz",
    ),
    "mask": (
        "tpl-MNI152NLin2009cAsym_res-01_desc-brain_mask.nii.gz",
        "https://templateflow.s3.amazonaws.com/tpl-MNI152NLin2009cAsym/tpl-MNI152NLin2009cAsym_res-01_desc-brain_mask.nii.gz",
    ),
}

# 8 cols x 8 rows = 64 tiles per sheet:
# Max sheet dimensions at 0.5 mm (385x457): 3656 x 3656 px <= 3850 px & WebGL MAX_TEXTURE_SIZE 4096
SHEET_COLS = 8
SHEET_ROWS = 8
TILES_PER_SHEET = SHEET_COLS * SHEET_ROWS

TARGET_STRUCTURE_ORDER = [
    # Write large cortical structures first (1..6)
    "dlpfc",
    "vmpfc",
    "ofc",
    "acc",
    "motor_sma",
    "insula",
    # Ventricular system (7..9)
    "lateral_ventricles",
    "third_ventricle",
    "fourth_ventricle",
    # Then limbic, subcortical, brainstem, neuroendocrine (10..28) overwrite boundaries cleanly
    "hippocampus",
    "amygdala",
    "thalamus",
    "caudate",
    "putamen",
    "accumbens",
    "gpe",
    "gpi",
    "vep",
    "stn",
    "snc",
    "snr",
    "vta",
    "exa",
    "hypothalamus",
    "raphe",
    "lc",
    "pag",
    "pituitary",
]


def _download_if_missing(filename: str, url: str) -> Path:
    """Download a TemplateFlow NIfTI file to data/raw/mni2009b_05mm/ if not already cached."""
    MRI_05MM_DIR.mkdir(parents=True, exist_ok=True)
    dest = MRI_05MM_DIR / filename
    if dest.exists() and dest.stat().st_size > 100_000:
        print(f"  Using cached {dest.name} ({dest.stat().st_size / (1024 * 1024):.1f} MB)", flush=True)
        return dest

    tmp = dest.with_suffix(".tmp")
    for attempt in range(1, 4):
        try:
            print(f"  Downloading {filename} (attempt {attempt}/3)...", flush=True)
            with requests.get(url, stream=True, timeout=(15, 45)) as resp:
                resp.raise_for_status()
                with tmp.open("wb") as fh:
                    for chunk in resp.iter_content(chunk_size=1024 * 1024):
                        if chunk:
                            fh.write(chunk)
                tmp.replace(dest)
            print(f"  Saved {dest.name} ({dest.stat().st_size / (1024 * 1024):.1f} MB)", flush=True)
            return dest
        except Exception as exc:
            print(f"  Download attempt {attempt} failed: {exc}", flush=True)
            if tmp.exists():
                tmp.unlink()
            if attempt == 3:
                raise
    return dest


def _sharpen_and_normalize_mri(vol: np.ndarray, mask: np.ndarray, gamma: float = 1.0) -> np.ndarray:
    """Apply light 3D unsharp masking and 1%-99.2% percentile windowing to uint8."""
    blurred = ndimage.gaussian_filter(vol, sigma=0.8)
    sharpened = np.maximum(vol + 0.35 * (vol - blurred), 0.0)

    vals = sharpened[mask]
    p_lo, p_hi = np.percentile(vals, [1.0, 99.2])
    if p_hi <= p_lo:
        p_hi = p_lo + 1.0
    norm = np.clip((sharpened - p_lo) / (p_hi - p_lo), 0.0, 1.0)
    if gamma != 1.0:
        norm = np.power(norm, gamma)
    # Keep intracellular intensities >= 6 so brain tissue stays distinct from transparent/black background (0)
    return np.where(mask, np.clip(np.round(norm * 249.0 + 6.0), 6, 255), 0).astype(np.uint8)


def _build_segmentation_volume(cerebra_img: nib.Nifti1Image) -> tuple[np.ndarray, dict[str, str]]:
    """Build a 193x229x193 uint8 volume encoding structure IDs 1..28 on the exact 1 mm CerebrA grid."""
    cerebra_data = np.asarray(cerebra_img.dataobj)
    cit = fetch_cit168()
    cit_img = nib.load(cit["prob_nii"])
    cit_data = cit_img.get_fdata(dtype=np.float32)
    cit_channels = parse_cit168_channels(cit, cit_data.shape[3])

    aan_manifest = fetch_harvard_aan()
    aan_info = resolve_aan_labels(aan_manifest)

    nx, ny, nz = cerebra_data.shape
    ii, jj, kk = np.meshgrid(
        np.arange(nx, dtype=np.float32),
        np.arange(ny, dtype=np.float32),
        np.arange(nz, dtype=np.float32),
        indexing="ij",
    )
    ras_coords = nib.affines.apply_affine(cerebra_img.affine, np.stack([ii, jj, kk], axis=-1))
    gx, gy, gz = ras_coords[..., 0], ras_coords[..., 1], ras_coords[..., 2]

    seg_vol = np.zeros((nx, ny, nz), dtype=np.uint8)
    seg_id_map: dict[str, str] = {}

    for idx_one, sid in enumerate(TARGET_STRUCTURE_ORDER, start=1):
        spec = STRUCTURE_SPECS[sid]
        seg_id_map[str(idx_one)] = sid
        src = spec["source"]
        mask = np.zeros((nx, ny, nz), dtype=bool)

        if src == "cerebra":
            mask = np.isin(cerebra_data, spec["lh_labels"] + spec["rh_labels"])
        elif src == "cit168":
            prob = np.zeros((nx, ny, nz), dtype=np.float32)
            for ch in spec["channels"]:
                prob += cit_data[..., cit_channels[ch]]
            mask = prob > 0.25
        elif src == "aan_or_anchor":
            roi = aan_info["rois"].get(sid)
            if roi:
                a_img = nib.load(str(roi["nii_paths"][0]))
                a_dat = np.asarray(a_img.dataobj)
                if a_dat.ndim == 4:
                    a_dat = a_dat[..., 0]
                mask = (
                    np.isin(a_dat, roi["label_indices"])
                    if roi["label_indices"] is not None
                    else a_dat > 0.25
                )
                for np_extra in roi["nii_paths"][1:]:
                    ex_img = nib.load(str(np_extra))
                    ex_dat = np.asarray(ex_img.dataobj)
                    if ex_dat.ndim == 4:
                        ex_dat = ex_dat[..., 0]
                    if ex_dat.shape == mask.shape:
                        mask |= ex_dat > 0.25
        elif src == "anchor":
            anchor = spec["fallback_anchor"]
            cx, cy, cz = anchor["centers_ras"]["center"]
            rx, ry, rz = anchor["radii_mm"]
            mask = (((gx - cx) / rx) ** 2 + ((gy - cy) / ry) ** 2 + ((gz - cz) / rz) ** 2) <= 1.0

        seg_vol[mask] = idx_one

    return seg_vol, seg_id_map


def _extract_plane_tile(vol: np.ndarray, plane: str, idx: int) -> np.ndarray:
    """Extract canonical 2D uint8 tile (row=0 top, col=0 left) matching RAS axes."""
    if plane == "axial":
        return np.flipud(vol[:, :, idx].T)
    if plane == "coronal":
        return np.flipud(vol[:, idx, :].T)
    if plane == "sagittal":
        return np.flipud(vol[idx, :, :].T)
    raise ValueError(f"Unknown plane: {plane}")


def _pack_sprite_sheet(
    vol: np.ndarray,
    plane: str,
    indices: list[int],
    cols: int,
    rows: int,
) -> Image.Image:
    sample = _extract_plane_tile(vol, plane, indices[0])
    tile_h, tile_w = sample.shape
    sheet = np.zeros((rows * tile_h, cols * tile_w), dtype=np.uint8)

    for s_idx, vol_idx in enumerate(indices):
        r = s_idx // cols
        c = s_idx % cols
        tile = _extract_plane_tile(vol, plane, vol_idx)
        y0, x0 = r * tile_h, c * tile_w
        sheet[y0 : y0 + tile_h, x0 : x0 + tile_w] = tile

    return Image.fromarray(sheet, mode="L")


def build_mri_assets() -> None:
    OUT_MRI_DIR.mkdir(parents=True, exist_ok=True)
    # Remove stale single-sheet or previous paginated WebP files
    for old_webp in OUT_MRI_DIR.glob("*.webp"):
        old_webp.unlink()

    cerebra_nii = CEREBRA_DIR / "CerebrA.nii"
    cerebra_img = nib.load(str(cerebra_nii))
    shape_1mm = cerebra_img.shape[:3]
    affine_1mm = cerebra_img.affine

    x_origin = float(affine_1mm[0, 3])
    y_origin = float(affine_1mm[1, 3])
    z_origin = float(affine_1mm[2, 3])
    x_max = x_origin + shape_1mm[0] - 1
    y_max = y_origin + shape_1mm[1] - 1
    z_max = z_origin + shape_1mm[2] - 1

    # Exact 0.5 mm RAS grid anchored to identical origin and physical extent as CerebrA 1 mm
    shape_05mm = (
        (shape_1mm[0] - 1) * 2 + 1,
        (shape_1mm[1] - 1) * 2 + 1,
        (shape_1mm[2] - 1) * 2 + 1,
    )  # (385, 457, 385)
    affine_05mm = np.array(
        [
            [0.5, 0.0, 0.0, x_origin],
            [0.0, 0.5, 0.0, y_origin],
            [0.0, 0.0, 0.5, z_origin],
            [0.0, 0.0, 0.0, 1.0],
        ],
        dtype=np.float64,
    )
    hr_ref_img = nib.Nifti1Image(np.zeros(shape_05mm, dtype=np.uint8), affine_05mm)

    print("Fetching/checking 0.5 mm MNI152 2009b/c templates from TemplateFlow...")
    t1_path = _download_if_missing(*TEMPLATEFLOW_FILES["t1"])
    t2_path = _download_if_missing(*TEMPLATEFLOW_FILES["t2"])
    mask_path = _download_if_missing(*TEMPLATEFLOW_FILES["mask"])

    print("Resampling T1w, T2w, and brain mask to exact 0.5 mm RAS grid (385x457x385)...")
    t1_hr = image.resample_to_img(
        str(t1_path), hr_ref_img, interpolation="continuous", force_resample=True, copy_header=True
    )
    t2_hr = image.resample_to_img(
        str(t2_path), hr_ref_img, interpolation="continuous", force_resample=True, copy_header=True
    )
    mask_hr = image.resample_to_img(
        str(mask_path), hr_ref_img, interpolation="nearest", force_resample=True, copy_header=True
    )

    raw_mask_05 = np.asarray(mask_hr.dataobj) > 0.5
    # 4 voxels at 0.5 mm = 2 mm rim to preserve pial boundary and subarachnoid CSF cleanly
    brain_mask_05 = ndimage.binary_dilation(raw_mask_05, iterations=4)
    # Downsample mask onto 1 mm integer coordinates (exact alignment: idx_05 = 2 * idx_1mm)
    brain_mask_1mm = brain_mask_05[::2, ::2, ::2]

    print("Sharpening (3D unsharp mask) and normalizing T1w / T2w...")
    t1_u8 = _sharpen_and_normalize_mri(t1_hr.get_fdata(dtype=np.float32), brain_mask_05, gamma=0.95)
    t2_u8 = _sharpen_and_normalize_mri(t2_hr.get_fdata(dtype=np.float32), brain_mask_05, gamma=1.0)

    print("Building 1 mm 2D structure segmentation volume...")
    seg_u8, seg_id_map = _build_segmentation_volume(cerebra_img)

    nz_mask = np.any(brain_mask_1mm, axis=(0, 1))
    ny_mask = np.any(brain_mask_1mm, axis=(0, 2))
    nx_mask = np.any(brain_mask_1mm, axis=(1, 2))

    def _range_indices(bool_1d: np.ndarray, pad: int = 2) -> list[int]:
        idxs = np.where(bool_1d)[0]
        lo = max(0, int(idxs.min()) - pad)
        hi = min(len(bool_1d) - 1, int(idxs.max()) + pad)
        return list(range(lo, hi + 1))

    plane_configs: dict[str, dict[str, Any]] = {
        "axial": {
            "indices_1mm": _range_indices(nz_mask),
            "origin_mm": z_origin,
            "default_mm": 0,
            "phys_w": float(shape_1mm[0] - 1),
            "phys_h": float(shape_1mm[1] - 1),
            "center_ras": [0.5 * (x_origin + x_max), 0.5 * (y_origin + y_max)],
        },
        "coronal": {
            "indices_1mm": _range_indices(ny_mask),
            "origin_mm": y_origin,
            "default_mm": 0,
            "phys_w": float(shape_1mm[0] - 1),
            "phys_h": float(shape_1mm[2] - 1),
            "center_ras": [0.5 * (x_origin + x_max), 0.5 * (z_origin + z_max)],
        },
        "sagittal": {
            "indices_1mm": _range_indices(nx_mask),
            "origin_mm": x_origin,
            "default_mm": -14,
            "phys_w": float(shape_1mm[1] - 1),
            "phys_h": float(shape_1mm[2] - 1),
            "center_ras": [0.5 * (y_origin + y_max), 0.5 * (z_origin + z_max)],
        },
    }

    meta: dict[str, Any] = {
        "space": "MNI152NLin2009bAsym_0.5mm",
        "resolution_mm": 0.5,
        "grid_shape": list(shape_05mm),
        "ras_bounds": {
            "x": [x_origin, x_max],
            "y": [y_origin, y_max],
            "z": [z_origin, z_max],
        },
        "seg_ids": seg_id_map,
        "planes": {},
    }

    for plane, cfg in plane_configs.items():
        indices_1mm = cfg["indices_1mm"]
        indices_05mm = [i * 2 for i in indices_1mm]
        n_slices = len(indices_1mm)
        slices_mm = [int(round(cfg["origin_mm"] + i)) for i in indices_1mm]

        # Paginated 0.5 mm WebP sheets (fixed SHEET_COLS x SHEET_ROWS per sheet so sheet_w/h are constant)
        t1_files: list[str] = []
        t2_files: list[str] = []
        n_pages = math.ceil(n_slices / TILES_PER_SHEET)

        for page in range(n_pages):
            chunk = indices_05mm[page * TILES_PER_SHEET : (page + 1) * TILES_PER_SHEET]
            t1_sheet = _pack_sprite_sheet(t1_u8, plane, chunk, SHEET_COLS, SHEET_ROWS)
            t2_sheet = _pack_sprite_sheet(t2_u8, plane, chunk, SHEET_COLS, SHEET_ROWS)

            assert t1_sheet.width <= 3850 and t1_sheet.height <= 3850, (
                f"0.5 mm sheet exceeds 3850px bound: {t1_sheet.size}"
            )

            t1_name = f"t1_{plane}_{page}.webp"
            t2_name = f"t2_{plane}_{page}.webp"
            t1_sheet.save(OUT_MRI_DIR / t1_name, format="WEBP", quality=76, method=4)
            t2_sheet.save(OUT_MRI_DIR / t2_name, format="WEBP", quality=76, method=4)
            t1_files.append(t1_name)
            t2_files.append(t2_name)

        # Single-page 1 mm segmentation overlay PNG (tiny footprint)
        seg_cols = math.ceil(math.sqrt(n_slices))
        seg_rows = math.ceil(n_slices / seg_cols)
        seg_sheet = _pack_sprite_sheet(seg_u8, plane, indices_1mm, seg_cols, seg_rows)
        seg_file = f"seg_{plane}.png"
        seg_sheet.save(OUT_MRI_DIR / seg_file, format="PNG", optimize=True)

        tile_h, tile_w = _extract_plane_tile(t1_u8, plane, indices_05mm[0]).shape
        seg_tile_h, seg_tile_w = _extract_plane_tile(seg_u8, plane, indices_1mm[0]).shape

        default_mm = cfg["default_mm"]
        if default_mm < slices_mm[0] or default_mm > slices_mm[-1]:
            default_mm = slices_mm[len(slices_mm) // 2]

        meta["planes"][plane] = {
            "cols": SHEET_COLS,
            "rows": SHEET_ROWS,
            "tiles_per_sheet": TILES_PER_SHEET,
            "tile_w": tile_w,
            "tile_h": tile_h,
            "sheet_w": SHEET_COLS * tile_w,
            "sheet_h": SHEET_ROWS * tile_h,
            "seg_cols": seg_cols,
            "seg_rows": seg_rows,
            "seg_tile_w": seg_tile_w,
            "seg_tile_h": seg_tile_h,
            "phys_w": cfg["phys_w"],
            "phys_h": cfg["phys_h"],
            "center_ras": cfg["center_ras"],
            "slices_mm": slices_mm,
            "min_mm": slices_mm[0],
            "max_mm": slices_mm[-1],
            "default_mm": default_mm,
            "files": {
                "t1": t1_files,
                "t2": t2_files,
                "seg": seg_file,
            },
        }
        print(
            f"  {plane:<9}: {n_slices} slices ({slices_mm[0]}..{slices_mm[-1]} mm), "
            f"0.5mm tile {tile_w}x{tile_h}, {n_pages} sheets of {SHEET_COLS}x{SHEET_ROWS}"
        )

    meta_path = OUT_MRI_DIR / "mri_meta.json"
    meta_path.write_text(json.dumps(meta, indent=2, ensure_ascii=False), encoding="utf-8")

    total_bytes = sum(p.stat().st_size for p in OUT_MRI_DIR.iterdir() if p.is_file())
    total_mb = total_bytes / (1024 * 1024)
    print(f"\n=== 0.5 mm MRI Assets Built ({OUT_MRI_DIR}) ===")
    for p in sorted(OUT_MRI_DIR.iterdir()):
        if p.is_file():
            print(f"  {p.name:<24} {p.stat().st_size / 1024:8.1f} KB")
    print(f"Total web/public/mri/ size: {total_mb:.3f} MB ({total_bytes:,} bytes)")


def rebuild_segmentation_only() -> None:
    """Regenerate only 1 mm seg_*.png overlays and update seg_ids in mri_meta.json."""
    meta_path = OUT_MRI_DIR / "mri_meta.json"
    if not meta_path.exists():
        raise FileNotFoundError(f"{meta_path} not found; run full build_mri_assets() first.")

    meta = json.loads(meta_path.read_text(encoding="utf-8"))
    cerebra_img = nib.load(str(CEREBRA_DIR / "CerebrA.nii"))
    affine_1mm = cerebra_img.affine
    origins = {
        "axial": float(affine_1mm[2, 3]),
        "coronal": float(affine_1mm[1, 3]),
        "sagittal": float(affine_1mm[0, 3]),
    }

    print("Rebuilding 1 mm 2D segmentation volume (seg_*.png)...")
    seg_u8, seg_id_map = _build_segmentation_volume(cerebra_img)
    meta["seg_ids"] = seg_id_map

    for plane, pmeta in meta["planes"].items():
        origin_mm = origins[plane]
        indices_1mm = [int(round(mm - origin_mm)) for mm in pmeta["slices_mm"]]
        n_slices = len(indices_1mm)
        seg_cols = math.ceil(math.sqrt(n_slices))
        seg_rows = math.ceil(n_slices / seg_cols)
        seg_sheet = _pack_sprite_sheet(seg_u8, plane, indices_1mm, seg_cols, seg_rows)
        seg_file = f"seg_{plane}.png"
        seg_sheet.save(OUT_MRI_DIR / seg_file, format="PNG", optimize=True)
        seg_tile_h, seg_tile_w = _extract_plane_tile(seg_u8, plane, indices_1mm[0]).shape
        pmeta["seg_cols"] = seg_cols
        pmeta["seg_rows"] = seg_rows
        pmeta["seg_tile_w"] = seg_tile_w
        pmeta["seg_tile_h"] = seg_tile_h
        pmeta["files"]["seg"] = seg_file
        print(f"  {plane:<9}: updated {seg_file} ({seg_cols}x{seg_rows} tiles, {len(seg_id_map)} IDs)")

    meta_path.write_text(json.dumps(meta, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Updated {meta_path} cleanly.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Build MRI assets for the Mental Health 3D Atlas.")
    parser.add_argument("--seg-only", action="store_true", help="Regenerate seg_*.png and mri_meta.json seg_ids only.")
    args = parser.parse_args()
    if args.seg_only:
        rebuild_segmentation_only()
    else:
        build_mri_assets()
