"""Fetch and process HCP1065 population-averaged tractography bundles for Roteiro 5.

Follows .agent/rules/neuro-rules.md and .agent/rules/atlas-invariants.md:
- Raw HCP1065 streamlines stored under data/raw/hcp1065/ (gitignored)
- Unified MNI152 2009c / ICBM152 2009 RAS coordinate space (verified with strict bounds)
- 1.5 mm arc-length resampling + orientation-invariant 12-pt Farthest-Point Sampling (FPS)
- Quantized int16 @ 0.01 mm binary bundle -> web/public/data/hcp1065_r5_tracts.{bin,json}
"""

from __future__ import annotations

import argparse
import gzip
import json
import re
import tempfile
import zipfile
from pathlib import Path
from typing import Any

import nibabel as nib
import numpy as np
import requests

REPO_ROOT = Path(__file__).resolve().parents[1]
RAW_DIR = REPO_ROOT / "data" / "raw" / "hcp1065"
ZIP_PATH = RAW_DIR / "hcp1065_avg_tracts_trk.zip"
OUT_BIN = REPO_ROOT / "web" / "public" / "data" / "hcp1065_r5_tracts.bin"
OUT_META = REPO_ROOT / "web" / "public" / "data" / "hcp1065_r5_tracts.json"

PRIMARY_ZIP_URL = "https://github.com/data-others/atlas/releases/download/hcp1065/hcp1065_avg_tracts_trk.zip"
RELEASES_API_URL = "https://api.github.com/repos/data-others/atlas/releases"

# ICBM152 2009a Nonlinear Asymmetric 1mm RAS affine used by DSI Studio HCP1065
# (origin offset verified dynamically against UF_L, UF_R and Forceps Minor centroids)
DSI_ICBM152_OFFSET = np.array([78.0, 76.0, -50.0], dtype=np.float64)


def fetch_hcp1065_zip(force: bool = False) -> Path:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    if ZIP_PATH.exists() and ZIP_PATH.stat().st_size > 1_000_000 and not force:
        print(f"Using cached HCP1065 zip: {ZIP_PATH} ({ZIP_PATH.stat().st_size / (1024 * 1024):.2f} MB)")
        return ZIP_PATH

    urls_to_try = [PRIMARY_ZIP_URL]
    try:
        resp_api = requests.get(RELEASES_API_URL, headers={"Accept": "application/vnd.github.v3+json"}, timeout=30)
        if resp_api.ok:
            for rel in resp_api.json():
                tag = str(rel.get("tag_name", "")).lower()
                if "hcp1065" in tag or "1065" in tag:
                    for asset in rel.get("assets", []):
                        name = str(asset.get("name", "")).lower()
                        dl = asset.get("browser_download_url")
                        if dl and "trk" in name and name.endswith(".zip") and dl not in urls_to_try:
                            urls_to_try.append(dl)
    except Exception as exc:
        print(f"  [WARN] GitHub releases API lookup failed ({exc}); trying primary URL directly.")

    last_err: Exception | None = None
    for url in urls_to_try:
        try:
            print(f"Downloading HCP1065 tractography from {url} ...")
            with requests.get(url, stream=True, timeout=120) as r:
                r.raise_for_status()
                tmp_path = ZIP_PATH.with_suffix(".zip.part")
                with tmp_path.open("wb") as f:
                    for chunk in r.iter_content(chunk_size=1024 * 1024):
                        if chunk:
                            f.write(chunk)
                tmp_path.replace(ZIP_PATH)
            print(f"Saved {ZIP_PATH} ({ZIP_PATH.stat().st_size / (1024 * 1024):.2f} MB)")
            return ZIP_PATH
        except Exception as exc:
            last_err = exc
            print(f"  [WARN] Failed {url}: {exc}")

    raise RuntimeError(f"Could not download HCP1065 tractography archive: {last_err}")


def _stem_from_member(member_name: str) -> str:
    base = Path(member_name).name
    for suf in (".trk.gz", ".trk"):
        if base.lower().endswith(suf):
            return base[: -len(suf)]
    return base


