#!/usr/bin/env python3
"""Import Tutoria objective exam PDFs from `data/raw/simulados/`.

Reads `p<1-6>_geral.pdf`, `p<1-6>_neuro.pdf`, `p<1-6>_manejo.pdf`, and
`p3_Intoxicação_Abstinência.pdf` (extensible to future tracks),
extracts strictly PARTE I: QUESTÕES OBJETIVAS + GABARITO COMENTADO, strips headers,
footers ("DILAN ROSARIO"), and watermark artifacts, auto-links 3D anatomical
structures/pathways validated against `centroids.json` and `problems_map.json`,
and outputs:
  - `web/public/data/exams_bank.json`
  - `data/raw/simulados/audit_report.html`
"""

from __future__ import annotations

import html
import json
import re
import unicodedata
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import pymupdf as fitz  # PyMuPDF

ROOT = Path(__file__).resolve().parents[1]
SIMULADOS_DIR = ROOT / "data" / "raw" / "simulados"
PROBLEMS_MAP_PATH = ROOT / "data" / "problems_map.json"
CENTROIDS_PATH = ROOT / "web" / "public" / "data" / "centroids.json"
OUT_JSON_PATH = ROOT / "web" / "public" / "data" / "exams_bank.json"
OUT_AUDIT_PATH = SIMULADOS_DIR / "audit_report.html"

PROBLEM_BY_NUM: dict[int, tuple[str, str]] = {
    1: ("p1_ansiedade_toc", "TAG e TOC"),
    2: ("p2_humor", "TDM e TAB"),
    3: ("p3_substancias", "Uso de Substâncias (TUS)"),
    4: ("p4_psicose_catatonia", "Esquizofrenia e Catatonia"),
    5: ("p5_disruptivos", "TOD, TEI e Conduta"),
    6: ("p6_personalidade", "Transtornos de Personalidade"),
}

TRACK_ORDER = {
    "geral": 0,
    "neuro": 1,
    "manejo": 2,
    "intoxicacao_abstinencia": 3,
}
TRACK_TITLE_PREFIX = {
    "geral": "Prova Geral",
    "neuro": "Prova de Neurofisiologia",
    "manejo": "Prova de Manejo Clínico",
    "intoxicacao_abstinencia": "Prova de Intoxicação e Abstinência",
}

FILE_PATTERN = re.compile(
    r"^p([1-6])_(geral|neuro|manejo|intoxica[çc][ãa]o_abstin[êe]ncia)\.pdf$",
    re.IGNORECASE,
)


def _canonical_track(raw_track: str) -> str:
    """Normalize track tokens (including accented PDF filenames) into stable ASCII IDs."""
    norm = unicodedata.normalize("NFKD", raw_track)
    ascii_lc = "".join(ch for ch in norm if not unicodedata.combining(ch)).lower()
    if ascii_lc.startswith("intoxicacao_abstinencia"):
        return "intoxicacao_abstinencia"
    return ascii_lc

# Stray watermark / symbol lines to strip cleanly
WATERMARK_TOKENS_RE = re.compile(r"(?:(?<=\s)|^)(?:σ|م|رم)(?=\s|$)")
SYMBOL_ONLY_LINE_RE = re.compile(r"^[\s\u0370-\u03ff\u0600-\u06ff•◦○●▪▫◆◇─━│┃_\-=*]+$")
BLANK_UNDERSCORE_LINE_RE = re.compile(r"^\s*_{3,}\s*$")
FOOTER_LINE_RE = re.compile(r"^\s*DILAN\s+ROSARIO\s*$", re.IGNORECASE)

# Mid-word replacement character / soft-hyphen produced by PDF font encoding in compounds
BAD_HYPHEN_RE = re.compile(r"([A-Za-zÀ-ÿ])[\ufffd\xad]\s*\n?\s*([A-Za-zÀ-ÿ])")


def _extract_clean_pdf_text(pdf_path: Path) -> tuple[str, str]:
    """Extract ordered text blocks from all pages, stripping footers and watermarks."""
    doc = fitz.open(pdf_path)
    pages_lines: list[str] = []
    subtitle = ""

    for page_idx, page in enumerate(doc):
        blocks = page.get_text("blocks")
        # Keep only text blocks (type == 0) sorted top-to-bottom, left-to-right
        text_blocks = [b for b in blocks if len(b) >= 5 and b[6] == 0]
        text_blocks.sort(key=lambda b: (round(float(b[1]), 1), round(float(b[0]), 1)))

        raw_block_texts: list[str] = []
        for blk in text_blocks:
            txt = str(blk[4] or "")
            txt = BAD_HYPHEN_RE.sub(r"\1-\2", txt)
            txt = txt.replace("\ufffd", "-").replace("\xad", "-")
            cleaned_lines: list[str] = []
            for line in txt.splitlines():
                line_s = WATERMARK_TOKENS_RE.sub(" ", line).strip()
                if not line_s:
                    continue
                if FOOTER_LINE_RE.match(line_s):
                    continue
                if BLANK_UNDERSCORE_LINE_RE.match(line_s):
                    continue
                if SYMBOL_ONLY_LINE_RE.match(line_s):
                    continue
                # Collapse stray multiple spaces inside line
                line_s = re.sub(r"[ \t]{2,}", " ", line_s)
                cleaned_lines.append(line_s)
                if page_idx == 0 and not subtitle:
                    subtitle = line_s
            if cleaned_lines:
                raw_block_texts.append("\n".join(cleaned_lines))

        if raw_block_texts:
            pages_lines.append("\n".join(raw_block_texts))

    doc.close()
    full_text = "\n".join(pages_lines)
    # Remove any lingering inline footer mentions if concatenated
    full_text = re.sub(r"(?m)^\s*DILAN\s+ROSARIO\s*$", "", full_text)
    return full_text, subtitle


