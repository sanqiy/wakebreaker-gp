// WAKEBREAKER GP — game shell: screens, input (keyboard + mouse), synth
// sound, cup progression, and deterministic ?shot= staging for screenshots.

import { CUPS, RACERS, CUP_POINTS } from './data.js';
import { createRace, stepRace, aiInput, pointAt, wrapAngle } from './engine.js';
import { drawMenu, drawRace, drawResults, drawChampion, W, H } from './render.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = W;
canvas.height = H;

const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const seed = Number(params.get('seed') || 7);

const ui = {
  screen: 'menu', cupIndex: 0, trackIndex: 0, time: 0,
  state: null, cupPoints: RACERS.map(() => 0), paused: false,
  banner: '', bannerT: 0, muted: false, frozen: false, resultsCounted: false,
};

const keys = new Set();
const mouse = { down: false, x: W / 2, y: H / 2 };

// --- tiny synth -----------------------------------------------------------
let audio = null;
function beep(freq, dur = 0.12, type = 'square', gain = 0.05, slide = 0) {
  if (ui.muted || shot) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
    const osc = audio.createOscillator(), g = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, audio.currentTime);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), audio.currentTime + dur);
    g.gain.setValueAtTime(gain, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + dur);
    osc.connect(g).connect(audio.destination);
    osc.start(); osc.stop(audio.currentTime + dur);
  } catch { /* sound is optional */ }
}
const sfx = {
  count: () => beep(440, 0.14),
  go: () => beep(880, 0.32, 'square', 0.07),
  pickup: () => beep(990, 0.1, 'triangle', 0.06, 500),
  item: () => beep(620, 0.12, 'triangle', 0.06, 300),
  surge: () => beep(300, 0.3, 'sawtooth', 0.045, 900),
  hit: () => beep(160, 0.22, 'sawtooth', 0.06, -90),
  lap: () => beep(740, 0.16, 'triangle', 0.06, 220),
  finish: () => { beep(660, 0.18); setTimeout(() => beep(880, 0.18), 160); setTimeout(() => beep(1320, 0.34), 330); },
};

// --- flow -----------------------------------------------------------------
function startCup(cupIndex) {
  ui.cupIndex = cupIndex;
  ui.trackIndex = 0;
  ui.cupPoints = RACERS.map(() => 0);
  startRace();
}

function startRace() {
  const def = CUPS[ui.cupIndex].tracks[ui.trackIndex];
  ui.state = createRace({ ...def, cup: CUPS[ui.cupIndex].name }, seed + ui.trackIndex * 13 + ui.cupIndex * 101);
  ui.screen = 'race';
  ui.paused = false;
  ui.banner = '';
  ui.resultsCounted = false;
  ui.lastCount = 4;
}

function finishToResults() {
  if (!ui.resultsCounted) {
    ui.resultsCounted = true;
    for (const kart of ui.state.karts) ui.cupPoints[kart.id] += CUP_POINTS[kart.place - 1];
  }
  ui.screen = 'results';
}

function advance() {
  if (ui.screen === 'menu') startCup(ui.cupIndex);
  else if (ui.screen === 'results') {
    if (ui.trackIndex < 2) { ui.trackIndex++; startRace(); }
    else ui.screen = 'champion';
  } else if (ui.screen === 'champion') ui.screen = 'menu';
}

function resetPlayer() {
  const state = ui.state, kart = state.karts[0];
  const p = pointAt(state.track, kart.s);
  kart.x = p.x; kart.y = p.y;
  kart.heading = Math.atan2(p.ty, p.tx);
  kart.vx = p.tx * 120; kart.vy = p.ty * 120;
  kart.sample = p.index; kart.spinT = 0;
  beep(520, 0.12, 'triangle', 0.05);
}

// --- input ----------------------------------------------------------------
addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  keys.add(k);
  if (k === 'm') ui.muted = !ui.muted;
  if (ui.screen === 'menu') {
    if (k >= '1' && k <= '4') ui.cupIndex = Number(k) - 1;
    if (k === 'arrowleft' || k === 'a') ui.cupIndex = (ui.cupIndex + 3) % 4;
    if (k === 'arrowright' || k === 'd') ui.cupIndex = (ui.cupIndex + 1) % 4;
    if (k === 'enter' || k === ' ') advance();
  } else if (ui.screen === 'race') {
    if (k === 'p') ui.paused = !ui.paused;
    if (k === 'r') resetPlayer();
    if (k === 'escape') { ui.screen = 'menu'; ui.paused = false; }
  } else if (k === 'enter' || k === ' ') advance();
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

function canvasPos(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (e.clientX - rect.left) * W / rect.width,
    y: (e.clientY - rect.top) * H / rect.height,
  };
}
canvas.addEventListener('pointerdown', (e) => {
  const p = canvasPos(e);
  mouse.down = true; mouse.x = p.x; mouse.y = p.y;
  if (ui.screen === 'menu') {
    const i = Math.floor((p.x - 56) / 302);
    if (i >= 0 && i < 4 && p.y > 252 && p.y < 582) { ui.cupIndex = i; startCup(i); }
  } else if (ui.screen === 'race') {
    // Clicking the item slot fires the item; elsewhere hold-to-steer.
    if (p.x > W - 252 && p.y > H - 118) ui.mouseItem = true;
  } else advance();
});
addEventListener('pointermove', (e) => {
  const p = canvasPos(e);
  mouse.x = p.x; mouse.y = p.y;
});
addEventListener('pointerup', () => { mouse.down = false; });
canvas.addEventListener('contextmenu', (e) => { e.preventDefault(); ui.mouseItem = true; });

