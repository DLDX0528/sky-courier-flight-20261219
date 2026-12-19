// Sorties: ring courses, cargo drops and the sunset approach.
// Each mission is a small state machine over the same island; scoring
// rewards clean flying (centred rings, tight drops, greased landings)
// and punishes hull damage, so throttle and turn discipline pay.
import { RUNWAY, clamp } from './config.js';
import { terrainHeight } from './terrain.js';

function ringCourse(count, seed) {
  // A hand-laid tour: out over the bay, around the cone, home downwind.
  const pts = [
    [0, 300, -600], [700, 340, 500], [1500, 420, 1400], [900, 560, 2400],
    [-200, 640, 3000], [-1300, 480, 2100], [-1700, 360, 800], [-700, 280, -500],
    [0, 220, -1250], [450, 300, 200],
  ];
  // Gates tighten as the course goes on: 54 m of welcome, 38 m of nerve.
  return pts.slice(0, count).map(([x, y, z], i) => ({
    x, y, z, r: Math.round(54 - (16 * i) / Math.max(1, count - 1)), id: i, passed: false, seed: seed + i,
  }));
}

function dropZones() {
  return [
    { x: -1650, z: 350, name: 'West Village', r: 130, done: false },
    { x: 1750, z: 1150, name: 'East Village', r: 130, done: false },
    { x: 620, z: -2350, name: 'Lighthouse Point', r: 120, done: false },
  ].map((d) => ({ ...d, y: Math.max(terrainHeight(d.x, d.z), 2) }));
}

export function createMission(def) {
  const m = {
    def, state: 'flying', score: 0, time: 0, message: '', messageT: 0,
    rings: def.goal === 'rings' ? ringCourse(def.ringCount, def.seed) : [],
    ringIndex: 0,
    zones: def.goal === 'cargo' ? dropZones() : [],
    cratesLeft: def.crates || 0, crates: [], // falling crates {x,y,z,vy}
    landed: false, finished: false, grade: '', streak: 0, bestStreak: 0,
    landing: null, // {label, bonus, sink, speed, offset} once down
  };
  if (def.goal === 'landing') {
    m.rings = [{ x: 0, y: 190, z: -1900, r: 60, id: 0, passed: false, seed: 1 }];
  }
  return m;
}

export function objectivePoint(m, plane) {
  if (m.def.goal === 'rings' || m.def.goal === 'landing') {
    const ring = m.rings[m.ringIndex];
    if (ring) return { x: ring.x, y: ring.y, z: ring.z, label: m.def.goal === 'landing' ? 'FINAL GATE' : `RING ${m.ringIndex + 1}/${m.rings.length}` };
    return { x: RUNWAY.x, y: RUNWAY.elev + 30, z: RUNWAY.thresholdZ + 200, label: 'LAND ON THE STRIP' };
  }
  const zone = m.zones.find((z) => !z.done);
  if (zone) return { x: zone.x, y: zone.y + 40, z: zone.z, label: `DROP: ${zone.name.toUpperCase()}` };
  return { x: RUNWAY.x, y: RUNWAY.elev + 30, z: RUNWAY.thresholdZ + 200, label: 'RETURN & LAND' };
}

function say(m, text) { m.message = text; m.messageT = 3.2; }

export function dropCrate(m, plane) {
  if (m.def.goal !== 'cargo' || m.cratesLeft <= 0 || plane.onGround) return false;
  m.cratesLeft--;
  m.crates.push({
    x: plane.x, y: plane.y - 3, z: plane.z,
    vx: Math.sin(plane.heading) * plane.speed * 0.92,
    vz: Math.cos(plane.heading) * plane.speed * 0.92, vy: plane.vy,
    chute: false, landed: false,
  });
  say(m, 'Crate away!');
  return true;
}