def _clean_prose(raw: str, *, preserve_paragraphs: bool = True) -> str:
    """Normalize line wraps inside a question stem, option, or justification."""
    if not raw:
        return ""
    text = raw.replace("\r\n", "\n").replace("\r", "\n")
    text = BAD_HYPHEN_RE.sub(r"\1-\2", text)
    text = WATERMARK_TOKENS_RE.sub(" ", text)

    if not preserve_paragraphs:
        paragraphs = [text]
    else:
        # Treat blank lines as paragraph separators if present
        paragraphs = re.split(r"\n{2,}", text)

    out_paras: list[str] = []
    for para in paragraphs:
        lines = [ln.strip() for ln in para.splitlines() if ln.strip()]
        if not lines:
            continue
        joined = lines[0]
        for nxt in lines[1:]:
            if joined.endswith("-") and not joined.endswith(" -"):
                # Keep compound hyphenation cleanly (e.g. córtico-\nestriado -> córtico-estriado)
                joined = f"{joined}{nxt}"
            else:
                joined = f"{joined} {nxt}"
        joined = re.sub(r"[ \t]{2,}", " ", joined).strip()
        if joined:
            out_paras.append(joined)

    return "\n\n".join(out_paras)


def _format_justification(raw_body: str) -> tuple[str, str]:
    """Return `(formatted_justification, positive_text_for_3d_matching)`."""
    body = raw_body.strip()
    body = re.sub(r"^\s*Justificativa\s*:\s*", "", body, flags=re.IGNORECASE)

    # Pattern C (e.g. p6_geral.pdf): per-option breakdown "A) Correta: ... B) Incorreta: ..."
    item_matches = list(
        re.finditer(r"(?m)^\s*([A-E])\)\s*(Correta|Incorreta)\s*:", body, re.IGNORECASE)
    )
    if item_matches:
        blocks: list[str] = []
        positive_parts: list[str] = []
        for idx, m in enumerate(item_matches):
            start = m.start()
            end = item_matches[idx + 1].start() if idx + 1 < len(item_matches) else len(body)
            segment = _clean_prose(body[start:end], preserve_paragraphs=False)
            if segment:
                blocks.append(segment)
                if m.group(2).lower() == "correta":
                    positive_parts.append(segment)
        return "\n\n".join(blocks), " ".join(positive_parts)

    # Pattern A / B (standard explanation, often ending with distractor rebuttals)
    full_clean = _clean_prose(body, preserve_paragraphs=True)
    # Split into sentences and keep only affirmative explanation before distractor rebuttals
    sentences = re.split(r"(?<=[.!?])\s+", full_clean)
    pos_sentences: list[str] = []
    rebuttal_prefix = re.compile(
        r"^(?:As?\s+(?:demais\s+)?alternativas?\b|Alternativas?\s+[A-E]\b|A\s+op[çc][ãa]o\s+[A-E]\b|Os\s+itens\s+[A-E]\b)",
        re.IGNORECASE,
    )
    for sent in sentences:
        if rebuttal_prefix.match(sent.strip()):
            continue
        pos_sentences.append(sent)
    return full_clean, " ".join(pos_sentences)


def _parse_objective_questions(obj_text: str) -> tuple[dict[int, dict[str, Any]], list[str]]:
    """Parse PARTE I: QUESTÕES OBJETIVAS into `{q_num: {stem, options}}`."""
    warnings: list[str] = []
    q_headers = list(re.finditer(r"(?m)^\s*QUEST[ÃA]O\s+(\d+)\s*\)?(?:\s+|$)", obj_text))
    parsed: dict[int, dict[str, Any]] = {}

    for idx, m in enumerate(q_headers):
        q_num = int(m.group(1))
        start = m.end()
        end = q_headers[idx + 1].start() if idx + 1 < len(q_headers) else len(obj_text)
        chunk = obj_text[start:end].strip()

        opt_matches = list(re.finditer(r"(?m)^\s*([A-E])\)\s+", chunk))
        if not opt_matches:
            warnings.append(f"Q{q_num}: nenhuma alternativa A-E encontrada.")
            parsed[q_num] = {"stem": _clean_prose(chunk), "options": []}
            continue

        stem = _clean_prose(chunk[: opt_matches[0].start()], preserve_paragraphs=True)
        options: list[dict[str, str]] = []
        for o_idx, om in enumerate(opt_matches):
            o_start = om.end()
            o_end = opt_matches[o_idx + 1].start() if o_idx + 1 < len(opt_matches) else len(chunk)
            opt_text = _clean_prose(chunk[o_start:o_end], preserve_paragraphs=False)
            options.append({"letter": om.group(1).upper(), "text": opt_text})

        letters = [o["letter"] for o in options]
        expected_4 = ["A", "B", "C", "D"]
        expected_5 = ["A", "B", "C", "D", "E"]
        if letters not in (expected_4, expected_5):
            warnings.append(f"Q{q_num}: sequência de alternativas atípica ({','.join(letters)}).")

        parsed[q_num] = {"stem": stem, "options": options}

    return parsed, warnings


def _parse_gabarito_comentado(gab_text: str) -> tuple[dict[int, dict[str, str]], list[str]]:
    """Parse GABARITO COMENTADO into `{q_num: {correctOption, justification, positiveMatchText}}`."""
    warnings: list[str] = []
    headers = list(
        re.finditer(
            r"(?m)^\s*QUEST[ÃA]O\s+(\d+)\s*[-–—:]\s*Alternativa\s+([A-E])\b",
            gab_text,
            re.IGNORECASE,
        )
    )
    parsed: dict[int, dict[str, str]] = {}

    for idx, m in enumerate(headers):
        q_num = int(m.group(1))
        letter = m.group(2).upper()
        start = m.end()
        end = headers[idx + 1].start() if idx + 1 < len(headers) else len(gab_text)
        raw_body = gab_text[start:end]
        justification, positive_text = _format_justification(raw_body)
        if not justification:
            warnings.append(f"Gabarito Q{q_num}: justificativa vazia.")
        parsed[q_num] = {
            "correctOption": letter,
            "justification": justification,
            "positiveMatchText": positive_text,
        }

    return parsed, warnings


