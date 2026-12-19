// Heads-up display: altitude / speed / heading tapes, compass strip,
// objective arrow, minimap, fuel & hull bars, warnings and banners.
// Big, high-contrast numerals — readable at a glance, even shrunk.
import { VIEW_W, VIEW_H, RUNWAY, clamp } from './config.js';
import { terrainHeight } from './terrain.js';
import { headingDeg, altitudeAgl } from './physics.js';

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(8,18,28,.58)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(160,220,240,.35)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

function tape(ctx, x, y, w, h, value, step, fmt, label, color = '#bfeaff') {
  panel(ctx, x, y, w, h);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.clip();
  const pxPerUnit = h / (step * 4);
  const base = Math.floor(value / step) * step;
  ctx.font = '600 14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (let v = base - step * 2; v <= base + step * 3; v += step) {
    const yy = y + h / 2 - (v - value) * pxPerUnit;
    if (yy < y + 8 || yy > y + h - 8) continue;
    ctx.fillStyle = 'rgba(200,235,250,.85)';
    ctx.fillRect(x + w - 16, yy - 1, 10, 2);
    ctx.fillText(fmt(v), x + w / 2 - 4, yy + 5);
  }
  ctx.restore();
  // Current value flag
  ctx.fillStyle = '#ffb02e';
  ctx.beginPath();
  ctx.roundRect(x - 4, y + h / 2 - 17, w + 8, 34, 7);
  ctx.fill();
  ctx.fillStyle = '#1a1206';
  ctx.font = '800 21px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(fmt(value), x + w / 2, y + h / 2 + 7);
  ctx.fillStyle = color;
  ctx.font = '800 13px system-ui, sans-serif';
  ctx.fillText(label, x + w / 2, y - 8);
}

function compass(ctx, heading) {
  const w = 460, x = VIEW_W / 2 - w / 2, y = 16;
  panel(ctx, x, y, w, 44);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, w, 44, 10); ctx.clip();
  const pxPerDeg = w / 90;
  ctx.font = '800 17px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (let d = -60; d <= 60; d += 15) {
    const deg = ((Math.round((heading + d) / 15) * 15) % 360 + 360) % 360;
    const offset = ((deg - heading + 540) % 360) - 180;
    const xx = VIEW_W / 2 + offset * pxPerDeg;
    const label = { 0: 'N', 30: '03', 60: '06', 90: 'E', 120: '12', 150: '15', 180: 'S', 210: '21', 240: '24', 270: 'W', 300: '30', 330: '33' }[deg] || '';
    ctx.fillStyle = deg % 90 === 0 ? '#ffd34d' : 'rgba(210,240,252,.9)';
    if (label) ctx.fillText(label, xx, y + 29);
    ctx.fillRect(xx - 1, y + 34, 2, 7);
  }
  ctx.restore();
  ctx.fillStyle = '#ffb02e';
  ctx.beginPath();
  ctx.moveTo(VIEW_W / 2 - 9, y + 44);
  ctx.lineTo(VIEW_W / 2 + 9, y + 44);
  ctx.lineTo(VIEW_W / 2, y + 56);
  ctx.closePath(); ctx.fill();
  ctx.font = '800 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('HDG ' + String(Math.round(heading)).padStart(3, '0') + '°', VIEW_W / 2, y + 76);
}

function bar(ctx, x, y, w, label, frac, color) {
  ctx.fillStyle = 'rgba(8,18,28,.58)';
  ctx.beginPath(); ctx.roundRect(x, y, w, 26, 8); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.14)';
  ctx.beginPath(); ctx.roundRect(x + 62, y + 6, w - 72, 14, 6); ctx.fill();
  ctx.fillStyle = frac < 0.22 ? '#ff6b5e' : color;
  ctx.beginPath();
  ctx.roundRect(x + 62, y + 6, Math.max(0, (w - 72) * clamp(frac, 0, 1)), 14, 6);
  ctx.fill();
  ctx.fillStyle = '#dff4fd';
  ctx.font = '800 13px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, x + 10, y + 18);
}

