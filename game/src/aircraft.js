// The aeroplane herself: "Mabel", a cheerful cream-and-teal courier
// monoplane drawn with vector shapes — chase view from behind, and a
// lit instrument panel for the cockpit camera. Prop blur, nav lights,
// gear legs and flap deflection all follow the flight model.
import { VIEW_W, VIEW_H, clamp } from './config.js';

function rounded(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Chase view: plane centred low, banking and pitching with the model.
// scale ~ pixels per metre at the aeroplane.
export function drawChasePlane(ctx, plane, time, scale = 15) {
  const cx = VIEW_W / 2 - plane.bank * 46;
  const cy = VIEW_H * 0.56 + plane.pitch * 130;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(plane.bank * 0.82);
  const s = scale;
  const gear = plane.gearDown ? 1 : 0;

  // Soft shadow blob is drawn on the ground by the world renderer;
  // here: tailplane, fin, wings, fuselage, canopy, prop.
  ctx.fillStyle = '#e8e2d2';
  // Horizontal stabiliser
  ctx.beginPath();
  ctx.moveTo(-3.4 * s, 2.55 * s); ctx.lineTo(3.4 * s, 2.55 * s);
  ctx.lineTo(2.5 * s, 3.15 * s); ctx.lineTo(-2.5 * s, 3.15 * s);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#177e89';
  ctx.fillRect(-3.4 * s, 2.5 * s, 0.9 * s, 0.62 * s);
  ctx.fillRect(2.5 * s, 2.5 * s, 0.9 * s, 0.62 * s);

  // Main wing (low wing, slight dihedral drawn via tip lift)
  const tipY = -0.55 * s;
  const wingGrad = ctx.createLinearGradient(-8 * s, 0, 8 * s, 0);
  wingGrad.addColorStop(0, '#cfc7ae'); wingGrad.addColorStop(0.5, '#f4eedd');
  wingGrad.addColorStop(1, '#cfc7ae');
  ctx.fillStyle = wingGrad;
  ctx.beginPath();
  ctx.moveTo(-8.1 * s, tipY); ctx.lineTo(-0.8 * s, 0.55 * s);
  ctx.lineTo(0.8 * s, 0.55 * s); ctx.lineTo(8.1 * s, tipY);
  ctx.lineTo(8.1 * s, tipY + 0.85 * s); ctx.lineTo(0.8 * s, 1.75 * s);
  ctx.lineTo(-0.8 * s, 1.75 * s); ctx.lineTo(-8.1 * s, tipY + 0.85 * s);
  ctx.closePath(); ctx.fill();
  // Teal wingtips + flap hint
  ctx.fillStyle = '#177e89';
  ctx.beginPath();
  ctx.moveTo(-8.1 * s, tipY); ctx.lineTo(-6.4 * s, tipY + 0.28 * s);
  ctx.lineTo(-6.4 * s, tipY + 1.1 * s); ctx.lineTo(-8.1 * s, tipY + 0.85 * s);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(8.1 * s, tipY); ctx.lineTo(6.4 * s, tipY + 0.28 * s);
  ctx.lineTo(6.4 * s, tipY + 1.1 * s); ctx.lineTo(8.1 * s, tipY + 0.85 * s);
  ctx.closePath(); ctx.fill();
  if (plane.flaps > 0) {
    ctx.fillStyle = 'rgba(23,126,137,.75)';
    ctx.fillRect(-4.6 * s, 1.62 * s, 3.4 * s, 0.16 * s + plane.flaps * 0.1 * s);
    ctx.fillRect(1.2 * s, 1.62 * s, 3.4 * s, 0.16 * s + plane.flaps * 0.1 * s);
  }

  // Fuselage: tapered body from tail (bottom) to cowling (top centre)
  const bodyGrad = ctx.createLinearGradient(-1.1 * s, 0, 1.1 * s, 0);
  bodyGrad.addColorStop(0, '#b9b09a'); bodyGrad.addColorStop(0.38, '#f7f1de');
  bodyGrad.addColorStop(0.62, '#efe6cf'); bodyGrad.addColorStop(1, '#a89f88');
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(0, -2.6 * s);
  ctx.bezierCurveTo(1.05 * s, -2.3 * s, 1.15 * s, -0.6 * s, 0.95 * s, 0.9 * s);
  ctx.bezierCurveTo(0.75 * s, 2.2 * s, 0.42 * s, 3.1 * s, 0, 3.35 * s);
  ctx.bezierCurveTo(-0.42 * s, 3.1 * s, -0.75 * s, 2.2 * s, -0.95 * s, 0.9 * s);
  ctx.bezierCurveTo(-1.15 * s, -0.6 * s, -1.05 * s, -2.3 * s, 0, -2.6 * s);
  ctx.fill();
  // Cheatline stripe
  ctx.fillStyle = '#e4572e';
  ctx.beginPath();
  ctx.moveTo(-1.02 * s, 0.35 * s); ctx.quadraticCurveTo(0, 0.62 * s, 1.02 * s, 0.35 * s);
  ctx.lineTo(0.98 * s, 0.78 * s); ctx.quadraticCurveTo(0, 1.05 * s, -0.98 * s, 0.78 * s);
  ctx.closePath(); ctx.fill();

  // Vertical fin above the tail
  ctx.fillStyle = '#177e89';
  ctx.beginPath();
  ctx.moveTo(-0.16 * s, 1.7 * s); ctx.lineTo(0.16 * s, 1.7 * s);
  ctx.lineTo(0.2 * s, 3.3 * s); ctx.lineTo(-0.2 * s, 3.3 * s);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f7f1de';
  ctx.font = `bold ${0.62 * s}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('M', 0, 2.75 * s);

  // Canopy glass with a sky shine
  const glass = ctx.createLinearGradient(0, -1.9 * s, 0, -0.2 * s);
  glass.addColorStop(0, '#bfe6f2'); glass.addColorStop(0.55, '#4d84a6');
  glass.addColorStop(1, '#274b63');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.ellipse(0, -1.05 * s, 0.72 * s, 1.05 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.55)';
  ctx.beginPath();
  ctx.ellipse(-0.26 * s, -1.45 * s, 0.2 * s, 0.5 * s, 0.35, 0, Math.PI * 2);
  ctx.fill();

  // Cowling + spinning prop disc
  ctx.fillStyle = '#2b3a42';
  ctx.beginPath(); ctx.ellipse(0, -2.55 * s, 0.62 * s, 0.34 * s, 0, 0, Math.PI * 2); ctx.fill();
  const blur = clamp(plane.throttle, 0.08, 1);
  ctx.fillStyle = `rgba(30,36,40,${0.16 + blur * 0.2})`;
  ctx.beginPath(); ctx.ellipse(0, -2.62 * s, 3.1 * s, 0.52 * s, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = `rgba(240,240,235,${0.25 + blur * 0.4})`;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(0, -2.62 * s, 3.1 * s, 0.52 * s, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.save();
  ctx.translate(0, -2.62 * s); ctx.scale(1, 0.17); ctx.rotate(plane.propAngle);
  ctx.fillStyle = 'rgba(24,28,32,.85)';
  ctx.fillRect(-0.16 * s, -3.05 * s, 0.32 * s, 6.1 * s);
  ctx.restore();
  ctx.fillStyle = '#e4572e';
  ctx.beginPath(); ctx.arc(0, -2.62 * s, 0.3 * s, 0, Math.PI * 2); ctx.fill();

  // Gear legs and wheels
  if (gear) {
    ctx.strokeStyle = '#39434a'; ctx.lineWidth = 0.22 * s;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 1.7 * s, 1.5 * s); ctx.lineTo(side * 2.05 * s, 2.6 * s);
      ctx.stroke();
      ctx.fillStyle = '#1c2126';
      ctx.beginPath(); ctx.ellipse(side * 2.05 * s, 2.85 * s, 0.34 * s, 0.52 * s, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#cfd6da';
      ctx.beginPath(); ctx.arc(side * 2.05 * s, 2.85 * s, 0.16 * s, 0, Math.PI * 2); ctx.fill();
    }
  }
  // Nav lights: red left, green right, strobing white tail
  const blink = (time % 1.1) < 0.12;
  const light = (x, y, color, r) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r * 4);
    g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r * 4, 0, Math.PI * 2); ctx.fill();
  };
  light(-8.1 * s, tipY + 0.4 * s, 'rgba(255,70,60,.95)', 0.16 * s);
  light(8.1 * s, tipY + 0.4 * s, 'rgba(70,255,140,.95)', 0.16 * s);
  if (blink) light(0, 3.4 * s, 'rgba(255,255,255,.95)', 0.2 * s);
  ctx.restore();
}

// One round gauge with a lit face.
function gauge(ctx, x, y, r, label, frac, text, dangerFrom = 2) {
  ctx.save();
  ctx.fillStyle = '#141a20';
  ctx.beginPath(); ctx.arc(x, y, r + 5, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#4a565f'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x, y, r + 5, 0, Math.PI * 2); ctx.stroke();
  const face = ctx.createRadialGradient(x, y - r * 0.3, r * 0.1, x, y, r);
  face.addColorStop(0, '#fdf3d8'); face.addColorStop(1, '#e8d9ae');
  ctx.fillStyle = face;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    ctx.strokeStyle = i / 10 >= dangerFrom ? '#c0392b' : '#333a40';
    ctx.lineWidth = i % 5 === 0 ? 3 : 1.5;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8);
    ctx.lineTo(x + Math.cos(a) * r * 0.94, y + Math.sin(a) * r * 0.94);
    ctx.stroke();
  }
  const na = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = '#c0392b'; ctx.lineWidth = 3.5;
  ctx.beginPath(); ctx.moveTo(x, y);
  ctx.lineTo(x + Math.cos(na) * r * 0.78, y + Math.sin(na) * r * 0.78); ctx.stroke();
  ctx.fillStyle = '#22282e';
  ctx.beginPath(); ctx.arc(x, y, 4.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#4a4230';
  ctx.font = `bold ${Math.round(r * 0.3)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(label, x, y + r * 0.52);
  ctx.font = `bold ${Math.round(r * 0.34)}px system-ui, sans-serif`;
  ctx.fillStyle = '#22282e';
  ctx.fillText(text, x, y - r * 0.34);
  ctx.restore();
}

function attitudeBall(ctx, x, y, r, plane) {
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(x, y);
  ctx.rotate(-plane.bank);
  const off = plane.pitch * r * 1.5;
  ctx.fillStyle = '#5aa7d6'; ctx.fillRect(-r * 1.6, -r * 1.6 + off, r * 3.2, r * 1.6);
  ctx.fillStyle = '#8a6a44'; ctx.fillRect(-r * 1.6, off, r * 3.2, r * 1.6);
  ctx.fillStyle = '#fff'; ctx.fillRect(-r * 1.6, off - 1.5, r * 3.2, 3);
  ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 2;
  for (const d of [-0.5, 0.5]) {
    ctx.beginPath(); ctx.moveTo(-r * 0.4, off + d * r); ctx.lineTo(r * 0.4, off + d * r); ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = '#ffd34d'; ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x - r * 0.62, y); ctx.lineTo(x - r * 0.2, y); ctx.lineTo(x, y + 7);
  ctx.lineTo(x + r * 0.2, y); ctx.lineTo(x + r * 0.62, y);
  ctx.stroke();
  ctx.strokeStyle = '#4a565f'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(x, y, r + 3, 0, Math.PI * 2); ctx.stroke();
}

// Cockpit camera overlay: glareshield, six lit gauges, yoke, pillars.
export function drawCockpit(ctx, plane, heading, altitude) {
  const W = VIEW_W, H = VIEW_H;
  // Windshield pillars
  ctx.fillStyle = '#20262c';
  ctx.beginPath();
  const pillar = ctx.createLinearGradient(0, 0, 190, 0);
  pillar.addColorStop(0, '#171d23'); pillar.addColorStop(1, '#333e47');
  ctx.fillStyle = pillar;
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(64, 0); ctx.lineTo(196, H * 0.68); ctx.lineTo(0, H * 0.78);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(W, 0); ctx.lineTo(W - 64, 0); ctx.lineTo(W - 196, H * 0.68); ctx.lineTo(W, H * 0.78);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#20262c';
  ctx.fillRect(0, 0, W, 20);
  // Engine cowling nose visible ahead
  ctx.fillStyle = '#177e89';
  ctx.beginPath();
  ctx.moveTo(W / 2 - 105, H * 0.665);
  ctx.quadraticCurveTo(W / 2, H * 0.575, W / 2 + 105, H * 0.665);
  ctx.lineTo(W / 2 + 155, H * 0.72); ctx.lineTo(W / 2 - 155, H * 0.72);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.35)';
  ctx.beginPath(); ctx.ellipse(W / 2 - 34, H * 0.63, 54, 8, -0.06, 0, Math.PI * 2); ctx.fill();

  // Panel
  const panelY = H * 0.725;
  const panelGrad = ctx.createLinearGradient(0, panelY, 0, H);
  panelGrad.addColorStop(0, '#39424b'); panelGrad.addColorStop(0.12, '#272f37');
  panelGrad.addColorStop(1, '#171d23');
  ctx.fillStyle = panelGrad;
  ctx.beginPath();
  ctx.moveTo(90, H); ctx.lineTo(240, panelY); ctx.lineTo(W - 240, panelY); ctx.lineTo(W - 90, H);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#11161b';
  rounded(ctx, 225, panelY - 16, W - 450, 26, 12); ctx.fill();

  const gy = panelY + 80, r = 52;
  const xs = [W / 2 - 330, W / 2 - 198, W / 2 - 66, W / 2 + 66, W / 2 + 198, W / 2 + 330];
  gauge(ctx, xs[0], gy, r, 'KNOTS', plane.speed * 1.944 / 240, String(Math.round(plane.speed * 1.944)), 0.82);
  attitudeBall(ctx, xs[1], gy, r, plane);
  gauge(ctx, xs[2], gy, r, 'ALT FT', (altitude * 3.281 % 1000) / 1000, String(Math.round(altitude * 3.281)));
  gauge(ctx, xs[3], gy, r, 'HEADING', heading / 360, String(Math.round(heading)).padStart(3, '0') + '°');
  gauge(ctx, xs[4], gy, r, 'VSI', 0.5 + clamp(plane.vy / 30, -0.5, 0.5), (plane.vy >= 0 ? '+' : '') + Math.round(plane.vy * 197));
  gauge(ctx, xs[5], gy, r, 'FUEL', plane.fuel / 100, Math.round(plane.fuel) + '%', 0);
  // Annunciators
  const lamp = (x, label, on, color) => {
    ctx.fillStyle = on ? color : '#2c343c';
    rounded(ctx, x - 44, panelY + 168, 88, 26, 5); ctx.fill();
    ctx.fillStyle = on ? '#14181d' : '#77828c';
    ctx.font = 'bold 13px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(label, x, panelY + 186);
  };
  lamp(W / 2 - 260, 'GEAR', plane.gearDown, '#7be495');
  lamp(W / 2 - 130, 'FLAPS ' + plane.flaps, plane.flaps > 0, '#ffd34d');
  lamp(W / 2, 'STALL', plane.stalled, '#ff6b5e');
  lamp(W / 2 + 130, 'THR ' + Math.round(plane.throttle * 100) + '%', plane.throttle > 0.02, '#9fd8ef');
  lamp(W / 2 + 260, 'HULL ' + Math.round(plane.hull), plane.hull < 55, '#ffb37a');

  // Yoke
  ctx.save();
  ctx.translate(W / 2, H - 26);
  ctx.rotate(plane.bank * 0.85);
  ctx.strokeStyle = '#10151a'; ctx.lineWidth = 17; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-120, -34); ctx.quadraticCurveTo(0, 26, 120, -34); ctx.stroke();
  ctx.lineWidth = 15;
  ctx.beginPath(); ctx.moveTo(0, 8); ctx.lineTo(0, 66); ctx.stroke();
  ctx.fillStyle = '#e4572e';
  ctx.beginPath(); ctx.arc(0, 2, 17, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