# ---------------------------------------------------------------------------
# Auto-linking 3D structures and pathways
# ---------------------------------------------------------------------------

def _infer_focus_submodule(problem_id: str, text_lc: str) -> str:
    """Choose the best matching submodule inside `problem_id` for 3D camera/pathway focus."""
    if problem_id == "p1_ansiedade_toc":
        toc_hits = sum(
            1
            for kw in (
                "obsessiv",
                "compuls",
                "cstc",
                "cetc",
                "córtico-estriado-talâmico",
                "cortico-estriado-talamo",
                "caudado",
                "clomipramina",
                "pandas",
                "ritua",
                "exposição e prevenção",
                "insight",
            )
            if kw in text_lc
        )
        tag_hits = sum(
            1
            for kw in (
                "ansiedade generalizada",
                "pânico",
                "fobia",
                "amígdala",
                "preocupação",
                "tensão muscular",
                "eixo hipotálamo",
                "eixo hpa",
                "locus coeruleus",
            )
            if kw in text_lc
        )
        return "toc" if toc_hits > tag_hits else "tag"

    if problem_id == "p2_humor":
        tab_hits = sum(
            1
            for kw in (
                "bipolar",
                "maníac",
                "mania",
                "hipoman",
                "virada",
                "grandiosidade",
                "ciclagem",
                "estabilizadores",
                "lítio",
            )
            if kw in text_lc
        )
        return "tab" if tab_hits > 0 else "tdm"

    if problem_id == "p3_substancias":
        return "recompensa_craving"

    if problem_id == "p4_psicose_catatonia":
        if "catatonia" in text_lc or "flexibilidade cérea" in text_lc or "lorazepam" in text_lc:
            return "catatonia"
        return "esquizofrenia"

    if problem_id == "p5_disruptivos":
        tc_hits = sum(
            1
            for kw in (
                "callous-unemotional",
                "emoções prossociais limitadas",
                "emoções pró-sociais limitadas",
                "hiporreatividade da amígdala",
                "ínsula anterior",
                "hipoarousal",
                "frieza emocional",
                "transtorno de conduta",
                "antissocial",
            )
            if kw in text_lc
        )
        if tc_hits > 0 and "explosivo intermitente" not in text_lc and "opositivo desafiador" not in text_lc:
            return "tc"
        return "tei_tod"

    if problem_id == "p6_personalidade":
        bpd_hits = sum(
            1
            for kw in (
                "borderline",
                "tpb",
                "automutil",
                "vazio",
                "abandono",
                "dialética",
                "tcd",
            )
            if kw in text_lc
        )
        other_hits = sum(
            1
            for kw in (
                "antissocial",
                "psicopatia",
                "paranoide",
                "obsessivo-compulsiva",
                "tpoc",
                "narcisista",
                "esquizoide",
                "marcador somático",
                "grupo a",
                "grupo b",
                "hipoarousal",
            )
            if kw in text_lc
        )
        if bpd_hits >= other_hits and bpd_hits > 0:
            return "borderline"
        return "outros_tp"

    return ""


