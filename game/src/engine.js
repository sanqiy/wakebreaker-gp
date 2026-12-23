// WAKEBREAKER GP — race simulation. Pure logic, no DOM: the same module runs
// in the browser and in the Node autopilot test that proves every track can be
// finished. Signature mechanic: each kart trails a wake ribbon; driving inside
// a rival's wake charges SURGE, which the driver releases (or a full meter
// auto-fires) for a slingshot boost and a sideways wave at the kart ahead.

import { RACERS, ITEMS, LAPS } from './data.js';

export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TAU = Math.PI * 2;
export const wrapAngle = (a) => {
  while (a > Math.PI) a -= TAU;
  while (a < -Math.PI) a += TAU;
  return a;
};
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// --- track geometry -------------------------------------------------------
export function buildTrack(def) {
  // Control points are authored compactly; scale up so a lap runs ~15 s and
  // corner radii stay friendly at kart speeds.
  const pts = def.points.map(([x, y]) => [x * 1.3, y * 1.3]);
  const n = pts.length;
  const samples = [];
  const per = 60;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    for (let j = 0; j < per; j++) {
      const t = j / per, t2 = t * t, t3 = t2 * t;
      samples.push({
        x: 0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        y: 0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
      });
    }
  }
  let length = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = samples[i], b = samples[(i + 1) % samples.length];
    a.seg = Math.hypot(b.x - a.x, b.y - a.y);
    a.s = length;
    length += a.seg;
    a.tx = (b.x - a.x) / (a.seg || 1);
    a.ty = (b.y - a.y) / (a.seg || 1);
  }
  // Curvature per sample (heading change per unit length), smoothed, so the
  // AI can brake to the speed a corner's radius actually allows.
  const m = samples.length;
  for (let i = 0; i < m; i++) {
    const a = samples[(i - 6 + m) % m], b = samples[(i + 6) % m];
    const turn = Math.abs(wrapAngle(Math.atan2(b.ty, b.tx) - Math.atan2(a.ty, a.tx)));
    samples[i].kappa = turn / Math.max(30, 12 * (length / m));
  }
  return { def, samples, length, width: def.width };
}

export function pointAt(track, s) {
  const L = track.length;
  let d = ((s % L) + L) % L;
  const sm = track.samples;
  let lo = 0, hi = sm.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (sm[mid].s <= d) lo = mid; else hi = mid - 1;
  }
  const a = sm[lo], b = sm[(lo + 1) % sm.length];
  const f = a.seg ? clamp((d - a.s) / a.seg, 0, 1) : 0;
  return {
    x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f,
    tx: a.tx, ty: a.ty, nx: -a.ty, ny: a.tx, index: lo,
  };
}

// Nearest centreline distance + arc position, searching a window around the
// kart's last sample so progress stays continuous through hairpins.
function locate(track, kart) {
  const sm = track.samples, n = sm.length;
  let best = kart.sample, bestD = Infinity;
  // Tight window: S-bends pass near themselves, and a wide search can snap
  // progress onto the parallel leg running the other way.
  for (let k = -14; k <= 28; k++) {
    const i = (kart.sample + k + n) % n;
    const dx = kart.x - sm[i].x, dy = kart.y - sm[i].y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  if (bestD > 300 * 300) {
    // Knocked far off the line: re-acquire globally so progress never freezes
    // on a stale sample while the kart drives away from the circuit.
    for (let i = 0; i < n; i++) {
      const dx = kart.x - sm[i].x, dy = kart.y - sm[i].y;
      const d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = i; }
    }
    kart.reacquired = true;
  }
  kart.sample = best;
  const a = sm[best];
  const along = (kart.x - a.x) * a.tx + (kart.y - a.y) * a.ty;
  const lateral = (kart.x - a.x) * -a.ty + (kart.y - a.y) * a.tx;
  return { s: a.s + along, lateral, dist: Math.sqrt(bestD), tx: a.tx, ty: a.ty };
}

// --- race state -----------------------------------------------------------
const ITEM_BOX_FRACTIONS = [0.08, 0.22, 0.37, 0.52, 0.67, 0.82, 0.94];

