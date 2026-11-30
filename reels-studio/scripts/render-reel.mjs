import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import ffmpegStatic from 'ffmpeg-static';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STUDIO_ROOT = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const opts = {
    episode: './episodes/tag.json',
    fps: null,
    out: null,
    audio: null,
    maxFrames: null,
    sampleTimes: null,
    sampleDir: null,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--fps' && argv[i + 1]) {
      opts.fps = Number(argv[++i]);
    } else if (arg === '--out' && argv[i + 1]) {
      opts.out = argv[++i];
    } else if (arg === '--audio' && argv[i + 1]) {
      opts.audio = argv[++i];
    } else if (arg === '--max-frames' && argv[i + 1]) {
      opts.maxFrames = Number(argv[++i]);
    } else if (arg === '--sample-times' && argv[i + 1]) {
      opts.sampleTimes = argv[++i].split(',').map((s) => Number(s.trim())).filter((n) => !Number.isNaN(n));
    } else if (arg === '--sample-dir' && argv[i + 1]) {
      opts.sampleDir = argv[++i];
    } else if (!arg.startsWith('--')) {
      opts.episode = arg;
    }
  }
  return opts;
}

function findBrowserExecutable() {
  const candidates = [
    process.env.REELS_BROWSER_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ].filter(Boolean);

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error(
    'Nenhum navegador Chromium (Chrome/Edge) encontrado. Defina REELS_BROWSER_PATH.'
  );
}

