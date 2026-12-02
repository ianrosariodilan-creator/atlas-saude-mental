(() => {
  "use strict";

  const STAGE_W = 1920;
  const STAGE_H = 1080;
  const DURATION_MS = 52000;
  const DEG_PER_SECTOR = 360 / 21; // 17.142857142857142°

  const COLORS = {
    bg: "#F8FAFC",
    magenta: "#D81B60",
    navy: "#1E293B",
    slate: "#475569",
    green: "#16A34A",
    yellow: "#EAB308",
    red: "#DC2626",
  };

  const ASSET_FILES = [
    "cartao-01-frente.png",
    "cartao-01-verso.png",
    "cartao-02-verso.png",
    "cartao-06-verso.png",
    "cartao-14-verso.png",
    "roleta-frente.png",
    "roleta-verso.png",
    "seta-roleta.png",
  ];

  // Geometria principal do palco 1920x1080 (folga superior generosa para selos sem tocar nas argolas)
  const BINDER = {
    cx: 528,
    cy: 554,
    w: 598,
    h: 603, // razão exata 1016:1024 -> zero distorção de texto
    radius: 24,
  };

  const WHEEL = {
    cx: 1396,
    cy: 554,
    size: 612,
    radius: 306,
  };

  const SUBTITLES = [
    {
      start: 0,
      end: 8000,
      sceneLabel: "Cena 1/6",
      text: "Tecnologia lúdica e reutilizável para apoiar famílias e profissionais da Atenção Primária na aplicação do M-CHAT-R.",
      accent: COLORS.magenta,
    },
    {
      start: 8000,
      end: 18000,
      sceneLabel: "Cena 2/6",
      text: "Cada flashcard compara o comportamento esperado e o sinal de alerta em linguagem simples e visual.",
      accent: COLORS.green,
    },
    {
      start: 18000,
      end: 26000,
      sceneLabel: "Cena 3/6",
      text: "Ao identificar um sinal de alerta, gira-se a roleta para somar 1 ponto — sem precisar riscar os cartões.",
      accent: COLORS.green,
    },
    {
      start: 26000,
      end: 38000,
      sceneLabel: "Cena 4/6",
      text: "Conforme os pontos se acumulam ao longo dos 20 itens, a roleta sinaliza visualmente a mudança no grau de risco.",
      accent: COLORS.yellow,
    },
    {
      start: 38000,
      end: 47000,
      sceneLabel: "Cena 5/6",
      text: "No verso da roleta, a tabela orienta a conduta assistencial imediata para cada faixa de pontuação.",
      accent: COLORS.yellow,
    },
    {
      start: 47000,
      end: 52000,
      sceneLabel: "Cena 6/6",
      text: "Acompanhamento ágil, padronizado e acolhedor na Atenção Primária à Saúde.",
      accent: COLORS.magenta,
    },
  ];

  // Estado global determinístico
  const state = {
    assets: {},
    ready: false,
    currentTimeMs: 0,
    playing: false,
    recording: false,
    lastRafTs: null,
    rafId: null,
    bgPatternCanvas: null,
  };

  const canvas = document.getElementById("stage");
  const ctx = canvas.getContext("2d", { alpha: false });
  const appEl = document.getElementById("app");
  const loadingEl = document.getElementById("loading-overlay");
  const loadingTextEl = document.getElementById("loading-text");
  const btnPlay = document.getElementById("btn-play");
  const btnRestart = document.getElementById("btn-restart");
  const btnRecord = document.getElementById("btn-record");
  const scrubber = document.getElementById("scrubber");
  const timeDisplay = document.getElementById("time-display");
  const sceneBadge = document.getElementById("scene-badge");

  // ---------- Funções matemáticas e curvas suaves ----------
  const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);
  const clamp01 = (v) => clamp(v, 0, 1);
  const lerp = (a, b, t) => a + (b - a) * t;
  const invLerp = (a, b, v) => clamp01((v - a) / (b - a));

  function easeInOutCubic(t) {
    const x = clamp01(t);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }

  function easeOutCubic(t) {
    const x = clamp01(t);
    return 1 - Math.pow(1 - x, 3);
  }

  function easeOutBack(t) {
    const x = clamp01(t);
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  }

  // Curva cubic-bezier(p1x, p1y, p2x, p2y) por Newton/bissecção determinística
  function cubicBezier(p1x, p1y, p2x, p2y, t) {
    const x = clamp01(t);
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    const cx = 3 * p1x;
    const bx = 3 * (p2x - p1x) - cx;
    const ax = 1 - cx - bx;
    const cy = 3 * p1y;
    const by = 3 * (p2y - p1y) - cy;
    const ay = 1 - cy - by;
    let u = x;
    for (let i = 0; i < 6; i++) {
      const fx = ((ax * u + bx) * u + cx) * u - x;
      const dfx = (3 * ax * u + 2 * bx) * u + cx;
      if (Math.abs(fx) < 1e-5 || Math.abs(dfx) < 1e-6) break;
      u = clamp01(u - fx / dfx);
    }
    return clamp01(((ay * u + by) * u + cy) * u);
  }

  const easeClinic = (t) => cubicBezier(0.22, 1, 0.36, 1, t);

  function segProgress(ms, startMs, endMs, easeFn = easeInOutCubic) {
    return easeFn(invLerp(startMs, endMs, ms));
  }

  function pulseBell(ms, startMs, endMs) {
    const u = invLerp(startMs, endMs, ms);
    if (u <= 0 || u >= 1) return 0;
    return Math.sin(u * Math.PI);
  }

  // ---------- Carregamento determinístico (Promise.all) ----------
  function loadImageFromBlobOrUrl(srcUrl) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = (err) => reject(err);
      img.src = srcUrl;
    });
  }

  async function loadSingleAsset(filename) {
    // Via HTTP/HTTPS tenta fetch local primeiro (permite o usuário substituir PNGs diretamente)
    if (window.location.protocol === "http:" || window.location.protocol === "https:") {
      try {
        const res = await fetch(`./${filename}`, { cache: "no-store" });
        if (res.ok) {
          const blob = await res.blob();
          const objUrl = URL.createObjectURL(blob);
          return await loadImageFromBlobOrUrl(objUrl);
        }
      } catch (_) {
        // segue para fallback origin-clean
      }
    }
    const embedded = window.MAPEATEA_EMBEDDED_ASSETS && window.MAPEATEA_EMBEDDED_ASSETS[filename];
    if (embedded) {
      return await loadImageFromBlobOrUrl(embedded);
    }
    return await loadImageFromBlobOrUrl(`./${filename}`);
  }

  function preloadAllAssets() {
    return Promise.all(
      ASSET_FILES.map(async (name) => {
        const img = await loadSingleAsset(name);
        state.assets[name] = img;
      })
    );
  }

  // ---------- Fundo clínico offscreen pré-renderizado ----------
  function buildClinicDeskBackground() {
    const off = document.createElement("canvas");
    off.width = STAGE_W;
    off.height = STAGE_H;
    const octx = off.getContext("2d");

    // Fundo suave off-white #F8FAFC com profundidade de mesa clínica clara
    const baseGrad = octx.createLinearGradient(0, 0, 0, STAGE_H);
    baseGrad.addColorStop(0, "#F8FAFC");
    baseGrad.addColorStop(0.65, "#F4F7FB");
    baseGrad.addColorStop(1, "#EDF2F8");
    octx.fillStyle = baseGrad;
    octx.fillRect(0, 0, STAGE_W, STAGE_H);

    // Iluminação zenital sutil no centro do palco
    const spot = octx.createRadialGradient(STAGE_W * 0.5, STAGE_H * 0.45, 90, STAGE_W * 0.5, STAGE_H * 0.48, 1080);
    spot.addColorStop(0, "rgba(255, 255, 255, 0.78)");
    spot.addColorStop(0.55, "rgba(248, 250, 252, 0.25)");
    spot.addColorStop(1, "rgba(203, 213, 225, 0.24)");
    octx.fillStyle = spot;
    octx.fillRect(0, 0, STAGE_W, STAGE_H);

    // Textura sutil de mesa de consultório clara (veios lineares finíssimos + grade técnica quase imperceptível)
    octx.save();
    octx.strokeStyle = "rgba(148, 163, 184, 0.065)";
    octx.lineWidth = 1;
    for (let y = 160; y < STAGE_H - 90; y += 28) {
      octx.beginPath();
      octx.moveTo(0, y + 0.5);
      octx.lineTo(STAGE_W, y + 0.5);
      octx.stroke();
    }
    octx.strokeStyle = "rgba(30, 41, 59, 0.028)";
    for (let x = 120; x < STAGE_W; x += 120) {
      octx.beginPath();
      octx.moveTo(x + 0.5, 145);
      octx.lineTo(x + 0.5, STAGE_H - 125);
      octx.stroke();
    }
    octx.restore();

    // Superfície de apoio discreta sob o caderno e a roleta
    octx.save();
    const deskLine = octx.createLinearGradient(120, 0, STAGE_W - 120, 0);
    deskLine.addColorStop(0, "rgba(203, 213, 225, 0)");
    deskLine.addColorStop(0.15, "rgba(203, 213, 225, 0.55)");
    deskLine.addColorStop(0.85, "rgba(203, 213, 225, 0.55)");
    deskLine.addColorStop(1, "rgba(203, 213, 225, 0)");
    octx.fillStyle = deskLine;
    octx.fillRect(120, 882, STAGE_W - 240, 2);
    octx.restore();

    state.bgPatternCanvas = off;
  }

  // ---------- Helpers de desenho vetorial ----------
  function roundRectPath(c, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + rad, y);
    c.lineTo(x + w - rad, y);
    c.quadraticCurveTo(x + w, y, x + w, y + rad);
    c.lineTo(x + w, y + h - rad);
    c.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    c.lineTo(x + rad, y + h);
    c.quadraticCurveTo(x, y + h, x, y + h - rad);
    c.lineTo(x, y + rad);
    c.quadraticCurveTo(x, y, x + rad, y);
    c.closePath();
  }

  function drawRoundedCardImage(img, x, y, w, h, r, alpha = 1) {
    ctx.save();
    ctx.globalAlpha *= alpha;
    roundRectPath(ctx, x, y, w, h, r);
    ctx.clip();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, x, y, w, h);
    ctx.restore();
  }

  // Projeção 3D realista (perspective + rotateY) preservando leitura sem espelhar o verso
  function draw3DRotateY({
    frontImg,
    backImg,
    cx,
    cy,
    w,
    h,
    angleRad,
    isCircular = false,
    radius = 26,
    onFrontFlat = null,
    onBackFlat = null,
  }) {
    const norm = ((angleRad % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const cosA = Math.cos(norm);
    const sinA = Math.sin(norm);
    const showBack = cosA < 0;
    const activeImg = showBack ? backImg : frontImg;

    // Quando está plano (0° ou 180°), desenha nítido em 1 drawImage para zero distorção de textos
    if (Math.abs(sinA) < 0.004) {
      const x = cx - w / 2;
      const y = cy - h / 2;
      ctx.save();
      ctx.shadowColor = "rgba(15, 23, 42, 0.16)";
      ctx.shadowBlur = 32;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 16;
      ctx.fillStyle = "rgba(255,255,255,0.01)";
      if (isCircular) {
        ctx.beginPath();
        ctx.arc(cx, cy, w / 2 - 4, 0, Math.PI * 2);
        ctx.fill();
      } else {
        roundRectPath(ctx, x + 4, y + 4, w - 8, h - 8, radius);
        ctx.fill();
      }
      ctx.restore();

      if (isCircular) {
        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(activeImg, x, y, w, h);
        ctx.restore();
      } else {
        drawRoundedCardImage(activeImg, x, y, w, h, radius);
      }
      if (!showBack && onFrontFlat) onFrontFlat();
      if (showBack && onBackFlat) onBackFlat();
      return;
    }

    // Sombra dinâmica na mesa que estreita quando o objeto fica de perfil (cosA -> 0)
    ctx.save();
    const shadowW = Math.max(24, Math.abs(cosA) * w * 0.48);
    const sg = ctx.createRadialGradient(cx, cy + h * 0.51, 8, cx, cy + h * 0.51, shadowW);
    sg.addColorStop(0, "rgba(15, 23, 42, 0.24)");
    sg.addColorStop(0.6, "rgba(15, 23, 42, 0.09)");
    sg.addColorStop(1, "rgba(15, 23, 42, 0)");
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.ellipse(cx, cy + h * 0.51, shadowW, 24, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Projeção perspectiva 3D por faixas verticais
    // Se estamos olhando para o verso (cosA < 0), giramos o ângulo efetivo em 180°
    // para que o verso permaneça sempre com texto legível da esquerda para a direita!
    const effAngle = showBack ? norm - Math.PI : norm;
    const effCos = Math.cos(effAngle);
    const effSin = Math.sin(effAngle);

    const focal = 1550;
    const slices = 96;
    const imgW = activeImg.naturalWidth || activeImg.width;
    const imgH = activeImg.naturalHeight || activeImg.height;
    const halfW = w / 2;

    // Espessura lateral laminada próxima de 90°
    const edgeVis = Math.pow(Math.abs(sinA), 2.5);
    if (edgeVis > 0.08) {
      ctx.save();
      const edgeX = cx + (sinA > 0 ? -1 : 1) * (Math.abs(effCos) * halfW * 0.02);
      ctx.fillStyle = isCircular ? "#1D4ED8" : "#E2E8F0";
      ctx.strokeStyle = isCircular ? "#1E3A8A" : "#CBD5E1";
      ctx.lineWidth = 2;
      const edgeH = h * (isCircular ? 0.94 : 0.98);
      roundRectPath(ctx, edgeX - 6 * edgeVis, cy - edgeH / 2, 12 * edgeVis, edgeH, 5);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    const shadeAlpha = clamp(0.18 * (1 - Math.abs(effCos)), 0, 0.22);

    for (let i = 0; i < slices; i++) {
      const u0 = i / slices;
      const u1 = (i + 1) / slices;
      const lx0 = (u0 - 0.5) * w;
      const lx1 = (u1 - 0.5) * w;

      const x3d0 = lx0 * effCos;
      const z3d0 = -lx0 * effSin;
      const x3d1 = lx1 * effCos;
      const z3d1 = -lx1 * effSin;

      const sc0 = focal / (focal - z3d0);
      const sc1 = focal / (focal - z3d1);

      const sx0 = cx + x3d0 * sc0;
      const sx1 = cx + x3d1 * sc1;
      const dh = h * ((sc0 + sc1) * 0.5);
      const sy = cy - dh / 2;
      const dw = Math.max(0.8, sx1 - sx0 + 0.65);

      ctx.drawImage(
        activeImg,
        u0 * imgW,
        0,
        (u1 - u0) * imgW,
        imgH,
        sx0,
        sy,
        dw,
        dh
      );
    }

    // Sombreamento especular sutil durante a inclinação 3D
    if (shadeAlpha > 0.005) {
      const boundW = Math.max(2, Math.abs(effCos) * w);
      ctx.fillStyle = `rgba(15, 23, 42, ${shadeAlpha.toFixed(3)})`;
      if (isCircular) {
        ctx.beginPath();
        ctx.ellipse(cx, cy, boundW / 2, h / 2, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        roundRectPath(ctx, cx - boundW / 2, cy - h / 2, boundW, h, radius * 0.5);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // ---------- Caderno de cartões + Argolas metálicas articuladas ----------
  function drawBinderStackShadow() {
    const { cx, cy, w, h, radius } = BINDER;
    const x = cx - w / 2;
    const y = cy - h / 2;
    // Duas páginas de fundo dando espessura real ao caderno de 20 cartões
    for (let layer = 2; layer >= 1; layer--) {
      const dx = layer * 5;
      const dy = layer * 6;
      ctx.save();
      ctx.shadowColor = layer === 2 ? "rgba(15, 23, 42, 0.14)" : "transparent";
      ctx.shadowBlur = layer === 2 ? 26 : 0;
      ctx.shadowOffsetY = layer === 2 ? 14 : 0;
      ctx.fillStyle = layer === 2 ? "#E2E8F0" : "#F1F5F9";
      ctx.strokeStyle = "#CBD5E1";
      ctx.lineWidth = 1.5;
      roundRectPath(ctx, x + dx, y + dy, w - 4, h - 4, radius);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawBinderRings(ringWiggle = 0) {
    const { cx, cy, w, h } = BINDER;
    const topY = cy - h / 2;
    const ringXs = [cx - w * 0.34, cx - w * 0.115, cx + w * 0.115, cx + w * 0.34];

    for (const rx of ringXs) {
      ctx.save();
      ctx.translate(rx, topY + 14);
      ctx.rotate(ringWiggle * 0.08);

      // Furo reforçado no cartão plastificado
      ctx.fillStyle = "#334155";
      ctx.beginPath();
      ctx.arc(0, 6, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.65)";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Argola metálica dupla (aço escovado com reflexo especular)
      ctx.shadowColor = "rgba(15, 23, 42, 0.28)";
      ctx.shadowBlur = 7;
      ctx.shadowOffsetY = 3;

      const ringGrad = ctx.createLinearGradient(-12, -32, 12, 14);
      ringGrad.addColorStop(0, "#94A3B8");
      ringGrad.addColorStop(0.35, "#F8FAFC");
      ringGrad.addColorStop(0.65, "#CBD5E1");
      ringGrad.addColorStop(1, "#475569");

      ctx.strokeStyle = ringGrad;
      ctx.lineWidth = 7.5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.ellipse(0, -14, 10, 22, 0, Math.PI * 0.16, Math.PI * 1.84, false);
      ctx.stroke();

      // Fio de brilho fino no topo da argola
      ctx.shadowColor = "transparent";
      ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(-2, -16, 7.5, 18, 0, Math.PI * 1.05, Math.PI * 1.65, false);
      ctx.stroke();

      ctx.restore();
    }
  }

  // Folheamento vertical articulado pelas argolas superiores (Cena 4)
  function drawBinderWithPageFlip(underImg, turningImg, flipProgress) {
    const { cx, cy, w, h, radius } = BINDER;
    const x = cx - w / 2;
    const y = cy - h / 2;

    drawBinderStackShadow();

    // Página de baixo sempre visível
    drawRoundedCardImage(underImg, x, y, w, h, radius);

    // Página que está virando para cima pelas argolas (0 -> 1)
    if (flipProgress > 0.002 && flipProgress < 0.998) {
      const lift = easeInOutCubic(flipProgress);
      const scaleY = Math.cos(lift * Math.PI * 0.56);
      // Sombra projetada sobre a folha de baixo
      ctx.save();
      ctx.fillStyle = `rgba(15, 23, 42, ${(0.22 * Math.sin(lift * Math.PI)).toFixed(3)})`;
      roundRectPath(ctx, x, y, w, h * clamp(0.25 + (1 - lift) * 0.75, 0.15, 1), radius);
      ctx.fill();
      ctx.restore();

      if (scaleY > 0.04) {
        const curH = h * scaleY;
        const flareW = w * (1 + 0.03 * Math.sin(lift * Math.PI));
        const fx = cx - flareW / 2;
        ctx.save();
        ctx.shadowColor = "rgba(15, 23, 42, 0.25)";
        ctx.shadowBlur = 24;
        ctx.shadowOffsetY = 16 * Math.sin(lift * Math.PI);
        roundRectPath(ctx, fx, y, flareW, curH, radius);
        ctx.clip();
        ctx.globalAlpha = clamp01(1 - Math.pow(lift, 2.2));
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(turningImg, fx, y, flareW, curH);
        // Reflexo de curvatura na folha dobrada
        const sheen = ctx.createLinearGradient(0, y, 0, y + curH);
        sheen.addColorStop(0, "rgba(255,255,255,0.05)");
        sheen.addColorStop(0.7, `rgba(255,255,255,${(0.28 * Math.sin(lift * Math.PI)).toFixed(3)})`);
        sheen.addColorStop(1, "rgba(15,23,42,0.12)");
        ctx.fillStyle = sheen;
        ctx.fillRect(fx, y, flareW, curH);
        ctx.restore();
      }
    }

    drawBinderRings(Math.sin(flipProgress * Math.PI));
  }

  // ---------- Roleta Tátil + Pino Central estilo Bailarina ----------
  function drawBradPin(cx, cy) {
    ctx.save();
    // Sombra do pino metálico
    ctx.shadowColor = "rgba(15, 23, 42, 0.35)";
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 3;

    // Base circular metálica estilo bailarina (latão escovado / prata acetinada)
    const rimGrad = ctx.createRadialGradient(cx - 5, cy - 5, 2, cx, cy, 19);
    rimGrad.addColorStop(0, "#FFFBEB");
    rimGrad.addColorStop(0.35, "#FDE68A");
    rimGrad.addColorStop(0.75, "#D97706");
    rimGrad.addColorStop(1, "#78350F");
    ctx.fillStyle = rimGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, 17, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowColor = "transparent";
    // Domo interno metálico polido
    const capGrad = ctx.createRadialGradient(cx - 4, cy - 4, 1, cx, cy, 12);
    capGrad.addColorStop(0, "#FFFFFF");
    capGrad.addColorStop(0.45, "#FEF3C7");
    capGrad.addColorStop(1, "#B45309");
    ctx.fillStyle = capGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, 11.5, 0, Math.PI * 2);
    ctx.fill();

    // Fenda discreta de bailarina / reflexo especular
    ctx.strokeStyle = "rgba(120, 53, 15, 0.38)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx - 6, cy - 2);
    ctx.lineTo(cx + 6, cy + 2);
    ctx.stroke();

    ctx.restore();
  }

  function drawWheelPointer(angleDeg) {
    const setaImg = state.assets["seta-roleta.png"];
    ctx.save();
    ctx.translate(WHEEL.cx, WHEEL.cy);
    ctx.rotate((angleDeg * Math.PI) / 180);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(setaImg, -WHEEL.size / 2, -WHEEL.size / 2, WHEEL.size, WHEEL.size);
    ctx.restore();
    drawBradPin(WHEEL.cx, WHEEL.cy);
  }

  // ---------- Destaques luminosos e cursor ----------
  function drawHighlightBox(normX0, normY0, normX1, normY1, colorHex, intensity, labelText = null) {
    if (intensity <= 0.01) return;
    const { cx, cy, w, h } = BINDER;
    const bx = cx - w / 2 + normX0 * w;
    const by = cy - h / 2 + normY0 * h;
    const bw = (normX1 - normX0) * w;
    const bh = (normY1 - normY0) * h;

    ctx.save();
    ctx.globalAlpha = intensity;

    // Halo externo luminoso
    ctx.shadowColor = colorHex;
    ctx.shadowBlur = 22;
    ctx.strokeStyle = colorHex;
    ctx.lineWidth = 4.5;
    roundRectPath(ctx, bx, by, bw, bh, 14);
    ctx.stroke();

    // Preenchimento translúcido pulsante
    ctx.shadowBlur = 0;
    ctx.fillStyle = hexToRgba(colorHex, 0.11);
    roundRectPath(ctx, bx, by, bw, bh, 14);
    ctx.fill();

    if (labelText) {
      ctx.font = '700 16px "Segoe UI", sans-serif';
      const padX = 12;
      const tw = ctx.measureText(labelText).width + padX * 2;
      // Posiciona a etiqueta logo abaixo da caixa de resposta para não cobrir o cabeçalho "ASSINALE UMA RESPOSTA"
      const placeBelow = normY0 > 0.65;
      const lx = bx + bw / 2 - tw / 2;
      const ly = placeBelow ? by + bh + 6 : by - 31;
      ctx.fillStyle = colorHex;
      roundRectPath(ctx, lx, ly, tw, 25, 999);
      ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.textBaseline = "middle";
      ctx.textAlign = "center";
      ctx.fillText(labelText, lx + tw / 2, ly + 13);
    }
    ctx.restore();
  }

  function drawClinicalCursor(targetX, targetY, alpha) {
    if (alpha <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    // Anel luminoso de toque
    const rg = ctx.createRadialGradient(targetX, targetY, 4, targetX, targetY, 34);
    rg.addColorStop(0, "rgba(216, 27, 96, 0.35)");
    rg.addColorStop(0.6, "rgba(216, 27, 96, 0.14)");
    rg.addColorStop(1, "rgba(216, 27, 96, 0)");
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(targetX, targetY, 34, 0, Math.PI * 2);
    ctx.fill();

    // Ponteiro clínico branco com borda marinho
    ctx.translate(targetX, targetY);
    ctx.shadowColor = "rgba(15, 23, 42, 0.3)";
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 3;
    ctx.fillStyle = "#FFFFFF";
    ctx.strokeStyle = COLORS.navy;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, 30);
    ctx.lineTo(9, 23);
    ctx.lineTo(16, 36);
    ctx.lineTo(22, 33);
    ctx.lineTo(15, 20);
    ctx.lineTo(25, 19);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Arco/pulso luminoso viajando do cartão até o setor da roleta (Cena 3 e Cena 4)
  function drawTransferPulse(startX, startY, endX, endY, progress, colorHex) {
    if (progress <= 0 || progress >= 1) return;
    const ctrlX = (startX + endX) * 0.5;
    const ctrlY = Math.min(startY, endY) - 65;

    ctx.save();
    // Trilha luminosa parcial
    const steps = 40;
    const maxStep = Math.floor(progress * steps);
    ctx.lineCap = "round";

    for (let i = Math.max(1, maxStep - 14); i <= maxStep; i++) {
      const t0 = (i - 1) / steps;
      const t1 = i / steps;
      const p0 = quadBezier(startX, startY, ctrlX, ctrlY, endX, endY, t0);
      const p1 = quadBezier(startX, startY, ctrlX, ctrlY, endX, endY, t1);
      const fade = (i - (maxStep - 14)) / 14;
      ctx.strokeStyle = hexToRgba(colorHex, fade * 0.85);
      ctx.lineWidth = 3 + fade * 5;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
    }

    // Cabeça do pulso com halo
    const head = quadBezier(startX, startY, ctrlX, ctrlY, endX, endY, progress);
    const halo = ctx.createRadialGradient(head.x, head.y, 2, head.x, head.y, 28);
    halo.addColorStop(0, "#FFFFFF");
    halo.addColorStop(0.3, colorHex);
    halo.addColorStop(1, hexToRgba(colorHex, 0));
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(head.x, head.y, 28, 0, Math.PI * 2);
    ctx.fill();

    // Pílula "+1 ponto" acompanhando suavemente o arco
    const pillAlpha = Math.sin(progress * Math.PI);
    ctx.globalAlpha = pillAlpha;
    ctx.font = '800 18px "Segoe UI", sans-serif';
    ctx.fillStyle = colorHex;
    roundRectPath(ctx, head.x - 48, head.y - 46, 96, 30, 999);
    ctx.fill();
    ctx.fillStyle = "#FFFFFF";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("+1 ponto", head.x, head.y - 31);

    ctx.restore();
  }

  function quadBezier(x0, y0, cx, cy, x1, y1, t) {
    const u = 1 - t;
    return {
      x: u * u * x0 + 2 * u * t * cx + t * t * x1,
      y: u * u * y0 + 2 * u * t * cy + t * t * y1,
    };
  }

  function hexToRgba(hex, alpha) {
    const clean = hex.replace("#", "");
    const n = parseInt(clean, 16);
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  // ---------- Brilho no setor / transição de risco da roleta ----------
  function drawSectorGlow(sectorIndex, colorHex, alpha) {
    if (alpha <= 0.01) return;
    const sectorSpan = (DEG_PER_SECTOR * Math.PI) / 180;
    // Setor 0 centrado em -90° (-Math.PI / 2) no sistema canvas
    const midAngle = -Math.PI / 2 + sectorIndex * sectorSpan;
    const a0 = midAngle - sectorSpan * 0.48;
    const a1 = midAngle + sectorSpan * 0.48;
    const rIn = WHEEL.radius * 0.44;
    const rOut = WHEEL.radius * 0.92;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(WHEEL.cx, WHEEL.cy, rOut, a0, a1, false);
    ctx.arc(WHEEL.cx, WHEEL.cy, rIn, a1, a0, true);
    ctx.closePath();
    ctx.fillStyle = hexToRgba(colorHex, 0.28);
    ctx.fill();
    ctx.strokeStyle = "#FFFFFF";
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.restore();
  }

  function drawWheelHalo(colorHex, alpha) {
    if (alpha <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    const g = ctx.createRadialGradient(
      WHEEL.cx,
      WHEEL.cy,
      WHEEL.radius * 0.88,
      WHEEL.cx,
      WHEEL.cy,
      WHEEL.radius * 1.16
    );
    g.addColorStop(0, hexToRgba(colorHex, 0.42));
    g.addColorStop(0.55, hexToRgba(colorHex, 0.18));
    g.addColorStop(1, hexToRgba(colorHex, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(WHEEL.cx, WHEEL.cy, WHEEL.radius * 1.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Destaque animado nas faixas do verso da roleta (Cena 5)
  function drawVersoBandHighlight(bandKey, alpha, showCallout = false) {
    if (alpha <= 0.01) return;
    const bands = {
      green: { y0: 0.295, y1: 0.409, color: COLORS.green, label: "0–2 pts • Baixo Risco" },
      yellow: {
        y0: 0.442,
        y1: 0.556,
        color: COLORS.yellow,
        label: "3–7 pts • Risco Moderado: Entrevista M-CHAT-R/F",
      },
      red: { y0: 0.591, y1: 0.706, color: COLORS.red, label: "8–20 pts • Alto Risco" },
    };
    const b = bands[bandKey];
    const x = WHEEL.cx - WHEEL.size / 2 + 0.102 * WHEEL.size;
    const w = 0.796 * WHEEL.size;
    const y = WHEEL.cy - WHEEL.size / 2 + b.y0 * WHEEL.size;
    const h = (b.y1 - b.y0) * WHEEL.size;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.shadowColor = b.color;
    ctx.shadowBlur = 24;
    ctx.strokeStyle = b.color;
    ctx.lineWidth = 5;
    roundRectPath(ctx, x, y, w, h, h / 2);
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.fillStyle = hexToRgba(b.color, 0.12);
    roundRectPath(ctx, x, y, w, h, h / 2);
    ctx.fill();

    if (showCallout) {
      ctx.font = '700 18px "Segoe UI", sans-serif';
      const padX = 16;
      const tw = ctx.measureText(b.label).width + padX * 2;
      const bx = WHEEL.cx - tw / 2;
      const by = WHEEL.cy + WHEEL.radius + 14;
      ctx.fillStyle = "#FEF9C3";
      ctx.strokeStyle = COLORS.yellow;
      ctx.lineWidth = 2.5;
      roundRectPath(ctx, bx, by, tw, 36, 999);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#854D0E";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(b.label, WHEEL.cx, by + 18.5);
    }
    ctx.restore();
  }

  // ---------- Cabeçalho, Status, Selos e Legenda Inferior ----------
  function drawHeader(ms, currentPoints) {
    const enter = segProgress(ms, 0, 1200, easeClinic);
    ctx.save();
    ctx.globalAlpha = enter;
    ctx.translate(0, (1 - enter) * -22);

    // Pílula de marca MapeaTEA à esquerda
    ctx.fillStyle = COLORS.magenta;
    roundRectPath(ctx, 88, 42, 164, 46, 12);
    ctx.fill();
    ctx.fillStyle = "#FFFFFF";
    ctx.font = '800 22px "Segoe UI", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("MapeaTEA", 170, 66);

    // Título principal oficial da Cena 1 ao longo de toda a apresentação
    ctx.textAlign = "left";
    ctx.fillStyle = COLORS.navy;
    ctx.font = '700 32px "Segoe UI", sans-serif';
    ctx.fillText(
      "MapeaTEA: Tecnologia Educativa de Apoio ao Rastreio do TEA (16 a 30 meses)",
      272,
      65
    );

    // Sub-faixa de apoio + contador sincronizado de pontos/risco à direita
    ctx.fillStyle = COLORS.slate;
    ctx.font = '600 18px "Segoe UI", sans-serif';
    ctx.fillText(
      "Protocolo M-CHAT-R/F • Atenção Primária à Saúde (SUS)",
      274,
      104
    );

    // Indicador em tempo real da pontuação na roleta (aparece com a roleta a partir de 0.8s)
    const badgeAlpha = segProgress(ms, 800, 1800, easeOutCubic);
    if (badgeAlpha > 0.01) {
      const ptsRounded = Math.round(currentPoints);
      let riskText = "BAIXO RISCO";
      let riskColor = COLORS.green;
      let bgPill = "#DCFCE7";
      if (ptsRounded >= 3 && ptsRounded <= 7) {
        riskText = "RISCO MODERADO";
        riskColor = "#B45309";
        bgPill = "#FEF3C7";
      } else if (ptsRounded >= 8) {
        riskText = "ALTO RISCO";
        riskColor = COLORS.red;
        bgPill = "#FEE2E2";
      }
      ctx.globalAlpha = enter * badgeAlpha;
      const bw = 278;
      const bx = STAGE_W - 88 - bw;
      const by = 40;
      ctx.fillStyle = "#FFFFFF";
      ctx.strokeStyle = "#E2E8F0";
      ctx.lineWidth = 2;
      roundRectPath(ctx, bx, by, bw, 56, 14);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = bgPill;
      roundRectPath(ctx, bx + 10, by + 10, 152, 36, 10);
      ctx.fill();
      ctx.fillStyle = riskColor;
      ctx.font = '800 14px "Segoe UI", sans-serif';
      ctx.textAlign = "center";
      ctx.fillText(riskText, bx + 86, by + 29);

      ctx.fillStyle = COLORS.navy;
      ctx.font = '800 20px "Segoe UI", sans-serif';
      ctx.textAlign = "right";
      ctx.fillText(`${ptsRounded} pt${ptsRounded === 1 ? "" : "s"}`, bx + bw - 16, by + 29);
    }

    // Linha divisória elegante no topo
    ctx.globalAlpha = enter * 0.7;
    ctx.fillStyle = "#CBD5E1";
    ctx.fillRect(88, 128, STAGE_W - 176, 2);

    ctx.restore();
  }

  function drawBadgesAndCallouts(ms) {
    // 1. Selo da Cena 3: "Sem escrita • 100% reutilizável na UBS" (21.3s - 26.0s)
    if (ms >= 21100 && ms <= 26200) {
      const aIn = segProgress(ms, 21100, 21800, easeOutBack);
      const aOut = 1 - segProgress(ms, 25400, 26200, easeInOutCubic);
      const a = clamp01(Math.min(aIn, aOut));
      if (a > 0.01) {
        ctx.save();
        ctx.globalAlpha = a;
        const text = "✓  Sem escrita  •  100% reutilizável na UBS";
        ctx.font = '700 21px "Segoe UI", sans-serif';
        const tw = ctx.measureText(text).width + 44;
        const bx = STAGE_W / 2 - tw / 2;
        const by = 152 + (1 - aIn) * -14;

        ctx.shadowColor = "rgba(22, 163, 74, 0.22)";
        ctx.shadowBlur = 18;
        ctx.shadowOffsetY = 6;
        ctx.fillStyle = "#ECFDF5";
        ctx.strokeStyle = COLORS.green;
        ctx.lineWidth = 2.5;
        roundRectPath(ctx, bx, by, tw, 46, 999);
        ctx.fill();
        ctx.stroke();

        ctx.shadowColor = "transparent";
        ctx.fillStyle = "#166534";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(text, STAGE_W / 2, by + 23.5);
        ctx.restore();
      }
    }

    // 2. Selo da Cena 4 (Item 02): Regra de pontuação invertida (26.6s - 30.2s)
    if (ms >= 26500 && ms <= 30300) {
      const aIn = segProgress(ms, 26500, 27100, easeOutCubic);
      const aOut = 1 - segProgress(ms, 29700, 30300, easeInOutCubic);
      const a = clamp01(Math.min(aIn, aOut));
      if (a > 0.01) {
        ctx.save();
        ctx.globalAlpha = a;
        const text = "Atenção à regra invertida (Item 02): SIM = 1 ponto";
        ctx.font = '700 20px "Segoe UI", sans-serif';
        const tw = ctx.measureText(text).width + 40;
        const bx = BINDER.cx - tw / 2;
        const by = 152;
        ctx.shadowColor = "rgba(216, 27, 96, 0.2)";
        ctx.shadowBlur = 16;
        ctx.fillStyle = "#FDF2F8";
        ctx.strokeStyle = COLORS.magenta;
        ctx.lineWidth = 2.5;
        roundRectPath(ctx, bx, by, tw, 44, 999);
        ctx.fill();
        ctx.stroke();
        ctx.shadowColor = "transparent";
        ctx.fillStyle = "#9D174D";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(text, BINDER.cx, by + 22.5);
        ctx.restore();
      }
    }

    // 3. Alerta visual da transição Verde -> Amarelo na Cena 4 (32.0s - 37.6s)
    if (ms >= 32000 && ms <= 37600) {
      const aIn = segProgress(ms, 32000, 32600, easeOutBack);
      const aOut = 1 - segProgress(ms, 37000, 37600, easeInOutCubic);
      const a = clamp01(Math.min(aIn, aOut));
      if (a > 0.01) {
        ctx.save();
        ctx.globalAlpha = a;
        const text = "Transição de faixa: Verde (0–2)  →  Amarelo (3–7 • Risco Moderado)";
        ctx.font = '700 20px "Segoe UI", sans-serif';
        const tw = ctx.measureText(text).width + 42;
        const bx = WHEEL.cx - tw / 2;
        const by = 152;
        ctx.shadowColor = "rgba(234, 179, 8, 0.28)";
        ctx.shadowBlur = 18;
        ctx.fillStyle = "#FEFCE8";
        ctx.strokeStyle = COLORS.yellow;
        ctx.lineWidth = 2.5;
        roundRectPath(ctx, bx, by, tw, 44, 999);
        ctx.fill();
        ctx.stroke();
        ctx.shadowColor = "transparent";
        ctx.fillStyle = "#854D0E";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(text, WHEEL.cx, by + 22.5);
        ctx.restore();
      }
    }

    // 4. Selo Final Ético e Institucional da Cena 6 (47.5s - 52.0s)
    if (ms >= 47400) {
      const a = segProgress(ms, 47400, 48600, easeClinic);
      const scale = lerp(0.95, 1, a);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(STAGE_W / 2, 166);
      ctx.scale(scale, scale);

      const text =
        "MapeaTEA  •  Rastreamento ≠ Diagnóstico  |  Apoio à Vigilância do Desenvolvimento Infantil no SUS";
      ctx.font = '800 23px "Segoe UI", sans-serif';
      const tw = ctx.measureText(text).width + 64;
      const bw = Math.min(STAGE_W - 140, tw);
      const bh = 54;

      ctx.shadowColor = "rgba(30, 41, 59, 0.16)";
      ctx.shadowBlur = 24;
      ctx.shadowOffsetY = 8;
      ctx.fillStyle = "#FFFFFF";
      ctx.strokeStyle = COLORS.magenta;
      ctx.lineWidth = 3;
      roundRectPath(ctx, -bw / 2, -bh / 2, bw, bh, 999);
      ctx.fill();
      ctx.stroke();

      ctx.shadowColor = "transparent";
      ctx.fillStyle = COLORS.navy;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, 0, 1);
      ctx.restore();
    }
  }

  function drawSubtitleBar(ms) {
    const active = SUBTITLES.find((s) => ms >= s.start && ms <= s.end) || SUBTITLES[SUBTITLES.length - 1];
    const fadeIn = segProgress(ms, active.start, active.start + 350, easeOutCubic);
    const fadeOut = ms >= 51850 ? 1 : 1 - segProgress(ms, active.end - 220, active.end, easeInOutCubic);
    const alpha = clamp01(Math.min(fadeIn, Math.max(fadeOut, ms > 51500 ? 1 : 0)));

    ctx.save();
    ctx.globalAlpha = alpha;
    const boxW = 1600;
    const boxH = 88;
    const bx = (STAGE_W - boxW) / 2;
    const by = STAGE_H - boxH - 34 + (1 - fadeIn) * 10;

    ctx.shadowColor = "rgba(15, 23, 42, 0.22)";
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;
    ctx.fillStyle = "rgba(30, 41, 59, 0.94)";
    roundRectPath(ctx, bx, by, boxW, boxH, 18);
    ctx.fill();

    // Faixa de acento cromático à esquerda da legenda
    ctx.shadowColor = "transparent";
    ctx.fillStyle = active.accent;
    roundRectPath(ctx, bx + 14, by + 16, 7, boxH - 32, 4);
    ctx.fill();

    // Texto principal da legenda didática
    ctx.fillStyle = "#F8FAFC";
    ctx.font = '600 25px "Segoe UI", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(active.text, STAGE_W / 2 + 6, by + boxH / 2 + 1);
    ctx.restore();
  }

  // ---------- Cálculo de estado da roleta e caderno em função de timeMs ----------
  function computeTimelineState(ms) {
    // Pontos acumulados da roleta em cada instante
    let points = 0;
    if (ms >= 20000 && ms < 21800) {
      points = lerp(0, 1, segProgress(ms, 20000, 21800, easeInOutCubic));
    } else if (ms >= 21800 && ms < 28400) {
      points = 1;
    } else if (ms >= 28400 && ms < 29900) {
      points = lerp(1, 2, segProgress(ms, 28400, 29900, easeInOutCubic));
    } else if (ms >= 29900 && ms < 32200) {
      points = 2;
    } else if (ms >= 32200 && ms < 33700) {
      points = lerp(2, 3, segProgress(ms, 32200, 33700, easeInOutCubic));
    } else if (ms >= 33700 && ms < 35800) {
      points = 3;
    } else if (ms >= 35800 && ms < 37300) {
      points = lerp(3, 4, segProgress(ms, 35800, 37300, easeInOutCubic));
    } else if (ms >= 37300) {
      points = 4;
    }

    // Rotação 3D da roleta (0 = frente, Math.PI = verso)
    let wheelRotY = 0;
    if (ms >= 38000 && ms < 39600) {
      wheelRotY = lerp(0, Math.PI, segProgress(ms, 38000, 39600, easeInOutCubic));
    } else if (ms >= 39600 && ms < 47000) {
      wheelRotY = Math.PI;
    } else if (ms >= 47000 && ms < 48400) {
      wheelRotY = lerp(Math.PI, Math.PI * 2, segProgress(ms, 47000, 48400, easeInOutCubic));
    }

    return { points, wheelRotY };
  }

  // ---------- Renderizador mestre de 1 quadro ----------
  function renderFrame(ms) {
    if (!state.ready) return;
    const tMs = clamp(ms, 0, DURATION_MS);
    state.currentTimeMs = tMs;

    // 1. Mesa clínica limpa
    ctx.drawImage(state.bgPatternCanvas, 0, 0);

    const { points, wheelRotY } = computeTimelineState(tMs);

    // 2. Cabeçalho + pontuação em tempo real
    drawHeader(tMs, points);

    // 3. Caderno à esquerda (com entrada suave na Cena 1)
    const binderEnter = tMs < 1800 ? segProgress(tMs, 250, 1650, easeClinic) : 1;
    const binderExitScale = 1;
    ctx.save();
    ctx.globalAlpha = binderEnter;
    ctx.translate(BINDER.cx, BINDER.cy + (1 - binderEnter) * 44);
    ctx.scale(lerp(0.92, binderExitScale, binderEnter), lerp(0.92, binderExitScale, binderEnter));
    ctx.translate(-BINDER.cx, -BINDER.cy);

    const c1f = state.assets["cartao-01-frente.png"];
    const c1v = state.assets["cartao-01-verso.png"];
    const c2v = state.assets["cartao-02-verso.png"];
    const c6v = state.assets["cartao-06-verso.png"];
    const c14v = state.assets["cartao-14-verso.png"];

    if (tMs < 12000) {
      // Cena 1 & primeira metade Cena 2: cartao-01-frente plano
      drawBinderStackShadow();
      drawRoundedCardImage(
        c1f,
        BINDER.cx - BINDER.w / 2,
        BINDER.cy - BINDER.h / 2,
        BINDER.w,
        BINDER.h,
        BINDER.radius
      );
      drawBinderRings(0);
      // Destaque na ilustração do comportamento esperado (08s - 12s)
      if (tMs >= 8000) {
        const hi = Math.min(
          segProgress(tMs, 8000, 8600, easeOutCubic),
          1 - segProgress(tMs, 11450, 11950, easeInOutCubic)
        );
        drawHighlightBox(0.055, 0.228, 0.945, 0.542, COLORS.green, hi, "Comportamento esperado");
        // Cursor luminoso aponta para o avião e o olhar da criança
        const curMove = segProgress(tMs, 8200, 9400, easeClinic);
        const cxPos = BINDER.cx - BINDER.w / 2 + lerp(0.78, 0.65, curMove) * BINDER.w;
        const cyPos = BINDER.cy - BINDER.h / 2 + lerp(0.46, 0.34, curMove) * BINDER.h;
        drawClinicalCursor(cxPos, cyPos, hi);
      }
    } else if (tMs < 26000) {
      // Segunda metade Cena 2 + Cena 3: giro 3D rotateY(0 -> 180°) para cartao-01-verso
      const rotProgress = tMs < 13500 ? segProgress(tMs, 12000, 13500, easeInOutCubic) : 1;
      const rotY = rotProgress * Math.PI;
      if (rotProgress >= 0.999) {
        drawBinderStackShadow();
      }
      draw3DRotateY({
        frontImg: c1f,
        backImg: c1v,
        cx: BINDER.cx,
        cy: BINDER.cy,
        w: BINDER.w,
        h: BINDER.h,
        angleRad: rotY,
        radius: BINDER.radius,
        onBackFlat: () => {
          // Destaca "NÃO — 1 ponto" em Cena 2 (13.6s - 18s) e início Cena 3 (18s - 20.5s)
          const hiIn = segProgress(tMs, 13600, 14300, easeOutCubic);
          const hiOut = tMs < 20000 ? 1 : 1 - segProgress(tMs, 20000, 21200, easeInOutCubic);
          const hi = clamp01(Math.min(hiIn, hiOut));
          drawHighlightBox(0.506, 0.74, 0.944, 0.854, COLORS.magenta, hi, null);
          if (tMs >= 13800 && tMs <= 18500) {
            const cAlpha = Math.min(
              segProgress(tMs, 13800, 14300, easeOutCubic),
              1 - segProgress(tMs, 17900, 18500, easeInOutCubic)
            );
            drawClinicalCursor(
              BINDER.cx - BINDER.w / 2 + 0.68 * BINDER.w,
              BINDER.cy - BINDER.h / 2 + 0.79 * BINDER.h,
              cAlpha
            );
          }
        },
      });
      drawBinderRings(Math.sin(rotY) * 0.6);
    } else if (tMs < 30200) {
      // Cena 4 parte A: folheando cartao-01-verso -> cartao-02-verso
      const flip = tMs < 27100 ? segProgress(tMs, 26000, 27100, easeClinic) : 1;
      drawBinderWithPageFlip(c2v, c1v, flip);
      if (tMs >= 27000) {
        const hi = Math.min(
          segProgress(tMs, 27000, 27600, easeOutCubic),
          1 - segProgress(tMs, 29700, 30200, easeInOutCubic)
        );
        // Item 02 tem pontuação invertida: caixa esquerda SIM = 1 ponto!
        drawHighlightBox(0.052, 0.74, 0.492, 0.854, COLORS.magenta, hi, null);
      }
    } else if (tMs < 34000) {
      // Cena 4 parte B: folheando cartao-02-verso -> cartao-06-verso
      const flip = tMs < 31200 ? segProgress(tMs, 30200, 31200, easeClinic) : 1;
      drawBinderWithPageFlip(c6v, c2v, flip);
      if (tMs >= 31100) {
        const hi = Math.min(
          segProgress(tMs, 31100, 31650, easeOutCubic),
          1 - segProgress(tMs, 33500, 34000, easeInOutCubic)
        );
        drawHighlightBox(0.506, 0.74, 0.944, 0.854, COLORS.yellow, hi, null);
      }
    } else if (tMs < 47000) {
      // Cena 4 parte C & Cena 5: folheando cartao-06-verso -> cartao-14-verso
      const flip = tMs < 35000 ? segProgress(tMs, 34000, 35000, easeClinic) : 1;
      drawBinderWithPageFlip(c14v, c6v, flip);
      if (tMs >= 34900 && tMs <= 38200) {
        const hi = Math.min(
          segProgress(tMs, 34900, 35400, easeOutCubic),
          1 - segProgress(tMs, 37600, 38200, easeInOutCubic)
        );
        drawHighlightBox(0.506, 0.74, 0.944, 0.854, COLORS.yellow, hi, null);
      }
    } else {
      // Cena 6 (47s - 52s): retorna suavemente para a capa/cartão 01 para visão geral lado a lado
      const flip = tMs < 48400 ? segProgress(tMs, 47000, 48400, easeClinic) : 1;
      drawBinderWithPageFlip(c1f, c14v, flip);
    }
    ctx.restore();

    // 4. Roleta Tátil à direita (com entrada suave na Cena 1)
    const wheelEnter = tMs < 2100 ? segProgress(tMs, 550, 1950, easeClinic) : 1;
    ctx.save();
    ctx.globalAlpha = wheelEnter;
    ctx.translate(WHEEL.cx, WHEEL.cy + (1 - wheelEnter) * 44);
    ctx.scale(lerp(0.92, 1, wheelEnter), lerp(0.92, 1, wheelEnter));
    ctx.translate(-WHEEL.cx, -WHEEL.cy);

    // Brilho dourado sutil indicando transição Verde -> Amarelo na Cena 4 (32.4s - 37.8s)
    if (tMs >= 32400 && tMs <= 37800) {
      const glowAlpha = Math.min(
        segProgress(tMs, 32400, 33100, easeOutCubic),
        1 - segProgress(tMs, 36900, 37800, easeInOutCubic)
      );
      drawWheelHalo(COLORS.yellow, glowAlpha * (0.75 + 0.25 * Math.sin((tMs - 32400) * 0.008)));
    }

    const rf = state.assets["roleta-frente.png"];
    const rv = state.assets["roleta-verso.png"];
    const angleDeg = points * DEG_PER_SECTOR;

    draw3DRotateY({
      frontImg: rf,
      backImg: rv,
      cx: WHEEL.cx,
      cy: WHEEL.cy,
      w: WHEEL.size,
      h: WHEEL.size,
      angleRad: wheelRotY,
      isCircular: true,
      onFrontFlat: () => {
        // Realça o setor de chegada durante os avanços
        if (tMs >= 20200 && tMs <= 22800) {
          drawSectorGlow(1, COLORS.green, pulseBell(tMs, 20200, 22800));
        } else if (tMs >= 28600 && tMs <= 30300) {
          drawSectorGlow(2, COLORS.green, pulseBell(tMs, 28600, 30300));
        } else if (tMs >= 32400 && tMs <= 34300) {
          drawSectorGlow(3, COLORS.yellow, pulseBell(tMs, 32400, 34300));
        } else if (tMs >= 36000 && tMs <= 37900) {
          drawSectorGlow(4, COLORS.yellow, pulseBell(tMs, 36000, 37900));
        }
        drawWheelPointer(angleDeg);
      },
      onBackFlat: () => {
        // Cena 5 (39.6s - 47.0s): breve varredura em Verde e Vermelho + destaque sustentado em Amarelo
        if (tMs >= 39700 && tMs <= 40650) {
          drawVersoBandHighlight("green", pulseBell(tMs, 39700, 40650), false);
        } else if (tMs >= 40650 && tMs <= 41550) {
          drawVersoBandHighlight("red", pulseBell(tMs, 40650, 41550), false);
        } else if (tMs >= 41550 && tMs <= 47000) {
          const yIn = segProgress(tMs, 41550, 42150, easeOutCubic);
          const yOut = 1 - segProgress(tMs, 46600, 47000, easeInOutCubic);
          const pulse = 0.86 + 0.14 * Math.sin((tMs - 41550) * 0.005);
          drawVersoBandHighlight("yellow", clamp01(Math.min(yIn, yOut)) * pulse, true);
        }
      },
    });
    ctx.restore();

    // 5. Pulsos luminosos conectando o cartão à roleta sem riscar os cartões
    // Cena 3 (18.4s - 20.5s): NÃO (1 ponto) -> setor 1
    if (tMs >= 18400 && tMs <= 20600) {
      const p = segProgress(tMs, 18400, 20600, easeClinic);
      drawTransferPulse(
        BINDER.cx - BINDER.w / 2 + 0.72 * BINDER.w,
        BINDER.cy - BINDER.h / 2 + 0.79 * BINDER.h,
        WHEEL.cx + 76,
        WHEEL.cy - 220,
        p,
        COLORS.green
      );
    }
    // Cena 4: Item 02 SIM (1 ponto) -> setor 2
    if (tMs >= 27600 && tMs <= 29000) {
      const p = segProgress(tMs, 27600, 29000, easeClinic);
      drawTransferPulse(
        BINDER.cx - BINDER.w / 2 + 0.28 * BINDER.w,
        BINDER.cy - BINDER.h / 2 + 0.79 * BINDER.h,
        WHEEL.cx + 135,
        WHEEL.cy - 190,
        p,
        COLORS.green
      );
    }
    // Cena 4: Item 06 NÃO -> setor 3
    if (tMs >= 31400 && tMs <= 32700) {
      const p = segProgress(tMs, 31400, 32700, easeClinic);
      drawTransferPulse(
        BINDER.cx - BINDER.w / 2 + 0.72 * BINDER.w,
        BINDER.cy - BINDER.h / 2 + 0.79 * BINDER.h,
        WHEEL.cx + 185,
        WHEEL.cy - 135,
        p,
        COLORS.yellow
      );
    }
    // Cena 4: Item 14 NÃO -> setor 4
    if (tMs >= 35100 && tMs <= 36300) {
      const p = segProgress(tMs, 35100, 36300, easeClinic);
      drawTransferPulse(
        BINDER.cx - BINDER.w / 2 + 0.72 * BINDER.w,
        BINDER.cy - BINDER.h / 2 + 0.79 * BINDER.h,
        WHEEL.cx + 218,
        WHEEL.cy - 80,
        p,
        COLORS.yellow
      );
    }

    // 6. Selos contextuais e legenda didática inferior
    drawBadgesAndCallouts(tMs);
    drawSubtitleBar(tMs);

    syncControlsUi(tMs);
  }

  // ---------- Sincronização com barra de controle externa ----------
  function formatTime(ms) {
    const totalSec = ms / 1000;
    const mins = Math.floor(totalSec / 60);
    const secs = (totalSec % 60).toFixed(1).padStart(4, "0");
    return `${String(mins).padStart(2, "0")}:${secs}`;
  }

  function syncControlsUi(ms) {
    scrubber.value = String(Math.round(ms));
    timeDisplay.textContent = `${formatTime(ms)} / 00:52.0`;
    const active = SUBTITLES.find((s) => ms >= s.start && ms <= s.end) || SUBTITLES[SUBTITLES.length - 1];
    sceneBadge.textContent = active.sceneLabel;
    btnPlay.textContent = state.playing ? "⏸ Pausar" : ms >= DURATION_MS ? "▶ Repetir" : "▶ Reproduzir";
  }

  // ---------- Loop determinístico ----------
  function stopPlayback() {
    state.playing = false;
    state.lastRafTs = null;
    if (state.rafId !== null) {
      cancelAnimationFrame(state.rafId);
      state.rafId = null;
    }
    syncControlsUi(state.currentTimeMs);
  }

  function tick(ts) {
    if (!state.playing) return;
    if (state.lastRafTs === null) state.lastRafTs = ts;
    const dt = Math.min(ts - state.lastRafTs, 64);
    state.lastRafTs = ts;

    const nextMs = Math.min(DURATION_MS, state.currentTimeMs + dt);
    renderFrame(nextMs);

    if (nextMs >= DURATION_MS) {
      stopPlayback();
      return;
    }
    state.rafId = requestAnimationFrame(tick);
  }

  function startPlayback(fromBeginning = false) {
    if (!state.ready || state.recording) return;
    if (fromBeginning || state.currentTimeMs >= DURATION_MS) {
      state.currentTimeMs = 0;
    }
    state.playing = true;
    state.lastRafTs = null;
    syncControlsUi(state.currentTimeMs);
    state.rafId = requestAnimationFrame(tick);
  }

  // ---------- Gravação nativa via canvas.captureStream(60) + MediaRecorder ----------
  function pickSupportedMimeType() {
    const candidates = [
      "video/mp4;codecs=avc1.42E01E",
      "video/mp4",
      "video/webm;codecs=vp9",
      "video/webm;codecs=vp8",
      "video/webm",
    ];
    for (const mime of candidates) {
      if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(mime)) {
        return mime;
      }
    }
    return "";
  }

  function recordFullVideo() {
    if (!state.ready || state.recording) return;
    if (typeof canvas.captureStream !== "function" || typeof MediaRecorder === "undefined") {
      alert("Este navegador não suporta canvas.captureStream + MediaRecorder.");
      return;
    }

    stopPlayback();
    state.recording = true;
    btnPlay.disabled = true;
    btnRestart.disabled = true;
    btnRecord.disabled = true;
    btnRecord.classList.add("recording");

    const mimeType = pickSupportedMimeType();
    const ext = mimeType.includes("mp4") ? "mp4" : "webm";
    const stream = canvas.captureStream(60);
    const options = mimeType ? { mimeType, videoBitsPerSecond: 12_000_000 } : { videoBitsPerSecond: 12_000_000 };
    const recorder = new MediaRecorder(stream, options);
    const chunks = [];

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: mimeType || "video/webm" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `mapeatea_1920x1080_52s.${ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);

      state.recording = false;
      btnPlay.disabled = false;
      btnRestart.disabled = false;
      btnRecord.disabled = false;
      btnRecord.classList.remove("recording");
      btnRecord.textContent = "● Gravar Vídeo (.mp4/.webm)";
      syncControlsUi(state.currentTimeMs);
    };

    // Garante quadro 0 limpo antes de iniciar captura
    renderFrame(0);
    recorder.start(250);

    const startWall = performance.now();
    function recLoop(now) {
      const elapsed = Math.min(DURATION_MS, now - startWall);
      renderFrame(elapsed);
      const pct = Math.round((elapsed / DURATION_MS) * 100);
      btnRecord.textContent = `● Gravando ${pct}% (${formatTime(elapsed)})`;

      if (elapsed >= DURATION_MS) {
        renderFrame(DURATION_MS);
        setTimeout(() => recorder.stop(), 180);
        return;
      }
      requestAnimationFrame(recLoop);
    }
    requestAnimationFrame(recLoop);
  }

  // ---------- Eventos ----------
  btnPlay.addEventListener("click", () => {
    if (state.playing) stopPlayback();
    else startPlayback(false);
  });

  btnRestart.addEventListener("click", () => {
    stopPlayback();
    renderFrame(0);
    startPlayback(true);
  });

  btnRecord.addEventListener("click", recordFullVideo);

  scrubber.addEventListener("input", () => {
    if (state.recording) return;
    stopPlayback();
    renderFrame(Number(scrubber.value));
  });

  window.addEventListener("keydown", (e) => {
    if (e.target && e.target.tagName === "INPUT") return;
    if (e.key === "h" || e.key === "H") {
      appEl.classList.toggle("controls-hidden");
    } else if (e.code === "Space") {
      e.preventDefault();
      if (state.playing) stopPlayback();
      else startPlayback(false);
    } else if (e.key === "r" || e.key === "R") {
      stopPlayback();
      renderFrame(0);
      startPlayback(true);
    }
  });

  // API determinística para inspeção / captura externa quadro a quadro
  window.__seekToMs = (ms) => {
    stopPlayback();
    renderFrame(Number(ms));
    return state.currentTimeMs;
  };
  window.__getTimelineMeta = () => ({
    width: STAGE_W,
    height: STAGE_H,
    durationMs: DURATION_MS,
    ready: state.ready,
    assetsLoaded: Object.keys(state.assets),
  });

  // ---------- Inicialização ----------
  buildClinicDeskBackground();
  preloadAllAssets()
    .then(() => {
      state.ready = true;
      loadingEl.classList.add("hidden");
      renderFrame(0);
      // Inicia automaticamente após todas as imagens estarem prontas (exceto modo ?manual=1)
      if (!window.location.search.includes("manual=1")) {
        startPlayback(true);
      }
    })
    .catch((err) => {
      console.error("Erro ao carregar assets MapeaTEA:", err);
      loadingTextEl.textContent =
        "Erro ao carregar as imagens locais. Verifique se todos os 8 PNGs estão na pasta.";
    });
})();
