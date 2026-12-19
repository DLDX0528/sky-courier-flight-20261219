// The island: one analytic heightfield shared by rendering, collision and
// the minimap, so what you see is exactly what you can hit. A volcanic
// cone in the north, rolling fields, a flattened apron for the runway.
import { RUNWAY, TERRAIN_RAMP, clamp, lerp, smoothNoise, hash2 } from './config.js';

function fbm(x, z, octaves) {
  let sum = 0, amp = 1, freq = 1, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += smoothNoise(x * freq, z * freq) * amp;
    norm += amp; amp *= 0.5; freq *= 2.03;
  }
  return sum / norm;
}

// Height in metres above sea level at world (x, z). North is +z.
export function terrainHeight(x, z) {
  const d = Math.hypot(x, z - 500);
  // Island dome with a ragged coastline.
  const coast = 4300 + (fbm(x * 0.00035 + 9, z * 0.00035 + 3, 3) - 0.5) * 1500;
  let h = Math.max(0, 1 - d / coast);
  h = Math.pow(h, 1.6) * 300;
  // The northern cone (Mount Courier) with a crater dip.
  const cd = Math.hypot(x - 500, z - 2700);
  const cone = Math.max(0, 1 - cd / 1900);
  h += Math.pow(cone, 1.8) * 520;
  if (cd < 260) h -= (1 - cd / 260) * 55;
  // Rolling detail, stronger inland.
  const inland = clamp(h / 120, 0, 1);
  h += (fbm(x * 0.0016, z * 0.0016, 4) - 0.5) * 130 * inland;
  h += (fbm(x * 0.006 + 40, z * 0.006, 3) - 0.5) * 22 * inland;
  // A river valley carving down the west side to a bay.
  const river = Math.exp(-Math.pow((x + 1500 + Math.sin(z * 0.0009) * 500) / 260, 2));
  h -= river * clamp(h, 0, 90) * 0.75;
  // Flatten the airfield apron and the long southern approach corridor,
  // so final approach to runway 36 crosses flat fields, not a ridge.
  const ax = Math.abs(x - RUNWAY.x);
  const azNorm = z < RUNWAY.z ? Math.abs(z - RUNWAY.z) / 2700 : Math.abs(z - RUNWAY.z) / 950;
  const apron = clamp(1 - Math.max(ax / 560, azNorm), 0, 1);
  let flat = apron * apron * (3 - 2 * apron);
  // Approach corridor: strongly flat within 700 m of the centreline,
  // from 3 km south of the threshold to just past the far end.
  const corrX = clamp(1 - ax / 720, 0, 1);
  const corrZ = clamp(1 - Math.max(0, -3000 - z, z - 700) / 900, 0, 1);
  const corridor = (corrX * corrX * (3 - 2 * corrX)) * (corrZ * corrZ * (3 - 2 * corrZ));
  flat = Math.max(flat, corridor * 0.94);
  h = lerp(h, RUNWAY.elev, flat);
  // Sink below the sea away from the island.
  if (d > coast) h = lerp(h, -46, clamp((d - coast) / 900, 0, 1));
  return h;
}

export function isOverRunway(x, z) {
  return Math.abs(x - RUNWAY.x) < RUNWAY.width / 2 &&
         z > RUNWAY.thresholdZ && z < RUNWAY.farZ;
}