async function run() {
  const opts = parseArgs(process.argv.slice(2));
  const episodeAbs = path.resolve(STUDIO_ROOT, opts.episode);
  if (!fs.existsSync(episodeAbs)) {
    throw new Error(`Roteiro não encontrado: ${episodeAbs}`);
  }

  const episode = JSON.parse(fs.readFileSync(episodeAbs, 'utf-8'));
  const fps = opts.fps || Number(episode.fps) || 30;
  const durationSec = Number(episode.durationSec) || 72;
  const totalFrames = opts.maxFrames
    ? Math.min(opts.maxFrames, Math.round(durationSec * fps))
    : Math.round(durationSec * fps);

  const relEpisode = path.relative(STUDIO_ROOT, episodeAbs).replace(/\\/g, '/');
  const outAbs = opts.out
    ? path.resolve(STUDIO_ROOT, opts.out)
    : path.resolve(STUDIO_ROOT, 'output', `${path.basename(episodeAbs, '.json')}_reels_1080x1920.mp4`);

  const audioRel = opts.audio || episode.audioFile || null;
  const audioAbs = audioRel ? path.resolve(STUDIO_ROOT, audioRel) : null;
  if (audioAbs && !fs.existsSync(audioAbs)) {
    throw new Error(`Arquivo de áudio não encontrado: ${audioAbs}`);
  }

  fs.mkdirSync(path.dirname(outAbs), { recursive: true });

  const browserPath = findBrowserExecutable();
  console.log(`[Reels] Roteiro: ${relEpisode}`);
  console.log(`[Reels] Duração: ${durationSec}s @ ${fps} fps (${totalFrames} quadros)`);
  console.log(`[Reels] Áudio: ${audioAbs || 'Nenhum (somente vídeo)'}`);
  console.log(`[Reels] Navegador: ${browserPath}`);
  console.log(`[Reels] Saída MP4: ${outAbs}`);

  // Start Vite programmatically in the same process to avoid port/sandbox isolation issues on Windows
  const server = await createServer({
    configFile: path.resolve(STUDIO_ROOT, 'vite.config.js'),
    server: {
      host: '127.0.0.1',
      port: 0,
      strictPort: false,
    },
    logLevel: 'warn',
  });
  await server.listen();

  const address = server.httpServer.address();
  const port = typeof address === 'object' && address ? address.port : 5173;
  const targetUrl = `http://127.0.0.1:${port}/index.html?headless=1&episode=${encodeURIComponent(relEpisode)}`;

  let browser = null;
  let ffmpegProc = null;

  try {
    browser = await chromium.launch({
      executablePath: browserPath,
      headless: true,
      args: [
        '--use-angle=d3d11',
        '--enable-webgl',
        '--ignore-gpu-blocklist',
        '--no-sandbox',
        '--disable-dev-shm-usage',
      ],
    });

    const context = await browser.newContext({
      viewport: { width: 1080, height: 1920 },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();

    const consoleErrors = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      consoleErrors.push(err.message);
    });

    await page.goto(targetUrl, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForFunction(
      () => window.__REELS_READY === true || Boolean(window.__REELS_ERROR),
      null,
      { timeout: 60000 }
    );

    const initErr = await page.evaluate(() => window.__REELS_ERROR || null);
    if (initErr) {
      throw new Error(`Erro no palco 3D: ${initErr}`);
    }

    await page.evaluate(() => document.fonts?.ready);

    if (opts.sampleTimes && opts.sampleTimes.length > 0) {
      const sampleDir = path.resolve(STUDIO_ROOT, opts.sampleDir || './output/samples');
      fs.mkdirSync(sampleDir, { recursive: true });
      for (const tSec of opts.sampleTimes) {
        await page.evaluate((t) => window.renderFrameAt(t), tSec);
        const pngPath = path.join(sampleDir, `scene_t${String(tSec).padStart(2, '0')}s.png`);
        await page.screenshot({ path: pngPath, type: 'png' });
        console.log(`[Reels] Amostra salva: ${pngPath}`);
      }
      if (consoleErrors.length > 0) {
        console.warn(`[Reels] Avisos/erros de console (${consoleErrors.length}):`, consoleErrors);
      } else {
        console.log('[Reels] Zero erros de console/WebGL.');
      }
      return;
    }

    // Spawn ffmpeg-static reading JPEG frames via stdin pipe and optional narration audio
    const ffmpegArgs = [
      '-y',
      '-f', 'image2pipe',
      '-vcodec', 'mjpeg',
      '-framerate', String(fps),
      '-i', '-',
      ...(audioAbs ? ['-i', audioAbs, '-map', '0:v:0', '-map', '1:a:0'] : ['-an']),
      '-c:v', 'libx264',
      '-pix_fmt', 'yuv420p',
      '-profile:v', 'high',
      '-crf', '18',
      '-preset', 'fast',
      ...(audioAbs ? ['-c:a', 'aac', '-b:a', '192k', '-ar', '44100', '-ac', '2', '-shortest'] : []),
      '-movflags', '+faststart',
      outAbs,
    ];

    ffmpegProc = spawn(ffmpegStatic, ffmpegArgs, {
      stdio: ['pipe', 'ignore', 'pipe'],
    });

    let ffmpegStderr = '';
    ffmpegProc.stderr.on('data', (chunk) => {
      ffmpegStderr += chunk.toString();
    });

    const ffmpegDone = new Promise((resolve, reject) => {
      ffmpegProc.on('error', reject);
      ffmpegProc.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`FFmpeg saiu com código ${code}:\n${ffmpegStderr.slice(-1500)}`));
      });
    });

    const t0 = Date.now();
    for (let f = 0; f < totalFrames; f++) {
      const timeSec = f / fps;
      await page.evaluate((t) => {
        window.renderFrameAt(t);
      }, timeSec);

      const frameBuf = await page.screenshot({
        type: 'jpeg',
        quality: 92,
      });

      const ok = ffmpegProc.stdin.write(frameBuf);
      if (!ok) {
        await new Promise((resolve) => ffmpegProc.stdin.once('drain', resolve));
      }

      if ((f + 1) % 150 === 0 || f === totalFrames - 1) {
        const pct = (((f + 1) / totalFrames) * 100).toFixed(1);
        const elapsedSec = ((Date.now() - t0) / 1000).toFixed(1);
        console.log(`[Reels] Quadro ${f + 1}/${totalFrames} (${pct}%) · ${elapsedSec}s`);
      }
    }

    ffmpegProc.stdin.end();
    await ffmpegDone;

    if (consoleErrors.length > 0) {
      console.warn(`[Reels] Avisos/erros de console (${consoleErrors.length}):`, consoleErrors.slice(0, 5));
    } else {
      console.log('[Reels] Zero erros de console/WebGL.');
    }

    const stat = fs.statSync(outAbs);
    console.log(`[Reels] Concluído! Tamanho: ${(stat.size / (1024 * 1024)).toFixed(2)} MB`);
  } finally {
    if (browser) await browser.close();
    await server.close();
  }
}

run().catch((err) => {
  console.error('[Reels] Falha fatal:', err);
  process.exit(1);
});