def _extract_structures_and_pathway(
    problem_id: str,
    focus_sub: str,
    match_text: str,
    valid_sids: set[str],
    pathway_names_by_sub: dict[str, list[str]],
    pathway_nodes_by_sub: dict[str, dict[str, list[str]]],
) -> tuple[list[str], str | None]:
    """Detect relevant 3D mesh IDs and canonical pathway name for a question."""
    t = match_text.lower()
    sids: list[str] = []

    def add_sid(sid: str) -> None:
        if sid in valid_sids and sid not in sids:
            sids.append(sid)

    # Specific cortical regions
    if re.search(r"orbitofrontal|\bcof\b", t):
        add_sid("ofc")
    if re.search(r"pré-?frontal\s+ventromedial|pré-?frontal\s+medial|\bcpfvm\b|marcador\s+somático", t):
        add_sid("vmpfc")
    if re.search(r"pré-?frontal\s+dorsolateral|\bcpfdl\b", t):
        add_sid("dlpfc")
    if re.search(r"cingulado\s+anterior|cíngulo\s+anterior|giro\s+do\s+cíngulo|\bcca\b", t):
        add_sid("acc")
    if re.search(r"motora\s+suplementar|pré-?motor|alça\s+motora", t):
        add_sid("motor_sma")
    if re.search(r"\bínsula\b", t):
        add_sid("insula")

    # Extended vs classic amygdala
    has_exa = bool(re.search(r"amígdala\s+estendida|sistema\s+de\s+antirrecompensa|\bbnst\b", t))
    if has_exa:
        add_sid("exa")
    # Classic amygdala (avoid matching only "amígdala estendida" if classic isn't mentioned elsewhere)
    t_no_exa = re.sub(r"amígdala\s+estendida", "", t)
    if re.search(r"\bamígdala\b|amigdaloid|amigdalian|tálamo-amígdala|talamoamigdaloid", t_no_exa):
        add_sid("amygdala")

    # Memory / limbic / subcortical / basal ganglia
    if re.search(r"hipocamp|giro\s+denteado", t):
        add_sid("hippocampus")
    if re.search(
        r"\btálamo\b|(?<!hipo)(?<!hipo-)(?<!sub)(?<!sub-)talâmic|córtico-estriado-talâmico|cortico-estriado-talamo|\bcstc\b|\bcetc\b",
        t,
    ):
        add_sid("thalamus")
    if "caudado" in t:
        add_sid("caudate")
    if "putâmen" in t or "putamen" in t:
        add_sid("putamen")
    if re.search(r"estriado\s+dorsal|corpo\s+estriado|circuitos?\s+(?:fronto-?estriat|córtico-?estriat|cortico-?estriat|estriatais)", t):
        add_sid("caudate")
        if focus_sub != "toc" or "putâmen" in t:
            add_sid("putamen")
    if re.search(r"accumbens|estriado\s+ventral", t):
        add_sid("accumbens")
    if re.search(r"globo\s+pálido", t):
        add_sid("gpi")
        add_sid("gpe")
    if "gânglios da base" in t and problem_id == "p1_ansiedade_toc":
        add_sid("caudate")
        add_sid("putamen")
        add_sid("gpi")
    if re.search(r"pálido\s+ventral", t):
        add_sid("vep")
    if re.search(r"subtalâmic", t):
        add_sid("stn")
    if re.search(r"substância\s+negra|nigroestriatal", t):
        add_sid("snc")
        if "nigroestriatal" in t:
            add_sid("caudate")
            add_sid("putamen")

    # VTA & dopaminergic tracts
    if re.search(r"área\s+tegmentar\s+ventral|área\s+tegmental\s+ventral|\bvta\b", t):
        add_sid("vta")
    if re.search(r"mesolímbic", t):
        add_sid("vta")
        add_sid("accumbens")
    if re.search(r"mesocortical|hipofrontalidade", t):
        add_sid("vta")
        add_sid("dlpfc")
        add_sid("vmpfc")
    if re.search(r"mesocorticolímbic", t):
        add_sid("vta")
        add_sid("accumbens")
        add_sid("vmpfc")

    # HPA / HHA & neuroendocrine
    if re.search(
        r"eixo\s+(?:hipotálamo-?(?:hipófise|pituitária)-?(?:adrenal|gonadal)|hha\b|hpa\b)|tuberoinfundibular|prolactina|galactorreia|dexametasona|hipercortisol",
        t,
    ):
        add_sid("hypothalamus")
        add_sid("pituitary")
    else:
        if re.search(r"\bhipotálamo\b|hipotalâmic", t):
            add_sid("hypothalamus")
        if re.search(r"\bhipófise\b|pituitária|adeno-?hipófise|neuro-?hipófise", t):
            add_sid("pituitary")

    # Brainstem monoaminergic nuclei & PAG
    if re.search(r"núcleos?\s+da\s+rafe|\brafe\b", t):
        add_sid("raphe")
    elif re.search(r"5-?hiaa|vias?\s+serotoninérgic|sistema\s+serotoninérgic|disfunção\s+serotoninérgic", t) and (
        "amígdala" in t or "pré-frontal" in t or "impuls" in t or "agress" in t
    ):
        add_sid("raphe")

    if re.search(r"locus\s+coeruleus|sistema\s+noradrenérgico\s+(?:central|e\s+de\s+vias)|vias\s+noradrenérgicas", t):
        add_sid("lc")

    if re.search(r"substância\s+cinzenta\s+periaquedutal|\bpag\b", t):
        add_sid("pag")

    # Structural neuroimaging ventricles (Schizophrenia neuro Q7)
    if re.search(r"ventrículos?\s+laterais|terceiro\s+ventrículo", t):
        add_sid("lateral_ventricles")
        add_sid("third_ventricle")

    # Generic "córtex pré-frontal" fallback when no prefrontal subregion matched yet
    if re.search(r"córtex\s+pré-?frontal|\bcpf\b|lobo\s+frontal", t) and not any(
        x in sids for x in ("vmpfc", "dlpfc", "ofc")
    ):
        if focus_sub == "toc":
            add_sid("ofc")
        elif re.search(r"executi|dorsolateral|cognitiv|raciocínio|resolução", t):
            add_sid("dlpfc")
            add_sid("vmpfc")
        else:
            add_sid("vmpfc")

    # Map canonical pathway inside `focus_sub`
    valid_pws = set(pathway_names_by_sub.get(focus_sub, []))
    chosen_pw: str | None = None

    def pick_pw(name: str) -> None:
        nonlocal chosen_pw
        if chosen_pw is None and name in valid_pws:
            chosen_pw = name

    if focus_sub == "toc":
        if "via indireta" in t and "via direta" not in t:
            pick_pw("CSTC — Via Indireta (Hipoativa)")
        elif "rafe" in t and "cstc" not in t and "cetc" not in t:
            pick_pw("Modulação Serotoninérgica")
        elif re.search(r"cstc|cetc|córtico-estriado-talâmico|cortico-estriado-talamo|via direta|glutamat|estriado", t):
            pick_pw("CSTC — Via Direta (Hiperativa)")
        elif "serotonin" in t or "isrs" in t or "clomipramina" in t:
            pick_pw("Modulação Serotoninérgica")
    elif focus_sub == "tag":
        if re.search(r"eixo\s+(?:hpa|hha|hipotálamo-?(?:hipófise|pituitária))", t):
            pick_pw("Eixo HPA (CRF + AVP → Cortisol ↑)")
        elif "rafe" in t or ("serotonin" in t and "amígdala" in t):
            pick_pw("Projeção Serotoninérgica")
        elif "locus coeruleus" in t or "noradrenérg" in t:
            pick_pw("Projeção Noradrenérgica")
        elif "amígdala" in t and ("pré-frontal" in t or "gaba" in t or "tálamo-amígdala" in t):
            pick_pw("Freio Frontolímbico (↓)")
    elif focus_sub == "tdm":
        if re.search(r"eixo\s+(?:hha|hpa|hipotálamo-?hipófise)|cortisol|glicocorticoide|bdnf|dexametasona|hipocamp", t):
            pick_pw("Eixo HHA (↑ Cortisol / ↓ BDNF)")
        elif "serotonin" in t or "autorreceptores" in t:
            pick_pw("Via Serotoninérgica (↓)")
        elif "noradren" in t:
            pick_pw("Via Noradrenérgica (↓)")
        elif "mesolímbic" in t or "accumbens" in t or "anedonia" in t:
            pick_pw("Via Mesolímbica (↓ Anedonia)")
    elif focus_sub == "tab":
        if re.search(r"recompensa|accumbens|\bvta\b|dopamin", t):
            pick_pw("Circuito de Recompensa / Energia")
        elif "pré-frontal" in t or "amígdala" in t or "límbic" in t:
            pick_pw("Desconexão Frontolímbica")
    elif focus_sub == "recompensa_craving":
        if re.search(r"estriado\s+dorsal|hábito|putâmen|caudado", t):
            pick_pw("3. Migração para Hábito (Estriado Dorsal)")
        elif re.search(r"amígdala\s+estendida|antirrecompensa|abstinência|locus\s+coeruleus|crf|dinorfina", t):
            pick_pw("2. Estresse / Abstinência")
        elif re.search(r"fissura|craving|gatilho|hipocamp|hipofrontalidade|delta-fosb|pré-frontal", t):
            pick_pw("4. Gatilhos e Hipofrontalidade (Craving)")
        elif re.search(r"mesolímbic|accumbens|área\s+tegmentar|euforia|nicotínic|opioid", t):
            pick_pw("1. Mesolímbica (Intoxicação / DA)")
    elif focus_sub == "esquizofrenia":
        if "tuberoinfundibular" in t or "prolactina" in t:
            pick_pw("Tuberoinfundibular (Prolactina)")
        elif "nigroestriatal" in t or "extrapiramid" in t or "parkinsonismo" in t:
            pick_pw("Nigroestriatal (SEP / Típicos)")
        elif "mesocortical" in t or "hipofrontalidade" in t or ("sintomas negativos" in t and "mesolímbic" not in t and "vmpfc" in sids):
            pick_pw("Mesocortical (↓ Negativos/Cognitivos)")
        elif "nmda" in t or "fenciclidina" in t or "pcp" in t:
            pick_pw("Hipofunção NMDA Córtico-Tronco")
        elif "mesolímbic" in t or "mesolimbic" in t:
            pick_pw("Mesolímbica (↑ Positivos)")
    elif focus_sub == "catatonia":
        if re.search(r"gaba|lorazepam|alça|motor|frontal", t):
            pick_pw("Alça Motora (Déficit GABA-A)")
    elif focus_sub == "tei_tod":
        if "5-hiaa" in t or "serotonin" in t or "fluoxetina" in t or "maoa" in t:
            pick_pw("Modulação Serotoninérgica (↓)")
        elif "periaquedutal" in t or "hipotálamo lateral" in t or "hipotálamo medial" in t:
            pick_pw("Circuito de Ameaça (↑)")
        elif "pré-frontal" in t or "amígdala" in t or "cingulado" in t:
            pick_pw("Falha de Controle Top-Down")
    elif focus_sub == "tc":
        if "amígdala" in t or "ínsula" in t or "empátic" in t or "empatia" in t or "hipoarousal" in t:
            pick_pw("Hipo-reatividade Empatia/Medo")
        elif "recompensa" in t or "accumbens" in t or "punição" in t:
            pick_pw("Processamento Recompensa/Punição")
    elif focus_sub == "borderline":
        if re.search(r"eixo\s+(?:hha|hpa|hipotálamo)", t):
            pick_pw("Eixo HHA / Trauma Precoce")
        elif "amígdala" in t and ("pré-frontal" in t or "límbic" in t):
            pick_pw("Desconexão Frontolímbica (↑ Reatividade)")
        elif "serotonin" in t:
            pick_pw("Modulação Monoaminérgica e Impulsividade")
    elif focus_sub == "outros_tp":
        if re.search(r"eixo\s+(?:hha|hpa|hipotálamo)", t) or "cortisol" in t or "duplo hormônio" in t:
            pick_pw("Eixo HHA e Resposta ao Estresse")
        elif "recompensa" in t or "delay discounting" in t or "accumbens" in t:
            pick_pw("Recompensa e Processamento Social")
        elif "5-hiaa" in t or "serotonin" in t or "noradren" in t or "maoa" in t:
            pick_pw("Sistemas Monoaminérgicos (5-HT / NA)")
        elif "pré-frontal" in t or "amígdala" in t or "cingulado" in t or "fronto-estriat" in t:
            pick_pw("Controle Frontolímbico e Regulação Emocional")

    if chosen_pw and not sids:
        for node_sid in pathway_nodes_by_sub.get(focus_sub, {}).get(chosen_pw, []):
            add_sid(node_sid)

    return sids, chosen_pw


