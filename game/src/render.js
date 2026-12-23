// WAKEBREAKER GP — canvas rendering. Poster-first: every screen is composed
// so a screenshot shows the mechanic (wake ribbons + surge meter), the field
// (position tower, minimap) and the stakes (lap, cup points) at a glance.

import { CUPS, ITEMS, LAPS, CUP_POINTS } from './data.js';
import { buildTrack, pointAt, standings, formatTime } from './engine.js';

export const W = 1280, H = 720;
const FONT = '"Avenir Next", "Segoe UI", system-ui, sans-serif';

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h, fill = 'rgba(13,20,38,0.82)') {
  ctx.fillStyle = fill;
  rr(ctx, x, y, w, h, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function text(ctx, str, x, y, size, colour = '#ffffff', align = 'left', weight = 700, italic = false) {
  ctx.fillStyle = colour;
  ctx.font = `${italic ? 'italic ' : ''}${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

function hash(n) {
  let x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

// Scenery is placed once per track, deterministically, clear of the road.
const decoCache = new Map();
function scenery(track) {
  const key = track.def.name;
  if (decoCache.has(key)) return decoCache.get(key);
  const items = [];
  const sm = track.samples;
  for (let i = 0; i < sm.length; i += 14) {
    for (const side of [-1, 1]) {
      const r = hash(i * 3 + side * 17 + key.length);
      if (r < 0.42) continue;
      const lat = side * (track.width / 2 + 46 + r * 190);
      const x = sm[i].x + -sm[i].ty * lat;
      const y = sm[i].y + sm[i].tx * lat;
      let clear = true;
      for (let j = 0; j < sm.length; j += 24) {
        const dx = x - sm[j].x, dy = y - sm[j].y;
        if (dx * dx + dy * dy < (track.width / 2 + 26) ** 2) { clear = false; break; }
      }
      if (clear) items.push({ x, y, r: 12 + r * 20, seed: i + side });
    }
  }
  decoCache.set(key, items);
  return items;
}

function drawDeco(ctx, kind, item, theme) {
  const { x, y, r } = item;
  ctx.save();
  ctx.translate(x, y);
  if (kind === 'pine') {
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath(); ctx.ellipse(4, r * 0.7, r, r * 0.4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2d6a4f';
    for (let i = 0; i < 3; i++) {
      const w = r * (1 - i * 0.24), yy = r * 0.75 - i * r * 0.55;
      ctx.beginPath();
      ctx.moveTo(-w, yy); ctx.lineTo(w, yy); ctx.lineTo(0, yy - r * 0.95);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath(); ctx.arc(0, -r * 1.15, r * 0.18, 0, Math.PI * 2); ctx.fill();
  } else if (kind === 'cactus') {
    ctx.strokeStyle = '#40916c'; ctx.lineWidth = r * 0.42; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, r); ctx.lineTo(0, -r); ctx.stroke();
    ctx.lineWidth = r * 0.3;
    ctx.beginPath(); ctx.moveTo(0, -r * 0.2); ctx.lineTo(r * 0.7, -r * 0.2); ctx.lineTo(r * 0.7, -r * 0.75); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, r * 0.25); ctx.lineTo(-r * 0.65, r * 0.25); ctx.lineTo(-r * 0.65, -r * 0.35); ctx.stroke();
  } else if (kind === 'lantern') {
    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, r * 2.1);
    glow.addColorStop(0, 'rgba(255,209,102,0.55)');
    glow.addColorStop(1, 'rgba(255,209,102,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(0, 0, r * 2.1, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd166';
    ctx.beginPath(); ctx.ellipse(0, 0, r * 0.52, r * 0.72, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#9d4edd'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(0, 0, r * 0.52, r * 0.72, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#5a189a';
    ctx.fillRect(-r * 0.3, -r * 0.92, r * 0.6, r * 0.2);
  } else if (kind === 'crate') {
    ctx.rotate(hash(item.seed) * 0.8 - 0.4);
    ctx.fillStyle = '#a98467';
    ctx.fillRect(-r * 0.7, -r * 0.7, r * 1.4, r * 1.4);
    ctx.strokeStyle = '#6f5539'; ctx.lineWidth = 3;
    ctx.strokeRect(-r * 0.7, -r * 0.7, r * 1.4, r * 1.4);
    ctx.beginPath();
    ctx.moveTo(-r * 0.7, -r * 0.7); ctx.lineTo(r * 0.7, r * 0.7);
    ctx.moveTo(r * 0.7, -r * 0.7); ctx.lineTo(-r * 0.7, r * 0.7);
    ctx.stroke();
  } else if (kind === 'rock') {
    ctx.fillStyle = '#8d8577';
    ctx.beginPath();
    ctx.moveTo(-r, r * 0.6); ctx.lineTo(-r * 0.4, -r * 0.7); ctx.lineTo(r * 0.5, -r * 0.45);
    ctx.lineTo(r, r * 0.6); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,151,112,0.5)';
    ctx.beginPath(); ctx.arc(r * 0.15, -r * 0.1, r * 0.2, 0, Math.PI * 2); ctx.fill();
  } else { // reed
    ctx.strokeStyle = '#386641'; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(i * r * 0.32, r * 0.8);
      ctx.quadraticCurveTo(i * r * 0.4, 0, i * r * 0.55, -r);
      ctx.stroke();
    }
    ctx.fillStyle = '#6a4c2f';
    ctx.beginPath(); ctx.ellipse(r * 0.2, -r * 0.85, 4, 10, 0.2, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawKart(ctx, kart, time) {
  const { x, y } = kart;
  ctx.save();
  ctx.translate(x, y);
  // Wake ribbon first (under the kart, over the road).
  ctx.restore();
  if (kart.wake.length > 2) {
    for (let i = kart.wake.length - 1; i > 0; i--) {
      const a = kart.wake[i], b = kart.wake[i - 1];
      const f = 1 - i / kart.wake.length;
      ctx.strokeStyle = kart.drafting || kart.boostT > 0
        ? `rgba(123,241,255,${0.10 + f * 0.5})`
        : `rgba(202,240,248,${f * 0.34})`;
      ctx.lineWidth = 3 + f * 15;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(kart.heading);
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath(); ctx.ellipse(3, 6, 26, 15, 0, 0, Math.PI * 2); ctx.fill();
  // Boost flame.
  if (kart.boostT > 0) {
    const fl = 26 + Math.sin(time * 40 + kart.id) * 8;
    const grad = ctx.createLinearGradient(-20, 0, -20 - fl, 0);
    grad.addColorStop(0, 'rgba(123,241,255,0.95)');
    grad.addColorStop(0.5, 'rgba(255,209,102,0.8)');
    grad.addColorStop(1, 'rgba(255,107,53,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-19, -8); ctx.lineTo(-20 - fl, 0); ctx.lineTo(-19, 8);
    ctx.closePath(); ctx.fill();
  }
  // Wheels.
  ctx.fillStyle = '#191923';
  for (const [wx, wy] of [[13, -15], [13, 15], [-14, -16], [-14, 16]]) {
    rr(ctx, wx - 7, wy - 5, 14, 10, 4); ctx.fill();
  }
  // Body + nose + spoiler.
  ctx.fillStyle = kart.racer.body;
  rr(ctx, -21, -14, 44, 28, 11); ctx.fill();
  ctx.fillStyle = kart.racer.trim;
  rr(ctx, 8, -9, 16, 18, 7); ctx.fill();
  rr(ctx, -25, -16, 8, 32, 3); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  rr(ctx, -6, -11, 18, 5, 2.5); ctx.fill();
  // Driver helmet.
  ctx.fillStyle = kart.racer.trim;
  ctx.beginPath(); ctx.arc(-4, 0, 9.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#caf0f8';
  ctx.beginPath(); ctx.arc(0, 0, 6.5, -0.9, 0.9); ctx.fill();
  // Kite.
  if (kart.kiteT > 0) {
    ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(-18, 0); ctx.lineTo(-58, -34); ctx.stroke();
    ctx.fillStyle = '#ff8fab';
    ctx.beginPath();
    ctx.moveTo(-58, -52); ctx.lineTo(-40, -34); ctx.lineTo(-58, -16); ctx.lineTo(-76, -34);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  // Shield bubble.
  if (kart.shieldT > 0) {
    ctx.strokeStyle = 'rgba(123,241,255,0.9)';
    ctx.fillStyle = 'rgba(123,241,255,0.16)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(x, y, 34 + Math.sin(time * 6 + kart.id) * 2, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  }
  // Name tag + player marker.
  if (!kart.isPlayer) {
    text(ctx, kart.racer.name, x, y - 34, 12, 'rgba(255,255,255,0.92)', 'center', 800);
  } else {
    ctx.fillStyle = '#ffd23f';
    const bob = Math.sin(time * 5) * 3;
    ctx.beginPath();
    ctx.moveTo(x - 9, y - 46 + bob); ctx.lineTo(x + 9, y - 46 + bob); ctx.lineTo(x, y - 34 + bob);
    ctx.closePath(); ctx.fill();
    text(ctx, 'YOU', x, y - 58 + bob, 13, '#ffd23f', 'center', 900);
  }
}

function drawTrackWorld(ctx, state, cam, time) {
  const track = state.track, theme = track.def.theme;
  ctx.fillStyle = theme.ground;
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.translate(W / 2 - cam.x, H / 2 - cam.y);
  // Ground speckle on a world grid.
  ctx.fillStyle = theme.speckle;
  ctx.globalAlpha = 0.45;
  const gx = Math.floor((cam.x - W / 2) / 90) * 90;
  const gy = Math.floor((cam.y - H / 2) / 90) * 90;
  for (let x = gx; x < cam.x + W / 2 + 90; x += 90) {
    for (let y = gy; y < cam.y + H / 2 + 90; y += 90) {
      const r = hash(x * 0.13 + y * 0.71);
      ctx.beginPath();
      ctx.ellipse(x + r * 60, y + hash(y + x) * 60, 9 + r * 13, 5 + r * 7, r * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  for (const item of scenery(track)) {
    if (Math.abs(item.x - cam.x) < W / 2 + 90 && Math.abs(item.y - cam.y) < H / 2 + 90) {
      drawDeco(ctx, theme.deco, item, theme);
    }
  }
  // Road: kerbs, edge, asphalt, centre dashes.
  const path = () => {
    ctx.beginPath();
    track.samples.forEach((s, i) => (i === 0 ? ctx.moveTo(s.x, s.y) : ctx.lineTo(s.x, s.y)));
    ctx.closePath();
  };
  ctx.lineJoin = 'round';
  ctx.setLineDash([30, 30]);
  ctx.strokeStyle = theme.kerbA; ctx.lineWidth = track.width + 18; path(); ctx.stroke();
  ctx.lineDashOffset = 30;
  ctx.strokeStyle = theme.kerbB; path(); ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineDashOffset = 0;
  ctx.strokeStyle = theme.roadEdge; ctx.lineWidth = track.width + 7; path(); ctx.stroke();
  ctx.strokeStyle = theme.road; ctx.lineWidth = track.width; path(); ctx.stroke();
  ctx.setLineDash([34, 44]);
  ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 4; path(); ctx.stroke();
  ctx.setLineDash([]);
  // Start line checkers.
  const sp = pointAt(track, 0);
  ctx.save();
  ctx.translate(sp.x, sp.y);
  ctx.rotate(Math.atan2(sp.ty, sp.tx));
  const cols = 8, cell = track.width / cols;
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < 2; j++) {
      ctx.fillStyle = (i + j) % 2 ? '#14141f' : '#ffffff';
      ctx.fillRect(-cell / 2 + j * cell * 0.9, -track.width / 2 + i * cell, cell * 0.9, cell);
    }
  }
  ctx.restore();
  // Item boxes.
  for (const box of state.boxes) {
    if (!box.active) continue;
    ctx.save();
    ctx.translate(box.x, box.y + Math.sin(time * 3 + box.spin) * 3);
    ctx.rotate(Math.sin(box.spin) * 0.35);
    const grad = ctx.createLinearGradient(-16, -16, 16, 16);
    grad.addColorStop(0, '#ffd166'); grad.addColorStop(1, '#ff8fab');
    ctx.fillStyle = grad;
    rr(ctx, -16, -16, 32, 32, 8); ctx.fill();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5; ctx.stroke();
    text(ctx, '?', 0, 1, 24, '#3a0ca3', 'center', 900);
    ctx.restore();
  }
  // Hazards.
  for (const hz of state.hazards) {
    ctx.save();
    ctx.translate(hz.x, hz.y);
    if (hz.kind === 'ink') {
      ctx.fillStyle = 'rgba(20,16,48,0.88)';
      ctx.beginPath(); ctx.ellipse(0, 0, 30, 22, hz.spin, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(123,241,255,0.35)';
      ctx.beginPath(); ctx.ellipse(-8, -6, 11, 6, hz.spin, 0, Math.PI * 2); ctx.fill();
    } else {
      const flap = Math.sin(time * 14 + hz.spin) * 9;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.ellipse(0, 0, 17, 12, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(-16, -8 - flap * 0.4, 15, 6, -0.6, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(16, -8 - flap * 0.4, 15, 6, 0.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffb703';
      ctx.beginPath(); ctx.moveTo(14, -2); ctx.lineTo(27, 1); ctx.lineTo(14, 5); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#14141f';
      ctx.beginPath(); ctx.arc(9, -4, 2.6, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
  // Karts sorted so lower ones overlap naturally.
  for (const kart of [...state.karts].sort((a, b) => a.y - b.y)) drawKart(ctx, kart, time);
  // Particles + floaters.
  for (const p of state.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.colour;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const f of state.floaters) {
    ctx.globalAlpha = Math.min(1, f.life * 1.6);
    text(ctx, f.text, f.x, f.y, 21, f.colour, 'center', 900, true);
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

function ordinal(n) {
  return ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'][n - 1] || `${n}th`;
}

function drawMinimap(ctx, state, x, y, w, h) {
  const track = state.track;
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  for (const s of track.samples) {
    minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x);
    minY = Math.min(minY, s.y); maxY = Math.max(maxY, s.y);
  }
  const scale = Math.min(w / (maxX - minX), h / (maxY - minY));
  const ox = x + (w - (maxX - minX) * scale) / 2, oy = y + (h - (maxY - minY) * scale) / 2;
  const px = (s) => ox + (s.x - minX) * scale, py = (s) => oy + (s.y - minY) * scale;
  ctx.beginPath();
  track.samples.forEach((s, i) => (i === 0 ? ctx.moveTo(px(s), py(s)) : ctx.lineTo(px(s), py(s))));
  ctx.closePath();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 5; ctx.lineJoin = 'round'; ctx.stroke();
  ctx.strokeStyle = 'rgba(20,30,60,0.9)';
  ctx.lineWidth = 2.4; ctx.stroke();
  for (const kart of state.karts) {
    ctx.fillStyle = kart.racer.body;
    ctx.strokeStyle = kart.isPlayer ? '#ffffff' : 'rgba(0,0,0,0.5)';
    ctx.lineWidth = kart.isPlayer ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.arc(ox + (kart.x - minX) * scale, oy + (kart.y - minY) * scale, kart.isPlayer ? 6 : 4.4, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  }
}

export function drawRace(ctx, state, ui) {
  const player = state.karts[0];
  const look = 90;
  const cam = {
    x: player.x + Math.cos(player.heading) * look * Math.min(1, Math.abs(player.speed) / 420),
    y: player.y + Math.sin(player.heading) * look * Math.min(1, Math.abs(player.speed) / 420),
  };
  drawTrackWorld(ctx, state, cam, ui.time);

  // Top-left: place + lap.
  panel(ctx, 18, 16, 218, 104);
  text(ctx, ordinal(player.place), 36, 56, 54, player.place === 1 ? '#ffd23f' : '#ffffff', 'left', 900, true);
  text(ctx, `of 8`, 150, 66, 20, 'rgba(255,255,255,0.75)', 'left', 700);
  text(ctx, `LAP ${Math.min(player.lap, LAPS)}/${LAPS}`, 36, 100, 21, '#7bf1ff', 'left', 900);
  // Top-centre: track + clock.
  panel(ctx, W / 2 - 190, 16, 380, 58);
  text(ctx, `${state.track.def.cup} · ${state.track.def.name}`, W / 2, 34, 17, '#ffffff', 'center', 800);
  text(ctx, formatTime(state.time), W / 2, 58, 19, '#ffd166', 'center', 900);
  // Right: position tower.
  panel(ctx, W - 216, 16, 198, 8 * 31 + 16);
  standings(state).forEach((kart, i) => {
    const y = 40 + i * 31;
    if (kart.isPlayer) {
      ctx.fillStyle = 'rgba(255,210,63,0.24)';
      rr(ctx, W - 208, y - 14, 182, 28, 8); ctx.fill();
    }
    text(ctx, `${i + 1}`, W - 196, y, 17, '#ffffff', 'left', 900);
    ctx.fillStyle = kart.racer.body;
    rr(ctx, W - 172, y - 8, 22, 16, 4); ctx.fill();
    text(ctx, kart.racer.name, W - 142, y, 15, kart.isPlayer ? '#ffd23f' : '#ffffff', 'left', 800);
    const gap = state.phase === 'countdown' ? '—'
      : kart.finished ? formatTime(kart.finishTime)
      : i === 0 ? '—' : `+${Math.max(0, (standings(state)[0].progress - kart.progress) / 400).toFixed(1)}`;
    text(ctx, gap, W - 34, y, 13, 'rgba(255,255,255,0.72)', 'right', 700);
  });
  // Bottom-left: surge meter (the mechanic, always readable).
  panel(ctx, 18, H - 118, 330, 100);
  text(ctx, 'WAKE SURGE', 36, H - 92, 16, '#7bf1ff', 'left', 900);
  text(ctx, player.drafting ? 'DRAFTING! CHARGING…' : player.surge >= 40 ? 'SHIFT = SLINGSHOT' : 'RIDE A WAKE TO CHARGE',
    330, H - 92, 13, player.drafting ? '#ffd23f' : 'rgba(255,255,255,0.75)', 'right', 800);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  rr(ctx, 36, H - 76, 294, 22, 11); ctx.fill();
  const grad = ctx.createLinearGradient(36, 0, 330, 0);
  grad.addColorStop(0, '#118ab2'); grad.addColorStop(0.55, '#7bf1ff'); grad.addColorStop(1, '#ffd23f');
  ctx.fillStyle = grad;
  if (player.surge > 1) { rr(ctx, 36, H - 76, 294 * player.surge / 100, 22, 11); ctx.fill(); }
  ctx.strokeStyle = 'rgba(255,255,255,0.65)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(36 + 294 * 0.4, H - 78); ctx.lineTo(36 + 294 * 0.4, H - 52); ctx.stroke();
  text(ctx, `${Math.floor(player.surge)}%`, 183, H - 38, 17, '#ffffff', 'center', 900);
  // Bottom-right: item slot + speed.
  panel(ctx, W - 252, H - 118, 234, 100);
  const item = ITEMS.find((i) => i.id === player.item);
  ctx.fillStyle = item ? 'rgba(255,209,102,0.25)' : 'rgba(255,255,255,0.08)';
  rr(ctx, W - 234, H - 100, 64, 64, 12); ctx.fill();
  ctx.strokeStyle = item ? '#ffd166' : 'rgba(255,255,255,0.3)'; ctx.lineWidth = 2.5; ctx.stroke();
  text(ctx, item ? item.icon : '·', W - 202, H - 66, 36, '#ffffff', 'center', 900);
  text(ctx, item ? item.name : 'No item', W - 158, H - 86, 16, '#ffffff', 'left', 800);
  text(ctx, item ? `${item.blurb} · E` : 'Hit a ? box', W - 158, H - 62, 12.5, 'rgba(255,255,255,0.72)', 'left', 700);
  text(ctx, `${Math.round(Math.abs(player.speed) * 0.36)} km/h`, W - 36, H - 34, 17, '#ffd166', 'right', 900);
  // Minimap bottom-centre.
  panel(ctx, W / 2 - 118, H - 148, 236, 130);
  drawMinimap(ctx, state, W / 2 - 108, H - 140, 216, 114);

  // Countdown lights.
  if (state.phase === 'countdown') {
    const lit = state.countT > 2.4 ? 1 : state.countT > 1.6 ? 2 : state.countT > 0.8 ? 3 : 0;
    panel(ctx, W / 2 - 150, 92, 300, 118);
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i < lit ? '#ef476f' : 'rgba(255,255,255,0.18)';
      ctx.beginPath(); ctx.arc(W / 2 - 70 + i * 70, 128, 24, 0, Math.PI * 2); ctx.fill();
    }
    text(ctx, lit ? 'READY…' : 'GO!', W / 2, 168, 22, '#ffffff', 'center', 900, true);
    text(ctx, `${state.track.def.name} — ${LAPS} laps · 8 racers`, W / 2, 194, 16, 'rgba(255,255,255,0.85)', 'center', 800);
  }
  if (ui.banner) {
    ctx.fillStyle = 'rgba(13,20,38,0.72)';
    rr(ctx, W / 2 - 300, 118, 600, 74, 16); ctx.fill();
    text(ctx, ui.banner, W / 2, 156, 40, '#ffd23f', 'center', 900, true);
  }
  if (player.wrongWay && state.phase === 'race') {
    text(ctx, '⚠ WRONG WAY — R to reset', W / 2, 130, 30, '#ef476f', 'center', 900, true);
  }
  if (ui.paused) {
    ctx.fillStyle = 'rgba(8,12,26,0.62)';
    ctx.fillRect(0, 0, W, H);
    text(ctx, 'PAUSED', W / 2, H / 2 - 30, 56, '#ffffff', 'center', 900, true);
    text(ctx, 'P resume · R reset kart · M mute · Esc menu', W / 2, H / 2 + 26, 19, 'rgba(255,255,255,0.85)', 'center', 700);
  }
}

function miniTrack(ctx, def, x, y, w, h, colour) {
  const track = buildTrack(def);
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  for (const s of track.samples) {
    minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x);
    minY = Math.min(minY, s.y); maxY = Math.max(maxY, s.y);
  }
  const scale = Math.min(w / (maxX - minX), h / (maxY - minY));
  const ox = x + (w - (maxX - minX) * scale) / 2, oy = y + (h - (maxY - minY) * scale) / 2;
  ctx.beginPath();
  track.samples.forEach((s, i) => {
    const px = ox + (s.x - minX) * scale, py = oy + (s.y - minY) * scale;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.strokeStyle = colour; ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.stroke();
}

export function drawMenu(ctx, ui) {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#14213d'); grad.addColorStop(0.55, '#1d3557'); grad.addColorStop(1, '#118ab2');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
  // Wake ribbons sweeping the title.
  for (let r = 0; r < 3; r++) {
    ctx.strokeStyle = `rgba(123,241,255,${0.32 - r * 0.09})`;
    ctx.lineWidth = 13 - r * 3.4; ctx.lineCap = 'round';
    ctx.beginPath();
    for (let x = -40; x <= W + 40; x += 26) {
      const y = 196 + r * 30 + Math.sin(x / 190 + r * 1.4 + ui.time * 0.7) * 26;
      if (x === -40) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  text(ctx, 'WAKEBREAKER GP', W / 2, 84, 78, '#ffffff', 'center', 900, true);
  text(ctx, 'Ride their wake. Charge the surge. Break past.', W / 2, 140, 26, '#ffd23f', 'center', 800, true);
  text(ctx, '12 tracks in 4 cups · 8 racers · 6 items · 3 laps a race', W / 2, 176, 18, 'rgba(255,255,255,0.88)', 'center', 700);

  CUPS.forEach((cup, i) => {
    const x = 56 + i * 302, y = 252, w = 282, h = 330;
    const selected = ui.cupIndex === i;
    panel(ctx, x, y, w, h, selected ? 'rgba(255,210,63,0.20)' : 'rgba(13,20,38,0.78)');
    if (selected) {
      ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 3.5;
      rr(ctx, x, y, w, h, 14); ctx.stroke();
    }
    text(ctx, cup.name, x + w / 2, y + 34, 23, selected ? '#ffd23f' : '#ffffff', 'center', 900);
    text(ctx, cup.tag, x + w / 2, y + 62, 13.5, 'rgba(255,255,255,0.78)', 'center', 700);
    cup.tracks.forEach((def, ti) => {
      miniTrack(ctx, def, x + 26 + ti * 80, y + 84, 72, 66, def.theme.accent);
      text(ctx, def.name, x + w / 2, y + 176 + ti * 30, 15.5, '#ffffff', 'center', 700);
    });
    text(ctx, selected ? '▶ ENTER / CLICK TO RACE' : `Press ${i + 1}`, x + w / 2, y + h - 30, 15,
      selected ? '#ffd23f' : 'rgba(255,255,255,0.65)', 'center', 900);
  });
  text(ctx, 'Drive WASD / arrows · Space drift · E item · Shift surge · hold mouse to steer · P pause · R reset',
    W / 2, 636, 18, '#ffffff', 'center', 800);
  text(ctx, 'Sit in a rival’s wake ribbon to charge SURGE — release at 40%+, or fill it for a WAKEBREAK wave.',
    W / 2, 668, 16.5, '#7bf1ff', 'center', 700);
}

export function drawResults(ctx, state, cup, cupPoints, isFinal) {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#1d3557'); grad.addColorStop(1, '#0d1426');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
  const player = state.karts[0];
  text(ctx, player.place === 1 ? '🏆 YOU WIN!' : `FINISHED ${ordinal(player.place).toUpperCase()}`,
    W / 2, 66, 52, player.place === 1 ? '#ffd23f' : '#ffffff', 'center', 900, true);
  text(ctx, `${cup.name} · ${state.track.def.name} · ${LAPS} laps`, W / 2, 112, 20, '#7bf1ff', 'center', 800);
  panel(ctx, W / 2 - 360, 146, 720, 8 * 46 + 58);
  text(ctx, 'POS', W / 2 - 316, 176, 14, 'rgba(255,255,255,0.65)', 'left', 900);
  text(ctx, 'RACER', W / 2 - 252, 176, 14, 'rgba(255,255,255,0.65)', 'left', 900);
  text(ctx, 'TIME', W / 2 + 60, 176, 14, 'rgba(255,255,255,0.65)', 'right', 900);
  text(ctx, 'BEST LAP', W / 2 + 196, 176, 14, 'rgba(255,255,255,0.65)', 'right', 900);
  text(ctx, 'CUP PTS', W / 2 + 316, 176, 14, 'rgba(255,255,255,0.65)', 'right', 900);
  standings(state).forEach((kart, i) => {
    const y = 214 + i * 46;
    if (kart.isPlayer) {
      ctx.fillStyle = 'rgba(255,210,63,0.22)';
      rr(ctx, W / 2 - 344, y - 20, 688, 40, 10); ctx.fill();
    }
    text(ctx, ordinal(i + 1), W / 2 - 316, y, 20, i === 0 ? '#ffd23f' : '#ffffff', 'left', 900);
    ctx.fillStyle = kart.racer.body;
    rr(ctx, W / 2 - 252, y - 11, 34, 22, 6); ctx.fill();
    text(ctx, `${kart.racer.name} (${kart.racer.driver})`, W / 2 - 206, y, 19,
      kart.isPlayer ? '#ffd23f' : '#ffffff', 'left', 800);
    text(ctx, kart.finished ? formatTime(kart.finishTime) : '—', W / 2 + 60, y, 18, '#ffffff', 'right', 700);
    text(ctx, kart.bestLap ? formatTime(kart.bestLap) : '--:--.-', W / 2 + 196, y, 18, 'rgba(255,255,255,0.8)', 'right', 700);
    text(ctx, `${cupPoints[kart.id]} (+${CUP_POINTS[i]})`, W / 2 + 316, y, 18, '#7bf1ff', 'right', 900);
  });
  text(ctx, isFinal ? '▶ ENTER — CUP CHAMPION' : '▶ ENTER — NEXT RACE', W / 2, 648, 26, '#ffd23f', 'center', 900, true);
}

export function drawChampion(ctx, cup, cupPoints, racers) {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#3a2e5c'); grad.addColorStop(0.6, '#1d3557'); grad.addColorStop(1, '#118ab2');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
  const ranked = racers.map((r, i) => ({ r, pts: cupPoints[i], id: i })).sort((a, b) => b.pts - a.pts);
  const champ = ranked[0];
  text(ctx, `${cup.name.toUpperCase()} CHAMPION`, W / 2, 72, 44, '#ffffff', 'center', 900, true);
  text(ctx, champ.id === 0 ? '🏆 YOU TAKE THE CUP!' : `${champ.r.name} TAKES THE CUP`,
    W / 2, 128, 34, '#ffd23f', 'center', 900, true);
  // Podium blocks with kart colours.
  const podium = [ranked[1], ranked[0], ranked[2]];
  const heights = [150, 210, 110];
  podium.forEach((entry, i) => {
    if (!entry) return;
    const x = W / 2 - 270 + i * 190, base = 540, h = heights[i];
    ctx.fillStyle = entry.r.body;
    rr(ctx, x, base - h, 160, h, 10); ctx.fill();
    text(ctx, ordinal([2, 1, 3][i]), x + 80, base - h + 34, 34, '#14141f', 'center', 900, true);
    text(ctx, entry.r.name, x + 80, base - h - 52, 24, '#ffffff', 'center', 900);
    text(ctx, `${entry.pts} pts`, x + 80, base - h - 24, 18, '#7bf1ff', 'center', 800);
  });
  panel(ctx, W / 2 + 330, 190, 250, 8 * 38 + 20);
  ranked.forEach((entry, i) => {
    const y = 222 + i * 38;
    text(ctx, `${i + 1}. ${entry.r.name}`, W / 2 + 352, y, 17, entry.id === 0 ? '#ffd23f' : '#ffffff', 'left', 800);
    text(ctx, `${entry.pts}`, W / 2 + 556, y, 17, '#7bf1ff', 'right', 900);
  });
  text(ctx, '▶ ENTER — BACK TO CUPS', W / 2, 640, 26, '#ffd23f', 'center', 900, true);
}
