"""Gera e prepara os 8 assets PNG oficiais do MapeaTEA + fallback origin-clean em JS.

Uso:
  c:/Users/apena/Documents/atlas-saude-mental/.venv/Scripts/python.exe prepare_assets.py
"""

from __future__ import annotations

import base64
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

BASE_DIR = Path(__file__).resolve().parent
UPLOAD_DIR = Path(
    "C:/Users/apena/.gemini/antigravity/brain/14178869-7e04-42c2-b38b-9e1cd577838e/.user_uploaded"
)

SRC_CARTAO_01_FRENTE = UPLOAD_DIR / "media_1796218749155_cfc583b4.jpg"
SRC_CARTAO_01_VERSO = UPLOAD_DIR / "media_1796218749151_5f9c8a53.jpg"
SRC_ROLETA_FRENTE = UPLOAD_DIR / "media_1796218710815_83648911.jpg"
SRC_ROLETA_VERSO = UPLOAD_DIR / "media_1796218710813_fd3b5f23.jpg"

CARD_W, CARD_H = 1016, 1024
WHEEL_SIZE = 760

FONT_REG_PATH = "C:/Windows/Fonts/segoeui.ttf"
FONT_BOLD_PATH = "C:/Windows/Fonts/segoeuib.ttf"
FONT_SEMI_PATH = "C:/Windows/Fonts/segoeuisl.ttf"


