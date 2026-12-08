/* Chronicle Quadrupole — G0909
 * Alternating four-pole fields on parchment-seal pages.
 */
'use strict';

const canvas = document.getElementById('stage');
const ctx = canvas.getContext('2d');

const el = {
  chapter: document.getElementById('chapter'),
  turns: document.getElementById('turns'),
  moves: document.getElementById('moves'),
  score: document.getElementById('score'),
  best: document.getElementById('best'),
  condition: document.getElementById('condition'),
  overlay: document.getElementById('overlay'),
  oTitle: document.getElementById('overlay-title'),
  oBody: document.getElementById('overlay-body'),
  oBtn: document.getElementById('overlay-btn'),
  reset: document.getElementById('reset'),
};

const CHAPTERS = [
  { poles: 4, scramble: 2, limit: 8, name: 'The First Seal' },
  { poles: 6, scramble: 3, limit: 13, name: 'The Ribbon Page' },
  { poles: 8, scramble: 4, limit: 18, name: 'The Long Chronicle' },
  { poles: 10, scramble: 5, limit: 24, name: 'The Gilded Margin' },
  { poles: 12, scramble: 6, limit: 30, name: 'The Final Folio' },
];

let W = 900;
let H = 500;

const state = {
  mode: 'ready', // ready | playing | won
  chapter: 0,
  poles: 4,
  polarities: [],
  turns: 0,
  movesLeft: 8,
  score: 0,
  hover: -1,
  ripples: [],
  time: 0,
  glow: 0,
  shake: 0,
  parts: [],
  floats: [],
  freeze: 0,
};

/* ------------------------------------------------ persisted progression */

const STORE_KEY = 'gamehub:g0909:v2';
const prefs = (() => {
  try {
    return Object.assign({ best: 0, muted: false, plays: 0 }, JSON.parse(localStorage.getItem(STORE_KEY)) || {});
  } catch (e) {
    return { best: 0, muted: false, plays: 0 };
  }
})();

function savePrefs() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(prefs)); } catch (e) { /* storage blocked */ }
}

function commitScore(score) {
  prefs.plays += 1;
  const record = score > prefs.best;
  if (record) prefs.best = score;
  savePrefs();
  return record;
}

function ratingHtml(score) {
  const stars = score >= 2600 ? 3 : score >= 1700 ? 2 : 1;
  const label = stars === 3 ? 'Master of the chronicle' : stars === 2 ? 'Careful reader' : 'Turned the page';
  return '<span class="rating">' + '★'.repeat(stars) + '☆'.repeat(3 - stars) + ' · ' + label + '</span><br />';
}

let audio = null;
function tone(freq, dur, type, gain) {
  if (prefs.muted) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
    const t = audio.currentTime;
    const osc = audio.createOscillator();
    const amp = audio.createGain();
    osc.type = type || 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(50, freq * 0.7), t + dur);
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(gain || 0.06, t + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(amp).connect(audio.destination);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  } catch (e) { /* audio unavailable */ }
}

const sfx = {
  strike: () => tone(420, 0.1, 'triangle', 0.05),
  seal: () => { tone(680, 0.16, 'sine', 0.06); setTimeout(() => tone(1020, 0.2, 'sine', 0.05), 120); },
  win: () => [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, 0.22, 'sine', 0.06), i * 110)),
  lose: () => [330, 262, 196].forEach((f, i) => setTimeout(() => tone(f, 0.3, 'sawtooth', 0.06), i * 140)),
};

let paused = false;

/* ---------------------------------------------------------------- setup */