export function createRace(trackDef, seed = 1, laps = LAPS) {
  const track = buildTrack(trackDef);
  const rng = makeRng(seed);
  const karts = RACERS.map((r, i) => {
    // Player starts at the back of the grid and fights through the pack.
    const slot = i === 0 ? 7 : i - 1;
    const row = Math.floor(slot / 2), col = slot % 2;
    const s = -70 - row * 64;
    const p = pointAt(track, s);
    const lat = col === 0 ? -34 : 34;
    return {
      id: i, racer: r, isPlayer: i === 0,
      x: p.x + p.nx * lat, y: p.y + p.ny * lat,
      heading: Math.atan2(p.ty, p.tx), vx: 0, vy: 0, speed: 0,
      sample: p.index, s, lateral: lat, progress: s, lap: 1,
      place: slot + 1, finished: false, finishTime: 0, bestLap: 0, lapStart: 0,
      surge: 0, drafting: false, boostT: 0, shieldT: 0, spinT: 0, slowT: 0,
      kiteT: 0, item: null, itemDelay: 0, drift: false, offroad: false,
      wake: [], aiOffset: (rng() - 0.5) * 56, aiWander: rng() * TAU,
      wrongWay: false, hitFlash: 0,
    };
  });
  const boxes = [];
  for (const f of ITEM_BOX_FRACTIONS) {
    for (const lat of [-42, 0, 42]) {
      const p = pointAt(track, f * track.length);
      boxes.push({ x: p.x + p.nx * lat, y: p.y + p.ny * lat, s: f * track.length, lat, active: true, respawnT: 0, spin: rng() * TAU });
    }
  }
  return {
    track, karts, boxes, hazards: [], particles: [], floaters: [],
    time: 0, phase: 'countdown', countT: 3.6, laps, rng,
    events: [], playerPlace: 8, winner: null,
  };
}

function grantItem(state, kart) {
  // Rubber-banding by position: leaders get defence, tail gets speed.
  const pool = kart.place <= 2
    ? ['ink', 'bubble', 'gull', 'cell']
    : kart.place <= 5
      ? ['cell', 'bubble', 'ink', 'anchor', 'gull']
      : ['kite', 'cell', 'anchor', 'cell', 'kite'];
  kart.item = pool[Math.floor(state.rng() * pool.length)];
  kart.itemDelay = 0.7 + state.rng() * 2.2;
}

function burst(state, x, y, colour, count, speed = 130) {
  for (let i = 0; i < count; i++) {
    const a = state.rng() * TAU, v = speed * (0.3 + state.rng());
    state.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      life: 0.45 + state.rng() * 0.5, maxLife: 0.95, colour, size: 2 + state.rng() * 4,
    });
  }
}

function floater(state, x, y, text, colour) {
  state.floaters.push({ x, y, text, colour, life: 1.15 });
}

export function releaseSurge(state, kart) {
  if (kart.surge < 40 || kart.spinT > 0) return false;
  const power = kart.surge / 100;
  kart.boostT = Math.max(kart.boostT, 0.7 + power * 1.5);
  kart.surge = 0;
  burst(state, kart.x, kart.y, '#7bf1ff', 22, 190);
  if (kart.isPlayer) floater(state, kart.x, kart.y - 34, power > 0.95 ? 'WAKEBREAK!' : 'SURGE!', '#7bf1ff');
  state.events.push({ type: 'surge', kart: kart.id, power });
  if (power > 0.95) {
    // Full meter: the wave breaks sideways into the kart ahead.
    let ahead = null, bestGap = 190;
    for (const other of state.karts) {
      if (other === kart || other.finished) continue;
      const gap = other.progress - kart.progress;
      if (gap > 0 && gap < bestGap) { bestGap = gap; ahead = other; }
    }
    if (ahead && ahead.shieldT <= 0) {
      const side = ahead.lateral >= kart.lateral ? 1 : -1;
      ahead.vx += -Math.sin(ahead.heading) * 150 * side;
      ahead.vy += Math.cos(ahead.heading) * 150 * side;
      ahead.slowT = Math.max(ahead.slowT, 0.55);
      burst(state, ahead.x, ahead.y, '#caf0f8', 16, 160);
      floater(state, ahead.x, ahead.y - 34, 'WAVE!', '#caf0f8');
    }
  }
  return true;
}

