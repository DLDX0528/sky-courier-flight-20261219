// Sky Courier — Ring Runner. Main loop and screens.
// Title (live island backdrop) → pick a sortie → fly it → debrief.
// Cameras: chase and cockpit (C). Deterministic ?shot= scenes exist so
// the maker can photograph the game exactly as players see it.
import { VIEW_W, VIEW_H, MISSIONS, SKIES, clamp } from './config.js';
import { createPlane, stepPlane } from './physics.js';
import { createMission, stepMission, objectivePoint, dropCrate } from './missions.js';
import { createInput } from './input.js';
import { createRenderer } from './render.js';
import { drawHud } from './hud.js';
import { createAudio } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const input = createInput(canvas);
const renderer = createRenderer(canvas);
const audio = createAudio();

function fitCanvas() {
  const scale = Math.min(innerWidth / VIEW_W, innerHeight / VIEW_H);
  canvas.style.width = Math.floor(VIEW_W * scale) + 'px';
  canvas.style.height = Math.floor(VIEW_H * scale) + 'px';
}
addEventListener('resize', fitCanvas);
fitCanvas();

const game = {
  screen: 'title',           // title | flying | paused | debrief
  missionIndex: 0,
  plane: null, mission: null, sky: SKIES.noon,
  camera: 'chase', time: 0, stallHornT: 0,
};

function startMission(index) {
  game.missionIndex = index;
  const def = MISSIONS[index];
  game.mission = createMission(def);
  game.plane = createPlane(def.start);
  game.plane.fuel = def.fuel;
  game.sky = SKIES[def.sky];
  game.camera = 'chase';
  game.screen = 'flying';
  audio.unlock();
}

// Title backdrop: Mabel circling the island on her own.
function demoScene(time) {
  if (!game.plane || game.screen === 'title') {
    const def = MISSIONS[0];
    if (!game.mission || game.screen === 'title') {
      game.mission = createMission(def);
      game.sky = SKIES.noon;
    }
    const a = time * 0.045;
    game.plane = createPlane({ x: Math.sin(a) * 2300, y: 460, z: Math.cos(a) * 2300 + 500, heading: a + Math.PI / 2, speed: 66 });
    game.plane.bank = 0.34;
    game.plane.throttle = 0.66;
    game.plane.propAngle = time * 38;
  }
}

function handleActions() {
  while (input.actions.length) {
    const action = input.actions.shift();
    if (game.screen === 'title') {
      if (action === 'mission1') startMission(0);
      else if (action === 'mission2') startMission(1);
      else if (action === 'mission3') startMission(2);
      else if (action === 'confirm' || action === 'click') startMission(game.missionIndex);
    } else if (game.screen === 'flying') {
      const p = game.plane;
      if (action === 'gear' && !p.onGround) p.gearDown = !p.gearDown;
      else if (action === 'flaps') p.flaps = (p.flaps + 1) % 3;
      else if (action === 'camera') game.camera = game.camera === 'chase' ? 'cockpit' : 'chase';
      else if (action === 'drop') { if (dropCrate(game.mission, p)) audio.event('drop'); }
      else if (action === 'pause') game.screen = 'paused';
      else if (action === 'restart') startMission(game.missionIndex);
      else if (action === 'mute') audio.toggleMute();
      else if (action === 'menu') game.screen = 'title';
    } else if (game.screen === 'paused') {
      if (action === 'pause' || action === 'confirm') game.screen = 'flying';
      else if (action === 'restart') startMission(game.missionIndex);
      else if (action === 'menu') game.screen = 'title';
    } else if (game.screen === 'debrief') {
      if (action === 'restart') startMission(game.missionIndex);
      else if (action === 'confirm') startMission((game.missionIndex + 1) % MISSIONS.length);
      else if (action === 'menu' || action === 'click') game.screen = 'title';
    }
  }
}

function step(dt) {
  game.time += dt;
  handleActions();
  if (game.screen === 'title') { demoScene(game.time); return; }
  if (game.screen !== 'flying') return;
  const controls = input.readControls();
  const events = [];
  stepPlane(game.plane, controls, dt, events);
  events.push(...stepMission(game.mission, game.plane, dt));
  for (const e of events) {
    if (e === 'stall') {
      game.stallHornT -= dt;
      if (game.stallHornT <= 0) { audio.event('stall'); game.stallHornT = 0.85; }
    } else if (e === 'finish') {
      game.screen = 'debrief';
    } else {
      audio.event(e);
    }
  }
  audio.update(game.plane);
}