def _load_trk_from_zip(zf: zipfile.ZipFile, member_name: str) -> tuple[list[np.ndarray], dict[str, Any]]:
    raw_bytes = zf.read(member_name)
    is_gz = member_name.lower().endswith(".gz")
    if is_gz:
        raw_bytes = gzip.decompress(raw_bytes)
    with tempfile.NamedTemporaryFile(suffix=".trk", delete=False) as tf:
        tf.write(raw_bytes)
        tmp_path = Path(tf.name)
    try:
        trk = nib.streamlines.load(str(tmp_path))
        streamlines = [np.asarray(s, dtype=np.float64) for s in trk.streamlines if len(s) >= 2]
        header = dict(trk.header) if hasattr(trk, "header") else {}
        return streamlines, header
    finally:
        if tmp_path.exists():
            tmp_path.unlink()


def _detect_and_map_to_mni_ras(
    uf_left: list[np.ndarray],
    uf_right: list[np.ndarray],
    cc_minor: list[np.ndarray],
    header: dict[str, Any],
) -> tuple[str, Any]:
    """Ensure coordinates are in MNI152 2009a/c RAS (X: L<0, R>0; Y: A>0; Z: S>0)."""
    pts_l = np.vstack(uf_left)
    pts_r = np.vstack(uf_right)
    pts_cc = np.vstack(cc_minor)
    mean_l = pts_l.mean(axis=0)
    mean_r = pts_r.mean(axis=0)
    mean_cc = pts_cc.mean(axis=0)
    print(f"  Raw means -> UF_L={np.round(mean_l, 2).tolist()}, UF_R={np.round(mean_r, 2).tolist()}, CC_Minor={np.round(mean_cc, 2).tolist()}")

    # Case 1: Already MNI RAS (left X < -15, right X > +15, UF Y > 0, CC Y > +15)
    if mean_l[0] < -15.0 and mean_r[0] > 15.0 and mean_l[1] > 0.0 and mean_cc[1] > 15.0:
        return "already_mni_ras", lambda pts: pts

    # Case 2: DSI Studio 1mm voxel/LPS coordinates in ICBM152 2009a (mean_l[0] > 78, mean_r[0] < 78)
    if mean_l[0] > 78.0 and mean_r[0] < 78.0 and mean_r[0] > 20.0:
        def _dsi_to_ras(pts: np.ndarray) -> np.ndarray:
            out = np.empty_like(pts)
            out[:, 0] = DSI_ICBM152_OFFSET[0] - pts[:, 0]
            out[:, 1] = DSI_ICBM152_OFFSET[1] - pts[:, 1]
            out[:, 2] = pts[:, 2] + DSI_ICBM152_OFFSET[2]
            return out
        return "dsi_studio_icbm152_lps_to_ras", _dsi_to_ras

    # Case 3: Positive voxel box in RAS orientation (mean_l[0] < mean_r[0], all positive)
    vox_to_ras = header.get("voxel_to_rasmm")
    if vox_to_ras is not None:
        aff = np.asarray(vox_to_ras, dtype=np.float64)
        test_l = (aff[:3, :3] @ mean_l) + aff[:3, 3]
        test_r = (aff[:3, :3] @ mean_r) + aff[:3, 3]
        if test_l[0] < -15.0 and test_r[0] > 15.0 and test_l[1] > 0.0:
            def _aff_to_ras(pts: np.ndarray) -> np.ndarray:
                return (pts @ aff[:3, :3].T) + aff[:3, 3]
            return "header_voxel_to_rasmm", _aff_to_ras

    raise RuntimeError(
        f"Unrecognized coordinate space for HCP1065 .trk: UF_L={mean_l.tolist()}, UF_R={mean_r.tolist()}, CC={mean_cc.tolist()}"
    )


