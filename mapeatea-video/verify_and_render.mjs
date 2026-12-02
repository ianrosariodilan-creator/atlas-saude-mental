import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("../reels-studio/node_modules/playwright-core");
const ffmpegPath = require("../reels-studio/node_modules/ffmpeg-static");

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CHECK_DIR =
  "C:/Users/apena/.gemini/antigravity/brain/14178869-7e04-42c2-b38b-9e1cd577838e/scratch/mapeatea_check";
const OUT_MP4 = path.join(__dirname, "mapeatea_1920x1080.mp4");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
};

function startStaticServer(rootDir) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const cleanPath = (req.url || "/").split("?")[0];
      const rel = cleanPath === "/" ? "index.html" : cleanPath.replace(/^\/+/, "");
      const filePath = path.join(rootDir, rel);
      if (!filePath.startsWith(rootDir) || !fs.existsSync(filePath)) {
        res.writeHead(404);
        res.end("Not found");
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

async function run() {
  const checkOnly = process.argv.includes("--check-only");
  fs.mkdirSync(CHECK_DIR, { recursive: true });

  const { server, port } = await startStaticServer(__dirname);
  const url = `http://127.0.0.1:${port}/index.html?manual=1`;

  const browser = await chromium.launch({
    executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    headless: true,
    args: ["--use-angle=d3d11", "--ignore-gpu-blocklist", "--no-sandbox", "--disable-dev-shm-usage"],
  });

  const consoleErrors = [];
  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  page.on("pageerror", (e) => consoleErrors.push(String(e)));
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });

  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__getTimelineMeta && window.__getTimelineMeta().ready === true);

  const recorderProbe = await page.evaluate(() => {
    const canvas = document.getElementById("stage");
    const stream = canvas.captureStream(60);
    const mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
      ? "video/webm;codecs=vp9"
      : "video/webm";
    const rec = new MediaRecorder(stream, { mimeType: mime });
    rec.start();
    rec.stop();
    stream.getTracks().forEach((t) => t.stop());
    return { ok: true, mime, meta: window.__getTimelineMeta() };
  });
  console.log("Probe captureStream:", JSON.stringify(recorderProbe));

  await page.keyboard.press("KeyH");

  if (checkOnly) {
    const samplesMs = [4000, 10000, 12750, 15500, 19600, 23000, 28600, 32600, 36600, 38800, 43500, 50000];
    for (const ms of samplesMs) {
      await page.evaluate((t) => window.__seekToMs(t), ms);
      const outPng = path.join(CHECK_DIR, `t_${String(ms).padStart(5, "0")}ms.png`);
      await page.screenshot({ path: outPng, type: "png" });
    }
    console.log("Amostras salvas em:", CHECK_DIR);
  } else {
    const fps = 30;
    const totalFrames = 52 * fps; // 1560 quadros = 52.00s exatos

    const ffmpeg = spawn(
      ffmpegPath,
      [
        "-y",
        "-f",
        "image2pipe",
        "-vcodec",
        "mjpeg",
        "-framerate",
        String(fps),
        "-i",
        "-",
        "-an",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-profile:v",
        "high",
        "-crf",
        "18",
        "-preset",
        "fast",
        "-movflags",
        "+faststart",
        OUT_MP4,
      ],
      { stdio: ["pipe", "ignore", "pipe"] }
    );

    let ffmpegStderr = "";
    ffmpeg.stderr.on("data", (chunk) => {
      ffmpegStderr += chunk.toString();
    });

    const ffmpegDone = new Promise((resolve, reject) => {
      ffmpeg.on("error", reject);
      ffmpeg.on("close", (code) => {
        if (code === 0) resolve();
        else reject(new Error(`FFmpeg saiu com código ${code}:\n${ffmpegStderr.slice(-1500)}`));
      });
    });

    const t0 = Date.now();
    for (let f = 0; f < totalFrames; f++) {
      const ms = (f / fps) * 1000;
      await page.evaluate((t) => window.__seekToMs(t), ms);
      const buf = await page.screenshot({ type: "jpeg", quality: 94 });
      if (!ffmpeg.stdin.write(buf)) {
        await new Promise((resolve) => ffmpeg.stdin.once("drain", resolve));
      }
      if ((f + 1) % 150 === 0 || f === totalFrames - 1) {
        const pct = (((f + 1) / totalFrames) * 100).toFixed(1);
        const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
        console.log(`[MapeaTEA] Quadro ${f + 1}/${totalFrames} (${pct}%) · ${elapsed}s`);
      }
    }

    ffmpeg.stdin.end();
    await ffmpegDone;
    console.log("MP4 finalizado:", OUT_MP4);
  }

  console.log("Erros de console:", consoleErrors.length ? consoleErrors : "0");
  await browser.close();
  server.close();
  if (consoleErrors.length > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
