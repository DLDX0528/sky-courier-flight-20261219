// Sky Courier — Ring Runner: shared constants, palettes and mission table.
// One island, three sorties. Everything is generated in code: no assets,
// no network, no library. The renderer is a small software 3D pipeline on
// a 2D canvas (heightfield terrain, billboards, vector aircraft).

export const VIEW_W = 1280;
export const VIEW_H = 720;
export const FOCAL = 760;              // perspective focal length in pixels
export const WORLD_R = 5200;           // island radius in metres
export const SEA_Y = 0;
export const GRAVITY = 9.81;

// The home strip: a paved runway on the flat south shore, heading north.
export const RUNWAY = {
  x: 0, z: 0, heading: 0, length: 900, width: 46, elev: 14,
  thresholdZ: -450, farZ: 450,
};

// Sky / light palettes per time of day. Missions pick one.
export const SKIES = {
  dawn: {
    top: '#31598f', mid: '#8fb8d8', horizon: '#ffd9a3', sun: '#ffe3ae',
    sunAz: 0.9, sunEl: 0.16, fog: [248, 211, 168], fogNear: 3000, fogFar: 8000,
    sea: '#276b8c', seaHi: '#93d2de', ambient: 0.9,
  },
  noon: {
    top: '#1f63c8', mid: '#6fb2ec', horizon: '#e3f3f8', sun: '#fff6d8',
    sunAz: 2.4, sunEl: 0.95, fog: [214, 238, 248], fogNear: 3800, fogFar: 9500,
    sea: '#17769e', seaHi: '#9fe0ee', ambient: 1.04,
  },
  dusk: {
    top: '#25255c', mid: '#9a5578', horizon: '#ffb066', sun: '#ffc07d',
    sunAz: -1.25, sunEl: 0.07, fog: [246, 168, 116], fogNear: 2600, fogFar: 7200,
    sea: '#2e4d6e', seaHi: '#f2a56e', ambient: 0.8,
  },
};

// Terrain colour ramp by height above sea level (metres) and slope.
export const TERRAIN_RAMP = [
  [-40, [38, 92, 110]],   // deep shelf
  [-4,  [64, 140, 150]],  // shallows
  [2,   [232, 214, 160]], // sand
  [10,  [132, 196, 98]],  // meadow
  [70,  [82, 164, 80]],   // fields
  [170, [54, 128, 70]],   // forest green
  [300, [116, 108, 96]],  // rock
  [430, [150, 146, 140]], // high rock
  [560, [240, 244, 248]], // snow cap
];

// Three sorties with different goals. Ring courses and drop zones are
// laid out in missions.js from these seeds.
export const MISSIONS = [
  {
    id: 'rings', name: 'Ring Runner', sky: 'noon', seed: 11,
    brief: 'Thread every glowing ring over the island, then land back on the home strip.',
    goal: 'rings', ringCount: 8, fuel: 100, timeLimit: 420,
    start: { x: 0, y: 320, z: -1500, heading: 0, speed: 62 },
  },
  {
    id: 'cargo', name: 'Cargo Drop', sky: 'dawn', seed: 27,
    brief: 'Carry three supply crates to the marked villages. Press X to drop, mind the wind.',
    goal: 'cargo', crates: 3, fuel: 100, timeLimit: 480,
    start: { x: -900, y: 380, z: -1700, heading: 0.5, speed: 64 },
  },
  {
    id: 'dusk', name: 'Sunset Landing', sky: 'dusk', seed: 5,
    brief: 'One golden approach: descend through the last light and grease it onto the strip.',
    goal: 'landing', fuel: 42, timeLimit: 300,
    start: { x: 1500, y: 520, z: -2600, heading: -0.42, speed: 68 },
  },
];

export const PLANE = {
  maxSpeed: 118,        // m/s at full throttle, level
  stallSpeed: 34,       // below this the wing lets go
  rotateSpeed: 40,
  maxBank: 1.15,        // radians
  maxPitch: 0.62,
  fuelBurn: 0.055,      // percent per second at full throttle
};

export const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const wrapAngle = (a) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};
// Deterministic hash noise so the island is the same every flight.
export function hash2(x, z) {
  let h = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return h - Math.floor(h);
}
export function smoothNoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  return lerp(
    lerp(hash2(xi, zi), hash2(xi + 1, zi), u),
    lerp(hash2(xi, zi + 1), hash2(xi + 1, zi + 1), u), v);
}