def _parse_exam_pdf(
    pdf_path: Path,
    valid_sids: set[str],
    pathway_names_by_sub: dict[str, list[str]],
    pathway_nodes_by_sub: dict[str, dict[str, list[str]]],
) -> tuple[dict[str, Any], list[str]]:
    """Parse one PDF exam file into an exam dict and list of warnings."""
    norm_name = unicodedata.normalize("NFC", pdf_path.name)
    m = FILE_PATTERN.match(norm_name)
    if not m:
        raise ValueError(f"Nome de arquivo inesperado: {pdf_path.name}")
    prob_num = int(m.group(1))
    track = _canonical_track(m.group(2))
    problem_id, short_prob = PROBLEM_BY_NUM[prob_num]
    exam_id = f"p{prob_num}_{track}"

    full_text, pdf_subtitle = _extract_clean_pdf_text(pdf_path)
    warnings: list[str] = []

    p1_match = re.search(r"(?m)^\s*PARTE\s+I\s*[:\-–]?\s*QUEST[ÕO]ES\s+OBJETIVAS\b", full_text, re.IGNORECASE)
    p2_match = re.search(r"(?m)^\s*PARTE\s+II\s*[:\-–]?\s*QUEST[ÕO]ES\s+DISCURSIVAS\b", full_text, re.IGNORECASE)
    if not p1_match or not p2_match or p2_match.start() <= p1_match.end():
        raise ValueError(f"{pdf_path.name}: falha ao localizar limites PARTE I / PARTE II.")

    obj_text = full_text[p1_match.end() : p2_match.start()]

    # Locate GABARITO COMENTADO strictly after PARTE II start (skips earlier ESPELHO 13-15 if any)
    gab_header_match = re.search(
        r"(?m)^\s*GABARITO\s+COMENTADO\s*$",
        full_text[p2_match.start() :],
        re.IGNORECASE,
    )
    if not gab_header_match:
        raise ValueError(f"{pdf_path.name}: bloco GABARITO COMENTADO não encontrado.")

    gab_start = p2_match.start() + gab_header_match.end()
    gab_tail = full_text[gab_start:]

    # Stop before discursive answer keys / ESPELHO if present after GABARITO COMENTADO
    gab_end_match = re.search(
        r"(?m)^\s*(?:GABARITO\s+DAS\s+QUEST[ÕO]ES\s+DISCURSIVAS|ESPELHO\s+DE\s+RESPOSTA|QUEST[ÃA]O\s+\d+\s*\(\s*Discursiva\s*\))\b",
        gab_tail,
        re.IGNORECASE,
    )
    gab_text = gab_tail[: gab_end_match.start()] if gab_end_match else gab_tail

    obj_map, obj_warns = _parse_objective_questions(obj_text)
    gab_map, gab_warns = _parse_gabarito_comentado(gab_text)
    warnings.extend(obj_warns)
    warnings.extend(gab_warns)

    q_nums = sorted(obj_map.keys())
    if not q_nums:
        warnings.append("Nenhuma questão objetiva extraída.")
    if set(q_nums) != set(gab_map.keys()):
        missing_in_gab = sorted(set(q_nums) - set(gab_map.keys()))
        extra_in_gab = sorted(set(gab_map.keys()) - set(q_nums))
        if missing_in_gab:
            warnings.append(f"Sem gabarito comentado para Q: {missing_in_gab}")
        if extra_in_gab:
            warnings.append(f"Gabarito extra fora da Parte I para Q: {extra_in_gab}")

    questions_out: list[dict[str, Any]] = []
    for q_num in q_nums:
        q_data = obj_map[q_num]
        g_data = gab_map.get(q_num, {})
        correct_opt = g_data.get("correctOption", "")
        justification = g_data.get("justification", "")
        pos_just = g_data.get("positiveMatchText", "")

        correct_text = ""
        for opt in q_data["options"]:
            if opt["letter"] == correct_opt:
                correct_text = opt["text"]
                break
        if correct_opt and not correct_text:
            warnings.append(f"Q{q_num}: alternativa correta '{correct_opt}' ausente nas opções.")

        # Auto-link 3D from stem + correct option + affirmative justification
        link_source = " ".join([q_data["stem"], correct_text, pos_just]).strip()
        focus_sub = _infer_focus_submodule(problem_id, link_source.lower())
        focus_sids, focus_pw = _extract_structures_and_pathway(
            problem_id,
            focus_sub,
            link_source,
            valid_sids,
            pathway_names_by_sub,
            pathway_nodes_by_sub,
        )

        # Ensure any discursive leakage does not enter stem/options/justification
        for fld_name, fld_val in (("stem", q_data["stem"]), ("justification", justification)):
            if "(Discursiva)" in fld_val or "Palavras-chave obrigatórias" in fld_val:
                warnings.append(f"Q{q_num}: possível vazamento de texto discursivo em {fld_name}.")

        questions_out.append(
            {
                "id": f"{exam_id}_q{q_num:02d}",
                "number": q_num,
                "stem": q_data["stem"],
                "options": q_data["options"],
                "correctOption": correct_opt,
                "justification": justification,
                "focusSubmoduleId": focus_sub if (focus_sids or focus_pw) else focus_sub,
                "focusStructureIds": focus_sids,
                "focusPathwayName": focus_pw,
            }
        )

    exam_dict: dict[str, Any] = {
        "id": exam_id,
        "sourceFile": pdf_path.name,
        "problemId": problem_id,
        "problemNumber": prob_num,
        "track": track,
        "title": f"{TRACK_TITLE_PREFIX[track]} — {short_prob}",
        "pdfSubtitle": pdf_subtitle or short_prob,
        "totalQuestions": len(questions_out),
        "questions": questions_out,
    }
    return exam_dict, warnings


