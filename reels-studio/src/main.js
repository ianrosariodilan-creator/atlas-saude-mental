import './reels.css';
import { ReelsDirector } from './ReelsDirector.js';

async function start() {
  const params = new URLSearchParams(window.location.search);
  const isHeadless = params.get('headless') === '1';
  const episodeFile = params.get('episode') || 'episodes/tag.json';

  if (isHeadless) {
    document.body.classList.add('is-headless');
  }

  const domRefs = {
    reelFrame: document.getElementById('reel-frame'),
    reelProgressFill: document.getElementById('reel-progress-fill'),
    sceneBadge: document.getElementById('scene-badge'),
    sceneTitle: document.getElementById('scene-title'),
    viewport3d: document.getElementById('viewport-3d'),
    mriDeckWrap: document.getElementById('mri-deck-wrap'),
    mriSplitPane: document.getElementById('mri-split-pane'),
    mriStructuresBar: document.getElementById('mri-structures-bar'),
    subtitleText: document.getElementById('subtitle-text'),
  };

  const resp = await fetch(`./${episodeFile.replace(/^\.?\//, '')}`);
  if (!resp.ok) {
    throw new Error(`Falha ao carregar episódio: ${episodeFile} (${resp.status})`);
  }
  const episode = await resp.json();

  const director = new ReelsDirector(domRefs);
  await director.init(episode);

  window.__REELS_DIRECTOR = director;
  window.renderFrameAt = (t) => director.renderAt(t);
  window.__REELS_READY = true;

  if (!isHeadless) {
    setupInteractivePreview(director, domRefs.reelFrame, episode);
  }
}

function setupInteractivePreview(director, reelFrame, episode) {
  const controlsEl = document.getElementById('preview-controls');
  const playBtn = document.getElementById('btn-play-pause');
  const restartBtn = document.getElementById('btn-restart');
  const scrubber = document.getElementById('timeline-scrubber');
  const timeReadout = document.getElementById('time-readout');

  controlsEl.hidden = false;
  const total = director.totalDurationSec;
  scrubber.max = String(total);

  let audioEl = null;
  if (episode?.audioFile) {
    audioEl = new Audio(`./${episode.audioFile.replace(/^\.?\//, '')}`);
    audioEl.preload = 'auto';
  }

  function fitFrameToWindow() {
    const availW = window.innerWidth - 40;
    const availH = window.innerHeight - 90;
    const scale = Math.min(availW / 1080, availH / 1920, 1);
    reelFrame.style.transform = `scale(${scale.toFixed(4)})`;
    reelFrame.style.marginTop = `${((1920 * scale - 1920) / 2).toFixed(1)}px`;
    reelFrame.style.marginBottom = `${((1920 * scale - 1920) / 2).toFixed(1)}px`;
  }

  fitFrameToWindow();
  window.addEventListener('resize', fitFrameToWindow);

  let playing = false;
  let currentTime = 0;
  let lastTs = 0;

  function updateUI(t) {
    scrubber.value = String(t);
    timeReadout.textContent = `${t.toFixed(1).padStart(4, '0')}s / ${total.toFixed(1)}s`;
  }

  function tick(ts) {
    if (!playing) return;
    if (audioEl && !audioEl.paused) {
      currentTime = audioEl.currentTime;
    } else {
      if (!lastTs) lastTs = ts;
      const dt = Math.min((ts - lastTs) / 1000, 0.1);
      lastTs = ts;
      currentTime += dt;
    }
    if (currentTime >= total) {
      currentTime = 0;
      if (audioEl) audioEl.currentTime = 0;
    }
    director.renderAt(currentTime);
    updateUI(currentTime);
    requestAnimationFrame(tick);
  }

  playBtn.addEventListener('click', () => {
    playing = !playing;
    playBtn.textContent = playing ? '⏸ Pausar' : '▶ Play';
    lastTs = 0;
    if (audioEl) {
      if (playing) {
        audioEl.currentTime = currentTime;
        audioEl.play().catch(() => {});
      } else {
        audioEl.pause();
      }
    }
    if (playing) requestAnimationFrame(tick);
  });

  restartBtn.addEventListener('click', () => {
    currentTime = 0;
    if (audioEl) audioEl.currentTime = 0;
    director.renderAt(0);
    updateUI(0);
  });

  scrubber.addEventListener('input', () => {
    playing = false;
    playBtn.textContent = '▶ Play';
    currentTime = Number(scrubber.value);
    if (audioEl) {
      audioEl.pause();
      audioEl.currentTime = currentTime;
    }
    director.renderAt(currentTime);
    updateUI(currentTime);
  });

  updateUI(0);
}

start().catch((err) => {
  console.error(err);
  window.__REELS_ERROR = String(err);
  const titleEl = document.getElementById('scene-title');
  if (titleEl) titleEl.textContent = `Erro: ${err.message}`;
});