function resize() {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = rect.width;
  H = rect.height;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function center() {
  return { x: W / 2, y: H * 0.5 };
}

function ringSize() {
  return {
    rx: Math.min(W * 0.34, H * 0.74),
    ry: Math.min(H * 0.36, H * 0.72),
  };
}

function polePosition(i) {
  const { x, y } = center();
  const { rx, ry } = ringSize();
  const a = -Math.PI / 2 + (i / state.poles) * Math.PI * 2;
  return { x: x + Math.cos(a) * rx, y: y + Math.sin(a) * ry, a };
}

function isAlternating() {
  const p = state.polarities;
  for (let i = 0; i < p.length; i++) {
    if (p[i] === p[(i + 1) % p.length]) return false;
  }
  return true;
}

function toggleMask(i) {
  const n = state.polarities.length;
  return [(i - 1 + n) % n, i, (i + 1) % n];
}

/* ---------------------------------------------------------------- state */

function loadChapter(index) {
  state.chapter = index;
  const cfg = CHAPTERS[index];
  state.poles = cfg.poles;
  state.turns = 0;

  // Start from a solved (alternating) ring, then scramble with legal strikes.
  state.polarities = Array.from({ length: cfg.poles }, (_, i) => i % 2);
  for (let k = 0; k < cfg.scramble; k++) {
    const pick = Math.floor(Math.random() * cfg.poles);
    for (const idx of toggleMask(pick)) state.polarities[idx] ^= 1;
  }

  // Never open on an already-solved page.
  let guard = 0;
  while (isAlternating() && guard++ < 30) {
    const pick = Math.floor(Math.random() * cfg.poles);
    for (const idx of toggleMask(pick)) state.polarities[idx] ^= 1;
  }

  state.mode = 'playing';
  state.movesLeft = cfg.limit;
  el.chapter.textContent = (index + 1) + ' / ' + CHAPTERS.length;
  el.turns.textContent = '0';
  updateCondition();
  syncRun();
}

function syncRun() {
  if (el.moves) el.moves.textContent = String(Math.max(0, state.movesLeft));
  if (el.score) el.score.textContent = String(state.score);
  if (el.best) el.best.textContent = String(prefs.best);
}

function updateCondition() {
  if (state.mode === 'won') {
    el.condition.textContent = 'All chapters settled. The chronicle is complete.';
    return;
  }
  if (isAlternating()) {
    el.condition.textContent = 'The poles alternate. The seal is loosening…';
  } else {
    const mismatched = state.polarities.filter(
      (p, i) => p === state.polarities[(i + 1) % state.polarities.length]
    ).length;
    el.condition.textContent =
      mismatched + ' adjacent ' + (mismatched === 1 ? 'pair shares' : 'pairs share') +
      ' a pole. Strike a seal to reverse it and its two neighbours.';
  }
}

function showOverlay(title, body, button) {
  el.oTitle.textContent = title;
  el.oBody.innerHTML = body;
  el.oBtn.textContent = button;
  el.overlay.classList.remove('hidden');
}

function hideOverlay() {
  el.overlay.classList.add('hidden');
}

/* --------------------------------------------------------------- action */

function strike(i) {
  if (state.mode !== 'playing') return;
  if (paused) return;
  for (const idx of toggleMask(i)) state.polarities[idx] ^= 1;
  state.turns += 1;
  state.movesLeft -= 1;
  state.glow = 1;
  const p = polePosition(i);
  state.ripples.push({ x: p.x, y: p.y, life: 1 });
  sfx.strike();

  el.turns.textContent = String(state.turns);
  updateCondition();
  syncRun();

  if (isAlternating()) {
    state.mode = 'won';
    if (window.__metaComplete) window.__metaComplete(state.chapter, state.turns <= state.poles ? 3 : state.turns <= state.poles * 1.8 ? 2 : 1);
    const bonus = Math.max(0, state.movesLeft) * 25;
    const points = 300 + bonus;
    state.score += points;
    state.shake = 10;
    state.freeze = 0.05;
    burst(p.x, p.y, '#a48bff', 18, 220);
    state.floats.push({ x: p.x, y: p.y - 20, text: '+' + points, life: 0.9, max: 0.9, color: '#a48bff', vy: -60 });
    sfx.seal();
    setTimeout(() => {
      if (state.mode !== 'won') return;
      if (window.__metaEndless) {
        const poles = Math.min(12, Math.max(4, state.poles + 2));
        CHAPTERS.push({ poles: poles, scramble: Math.max(3, Math.round(poles / 2)), name: 'Endless ' + (CHAPTERS.length - 2) });
        loadChapter(CHAPTERS.length - 1);
        return;
      }
      if (state.chapter < CHAPTERS.length - 1) {
        showOverlay(
          'Chapter settled',
          'The ' + CHAPTERS[state.chapter].name + ' is unsealed in <b>' + state.turns +
            '</b> strikes · <b>+' + points + '</b> pts (spare-strike bonus ' + bonus + ').<br />' +
            'Run score <b>' + state.score + '</b>. A longer page waits behind it.',
          'Turn the page'
        );
        nextPending = true;
      } else {
        const record = commitScore(state.score);
        sfx.win();
        state.shake = 14;
        state.freeze = 0.1;
        burst(W / 2, H * 0.5, '#a48bff', 26, 260);
        state.floats.push({ x: W / 2, y: H * 0.5 - 30, text: 'COMPLETE', life: 1.0, max: 1.0, color: '#a48bff', vy: -60 });
        showOverlay(
          'The chronicle is complete',
          ratingHtml(state.score) + 'Every page alternates. <b>' + CHAPTERS.length +
            '</b> chapters unsealed.<br />Run score <b>' + state.score + '</b>.<br />' +
            (record ? 'New personal best!' : 'Personal best <b>' + prefs.best + '</b>.') +
            '<br />Well read.',
          'Read it again'
        );
        nextPending = false;
      }
    }, 420);
    return;
  }

  if (state.movesLeft <= 0) {
    state.mode = 'lost';
    const record = commitScore(state.score);
    sfx.lose();
    state.shake = 16;
    state.freeze = 0.12;
    burst(W / 2, H * 0.5, '#ff6b6b', 22, 240);
    showOverlay(
      'The page resists',
      'Out of strikes on <b>' + CHAPTERS[state.chapter].name + '</b> after <b>' + state.turns +
        '</b> turns.<br />Run score <b>' + state.score + '</b>.<br />' +
        (record ? 'New personal best!' : 'Personal best <b>' + prefs.best + '</b>.'),
      'Try again'
    );
  }
}

let nextPending = false;

/* ----------------------------------------------------------------- draw */

function drawPage() {
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#f8f0dd');
  g.addColorStop(0.5, '#f4e8cf');
  g.addColorStop(1, '#eddfc1');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // Fibre grain
  ctx.globalAlpha = 0.05;
  ctx.strokeStyle = '#6b5535';
  for (let i = 0; i < 90; i++) {
    const y = (i * 37) % H;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y + Math.sin(i) * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Ruled margin + border
  ctx.strokeStyle = 'rgba(185, 141, 60, 0.4)';
  ctx.lineWidth = 1;
  ctx.strokeRect(18, 18, W - 36, H - 36);
  ctx.strokeStyle = 'rgba(185, 141, 60, 0.2)';
  ctx.strokeRect(26, 26, W - 52, H - 52);

  // Corner flourishes
  for (const [cx, cy, sx, sy] of [
    [18, 18, 1, 1],
    [W - 18, 18, -1, 1],
    [18, H - 18, 1, -1],
    [W - 18, H - 18, -1, -1],
  ]) {
    ctx.strokeStyle = 'rgba(185, 141, 60, 0.55)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(cx + sx * 4, cy + sy * 22);
    ctx.quadraticCurveTo(cx + sx * 4, cy + sy * 4, cx + sx * 22, cy + sy * 4);
    ctx.stroke();
  }
}

function drawFieldLines() {
  const n = state.poles;
  for (let i = 0; i < n; i++) {
    const a = polePosition(i);
    const b = polePosition((i + 1) % n);
    const same = state.polarities[i] === state.polarities[(i + 1) % n];
    ctx.strokeStyle = same ? 'rgba(160, 70, 60, 0.28)' : 'rgba(185, 141, 60, 0.45)';
    ctx.lineWidth = same ? 1.2 : 2;
    if (!same) ctx.setLineDash([]);
    else ctx.setLineDash([5, 5]);
    ctx.beginPath();
    const mx = (a.x + b.x) / 2 + (center().x - (a.x + b.x) / 2) * 0.12;
    const my = (a.y + b.y) / 2 + (center().y - (a.y + b.y) / 2) * 0.12;
    ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo(mx, my, b.x, b.y);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

function drawSeal(i) {
  const p = polePosition(i);
  const positive = state.polarities[i] === 1;
  const hover = state.hover === i;
  const pulse = 1 + Math.sin(state.time * 2 + i) * 0.03;
  const r = (hover ? 38 : 34) * pulse;

  ctx.save();
  ctx.translate(p.x, p.y);

  if (hover) {
    ctx.shadowColor = 'rgba(185, 141, 60, 0.6)';
    ctx.shadowBlur = 16;
  }

  const g = ctx.createRadialGradient(-6, -8, 3, 0, 0, r);
  if (positive) {
    g.addColorStop(0, '#fdf1d4');
    g.addColorStop(0.65, '#ecd39a');
    g.addColorStop(1, '#cfa959');
  } else {
    g.addColorStop(0, '#eef5fa');
    g.addColorStop(0.65, '#c5d9e8');
    g.addColorStop(1, '#87a9c2');
  }
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.strokeStyle = positive ? '#a9812f' : '#4d7a9c';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Inner ring
  ctx.strokeStyle = positive ? 'rgba(169, 129, 47, 0.55)' : 'rgba(77, 122, 156, 0.55)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.7, 0, Math.PI * 2);
  ctx.stroke();

  // Tick marks
  for (let t = 0; t < 12; t++) {
    const a = (t / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 0.82, Math.sin(a) * r * 0.82);
    ctx.lineTo(Math.cos(a) * r * 0.94, Math.sin(a) * r * 0.94);
    ctx.stroke();
  }

  // Sign
  ctx.fillStyle = positive ? '#8d6826' : '#2f5b7c';
  ctx.font = '700 26px "Iowan Old Style", Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(positive ? '+' : '−', 0, 1);

  ctx.restore();

  // Index label
  ctx.fillStyle = 'rgba(125, 114, 99, 0.75)';
  ctx.font = '11px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const cx = p.x + Math.cos(p.a) * 0;
  ctx.fillText('SEAL ' + (i + 1), cx, p.y + r + 16);
}

function drawRipples() {
  for (const r of state.ripples) {
    ctx.strokeStyle = 'rgba(185, 141, 60, ' + (r.life * 0.6) + ')';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(r.x, r.y, 30 + (1 - r.life) * 90, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawCaption() {
  const cfg = CHAPTERS[state.chapter];
  ctx.fillStyle = 'rgba(125, 114, 99, 0.85)';
  ctx.font = 'italic 13px "Iowan Old Style", Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('— ' + cfg.name + ' · ' + state.poles + ' poles —', W / 2, 54);

  if (state.mode === 'won') {
    ctx.fillStyle = 'rgba(141, 104, 38, ' + (0.6 + 0.4 * Math.sin(state.time * 3)) + ')';
    ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('FIELD ALTERNATES', W / 2, H - 34);
  }
}

function burst(x, y, color, n, speed) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.4 + Math.random() * 0.6);
    state.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, size: 1.5 + Math.random() * 2.5, color, life: 0.5 + Math.random() * 0.3, max: 0.8 });
  }
}

function draw() {
  state.shake = Math.max(0, (state.shake||0) - 0.6);
  ctx.save();
  if (!prefs.reducedMotion && state.shake > 0.3) ctx.translate((Math.random()-0.5)*state.shake, (Math.random()-0.5)*state.shake);
  drawPage();
  drawFieldLines();
  for (let i = 0; i < state.poles; i++) drawSeal(i);
  drawRipples();
  drawCaption();
  for (const p of state.parts) {
    ctx.globalAlpha = Math.max(0, p.life / p.max);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const f of state.floats) {
    const a = Math.max(0, f.life / f.max);
    ctx.globalAlpha = a;
    ctx.fillStyle = f.color;
    ctx.font = '700 18px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

/* ----------------------------------------------------------------- loop */

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (state.freeze > 0) {
    state.freeze = Math.max(0, state.freeze - dt);
  } else if (!paused) {
    state.time += dt;
    state.ripples.forEach((r) => { r.life -= dt * 1.5; });
    state.ripples = state.ripples.filter((r) => r.life > 0);
    state.glow = Math.max(0, state.glow - dt);
    for (const p of state.parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 380 * dt; p.life -= dt; }
    state.parts = state.parts.filter((p) => p.life > 0);
    for (const f of state.floats) { f.y += f.vy * dt; f.vy += 40 * dt; f.life -= dt; }
    state.floats = state.floats.filter((f) => f.life > 0);
  }
  draw();
  if (paused) drawPausedFrame();
  requestAnimationFrame(frame);
}

/* ---------------------------------------------------------------- input */

function hitTest(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const x = ((clientX - rect.left) / rect.width) * W;
  const y = ((clientY - rect.top) / rect.height) * H;
  let best = -1;
  let bestD = 46 * 46;
  for (let i = 0; i < state.poles; i++) {
    const p = polePosition(i);
    const d = (p.x - x) ** 2 + (p.y - y) ** 2;
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

canvas.addEventListener('pointermove', (e) => {
  state.hover = hitTest(e.clientX, e.clientY);
});
canvas.addEventListener('pointerleave', () => { state.hover = -1; });
canvas.addEventListener('pointerdown', (e) => {
  const i = hitTest(e.clientX, e.clientY);
  if (i >= 0) strike(i);
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && state.mode !== 'playing') {
    e.preventDefault();
    el.oBtn.click();
    return;
  }
  const n = Number(e.key);
  if (n >= 1 && n <= state.poles) {
    e.preventDefault();
    strike(n - 1);
  }
});

el.reset.addEventListener('click', () => {
  if (state.mode === 'won') startRun();
  else loadChapter(state.chapter);
  hideOverlay();
});

function startRun() {
  state.score = 0;
  nextPending = false;
  state.parts = [];
  state.floats = [];
  loadChapter(0);
  hideOverlay();
}

el.oBtn.addEventListener('click', () => {
  if (nextPending) {
    nextPending = false;
    loadChapter(state.chapter + 1);
    hideOverlay();
    return;
  }
  startRun();
});

window.addEventListener('resize', resize);

resize();
state.polarities = [1, 0, 1, 0];
updateCondition();
syncRun();
requestAnimationFrame(frame);
/* ------------------------------------------------------- system controls */

const btnPause = document.getElementById('btn-pause');
const btnMute = document.getElementById('btn-mute');

function paintControls() {
  if (btnPause) {
    btnPause.textContent = paused ? 'Resume' : 'Pause';
    btnPause.classList.toggle('is-on', paused);
    btnPause.setAttribute('aria-pressed', String(paused));
  }
  if (btnMute) {
    btnMute.textContent = prefs.muted ? 'Sound off' : 'Sound on';
    btnMute.classList.toggle('is-on', !prefs.muted);
    btnMute.setAttribute('aria-pressed', String(!prefs.muted));
  }
}

function togglePause() {
  if (!paused && state.mode !== 'playing') return;
  paused = !paused;
  paintControls();
}

function toggleMute() {
  prefs.muted = !prefs.muted;
  savePrefs();
  paintControls();
}

function drawPausedFrame() {
  ctx.fillStyle = 'rgba(28, 22, 12, 0.55)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f8f0dd';
  ctx.font = '700 30px "Iowan Old Style", Georgia, serif';
  ctx.fillText('PAUSED', W / 2, H / 2 - 8);
  ctx.font = '500 14px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = 'rgba(248, 240, 221, 0.78)';
  ctx.fillText('P or Esc resumes · R restarts · M mutes', W / 2, H / 2 + 22);
}

btnPause.addEventListener('click', togglePause);
btnMute.addEventListener('click', toggleMute);

window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyP' || e.code === 'Escape') {
    e.preventDefault();
    togglePause();
  } else if (e.code === 'KeyM') {
    toggleMute();
  } else if (e.code === 'KeyR') {
    e.preventDefault();
    paused = false;
    startRun();
    paintControls();
  }
});

paintControls();

/* ---------------------------------------------------- Tier 1: pause on blur */
document.addEventListener('visibilitychange', () => { if (document.hidden && typeof paused !== 'undefined' && !paused && typeof togglePause === 'function') togglePause(); });
window.addEventListener('blur', () => { if (typeof paused !== 'undefined' && !paused && typeof togglePause === 'function') togglePause(); });

/* ---------------------------------------------------- Tier 1: touch controls wiring */
(function wireTouchControls() {
  const buttons = document.querySelectorAll('.touch-controls button[data-code]');
  if (!buttons.length) return;
  buttons.forEach((btn) => {
    const code = btn.getAttribute('data-code');
    const key = code === 'Space' ? ' ' : code.replace('Digit', '');
    const fire = (type) => {
      const ev = new KeyboardEvent(type, { code, key, bubbles: true });
      window.dispatchEvent(ev);
      if (type === 'keydown' && ['Space'].includes(code)) {
        // also click primary overlay button if present
        const ob = document.getElementById('overlay-btn');
        if (ob && !ob.disabled) ob.click();
      }
    };
    btn.addEventListener('touchstart', (e) => { e.preventDefault(); fire('keydown'); btn.classList.add('is-on'); }, { passive: false });
    btn.addEventListener('touchend', (e) => { e.preventDefault(); fire('keyup'); btn.classList.remove('is-on'); }, { passive: false });
    btn.addEventListener('touchcancel', () => { fire('keyup'); btn.classList.remove('is-on'); });
    // mouse fallback for testing
    btn.addEventListener('mousedown', (e) => { e.preventDefault(); fire('keydown'); });
    btn.addEventListener('mouseup', () => fire('keyup'));
    btn.addEventListener('mouseleave', () => fire('keyup'));
  });
})();

/* ---------------------------------------------------- Tier 2: settings & accessibility */
(function initSettings() {
  const panel = document.getElementById('settings');
  const openBtn = document.getElementById('btn-settings');
  if (!panel || !openBtn) return;
  const motion = document.getElementById('opt-motion');
  const resetBtn = document.getElementById('opt-reset');
  const closeBtn = document.getElementById('opt-close');
  const mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

  if (typeof prefs !== 'undefined' && prefs.reducedMotion === undefined) {
    prefs.reducedMotion = !!(mq && mq.matches);
    try { savePrefs(); } catch (e) { /* storage blocked */ }
  }
  if (motion) motion.checked = !!(typeof prefs !== 'undefined' && prefs.reducedMotion);

  let wasPlaying = false;
  openBtn.addEventListener('click', () => {
    wasPlaying = (typeof paused !== 'undefined' && !paused && typeof togglePause === 'function');
    if (wasPlaying) togglePause();
    panel.classList.remove('hidden');
  });
  if (closeBtn) closeBtn.addEventListener('click', () => {
    panel.classList.add('hidden');
    if (wasPlaying && typeof paused !== 'undefined' && paused && typeof togglePause === 'function') togglePause();
    wasPlaying = false;
  });
  if (motion) motion.addEventListener('change', () => {
    prefs.reducedMotion = motion.checked;
    try { savePrefs(); } catch (e) { /* storage blocked */ }
  });
  if (resetBtn) resetBtn.addEventListener('click', () => {
    prefs.best = 0;
    try { savePrefs(); } catch (e) { /* storage blocked */ }
    const b = document.getElementById('best');
    if (b) b.textContent = '0';
    if (typeof syncHud === 'function') { try { syncHud(); } catch (e) { /* noop */ } }
    resetBtn.textContent = 'Best reset';
    setTimeout(() => { resetBtn.textContent = 'Reset best score'; }, 1200);
  });
})();

/* ------------------------------------------------------- Tier 3: levels & endless */
window.__LEVELS = CHAPTERS.map(function (c) { return c.name; });
window.__startLevel = function (i) { window.__metaEndless = false; loadChapter(i); hideOverlay(); };
window.__startEndless = function () { window.__metaEndless = true; loadChapter(0); };