export function useItem(state, kart) {
  if (!kart.item || kart.spinT > 0 || state.phase !== 'race') return false;
  const id = kart.item;
  kart.item = null;
  const back = { x: kart.x - Math.cos(kart.heading) * 34, y: kart.y - Math.sin(kart.heading) * 34 };
  if (id === 'cell') { kart.boostT = Math.max(kart.boostT, 1.25); burst(state, kart.x, kart.y, '#ffd23f', 14); }
  if (id === 'kite') { kart.kiteT = 3.2; kart.boostT = Math.max(kart.boostT, 2.6); burst(state, kart.x, kart.y, '#ff8fab', 18); }
  if (id === 'bubble') { kart.shieldT = 7; }
  if (id === 'ink' || id === 'gull') {
    state.hazards.push({ kind: id, x: back.x, y: back.y, owner: kart.id, armT: 0.9, life: 26, spin: state.rng() * TAU });
  }
  if (id === 'anchor') {
    let ahead = null, bestGap = 620;
    for (const other of state.karts) {
      if (other === kart || other.finished) continue;
      const gap = other.progress - kart.progress;
      if (gap > 0 && gap < bestGap) { bestGap = gap; ahead = other; }
    }
    if (ahead) {
      if (ahead.shieldT > 0) { ahead.shieldT = 0; floater(state, ahead.x, ahead.y - 34, 'BLOCKED', '#ffffff'); }
      else { ahead.slowT = Math.max(ahead.slowT, 1.7); floater(state, ahead.x, ahead.y - 34, 'ANCHORED!', '#ffd6a5'); }
      burst(state, ahead.x, ahead.y, '#ffd6a5', 12);
    }
  }
  const def = ITEMS.find((i) => i.id === id);
  if (kart.isPlayer && def) floater(state, kart.x, kart.y - 38, def.name.toUpperCase(), '#ffffff');
  state.events.push({ type: 'item', kart: kart.id, item: id });
  return true;
}

function hitKart(state, kart, kind) {
  if (kart.shieldT > 0) {
    kart.shieldT = 0;
    floater(state, kart.x, kart.y - 34, 'BLOCKED', '#ffffff');
    burst(state, kart.x, kart.y, '#caf0f8', 12);
    return;
  }
  kart.spinT = kind === 'gull' ? 1.15 : 0.95;
  kart.surge = Math.max(0, kart.surge - 35);
  burst(state, kart.x, kart.y, kind === 'gull' ? '#ffffff' : '#22223b', 16, 150);
  floater(state, kart.x, kart.y - 34, kind === 'gull' ? 'GULL ATTACK!' : 'SPUN OUT!', '#ff8fab');
  state.events.push({ type: 'hit', kart: kart.id, kind });
}

