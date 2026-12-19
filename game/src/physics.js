// Flight model: a forgiving arcade wing with real consequences.
// Throttle sets energy, bank turns, pitch trades speed for height.
// Stall, gear drag, flap lift, wind drift, fuel burn and hull damage
// turn every sortie into decisions, but the aeroplane always answers.
import { PLANE, RUNWAY, clamp, wrapAngle } from './config.js';
import { terrainHeight, isOverRunway } from './terrain.js';

export function createPlane(start) {
  return {
    x: start.x, y: start.y, z: start.z,
    heading: start.heading, pitch: 0, bank: 0,
    speed: start.speed, throttle: 0.62,
    gearDown: false, flaps: 0,           // flaps 0..2
    fuel: 100, hull: 100, stalled: false,
    onGround: false, crashed: false, landed: false,
    vy: 0, gLoad: 1, propAngle: 0, brake: false,
    windX: 3.5, windZ: -1.5,             // a steady sea breeze
    touchSink: 0, touchSpeed: 0,
  };
}

// controls: { pitch, roll, rudder, throttleDelta, brake } each -1..1-ish
export function stepPlane(p, controls, dt, events) {
  if (p.crashed) return;
  p.throttle = clamp(p.throttle + controls.throttleDelta * dt * 0.55, 0, 1);
  p.brake = controls.brake;

  // --- attitude -------------------------------------------------------
  const authority = clamp(p.speed / 55, 0.25, 1.15);
  const targetBank = controls.roll * PLANE.maxBank;
  p.bank += (targetBank - p.bank) * Math.min(1, dt * 3.2 * authority);
  const pitchRate = controls.pitch * 0.55 * authority;
  p.pitch = clamp(p.pitch + pitchRate * dt, -PLANE.maxPitch, PLANE.maxPitch);
  if (Math.abs(controls.pitch) < 0.05) p.pitch += (0 - p.pitch) * dt * 0.35;

  // Coordinated turn from bank, plus a whisper of rudder.
  const turnRate = (9.81 * Math.tan(p.bank)) / Math.max(p.speed, 26);
  p.heading = wrapAngle(p.heading + (turnRate + controls.rudder * 0.12) * dt);
  p.gLoad = 1 / Math.max(Math.cos(p.bank), 0.45);

  // --- energy ---------------------------------------------------------
  const thrust = p.throttle * 26;
  const dragK = 0.0019 + (p.gearDown ? 0.00045 : 0) + p.flaps * 0.00035;
  const drag = dragK * p.speed * p.speed;
  const climbCost = Math.sin(p.pitch) * 9.81;
  p.speed += (thrust - drag - climbCost) * dt;
  if (p.onGround && p.brake) p.speed -= 14 * dt;
  p.speed = clamp(p.speed, 0, 150);

  // --- stall ----------------------------------------------------------
  const stallAt = PLANE.stallSpeed - p.flaps * 4;
  p.stalled = !p.onGround && p.speed < stallAt;
  if (p.stalled) {
    p.pitch = clamp(p.pitch - dt * 0.7, -0.7, PLANE.maxPitch);
    if (events) events.push('stall');
  }

  // --- motion ---------------------------------------------------------
  const liftSink = p.stalled ? -13 : 0;
  p.vy = Math.sin(p.pitch) * p.speed + liftSink;
  const groundH = Math.max(terrainHeight(p.x, p.z), 0);
  if (p.onGround) {
    p.vy = 0;
    if (p.speed > PLANE.rotateSpeed - p.flaps * 3 && controls.pitch > 0.25) {
      p.onGround = false;
      p.pitch = Math.max(p.pitch, 0.12);
      if (events) events.push('liftoff');
    }
  }
  const fwd = Math.cos(p.pitch) * p.speed;
  p.x += (Math.sin(p.heading) * fwd + p.windX * (p.onGround ? 0 : 1)) * dt;
  p.z += (Math.cos(p.heading) * fwd + p.windZ * (p.onGround ? 0 : 1)) * dt;
  p.y += p.vy * dt;

  // --- fuel -----------------------------------------------------------
  if (p.fuel > 0) p.fuel = Math.max(0, p.fuel - PLANE.fuelBurn * (0.25 + p.throttle) * dt * 10);
  if (p.fuel <= 0) p.throttle = Math.max(0, p.throttle - dt * 0.4);

  p.propAngle += dt * (6 + p.throttle * 46);

  // --- ground contact ---------------------------------------------------
  const floorY = groundH + 2.2;
  if (!p.onGround && p.y <= floorY) {
    p.touchSink = p.vy;
    p.touchSpeed = p.speed;
    const onStrip = isOverRunway(p.x, p.z);
    const gentle = p.vy > -4.2 && Math.abs(p.bank) < 0.28;
    if (onStrip && p.gearDown && gentle && p.speed < 82) {
      p.onGround = true; p.y = floorY; p.pitch = 0; p.bank *= 0.4;
      if (events) events.push(p.vy > -1.6 ? 'greased' : 'landed');
    } else if (groundH > 1 && p.gearDown && p.vy > -2.4 && p.speed < 52 && Math.abs(p.bank) < 0.2) {
      p.onGround = true; p.y = floorY; p.pitch = 0;
      p.hull -= 12;
      if (events) events.push('rough-field');
    } else {
      p.crashed = true; p.y = floorY; p.hull = Math.max(0, p.hull - 100);
      if (events) events.push(groundH <= 1 ? 'ditched' : 'crashed');
    }
  }
  if (p.onGround) {
    p.y = Math.max(terrainHeight(p.x, p.z), 0) + 2.2;
    if (p.speed < 3) p.speed = Math.max(0, p.speed - dt * 4);
    if (p.speed < 0.5 && isOverRunway(p.x, p.z)) p.landed = true;
  }
  // Soft world edge: a gentle headwind wall far out at sea.
  const d = Math.hypot(p.x, p.z);
  if (d > 6800) { p.x *= 6800 / d; p.z *= 6800 / d; }
}

export function altitudeAgl(p) {
  return Math.max(0, p.y - Math.max(terrainHeight(p.x, p.z), 0));
}
export function headingDeg(p) {
  return ((p.heading * 180 / Math.PI) % 360 + 360) % 360;
}
export { RUNWAY };