def load_font(path: str, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(path, size=size)


def rounded_card_mask(w: int, h: int, margin: int = 8, radius: int = 44) -> Image.Image:
    """Máscara arredondada 4x supersampled para borda externa limpa do cartão."""
    scale = 4
    mask_hi = Image.new("L", (w * scale, h * scale), 0)
    draw = ImageDraw.Draw(mask_hi)
    draw.rounded_rectangle(
        [margin * scale, margin * scale, (w - margin) * scale, (h - margin) * scale],
        radius=radius * scale,
        fill=255,
    )
    return mask_hi.resize((w, h), Image.Resampling.LANCZOS)


def prepare_uploaded_card(src_path: Path, dst_path: Path, border_trim=(5, 8, 5, 8)) -> Image.Image:
    """Converte o cartão enviado para RGBA 1016x1024 com cantos arredondados suaves."""
    im = Image.open(src_path).convert("RGB")
    w, h = im.size
    # Ajuste fino para centralizar exatamente no quadro 1016x1024 sem alterar razão de texto
    canvas = Image.new("RGBA", (CARD_W, CARD_H), (255, 255, 255, 255))
    # Redimensionar proporcionalmente preservando textos nítidos
    resized = im.resize((CARD_W, CARD_H), Image.Resampling.LANCZOS).convert("RGBA")
    canvas.paste(resized, (0, 0))
    mask = rounded_card_mask(CARD_W, CARD_H, margin=8, radius=42)
    canvas.putalpha(mask)
    # Traço de borda sutil cinza-azulado no contorno arredondado para acabamento laminado
    draw = ImageDraw.Draw(canvas)
    draw.rounded_rectangle(
        [9, 9, CARD_W - 9, CARD_H - 9],
        radius=41,
        outline=(216, 222, 233, 255),
        width=2,
    )
    canvas.save(dst_path, "PNG", optimize=True)
    return canvas


def prepare_wheel_face(src_path: Path, dst_path: Path, cx: float, cy: float, rout: float) -> Image.Image:
    """Recorta concentricamente a roleta em torno do centro medido e aplica máscara circular."""
    im = Image.open(src_path).convert("RGBA")
    arr = np.array(im)

    # Recorte quadrado centrado em (cx, cy) com raio ligeiramente maior que o anel azul externo
    pad = rout * (WHEEL_SIZE / (2.0 * 372.0))
    x0 = cx - pad
    y0 = cy - pad
    x1 = cx + pad
    y1 = cy + pad

    cropped = im.transform(
        (WHEEL_SIZE, WHEEL_SIZE),
        Image.Transform.EXTENT,
        (x0, y0, x1, y1),
        resample=Image.Resampling.BICUBIC,
    )

    # Máscara circular supersampled centrada exatamente em (380, 380)
    scale = 4
    s_hi = WHEEL_SIZE * scale
    mask_hi = Image.new("L", (s_hi, s_hi), 0)
    d_hi = ImageDraw.Draw(mask_hi)
    r_mask = 374 * scale
    c_hi = s_hi // 2
    d_hi.ellipse([c_hi - r_mask, c_hi - r_mask, c_hi + r_mask, c_hi + r_mask], fill=255)
    mask = mask_hi.resize((WHEEL_SIZE, WHEEL_SIZE), Image.Resampling.LANCZOS)

    out = Image.new("RGBA", (WHEEL_SIZE, WHEEL_SIZE), (0, 0, 0, 0))
    out.paste(cropped, (0, 0), mask)

    # Limpa eventuais quinas esbranquiçadas próximas à borda externa mantendo o anel azul nítido
    out_arr = np.array(out)
    yy, xx = np.ogrid[:WHEEL_SIZE, :WHEEL_SIZE]
    dist = np.sqrt((xx - WHEEL_SIZE / 2.0) ** 2 + (yy - WHEEL_SIZE / 2.0) ** 2)
    outer_white = (dist > 368.0) & (out_arr[:, :, 0] > 210) & (out_arr[:, :, 1] > 210) & (out_arr[:, :, 2] > 210)
    out_arr[outer_white, 3] = 0
    out = Image.fromarray(out_arr, "RGBA")

    out.save(dst_path, "PNG", optimize=True)
    return out


def create_seta_roleta(dst_path: Path) -> Image.Image:
    """Gera seta-roleta.png em 760x760 transparente com eixo exato em (380, 380) apontando 0° (12h)."""
    scale = 2
    W = WHEEL_SIZE * scale
    cx = W // 2
    cy = W // 2
    im = Image.new("RGBA", (W, W), (0, 0, 0, 0))

    # Sombra discreta sob a seta
    shadow = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    ds = ImageDraw.Draw(shadow)

    def draw_pointer_shape(draw_obj: ImageDraw.ImageDraw, fill_body, fill_accent, outline_col, dy=0):
        # Corpo afunilado da seta subindo do centro (cy) até r = 240 px (480 em 2x),
        # chegando dentro da fatia colorida sem cobrir os algarismos (~r = 285 px).
        tip_y = cy - int(242 * scale) + dy
        neck_y = cy - int(186 * scale) + dy
        tail_y = cy + int(76 * scale) + dy
        head_half = int(28 * scale)
        shaft_top = int(11 * scale)
        shaft_bot = int(18 * scale)
        tail_half = int(16 * scale)

        poly = [
            (cx, tip_y),
            (cx + head_half, neck_y),
            (cx + shaft_top, neck_y + int(4 * scale)),
            (cx + shaft_bot, cy + dy),
            (cx + tail_half, tail_y),
            (cx, tail_y - int(10 * scale)),
            (cx - tail_half, tail_y),
            (cx - shaft_bot, cy + dy),
            (cx - shaft_top, neck_y + int(4 * scale)),
            (cx - head_half, neck_y),
        ]
        draw_obj.polygon(poly, fill=fill_body, outline=outline_col)

        # Friso esquerdo mais claro dando volume 3D facetado
        facet_left = [
            (cx, tip_y + int(3 * scale)),
            (cx, cy + dy),
            (cx - shaft_bot + int(2 * scale), cy + dy),
            (cx - shaft_top, neck_y + int(4 * scale)),
            (cx - head_half + int(3 * scale), neck_y),
        ]
        draw_obj.polygon(facet_left, fill=fill_accent)

        # Anel de encaixe central (receberá o pino bailarina no palco)
        hub_r = int(34 * scale)
        draw_obj.ellipse(
            [cx - hub_r, cy - hub_r + dy, cx + hub_r, cy + hub_r + dy],
            fill=fill_body,
            outline=outline_col,
            width=int(3 * scale),
        )
        inner_r = int(23 * scale)
        draw_obj.ellipse(
            [cx - inner_r, cy - inner_r + dy, cx + inner_r, cy + inner_r + dy],
            fill=(226, 232, 240, 255) if dy == 0 else fill_body,
            outline=(148, 163, 184, 255) if dy == 0 else fill_body,
            width=int(2 * scale),
        )

    draw_pointer_shape(
        ds,
        fill_body=(15, 23, 42, 90),
        fill_accent=(15, 23, 42, 90),
        outline_col=None,
        dy=int(5 * scale),
    )
    shadow = shadow.filter(ImageFilter.GaussianBlur(radius=6 * scale))
    im.alpha_composite(shadow)

    fg = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    dfg = ImageDraw.Draw(fg)
    draw_pointer_shape(
        dfg,
        fill_body=(29, 78, 216, 255),      # Azul royal clínico (#1D4ED8)
        fill_accent=(59, 130, 246, 255),   # Realce esquerdo (#3B82F6)
        outline_col=(30, 58, 138, 255),    # Contorno marinho (#1E3A8A)
        dy=0,
    )
    im.alpha_composite(fg)

    out = im.resize((WHEEL_SIZE, WHEEL_SIZE), Image.Resampling.LANCZOS)
    out.save(dst_path, "PNG", optimize=True)
    return out


def wrap_text(draw: ImageDraw.ImageDraw, text: str, font: ImageFont.FreeTypeFont, max_w: int) -> list[str]:
    words = text.split(" ")
    lines: list[str] = []
    cur = ""
    for w in words:
        cand = f"{cur} {w}".strip()
        if draw.textlength(cand, font=font) <= max_w:
            cur = cand
        else:
            if cur:
                lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def draw_vector_illustration(
    card_img: Image.Image, kind: str, box: tuple[int, int, int, int]
) -> None:
    """Desenha ilustração vetorial clínica limpa e expressiva na área central do cartão."""
    x0, y0, x1, y1 = box
    W = (x1 - x0) * 2
    H = (y1 - y0) * 2
    canvas = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(canvas)

    # Fundo pastel suave dentro do quadro arredondado
    if kind == "item02":
        bg_top, bg_bot = (239, 246, 255, 255), (219, 234, 254, 255)
    elif kind == "item06":
        bg_top, bg_bot = (255, 247, 237, 255), (254, 243, 199, 255)
    else:
        bg_top, bg_bot = (253, 242, 248, 255), (243, 232, 255, 255)

    d.rounded_rectangle([0, 0, W - 1, H - 1], radius=36, fill=bg_top)
    d.rectangle([0, int(H * 0.72), W, H], fill=bg_bot)
    d.line([(0, int(H * 0.72)), (W, int(H * 0.72))], fill=(203, 213, 225, 200), width=4)

    skin = (252, 206, 169, 255)
    skin_outline = (115, 72, 48, 255)
    hair_dark = (88, 52, 34, 255)
    hair_mom = (112, 66, 38, 255)
    shirt_mom = (244, 114, 130, 255)
    shirt_kid = (37, 99, 235, 255)

    def draw_mom(cx_m: float, cy_m: float, facing_right: bool = True, calling: bool = False):
        x = int(W * cx_m)
        y = int(H * cy_m)
        # Cabelo longo atrás
        d.ellipse([x - 120, y - 95, x + 120, y + 185], fill=hair_mom, outline=hair_dark, width=5)
        # Tronco / blusa rosa coral
        d.chord([x - 135, y + 115, x + 135, y + 410], 180, 360, fill=shirt_mom, outline=skin_outline, width=5)
        # Cabeça
        d.ellipse([x - 90, y - 75, x + 90, y + 115], fill=skin, outline=skin_outline, width=5)
        # Franja suave
        d.chord([x - 92, y - 82, x + 92, y + 12], 180, 360, fill=hair_mom, outline=hair_dark, width=4)
        # Orelha
        ex = x - 88 if facing_right else x + 64
        d.ellipse([ex, y + 10, ex + 24, y + 42], fill=skin, outline=skin_outline, width=4)
        # Bochecha rosada
        bx = x + 36 if facing_right else x - 62
        d.ellipse([bx, y + 44, bx + 28, y + 62], fill=(248, 165, 165, 210))
        # Olho + brilho
        ex1 = x + 22 if facing_right else x - 38
        d.ellipse([ex1, y + 12, ex1 + 18, y + 32], fill=(30, 41, 59, 255))
        d.ellipse([ex1 + 4, y + 16, ex1 + 10, y + 22], fill=(255, 255, 255, 255))
        # Boca
        if calling:
            d.ellipse([x + 28, y + 58, x + 54, y + 84], fill=(220, 38, 38, 255), outline=skin_outline, width=3)
        else:
            mx = x + 14 if facing_right else x - 44
            d.arc([mx, y + 50, mx + 44, y + 80], 10, 170, fill=(180, 55, 65, 255), width=5)

    def draw_kid(cx_k: float, cy_k: float, look_dir: str = "right", sad: bool = False):
        x = int(W * cx_k)
        y = int(H * cy_k)
        # Camiseta azul royal
        d.chord([x - 115, y + 100, x + 115, y + 350], 180, 360, fill=shirt_kid, outline=skin_outline, width=5)
        # Cabeça infantil arredondada
        d.ellipse([x - 84, y - 68, x + 84, y + 104], fill=skin, outline=skin_outline, width=5)
        # Cabelo cacheado fofo no topo
        for dx_c, dy_c, r_c in [(-52, -52, 34), (-18, -66, 38), (20, -64, 38), (54, -50, 32)]:
            d.ellipse([x + dx_c - r_c, y + dy_c - r_c, x + dx_c + r_c, y + dy_c + r_c], fill=hair_dark)
        # Bochecha
        bx = x + 28 if look_dir == "right" else x - 54
        d.ellipse([bx, y + 40, bx + 26, y + 56], fill=(248, 165, 165, 210))
        # Olhos
        ex1 = x + 26 if look_dir == "right" else x - 42
        d.ellipse([ex1, y + 10, ex1 + 17, y + 30], fill=(30, 41, 59, 255))
        d.ellipse([ex1 + 4, y + 14, ex1 + 10, y + 20], fill=(255, 255, 255, 255))
        # Boca neutra ou leve desvio
        if sad:
            d.arc([x - 18, y + 58, x + 26, y + 82], 200, 340, fill=skin_outline, width=5)
        else:
            d.line([(x + 6, y + 66), (x + 34, y + 66)], fill=skin_outline, width=5)

    if kind == "item02":
        for rad in (85, 130, 175):
            d.arc(
                [int(W * 0.35) - rad, int(H * 0.36) - rad, int(W * 0.35) + rad, int(H * 0.36) + rad],
                start=-36,
                end=36,
                fill=(37, 99, 235, 220),
                width=9,
            )
        draw_mom(0.22, 0.36, facing_right=True, calling=True)
        d.ellipse([int(W * 0.30), int(H * 0.56), int(W * 0.36), int(H * 0.68)], fill=skin, outline=skin_outline, width=4)
        draw_kid(0.71, 0.44, look_dir="right", sad=False)
        d.rounded_rectangle([int(W * 0.83), int(H * 0.62), int(W * 0.90), int(H * 0.76)], radius=10, fill=(234, 179, 8, 255), outline=skin_outline, width=4)
        d.rounded_rectangle([int(W * 0.87), int(H * 0.49), int(W * 0.94), int(H * 0.63)], radius=10, fill=(22, 163, 74, 255), outline=skin_outline, width=4)
        d.ellipse([int(W * 0.46), int(H * 0.14), int(W * 0.55), int(H * 0.34)], fill=(255, 255, 255, 245), outline=(216, 27, 96, 255), width=5)
        fq = load_font(FONT_BOLD_PATH, 64)
        d.text((int(W * 0.493), int(H * 0.165)), "?", font=fq, fill=(216, 27, 96, 255))

    elif kind == "item06":
        d.rounded_rectangle([int(W * 0.69), int(H * 0.27), int(W * 0.93), int(H * 0.31)], radius=8, fill=(180, 120, 72, 255), outline=skin_outline, width=4)
        d.rounded_rectangle([int(W * 0.74), int(H * 0.11), int(W * 0.81), int(H * 0.27)], radius=8, fill=(56, 189, 248, 255), outline=skin_outline, width=4)
        d.ellipse([int(W * 0.84), int(H * 0.13), int(W * 0.91), int(H * 0.27)], fill=(249, 115, 22, 255), outline=skin_outline, width=4)
        draw_kid(0.24, 0.43, look_dir="right", sad=False)
        draw_mom(0.56, 0.35, facing_right=False, calling=False)
        d.line([(int(W * 0.29), int(H * 0.66)), (int(W * 0.46), int(H * 0.58))], fill=skin, width=22)
        d.ellipse([int(W * 0.43), int(H * 0.53), int(W * 0.49), int(H * 0.63)], fill=skin, outline=skin_outline, width=4)

    else:
        draw_mom(0.25, 0.36, facing_right=True, calling=False)
        for x_dot in range(int(W * 0.37), int(W * 0.57), 28):
            d.ellipse([x_dot, int(H * 0.36), x_dot + 12, int(H * 0.385)], fill=(216, 27, 96, 190))
        d.line([(int(W * 0.56), int(H * 0.31)), (int(W * 0.60), int(H * 0.43))], fill=(220, 38, 38, 220), width=7)
        draw_kid(0.73, 0.43, look_dir="right", sad=True)

    # Recorta exatamente no retângulo com cantos arredondados
    w_box, h_box = x1 - x0, y1 - y0
    resized = canvas.resize((w_box, h_box), Image.Resampling.LANCZOS)
    mask_box = Image.new("L", (w_box, h_box), 0)
    ImageDraw.Draw(mask_box).rounded_rectangle([0, 0, w_box - 1, h_box - 1], radius=18, fill=255)
    card_img.paste(resized, (x0, y0), mask_box)


def generate_derived_verso_card(
    template_card: Image.Image,
    dst_path: Path,
    item_num: str,
    title: str,
    illus_kind: str,
    caption: str,
    question: str,
    sim_pts: str,
    nao_pts: str,
) -> Image.Image:
    """Clona cabeçalho/banner/rodapé exatos de cartao-01-verso e substitui conteúdo do item."""
    card = template_card.copy()
    d = ImageDraw.Draw(card)

    # 1. Número na pílula superior direita (852, 28 -> 975, 90)
    d.rounded_rectangle([854, 30, 972, 88], radius=16, fill=(252, 238, 245, 255))
    f_num = load_font(FONT_BOLD_PATH, 34)
    nw = d.textlength(item_num, font=f_num)
    d.text((913 - nw / 2, 39), item_num, font=f_num, fill=(216, 27, 96, 255))

    # 2. Título do item (x: 50..960, y: 112..164)
    d.rectangle([48, 110, 968, 165], fill=(255, 255, 255, 255))
    f_title = load_font(FONT_BOLD_PATH, 35)
    d.text((54, 117), title, font=f_title, fill=(39, 34, 62, 255))

    # 3. Área da ilustração + legenda (mantém borda arredondada do template, limpa interior x:64..950, y:242..536)
    d.rounded_rectangle(
        [58, 236, 958, 500], radius=22, fill=(255, 255, 255, 255), outline=(241, 212, 224, 255), width=2
    )
    draw_vector_illustration(card, illus_kind, (92, 244, 924, 492))
    d.rectangle([50, 502, 966, 546], fill=(255, 255, 255, 255))
    d.line([(54, 547), (962, 547)], fill=(224, 228, 236, 255), width=2)
    f_cap = load_font(FONT_REG_PATH, 24)
    cw = d.textlength(caption, font=f_cap)
    d.text(((CARD_W - cw) / 2, 506), caption, font=f_cap, fill=(51, 65, 85, 255))

    # 4. Caixa da pergunta rosa claro (x: 54..962, y: 554..702)
    d.rounded_rectangle([54, 554, 962, 702], radius=22, fill=(253, 241, 247, 255))
    f_qtag = load_font(FONT_BOLD_PATH, 21)
    d.text((78, 572), f"PERGUNTA AO RESPONSÁVEL \u00b7 ITEM {item_num}", font=f_qtag, fill=(216, 27, 96, 255))
    f_q = load_font(FONT_BOLD_PATH, 28)
    q_lines = wrap_text(d, question, f_q, 835)
    qy = 606 if len(q_lines) <= 2 else 598
    for line in q_lines:
        d.text((78, qy), line, font=f_q, fill=(39, 34, 62, 255))
        qy += 35

    # 5. Opções SIM / NÃO com pontuação exata
    f_opt = load_font(FONT_BOLD_PATH, 36)
    f_pts = load_font(FONT_BOLD_PATH, 22)

    # Limpa área dos rótulos SIM / NÃO dentro das duas caixas mantendo os círculos e bordas originais
    for bx, label, pts_str, is_alert in [
        (56, "SIM", sim_pts, sim_pts.startswith("1")),
        (516, "N\u00c3O", nao_pts, nao_pts.startswith("1")),
    ]:
        # Caixa inteira limpa mantendo estilo fiel
        d.rounded_rectangle(
            [bx, 748, bx + 444, 856],
            radius=20,
            fill=(255, 255, 255, 255),
            outline=(216, 206, 216, 255),
            width=2,
        )
        # Círculo de resposta vazio (sem marcação física)
        d.ellipse([bx + 22, 782, bx + 62, 822], fill=(255, 255, 255, 255), outline=(200, 62, 128, 255), width=3)
        d.text((bx + 82, 777), label, font=f_opt, fill=(39, 34, 62, 255))
        # Pílula de pontos
        pill_x0, pill_y0, pill_x1, pill_y1 = bx + 266, 770, bx + 422, 832
        pill_fill = (252, 232, 241, 255) if is_alert else (253, 241, 247, 255)
        d.rounded_rectangle([pill_x0, pill_y0, pill_x1, pill_y1], radius=14, fill=pill_fill)
        pw = d.textlength(pts_str, font=f_pts)
        d.text(((pill_x0 + pill_x1 - pw) / 2, 786), pts_str, font=f_pts, fill=(216, 27, 96, 255))

    # 6. Rodapé ITEM XX: ___ ponto(s)
    d.rectangle([55, 875, 420, 922], fill=(255, 255, 255, 255))
    f_foot = load_font(FONT_BOLD_PATH, 26)
    d.text((68, 882), f"ITEM {item_num}: ___ ponto(s)", font=f_foot, fill=(39, 34, 62, 255))

    # Preserva máscara arredondada limpa
    card.putalpha(template_card.getchannel("A"))
    card.save(dst_path, "PNG", optimize=True)
    return card


def build_embedded_js(asset_names: list[str]) -> None:
    """Empacota base64 em JS apenas como fallback quando aberto via file:// sem servidor."""
    payload = {}
    for name in asset_names:
        raw = (BASE_DIR / name).read_bytes()
        payload[name] = "data:image/png;base64," + base64.b64encode(raw).decode("ascii")
    js_path = BASE_DIR / "assets-fallback.js"
    js_path.write_text(
        "window.MAPEATEA_EMBEDDED_ASSETS = " + json.dumps(payload) + ";\n",
        encoding="utf-8",
    )


def main() -> None:
    c1_f = prepare_uploaded_card(SRC_CARTAO_01_FRENTE, BASE_DIR / "cartao-01-frente.png")
    c1_v = prepare_uploaded_card(SRC_CARTAO_01_VERSO, BASE_DIR / "cartao-01-verso.png")

    generate_derived_verso_card(
        template_card=c1_v,
        dst_path=BASE_DIR / "cartao-02-verso.png",
        item_num="02",
        title="Suspeita de dificuldade auditiva",
        illus_kind="item02",
        caption="A crian\u00e7a parece ignorar sons ou chamados, gerando d\u00favida sobre a audi\u00e7\u00e3o.",
        question="Voc\u00ea j\u00e1 se perguntou se a crian\u00e7a poderia ser surda?",
        sim_pts="1 ponto",
        nao_pts="0 pontos",
    )

    generate_derived_verso_card(
        template_card=c1_v,
        dst_path=BASE_DIR / "cartao-06-verso.png",
        item_num="06",
        title="Apontar com o dedo para pedir algo",
        illus_kind="item06",
        caption="A crian\u00e7a puxa a m\u00e3o do adulto em vez de apontar com o indicador.",
        question="A crian\u00e7a aponta com o dedo para pedir algo ou conseguir ajuda?",
        sim_pts="0 pontos",
        nao_pts="1 ponto",
    )

    generate_derived_verso_card(
        template_card=c1_v,
        dst_path=BASE_DIR / "cartao-14-verso.png",
        item_num="14",
        title="Contato visual na intera\u00e7\u00e3o",
        illus_kind="item14",
        caption="A crian\u00e7a desvia o olhar e evita sustentar contato visual com o cuidador.",
        question="A crian\u00e7a olha nos seus olhos quando voc\u00ea fala, brinca ou veste ela?",
        sim_pts="0 pontos",
        nao_pts="1 ponto",
    )

    prepare_wheel_face(
        SRC_ROLETA_FRENTE, BASE_DIR / "roleta-frente.png", cx=423.00, cy=380.50, rout=354.75
    )
    prepare_wheel_face(
        SRC_ROLETA_VERSO, BASE_DIR / "roleta-verso.png", cx=411.50, cy=388.00, rout=357.75
    )
    create_seta_roleta(BASE_DIR / "seta-roleta.png")

    assets = [
        "cartao-01-frente.png",
        "cartao-01-verso.png",
        "cartao-02-verso.png",
        "cartao-06-verso.png",
        "cartao-14-verso.png",
        "roleta-frente.png",
        "roleta-verso.png",
        "seta-roleta.png",
    ]
    build_embedded_js(assets)
    print("Assets gerados com sucesso:", ", ".join(assets))


if __name__ == "__main__":
    main()