function drawTitle() {
  ctx.fillStyle = 'rgba(6,16,28,.34)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.shadowColor = 'rgba(0,0,0,.55)';
  ctx.shadowBlur = 14;
  ctx.fillStyle = '#ffd34d';
  ctx.font = '900 30px system-ui, sans-serif';
  ctx.fillText('✈  COURIER ISLAND AIR SERVICE  ✈', VIEW_W / 2, 92);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 92px system-ui, sans-serif';
  ctx.fillText('SKY COURIER', VIEW_W / 2, 178);
  ctx.fillStyle = '#bfeaff';
  ctx.font = '800 34px system-ui, sans-serif';
  ctx.fillText('— RING RUNNER —', VIEW_W / 2, 226);
  ctx.shadowBlur = 0;

  MISSIONS.forEach((def, i) => {
    const w = 356, h = 168;
    const x = VIEW_W / 2 + (i - 1) * (w + 26) - w / 2;
    const y = 286;
    ctx.fillStyle = 'rgba(8,22,38,.78)';
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 16); ctx.fill();
    ctx.strokeStyle = ['#ffd34d', '#ffb37a', '#ff9a8a'][i];
    ctx.lineWidth = 2.4; ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = ['#ffd34d', '#ffb37a', '#ff9a8a'][i];
    ctx.font = '900 15px system-ui, sans-serif';
    ctx.fillText(`SORTIE ${i + 1}  ·  PRESS ${i + 1}`, x + 22, y + 36);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 30px system-ui, sans-serif';
    ctx.fillText(def.name, x + 22, y + 74);
    ctx.fillStyle = 'rgba(226,244,252,.92)';
    ctx.font = '600 16.5px system-ui, sans-serif';
    const words = def.brief.split(' ');
    let line = '', ly = y + 104;
    for (const word of words) {
      if (ctx.measureText(line + word).width > w - 44) {
        ctx.fillText(line, x + 22, ly); ly += 22; line = '';
      }
      line += word + ' ';
    }
    ctx.fillText(line, x + 22, ly);
  });

  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(8,22,38,.72)';
  ctx.beginPath(); ctx.roundRect(VIEW_W / 2 - 520, 492, 1040, 118, 16); ctx.fill();
  ctx.fillStyle = '#eaf7fd';
  ctx.font = '700 19px system-ui, sans-serif';
  ctx.fillText('← → / A D  bank      ↑ ↓ / W S  pitch (stick)      Shift / Ctrl  throttle      Q E  rudder', VIEW_W / 2, 532);
  ctx.fillText('G gear · F flaps · B brake · X drop crate · C camera · drag mouse to steer · wheel = throttle', VIEW_W / 2, 564);
  ctx.fillStyle = '#ffd34d';
  ctx.font = '800 19px system-ui, sans-serif';
  ctx.fillText('Mind your fuel, your hull and the stall — then bring Mabel home to runway 36.', VIEW_W / 2, 596);
}

function drawPaused() {
  ctx.fillStyle = 'rgba(6,16,28,.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 54px system-ui, sans-serif';
  ctx.fillText('PAUSED', VIEW_W / 2, 300);
  ctx.font = '700 21px system-ui, sans-serif';
  ctx.fillStyle = '#dff4fd';
  ctx.fillText('P resume · R restart sortie · Esc title', VIEW_W / 2, 352);
}