function minimap(ctx, plane, mission, objective) {
  const size = 142, x = VIEW_W - size - 22, y = VIEW_H - size - 18;
  panel(ctx, x - 6, y - 6, size + 12, size + 12);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, size, size, 8); ctx.clip();
  // Island silhouette from the same heightfield, rendered once and cached.
  if (!minimap.cache) {
    const off = document.createElement('canvas');
    off.width = size; off.height = size;
    const octx = off.getContext('2d');
    octx.fillStyle = '#1d5f7e';
    octx.fillRect(0, 0, size, size);
    const cell = 4;
    for (let j = 0; j < size / cell; j++) {
      for (let i = 0; i < size / cell; i++) {
        const wx = (i * cell / size - 0.5) * 9800;
        const wz = (0.5 - j * cell / size) * 9800 + 500;
        const h = terrainHeight(wx, wz);
        if (h > 2) {
          octx.fillStyle = h > 330 ? '#e8edf0' : h > 150 ? '#4d7d4a' : '#79b264';
          octx.fillRect(i * cell, j * cell, cell, cell);
        }
      }
    }
    minimap.cache = off;
  }
  ctx.drawImage(minimap.cache, x, y);
  const toMap = (wx, wz) => [
    x + (wx / 9800 + 0.5) * size,
    y + (0.5 - (wz - 500) / 9800) * size,
  ];
  // Runway
  const [rx0, ry0] = toMap(RUNWAY.x, RUNWAY.thresholdZ);
  const [rx1, ry1] = toMap(RUNWAY.x, RUNWAY.farZ);
  ctx.strokeStyle = '#f2f4f6'; ctx.lineWidth = 3.4;
  ctx.beginPath(); ctx.moveTo(rx0, ry0); ctx.lineTo(rx1, ry1); ctx.stroke();
  // Objective
  const [ox, oy] = toMap(objective.x, objective.z);
  ctx.fillStyle = '#ffb02e';
  ctx.beginPath(); ctx.arc(ox, oy, 6, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(ox, oy, 6, 0, Math.PI * 2); ctx.stroke();
  // Aeroplane wedge
  const [px, py] = toMap(plane.x, plane.z);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(plane.heading);
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3.4); ctx.lineTo(-6, 7);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.restore();
  ctx.fillStyle = 'rgba(8,18,28,.65)';
  ctx.beginPath(); ctx.roundRect(x + 4, y + 4, 104, 18, 6); ctx.fill();
  ctx.fillStyle = '#dff4fd';
  ctx.font = '800 11px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('COURIER ISLAND', x + 10, y + 17);
  void mission;
}

// One contextual hint: what a good instructor would say right now.
function coachLine(plane, mission, dist) {
  const agl = altitudeAgl(plane);
  if (plane.stalled) return 'Coach: nose down, full power, wings level';
  if (mission.def.goal === 'cargo' && mission.zones.some((z) => !z.done)) {
    if (dist < 420 && agl > 260) return 'Coach: too high — descend before you drop (X)';
    if (dist < 420) return 'Coach: lead the village, then X to drop';
    return `Coach: ${mission.cratesLeft} crate(s) aboard — mind the wind`;
  }
  if (objectiveIsStrip(mission)) {
    if (!plane.gearDown && dist < 2600) return 'Coach: gear down (G), flaps (F), slow to ~90 kt';
    if (plane.gearDown && plane.flaps < 2 && dist < 1800) return 'Coach: full flaps, aim for the piano keys';
    if (dist < 1200) return 'Coach: two red, two white on the PAPI = on slope';
    return 'Coach: line up on 36, keep her gentle';
  }
  const ring = mission.rings[mission.ringIndex];
  if (ring) {
    const dh = Math.round(ring.y - plane.y);
    if (Math.abs(dh) > 70) return `Coach: ring is ${dh > 0 ? dh + ' m above' : -dh + ' m below'} you`;
    return mission.streak > 1 ? `Coach: streak ×${mission.streak} — centre it again` : 'Coach: follow the arrow, centre the ring';
  }
  return 'Coach: follow the arrow';
}
function objectiveIsStrip(mission) {
  return (mission.def.goal === 'landing' && mission.ringIndex >= mission.rings.length)
    || (mission.def.goal === 'rings' && mission.ringIndex >= mission.rings.length)
    || (mission.def.goal === 'cargo' && mission.zones.every((z) => z.done));
}