def _render_audit_html(
    exams: list[dict[str, Any]],
    warnings_by_exam: dict[str, list[str]],
    centroids: dict[str, Any],
) -> str:
    """Build self-contained dark-theme HTML audit report for quick human verification."""
    total_q = sum(e["totalQuestions"] for e in exams)
    total_3d = sum(
        1
        for e in exams
        for q in e["questions"]
        if q.get("focusStructureIds") or q.get("focusPathwayName")
    )
    total_warns = sum(len(w) for w in warnings_by_exam.values())

    banner_cls = "status-err" if total_warns > 0 else "status-ok"
    banner_msg = (
        f"⚠ {total_warns} aviso(s) de parsing encontrado(s) — confira abaixo antes do build."
        if total_warns > 0
        else "✓ 0 avisos de parsing! Todas as provas objetivas e gabaritos comentados foram extraídos com integridade."
    )

    summary_rows = []
    for e in exams:
        eid = e["id"]
        warns = warnings_by_exam.get(eid, [])
        q3d = sum(
            1 for q in e["questions"] if q.get("focusStructureIds") or q.get("focusPathwayName")
        )
        warn_cell = (
            f'<span class="warn-badge">{len(warns)}: {"; ".join(html.escape(w) for w in warns)}</span>'
            if warns
            else '<span class="ok-badge">0 avisos</span>'
        )
        summary_rows.append(
            f"""
            <tr>
              <td><a href="#{html.escape(eid)}"><code>{html.escape(eid)}</code></a></td>
              <td>{html.escape(e["sourceFile"])}</td>
              <td><code>{html.escape(e["problemId"])}</code></td>
              <td>{html.escape(e["track"])}</td>
              <td>{e["totalQuestions"]}</td>
              <td>{q3d}/{e["totalQuestions"]}</td>
              <td>{warn_cell}</td>
            </tr>
            """
        )

    exam_sections = []
    for e in exams:
        eid = e["id"]
        warns = warnings_by_exam.get(eid, [])
        warns_html = (
            '<div class="exam-warn-box">'
            + "".join(f"<div>⚠ {html.escape(w)}</div>" for w in warns)
            + "</div>"
            if warns
            else ""
        )
        q_cards = []
        for q in e["questions"]:
            opts_html = "".join(
                f'<li class="{"opt-correct" if o["letter"] == q["correctOption"] else ""}">'
                f'<strong>{html.escape(o["letter"])})</strong> {html.escape(o["text"])}'
                f'{" ✓" if o["letter"] == q["correctOption"] else ""}'
                f"</li>"
                for o in q["options"]
            )
            struct_badges = "".join(
                f'<span class="chip-3d">{html.escape(centroids.get(sid, {}).get("name", sid))} (<code>{html.escape(sid)}</code>)</span>'
                for sid in q.get("focusStructureIds", [])
            )
            pw_badge = (
                f'<span class="chip-pw">Via: {html.escape(q["focusPathwayName"])}</span>'
                if q.get("focusPathwayName")
                else ""
            )
            sub_badge = f'<span class="chip-sub">Sub: <code>{html.escape(q.get("focusSubmoduleId") or "")}</code></span>'
            just_paras = "".join(
                f"<p>{html.escape(p)}</p>" for p in q["justification"].split("\n\n") if p.strip()
            )
            q_cards.append(
                f"""
                <article class="q-card">
                  <div class="q-head">
                    <strong>Questão {q["number"]}</strong>
                    <code>{html.escape(q["id"])}</code>
                    <span class="ans-pill">Gabarito: {html.escape(q["correctOption"] or "?")}</span>
                  </div>
                  <p class="q-stem">{html.escape(q["stem"])}</p>
                  <ul class="q-opts">{opts_html}</ul>
                  <div class="q-just">
                    <div class="q-just-title">Gabarito Comentado</div>
                    {just_paras}
                  </div>
                  <div class="q-3d">
                    {sub_badge}
                    {struct_badges or '<span class="chip-none">Sem estrutura específica citada</span>'}
                    {pw_badge}
                  </div>
                </article>
                """
            )
        exam_sections.append(
            f"""
            <section id="{html.escape(eid)}" class="exam-sec">
              <h2>{html.escape(e["title"])} <small>({html.escape(e["pdfSubtitle"])})</small></h2>
              {warns_html}
              {''.join(q_cards)}
            </section>
            """
        )

    return f"""<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Audit Report — Importação de Simulados (Rodada 4)</title>
  <style>
    body {{ font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; background: #090e1a; color: #e2e8f0; margin: 0; padding: 24px; line-height: 1.5; }}
    .wrap {{ max-width: 1120px; margin: 0 auto; }}
    h1 {{ margin: 0 0 6px; font-size: 22px; color: #f8fafc; }}
    h2 {{ margin: 28px 0 12px; font-size: 18px; color: #7dd3fc; border-bottom: 1px solid #1e293b; padding-bottom: 6px; }}
    h2 small {{ color: #94a3b8; font-weight: 400; font-size: 13px; }}
    code {{ background: #1e293b; padding: 1px 5px; border-radius: 4px; font-size: 12px; color: #bae6fd; }}
    a {{ color: #38bdf8; text-decoration: none; }}
    .status-ok, .status-err {{ padding: 12px 16px; border-radius: 10px; margin: 14px 0 18px; font-weight: 600; }}
    .status-ok {{ background: rgba(16, 185, 129, 0.16); border: 1px solid rgba(52, 211, 153, 0.45); color: #6ee7b7; }}
    .status-err {{ background: rgba(239, 68, 68, 0.2); border: 1px solid rgba(248, 113, 113, 0.65); color: #fecaca; }}
    .kpis {{ display: flex; gap: 12px; flex-wrap: wrap; margin-bottom: 18px; }}
    .kpi {{ background: #111827; border: 1px solid #1f2937; border-radius: 8px; padding: 10px 14px; min-width: 160px; }}
    .kpi span {{ display: block; font-size: 11px; color: #94a3b8; text-transform: uppercase; }}
    .kpi strong {{ font-size: 20px; color: #f8fafc; }}
    table {{ width: 100%; border-collapse: collapse; background: #0f172a; border-radius: 10px; overflow: hidden; margin-bottom: 24px; font-size: 13px; }}
    th, td {{ padding: 9px 12px; border-bottom: 1px solid #1e293b; text-align: left; }}
    th {{ background: #1e293b; color: #cbd5e1; font-size: 12px; text-transform: uppercase; }}
    .ok-badge {{ color: #34d399; font-weight: 600; }}
    .warn-badge {{ color: #f87171; font-weight: 700; }}
    .exam-warn-box {{ background: rgba(239, 68, 68, 0.18); border: 1px solid #ef4444; color: #fecaca; padding: 10px 12px; border-radius: 8px; margin-bottom: 12px; }}
    .q-card {{ background: #0f172a; border: 1px solid #1e293b; border-radius: 10px; padding: 14px 16px; margin-bottom: 12px; }}
    .q-head {{ display: flex; align-items: center; gap: 10px; margin-bottom: 8px; }}
    .ans-pill {{ margin-left: auto; background: rgba(16, 185, 129, 0.18); border: 1px solid rgba(52, 211, 153, 0.45); color: #6ee7b7; padding: 2px 9px; border-radius: 999px; font-size: 12px; font-weight: 700; }}
    .q-stem {{ margin: 0 0 10px; white-space: pre-line; color: #f1f5f9; }}
    .q-opts {{ list-style: none; padding: 0; margin: 0 0 10px; display: flex; flex-direction: column; gap: 5px; }}
    .q-opts li {{ padding: 6px 10px; border-radius: 6px; background: #162033; font-size: 13px; }}
    .q-opts li.opt-correct {{ background: rgba(16, 185, 129, 0.16); border: 1px solid rgba(52, 211, 153, 0.5); color: #d1fae5; }}
    .q-just {{ background: #111b2e; border-left: 3px solid #38bdf8; padding: 8px 12px; border-radius: 6px; font-size: 13px; margin-bottom: 10px; }}
    .q-just-title {{ font-size: 11px; text-transform: uppercase; font-weight: 700; color: #7dd3fc; margin-bottom: 4px; }}
    .q-just p {{ margin: 4px 0; }}
    .q-3d {{ display: flex; flex-wrap: wrap; gap: 6px; align-items: center; font-size: 12px; }}
    .chip-sub {{ background: #1e293b; color: #cbd5e1; padding: 2px 8px; border-radius: 999px; }}
    .chip-3d {{ background: rgba(14, 165, 233, 0.16); border: 1px solid rgba(56, 189, 248, 0.35); color: #bae6fd; padding: 2px 8px; border-radius: 999px; }}
    .chip-pw {{ background: rgba(168, 85, 247, 0.18); border: 1px solid rgba(192, 132, 252, 0.45); color: #e9d5ff; padding: 2px 8px; border-radius: 999px; }}
    .chip-none {{ color: #64748b; font-style: italic; }}
  </style>
</head>
<body>
  <div class="wrap">
    <h1>Relatório de Auditoria — Importação dos Simulados (Fase A)</h1>
    <div class="{banner_cls}">{html.escape(banner_msg)}</div>
    <div class="kpis">
      <div class="kpi"><span>Provas Importadas</span><strong>{len(exams)}</strong></div>
      <div class="kpi"><span>Questões Objetivas</span><strong>{total_q}</strong></div>
      <div class="kpi"><span>Com Vínculo 3D</span><strong>{total_3d}/{total_q}</strong></div>
      <div class="kpi"><span>Avisos de Parsing</span><strong>{total_warns}</strong></div>
    </div>
    <table>
      <thead>
        <tr>
          <th>ID da Prova</th>
          <th>Arquivo PDF</th>
          <th>Problema</th>
          <th>Trilha</th>
          <th>Objetivas</th>
          <th>Vínculo 3D</th>
          <th>Avisos</th>
        </tr>
      </thead>
      <tbody>{''.join(summary_rows)}</tbody>
    </table>
    {''.join(exam_sections)}
  </div>
</body>
</html>"""


