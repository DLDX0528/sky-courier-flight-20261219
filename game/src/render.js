// World renderer: a small software 3D pipeline on canvas 2D.
// Sky and sea first, then the heightfield island in painter order,
// runway with edge lights and PAPI, glowing objective rings, scenery
// billboards, clouds, and the aeroplane (chase or cockpit camera).
import { VIEW_W, VIEW_H, FOCAL, RUNWAY, clamp, lerp, wrapAngle } from './config.js';
import { terrainHeight, terrainColor, buildScenery, buildClouds } from './terrain.js';
import { drawChasePlane, drawCockpit } from './aircraft.js';
import { headingDeg } from './physics.js';

const heightCache = new Map();
function cachedHeight(x, z) {
  const key = x + ',' + z;
  let h = heightCache.get(key);
  if (h === undefined) {
    if (heightCache.size > 60000) heightCache.clear();
    h = terrainHeight(x, z);
    heightCache.set(key, h);
  }
  return h;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const scenery = buildScenery();
  const clouds = buildClouds();
  const particles = [];
  // Smoothed camera attitude: the chase cam lags a touch behind the
  // aeroplane so banks feel flown, not bolted on. Reset on big jumps
  // (mission start / photograph scenes) to avoid a long swing-in.
  const camState = { heading: null, pitch: 0, roll: 0 };

  // Camera basis from heading / pitch / roll.
  function cameraFor(plane, mode, time, dt = 1 / 60) {
    const chase = mode === 'chase';
    if (camState.heading === null || Math.abs(wrapAngle(plane.heading - camState.heading)) > 1.2) {
      camState.heading = plane.heading; camState.pitch = plane.pitch; camState.roll = plane.bank;
    }
    const k = chase ? Math.min(1, dt * 4.2) : Math.min(1, dt * 14);
    camState.heading += wrapAngle(plane.heading - camState.heading) * k;
    camState.pitch += (plane.pitch - camState.pitch) * k;
    camState.roll += (plane.bank - camState.roll) * k;
    // Stall buffet + a whisper of speed shake, felt through the frame.
    const buffet = plane.stalled ? 0.016 : plane.speed > 96 ? 0.0022 : 0;
    const shake = buffet ? Math.sin(time * 47) * buffet + Math.sin(time * 31 + 1.7) * buffet * 0.6 : 0;
    const heading = camState.heading;
    const pitch = camState.pitch * (chase ? 0.55 : 0.92) + shake;
    const roll = camState.roll * (chase ? 0.5 : 0.92) + shake * 0.7;
    let cam;
    if (chase) {
      const back = 34, up = 10.5;
      cam = {
        x: plane.x - Math.sin(heading) * back,
        y: plane.y + up - Math.sin(pitch) * 8,
        z: plane.z - Math.cos(heading) * back,
      };
    } else {
      cam = { x: plane.x, y: plane.y + 2.4, z: plane.z };
    }
    const f = [Math.sin(heading) * Math.cos(pitch), Math.sin(pitch), Math.cos(heading) * Math.cos(pitch)];
    let r = [Math.cos(heading), 0, -Math.sin(heading)];
    // up = forward × right (heading north: f=+z, r=+x, up=+y)
    let u = [
      f[1] * r[2] - f[2] * r[1],
      f[2] * r[0] - f[0] * r[2],
      f[0] * r[1] - f[1] * r[0],
    ];
    const cr = Math.cos(roll), sr = Math.sin(roll);
    const r2 = r.map((v, i) => v * cr + u[i] * sr);
    const u2 = u.map((v, i) => u[i] * cr - r[i] * sr);
    const focal = FOCAL * (1 - clamp((plane.speed - 62) / 220, -0.05, 0.16));
    return { cam, f, r: r2, u: u2, heading, pitch, roll, time, focal };
  }

  function project(c, x, y, z) {
    const dx = x - c.cam.x, dy = y - c.cam.y, dz = z - c.cam.z;
    const cz = dx * c.f[0] + dy * c.f[1] + dz * c.f[2];
    if (cz < 2) return null;
    const cx = dx * c.r[0] + dy * c.r[1] + dz * c.r[2];
    const cy = dx * c.u[0] + dy * c.u[1] + dz * c.u[2];
    const focal = c.focal || FOCAL;
    return {
      x: VIEW_W / 2 + (cx * focal) / cz,
      y: VIEW_H / 2 - (cy * focal) / cz,
      z: cz, scale: focal / cz,
    };
  }

  function fogMix(color, dist, sky) {
    const t = clamp((dist - sky.fogNear) / (Math.min(sky.fogFar, 4700) - sky.fogNear), 0, 1);
    const f = sky.fog;
    return `rgb(${Math.round(lerp(color[0], f[0], t))},${Math.round(lerp(color[1], f[1], t))},${Math.round(lerp(color[2], f[2], t))})`;
  }

  function drawSkyAndSea(c, sky, plane) {
    const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
    g.addColorStop(0, sky.top); g.addColorStop(0.52, sky.mid);
    g.addColorStop(0.72, sky.horizon); g.addColorStop(1, sky.horizon);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    // Sun disc + halo, placed by azimuth/elevation against the camera.
    const sunDir = {
      x: Math.sin(sky.sunAz) * Math.cos(sky.sunEl),
      y: Math.sin(sky.sunEl),
      z: Math.cos(sky.sunAz) * Math.cos(sky.sunEl),
    };
    const sp = project(c, c.cam.x + sunDir.x * 9000, c.cam.y + sunDir.y * 9000, c.cam.z + sunDir.z * 9000);
    if (sp) {
      const halo = ctx.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, 230);
      halo.addColorStop(0, 'rgba(255,240,200,.95)');
      halo.addColorStop(0.12, 'rgba(255,220,160,.55)');
      halo.addColorStop(1, 'rgba(255,210,150,0)');
      ctx.fillStyle = halo;
      ctx.fillRect(sp.x - 230, sp.y - 230, 460, 460);
      ctx.fillStyle = sky.sun;
      ctx.beginPath(); ctx.arc(sp.x, sp.y, 25, 0, Math.PI * 2); ctx.fill();
    }

    // First stars when the light goes, and a warm haze hugging the horizon.
    if (sky.ambient < 0.88) {
      ctx.fillStyle = 'rgba(255,255,255,.8)';
      for (let i = 0; i < 90; i++) {
        const sx = ((i * 173.3) % VIEW_W), sy = ((i * 97.7) % (VIEW_H * 0.42));
        ctx.globalAlpha = (0.25 + ((i * 37) % 10) / 14) * (0.88 - sky.ambient) * 4;
        ctx.fillRect(sx, sy, i % 7 === 0 ? 2.4 : 1.4, i % 7 === 0 ? 2.4 : 1.4);
      }
      ctx.globalAlpha = 1;
    }
    const haze = ctx.createLinearGradient(0, VIEW_H * 0.4, 0, VIEW_H * 0.66);
    haze.addColorStop(0, 'rgba(255,240,215,0)');
    haze.addColorStop(1, 'rgba(255,240,215,.20)');
    ctx.fillStyle = haze; ctx.fillRect(0, VIEW_H * 0.4, VIEW_W, VIEW_H * 0.26);
    // A skein of birds, far off, flapping slowly across the light.
    ctx.strokeStyle = 'rgba(30,42,54,.55)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
    for (let i = 0; i < 7; i++) {
      const bx = ((c.time * 13 + i * 46) % (VIEW_W + 240)) - 120;
      const by = 118 + Math.abs(i - 3) * 17 + Math.sin(c.time * 0.8 + i) * 5;
      const flap = Math.sin(c.time * 6 + i * 1.3) * 4.5;
      ctx.beginPath();
      ctx.moveTo(bx - 9, by + flap); ctx.quadraticCurveTo(bx - 3, by - 3, bx, by);
      ctx.quadraticCurveTo(bx + 3, by - 3, bx + 9, by + flap);
      ctx.stroke();
    }

    // Sea: everything below the (rolled) horizon line.
    const horizonY = VIEW_H / 2 + Math.tan(c.pitch) * (c.focal || FOCAL);
    ctx.save();
    ctx.translate(VIEW_W / 2, horizonY);
    ctx.rotate(-c.roll);
    const sea = ctx.createLinearGradient(0, 0, 0, VIEW_H);
    sea.addColorStop(0, sky.seaHi);
    sea.addColorStop(0.16, sky.sea);
    sea.addColorStop(0.45, sky.sea);
    sea.addColorStop(1, sky.sea);
    ctx.fillStyle = sea;
    ctx.fillRect(-VIEW_W, 0, VIEW_W * 2, VIEW_H * 1.6);
    // Sun glitter path on the water
    if (sp) {
      const gx = clamp(sp.x - VIEW_W / 2, -VIEW_W / 2, VIEW_W / 2);
      const glitter = ctx.createLinearGradient(gx - 130, 0, gx + 130, 0);
      glitter.addColorStop(0, 'rgba(255,225,170,0)');
      glitter.addColorStop(0.5, 'rgba(255,225,170,.4)');
      glitter.addColorStop(1, 'rgba(255,225,170,0)');
      ctx.fillStyle = glitter;
      ctx.fillRect(gx - 130, 0, 260, VIEW_H * 0.8);
    }
    // Wind-ruffled wavelets: short bright dashes scrolling toward us.
    ctx.strokeStyle = 'rgba(255,255,255,.20)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 46; i++) {
      const seed = i * 137.5;
      const yy = 14 + ((seed * 7 + c.time * (9 + (i % 5) * 4)) % (VIEW_H * 0.62));
      const xx = ((seed * 13) % (VIEW_W * 1.7)) - VIEW_W * 0.85 + Math.sin(c.time * 0.7 + i) * 9;
      const len = 14 + (yy / VIEW_H) * 64;
      ctx.globalAlpha = clamp(yy / (VIEW_H * 0.55), 0.08, 0.55);
      ctx.beginPath(); ctx.moveTo(xx, yy); ctx.lineTo(xx + len, yy); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
    void plane;
  }

  function drawTerrain(c, sky) {
    const CELL = 102, N = 62;
    const cx = Math.round(c.cam.x / CELL) * CELL;
    const cz = Math.round(c.cam.z / CELL) * CELL;
    const half = (N / 2) * CELL;
    const verts = [];
    for (let j = 0; j <= N; j++) {
      const row = [];
      for (let i = 0; i <= N; i++) {
        const x = cx - half + i * CELL;
        const z = cz - half + j * CELL;
        const h = cachedHeight(x, z);
        row.push({ x, z, h, p: project(c, x, Math.max(h, -2), z) });
      }
      verts.push(row);
    }
    const quads = [];
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const a = verts[j][i], b = verts[j][i + 1], d = verts[j + 1][i], e = verts[j + 1][i + 1];
        if (!a.p || !b.p || !d.p || !e.p) continue;
        const mx = (a.x + e.x) / 2, mz = (a.z + e.z) / 2;
        const dist = Math.hypot(mx - c.cam.x, mz - c.cam.z);
        if (dist > 5200) continue;
        // Skip quads wholly off-screen.
        const xs = [a.p.x, b.p.x, d.p.x, e.p.x], ys = [a.p.y, b.p.y, d.p.y, e.p.y];
        if (Math.max(...xs) < -80 || Math.min(...xs) > VIEW_W + 80 ||
            Math.max(...ys) < -80 || Math.min(...ys) > VIEW_H + 80) continue;
        quads.push({ a, b, d, e, dist, mx, mz });
      }
    }
    quads.sort((p, q) => q.dist - p.dist);
    for (const q of quads) {
      const h = (q.a.h + q.b.h + q.d.h + q.e.h) / 4;
      const slope = Math.max(
        Math.abs(q.b.h - q.a.h), Math.abs(q.d.h - q.a.h),
        Math.abs(q.e.h - q.b.h), Math.abs(q.e.h - q.d.h)) / CELL;
      // Directional light: facets tilted toward the sun brighten,
      // away-facing slopes fall into shade — the island gains relief.
      const gx = ((q.b.h + q.e.h) - (q.a.h + q.d.h)) / (2 * CELL);
      const gz = ((q.d.h + q.e.h) - (q.a.h + q.b.h)) / (2 * CELL);
      const light = clamp(1 - (gx * Math.sin(sky.sunAz) + gz * Math.cos(sky.sunAz)) * 0.85, 0.62, 1.28);
      ctx.fillStyle = fogMix(terrainColor(q.mx, q.mz, h, slope, sky, light), q.dist, sky);
      ctx.beginPath();
      ctx.moveTo(q.a.p.x, q.a.p.y);
      ctx.lineTo(q.b.p.x, q.b.p.y);
      ctx.lineTo(q.e.p.x, q.e.p.y);
      ctx.lineTo(q.d.p.x, q.d.p.y);
      ctx.closePath();
      ctx.fill();
      if (q.dist < 2300) {
        ctx.strokeStyle = ctx.fillStyle;
        ctx.lineWidth = 1.1;
        ctx.stroke();
      }
    }
  }

  // Country roads linking strip, villages and lighthouse; the west river.
  function drawRoads(c) {
    const ribbon = (pts, width, color, lift = 1.6) => {
      ctx.strokeStyle = color; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (let i = 0; i < pts.length - 1; i++) {
        const a = project(c, pts[i][0], Math.max(terrainHeight(pts[i][0], pts[i][1]), 0) + lift, pts[i][1]);
        const b = project(c, pts[i + 1][0], Math.max(terrainHeight(pts[i + 1][0], pts[i + 1][1]), 0) + lift, pts[i + 1][1]);
        if (!a || !b || a.z > 5200) continue;
        ctx.lineWidth = clamp(a.scale * width, 1, 15);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
    };
    const river = [];
    for (let z = 2600; z >= -2900; z -= 300) river.push([-1500 + Math.sin(z * 0.0009) * 500, z]);
    ribbon(river, 19, 'rgba(96,176,205,.6)', 0.8);
    ribbon(river, 7, 'rgba(190,236,248,.5)', 1.1);
    ribbon([[60, -380], [-500, -180], [-1100, 80], [-1650, 350]], 7.5, 'rgba(222,200,160,.78)');
    ribbon([[60, 420], [700, 700], [1300, 950], [1750, 1150]], 7.5, 'rgba(222,200,160,.78)');
    ribbon([[40, -460], [300, -1400], [520, -2050], [620, -2350]], 7, 'rgba(222,200,160,.75)');
    ribbon([[0, 480], [-350, 1200], [-900, 1750], [-1300, 2100]], 6.5, 'rgba(220,198,156,.72)');
  }

  function drawRunway(c, sky, plane, time) {
    const y = RUNWAY.elev + 0.4;
    const hw = RUNWAY.width / 2;
    // Paved strip in segments so perspective and clipping behave.
    for (let z = RUNWAY.thresholdZ; z < RUNWAY.farZ; z += 75) {
      const corners = [
        project(c, -hw, y, z), project(c, hw, y, z),
        project(c, hw, y, z + 75), project(c, -hw, y, z + 75),
      ];
      if (corners.some((p) => !p)) continue;
      ctx.fillStyle = (Math.floor(z / 75) % 2 === 0) ? '#3c434a' : '#424a52';
      ctx.beginPath();
      corners.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
      ctx.closePath(); ctx.fill();
    }
    // Threshold piano keys + centreline dashes + edge lines
    const paint = (x0, z0, x1, z1, color) => {
      const p0 = project(c, x0, y + 0.15, z0), p1 = project(c, x1, y + 0.15, z1);
      if (!p0 || !p1) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1.5, p0.scale * 1.1);
      ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
    };
    for (let i = -3; i <= 3; i++) {
      if (i !== 0) paint(i * 5.4, RUNWAY.thresholdZ + 8, i * 5.4, RUNWAY.thresholdZ + 52, '#f2f4f6');
    }
    for (let z = RUNWAY.thresholdZ + 90; z < RUNWAY.farZ - 40; z += 90) {
      paint(0, z, 0, z + 42, '#f2f4f6');
    }
    paint(-hw + 1.5, RUNWAY.thresholdZ, -hw + 1.5, RUNWAY.farZ, '#e8ecf0');
    paint(hw - 1.5, RUNWAY.thresholdZ, hw - 1.5, RUNWAY.farZ, '#e8ecf0');
    // Runway designator
    const numP = project(c, 0, y + 0.2, RUNWAY.thresholdZ + 110);
    if (numP && numP.z < 2600) {
      ctx.save();
      ctx.translate(numP.x, numP.y);
      ctx.scale(1, 0.42);
      ctx.fillStyle = 'rgba(242,244,246,.92)';
      ctx.font = `bold ${Math.max(10, numP.scale * 26)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('36', 0, 0);
      ctx.restore();
    }
    // Edge lights (bright at dawn/dusk) and green threshold bar
    const duskiness = 1 - sky.ambient;
    for (let z = RUNWAY.thresholdZ; z <= RUNWAY.farZ; z += 100) {
      for (const side of [-1, 1]) {
        const p = project(c, side * (hw + 4), y + 1.2, z);
        if (!p || p.z > 4200) continue;
        const r = clamp(p.scale * 1.5, 1.2, 6) * (1 + duskiness);
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 3.4);
        g.addColorStop(0, 'rgba(255,226,150,.95)');
        g.addColorStop(1, 'rgba(255,226,150,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(p.x, p.y, r * 3.4, 0, Math.PI * 2); ctx.fill();
      }
    }
    for (let i = -4; i <= 4; i++) {
      const p = project(c, i * 5, y + 1, RUNWAY.thresholdZ - 3);
      if (!p) continue;
      ctx.fillStyle = '#51e07a';
      ctx.beginPath(); ctx.arc(p.x, p.y, clamp(p.scale * 1.4, 1.4, 5), 0, Math.PI * 2); ctx.fill();
    }
    // Approach light line ("the rabbit") running south from threshold.
    for (let z = RUNWAY.thresholdZ - 90; z >= RUNWAY.thresholdZ - 630; z -= 90) {
      const p = project(c, 0, y + 1.6, z);
      if (!p || p.z > 4200) continue;
      const seq = ((Math.floor(time * 2.2) + Math.round((RUNWAY.thresholdZ - z) / 90)) % 7) === 0;
      const r = clamp(p.scale * (seq ? 3.4 : 1.9), 1.6, 9);
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 3.2);
      g.addColorStop(0, seq ? 'rgba(255,255,240,.98)' : 'rgba(255,232,170,.9)');
      g.addColorStop(1, 'rgba(255,232,170,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(p.x, p.y, r * 3.2, 0, Math.PI * 2); ctx.fill();
    }
    // PAPI: four lamps left of threshold, red/white by glide slope.
    const glide = Math.atan2(Math.max(plane.y - y, 0), Math.max(RUNWAY.thresholdZ + 260 - plane.z, 1));
    const onSlope = glide > 0.045 && glide < 0.085;
    for (let i = 0; i < 4; i++) {
      const p = project(c, -hw - 16 - i * 7, y + 1.4, RUNWAY.thresholdZ + 260);
      if (!p) continue;
      const white = onSlope ? i < 2 : glide >= 0.085 ? i < 4 : i < 0;
      const r = clamp(p.scale * 2.1, 2, 8);
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 3);
      g.addColorStop(0, white ? 'rgba(255,255,255,.98)' : 'rgba(255,80,60,.98)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(p.x, p.y, r * 3, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawRings(c, mission, time) {
    mission.rings.forEach((ring, idx) => {
      const isNext = idx === mission.ringIndex;
      const centre = project(c, ring.x, ring.y, ring.z);
      if (!centre || centre.z > 6500) return;
      // Ring faces the previous point (or south for the first).
      const prev = idx === 0 ? { x: ring.x, z: ring.z - 800 } : mission.rings[idx - 1];
      const ang = Math.atan2(ring.x - prev.x, ring.z - prev.z);
      const rx = Math.cos(ang), rz = -Math.sin(ang);
      const pts = [];
      for (let i = 0; i <= 40; i++) {
        const a = (i / 40) * Math.PI * 2;
        const px = ring.x + rx * Math.cos(a) * ring.r;
        const pz = ring.z + rz * Math.cos(a) * ring.r;
        const py = ring.y + Math.sin(a) * ring.r;
        pts.push(project(c, px, py, pz));
      }
      if (pts.some((p) => !p)) return;
      const pulse = isNext ? 0.78 + Math.sin(time * 4) * 0.22 : 1;
      const color = ring.passed ? 'rgba(110,220,140,.5)'
        : isNext ? `rgba(255,196,64,${0.98 * pulse})` : 'rgba(90,220,225,.6)';
      const trace = (scaleR) => {
        ctx.beginPath();
        for (let i = 0; i <= 40; i++) {
          const a = (i / 40) * Math.PI * 2;
          const p = project(c, ring.x + rx * Math.cos(a) * ring.r * scaleR,
            ring.y + Math.sin(a) * ring.r * scaleR, ring.z + rz * Math.cos(a) * ring.r * scaleR);
          if (!p) return false;
          i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y);
        }
        return true;
      };
      // Halo, body, white-hot core: reads at any distance, any sky.
      ctx.shadowColor = color;
      ctx.shadowBlur = isNext ? 26 : 8;
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.32;
      ctx.lineWidth = clamp(centre.scale * (isNext ? 9 : 5), 4, 34);
      if (trace(1)) ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.lineWidth = clamp(centre.scale * (isNext ? 3.6 : 2.3), 2.2, 16);
      if (trace(1)) ctx.stroke();
      ctx.shadowBlur = 0;
      if (!ring.passed) {
        ctx.strokeStyle = isNext ? 'rgba(255,252,238,.95)' : 'rgba(230,252,255,.7)';
        ctx.lineWidth = clamp(centre.scale * 1.15, 1.1, 5);
        if (trace(0.94)) ctx.stroke();
      }
      if (isNext) {
        // Rotating chevrons on the rim pull the eye to the gate.
        ctx.fillStyle = '#ffd34d';
        for (let i = 0; i < 4; i++) {
          const a = time * 1.5 + i * Math.PI / 2;
          const p = project(c, ring.x + rx * Math.cos(a) * ring.r * 1.14,
            ring.y + Math.sin(a) * ring.r * 1.14, ring.z + rz * Math.cos(a) * ring.r * 1.14);
          if (!p) continue;
          const s = clamp(centre.scale * 5.5, 4, 17);
          ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(-a);
          ctx.beginPath(); ctx.moveTo(s, 0); ctx.lineTo(-s * 0.6, -s * 0.62); ctx.lineTo(-s * 0.6, s * 0.62);
          ctx.closePath(); ctx.fill(); ctx.restore();
        }
      }
      if (isNext) {
        // Beacon pillar so the objective reads from anywhere.
        const top = project(c, ring.x, ring.y + 420, ring.z);
        const bot = project(c, ring.x, Math.max(terrainHeight(ring.x, ring.z), 0), ring.z);
        if (top && bot) {
          const g = ctx.createLinearGradient(bot.x, bot.y, top.x, top.y);
          g.addColorStop(0, 'rgba(255,196,64,0)');
          g.addColorStop(0.5, 'rgba(255,196,64,.34)');
          g.addColorStop(1, 'rgba(255,196,64,0)');
          ctx.strokeStyle = g;
          ctx.lineWidth = clamp(centre.scale * 7, 3, 26);
          ctx.beginPath(); ctx.moveTo(bot.x, bot.y); ctx.lineTo(top.x, top.y); ctx.stroke();
        }
        ctx.fillStyle = '#ffd34d';
        ctx.font = '900 18px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 6;
        ctx.fillText(`▼ NEXT RING · ${Math.round(centre.z)} m`, centre.x, centre.y - ring.r * centre.scale - 18);
        ctx.shadowBlur = 0;
      }
    });
    // Cargo drop zones: painted target circles on the ground.
    const currentZone = mission.zones.find((z) => !z.done);
    for (const zone of mission.zones) {
      if (zone.done) continue;
      const pts = [];
      for (let i = 0; i <= 36; i++) {
        const a = (i / 36) * Math.PI * 2;
        pts.push(project(c, zone.x + Math.cos(a) * zone.r, zone.y + 3, zone.z + Math.sin(a) * zone.r));
      }
      if (pts.some((p) => !p)) continue;
      ctx.strokeStyle = 'rgba(255,120,80,.9)';
      ctx.lineWidth = 4;
      ctx.setLineDash([14, 10]);
      ctx.beginPath();
      pts.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
      ctx.stroke();
      ctx.setLineDash([]);
      const cp = project(c, zone.x, zone.y + 60, zone.z);
      if (cp && zone === currentZone) {
        ctx.fillStyle = '#ffb37a';
        ctx.font = 'bold 16px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('▼ ' + zone.name.toUpperCase(), cp.x, cp.y);
      }
    }
    // Falling crates with parachutes.
    for (const crate of mission.crates) {
      const p = project(c, crate.x, crate.y, crate.z);
      if (!p) continue;
      const s = clamp(p.scale * 7.5, 5, 44);
      if (crate.chute && !crate.landed) {
        ctx.fillStyle = '#e4572e';
        ctx.beginPath();
        ctx.arc(p.x, p.y - s * 1.5, s * 1.5, Math.PI, 0);
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(p.x - s * 1.5, p.y - s * 1.5); ctx.lineTo(p.x, p.y);
        ctx.moveTo(p.x + s * 1.5, p.y - s * 1.5); ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }
      ctx.fillStyle = '#a9743c';
      ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
      ctx.strokeStyle = '#6e4a22'; ctx.lineWidth = 2;
      ctx.strokeRect(p.x - s / 2, p.y - s / 2, s, s);
    }
  }

  function drawScenery(c, sky, time) {
    const visible = [];
    for (const item of scenery) {
      const dist = Math.hypot(item.x - c.cam.x, item.z - c.cam.z);
      if (dist > (item.kind === 'boat' || item.kind === 'balloon' ? 6500 : 3200)) continue;
      const p = project(c, item.x, item.y, item.z);
      if (!p || p.x < -160 || p.x > VIEW_W + 160 || p.y < -200 || p.y > VIEW_H + 120) continue;
      visible.push({ item, p, dist });
    }
    visible.sort((a, b) => b.dist - a.dist);
    for (const { item, p } of visible) {
      const s = p.scale * item.s;
      if (item.kind !== 'boat' && item.kind !== 'balloon') {
        ctx.fillStyle = 'rgba(16,34,24,.20)';
        ctx.beginPath();
        ctx.ellipse(p.x + s * 3.2, p.y + s * 0.4, s * 6.5, s * 1.5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      if (item.kind === 'tree') {
        if (s < 0.14) continue;
        ctx.fillStyle = '#5a4230'; ctx.fillRect(p.x - s * 0.55, p.y - s * 5, s * 1.1, s * 5);
        const blobs = [[0, -10.5, 6.4], [-4.2, -7.6, 4.6], [4.2, -7.8, 4.8], [0, -6.2, 5.2]];
        const greens = ['#276b3a', '#317d44', '#3a8c4e', '#2c7440'];
        blobs.forEach(([dx, dy, r], i) => {
          ctx.fillStyle = greens[(i + Math.floor((item.hue || 0) * 4)) % 4];
          ctx.beginPath(); ctx.arc(p.x + dx * s, p.y + dy * s, r * s, 0, Math.PI * 2); ctx.fill();
        });
        ctx.fillStyle = 'rgba(255,255,210,.20)';
        ctx.beginPath(); ctx.arc(p.x - s * 2, p.y - s * 12, s * 3.2, 0, Math.PI * 2); ctx.fill();
      } else if (item.kind === 'boat') {
        const w = s * 46, bob = Math.sin(time * 1.4 + item.rot * 5) * s * 1.2;
        ctx.fillStyle = 'rgba(255,255,255,.35)';
        ctx.beginPath(); ctx.ellipse(p.x, p.y + s * 3, w * 0.75, s * 2.6, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = item.hue > 0.5 ? '#b5502f' : '#27566e';
        ctx.beginPath();
        ctx.moveTo(p.x - w / 2, p.y + bob); ctx.lineTo(p.x + w / 2, p.y + bob);
        ctx.lineTo(p.x + w * 0.34, p.y + s * 6 + bob); ctx.lineTo(p.x - w * 0.34, p.y + s * 6 + bob);
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#4a3826'; ctx.lineWidth = Math.max(1.4, s * 1.3);
        ctx.beginPath(); ctx.moveTo(p.x, p.y + bob); ctx.lineTo(p.x, p.y - s * 40 + bob); ctx.stroke();
        ctx.fillStyle = 'rgba(253,250,240,.96)';
        ctx.beginPath();
        ctx.moveTo(p.x + s * 1.6, p.y - s * 39 + bob);
        ctx.quadraticCurveTo(p.x + s * 21, p.y - s * 20 + bob, p.x + s * 1.6, p.y - s * 3 + bob);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(240,225,195,.9)';
        ctx.beginPath();
        ctx.moveTo(p.x - s * 1.6, p.y - s * 34 + bob);
        ctx.quadraticCurveTo(p.x - s * 15, p.y - s * 18 + bob, p.x - s * 1.6, p.y - s * 3 + bob);
        ctx.closePath(); ctx.fill();
      } else if (item.kind === 'balloon') {
        const drift = Math.sin(time * 0.07 + item.hue * 9) * 90;
        const bp = project(c, item.x + drift, item.y + Math.sin(time * 0.22 + item.hue * 7) * 14, item.z);
        if (!bp) continue;
        const bs = bp.scale * item.s, R = bs * 34;
        const cols = item.hue > 0.6 ? ['#e4572e', '#f6c453', '#177e89', '#f4eedd'] : ['#177e89', '#f4eedd', '#e4572e', '#f6c453'];
        for (let i = 0; i < 8; i++) {
          ctx.fillStyle = cols[i % 4];
          ctx.beginPath();
          ctx.ellipse(bp.x, bp.y, R * Math.abs(Math.cos((i / 8) * Math.PI)), R * 1.12, 0, 0, Math.PI * 2);
          ctx.globalAlpha = i === 0 ? 1 : 0.92; ctx.fill();
        }
        ctx.globalAlpha = 1;
        ctx.fillStyle = 'rgba(255,255,255,.28)';
        ctx.beginPath(); ctx.ellipse(bp.x - R * 0.36, bp.y - R * 0.42, R * 0.24, R * 0.42, 0.4, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(60,44,28,.8)'; ctx.lineWidth = Math.max(1, bs);
        ctx.beginPath();
        ctx.moveTo(bp.x - R * 0.34, bp.y + R * 0.98); ctx.lineTo(bp.x - bs * 6, bp.y + R * 1.42);
        ctx.moveTo(bp.x + R * 0.34, bp.y + R * 0.98); ctx.lineTo(bp.x + bs * 6, bp.y + R * 1.42);
        ctx.stroke();
        ctx.fillStyle = '#8a5a30';
        ctx.fillRect(bp.x - bs * 7, bp.y + R * 1.42, bs * 14, bs * 9);
      } else if (item.kind === 'pine') {
        if (s < 0.14) continue;
        ctx.fillStyle = '#5a4230';
        ctx.fillRect(p.x - s * 0.5, p.y - s * 4, s, s * 4);
        const greens = ['#2e6b3e', '#35804a', '#3f9455'];
        for (let i = 0; i < 3; i++) {
          const w = s * (6.4 - i * 1.7), top = p.y - s * (6 + i * 4.4);
          ctx.fillStyle = greens[i];
          ctx.beginPath();
          ctx.moveTo(p.x - w / 2, top + s * 5.4);
          ctx.lineTo(p.x, top);
          ctx.lineTo(p.x + w / 2, top + s * 5.4);
          ctx.closePath(); ctx.fill();
        }
      } else if (item.kind === 'house') {
        const w = s * 15, h = s * 8;
        const walls = ['#f2e4c8', '#e8cfae', '#dfe6ea', '#f0d4c0'][Math.floor(item.hue * 4) % 4];
        ctx.fillStyle = walls;
        ctx.fillRect(p.x - w / 2, p.y - h, w, h);
        ctx.fillStyle = item.hue > 0.5 ? '#b5502f' : '#7a4a3a';
        ctx.beginPath();
        ctx.moveTo(p.x - w / 2 - s * 1.4, p.y - h);
        ctx.lineTo(p.x, p.y - h - s * 5.4);
        ctx.lineTo(p.x + w / 2 + s * 1.4, p.y - h);
        ctx.closePath(); ctx.fill();
        if (sky.ambient < 0.9) {
          ctx.fillStyle = 'rgba(255,214,130,.95)';
          ctx.fillRect(p.x - w * 0.28, p.y - h * 0.66, s * 2.2, s * 2.6);
          ctx.fillRect(p.x + w * 0.12, p.y - h * 0.66, s * 2.2, s * 2.6);
        }
      } else if (item.kind === 'lighthouse') {
        const h = s * 44, w = s * 8;
        for (let i = 0; i < 5; i++) {
          ctx.fillStyle = i % 2 ? '#e4572e' : '#f4f1e8';
          const segH = h / 5, shrink = i * s * 0.55;
          ctx.fillRect(p.x - w / 2 + shrink / 2, p.y - segH * (i + 1), w - shrink, segH + 1);
        }
        ctx.fillStyle = '#26303a';
        ctx.fillRect(p.x - w * 0.34, p.y - h - s * 5, w * 0.68, s * 5);
        const beamA = time * 0.7;
        if (sky.ambient < 0.92) {
          ctx.save();
          ctx.translate(p.x, p.y - h - s * 2.5);
          ctx.rotate(Math.sin(beamA) * 0.5);
          const g = ctx.createLinearGradient(0, 0, s * 190, 0);
          g.addColorStop(0, 'rgba(255,240,190,.5)');
          g.addColorStop(1, 'rgba(255,240,190,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.moveTo(0, 0); ctx.lineTo(s * 190, -s * 13); ctx.lineTo(s * 190, s * 13);
          ctx.closePath(); ctx.fill();
          ctx.restore();
        }
        ctx.fillStyle = '#ffe9a8';
        ctx.beginPath(); ctx.arc(p.x, p.y - h - s * 2.5, Math.max(2, s * 2), 0, Math.PI * 2); ctx.fill();
      } else if (item.kind === 'turbine') {
        const h = s * 52;
        ctx.strokeStyle = '#e8edf0'; ctx.lineWidth = Math.max(1.5, s * 1.6);
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - h); ctx.stroke();
        ctx.save();
        ctx.translate(p.x, p.y - h);
        ctx.rotate(time * 1.6 + item.rot);
        ctx.strokeStyle = '#f4f7f9'; ctx.lineWidth = Math.max(1.2, s * 1.15);
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * Math.PI * 2;
          ctx.beginPath(); ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a) * s * 21, Math.sin(a) * s * 21); ctx.stroke();
        }
        ctx.restore();
      } else if (item.kind === 'hangar') {
        const w = s * 64, h = s * 22;
        ctx.fillStyle = '#7d8a93';
        ctx.beginPath();
        ctx.moveTo(p.x - w / 2, p.y);
        ctx.quadraticCurveTo(p.x, p.y - h * 1.7, p.x + w / 2, p.y);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#5d6a72';
        ctx.fillRect(p.x - w * 0.3, p.y - h * 0.72, w * 0.6, h * 0.72);
      } else if (item.kind === 'tower') {
        const h = s * 30;
        ctx.fillStyle = '#d9dee2';
        ctx.fillRect(p.x - s * 4, p.y - h, s * 8, h);
        ctx.fillStyle = '#2c4a5e';
        ctx.fillRect(p.x - s * 7, p.y - h - s * 8, s * 14, s * 8);
        ctx.fillStyle = '#bfe6f2';
        ctx.fillRect(p.x - s * 6, p.y - h - s * 6.6, s * 12, s * 4.4);
      } else if (item.kind === 'windsock') {
        const h = s * 13;
        ctx.strokeStyle = '#e8edf0'; ctx.lineWidth = Math.max(1.2, s);
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - h); ctx.stroke();
        ctx.fillStyle = '#e4572e';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - h);
        ctx.lineTo(p.x + s * 11, p.y - h + s * 1.6 + Math.sin(time * 6) * s * 0.5);
        ctx.lineTo(p.x, p.y - h + s * 3.4);
        ctx.closePath(); ctx.fill();
      }
    }
  }

  function drawClouds(c, sky, dt) {
    const list = [];
    for (const cloud of clouds) {
      cloud.x += dt * 7;
      if (cloud.x - c.cam.x > 9000) cloud.x -= 18000;
      const p = project(c, cloud.x, cloud.y, cloud.z);
      if (!p || p.z > 10500 || p.z < 1100) continue;
      list.push({ cloud, p });
    }
    list.sort((a, b) => b.p.z - a.p.z);
    for (const { cloud, p } of list) {
      const w = Math.min(cloud.s * p.scale, 250);
      if (w < 30) continue;
      const alpha = clamp(1.05 - p.z / 9500, 0.3, 0.88);
      const warm = sky.ambient < 0.9;
      // Cumulus: a shaded flat base, then stacked round towers catching light.
      const puffs = [];
      for (let i = 0; i < cloud.puffs; i++) {
        const tt = i / (cloud.puffs - 1 || 1);
        const dome = 1 - Math.abs(tt - 0.5) * 1.55;
        puffs.push({
          x: p.x + (tt - 0.5) * w * 1.65 + Math.sin(cloud.seed + i * 3.7) * w * 0.06,
          y: p.y - dome * w * 0.30 + Math.cos(cloud.seed + i * 2.3) * w * 0.045,
          r: w * (0.16 + dome * 0.17),
        });
      }
      // Base shadow first (cool grey-blue, never pink).
      ctx.fillStyle = warm ? `rgba(122,104,128,${alpha * 0.5})` : `rgba(148,172,196,${alpha * 0.52})`;
      for (const q of puffs) {
        ctx.beginPath(); ctx.ellipse(q.x, q.y + q.r * 0.52, q.r * 1.18, q.r * 0.55, 0, 0, Math.PI * 2); ctx.fill();
      }
      for (const q of puffs) {
        const g = ctx.createRadialGradient(q.x - q.r * 0.32, q.y - q.r * 0.42, q.r * 0.12, q.x, q.y, q.r * 1.08);
        g.addColorStop(0, warm ? `rgba(255,238,224,${alpha})` : `rgba(255,255,255,${alpha})`);
        g.addColorStop(0.62, warm ? `rgba(252,205,190,${alpha * 0.94})` : `rgba(242,248,252,${alpha * 0.94})`);
        g.addColorStop(1, warm ? `rgba(214,164,168,${alpha * 0.55})` : `rgba(205,224,238,${alpha * 0.5})`);
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, Math.PI * 2); ctx.fill();
      }
      // Sunlit rim on the tower tops.
      ctx.strokeStyle = warm ? `rgba(255,214,170,${alpha * 0.75})` : `rgba(255,255,255,${alpha * 0.65})`;
      ctx.lineWidth = Math.max(1.2, w * 0.016);
      for (const q of puffs) {
        ctx.beginPath(); ctx.arc(q.x, q.y, q.r * 0.96, Math.PI * 1.12, Math.PI * 1.72); ctx.stroke();
      }
    }
  }

  let lastRingIndex = 0;
  function drawParticles(c, plane, dt, mission) {
    // Confetti burst the moment a ring is threaded.
    if (mission && mission.ringIndex > lastRingIndex) {
      const ring = mission.rings[lastRingIndex];
      if (ring) for (let i = 0; i < 42; i++) {
        const a = (i / 42) * Math.PI * 2;
        particles.push({
          x: ring.x, y: ring.y, z: ring.z, life: 0.9, max: 0.9, r: 1.5,
          vx: Math.cos(a) * 17, vy: Math.sin(a) * 17, vz: (i % 5 - 2) * 3,
          confetti: ['#ffd34d', '#7be495', '#6fd3e7', '#ff9a8a'][i % 4],
        });
      }
      lastRingIndex = mission.ringIndex;
    }
    if (mission && mission.ringIndex < lastRingIndex) lastRingIndex = mission.ringIndex;
    // Wingtip vortices when she is banked hard and pulling.
    if (Math.abs(plane.bank) > 0.42 && plane.speed > 52 && !plane.onGround) {
      for (const side of [-1, 1]) {
        const rx = Math.cos(plane.heading), rz = -Math.sin(plane.heading);
        particles.push({
          x: plane.x + rx * side * 8.2 - Math.sin(plane.heading) * 2,
          y: plane.y + Math.sin(plane.bank) * side * 2.4,
          z: plane.z + rz * side * 8.2 - Math.cos(plane.heading) * 2,
          life: 1.15, max: 1.15, r: 0.85, vortex: true,
        });
      }
    }
    if (plane.throttle > 0.25 && !plane.crashed) {
      particles.push({
        x: plane.x - Math.sin(plane.heading) * 9, y: plane.y - 1.4,
        z: plane.z - Math.cos(plane.heading) * 9, life: 0.75, max: 0.75,
        r: 1.1 + plane.throttle * 1.4,
      });
    }
    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.life -= dt;
      if (pt.confetti) { pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.z += pt.vz * dt; pt.vy -= dt * 7; }
      else pt.y += dt * 2.2;
      if (pt.life <= 0) { particles.splice(i, 1); continue; }
      const p = project(c, pt.x, pt.y, pt.z);
      if (!p) continue;
      const a = (pt.life / pt.max) * (pt.confetti ? 0.95 : pt.vortex ? 0.34 : 0.13);
      ctx.fillStyle = pt.confetti || `rgba(240,244,246,${a})`;
      if (pt.confetti) ctx.globalAlpha = a;
      ctx.beginPath();
      ctx.arc(p.x, p.y, clamp(pt.r * p.scale * (1.6 - pt.life / pt.max), 1.5, 11), 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (particles.length > 220) particles.splice(0, particles.length - 220);
  }

  function drawPlaneShadow(c, plane) {
    const groundY = Math.max(terrainHeight(plane.x, plane.z), 0);
    const p = project(c, plane.x, groundY + 0.6, plane.z);
    if (!p) return;
    const agl = plane.y - groundY;
    const alpha = clamp(0.42 - agl / 900, 0, 0.42);
    if (alpha <= 0.01) return;
    ctx.fillStyle = `rgba(10,24,20,${alpha})`;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, Math.max(4, p.scale * 13), Math.max(1.5, p.scale * 3.4), 0, 0, Math.PI * 2);
    ctx.fill();
  }

  return {
    // mode: 'chase' | 'cockpit'
    draw({ plane, mission, sky, mode, time, dt }) {
      const c = cameraFor(plane, mode, time, dt);
      drawSkyAndSea(c, sky, plane);
      drawTerrain(c, sky);
      drawRoads(c);
      drawRunway(c, sky, plane, time);
      drawRings(c, mission, time);
      drawScenery(c, sky, time);
      drawPlaneShadow(c, plane);
      drawParticles(c, plane, dt, mission);
      drawClouds(c, sky, dt);
      if (mode === 'chase') {
        drawChasePlane(ctx, plane, time, 14.5);
      } else {
        drawCockpit(ctx, plane, headingDeg(plane), plane.y);
      }
      // Speed streaks at the frame edges when she is really moving.
      if (mode === 'chase' && plane.speed > 84) {
        ctx.strokeStyle = `rgba(255,255,255,${clamp((plane.speed - 84) / 160, 0, 0.3)})`;
        ctx.lineWidth = 2; ctx.lineCap = 'round';
        for (let i = 0; i < 16; i++) {
          const ang = (i / 16) * Math.PI * 2 + 0.2;
          const r0 = 330 + ((i * 67 + Math.floor(time * 22) * 41) % 130);
          const x0 = VIEW_W / 2 + Math.cos(ang) * r0 * 1.35;
          const y0 = VIEW_H / 2 + Math.sin(ang) * r0 * 0.78;
          ctx.beginPath(); ctx.moveTo(x0, y0);
          ctx.lineTo(x0 + Math.cos(ang) * 44, y0 + Math.sin(ang) * 26); ctx.stroke();
        }
      }
      // Gentle vignette for a flown, photographic feel.
      const v = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.42, VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.95);
      v.addColorStop(0, 'rgba(0,0,0,0)');
      v.addColorStop(1, 'rgba(6,12,20,.34)');
      ctx.fillStyle = v;
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      return c;
    },
    projectObjective(c, point) {
      return project(c, point.x, point.y, point.z);
    },
    bearingTo(plane, point) {
      return wrapAngle(Math.atan2(point.x - plane.x, point.z - plane.z) - plane.heading);
    },
  };
}