function playerInput() {
  const input = { steer: 0, throttle: 0, brake: 0, drift: false, item: false, surge: false };
  if (keys.has('a') || keys.has('arrowleft')) input.steer -= 1;
  if (keys.has('d') || keys.has('arrowright')) input.steer += 1;
  if (keys.has('w') || keys.has('arrowup')) input.throttle = 1;
  if (keys.has('s') || keys.has('arrowdown')) input.brake = 1;
  if (keys.has(' ')) input.drift = true;
  if (keys.has('e') || ui.mouseItem) { input.item = true; ui.mouseItem = false; }
  if (keys.has('shift')) input.surge = true;
  if (mouse.down && ui.screen === 'race') {
    // Hold mouse: gas on, steer toward the pointer relative to screen centre.
    const kart = ui.state.karts[0];
    const worldAngle = Math.atan2(mouse.y - H / 2, mouse.x - W / 2);
    const diff = wrapAngle(worldAngle - kart.heading);
    input.steer = Math.max(-1, Math.min(1, diff * 1.9));
    input.throttle = 1;
    if (Math.abs(diff) > 2.4) { input.throttle = 0; input.brake = 1; }
  }
  return input;
}

// --- screenshot staging -----------------------------------------------------
function stageShot(name) {
  const cupIndex = name === 'cover' ? 3 : name === 'items' ? 1 : 0;
  const trackIndex = name === 'cover' ? 2 : name === 'grid' ? 1 : 0;
  ui.cupIndex = cupIndex; ui.trackIndex = trackIndex;
  const def = CUPS[cupIndex].tracks[trackIndex];
  ui.state = createRace({ ...def, cup: CUPS[cupIndex].name }, seed);
  ui.screen = 'race';
  const state = ui.state, dt = 1 / 60;
  const autopilot = (seconds) => {
    state.phase = 'race';
    for (let i = 0; i < seconds * 60; i++) {
      if (state.phase !== 'race') state.phase = 'race';
      stepRace(state, state.karts.map((k) => aiInput(state, k, dt)), dt);
    }
  };
  // Reposition the whole field into a readable pack formation around an arc
  // position, with places/progress consistent for the frozen frame. Slots are
  // [gapBehindLeader, lateral] in finishing order; playerSlot picks yours.
  const formation = (leaderProgress, playerSlot, lap) => {
    const slots = [[0, -18], [74, 34], [191, -30], [263, 26], [397, -36], [471, 30], [589, -24], [664, 20]];
    const rivals = state.karts.filter((k) => !k.isPlayer);
    const order = [];
    let ri = 0;
    for (let i = 0; i < 8; i++) order.push(i === playerSlot ? state.karts[0] : rivals[ri++]);
    order.forEach((kart, i) => {
      const [gap, lat] = slots[i];
      const p = pointAt(state.track, leaderProgress - gap);
      kart.x = p.x + p.nx * lat; kart.y = p.y + p.ny * lat;
      kart.heading = Math.atan2(p.ty, p.tx);
      kart.vx = p.tx * 425; kart.vy = p.ty * 425; kart.speed = 425;
      kart.sample = p.index; kart.progress = leaderProgress - gap;
      kart.lateral = lat; kart.lap = lap; kart.place = i + 1;
      kart.wake = [];
      for (let w = 0; w < 30; w++) {
        const q = pointAt(state.track, leaderProgress - gap - w * 9);
        kart.wake.push({ x: q.x + q.nx * lat, y: q.y + q.ny * lat, a: kart.heading });
      }
    });
    state.playerPlace = playerSlot + 1;
  };
  if (name === 'grid') {
    state.phase = 'countdown';
    state.countT = 1.7; // two red lights lit
  } else if (name === 'cover') {
    autopilot(13);
    // Player 2nd, tucked into the leader's wake, surge nearly full.
    const leaderProgress = Math.max(...state.karts.map((k) => k.progress)) + 420;
    formation(leaderProgress, 1, 2);
    const player = state.karts[0];
    player.surge = 88; player.drafting = true; player.boostT = 1.1;
    player.speed = 441;
    player.item = 'kite';
    state.time = 24.6;
    for (let i = 0; i < 26; i++) {
      state.particles.push({
        x: player.x + (Math.sin(i * 7.3) * 46), y: player.y + (Math.cos(i * 5.1) * 34),
        vx: 0, vy: 0, life: 0.9, maxLife: 1, colour: i % 3 ? '#7bf1ff' : '#ffd23f', size: 3 + (i % 4),
      });
    }
    ui.banner = '';
  } else if (name === 'items') {
    autopilot(11);
    const leaderProgress = Math.max(...state.karts.map((k) => k.progress)) + 420;
    formation(leaderProgress, 4, 2);
    const player = state.karts[0];
    player.item = 'gull';
    player.surge = 57; player.drafting = true; player.speed = 389;
    state.time = 27.3;
    const leader = state.karts.find((k) => k.place === 1);
    if (leader) leader.shieldT = 6;
    const third = state.karts.find((k) => k.place === 3);
    if (third) third.boostT = 1;
    // Visible hazards on the line around the player.
    for (const [kind, back, lat] of [['ink', 150, -30], ['gull', 300, 36], ['ink', -210, 24]]) {
      const p = pointAt(state.track, player.progress - back);
      state.hazards.push({ kind, x: p.x + p.nx * lat, y: p.y + p.ny * lat, owner: 99, armT: 0, life: 30, spin: back });
    }
    state.floaters.push({ x: player.x, y: player.y - 52, text: 'GULL MINE READY!', colour: '#ffd23f', life: 1.1 });
  } else if (name === 'finish') {
    autopilot(9);
    const player = state.karts[0];
    const finishS = 3 * state.track.length;
    const p = pointAt(state.track, finishS + 22);
    player.x = p.x; player.y = p.y;
    player.heading = Math.atan2(p.ty, p.tx);
    player.vx = p.tx * 455; player.vy = p.ty * 455; player.speed = 452;
    player.sample = p.index; player.progress = finishS + 22; player.lap = 3;
    player.surge = 64; player.drafting = false; player.boostT = 1.4; player.item = 'cell';
    // Rivals trailing behind the line.
    state.karts.forEach((kart, i) => {
      if (kart.isPlayer) return;
      const q = pointAt(state.track, finishS - 150 - i * 72);
      const lat = (i % 2 ? 38 : -38);
      kart.x = q.x + q.nx * lat; kart.y = q.y + q.ny * lat;
      kart.heading = Math.atan2(q.ty, q.tx);
      kart.vx = q.tx * 400; kart.vy = q.ty * 400;
      kart.sample = q.index; kart.progress = finishS - 150 - i * 72; kart.lap = 3;
    });
    for (let i = 0; i < 70; i++) {
      state.particles.push({
        x: player.x + Math.sin(i * 12.9) * 190, y: player.y + Math.cos(i * 7.7) * 130,
        vx: 0, vy: 0, life: 1, maxLife: 1,
        colour: ['#ffd23f', '#ef476f', '#06d6a0', '#7bf1ff'][i % 4], size: 3 + (i % 5),
      });
    }
    [...state.karts].sort((a, b) => b.progress - a.progress)
      .forEach((kart, i) => { kart.place = i + 1; });
    state.playerPlace = 1;
    state.time = 41.2;
    ui.banner = '🏁 1st — YOU WIN!';
  }
  ui.frozen = true;
}