def main() -> None:
    problems_map = json.loads(PROBLEMS_MAP_PATH.read_text(encoding="utf-8"))
    centroids = json.loads(CENTROIDS_PATH.read_text(encoding="utf-8"))
    valid_sids = set(centroids.keys()) - {"cortex_glass", "brainstem_ref"}

    pathway_names_by_sub: dict[str, list[str]] = {}
    pathway_nodes_by_sub: dict[str, dict[str, list[str]]] = {}
    for prob in problems_map["problems"]:
        for sub in prob["submodules"]:
            pws = sub.get("pathways", [])
            pathway_names_by_sub[sub["id"]] = [pw["name"] for pw in pws]
            pathway_nodes_by_sub[sub["id"]] = {
                pw["name"]: list(pw.get("nodes", [])) for pw in pws
            }

    matched_files: list[tuple[int, int, Path]] = []
    for p in SIMULADOS_DIR.glob("*.pdf"):
        m = FILE_PATTERN.match(unicodedata.normalize("NFC", p.name))
        if m:
            prob_num = int(m.group(1))
            track_key = _canonical_track(m.group(2))
            matched_files.append((prob_num, TRACK_ORDER[track_key], p))

    matched_files.sort(key=lambda item: (item[0], item[1], item[2].name))
    pdf_files = [item[2] for item in matched_files]

    if not pdf_files:
        raise FileNotFoundError(
            f"Nenhum PDF compatível (p<1-6>_(geral|neuro|manejo|intoxicação_abstinência).pdf) encontrado em {SIMULADOS_DIR}"
        )

    exams: list[dict[str, Any]] = []
    warnings_by_exam: dict[str, list[str]] = {}

    for pdf_path in pdf_files:
        exam_dict, warns = _parse_exam_pdf(
            pdf_path, valid_sids, pathway_names_by_sub, pathway_nodes_by_sub
        )
        exams.append(exam_dict)
        warnings_by_exam[exam_dict["id"]] = warns

    payload = {
        "version": "1.1",
        "generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "tracksMeta": {
            "geral": {"label": "Prova Geral (Tutoria)", "shortLabel": "Geral"},
            "neuro": {"label": "Prova de Neurofisiologia", "shortLabel": "Neurofisiologia"},
            "manejo": {"label": "Prova de Manejo Clínico", "shortLabel": "Manejo Clínico"},
            "intoxicacao_abstinencia": {
                "label": "Prova de Intoxicação e Abstinência",
                "shortLabel": "Intoxicação & Abstinência",
            },
        },
        "exams": exams,
    }

    OUT_JSON_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON_PATH.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")

    audit_html = _render_audit_html(exams, warnings_by_exam, centroids)
    OUT_AUDIT_PATH.write_text(audit_html, encoding="utf-8")

    total_q = sum(e["totalQuestions"] for e in exams)
    total_3d = sum(
        1
        for e in exams
        for q in e["questions"]
        if q.get("focusStructureIds") or q.get("focusPathwayName")
    )
    total_warns = sum(len(w) for w in warnings_by_exam.values())

    print(f"Wrote {OUT_JSON_PATH}: {len(exams)} exams, {total_q} objective questions, {total_3d} with 3D links, {total_warns} warnings.")
    print(f"Wrote {OUT_AUDIT_PATH}")
    for e in exams:
        eid = e["id"]
        warns = warnings_by_exam[eid]
        q3d = sum(1 for q in e["questions"] if q.get("focusStructureIds") or q.get("focusPathwayName"))
        print(f"  - {eid} ({e['sourceFile']}): {e['totalQuestions']} Qs | {q3d} 3D | {len(warns)} warns {warns if warns else ''}")


if __name__ == "__main__":
    main()
