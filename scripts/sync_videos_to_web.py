r"""
Sincroniza os 8 episódios do Reels Studio (`reels-studio/episodes/`) para `web/public/videos/`
gerando `videos_manifest.json` pronto para deploy estático (GitHub Pages via `resolveAsset`).

Uso:
    .\.venv\Scripts\python.exe scripts\sync_videos_to_web.py
"""

from __future__ import annotations

import json
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EPISODES_DIR = ROOT / "reels-studio" / "episodes"
OUT_DIR = ROOT / "web" / "public" / "videos"

EPISODE_SPECS = [
    {
        "id": "tag",
        "shortTitle": "TAG — Alarme, RM Axial e Farmacologia",
        "problemId": "p1_ansiedade_toc",
        "problemLabel": "Problema 1 — Ansiedade e TOC",
        "primarySubmoduleId": "tag",
        "hasDtiRgb": False,
        "sceneSubmoduleOverrides": {},
    },
    {
        "id": "toc",
        "shortTitle": "TOC — Alça CSTC e Tratamento",
        "problemId": "p1_ansiedade_toc",
        "problemLabel": "Problema 1 — Ansiedade e TOC",
        "primarySubmoduleId": "toc",
        "hasDtiRgb": False,
        "sceneSubmoduleOverrides": {},
    },
    {
        "id": "tdm",
        "shortTitle": "TDM — Circuitos em Curto e Tratamento",
        "problemId": "p2_humor",
        "problemLabel": "Problema 2 — Transtornos do Humor",
        "primarySubmoduleId": "tdm",
        "hasDtiRgb": False,
        "sceneSubmoduleOverrides": {},
    },
    {
        "id": "tab",
        "shortTitle": "TAB — Gangorra Dopaminérgica e Estabilizadores",
        "problemId": "p2_humor",
        "problemLabel": "Problema 2 — Transtornos do Humor",
        "primarySubmoduleId": "tab",
        "hasDtiRgb": False,
        "sceneSubmoduleOverrides": {},
    },
    {
        "id": "tus",
        "shortTitle": "TUS — Ciclo da Adicção em 3D e RM T1",
        "problemId": "p3_adiccao",
        "problemLabel": "Problema 3 — Uso de Substâncias",
        "primarySubmoduleId": "recompensa_craving",
        "hasDtiRgb": False,
        "sceneSubmoduleOverrides": {},
    },
    {
        "id": "esquizofrenia",
        "shortTitle": "Esquizofrenia — 4 Vias Dopaminérgicas",
        "problemId": "p4_psicoses",
        "problemLabel": "Problema 4 — Psicoses",
        "primarySubmoduleId": "esquizofrenia",
        "hasDtiRgb": False,
        "sceneSubmoduleOverrides": {},
    },
    {
        "id": "tei_tod_tc",
        "shortTitle": "TEI, TOD e Conduta — Circuitos Opostos",
        "problemId": "p5_disruptivos",
        "problemLabel": "Problema 5 — Disruptivos e Conduta",
        "primarySubmoduleId": "tei_tod",
        "hasDtiRgb": False,
        "sceneSubmoduleOverrides": {
            "shot_05_conduta_rm_coronal": "tc",
            "shot_06_conduta_split_axial": "tc",
            "shot_08_risperidona_cautela_respiro": "tc",
        },
    },
    {
        "id": "tpb_tpa",
        "shortTitle": "TPB e TPA — Tractografia HCP1065 (DTI-RGB)",
        "problemId": "p6_personalidade",
        "problemLabel": "Problema 6 — Personalidade",
        "primarySubmoduleId": "borderline",
        "hasDtiRgb": True,
        "sceneSubmoduleOverrides": {
            "shot_06_tpa_uncinado_frio": "r5_antissocial",
            "shot_07_tpa_split_axial": "r5_antissocial",
            "shot_10_tpa_comorbidades_respiro": "r5_antissocial",
        },
    },
]


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    manifest_items = []

    for spec in EPISODE_SPECS:
        vid = spec["id"]
        src_json = EPISODES_DIR / f"{vid}.json"
        src_mp3 = EPISODES_DIR / f"{vid}_narration.mp3"

        if not src_json.is_file():
            raise FileNotFoundError(f"Episódio ausente: {src_json}")
        if not src_mp3.is_file():
            raise FileNotFoundError(f"Áudio ausente: {src_mp3}")

        episode = json.loads(src_json.read_text(encoding="utf-8"))
        episode["audioFile"] = f"videos/{vid}_narration.mp3"

        default_sub = spec["primarySubmoduleId"]
        overrides = spec["sceneSubmoduleOverrides"]
        scenes = episode.get("scenes") or []

        clinical_scenes = []
        for scene in scenes:
            sid = scene.get("id", "")
            scene["contextSubmoduleId"] = overrides.get(sid, default_sub)
            if scene.get("layout") != "cta-outro":
                clinical_scenes.append(scene)

        if clinical_scenes:
            clinical_end_sec = float(clinical_scenes[-1].get("endSec", episode.get("durationSec", 0)))
        else:
            clinical_end_sec = float(episode.get("durationSec", 0))

        dst_json = OUT_DIR / f"{vid}.json"
        dst_mp3 = OUT_DIR / f"{vid}_narration.mp3"
        dst_json.write_text(json.dumps(episode, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        shutil.copy2(src_mp3, dst_mp3)

        sub_ids = episode.get("submoduleIds") or [episode.get("submoduleId") or default_sub]
        manifest_items.append(
            {
                "id": vid,
                "title": episode.get("title", spec["shortTitle"]),
                "shortTitle": spec["shortTitle"],
                "problemId": spec["problemId"],
                "problemLabel": spec["problemLabel"],
                "primarySubmoduleId": default_sub,
                "submoduleIds": sub_ids,
                "durationSec": float(episode.get("durationSec", clinical_end_sec)),
                "clinicalEndSec": clinical_end_sec,
                "episodeFile": f"videos/{vid}.json",
                "audioFile": f"videos/{vid}_narration.mp3",
                "hasDtiRgb": bool(spec["hasDtiRgb"] or any(s.get("fiberTracts", {}).get("visible") for s in scenes)),
                "chapterCount": len(clinical_scenes),
            }
        )

    manifest = {
        "version": "1.0",
        "episodes": manifest_items,
    }
    manifest_path = OUT_DIR / "videos_manifest.json"
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Sincronizados {len(manifest_items)} episódios para {OUT_DIR}")


if __name__ == "__main__":
    main()