function drawDebrief() {
  const m = game.mission, p = game.plane;
  ctx.fillStyle = 'rgba(6,16,28,.5)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const w = 620, h = 330, x = VIEW_W / 2 - w / 2, y = 170;
  ctx.fillStyle = 'rgba(8,22,38,.9)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 20); ctx.fill();
  ctx.strokeStyle = m.state === 'complete' ? '#7be495' : '#ffb37a';
  ctx.lineWidth = 3; ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = m.state === 'complete' ? '#7be495' : '#ffb37a';
  ctx.font = '900 44px system-ui, sans-serif';
  ctx.fillText(m.state === 'complete' ? 'SORTIE COMPLETE' : m.state === 'crashed' ? 'AEROPLANE LOST' : 'BACK ON THE GROUND', VIEW_W / 2, y + 70);
  ctx.fillStyle = '#eaf7fd';
  ctx.font = '600 20px system-ui, sans-serif';
  ctx.fillText(m.grade, VIEW_W / 2, y + 112);
  ctx.font = '900 64px system-ui, sans-serif';
  ctx.fillStyle = '#ffd34d';
  ctx.fillText(String(m.score), VIEW_W / 2, y + 196);
  ctx.font = '700 18px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(226,244,252,.9)';
  const mm = String(Math.floor(m.time / 60)).padStart(2, '0');
  const ss = String(Math.floor(m.time % 60)).padStart(2, '0');
  ctx.fillText(`time ${mm}:${ss}   ·   fuel ${Math.round(p.fuel)}%   ·   hull ${Math.round(p.hull)}%`, VIEW_W / 2, y + 232);
  if (m.landing) {
    ctx.font = '700 16px system-ui, sans-serif';
    ctx.fillStyle = '#9fe8c0';
    ctx.fillText(`touchdown ${m.landing.sink.toFixed(1)} m/s sink · ${Math.round(m.landing.speed * 1.944)} kt · ${Math.round(m.landing.offset)} m off centreline`, VIEW_W / 2, y + 258);
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 20px system-ui, sans-serif';
  ctx.fillText('Enter — next sortie      R — fly it again      Esc — title', VIEW_W / 2, y + 296);
}

function draw(dt) {
  const objective = objectivePoint(game.mission, game.plane);
  const cam = renderer.draw({
    plane: game.plane, mission: game.mission, sky: game.sky,
    mode: game.camera, time: game.time, dt,
  });
  if (game.screen === 'title') { drawTitle(); return; }
  const dist = Math.hypot(objective.x - game.plane.x, objective.z - game.plane.z);
  drawHud(ctx, {
    plane: game.plane, mission: game.mission, objective,
    bearing: renderer.bearingTo(game.plane, objective),
    distToObjective: dist, time: game.time,
  });
  void cam;
  if (game.screen === 'paused') drawPaused();
  if (game.screen === 'debrief') drawDebrief();
}

// --- deterministic photograph scenes (?shot=cover|cockpit|dusk|cargo) --
function setupShot(name) {
  if (name === 'cover') {
    startMission(0);
    Object.assign(game.plane, { x: 470, y: 332, z: 150, heading: 0.57, bank: 0.36, pitch: 0.04, speed: 74, throttle: 0.8 });
    game.mission.rings[0].passed = true; game.mission.ringIndex = 1; game.mission.streak = 2;
    game.mission.score = 1450; game.mission.time = 74;
    game.mission.message = 'Dead centre ×2 streak! +820'; game.mission.messageT = 3;
  } else if (name === 'cockpit') {
    startMission(1);
    Object.assign(game.plane, { x: -1550, y: 445, z: -950, heading: 0.52, bank: 0.16, pitch: 0.02, speed: 64, throttle: 0.68, fuel: 81 });
    game.camera = 'cockpit';
    game.mission.score = 980; game.mission.time = 132; game.mission.cratesLeft = 2;
  } else if (name === 'dusk') {
    startMission(2);
    Object.assign(game.plane, { x: 330, y: 126, z: -1150, heading: -0.23, bank: -0.14, pitch: -0.045, speed: 47, throttle: 0.34, gearDown: true, flaps: 2, fuel: 31 });
    game.mission.ringIndex = 1;
    game.mission.rings[0].passed = true;
    game.mission.score = 860; game.mission.time = 164;
  } else if (name === 'cargo') {
    startMission(1);
    Object.assign(game.plane, { x: -2380, y: 405, z: -120, heading: 1.08, bank: 0.32, pitch: 0.02, speed: 61, throttle: 0.7, fuel: 76 });
    game.mission.score = 1150; game.mission.time = 118; game.mission.cratesLeft = 1;
    game.mission.crates.push({ x: -2215, y: 322, z: -30, vx: 4, vz: 2, vy: -6.5, chute: true, landed: false });
    game.mission.message = 'Crate away!'; game.mission.messageT = 3;
  } else {
    return false;
  }
  game.screen = 'flying';
  game.time = 12.4;
  // Warm the exhaust particles and cloud drift so the frame is alive.
  for (let i = 0; i < 26; i++) draw(1 / 30);
  return true;
}

const shot = new URLSearchParams(location.search).get('shot');
if (shot && setupShot(shot)) {
  draw(1 / 60);
  document.title = 'shot-ready';
} else {
  demoScene(0);
  let last = performance.now();
  const frame = (now) => {
    const dt = clamp((now - last) / 1000, 0, 1 / 20);
    last = now;
    step(dt);
    draw(dt);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