// --- AI -------------------------------------------------------------------
export function aiInput(state, kart, dt) {
  const track = state.track;
  kart.aiWander += dt * 0.35;
  // Recovery: after a spin the kart may face backwards; pure pursuit would
  // orbit its retreating target forever, so brake and turn back to the tangent.
  const here = pointAt(track, kart.progress);
  const facing = Math.cos(kart.heading) * here.tx + Math.sin(kart.heading) * here.ty;
  // Stuck detection: barely moving outside a spin means wedged or orbiting;
  // reverse out with opposite lock, then drive on.
  if (Math.abs(kart.speed) < 28 && kart.spinT <= 0 && state.time > 2) kart.stuckT = (kart.stuckT || 0) + dt;
  else kart.stuckT = 0;
  if (kart.stuckT > 1.1) kart.reverseT = 0.85;
  if (kart.reverseT > 0) {
    kart.reverseT -= dt;
    kart.stuckT = 0;
    const diff = wrapAngle(Math.atan2(here.ty, here.tx) - kart.heading);
    return {
      steer: clamp(-diff * 2.2, -1, 1), throttle: 0, brake: 1,
      drift: false, item: false, surge: false,
    };
  }
  if (facing < -0.2 && kart.spinT <= 0 && Math.abs(kart.lateral) < track.width) {
    const diff = wrapAngle(Math.atan2(here.ty, here.tx) - kart.heading);
    return {
      steer: clamp(diff * 2.2, -1, 1),
      throttle: kart.speed > 150 ? 0 : 0.85,
      brake: kart.speed > 150 ? 1 : 0,
      drift: false, item: false, surge: false,
    };
  }
  const offLine = Math.abs(kart.lateral) > track.width / 2 + 30;
  const look = offLine ? 110 : 95 + kart.speed * 0.34;
  const targetS = kart.progress + look;
  const p = pointAt(track, targetS);
  // Draft on purpose: tuck in behind the kart ahead when close.
  let latTarget = kart.aiOffset + Math.sin(kart.aiWander) * 22;
  let ahead = null, bestGap = 150;
  for (const other of state.karts) {
    if (other === kart) continue;
    const gap = other.progress - kart.progress;
    if (gap > 12 && gap < bestGap) { bestGap = gap; ahead = other; }
  }
  if (ahead && kart.surge < 92) latTarget = ahead.lateral;
  // Dodge dropped hazards sitting on the racing line.
  for (const hz of state.hazards) {
    if (hz.owner === kart.id || hz.armT > 0) continue;
    const dx = hz.x - kart.x, dy = hz.y - kart.y;
    const aheadDist = dx * Math.cos(kart.heading) + dy * Math.sin(kart.heading);
    const sideDist = -dx * Math.sin(kart.heading) + dy * Math.cos(kart.heading);
    if (aheadDist > 20 && aheadDist < 210 && Math.abs(sideDist) < 52) {
      latTarget += sideDist >= 0 ? -78 : 78;
    }
  }
  const tx = p.x + p.nx * clamp(latTarget, -track.width / 2 + 26, track.width / 2 - 26);
  const ty = p.y + p.ny * clamp(latTarget, -track.width / 2 + 26, track.width / 2 - 26);
  const desired = Math.atan2(ty - kart.y, tx - kart.x);
  const diff = wrapAngle(desired - kart.heading);
  // Brake for curvature: allowed speed at each sample ahead is yaw-rate /
  // curvature; approaching samples allow braking distance on top.
  let cornerSpeed = 470;
  const sm = track.samples, n = sm.length;
  const stepLen = track.length / n;
  for (let k = 4; k < 130; k += 4) {
    const sample = sm[(kart.sample + k) % n];
    const allowed = 2.05 / Math.max(sample.kappa, 0.0001) + k * stepLen * 0.85;
    if (allowed < cornerSpeed) cornerSpeed = allowed;
  }
  cornerSpeed = clamp(cornerSpeed, 120, 470);
  const input = {
    steer: clamp(diff * 2.6, -1, 1),
    throttle: Math.abs(diff) > 0.95 ? 0.1 : (kart.speed < cornerSpeed ? 1 : 0.15),
    brake: kart.speed > cornerSpeed + 35 ? 1 : 0,
    drift: Math.abs(diff) > 0.62 && kart.speed > 240,
    item: false, surge: false,
  };
  if (kart.item) {
    kart.itemDelay -= dt;
    if (kart.itemDelay <= 0) input.item = true;
  }
  if (kart.surge >= 96 || (kart.surge >= 62 && ahead && bestGap < 60)) input.surge = true;
  return input;
}

// --- main step ------------------------------------------------------------
const BASE_TOP = 438;