// --- main loop --------------------------------------------------------------
let last = performance.now(), accumulator = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  ui.time += dt;
  if (ui.bannerT > 0) { ui.bannerT -= dt; if (ui.bannerT <= 0) ui.banner = ''; }

  if (ui.screen === 'race' && !ui.paused && !ui.frozen) {
    accumulator += dt;
    const step = 1 / 60;
    while (accumulator >= step) {
      accumulator -= step;
      const state = ui.state;
      const inputs = state.karts.map((kart) =>
        kart.isPlayer ? playerInput() : aiInput(state, kart, step));
      const countBefore = Math.ceil(state.countT);
      stepRace(state, inputs, step);
      if (state.phase === 'countdown' && Math.ceil(state.countT) !== countBefore) sfx.count();
      for (const e of state.events) {
        if (e.type === 'go') { sfx.go(); ui.banner = 'GO!'; ui.bannerT = 0.9; }
        if (e.type === 'pickup') sfx.pickup();
        if (e.type === 'item' && e.kart === 0) sfx.item();
        if (e.type === 'surge' && e.kart === 0) sfx.surge();
        if (e.type === 'hit' && e.kart === 0) sfx.hit();
        if (e.type === 'lap') {
          sfx.lap();
          ui.banner = e.lap >= 3 ? 'FINAL LAP!' : `LAP ${e.lap}`;
          ui.bannerT = 1.4;
        }
        if (e.type === 'finish' && e.kart === 0) {
          sfx.finish();
          ui.banner = state.karts[0].place === 1 ? '🏁 YOU WIN!' : `🏁 ${state.karts[0].place}th PLACE`;
          ui.bannerT = 2.4;
        }
      }
      if (state.phase === 'done') { finishToResults(); break; }
    }
  }

  if (ui.screen === 'menu') drawMenu(ctx, ui);
  else if (ui.screen === 'race') drawRace(ctx, ui.state, ui);
  else if (ui.screen === 'results') {
    drawResults(ctx, ui.state, CUPS[ui.cupIndex], ui.cupPoints, ui.trackIndex === 2);
  } else if (ui.screen === 'champion') {
    drawChampion(ctx, CUPS[ui.cupIndex], ui.cupPoints, RACERS);
  }
}

if (shot) stageShot(shot);
requestAnimationFrame(frame);