export function drawHud(ctx, { plane, mission, objective, bearing, distToObjective, time }) {
  const heading = headingDeg(plane);
  const knots = plane.speed * 1.944;
  const altFt = plane.y * 3.281;
  compass(ctx, heading);
  tape(ctx, 26, VIEW_H / 2 - 120, 92, 240, knots, 20, (v) => String(Math.max(0, Math.round(v))), 'SPEED KT');
  tape(ctx, VIEW_W - 118, VIEW_H / 2 - 120, 92, 240, altFt, 200, (v) => String(Math.max(0, Math.round(v))), 'ALTITUDE FT');

  // Vertical speed + AGL under the altitude tape
  panel(ctx, VIEW_W - 118, VIEW_H / 2 + 134, 92, 52);
  ctx.fillStyle = '#dff4fd';
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('V/S ' + (plane.vy >= 0 ? '+' : '') + Math.round(plane.vy * 197), VIEW_W - 72, VIEW_H / 2 + 156);
  ctx.fillText('AGL ' + Math.round(altitudeAgl(plane) * 3.281) + ' ft', VIEW_W - 72, VIEW_H / 2 + 176);

  // Mission card, top-left (with a one-line coach for the next decision)
  panel(ctx, 22, 18, 316, 118);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd34d';
  ctx.font = '900 20px system-ui, sans-serif';
  ctx.fillText(mission.def.name.toUpperCase(), 38, 46);
  ctx.fillStyle = '#eaf7fd';
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillText(objective.label, 38, 70);
  ctx.fillStyle = 'rgba(220,242,252,.85)';
  ctx.font = '600 14px system-ui, sans-serif';
  const mm = String(Math.floor(mission.time / 60)).padStart(2, '0');
  const ss = String(Math.floor(mission.time % 60)).padStart(2, '0');
  ctx.fillText(`SCORE ${mission.score}   TIME ${mm}:${ss}   ${(distToObjective / 1000).toFixed(1)} km`, 38, 94);
  ctx.fillStyle = '#9fe8c0';
  ctx.font = '700 13.5px system-ui, sans-serif';
  ctx.fillText(coachLine(plane, mission, distToObjective), 38, 116);

  // Objective arrow at screen centre-top of the view
  ctx.save();
  ctx.translate(VIEW_W / 2, 128);
  ctx.rotate(bearing);
  ctx.fillStyle = '#ffb02e';
  ctx.shadowColor = 'rgba(255,176,46,.8)';
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.moveTo(0, -17); ctx.lineTo(11, 10); ctx.lineTo(0, 4); ctx.lineTo(-11, 10);
  ctx.closePath(); ctx.fill();
  ctx.restore();

  // Fuel / hull / throttle, bottom-left
  bar(ctx, 22, VIEW_H - 116, 252, 'FUEL', plane.fuel / 100, '#ffb02e');
  bar(ctx, 22, VIEW_H - 82, 252, 'HULL', plane.hull / 100, '#7be495');
  bar(ctx, 22, VIEW_H - 48, 252, 'THR', plane.throttle, '#6fd3e7');

  // Gear / flap / brake chips
  const chip = (x, label, on) => {
    ctx.fillStyle = on ? 'rgba(255,176,46,.92)' : 'rgba(8,18,28,.55)';
    ctx.beginPath(); ctx.roundRect(x, VIEW_H - 152, 76, 26, 8); ctx.fill();
    ctx.fillStyle = on ? '#1a1206' : 'rgba(210,240,252,.75)';
    ctx.font = '800 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, x + 38, VIEW_H - 135);
  };
  chip(22, plane.gearDown ? 'GEAR ▼' : 'GEAR ▲', plane.gearDown);
  chip(106, 'FLAP ' + plane.flaps, plane.flaps > 0);
  chip(190, 'BRAKE', plane.brake);

  // Warnings
  const warn = plane.stalled ? '⚠ STALL — NOSE DOWN, ADD POWER'
    : plane.fuel < 12 ? '⚠ LOW FUEL'
    : altitudeAgl(plane) < 55 && !plane.onGround && plane.vy < -6 ? '⚠ SINK RATE'
    : '';
  if (warn && (time % 0.9) < 0.68) {
    ctx.fillStyle = 'rgba(160,30,20,.88)';
    const w = ctx.measureText(warn).width + 90;
    ctx.beginPath(); ctx.roundRect(VIEW_W / 2 - w / 2, 168, w, 40, 10); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = '900 20px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(warn, VIEW_W / 2, 195);
  }

  // Centre message banner (ring clear, delivery, landing…)
  if (mission.messageT > 0 && mission.message) {
    const a = clamp(mission.messageT / 0.6, 0, 1);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = '900 34px system-ui, sans-serif';
    const w = ctx.measureText(mission.message).width + 64;
    ctx.fillStyle = 'rgba(8,24,36,.72)';
    ctx.beginPath(); ctx.roundRect(VIEW_W / 2 - w / 2, VIEW_H * 0.24, w, 56, 14); ctx.fill();
    ctx.strokeStyle = 'rgba(255,211,77,.7)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#ffe9a8';
    ctx.textAlign = 'center';
    ctx.fillText(mission.message, VIEW_W / 2, VIEW_H * 0.24 + 39);
    ctx.restore();
  }

  minimap(ctx, plane, mission, objective);
}