export function stepRace(state, inputs, dt) {
  state.events.length = 0;
  if (state.phase === 'countdown') {
    state.countT -= dt;
    if (state.countT <= 0) { state.phase = 'race'; state.events.push({ type: 'go' }); }
    return state;
  }
  if (state.phase === 'done') return state;
  state.time += dt;
  const track = state.track;
  const leader = Math.max(...state.karts.map((k) => k.progress));

  for (const kart of state.karts) {
    const input = inputs[kart.id] || { steer: 0, throttle: 0, brake: 0 };
    const loc = locate(track, kart);
    // Unwrap arc position into continuous progress.
    let delta = loc.s - kart.s;
    if (delta < -track.length / 2) delta += track.length;
    if (delta > track.length / 2) delta -= track.length;
    kart.progress += kart.reacquired ? delta : clamp(delta, -22, 22);
    kart.reacquired = false;
    kart.s = loc.s;
    kart.lateral = loc.lateral;
    kart.offroad = Math.abs(loc.lateral) > track.width / 2;
    kart.wrongWay = (Math.cos(kart.heading) * loc.tx + Math.sin(kart.heading) * loc.ty) < -0.35 && kart.speed > 60;
    // Lakitu rule: long off-track or wrong-way runs respawn on the centreline
    // (the player can also press R). Keeps every kart in the race.
    kart.offT = Math.abs(loc.lateral) > 340 ? (kart.offT || 0) + dt : 0;
    kart.wrongT = kart.wrongWay ? (kart.wrongT || 0) + dt : 0;
    if ((kart.offT > 2.5 || kart.wrongT > 4) && !kart.finished) {
      const p = pointAt(track, kart.s);
      kart.x = p.x; kart.y = p.y;
      kart.heading = Math.atan2(p.ty, p.tx);
      kart.vx = p.tx * 130; kart.vy = p.ty * 130;
      kart.sample = p.index; kart.surge = Math.floor(kart.surge / 2);
      kart.offT = 0; kart.wrongT = 0; kart.spinT = 0;
      burst(state, kart.x, kart.y, '#ffffff', 14, 120);
      if (kart.isPlayer) floater(state, kart.x, kart.y - 36, 'BACK ON TRACK', '#ffffff');
      state.events.push({ type: 'respawn', kart: kart.id });
    }

    const newLap = clamp(Math.floor(kart.progress / track.length) + 1, 1, state.laps + 1);
    if (newLap > kart.lap && !kart.finished) {
      const lapTime = state.time - kart.lapStart;
      if (kart.lap >= 1 && lapTime > 5) kart.bestLap = kart.bestLap ? Math.min(kart.bestLap, lapTime) : lapTime;
      kart.lapStart = state.time;
      kart.lap = newLap;
      if (kart.isPlayer) state.events.push({ type: 'lap', lap: newLap });
    }
    if (!kart.finished && kart.progress >= state.laps * track.length) {
      kart.finished = true;
      kart.finishTime = state.time;
      if (!state.winner) state.winner = kart;
      state.events.push({ type: 'finish', kart: kart.id });
      burst(state, kart.x, kart.y, kart.racer.body, 30, 220);
    }

    // Timers.
    kart.boostT = Math.max(0, kart.boostT - dt);
    kart.shieldT = Math.max(0, kart.shieldT - dt);
    kart.spinT = Math.max(0, kart.spinT - dt);
    kart.slowT = Math.max(0, kart.slowT - dt);
    kart.kiteT = Math.max(0, kart.kiteT - dt);
    kart.hitFlash = Math.max(0, kart.hitFlash - dt);

    // Drafting: inside a rival's wake cone charges surge.
    kart.drafting = false;
    if (!kart.finished && kart.speed > 150) {
      for (const other of state.karts) {
        if (other === kart) continue;
        const gap = other.progress - kart.progress;
        if (gap > 26 && gap < 165 && Math.abs(other.lateral - kart.lateral) < 40) {
          kart.drafting = true;
          break;
        }
      }
    }
    if (kart.drafting) {
      kart.surge = Math.min(100, kart.surge + 34 * dt);
      if (kart.surge >= 100) releaseSurge(state, kart);
    }
    if (input.surge) releaseSurge(state, kart);
    if (input.item) useItem(state, kart);

    // Driving model: velocity vector with grip; drift loosens the rear.
    const fx = Math.cos(kart.heading), fy = Math.sin(kart.heading);
    let fwd = kart.vx * fx + kart.vy * fy;
    let latV = -kart.vx * fy + kart.vy * fx;
    kart.drift = !!input.drift && fwd > 170 && kart.spinT <= 0;
    const rubber = kart.isPlayer ? 1 : clamp(1 + (leader - kart.progress) / 14000, 0.97, 1.045);
    let top = BASE_TOP * kart.racer.skill * rubber;
    if (kart.boostT > 0) top += 190;
    if (kart.kiteT > 0) top += 60;
    if (kart.offroad) top *= 0.52;
    if (kart.slowT > 0) top *= 0.45;
    if (kart.spinT > 0) {
      kart.heading += dt * 9;
      fwd *= Math.max(0, 1 - dt * 2.6);
    } else {
      const steerAuthority = clamp(Math.abs(fwd) / 190, 0.28, 1) * (kart.drift ? 3.45 : 2.6);
      kart.heading += input.steer * steerAuthority * dt * (fwd < 0 ? -1 : 1);
      if (input.throttle > 0) fwd += (kart.boostT > 0 ? 560 : 385) * input.throttle * dt;
      if (input.brake > 0) fwd -= (fwd > 30 ? 620 : 260) * input.brake * dt;
    }
    fwd -= fwd * (kart.offroad ? 0.85 : 0.32) * dt;
    if (fwd > top) fwd = Math.max(top, fwd - 420 * dt);
    fwd = clamp(fwd, -130, top + 220);
    const grip = kart.drift ? 2.1 : (kart.kiteT > 0 ? 11 : 8.5);
    latV *= Math.max(0, 1 - grip * dt);
    const nfx = Math.cos(kart.heading), nfy = Math.sin(kart.heading);
    kart.vx = nfx * fwd - nfy * latV;
    kart.vy = nfy * fwd + nfx * latV;
    kart.x += kart.vx * dt;
    kart.y += kart.vy * dt;
    kart.speed = fwd;
    if (kart.drift && state.rng() < 0.75) {
      state.particles.push({
        x: kart.x - nfx * 16, y: kart.y - nfy * 16,
        vx: -kart.vx * 0.12 + (state.rng() - 0.5) * 60, vy: -kart.vy * 0.12 + (state.rng() - 0.5) * 60,
        life: 0.4, maxLife: 0.4, colour: '#e9ecef', size: 3 + state.rng() * 4,
      });
    }
    // Wake ribbon trail.
    kart.wake.unshift({ x: kart.x - nfx * 20, y: kart.y - nfy * 20, a: kart.heading });
    if (kart.wake.length > 46) kart.wake.pop();

    // Item boxes.
    if (!kart.item && !kart.finished) {
      for (const box of state.boxes) {
        if (!box.active) continue;
        const dx = kart.x - box.x, dy = kart.y - box.y;
        if (dx * dx + dy * dy < 34 * 34) {
          box.active = false; box.respawnT = 6;
          grantItem(state, kart);
          if (kart.isPlayer) state.events.push({ type: 'pickup', item: kart.item });
          break;
        }
      }
    }
  }

  // Kart-vs-kart soft collision.
  for (let i = 0; i < state.karts.length; i++) {
    for (let j = i + 1; j < state.karts.length; j++) {
      const a = state.karts[i], b = state.karts[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 > 1 && d2 < 38 * 38) {
        const d = Math.sqrt(d2), push = (38 - d) / 2;
        const ux = dx / d, uy = dy / d;
        a.x -= ux * push; a.y -= uy * push;
        b.x += ux * push; b.y += uy * push;
        a.vx -= ux * 26; a.vy -= uy * 26;
        b.vx += ux * 26; b.vy += uy * 26;
      }
    }
  }

  // Hazards.
  for (const hz of state.hazards) {
    hz.armT -= dt; hz.life -= dt;
    if (hz.armT > 0) continue;
    for (const kart of state.karts) {
      if (kart.id === hz.owner || kart.finished || kart.spinT > 0) continue;
      const dx = kart.x - hz.x, dy = kart.y - hz.y;
      const r = hz.kind === 'gull' ? 40 : 34;
      if (dx * dx + dy * dy < r * r) {
        hitKart(state, kart, hz.kind);
        hz.life = 0;
        break;
      }
    }
  }
  state.hazards = state.hazards.filter((h) => h.life > 0);
  for (const box of state.boxes) {
    if (!box.active) { box.respawnT -= dt; if (box.respawnT <= 0) box.active = true; }
    box.spin += dt * 2.4;
  }
  for (const p of state.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; }
  state.particles = state.particles.filter((p) => p.life > 0);
  for (const f of state.floaters) { f.y -= 34 * dt; f.life -= dt; }
  state.floaters = state.floaters.filter((f) => f.life > 0);

  // Places: finished first by time, then by progress.
  const ranked = [...state.karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  ranked.forEach((kart, i) => { kart.place = i + 1; });
  state.playerPlace = state.karts[0].place;

  if (state.karts[0].finished && state.phase === 'race') {
    state.phase = 'playerDone';
    state.doneT = 2.4;
  }
  if (state.phase === 'playerDone') {
    state.doneT -= dt;
    if (state.doneT <= 0) state.phase = 'done';
  }
  return state;
}

export function standings(state) {
  return [...state.karts].sort((a, b) => a.place - b.place);
}

export function formatTime(sec) {
  if (sec === null || sec === undefined || sec < 0) return '--:--.-';
  const m = Math.floor(sec / 60), s = sec - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}
