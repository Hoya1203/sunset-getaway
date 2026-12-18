// Arcade car physics for SUNSET GETAWAY.
// Pure simulation step (no DOM) so it can be unit-tested and runs identically everywhere.

import { clamp, CITY_X0, CITY_Y0, CITY_X1, CITY_Y1, SAND_MARGIN } from './config.js';

export const UPGRADES = {
  engine: { key: 'engine', name: 'Engine', icon: 'ENG', base: 320, max: 4, desc: '+8.5% top speed, +9% acceleration per level' },
  tires: { key: 'tires', name: 'Tires', icon: 'TIR', base: 280, max: 4, desc: '+12% grip, sharper steering per level' },
  nitro: { key: 'nitro', name: 'Nitro', icon: 'NOS', base: 240, max: 4, desc: '+30 nitro tank, faster recharge per level' },
  armor: { key: 'armor', name: 'Body Kit', icon: 'ARM', base: 260, max: 4, desc: '+30 chassis integrity per level' },
};
export const UPGRADE_ORDER = ['engine', 'tires', 'nitro', 'armor'];

export function upgradeCost(key, level) {
  const u = UPGRADES[key];
  return Math.round((u.base * (level + 1)) / 10) * 10;
}

export function carSpec(upgrades = {}) {
  const eng = upgrades.engine || 0, tires = upgrades.tires || 0, nitro = upgrades.nitro || 0, armor = upgrades.armor || 0;
  return {
    maxSpeed: 430 * (1 + 0.085 * eng),
    accel: 560 * (1 + 0.09 * eng),
    brake: 980,
    reverseAccel: 300,
    reverseMax: 190,
    turnRate: 3.1 * (1 + 0.03 * tires),
    grip: 7.2 * (1 + 0.12 * tires),
    handbrakeGrip: 1.9,
    drag: 0.42,
    maxHp: 100 + 30 * armor,
    nitroMax: 100 + 30 * nitro,
    nitroRegen: 5 + 2 * nitro,
    nitroDrain: 34,
    boostSpeed: 1.28,
    boostAccel: 1.45,
  };
}

export function createCar(x, y, angle, spec, r = 19) {
  return {
    x, y, angle, vx: 0, vy: 0, r,
    spec: spec || carSpec(),
    hp: (spec || carSpec()).maxHp,
    maxHp: (spec || carSpec()).maxHp,
    nitro: (spec || carSpec()).nitroMax,
    surface: 1,
    slip: 0,
    drifting: false,
  };
}

export function forwardSpeed(car) {
  return car.vx * Math.cos(car.angle) + car.vy * Math.sin(car.angle);
}

export function stepCar(car, input, dt, env) {
  const spec = car.spec;
  const cos = Math.cos(car.angle), sin = Math.sin(car.angle);
  let vf = car.vx * cos + car.vy * sin;
  let vr = -car.vx * sin + car.vy * cos;

  const thr = clamp(input.throttle || 0, -1, 1);
  const steer = clamp(input.steer || 0, -1, 1);
  const boost = !!input.boost;
  const handbrake = !!input.handbrake;

  // --- longitudinal ---
  let acc = 0;
  if (thr > 0) acc = spec.accel * (boost ? spec.boostAccel : 1) * thr;
  else if (thr < 0) acc = vf > 30 ? spec.brake * thr : spec.reverseAccel * thr;
  vf += acc * dt;
  vf -= vf * spec.drag * dt;
  if (thr === 0) vf -= vf * 0.75 * dt;
  if (handbrake) vf -= vf * 0.55 * dt;

  const surface = car.surface || 1;
  const topSpeed = spec.maxSpeed * (boost ? spec.boostSpeed : 1) * surface;
  if (vf > topSpeed) vf = topSpeed;
  if (vf < -spec.reverseMax * surface) vf = -spec.reverseMax * surface;
  if (Math.abs(vf) < 2 && thr === 0) vf = 0;

  // --- steering (speed-sensitive, reversed when going backwards) ---
  const speedForSteer = Math.min(1, Math.abs(vf) / 150);
  const damp = 1 - 0.28 * Math.min(1, Math.abs(vf) / (spec.maxSpeed * 1.2));
  car.angle += steer * spec.turnRate * speedForSteer * damp * (vf >= 0 ? 1 : -1) * dt;

  // --- lateral grip / drift ---
  const grip = handbrake ? spec.handbrakeGrip : spec.grip;
  vr *= Math.exp(-grip * dt);
  car.slip = Math.abs(vr);
  car.drifting = car.slip > 70 && Math.abs(vf) > 130;

  // recompose world velocity (forward = (cos,sin), right = (-sin,cos))
  car.vx = cos * vf - sin * vr;
  car.vy = sin * vf + cos * vr;

  // --- integrate ---
  car.x += car.vx * dt;
  car.y += car.vy * dt;

  return resolveCollisions(car, env);
}

// Circle-vs-AABB collision resolution against buildings + drivable-area bounds.
// Returns { impact } — the largest impact speed this step (0 when clean).
export function resolveCollisions(car, env) {
  let impact = 0;
  const r = car.r;

  // drivable rectangle (city + sand strip around it)
  const minX = CITY_X0 - SAND_MARGIN + r, maxX = CITY_X1 + SAND_MARGIN - r;
  const minY = CITY_Y0 - SAND_MARGIN + r, maxY = CITY_Y1 + SAND_MARGIN - r;
  if (car.x < minX) { car.x = minX; if (car.vx < 0) { impact = Math.max(impact, -car.vx); car.vx = -car.vx * 0.25; } }
  if (car.x > maxX) { car.x = maxX; if (car.vx > 0) { impact = Math.max(impact, car.vx); car.vx = -car.vx * 0.25; } }
  if (car.y < minY) { car.y = minY; if (car.vy < 0) { impact = Math.max(impact, -car.vy); car.vy = -car.vy * 0.25; } }
  if (car.y > maxY) { car.y = maxY; if (car.vy > 0) { impact = Math.max(impact, car.vy); car.vy = -car.vy * 0.25; } }

  const near = env && env.collidersNear ? env.collidersNear(car.x, car.y, r + 4) : [];
  for (const c of near) {
    const cx = clamp(car.x, c.x, c.x + c.w);
    const cy = clamp(car.y, c.y, c.y + c.h);
    let dx = car.x - cx, dy = car.y - cy;
    let d2 = dx * dx + dy * dy;
    if (d2 >= r * r) continue;

    let nx, ny, pen;
    if (d2 > 1e-6) {
      const d = Math.sqrt(d2);
      nx = dx / d; ny = dy / d; pen = r - d;
    } else {
      // centre is inside the AABB: push out along the nearest face
      const left = car.x - c.x, right = c.x + c.w - car.x;
      const top = car.y - c.y, bottom = c.y + c.h - car.y;
      const m = Math.min(left, right, top, bottom);
      if (m === left) { nx = -1; ny = 0; pen = left + r; }
      else if (m === right) { nx = 1; ny = 0; pen = right + r; }
      else if (m === top) { nx = 0; ny = -1; pen = top + r; }
      else { nx = 0; ny = 1; pen = bottom + r; }
    }
    car.x += nx * pen;
    car.y += ny * pen;
    const vn = car.vx * nx + car.vy * ny;
    if (vn < 0) {
      impact = Math.max(impact, -vn);
      const rest = 0.28;
      car.vx -= (1 + rest) * vn * nx;
      car.vy -= (1 + rest) * vn * ny;
      // scrub some tangential speed on impact
      car.vx *= 0.9; car.vy *= 0.9;
    }
  }
  return { impact };
}