def _resample_arc_length(streamline: np.ndarray, step_mm: float = 1.5, min_len_mm: float = 6.0) -> np.ndarray | None:
    diffs = np.diff(streamline, axis=0)
    seg_lens = np.linalg.norm(diffs, axis=1)
    cum_len = np.concatenate([[0.0], np.cumsum(seg_lens)])
    total_len = float(cum_len[-1])
    if total_len < min_len_mm or not np.isfinite(total_len):
        return None
    n_pts = max(4, int(np.ceil(total_len / step_mm)) + 1)
    target_s = np.linspace(0.0, total_len, n_pts)
    out = np.empty((n_pts, 3), dtype=np.float64)
    for dim in range(3):
        out[:, dim] = np.interp(target_s, cum_len, streamline[:, dim])
    return out


def _descriptor_12pt(streamline: np.ndarray) -> np.ndarray:
    diffs = np.diff(streamline, axis=0)
    seg_lens = np.linalg.norm(diffs, axis=1)
    cum_len = np.concatenate([[0.0], np.cumsum(seg_lens)])
    total_len = float(cum_len[-1])
    target_s = np.linspace(0.0, total_len, 12)
    desc = np.empty((12, 3), dtype=np.float64)
    for dim in range(3):
        desc[:, dim] = np.interp(target_s, cum_len, streamline[:, dim])
    return desc


def _fps_select_orientation_invariant(
    streamlines: list[np.ndarray],
    target_count: int,
    seed: int = 42,
) -> list[np.ndarray]:
    if len(streamlines) <= target_count:
        return streamlines

    n = len(streamlines)
    desc_fwd = np.stack([_descriptor_12pt(s).reshape(-1) for s in streamlines], axis=0)
    desc_rev = np.stack([_descriptor_12pt(s[::-1]).reshape(-1) for s in streamlines], axis=0)

    # Start from the streamline closest to the bundle median centroid to anchor core + expand to envelope
    centroid = desc_fwd.mean(axis=0)
    start_idx = int(np.argmin(np.linalg.norm(desc_fwd - centroid, axis=1)))
    selected = [start_idx]

    min_dist_sq = np.full(n, np.inf, dtype=np.float64)
    chosen_mask = np.zeros(n, dtype=bool)
    chosen_mask[start_idx] = True

    def _update_dists(idx: int) -> None:
        v = desc_fwd[idx]
        d_fwd = np.sum((desc_fwd - v) ** 2, axis=1)
        d_rev = np.sum((desc_rev - v) ** 2, axis=1)
        d_min = np.minimum(d_fwd, d_rev)
        np.minimum(min_dist_sq, d_min, out=min_dist_sq)

    _update_dists(start_idx)
    for _ in range(target_count - 1):
        masked = np.where(chosen_mask, -1.0, min_dist_sq)
        next_idx = int(np.argmax(masked))
        if masked[next_idx] <= 0.0:
            break
        selected.append(next_idx)
        chosen_mask[next_idx] = True
        _update_dists(next_idx)

    return [streamlines[i] for i in selected]


def _filter_cc_forceps_minor(streamlines: list[np.ndarray]) -> list[np.ndarray]:
    """Extract anterior genu / Forceps Minor streamlines crossing midline at Y >= 16, Z <= 26."""
    kept: list[np.ndarray] = []
    for s in streamlines:
        if len(s) < 2:
            continue
        mid_idx = int(np.argmin(np.abs(s[:, 0])))
        mid_pt = s[mid_idx]
        if abs(mid_pt[0]) <= 8.0 and mid_pt[1] >= 16.0 and mid_pt[2] <= 26.0:
            kept.append(s)
    return kept


