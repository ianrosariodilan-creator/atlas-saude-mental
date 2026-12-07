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
from build_morpho_glb import (
    BRAINSTEM_LABELS,
    CEREBELLUM_LABELS,
    MORPHO_R1_SPECS,
    OPTIC_CHIASM_LABELS,
)
from build_morpho_r2_glb import MORPHO_R2_SPECS
from build_morpho_r3_glb import MORPHO_R3_SPECS
from build_morpho_r4_glb import MORPHO_R4_SPECS
from build_morpho_r5_glb import ICBM_WM_PATH
from list_labels import STRUCTURE_SPECS, parse_cit168_channels, resolve_aan_labels

MRI_05MM_DIR = DATA_RAW / "mni2009b_05mm"
OUT_MRI_DIR = REPO_ROOT / "web" / "public" / "mri"
HCP1065_META_PATH = REPO_ROOT / "web" / "public" / "data" / "hcp1065_r5_tracts.json"
HCP1065_BIN_PATH = REPO_ROOT / "web" / "public" / "data" / "hcp1065_r5_tracts.bin"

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


def _rasterize_hcp1065_tracts(
    shape_1mm: tuple[int, int, int],
    affine_1mm: np.ndarray,
) -> dict[str, np.ndarray]:
    """Rasterize 5 HCP1065 R5 bundles from binary polydata onto the 1 mm CerebrA grid."""
    if not HCP1065_META_PATH.exists() or not HCP1065_BIN_PATH.exists():
        raise FileNotFoundError(
            f"Missing HCP1065 tract assets ({HCP1065_META_PATH} / {HCP1065_BIN_PATH})"
        )

    meta = json.loads(HCP1065_META_PATH.read_text(encoding="utf-8"))
    raw_i16 = np.fromfile(HCP1065_BIN_PATH, dtype=np.int16).reshape(-1, 3)
    scale = float(meta.get("scale", 0.01))
    points_ras = raw_i16.astype(np.float32) * scale

    nx, ny, nz = shape_1mm
    x0, y0, z0 = float(affine_1mm[0, 3]), float(affine_1mm[1, 3]), float(affine_1mm[2, 3])
    t_steps = np.linspace(0.0, 1.0, 12, dtype=np.float32)[None, :, None]
    masks: dict[str, np.ndarray] = {}

    for bundle in meta.get("bundles", []):
        bid = bundle["id"]
        bmask = np.zeros((nx, ny, nz), dtype=bool)
        for part in bundle.get("parts", []):
            cursor = int(part["pointOffset"])
            for length in part.get("lengths", []):
                L = int(length)
                line = points_ras[cursor : cursor + L]
                cursor += L
                if L < 2:
                    continue
                seg = line[:-1, None, :] * (1.0 - t_steps) + line[1:, None, :] * t_steps
                samples = seg.reshape(-1, 3)
                ii = np.round(samples[:, 0] - x0).astype(np.int32)
                jj = np.round(samples[:, 1] - y0).astype(np.int32)
                kk = np.round(samples[:, 2] - z0).astype(np.int32)
                in_bounds = (
                    (ii >= 0) & (ii < nx) &
                    (jj >= 0) & (jj < ny) &
                    (kk >= 0) & (kk < nz)
                )
                bmask[ii[in_bounds], jj[in_bounds], kk[in_bounds]] = True
        masks[bid] = ndimage.binary_dilation(bmask, iterations=1)

    return masks


def _build_morpho_spec_mask(
    sid: str,
    spec: dict[str, Any],
    cerebra_data: np.ndarray,
    gy: np.ndarray,
    gz: np.ndarray,
    brainstem_mask: np.ndarray,
    cerebellum_mask: np.ndarray,
) -> np.ndarray:
    kind = spec["kind"]
    if kind == "cerebral_labels":
        return np.isin(cerebra_data, spec["lh_labels"] + spec["rh_labels"])
    if kind in ("cerebral_y", "ventricle_y"):
        mask = np.isin(cerebra_data, spec["lh_labels"] + spec["rh_labels"])
        if spec.get("y_min") is not None:
            mask &= gy >= float(spec["y_min"])
        if spec.get("y_max") is not None:
            mask &= gy < float(spec["y_max"])
        return mask
    if kind == "brainstem_z":
        mask = brainstem_mask.copy()
        if spec.get("z_min") is not None:
            mask &= gz >= float(spec["z_min"])
        if spec.get("z_max") is not None:
            mask &= gz < float(spec["z_max"])
        return mask
    if kind == "cerebellum_full":
        return cerebellum_mask.copy()
    if kind == "cerebellum_yz":
        rule = spec["rule"]
        if rule == "sca":
            return cerebellum_mask & (gz >= -35.0)
        if rule == "aica":
            return cerebellum_mask & (gz < -35.0) & (gy >= -56.0)
        if rule == "pica":
            return cerebellum_mask & (gz < -35.0) & (gy < -56.0)
        raise ValueError(f"Unknown cerebellum rule for {sid}: {rule}")
    if kind == "optic_chiasm":
        return np.isin(cerebra_data, OPTIC_CHIASM_LABELS)
    raise ValueError(f"Unknown Morpho spec kind for {sid}: {kind}")


