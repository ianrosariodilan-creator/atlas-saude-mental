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
    size: 1080,
    fps: 30,
    duration: 6,
    brand: 'NeuroAtlas-DilanRosario',
    out: './output/neuroatlas_loop_1x1.mp4',
    sampleFrames: null,
    sampleDir: null,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--size' && argv[i + 1]) {
      opts.size = Number(argv[++i]);
    } else if (arg === '--fps' && argv[i + 1]) {
      opts.fps = Number(argv[++i]);
    } else if (arg === '--duration' && argv[i + 1]) {
      opts.duration = Number(argv[++i]);
    } else if (arg === '--brand' && argv[i + 1]) {
      opts.brand = argv[++i];
    } else if (arg === '--out' && argv[i + 1]) {
      opts.out = argv[++i];
    } else if (arg === '--sample-frames' && argv[i + 1]) {
      opts.sampleFrames = argv[++i]
        .split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => !Number.isNaN(n));
    } else if (arg === '--sample-dir' && argv[i + 1]) {
      opts.sampleDir = argv[++i];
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
  throw new Error('Nenhum navegador Chromium (Chrome/Edge) encontrado.');
}

async function run() {
  const opts = parseArgs(process.argv.slice(2));
  const totalFrames = Math.round(opts.duration * opts.fps);
  const outAbs = path.resolve(STUDIO_ROOT, opts.out);
  fs.mkdirSync(path.dirname(outAbs), { recursive: true });

  const browserPath = findBrowserExecutable();
  console.log(`[Loop 1:1] Dimensão: ${opts.size}x${opts.size} | ${opts.duration}s @ ${opts.fps} fps (${totalFrames} quadros)`);
  console.log(`[Loop 1:1] Assinatura: ${opts.brand}`);
  console.log(`[Loop 1:1] Saída MP4: ${outAbs}`);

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
  const targetUrl = `http://127.0.0.1:${port}/loop-1x1.html?headless=1&brand=${encodeURIComponent(opts.brand)}`;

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
      viewport: { width: opts.size, height: opts.size },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();

    const consoleErrors = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.goto(targetUrl, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForFunction(
      () => window.__LOOP_READY === true || Boolean(window.__LOOP_ERROR),
      null,
      { timeout: 60000 }
    );

    const initErr = await page.evaluate(() => window.__LOOP_ERROR || null);
    if (initErr) throw new Error(`Erro no palco 1:1: ${initErr}`);

    await page.evaluate(() => document.fonts?.ready);

    if (opts.sampleFrames && opts.sampleFrames.length > 0) {
      const sampleDir = path.resolve(STUDIO_ROOT, opts.sampleDir || './output/loop_samples');
      fs.mkdirSync(sampleDir, { recursive: true });
      for (const frameIdx of opts.sampleFrames) {
        const u = (frameIdx % totalFrames) / totalFrames;
        await page.evaluate((val) => window.renderLoopAt(val), u);
        const pngPath = path.join(sampleDir, `loop_f${String(frameIdx).padStart(3, '0')}.png`);
        await page.screenshot({ path: pngPath, type: 'png' });
        console.log(`[Loop 1:1] Amostra salva: ${pngPath}`);
      }
      if (consoleErrors.length > 0) {
        console.warn(`[Loop 1:1] Erros de console (${consoleErrors.length}):`, consoleErrors);
      } else {
        console.log('[Loop 1:1] Zero erros de console/WebGL.');
      }
      return;
    }

    const ffmpegArgs = [
      '-y',
      '-f', 'image2pipe',
      '-vcodec', 'mjpeg',
      '-framerate', String(opts.fps),
      '-i', '-',
      '-an',
      '-c:v', 'libx264',
      '-pix_fmt', 'yuv420p',
      '-profile:v', 'high',
      '-crf', '17',
      '-preset', 'fast',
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
      const u = f / totalFrames;
      await page.evaluate((val) => window.renderLoopAt(val), u);
      const frameBuf = await page.screenshot({ type: 'jpeg', quality: 94 });
      const ok = ffmpegProc.stdin.write(frameBuf);
      if (!ok) {
        await new Promise((resolve) => ffmpegProc.stdin.once('drain', resolve));
      }
      if ((f + 1) % 45 === 0 || f === totalFrames - 1) {
        const pct = (((f + 1) / totalFrames) * 100).toFixed(1);
        const elapsedSec = ((Date.now() - t0) / 1000).toFixed(1);
        console.log(`[Loop 1:1] Quadro ${f + 1}/${totalFrames} (${pct}%) · ${elapsedSec}s`);
      }
    }

    ffmpegProc.stdin.end();
    await ffmpegDone;

    if (consoleErrors.length > 0) {
      console.warn(`[Loop 1:1] Avisos/erros de console (${consoleErrors.length}):`, consoleErrors.slice(0, 5));
    } else {
      console.log('[Loop 1:1] Zero erros de console/WebGL.');
    }

    const stat = fs.statSync(outAbs);
    console.log(`[Loop 1:1] Concluído! Tamanho: ${(stat.size / (1024 * 1024)).toFixed(2)} MB`);
  } finally {
    if (browser) await browser.close();
    await server.close();
  }
}

run().catch((err) => {
  console.error('[Loop 1:1] Falha fatal:', err);
  process.exit(1);
});