// Colour for a terrain facet: ramp by height, shaded by slope and by a
// checker of farm fields on the low flat land.
export function terrainColor(x, z, h, slope, sky, light = 1) {
  let c = TERRAIN_RAMP[TERRAIN_RAMP.length - 1][1];
  for (let i = 1; i < TERRAIN_RAMP.length; i++) {
    if (h <= TERRAIN_RAMP[i][0]) {
      const [h0, c0] = TERRAIN_RAMP[i - 1];
      const [h1, c1] = TERRAIN_RAMP[i];
      const t = clamp((h - h0) / (h1 - h0), 0, 1);
      c = [lerp(c0[0], c1[0], t), lerp(c0[1], c1[1], t), lerp(c0[2], c1[2], t)];
      break;
    }
  }
  // Patchwork fields: two greens and a wheat tone in 240 m squares.
  if (h > 6 && h < 110 && slope < 0.22) {
    const fx = Math.floor(x / 230), fz = Math.floor(z / 230);
    const pick = ((fx * 7 + fz * 13) % 5 + 5) % 5;
    if (pick === 0) c = [178, 160, 94];
    else if (pick === 1) c = [92, 172, 78];
    else if (pick === 2) c = [150, 198, 88];
    else if (pick === 3) c = [70, 140, 92];
  }
  if (slope > 0.8 && h > 80) c = [132, 122, 108];       // bare rock faces
  // Woodland mottling and meadow grain so facets never read as flat cards.
  const grain = hash2(Math.floor(x / 95), Math.floor(z / 95));
  const wood = smoothNoise(x * 0.0011 + 31, z * 0.0011);
  if (h > 45 && h < 300 && slope < 0.75 && wood > 0.58) {
    const t = clamp((wood - 0.58) * 2.4, 0, 0.72);
    c = [lerp(c[0], 34, t), lerp(c[1], 96, t), lerp(c[2], 52, t)];
  }
  if (h > 3 && h < 46 && slope < 0.3 && grain > 0.86) c = [238, 220, 150]; // pale shore grass
  const shade = clamp((1.08 - slope * 0.55) * light, 0.42, 1.24) * sky.ambient * (0.92 + grain * 0.16);
  return [clamp(c[0] * shade, 0, 255), clamp(c[1] * shade, 0, 255), clamp(c[2] * shade, 0, 255)];
}

// Scenery anchors, generated once: pines on the slopes, houses in two
// villages, a lighthouse on the south point, wind turbines on the ridge.
export function buildScenery() {
  const items = [];
  let seed = 1234567;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 2600; i++) {
    const x = (rnd() - 0.5) * 8200, z = (rnd() - 0.5) * 8200 + 500;
    const h = terrainHeight(x, z);
    if (h > 18 && h < 340 && Math.abs(x) > 320) {
      items.push({ kind: rnd() > 0.34 ? 'pine' : 'tree', x, z, y: h, s: 0.9 + rnd() * 1.15, rot: rnd() * 6.28, hue: rnd() });
    }
  }
  const villages = [[-1650, 350], [1750, 1150]];
  for (const [vx, vz] of villages) {
    for (let i = 0; i < 44; i++) {
      const x = vx + (rnd() - 0.5) * 520, z = vz + (rnd() - 0.5) * 520;
      const h = terrainHeight(x, z);
      if (h > 4 && h < 120) items.push({ kind: 'house', x, z, y: h, s: 0.9 + rnd() * 0.7, rot: rnd() * 6.28, hue: rnd() });
    }
  }
  items.push({ kind: 'lighthouse', x: 620, z: -2350, y: Math.max(terrainHeight(620, -2350), 6), s: 1, rot: 0 });
  for (let i = 0; i < 5; i++) {
    const x = -1900 + i * 420, z = 2050 + Math.sin(i * 1.7) * 260;
    items.push({ kind: 'turbine', x, z, y: terrainHeight(x, z), s: 1, rot: i });
  }
  // Airfield furniture: hangar, tower, windsock, fuel drums.
  items.push({ kind: 'hangar', x: -190, z: -260, y: RUNWAY.elev, s: 1, rot: 0.2 });
  items.push({ kind: 'tower', x: 170, z: -120, y: RUNWAY.elev, s: 1, rot: 0 });
  items.push({ kind: 'windsock', x: 90, z: 300, y: RUNWAY.elev, s: 1, rot: 0 });
  // Harbour life and one cheerful balloon over the bay.
  for (const [x, z, rot] of [[-2900, -1500, 0.7], [2500, -2100, -0.5], [3300, 900, 1.9], [-3400, 1700, 2.6]]) {
    items.push({ kind: 'boat', x, z, y: 0, s: 1, rot, hue: rnd() });
  }
  items.push({ kind: 'balloon', x: 1450, z: -1750, y: 520, s: 1, rot: 0, hue: 0.4 });
  items.push({ kind: 'balloon', x: -2550, z: 1250, y: 610, s: 0.8, rot: 0, hue: 0.85 });
  return items;
}

// Puffy billboard clouds drifting slowly east, in two altitude bands.
export function buildClouds() {
  const clouds = [];
  let seed = 987654;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 34; i++) {
    clouds.push({
      x: (rnd() - 0.5) * 14000, z: (rnd() - 0.5) * 14000,
      y: 780 + rnd() * 620, s: 200 + rnd() * 340, puffs: 7 + Math.floor(rnd() * 6),
      seed: rnd() * 100,
    });
  }
  return clouds;
}