def _build_segmentation_volumes(
    cerebra_img: nib.Nifti1Image,
) -> tuple[np.ndarray, np.ndarray, list[dict[str, Any]], dict[str, str]]:
    """Build 5 disjoint RGB segmentation channels (seg_*.png + seg_morpho_*.png) on the 1 mm CerebrA grid."""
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
    x_origin, y_origin, z_origin = (
        float(cerebra_img.affine[0, 3]),
        float(cerebra_img.affine[1, 3]),
        float(cerebra_img.affine[2, 3]),
    )

    brainstem_mask = np.isin(cerebra_data, BRAINSTEM_LABELS)
    cerebellum_mask = np.isin(cerebra_data, CEREBELLUM_LABELS)

    def _base_spec_mask(sid: str) -> np.ndarray:
        spec = STRUCTURE_SPECS[sid]
        src = spec["source"]
        if src == "cerebra":
            return np.isin(cerebra_data, spec["lh_labels"] + spec["rh_labels"])
        if src == "cit168":
            prob = np.zeros((nx, ny, nz), dtype=np.float32)
            for ch in spec["channels"]:
                prob += cit_data[..., cit_channels[ch]]
            return prob > 0.25
        if src == "aan_or_anchor":
            mask = np.zeros((nx, ny, nz), dtype=bool)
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
            return mask
        if src == "anchor":
            anchor = spec["fallback_anchor"]
            cx, cy, cz = anchor["centers_ras"]["center"]
            rx, ry, rz = anchor["radii_mm"]
            return (((gx - cx) / rx) ** 2 + ((gy - cy) / ry) ** 2 + ((gz - cz) / rz) ** 2) <= 1.0
        raise ValueError(f"Unknown base structure source for {sid}: {src}")

    def _cit_single_mask(channels: list[str]) -> np.ndarray:
        prob = np.zeros((nx, ny, nz), dtype=np.float32)
        for ch in channels:
            prob += cit_data[..., cit_channels[ch]]
        return prob > 0.25

    def _r5_cc_genu_mask() -> np.ndarray:
        if not ICBM_WM_PATH.exists():
            raise FileNotFoundError(f"ICBM152 2009 WM NIfTI not found at {ICBM_WM_PATH}")
        wm_img = nib.load(str(ICBM_WM_PATH))
        wm_data = np.asarray(wm_img.dataobj)
        wnx, wny, wnz = wm_data.shape[:3]
        wi, wj, wk = np.meshgrid(
            np.arange(wnx, dtype=np.float32),
            np.arange(wny, dtype=np.float32),
            np.arange(wnz, dtype=np.float32),
            indexing="ij",
        )
        w_aff = wm_img.affine
        wx = w_aff[0, 0] * wi + w_aff[0, 1] * wj + w_aff[0, 2] * wk + w_aff[0, 3]
        wy = w_aff[1, 0] * wi + w_aff[1, 1] * wj + w_aff[1, 2] * wk + w_aff[1, 3]
        wz = w_aff[2, 0] * wi + w_aff[2, 1] * wj + w_aff[2, 2] * wk + w_aff[2, 3]
        raw_mask = (
            (wm_data > 0.78)
            & (np.abs(wx) <= 16.0)
            & (wy >= 12.0)
            & (wy <= 36.0)
            & (wz >= -6.0)
            & (wz <= 24.0)
        )
        lbl, num_comp = ndimage.label(raw_mask)
        assert num_comp > 0, "No connected component found for r5_cc_genu"
        sizes = [(int((lbl == i).sum()), i) for i in range(1, num_comp + 1)]
        sizes.sort(reverse=True)
        top_mask = lbl == sizes[0][1]
        ci = np.round(wx[top_mask] - x_origin).astype(np.int32)
        cj = np.round(wy[top_mask] - y_origin).astype(np.int32)
        ck = np.round(wz[top_mask] - z_origin).astype(np.int32)
        valid = (ci >= 0) & (ci < nx) & (cj >= 0) & (cj < ny) & (ck >= 0) & (ck < nz)
        out_mask = np.zeros((nx, ny, nz), dtype=bool)
        out_mask[ci[valid], cj[valid], ck[valid]] = True
        return out_mask

    hcp_masks = _rasterize_hcp1065_tracts((nx, ny, nz), cerebra_img.affine)

    seg_rgb = np.zeros((nx, ny, nz, 3), dtype=np.uint8)
    seg_morpho_rgb = np.zeros((nx, ny, nz, 3), dtype=np.uint8)
    seg_layers: list[dict[str, Any]] = []

    def _populate_layer(
        target_arr: np.ndarray,
        sheet_key: str,
        channel: int,
        entries: list[tuple[str, np.ndarray]],
    ) -> dict[str, str]:
        id_map: dict[str, str] = {}
        vol_ch = target_arr[..., channel]
        for idx_one, (sid, mask) in enumerate(entries, start=1):
            assert idx_one <= 255, f"Channel overflow on {sheet_key}[{channel}]: {idx_one}"
            id_map[str(idx_one)] = sid
            vol_ch[mask] = idx_one
        for idx_one, (sid, _) in enumerate(entries, start=1):
            vox = int(np.sum(vol_ch == idx_one))
            assert vox > 0, f"Empty mask after channel write for {sid} in {sheet_key}[{channel}]"
        seg_layers.append({"sheet": sheet_key, "channel": channel, "ids": id_map})
        return id_map

    # Layer 0 (seg.R): 39 mutually disjoint core + granular cortical + parasellar ROIs
    l0_entries: list[tuple[str, np.ndarray]] = []
    for sid in TARGET_STRUCTURE_ORDER[:6]:
        l0_entries.append((sid, _base_spec_mask(sid)))
    l0_entries.extend([
        ("r3_sfg", _build_morpho_spec_mask("r3_sfg", MORPHO_R3_SPECS["r3_sfg"], cerebra_data, gy, gz, brainstem_mask, cerebellum_mask)),
        ("r4_ifg_orbitalis", _build_morpho_spec_mask("r4_ifg_orbitalis", MORPHO_R4_SPECS["r4_ifg_orbitalis"], cerebra_data, gy, gz, brainstem_mask, cerebellum_mask)),
        ("r5_pcc_precuneus", np.isin(cerebra_data, [47, 31, 98, 82])),
        ("r2_gyrus_postcentral", _build_morpho_spec_mask("r2_gyrus_postcentral", MORPHO_R2_SPECS["r2_gyrus_postcentral"], cerebra_data, gy, gz, brainstem_mask, cerebellum_mask)),
        ("r3_heschl", _build_morpho_spec_mask("r3_heschl", MORPHO_R3_SPECS["r3_heschl"], cerebra_data, gy, gz, brainstem_mask, cerebellum_mask)),
        ("r4_entorhinal", _build_morpho_spec_mask("r4_entorhinal", MORPHO_R4_SPECS["r4_entorhinal"], cerebra_data, gy, gz, brainstem_mask, cerebellum_mask)),
        ("r4_parahippocampal_gyrus", _build_morpho_spec_mask("r4_parahippocampal_gyrus", MORPHO_R4_SPECS["r4_parahippocampal_gyrus"], cerebra_data, gy, gz, brainstem_mask, cerebellum_mask)),
        ("r4_temporal_pole", _build_morpho_spec_mask("r4_temporal_pole", MORPHO_R4_SPECS["r4_temporal_pole"], cerebra_data, gy, gz, brainstem_mask, cerebellum_mask)),
        ("optic_chiasm", _build_morpho_spec_mask("optic_chiasm", MORPHO_R1_SPECS["optic_chiasm"], cerebra_data, gy, gz, brainstem_mask, cerebellum_mask)),
    ])
    # Ventricles (lateral_ventricles, third_ventricle, fourth_ventricle)
    for sid in TARGET_STRUCTURE_ORDER[6:9]:
        l0_entries.append((sid, _base_spec_mask(sid)))
    # Limbic, CIT168, AAN, neuroendocrine (+ mammillary right after hypothalamus)
    for sid in TARGET_STRUCTURE_ORDER[9:]:
        l0_entries.append((sid, _base_spec_mask(sid)))
        if sid == "hypothalamus":
            l0_entries.append(("mammillary", _cit_single_mask(MORPHO_R2_SPECS["mammillary"]["channels"])))
    seg_id_map = _populate_layer(seg_rgb, "seg", 0, l0_entries)

    # Layer 1 (seg.G): 17 mutually disjoint Morpho gyri, cingulate, ventricles & brainstem/cerebellum
    l1_ids = [
        "r3_mfg",
        "r3_ifg",
        "r3_ofc_gyri",
        "r2_gyrus_precentral",
        "r3_stg",
        "r3_mtg",
        "r3_itg_fusiform",
        "r2_parahippocampal",
        "r2_cingulate_full",
        "r3_flv",
        "r3_lv_body",
        "r3_olv_atrium",
        "r3_tlv",
        "r2_mesencefalo",
        "r2_ponte",
        "r2_bulbo",
        "r2_cerebelo",
    ]
    l1_specs = {**MORPHO_R2_SPECS, **MORPHO_R3_SPECS}
    l1_entries = [
        (sid, _build_morpho_spec_mask(sid, l1_specs[sid], cerebra_data, gy, gz, brainstem_mask, cerebellum_mask))
        for sid in l1_ids
    ]
    _populate_layer(seg_rgb, "seg", 1, l1_entries)

    # Layer 2 (seg.B): 9 mutually disjoint Morpho R1 arterial territories
    l2_ids = [
        "terr_aca",
        "terr_acm",
        "terr_acp",
        "terr_mesencefalo",
        "terr_ponte",
        "terr_bulbo",
        "terr_cerebelo_sca",
        "terr_cerebelo_aica",
        "terr_cerebelo_pica",
    ]
    l2_entries = [
        (sid, _build_morpho_spec_mask(sid, MORPHO_R1_SPECS[sid], cerebra_data, gy, gz, brainstem_mask, cerebellum_mask))
        for sid in l2_ids
    ]
    _populate_layer(seg_rgb, "seg", 2, l2_entries)

    # Layer 3 (seg_morpho.R): 3 mutually disjoint macro lobes & R5 corpus callosum genu
    l3_entries = [
        ("r2_lobe_frontal", _build_morpho_spec_mask("r2_lobe_frontal", MORPHO_R2_SPECS["r2_lobe_frontal"], cerebra_data, gy, gz, brainstem_mask, cerebellum_mask)),
        ("r2_lobe_temporal", _build_morpho_spec_mask("r2_lobe_temporal", MORPHO_R2_SPECS["r2_lobe_temporal"], cerebra_data, gy, gz, brainstem_mask, cerebellum_mask)),
        ("r5_cc_genu", _r5_cc_genu_mask()),
    ]
    _populate_layer(seg_morpho_rgb, "seg_morpho", 0, l3_entries)

    # Layer 4 (seg_morpho.G): 5 HCP1065 R5 white-matter tract bundles
    l4_ids = ["hcp_atr", "hcp_cc_genu", "hcp_cingulum", "hcp_uf", "hcp_fornix"]
    l4_entries = [(sid, hcp_masks[sid]) for sid in l4_ids]
    _populate_layer(seg_morpho_rgb, "seg_morpho", 1, l4_entries)

    total_ids = sum(len(layer["ids"]) for layer in seg_layers)
    print(f"  Built 5 segmentation channels with {total_ids} verified non-empty IDs.")
    return seg_rgb, seg_morpho_rgb, seg_layers, seg_id_map