def _pick_members(members: list[str]) -> dict[str, dict[str, list[str]]]:
    """Map HCP1065 zip members to the 5 Roteiro 5 bundles."""
    by_stem = {_stem_from_member(m).lower(): m for m in members if m.lower().endswith((".trk", ".trk.gz"))}

    def find_exact_or_regex(patterns: list[str]) -> list[str]:
        hits: list[str] = []
        for stem, full in sorted(by_stem.items()):
            if any(re.fullmatch(pat, stem) for pat in patterns):
                hits.append(full)
        return hits

    mapping = {
        "hcp_uf": {
            "left": find_exact_or_regex([r"uf_l"]),
            "right": find_exact_or_regex([r"uf_r"]),
        },
        "hcp_cc_genu": {
            "commissural": find_exact_or_regex([r"cc_forcepsminor", r"cc"]),
        },
        "hcp_cingulum": {
            "left": find_exact_or_regex([r"c_fph_l", r"c_fp_l"]),
            "right": find_exact_or_regex([r"c_fph_r", r"c_fp_r"]),
        },
        "hcp_atr": {
            "left": find_exact_or_regex([r"tr_a_l", r"atr_l"]),
            "right": find_exact_or_regex([r"tr_a_r", r"atr_r"]),
        },
        "hcp_fornix": {
            "left": find_exact_or_regex([r"f_l", r"fornix_l"]),
            "right": find_exact_or_regex([r"f_r", r"fornix_r"]),
        },
    }

    for bid, parts in mapping.items():
        for hemi, files in parts.items():
            if not files:
                sample = sorted(by_stem.keys())[:40]
                raise RuntimeError(f"Could not match HCP1065 members for {bid}.{hemi}. Sample stems: {sample}")
            print(f"  Matched {bid}.{hemi}: {[Path(f).name for f in files]}")
    return mapping


def _centroids_from_points(pts: np.ndarray, commissural: bool = False) -> dict[str, dict[str, float]]:
    if commissural:
        left_pts = pts[pts[:, 0] < 0]
        right_pts = pts[pts[:, 0] > 0]
        c_l = left_pts.mean(axis=0) if len(left_pts) else pts.mean(axis=0)
        c_r = right_pts.mean(axis=0) if len(right_pts) else pts.mean(axis=0)
        mid_pts = pts[np.abs(pts[:, 0]) <= 6.0]
        c_mid = mid_pts.mean(axis=0) if len(mid_pts) else 0.5 * (c_l + c_r)
        return {
            "left": {"x": round(float(c_l[0]), 2), "y": round(float(c_l[1]), 2), "z": round(float(c_l[2]), 2)},
            "right": {"x": round(float(c_r[0]), 2), "y": round(float(c_r[1]), 2), "z": round(float(c_r[2]), 2)},
            "center": {"x": round(float(c_mid[0]), 2), "y": round(float(c_mid[1]), 2), "z": round(float(c_mid[2]), 2)},
        }
    return {}


