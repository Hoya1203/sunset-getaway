// Deterministic unit tests for SUNSET GETAWAY — runs directly in a browser (no build tooling).
// Open /tests.html; the page exposes window.__TEST_RESULTS__ for automation.

import { T, M, GRID, PITCH, ROADW, MAP_TILES, TL, nodePos, NODES, SAND_MARGIN, CITY_X0, CITY_X1 } from '../src/config.js';
import { Rng, mulberry32, hashString } from '../src/rng.js';
import { generateCity } from '../src/city.js';
import { findPath, nearestNode, routeTo, polylineLength, randomWalkNodes, pathPoints } from '../src/pathfind.js';
import { carSpec, createCar, stepCar, resolveCollisions, upgradeCost, UPGRADES, UPGRADE_ORDER, forwardSpeed } from '../src/physics.js';
import { Director, rankFor, nextRank, RANKS } from '../src/director.js';
import {
  createMission, tickMission, missionTarget, missionObjective, applyMissionDamage, completionPayout, applyTwist,
} from '../src/missions.js';
import { RadioDJ, districtOf, STATION } from '../src/radio.js';

const results = [];
function test(name, fn) {
  try { fn(); results.push({ name, ok: true }); }
  catch (e) { results.push({ name, ok: false, err: (e && e.message) || String(e) }); }
}
function eq(a, b, msg = '') { if (a !== b) throw new Error(`${msg} expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); }
function ok(v, msg = 'assertion failed') { if (!v) throw new Error(msg); }
function near(a, b, eps, msg = '') { if (Math.abs(a - b) > eps) throw new Error(`${msg} |${a}-${b}| > ${eps}`); }

// ---------------------------------------------------------------------------
test('rng: mulberry32 is deterministic and in [0,1)', () => {
  const a = mulberry32(42), b = mulberry32(42);
  for (let i = 0; i < 100; i++) { const v = a(); eq(v, b(), 'determinism'); ok(v >= 0 && v < 1); }
});
test('rng: Rng helpers stay in range and weighted() respects weights', () => {
  const r = new Rng(7);
  for (let i = 0; i < 500; i++) { const v = r.range(-3, 5); ok(v >= -3 && v <= 5); const n = r.int(2, 4); ok(n >= 2 && n <= 4 && Number.isInteger(n)); }
  let hits = 0; const rr = new Rng(9);
  for (let i = 0; i < 1000; i++) if (rr.weighted([{ w: 9, v: 'a' }, { w: 1, v: 'b' }]) === 'a') hits++;
  ok(hits > 830 && hits < 970, 'weighted roughly 90/10, got ' + hits);
  eq(hashString('abc'), hashString('abc'));
});

// ---------------------------------------------------------------------------
const city = generateCity(88);
test('city: map dimensions and tile array', () => {
  eq(city.tiles.length, MAP_TILES * MAP_TILES);
  eq(city.blocks.length, GRID * GRID);
  eq(city.buildings.length > 80, true, 'has buildings');
  eq(city.poi.length, 12);
});
test('city: POIs sit on distinct blocks and entrances are on the road', () => {
  const seen = new Set();
  for (const p of city.poi) {
    const k = p.bi + ',' + p.bj; ok(!seen.has(k), 'duplicate block ' + k); seen.add(k);
    eq(city.tileAt(p.entrance.x, p.entrance.y), TL.ROAD, p.id + ' entrance on road');
    ok(Math.hypot(p.entrance.x - (p.x0 + 192), p.entrance.y - (p.y0 + 192)) < 260, 'entrance near block');
  }
});
test('city: spawn and spawn node are on road', () => {
  eq(city.tileAt(city.spawn.x, city.spawn.y), TL.ROAD);
  const n = nodePos(4, 4); eq(city.tileAt(n.x, n.y), TL.ROAD);
});
test('city: no building centre is on a road tile', () => {
  for (const b of city.buildings) {
    eq(city.tileAt(b.x + b.w / 2, b.y + b.h / 2) !== TL.ROAD, true, 'building on road');
    ok(b.w > 20 && b.h > 20, 'positive rect');
  }
});
test('city: colliders & spatial hash agree with pointInBuilding / hasLOS', () => {
  const b = city.buildings[0];
  ok(city.pointInBuilding(b.x + b.w / 2, b.y + b.h / 2), 'centre inside');
  const near0 = city.collidersNear(b.x + b.w / 2, b.y + b.h / 2, 30);
  ok(near0.length >= 1);
  // LOS through a building must be blocked; open road LOS must pass
  const left = { x: b.x - 30, y: b.y + b.h / 2 }, right = { x: b.x + b.w + 30, y: b.y + b.h / 2 };
  eq(city.hasLOS(left.x, left.y, right.x, right.y), false, 'blocked by building');
  const n0 = nodePos(0, 0), n1 = nodePos(3, 0);
  eq(city.hasLOS(n0.x, n0.y, n1.x, n1.y), true, 'open road LOS');
});
test('city: determinism for same seed, difference across seeds', () => {
  const c2 = generateCity(88);
  eq(c2.buildings.length, city.buildings.length);
  eq(c2.buildings[10].x, city.buildings[10].x);
  const c3 = generateCity(99);
  ok(c3.buildings.length !== city.buildings.length || c3.buildings[10].x !== city.buildings[10].x, 'different seed differs');
});

// ---------------------------------------------------------------------------
test('pathfind: A* returns shortest lattice path', () => {
  const p = findPath({ i: 0, j: 0 }, { i: 9, j: 9 });
  eq(p.length, 19); // 18 moves + start
  eq(p[0].i, 0); eq(p[0].j, 0); eq(p[p.length - 1].i, 9); eq(p[p.length - 1].j, 9);
  for (let k = 1; k < p.length; k++) {
    const d = Math.abs(p[k].i - p[k - 1].i) + Math.abs(p[k].j - p[k - 1].j);
    eq(d, 1, 'adjacent step');
  }
  eq(findPath({ i: 2, j: 2 }, { i: 2, j: 2 }).length, 1);
  eq(findPath({ i: 4, j: 4 }, { i: 0, j: 9 }).length, 10);
});
test('pathfind: nearestNode clamps, routeTo ends at target, lengths positive', () => {
  eq(nearestNode(-500, -500).i, 0);
  eq(nearestNode(99999, 99999).j, NODES - 1);
  const pts = routeTo(city.spawn.x, city.spawn.y, city.poiById.diner.entrance.x, city.poiById.diner.entrance.y);
  ok(pts.length >= 2);
  eq(pts[pts.length - 1].x, city.poiById.diner.entrance.x);
  ok(polylineLength(pts) > 100);
  const nodes = randomWalkNodes({ i: 4, j: 4 }, 5, new Rng(3));
  eq(nodes.length, 6);
  for (let k = 1; k < nodes.length; k++) {
    eq(Math.abs(nodes[k].i - nodes[k - 1].i) + Math.abs(nodes[k].j - nodes[k - 1].j), 1);
    if (k >= 2) ok(!(nodes[k].i === nodes[k - 2].i && nodes[k].j === nodes[k - 2].j), 'no immediate backtrack');
  }
});

// ---------------------------------------------------------------------------
test('physics: specs and upgrade costs grow', () => {
  const s0 = carSpec({}), s4 = carSpec({ engine: 4, tires: 4, nitro: 4, armor: 4 });
  ok(s4.maxSpeed > s0.maxSpeed && s4.accel > s0.accel && s4.grip > s0.grip && s4.maxHp > s0.maxHp && s4.nitroMax > s0.nitroMax);
  eq(UPGRADE_ORDER.length, 4);
  ok(upgradeCost('engine', 1) > upgradeCost('engine', 0));
  eq(upgradeCost('engine', 0) % 10, 0);
  ok(UPGRADES.engine.max === 4);
});
const ROAD = nodePos(4, 5); // an intersection — guaranteed open asphalt
test('physics: acceleration, top speed clamp, reverse, friction stop', () => {
  const car = createCar(ROAD.x, ROAD.y, 0, carSpec({}));
  for (let i = 0; i < 60; i++) stepCar(car, { throttle: 1, steer: 0 }, 1 / 60, city);
  ok(forwardSpeed(car) > 120, 'accelerates, got ' + forwardSpeed(car));
  eq(car.x > ROAD.x, true, 'moved forward on +x');
  for (let i = 0; i < 300; i++) stepCar(car, { throttle: 1, steer: 0 }, 1 / 60, city);
  ok(forwardSpeed(car) <= car.spec.maxSpeed + 1e-6, 'clamped to max speed');
  const rev = createCar(ROAD.x, ROAD.y, 0, carSpec({}));
  for (let i = 0; i < 60; i++) stepCar(rev, { throttle: -1, steer: 0 }, 1 / 60, city);
  ok(forwardSpeed(rev) < -20, 'reverses');
  for (let i = 0; i < 240; i++) stepCar(rev, { throttle: 0, steer: 0 }, 1 / 60, city);
  ok(Math.abs(forwardSpeed(rev)) < 2, 'coasts to stop, got ' + forwardSpeed(rev));
});
test('physics: simulation is deterministic', () => {
  const a = createCar(ROAD.x, ROAD.y, 0.3, carSpec({ engine: 1 })), b = createCar(ROAD.x, ROAD.y, 0.3, carSpec({ engine: 1 }));
  for (let i = 0; i < 180; i++) {
    const inp = { throttle: 1, steer: Math.sin(i / 20), handbrake: i % 45 > 35 };
    stepCar(a, inp, 1 / 60, city); stepCar(b, inp, 1 / 60, city);
  }
  eq(a.x, b.x); eq(a.y, b.y); eq(a.angle, b.angle);
});
test('physics: steering turns only while moving; handbrake increases slip', () => {
  const still = createCar(ROAD.x, ROAD.y, 0, carSpec({}));
  stepCar(still, { throttle: 0, steer: 1 }, 1 / 60, city);
  near(still.angle, 0, 1e-9, 'no steering at rest');
  const normal = createCar(ROAD.x, ROAD.y, 0, carSpec({}));
  const drift = createCar(ROAD.x, ROAD.y, 0, carSpec({}));
  normal.vx = 350; drift.vx = 350;
  let anyDrift = false;
  for (let i = 0; i < 40; i++) {
    stepCar(normal, { throttle: 1, steer: 1, handbrake: false }, 1 / 60, city);
    stepCar(drift, { throttle: 1, steer: 1, handbrake: true }, 1 / 60, city);
    if (drift.drifting) anyDrift = true;
  }
  ok(drift.slip > normal.slip, `drift slip ${drift.slip} > normal ${normal.slip}`);
  ok(anyDrift === true, 'handbrake turn enters drift state, slip=' + drift.slip);
});
test('physics: collision pushes car out of building and records impact', () => {
  const b = city.buildings.find((x) => x.w > 120 && x.h > 120);
  const car = createCar(0, 0, 0, carSpec({}));
  // put the car centre just inside the building's left edge, moving right into it
  car.x = b.x - car.r + 6; car.y = b.y + b.h / 2; car.vx = 300; car.vy = 0;
  const res = resolveCollisions(car, city);
  const cx = Math.max(b.x, Math.min(car.x, b.x + b.w));
  const cy = Math.max(b.y, Math.min(car.y, b.y + b.h));
  ok(Math.hypot(car.x - cx, car.y - cy) >= car.r - 0.01, 'pushed out of collider');
  ok(res.impact > 100, 'impact recorded: ' + res.impact);
  ok(car.vx <= 0, 'velocity reflected');
});
test('physics: world bounds keep the car on the island', () => {
  const car = createCar(CITY_X1 + SAND_MARGIN - 5, 2400, 0, carSpec({}));
  car.vx = 400;
  stepCar(car, { throttle: 0, steer: 0 }, 1 / 60, city);
  ok(car.x <= CITY_X1 + SAND_MARGIN - car.r + 1e-6, 'clamped inside island bounds');
});

// ---------------------------------------------------------------------------
const director = new Director(city, 2027);
function fakeState(rep = 0) { return { rep, cash: 300, x: city.spawn.x, y: city.spawn.y, completed: 0 }; }
test('director: generates well-formed contracts for every type', () => {
  const seen = new Set();
  for (let i = 0; i < 60; i++) {
    const c = director.generate(fakeState(i * 40));
    seen.add(c.type);
    ok(c.title && c.brief && c.client, 'text present');
    ok(c.payout > 0 && Number.isFinite(c.payout), 'payout');
    ok(c.timeLimit > 8 && c.timeLimit < 200, 'time limit ' + c.timeLimit);
    ok(!/\{|\}|undefined|NaN/.test(c.brief), 'clean brief: ' + c.brief);
    ok(!/\{|\}|undefined|NaN/.test(c.title), 'clean title');
    if (c.type === 'sprint') {
      ok(c.checkpoints.length >= 3 && c.checkpoints.length <= 6, 'checkpoints ' + c.checkpoints.length);
      eq(c.drop, null); eq(c.heatStart, 0);
    } else {
      ok(c.pickup.id !== c.drop.id, 'pickup != drop');
      ok(Math.hypot(c.pickup.x - c.drop.x, c.pickup.y - c.drop.y) > 200, 'different places');
      if (c.type === 'heatrun') eq(c.heatStart > 0, true);
      else eq(c.heatStart, 0);
    }
  }
  ok(seen.size >= 3, 'multiple types appeared: ' + [...seen].join(','));
});
test('director: adaptive difficulty rises with success, falls with failure', () => {
  const d = new Director(city, 7);
  const s0 = d.skill;
  const c = d.generate(fakeState());
  d.noteResult(c, true); d.noteResult(c, true); d.noteResult(c, true);
  ok(d.skill > s0, 'skill up');
  const hi = d.skill;
  d.noteResult(c, false); d.noteResult(c, false);
  ok(d.skill < hi, 'skill down');
  eq(d.recentTypes.length <= 3, true, 'recent window bounded');
});
test('director: makeTwist reroutes to a different drop; refused when used', () => {
  const d = new Director(city, 11);
  let c = null;
  for (let i = 0; i < 40; i++) { const x = d.generate(fakeState()); if (x.type === 'delivery') { c = x; break; } }
  ok(c, 'got delivery');
  const tw = d.makeTwist(c);
  ok(tw && tw.drop.id !== c.drop.id && tw.drop.id !== c.pickup.id && tw.extraTime > 0 && tw.payoutMult > 1);
  c.twistUsed = true;
  eq(d.makeTwist(c), null);
  eq(d.makeTwist({ ...c, type: 'sprint', twistUsed: false }), null);
});
test('ranks: thresholds monotonic and lookup works', () => {
  for (let i = 1; i < RANKS.length; i++) ok(RANKS[i].rep > RANKS[i - 1].rep);
  eq(rankFor(0).name, RANKS[0].name);
  eq(rankFor(999999).name, RANKS[RANKS.length - 1].name);
  eq(nextRank(0).name, RANKS[1].name);
  eq(nextRank(999999), null);
});

// ---------------------------------------------------------------------------
function deliveryContract() {
  return {
    id: 1, type: 'delivery', title: 'Night Freight', client: 'Kit', brief: 'b',
    pickup: { id: 'diner', name: 'NEON DINER', x: 100, y: 100 }, drop: { id: 'marina', name: 'PALMARO MARINA', x: 900, y: 500 },
    checkpoints: [], distance: 1200, timeLimit: 40, payout: 400, heatStart: 0, fragile: true, difficulty: 0.2, twist: false,
  };
}
test('missions: pickup → dropoff → completed with events', () => {
  const m = createMission(deliveryContract());
  eq(m.phase, 'pickup'); eq(m.status, 'active');
  eq(missionTarget(m).name, 'NEON DINER');
  ok(missionObjective(m).includes('NEON DINER'));
  let ev = tickMission(m, 0.1, 100, 100);
  eq(ev[0].type, 'picked'); eq(m.phase, 'dropoff');
  eq(missionTarget(m).name, 'PALMARO MARINA');
  ev = tickMission(m, 0.1, 900, 500);
  eq(ev[0].type, 'completed'); eq(m.status, 'completed');
  eq(tickMission(m, 1, 0, 0).length, 0, 'completed mission is inert');
});
test('missions: timeout fails', () => {
  const m = createMission(deliveryContract());
  let ev = [];
  for (let i = 0; i < 500 && !ev.length; i++) ev = tickMission(m, 0.1, 0, 0);
  eq(ev[0].type, 'failed'); eq(ev[0].reason, 'timeout'); eq(m.status, 'failed');
});
test('missions: fragile cargo & VIP comfort reduce payout; clean run pays full + tip', () => {
  const clean = createMission(deliveryContract());
  const payClean = completionPayout(clean);
  ok(payClean.base === 400 && payClean.tip > 0, 'full payout when clean');
  const hurt = createMission(deliveryContract());
  hurt.phase = 'dropoff';
  applyMissionDamage(hurt, 40);
  ok(hurt.condition < 100);
  const payHurt = completionPayout(hurt);
  ok(payHurt.base < payClean.base, `${payHurt.base} < ${payClean.base}`);
  ok(payHurt.base >= 240, 'floor respected');
  const vip = createMission({ ...deliveryContract(), type: 'vip', fragile: false, payout: 500 });
  vip.phase = 'dropoff';
  applyMissionDamage(vip, 30);
  ok(vip.comfort < 100 && completionPayout(vip).base < 500);
  const spr = createMission({ ...deliveryContract(), type: 'sprint', checkpoints: [{ x: 1, y: 1 }, { x: 2, y: 2 }] });
  applyMissionDamage(spr, 50); eq(spr.damageTaken, 0, 'sprint ignores cargo damage');
});
test('missions: sprint hits checkpoints in order', () => {
  const m = createMission({ ...deliveryContract(), type: 'sprint', checkpoints: [{ x: 10, y: 10 }, { x: 200, y: 10 }, { x: 200, y: 200 }] });
  eq(missionTarget(m).x, 10);
  eq(tickMission(m, 0.01, 200, 200).length, 0, 'wrong checkpoint ignored');
  eq(tickMission(m, 0.01, 10, 10)[0].type, 'checkpoint');
  eq(missionTarget(m).x, 200);
  eq(tickMission(m, 0.01, 200, 10)[0].type, 'checkpoint');
  eq(tickMission(m, 0.01, 200, 200)[0].type, 'completed');
});
test('missions: applyTwist reroutes, extends time and raises payout', () => {
  const m = createMission(deliveryContract());
  m.phase = 'dropoff';
  const beforeT = m.timeLeft, beforeP = m.payoutNow;
  const changed = applyTwist(m, { drop: { id: 'casino', name: 'CORAL CASINO', x: 50, y: 50 }, extraTime: 12, payoutMult: 1.35 });
  eq(changed, true);
  eq(m.drop.name, 'CORAL CASINO');
  ok(m.timeLeft > beforeT && m.totalTime > beforeT);
  ok(m.payoutNow > beforeP);
  eq(applyTwist(m, { drop: m.drop, extraTime: 5, payoutMult: 2 }), false, 'twist only once');
});

// ---------------------------------------------------------------------------
test('radio: every DJ kind produces clean, context-aware lines', () => {
  const dj = new RadioDJ(5);
  const kinds = ['idle', 'mission_start', 'pickup', 'complete', 'fail', 'heat', 'evaded', 'crash', 'nitro', 'twist', 'busted', 'wrecked', 'rankup'];
  for (const k of kinds) {
    for (let i = 0; i < 25; i++) {
      const line = dj.line(k, { district: 'Casino Strip', client: 'Big Ludo', drop: 'YACHT CLUB', rank: 'Neon Runner' });
      ok(typeof line === 'string' && line.length > 10, k + ' line');
      ok(!/[{}]|undefined|NaN/.test(line), k + ' clean: ' + line);
    }
  }
  eq(STATION, 'NEON FM 88.8');
  ok(districtOf(city, city.spawn.x, city.spawn.y).length > 2);
});
test('radio: recent lines are not repeated back-to-back', () => {
  const dj = new RadioDJ(6);
  let prev = null;
  for (let i = 0; i < 30; i++) { const l = dj.line('idle'); ok(l !== prev, 'repeat: ' + l); prev = l; }
});

// ---------------------------------------------------------------------------
// render summary
const passed = results.filter((r) => r.ok).length;
const failed = results.filter((r) => !r.ok);
const summary = document.getElementById('summary');
summary.textContent = `${failed.length === 0 ? '✅ ALL PASS' : '❌ FAILURES'} — ${passed} / ${results.length} tests passed`;
summary.className = failed.length === 0 ? 'pass' : 'fail';
document.getElementById('list').innerHTML = results.map((r) => `<div class="test"><span class="${r.ok ? 'ok' : 'no'}">${r.ok ? 'PASS' : 'FAIL'}</span> ${r.name}${r.err ? ' — ' + r.err : ''}</div>`).join('');
document.getElementById('detail').textContent = failed.map((f) => f.name + ': ' + f.err).join('\n');
window.__TEST_RESULTS__ = { passed, total: results.length, failed: failed.map((f) => ({ name: f.name, err: f.err })), results };