// Advance objectives; returns event strings for sound / banners.
export function stepMission(m, plane, dt) {
  const events = [];
  if (m.finished) return events;
  m.time += dt;
  if (m.messageT > 0) m.messageT -= dt;

  // Rings: pass through the disc, scored by how centred the crossing is.
  const ring = m.rings[m.ringIndex];
  if (ring) {
    const d = Math.hypot(plane.x - ring.x, plane.y - ring.y, plane.z - ring.z);
    if (d < ring.r) {
      ring.passed = true;
      const centred = clamp(1 - d / ring.r, 0, 1);
      // Centred crossings build a streak multiplier; sloppy ones reset it.
      m.streak = centred > 0.45 ? m.streak + 1 : 0;
      m.bestStreak = Math.max(m.bestStreak, m.streak);
      const mult = 1 + Math.min(m.streak, 6) * 0.12;
      const pts = Math.round((400 + centred * 600) * mult);
      m.score += pts;
      m.ringIndex++;
      say(m, centred > 0.72
        ? (m.streak > 1 ? `Dead centre ×${m.streak} streak! +${pts}` : `Dead centre! +${pts}`)
        : `Ring clear +${pts}`);
      events.push('ring');
    }
  }

  // Falling crates drift with the breeze once the chute opens.
  for (const c of m.crates) {
    if (c.landed) continue;
    c.vy = Math.max(c.vy - 9.81 * dt, c.chute ? -6.5 : -40);
    if (!c.chute && c.vy < -9) c.chute = true;
    if (c.chute) { c.vx += (plane.windX - c.vx) * dt * 0.8; c.vz += (plane.windZ - c.vz) * dt * 0.8; }
    c.x += c.vx * dt; c.z += c.vz * dt; c.y += c.vy * dt;
    const ground = Math.max(terrainHeight(c.x, c.z), 0);
    if (c.y <= ground + 1) {
      c.y = ground + 1; c.landed = true;
      const zone = m.zones.find((z) => !z.done && Math.hypot(c.x - z.x, c.z - z.z) < z.r);
      if (zone) {
        zone.done = true;
        const dist = Math.hypot(c.x - zone.x, c.z - zone.z);
        const pts = Math.round(1200 - dist * 5);
        m.score += pts;
        say(m, `${zone.name} supplied! +${pts}`);
        events.push('delivery');
      } else {
        say(m, 'Crate lost in the fields…');
        events.push('miss');
      }
    }
  }

  if (plane.crashed) {
    m.finished = true; m.state = 'crashed';
    m.grade = 'The island keeps the aeroplane.';
    events.push('finish');
  } else if (plane.landed) {
    const goalsDone =
      (m.def.goal === 'rings' && m.ringIndex >= m.rings.length) ||
      (m.def.goal === 'cargo' && m.zones.every((z) => z.done)) ||
      m.def.goal === 'landing';
    const timeBonus = Math.max(0, Math.round((m.def.timeLimit - m.time) * 2));
    const hullBonus = Math.round(plane.hull * 6);
    // Touchdown quality: sink, speed and centreline, judged like a checkride.
    const sink = Math.abs(plane.touchSink || 0);
    const offset = Math.abs(plane.x - RUNWAY.x);
    const q = clamp(1 - sink / 4.2, 0, 1) * 0.55
      + clamp(1 - Math.abs((plane.touchSpeed || 50) - 46) / 34, 0, 1) * 0.25
      + clamp(1 - offset / (RUNWAY.width / 2), 0, 1) * 0.2;
    const label = q > 0.86 ? 'GREASED IT' : q > 0.68 ? 'SMOOTH' : q > 0.45 ? 'FIRM' : 'HEAVY ARRIVAL';
    m.landing = { label, bonus: Math.round(q * 900), sink, speed: plane.touchSpeed || 0, offset };
    m.score += 800 + timeBonus + hullBonus + m.landing.bonus;
    m.finished = true; m.state = goalsDone ? 'complete' : 'landed-early';
    m.grade = goalsDone
      ? `${m.landing.label} — touchdown +${m.landing.bonus} · time +${timeBonus} · hull +${hullBonus}` +
        (m.bestStreak > 1 ? ` · best streak ×${m.bestStreak}` : '')
      : `Home safe (${m.landing.label.toLowerCase()}), but the job is unfinished.`;
    events.push('finish');
  } else if (m.time > m.def.timeLimit) {
    say(m, 'Light is fading — head home.');
  }
  return events;
}