def process_hcp1065() -> None:
    if not ZIP_PATH.exists():
        raise FileNotFoundError(f"Missing {ZIP_PATH}. Run with --fetch-only first.")

    bundle_defs = [
        {
            "id": "hcp_uf",
            "name": "Fascículo Uncinado (UF)",
            "shortName": "Fascículo Uncinado",
            "commissural": False,
            "target_per_part": 260,
        },
        {
            "id": "hcp_cc_genu",
            "name": "Joelho do Corpo Caloso / Forceps Minor (gcc)",
            "shortName": "Forceps Minor / Joelho CC",
            "commissural": True,
            "target_per_part": 360,
        },
        {
            "id": "hcp_cingulum",
            "name": "Feixe do Cíngulo (CG)",
            "shortName": "Feixe do Cíngulo",
            "commissural": False,
            "target_per_part": 260,
        },
        {
            "id": "hcp_atr",
            "name": "Radiação Talâmica Anterior (ATR)",
            "shortName": "Radiação Talâmica Ant.",
            "commissural": False,
            "target_per_part": 260,
        },
        {
            "id": "hcp_fornix",
            "name": "Fórnix",
            "shortName": "Fórnix",
            "commissural": False,
            "target_per_part": 260,
        },
    ]

    with zipfile.ZipFile(ZIP_PATH, "r") as zf:
        members = zf.namelist()
        print(f"Inspecting {ZIP_PATH.name} ({len(members)} entries) ...")
        mapping = _pick_members(members)

        # Load reference bundles first to detect exact coordinate convention
        uf_l_raw, hdr = _load_trk_from_zip(zf, mapping["hcp_uf"]["left"][0])
        uf_r_raw, _ = _load_trk_from_zip(zf, mapping["hcp_uf"]["right"][0])
        cc_raw_all, _ = _load_trk_from_zip(zf, mapping["hcp_cc_genu"]["commissural"][0])
        cc_raw = _filter_cc_forceps_minor(cc_raw_all) if len(cc_raw_all) > 8000 else cc_raw_all
        coord_mode, to_ras = _detect_and_map_to_mni_ras(uf_l_raw, uf_r_raw, cc_raw, hdr)
        print(f"Coordinate mapping mode: {coord_mode}")

        all_int16_chunks: list[np.ndarray] = []
        point_cursor = 0
        bundles_meta: list[dict[str, Any]] = []

        for bdef in bundle_defs:
            bid = bdef["id"]
            parts_meta: list[dict[str, Any]] = []
            part_centroids: dict[str, dict[str, float]] = {}
            all_bundle_pts: list[np.ndarray] = []

            for hemi, file_list in mapping[bid].items():
                selected: list[np.ndarray] = []
                raw_count = 0
                resampled_count = 0
                if len(file_list) > 1:
                    # Balance sub-bundles (e.g. C_FPH + C_FP) proportionally
                    per_file = [110, bdef["target_per_part"] - 110]
                    for idx_f, member in enumerate(file_list):
                        loaded, _ = _load_trk_from_zip(zf, member)
                        raw_count += len(loaded)
                        res_f = []
                        for s in loaded:
                            rs = _resample_arc_length(to_ras(s), step_mm=1.5, min_len_mm=6.0)
                            if rs is not None:
                                res_f.append(rs)
                        resampled_count += len(res_f)
                        quota = per_file[idx_f] if idx_f < len(per_file) else max(40, bdef["target_per_part"] // len(file_list))
                        selected.extend(_fps_select_orientation_invariant(res_f, quota))
                else:
                    raw_streams, _ = _load_trk_from_zip(zf, file_list[0])
                    if bid == "hcp_cc_genu" and len(raw_streams) > 8000:
                        raw_streams = _filter_cc_forceps_minor(raw_streams)
                    raw_count = len(raw_streams)
                    resampled: list[np.ndarray] = []
                    for s in raw_streams:
                        rs = _resample_arc_length(to_ras(s), step_mm=1.5, min_len_mm=6.0)
                        if rs is not None:
                            resampled.append(rs)
                    resampled_count = len(resampled)
                    selected = _fps_select_orientation_invariant(resampled, bdef["target_per_part"])

                pts_concat = np.vstack(selected)
                all_bundle_pts.append(pts_concat)

                if not bdef["commissural"]:
                    cm = pts_concat.mean(axis=0)
                    part_centroids[hemi] = {
                        "x": round(float(cm[0]), 2),
                        "y": round(float(cm[1]), 2),
                        "z": round(float(cm[2]), 2),
                    }
                    if hemi == "left":
                        assert cm[0] < -2.0, f"{bid}.left expected X < -2, got {cm}"
                    elif hemi == "right":
                        assert cm[0] > 2.0, f"{bid}.right expected X > +2, got {cm}"

                lengths = [int(len(s)) for s in selected]
                q = np.round(pts_concat * 100.0)
                assert np.all((q >= -32767) & (q <= 32767)), f"int16 overflow in {bid}.{hemi}"
                arr_i16 = q.astype("<i2")
                all_int16_chunks.append(arr_i16)

                parts_meta.append({
                    "hemisphere": hemi,
                    "streamlineCount": len(selected),
                    "rawStreamlineCount": raw_count,
                    "pointOffset": point_cursor,
                    "pointCount": int(len(pts_concat)),
                    "lengths": lengths,
                    "sourceFiles": [Path(m).name for m in file_list],
                })
                point_cursor += int(len(pts_concat))
                print(
                    f"  {bid:<14} [{hemi:<11}] | raw={raw_count:>5} -> resampled={resampled_count:>5} "
                    f"-> fps={len(selected):>3} | pts={len(pts_concat):>5}"
                )

            if bdef["commissural"]:
                centroids = _centroids_from_points(np.vstack(all_bundle_pts), commissural=True)
                assert abs(centroids["center"]["x"]) < 6.0 and centroids["center"]["y"] > 12.0, (
                    f"Unexpected CC_ForcepsMinor center: {centroids['center']}"
                )
            else:
                c_l = part_centroids["left"]
                c_r = part_centroids["right"]
                centroids = {
                    "left": c_l,
                    "right": c_r,
                    "center": {
                        "x": round(0.5 * (c_l["x"] + c_r["x"]), 2),
                        "y": round(0.5 * (c_l["y"] + c_r["y"]), 2),
                        "z": round(0.5 * (c_l["z"] + c_r["z"]), 2),
                    },
                }

            bundles_meta.append({
                "id": bid,
                "name": bdef["name"],
                "shortName": bdef["shortName"],
                "commissural": bdef["commissural"],
                "centroids": centroids,
                "parts": parts_meta,
            })

    packed = np.vstack(all_int16_chunks)
    OUT_BIN.parent.mkdir(parents=True, exist_ok=True)
    OUT_BIN.write_bytes(packed.tobytes())

    meta_out = {
        "representation": "@hcp1065_tractography_mni",
        "space": "MNI152NLin2009cAsym / ICBM152_2009 RAS (mm)",
        "coordMapping": coord_mode,
        "scale": 0.01,
        "dtype": "int16",
        "totalPoints": point_cursor,
        "binFile": "data/hcp1065_r5_tracts.bin",
        "provenance": {
            "representation": "@hcp1065_tractography_mni",
            "citation": "Yeh, F.-C. (2022). Population-based tract-to-region connectome of the human brain and its hierarchical topology. Nature Communications, 13, 4933.",
            "nativeForm": "Streamlines determinísticas populacionais (.trk) no espaço ICBM152 2009 (1 mm RAS)",
            "pipelineSummary": "Reamostragem por comprimento de arco (1,5 mm) -> Farthest-Point Sampling (FPS) invariante à inversão em descritores de 12 pontos -> quantização int16 (0,01 mm).",
            "colorEncoding": "DTI DEC-RGB pela tangente unitária local: Vermelho = |tx| (Esquerda-Direita), Verde = |ty| (Anterior-Posterior), Azul = |tz| (Superior-Inferior).",
            "limitations": [
                "Atlas médio populacional derivado de 1.065 adultos jovens saudáveis do Human Connectome Project (não representa variação individual ou lesional direta).",
                "Streamlines determinísticas macroscópicas não equivalem a axônios individuais nem indicam direção sináptica intrínseca (A→B é indistinguível de B→A).",
                "Possibilidade de falsos cruzamentos/continuidades em regiões de cruzamento de fibras (crossing fibers).",
                "A seleção por Farthest-Point Sampling (FPS) preserva o envelope completo do feixe, equalizando visualmente a densidade entre núcleo e periferia."
            ],
        },
        "bundles": bundles_meta,
    }
    OUT_META.write_text(json.dumps(meta_out, indent=2, ensure_ascii=False), encoding="utf-8")

    bin_kb = OUT_BIN.stat().st_size / 1024
    print("\n=== HCP1065 R5 Tractography Build Complete ===")
    print(f"Binary : {OUT_BIN} ({bin_kb:.1f} KB)")
    print(f"Meta   : {OUT_META} ({len(bundles_meta)} bundles, {point_cursor} points)")
    assert bin_kb < 950.0, f"Binary exceeded 950 KB limit: {bin_kb:.1f} KB"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--fetch-only", action="store_true")
    parser.add_argument("--process-only", action="store_true")
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()

    if not args.process_only:
        fetch_hcp1065_zip(force=args.force)
    if not args.fetch_only:
        process_hcp1065()


if __name__ == "__main__":
    main()