def _extract_plane_tile(vol: np.ndarray, plane: str, idx: int) -> np.ndarray:
    """Extract canonical 2D uint8 (H, W) or RGB (H, W, C) tile matching RAS axes."""
    if plane == "axial":
        raw = vol[:, :, idx]
    elif plane == "coronal":
        raw = vol[:, idx, :]
    elif plane == "sagittal":
        raw = vol[idx, :, :]
    else:
        raise ValueError(f"Unknown plane: {plane}")
    return np.flipud(np.swapaxes(raw, 0, 1))


def _pack_sprite_sheet(
    vol: np.ndarray,
    plane: str,
    indices: list[int],
    cols: int,
    rows: int,
) -> Image.Image:
    sample = _extract_plane_tile(vol, plane, indices[0])
    if sample.ndim == 3:
        tile_h, tile_w, channels = sample.shape
        sheet = np.zeros((rows * tile_h, cols * tile_w, channels), dtype=np.uint8)
        mode = "RGB"
    else:
        tile_h, tile_w = sample.shape
        sheet = np.zeros((rows * tile_h, cols * tile_w), dtype=np.uint8)
        mode = "L"

    for s_idx, vol_idx in enumerate(indices):
        r = s_idx // cols
        c = s_idx % cols
        tile = _extract_plane_tile(vol, plane, vol_idx)
        y0, x0 = r * tile_h, c * tile_w
        sheet[y0 : y0 + tile_h, x0 : x0 + tile_w] = tile

    return Image.fromarray(sheet, mode=mode)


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

    print("Building 1 mm 2D structure segmentation volumes...")
    seg_rgb, seg_morpho_rgb, seg_layers, seg_id_map = _build_segmentation_volumes(cerebra_img)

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
        "seg_layers": seg_layers,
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

        # Single-page 1 mm segmentation overlay PNGs (lossless RGB multi-channel)
        seg_cols = math.ceil(math.sqrt(n_slices))
        seg_rows = math.ceil(n_slices / seg_cols)
        seg_sheet = _pack_sprite_sheet(seg_rgb, plane, indices_1mm, seg_cols, seg_rows)
        seg_file = f"seg_{plane}.png"
        seg_sheet.save(OUT_MRI_DIR / seg_file, format="PNG", optimize=True)
        seg_morpho_sheet = _pack_sprite_sheet(seg_morpho_rgb, plane, indices_1mm, seg_cols, seg_rows)
        seg_morpho_file = f"seg_morpho_{plane}.png"
        seg_morpho_sheet.save(OUT_MRI_DIR / seg_morpho_file, format="PNG", optimize=True)

        tile_h, tile_w = _extract_plane_tile(t1_u8, plane, indices_05mm[0]).shape
        seg_tile_h, seg_tile_w = _extract_plane_tile(seg_rgb, plane, indices_1mm[0]).shape[:2]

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
                "seg_morpho": seg_morpho_file,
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

    print("Rebuilding 1 mm 2D multi-layer segmentation volumes (seg_*.png + seg_morpho_*.png)...")
    seg_rgb, seg_morpho_rgb, seg_layers, seg_id_map = _build_segmentation_volumes(cerebra_img)
    meta["seg_ids"] = seg_id_map
    meta["seg_layers"] = seg_layers

    for plane, pmeta in meta["planes"].items():
        origin_mm = origins[plane]
        indices_1mm = [int(round(mm - origin_mm)) for mm in pmeta["slices_mm"]]
        n_slices = len(indices_1mm)
        seg_cols = math.ceil(math.sqrt(n_slices))
        seg_rows = math.ceil(n_slices / seg_cols)
        seg_sheet = _pack_sprite_sheet(seg_rgb, plane, indices_1mm, seg_cols, seg_rows)
        seg_file = f"seg_{plane}.png"
        seg_sheet.save(OUT_MRI_DIR / seg_file, format="PNG", optimize=True)

        seg_morpho_sheet = _pack_sprite_sheet(seg_morpho_rgb, plane, indices_1mm, seg_cols, seg_rows)
        seg_morpho_file = f"seg_morpho_{plane}.png"
        seg_morpho_sheet.save(OUT_MRI_DIR / seg_morpho_file, format="PNG", optimize=True)

        seg_tile_h, seg_tile_w = _extract_plane_tile(seg_rgb, plane, indices_1mm[0]).shape[:2]
        pmeta["seg_cols"] = seg_cols
        pmeta["seg_rows"] = seg_rows
        pmeta["seg_tile_w"] = seg_tile_w
        pmeta["seg_tile_h"] = seg_tile_h
        pmeta["files"]["seg"] = seg_file
        pmeta["files"]["seg_morpho"] = seg_morpho_file
        total_ids = sum(len(layer["ids"]) for layer in seg_layers)
        print(
            f"  {plane:<9}: updated {seg_file} + {seg_morpho_file} "
            f"({seg_cols}x{seg_rows} tiles, {total_ids} IDs across {len(seg_layers)} channels)"
        )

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
