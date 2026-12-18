// SUNSET GETAWAY — game loop, world simulation and glue.
// Vanilla ES modules + Canvas 2D + Web Audio. No frameworks, no network.

import {
  SAVE_KEY, GAME_TITLE, NODES, T, clamp, lerp, angleDiff, nodePos, surfaceFactor, fmtMoney, fmtTime, TL,
} from './config.js';
import { generateCity } from './city.js';
import { nearestNode, findPath } from './pathfind.js';
import { carSpec, createCar, stepCar, UPGRADES, UPGRADE_ORDER, upgradeCost } from './physics.js';
import { Director, rankFor, nextRank } from './director.js';
import {
  createMission, tickMission, missionTarget, missionObjective, applyMissionDamage, completionPayout, applyTwist,
} from './missions.js';
import { RadioDJ, districtOf } from './radio.js';
import { AudioSys } from './audio.js';
import { drawWorld, clearChunkCache } from './render.js';
import { HUD, escapeHtml } from './hud.js';

const $ = (id) => document.getElementById(id);
const canvas = $('game');
const ctx = canvas.getContext('2d');

// ---------------------------------------------------------------------------
// Save / setup
// ---------------------------------------------------------------------------
const DEFAULT_SAVE = {
  cash: 200, rep: 0, upgrades: { engine: 0, tires: 0, nitro: 0, armor: 0 },
  completed: 0, totalEarned: 0, muted: false, radioOn: true,
};
function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const s = JSON.parse(raw);
      return { ...DEFAULT_SAVE, ...s, upgrades: { ...DEFAULT_SAVE.upgrades, ...(s.upgrades || {}) } };
    }
  } catch (e) { /* ignore corrupted save */ }
  return JSON.parse(JSON.stringify(DEFAULT_SAVE));
}
let save = loadSave();
function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* private mode */ } }

const city = generateCity(88);
const director = new Director(city, 2027);
const dj = new RadioDJ(888);
const audio = new AudioSys();
const hud = new HUD();

const player = createCar(city.spawn.x, city.spawn.y, city.spawn.angle, carSpec(save.upgrades), 19);
player.boost = 0;

let heat = 0;
let mission = null;
let offer = null;
let offerTimer = 0.8;
let route = [];
let routeTimer = 0;
let evadeTimer = 0;
let bustedTimer = 0;
let copSpawnTimer = 0;
let radioIdleTimer = 12;
let crashRadioCd = 0;
let lastCrashRadio = 0;
let helpReturn = 'title';

const gw = {
  city, player, traffic: [], cops: [], particles: [], floaters: [],
  camera: { x: player.x, y: player.y, zoom: 1, shake: 0 },
  route: [], mission: null, offer: null, time: 0, state: 'title',
  viewW: 1280, viewH: 720, save, heat: 0, damageFlash: 0, bustedFlash: 0,
  rank: rankFor(save.rep), nextRankInfo: nextRank(save.rep),
};

function refreshRank() {
  gw.rank = rankFor(save.rep);
  gw.nextRankInfo = nextRank(save.rep);
}

const keys = new Set();
const touchInput = { gas: false, brake: false, left: false, right: false, handbrake: false, nitro: false };

// ---------------------------------------------------------------------------
// Canvas sizing
// ---------------------------------------------------------------------------
let dpr = 1;
function resize() {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = window.innerWidth, h = window.innerHeight;
  canvas.width = Math.floor(w * dpr);
  canvas.height = Math.floor(h * dpr);
  canvas.style.width = w + 'px';
  canvas.style.height = h + 'px';
  gw.viewW = w; gw.viewH = h;
  gw.camera.zoom = clamp(Math.min(w / 1160, h / 652), 0.5, 2.6);
}
window.addEventListener('resize', resize);
resize();
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { clearChunkCache(); });

// ---------------------------------------------------------------------------
// Traffic
// ---------------------------------------------------------------------------
const TRAFFIC_COLORS = ['#f2b8a2', '#e9c46a', '#8ecae6', '#cdb4db', '#a8dadc', '#f4a261', '#90be6d', '#ffd6a5', '#d4a373', '#b8c0ff', '#ffb4a2'];
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];

function neighborsOf(n) {
  const out = [];
  for (const [di, dj] of DIRS) {
    const i = n.i + di, j = n.j + dj;
    if (i >= 0 && j >= 0 && i < NODES && j < NODES) out.push({ i, j });
  }
  return out;
}

function laneTarget(c) {
  const pa = nodePos(c.a.i, c.a.j), pb = nodePos(c.b.i, c.b.j);
  const dx = pb.x - pa.x, dy = pb.y - pa.y, len = Math.hypot(dx, dy) || 1;
  const rx = -dy / len, ry = dx / len; // right-hand lane
  return { x: pb.x + rx * 32, y: pb.y + ry * 32, rx, ry, dx, dy, len };
}

function advanceTraffic(c) {
  const opts = neighborsOf(c.b).filter((n) => !(n.i === c.a.i && n.j === c.a.j));
  if (!opts.length) { c.a = c.b; return; }
  const straight = opts.find((n) => (n.i - c.b.i) === (c.b.i - c.a.i) && (n.j - c.b.j) === (c.b.j - c.a.j));
  let next;
  if (straight && Math.random() < 0.56) next = straight;
  else next = opts[Math.floor(Math.random() * opts.length)];
  c.a = c.b; c.b = next;
}

function spawnTraffic(anywhere = false) {
  for (let t = 0; t < 24; t++) {
    const a = { i: Math.floor(Math.random() * NODES), j: Math.floor(Math.random() * NODES) };
    const pa = nodePos(a.i, a.j);
    const d = Math.hypot(pa.x - player.x, pa.y - player.y);
    if (d < (anywhere ? 420 : 900) || d > 2200) continue;
    const opts = neighborsOf(a);
    const b = opts[Math.floor(Math.random() * opts.length)];
    const pb = nodePos(b.i, b.j);
    const dx = pb.x - pa.x, dy = pb.y - pa.y, len = Math.hypot(dx, dy);
    const rx = -dy / len, ry = dx / len;
    gw.traffic.push({
      x: pa.x + rx * 32, y: pa.y + ry * 32, angle: Math.atan2(dy, dx),
      speed: 90, baseSpeed: 112 + Math.random() * 54, a, b,
      color: TRAFFIC_COLORS[Math.floor(Math.random() * TRAFFIC_COLORS.length)],
      wrecked: 0,
    });
    return true;
  }
  return false;
}

function isAhead(c, ox, oy) {
  const dx = ox - c.x, dy = oy - c.y;
  const dd = Math.hypot(dx, dy);
  if (dd < 12 || dd > 84) return false;
  return (dx * Math.cos(c.angle) + dy * Math.sin(c.angle)) > 0.62 * dd;
}

function updateTraffic(dt) {
  const tr = gw.traffic;
  for (let k = tr.length - 1; k >= 0; k--) {
    const c = tr[k];
    const dP = Math.hypot(c.x - player.x, c.y - player.y);
    if (dP > 2400) { tr.splice(k, 1); continue; }
    if (c.wrecked > 0) {
      c.wrecked -= dt;
      c.speed *= Math.exp(-2.5 * dt);
      c.x += Math.cos(c.angle) * c.speed * dt;
      c.y += Math.sin(c.angle) * c.speed * dt;
      continue;
    }
    const tgt = laneTarget(c);
    if (Math.hypot(tgt.x - c.x, tgt.y - c.y) < 48) advanceTraffic(c);
    const t2 = laneTarget(c);
    const desired = Math.atan2(t2.y - c.y, t2.x - c.x);
    const delta = angleDiff(c.angle, desired);
    c.angle += clamp(delta, -3.0 * dt, 3.0 * dt);
    let targetSpeed = c.baseSpeed * (Math.abs(delta) > 0.75 ? 0.55 : 1);
    // brake for the player or another car ahead
    if (isAhead(c, player.x, player.y)) targetSpeed = 0;
    else {
      for (let j = 0; j < tr.length; j++) {
        if (j === k) continue;
        if (isAhead(c, tr[j].x, tr[j].y)) { targetSpeed = 0; break; }
      }
    }
    c.speed += clamp(targetSpeed - c.speed, -420 * dt, 260 * dt);
    c.x += Math.cos(c.angle) * c.speed * dt;
    c.y += Math.sin(c.angle) * c.speed * dt;
  }
  if (tr.length < 20 && Math.random() < 0.5) spawnTraffic(false);
}

function collideTraffic() {
  for (const c of gw.traffic) {
    const dx = c.x - player.x, dy = c.y - player.y;
    const dd = Math.hypot(dx, dy);
    const minD = 34;
    if (dd >= minD || dd < 0.001) continue;
    const nx = dx / dd, ny = dy / dd, pen = minD - dd;
    player.x -= nx * pen * 0.6; player.y -= ny * pen * 0.6;
    c.x += nx * pen * 0.4; c.y += ny * pen * 0.4;
    const cvx = Math.cos(c.angle) * c.speed, cvy = Math.sin(c.angle) * c.speed;
    const rel = (player.vx - cvx) * nx + (player.vy - cvy) * ny;
    if (rel > 40) {
      const pSpeed = Math.hypot(player.vx, player.vy);
      player.vx -= nx * rel * 1.05; player.vy -= ny * rel * 1.05;
      c.wrecked = 3.5; c.speed *= 0.3;
      const dmg = clamp(rel * 0.035, 2, 20);
      damagePlayer(dmg * 0.6);
      if (mission) applyMissionDamage(mission, dmg * 0.5);
      burstSparks(player.x + nx * 16, player.y + ny * 16, 8);
      if (gw.camera.shake < 7) gw.camera.shake = 7;
      audio.sfx('crash');
      floater(c.x, c.y - 26, 'CRASH', '#ffd166', 18);
      if (pSpeed > 110) addHeat(0.32);
    }
  }
}

// ---------------------------------------------------------------------------
// Police
// ---------------------------------------------------------------------------
function addHeat(v) { heat = clamp(heat + v, 0, 5); }

function pickFarRoadPoint(minD = 900, maxD = 1700) {
  for (let t = 0; t < 30; t++) {
    const i = Math.floor(Math.random() * NODES), j = Math.floor(Math.random() * NODES);
    const p = nodePos(i, j);
    const d = Math.hypot(p.x - player.x, p.y - player.y);
    if (d >= minD && d <= maxD) return { x: p.x + (Math.random() * 80 - 40), y: p.y + (Math.random() * 80 - 40) };
  }
  return null;
}

function spawnCop() {
  const pos = pickFarRoadPoint(820, 1700);
  if (!pos) return false;
  gw.cops.push({ x: pos.x, y: pos.y, angle: Math.random() * 6.28, speed: 160, path: [], pathIdx: 1, repath: 0, r: 19 });
  return true;
}

function updateCops(dt) {
  const cops = gw.cops;
  if (heat <= 0.01) { if (cops.length) cops.length = 0; bustedTimer = 0; }
  if (heat >= 1) {
    const frac = heat - Math.floor(heat);
    const desired = Math.min(5, Math.floor(heat) + (frac > 0.5 ? 1 : 0));
    if (cops.length < desired && evadeTimer < 2.5) {
      copSpawnTimer -= dt;
      if (copSpawnTimer <= 0) { spawnCop(); copSpawnTimer = 1.8; }
    } else copSpawnTimer = 0.7;
  }
  let nearest = 99999, nearestLOS = false;
  for (let k = cops.length - 1; k >= 0; k--) {
    const c = cops[k];
    const d = Math.hypot(player.x - c.x, player.y - c.y);
    if (d < nearest) nearest = d;
    if (d < 760 && city.hasLOS(c.x, c.y, player.x, player.y)) nearestLOS = true;
    if (d > 2300) {
      // got far enough away — the dispatcher redirects this cruiser to a fresh approach
      const pos = pickFarRoadPoint(900, 1700);
      if (pos) { c.x = pos.x; c.y = pos.y; c.path = []; c.repath = 0; c.speed = 160; c.pathIdx = 1; }
      continue;
    }
    c.repath -= dt;
    if (c.repath <= 0) {
      const a = nearestNode(c.x, c.y), b = nearestNode(player.x, player.y);
      c.path = findPath(a, b); c.pathIdx = 1; c.repath = 0.6;
    }
    const los = d < 440 && city.hasLOS(c.x, c.y, player.x, player.y);
    let tx, ty;
    if (los) { tx = player.x + player.vx * 0.2; ty = player.y + player.vy * 0.2; }
    else {
      while (c.pathIdx < c.path.length - 1) {
        const np = nodePos(c.path[c.pathIdx].i, c.path[c.pathIdx].j);
        if (Math.hypot(np.x - c.x, np.y - c.y) < 72) c.pathIdx++; else break;
      }
      const node = c.path[Math.min(c.pathIdx, c.path.length - 1)];
      const np = node ? nodePos(node.i, node.j) : { x: player.x, y: player.y };
      tx = np.x; ty = np.y;
    }
    const desiredAngle = Math.atan2(ty - c.y, tx - c.x);
    const delta = angleDiff(c.angle, desiredAngle);
    c.angle += clamp(delta, -3.2 * dt, 3.2 * dt);
    let targetSpeed = 292 + heat * 14;
    if (Math.abs(delta) > 0.9) targetSpeed *= 0.68;
    if (d < 120) targetSpeed *= 0.85;
    c.speed += clamp(targetSpeed - c.speed, -520 * dt, 420 * dt);
    c.x += Math.cos(c.angle) * c.speed * dt;
    c.y += Math.sin(c.angle) * c.speed * dt;
    // keep cops out of buildings
    for (const r of city.collidersNear(c.x, c.y, 26)) {
      const cx = clamp(c.x, r.x, r.x + r.w), cy = clamp(c.y, r.y, r.y + r.h);
      const ddx = c.x - cx, ddy = c.y - cy, dd2 = ddx * ddx + ddy * ddy;
      if (dd2 < 19 * 19) {
        if (dd2 > 1e-6) { const dd = Math.sqrt(dd2); c.x += (ddx / dd) * (19 - dd); c.y += (ddy / dd) * (19 - dd); }
        else { c.x += 22; }
      }
    }
    // ram the player
    if (d < 42 && d > 0.001) {
      const nx = (player.x - c.x) / d, ny = (player.y - c.y) / d;
      player.x += nx * (42 - d) * 0.6; player.y += ny * (42 - d) * 0.6;
      c.x -= nx * (42 - d) * 0.4; c.y -= ny * (42 - d) * 0.4;
      const rel = -(player.vx * nx + player.vy * ny);
      if (rel > 130) {
        damagePlayer(rel * 0.028);
        addHeat(0.25);
        c.speed *= 0.55;
        if (gw.camera.shake < 9) gw.camera.shake = 9;
        audio.sfx('crash');
      }
    }
  }

  // losing the cops
  if (heat > 0 && cops.length > 0) {
    if (nearestLOS) evadeTimer = 0;
    else {
      evadeTimer += dt;
      if (evadeTimer > 3.0) {
        heat = Math.max(0, heat - 0.45 * dt);
        if (heat <= 0.02) { heat = 0; cops.length = 0; djSay('evaded'); toast('Heat cleared — you lost them'); hud.prompt(''); }
      }
    }
  }
  // busted check: stopped next to a cop
  const pSpeed = Math.hypot(player.vx, player.vy);
  if (nearest < 74 && pSpeed < 55) bustedTimer += dt; else bustedTimer = Math.max(0, bustedTimer - dt * 2);
  if (bustedTimer > 1.4) triggerBusted();
}

// ---------------------------------------------------------------------------
// Player damage, incidents
// ---------------------------------------------------------------------------
function damagePlayer(d) {
  if (gw.state !== 'playing' || d <= 0) return;
  player.hp = Math.max(0, player.hp - d);
  gw.damageFlash = Math.min(1, gw.damageFlash + d * 0.06 + 0.15);
  if (player.hp <= 0) triggerWrecked();
}

function triggerBusted() {
  if (gw.state !== 'playing') return;
  gw.state = 'busted';
  const fee = Math.min(save.cash, Math.max(50, Math.round(save.cash * 0.25)));
  save.cash -= fee; persist();
  audio.sfx('busted'); djSay('busted');
  if (mission) { director.noteResult(mission, false); abortMission(); }
  gw.bustedFlash = 1.5;
  showEndModal('BUSTED', `The cops walked you to the station. Lawyer fees: <b>${fmtMoney(fee)}</b>`, 'Continue');
}

function triggerWrecked() {
  if (gw.state !== 'playing') return;
  gw.state = 'wrecked';
  const fee = Math.min(save.cash, 100);
  save.cash -= fee; persist();
  audio.sfx('wreck'); djSay('wrecked');
  if (mission) { director.noteResult(mission, false); abortMission(); }
  showEndModal('WRECKED', `Ray&apos;s tow truck hauled you in. Repair bill: <b>${fmtMoney(fee)}</b>`, 'Continue');
}

function respawnAfterIncident() {
  hideEndModal();
  player.hp = player.spec.maxHp;
  player.nitro = player.spec.nitroMax;
  player.vx = 0; player.vy = 0; player.boost = 0;
  heat = 0; gw.cops.length = 0; evadeTimer = 0; bustedTimer = 0; gw.bustedFlash = 0; gw.damageFlash = 0;
  const p = city.poiById[gw.state === 'busted' ? 'police' : 'garage'];
  player.x = p.entrance.x; player.y = p.entrance.y + 84; // on the road below the entrance
  if (!city.isRoadSafe) { /* fallback: snap to nearest node */ }
  const nn = nodePos(nearestNode(player.x, player.y).i, nearestNode(player.x, player.y).j);
  if (!isOnRoadPoint(player.x, player.y)) { player.x = nn.x; player.y = nn.y; }
  player.angle = 0;
  gw.camera.x = player.x; gw.camera.y = player.y;
  gw.state = 'playing';
  offerTimer = 1.6; offer = null; gw.offer = null;
  route = []; gw.route = [];
}

function isOnRoadPoint(x, y) {
  return city.tileAt(x, y) === TL.ROAD;
}

// ---------------------------------------------------------------------------
// Missions
// ---------------------------------------------------------------------------
function updateRoute() {
  if (!mission || mission.status !== 'active') { route = []; gw.route = []; return; }
  const tg = missionTarget(mission);
  if (!tg) { route = []; gw.route = []; return; }
  const pts = [ { x: player.x, y: player.y } ];
  const a = nearestNode(player.x, player.y), b = nearestNode(tg.x, tg.y);
  const path = findPath(a, b);
  for (const n of path) pts.push(nodePos(n.i, n.j));
  pts.push({ x: tg.x, y: tg.y });
  route = pts; gw.route = pts;
}

function makeOffer() {
  offer = director.generate({ rep: save.rep, cash: save.cash, x: player.x, y: player.y, completed: save.completed });
  gw.offer = offer;
  audio.sfx('ui');
}

function acceptOffer() {
  if (!offer || mission) return;
  mission = createMission(offer);
  gw.mission = mission;
  offer = null; gw.offer = null;
  audio.sfx('pickup');
  djSay('mission_start', { client: mission.client, district: districtOf(city, player.x, player.y) });
  routeTimer = 0; updateRoute();
}

function abortMission() {
  mission = null; gw.mission = null; route = []; gw.route = [];
  offerTimer = 1.8; offer = null; gw.offer = null;
}

function endMission() {
  mission = null; gw.mission = null; route = []; gw.route = [];
  offerTimer = 1.2; offer = null; gw.offer = null;
  refreshRank();
}

function completeMission() {
  const pay = completionPayout(mission);
  const beforeRank = rankFor(save.rep).name;
  save.cash += pay.total; save.totalEarned += pay.total;
  save.rep += Math.round(pay.total * 0.4); save.completed += 1;
  director.noteResult(mission, true);
  persist();
  audio.sfx('complete'); audio.sfx('cash');
  floater(player.x, player.y - 40, '+' + fmtMoney(pay.total), '#7CFC9B', 32);
  if (pay.tip > 0) floater(player.x, player.y - 72, 'time tip +' + fmtMoney(pay.tip), '#ffd166', 20);
  burstRing(player.x, player.y, '#7CFC9B');
  toast(`${mission.title} complete — ${fmtMoney(pay.total)}`);
  const afterRank = rankFor(save.rep);
  if (afterRank.name !== beforeRank) {
    djSay('rankup', { rank: afterRank.name }); audio.sfx('rankup');
    setTimeout(() => toast('RANK UP — ' + afterRank.name), 1500);
  } else {
    djSay('complete', { client: mission.client, district: districtOf(city, player.x, player.y) });
  }
  endMission();
}

function failMission(reason) {
  director.noteResult(mission, false);
  audio.sfx('fail');
  djSay('fail', { district: districtOf(city, player.x, player.y) });
  toast(reason === 'timeout' ? "Time's up — the Fixer moved on." : 'Job failed');
  endMission();
}

function updateMission(dt) {
  if (!mission) return;
  const events = tickMission(mission, dt, player.x, player.y);
  for (const ev of events) {
    if (ev.type === 'picked') {
      if (mission.heatStart > 0) { addHeat(mission.heatStart); djSay('heat'); }
      audio.sfx('pickup');
      floater(player.x, player.y - 34, mission.type === 'vip' ? 'PASSENGER ON BOARD' : 'CARGO SECURED', '#ffd166', 20);
      if (mission.heatStart <= 0) djSay('pickup', { drop: mission.drop ? mission.drop.name : '' });
      burstRing(player.x, player.y, '#ffd166');
      updateRoute();
    } else if (ev.type === 'checkpoint') {
      audio.sfx('checkpoint');
      floater(player.x, player.y - 34, 'CHECKPOINT ' + ev.index + '/' + mission.checkpoints.length, '#4cc9f0', 20);
      burstRing(player.x, player.y, '#4cc9f0');
      updateRoute();
    } else if (ev.type === 'completed') {
      completeMission();
      return;
    } else if (ev.type === 'failed') {
      failMission(ev.reason);
      return;
    }
  }
  if (mission && mission.status === 'active') {
    if (mission.twist && !mission.twistUsed && mission.phase === 'dropoff' && mission.age > mission.totalTime * 0.5) {
      const tw = director.makeTwist(mission);
      if (tw && applyTwist(mission, tw)) {
        audio.sfx('twist'); djSay('twist');
        floater(player.x, player.y - 44, 'CHANGE OF PLAN  +35%', '#ff5d8f', 22);
        toast('The Fixer moved the drop → ' + mission.drop.name);
        burstRing(player.x, player.y, '#ff5d8f');
        updateRoute();
      } else mission.twistUsed = true;
    }
    routeTimer -= dt;
    if (routeTimer <= 0) { routeTimer = 0.5; updateRoute(); }
  }
}

// ---------------------------------------------------------------------------
// Particles & floaters
// ---------------------------------------------------------------------------
function addParticle(p) {
  if (gw.particles.length > 380) return;
  p.maxLife = p.life;
  gw.particles.push(p);
}
function burstSparks(x, y, n = 8) {
  for (let k = 0; k < n; k++) {
    const a = Math.random() * Math.PI * 2, sp = 80 + Math.random() * 220;
    addParticle({ type: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.35 + Math.random() * 0.25, size: 2, color: '#ffd166', alpha: 1 });
  }
}
function burstRing(x, y, color) {
  addParticle({ type: 'ring', x, y, vx: 0, vy: 0, life: 0.6, size: 24, color, alpha: 1 });
}
function spawnSmoke(x, y, dark = false) {
  addParticle({ type: 'smoke', x: x + (Math.random() * 10 - 5), y: y + (Math.random() * 10 - 5), vx: (Math.random() - 0.5) * 30, vy: (Math.random() - 0.5) * 30 - 14, life: 0.5 + Math.random() * 0.45, size: 5 + Math.random() * 5, color: dark ? '#6d6578' : '#f3edf2', alpha: 0.55 });
}
function floater(x, y, text, color = '#fff', size = 22) {
  gw.floaters.push({ x, y, text, color, size, life: 1.5, maxLife: 1.5 });
}
function updateParticles(dt) {
  for (let k = gw.particles.length - 1; k >= 0; k--) {
    const p = gw.particles[k];
    p.life -= dt;
    if (p.life <= 0) { gw.particles.splice(k, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.type === 'smoke') { p.vx *= (1 - 1.5 * dt); p.vy *= (1 - 1.5 * dt); }
  }
  for (let k = gw.floaters.length - 1; k >= 0; k--) {
    const f = gw.floaters[k];
    f.life -= dt; f.y -= 34 * dt;
    if (f.life <= 0) gw.floaters.splice(k, 1);
  }
}

// ---------------------------------------------------------------------------
// Input
// ---------------------------------------------------------------------------
// --- demo autopilot (QA / trailer recording only; enabled through __SG_DEBUG__) ---
const ap = { on: false, prev: null, target: null, stuck: 0 };

function autopilotLookahead(pts, L) {
  // pure pursuit along the polyline: project player onto each segment, then walk forward L px
  let best = { d: Infinity, seg: 0, tx: 0, ty: 0 };
  for (let k = 0; k + 1 < pts.length; k++) {
    const ax = pts[k].x, ay = pts[k].y, bx = pts[k + 1].x, by = pts[k + 1].y;
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy || 1;
    const t = clamp(((player.x - ax) * dx + (player.y - ay) * dy) / len2, 0, 1);
    const px = ax + dx * t, py = ay + dy * t;
    const d = Math.hypot(player.x - px, player.y - py);
    if (d < best.d) best = { d, seg: k, tx: px, ty: py };
  }
  let remain = L;
  let cx = best.tx, cy = best.ty;
  for (let k = best.seg; k + 1 < pts.length; k++) {
    const bx = pts[k + 1].x, by = pts[k + 1].y;
    const segLen = Math.hypot(bx - cx, by - cy);
    if (segLen >= remain) {
      const f = remain / (segLen || 1);
      return { x: cx + (bx - cx) * f, y: cy + (by - cy) * f };
    }
    remain -= segLen; cx = bx; cy = by;
  }
  return { x: pts[pts.length - 1].x, y: pts[pts.length - 1].y };
}

function autopilotInput() {
  let pts = (route && route.length > 1 && mission) ? route : null;
  let aim, bend = 0;
  if (pts) {
    aim = autopilotLookahead(pts, 120);
    const far = autopilotLookahead(pts, 300);
    const d1 = Math.atan2(aim.y - player.y, aim.x - player.x);
    const d2 = Math.atan2(far.y - player.y, far.x - player.x);
    bend = Math.abs(angleDiff(d1, d2));
  } else {
    // free cruise: wander the road lattice
    if (!ap.target || Math.hypot(ap.target.x - player.x, ap.target.y - player.y) < 110) {
      const cur = nearestNode(player.x, player.y);
      const opts = neighborsOf(cur).filter((n) => !(ap.prev && n.i === ap.prev.i && n.j === ap.prev.j));
      const nx = opts.length ? opts[Math.floor(Math.random() * opts.length)] : cur;
      ap.prev = cur; ap.target = nodePos(nx.i, nx.j);
    }
    aim = ap.target;
  }
  const desired = Math.atan2(aim.y - player.y, aim.x - player.x);
  const delta = angleDiff(player.angle, desired);
  const sp = Math.hypot(player.vx, player.vy);
  let steer = clamp(delta * 3.0, -1, 1);
  let throttle = 1;
  let handbrake = false;
  if (bend > 0.45) throttle = sp > 230 ? 0 : 0.5;
  if (bend > 0.95) { throttle = sp > 70 ? -0.3 : 0.4; }
  if (Math.abs(delta) > 0.45 && sp > 220) handbrake = true;
  // unstick
  if (sp < 14) ap.stuck += 1 / 60; else ap.stuck = 0;
  if (ap.stuck > 1.4) {
    ap.stuck = 0;
    const n = nearestNode(player.x, player.y); const p = nodePos(n.i, n.j);
    player.x = p.x; player.y = p.y; player.vx = 0; player.vy = 0;
    player.angle = Math.atan2(aim.y - p.y, aim.x - p.x);
  }
  return { throttle, steer, handbrake, boost: false };
}

function readInput() {
  if (ap.on && gw.state === 'playing') return autopilotInput();
  let throttle = 0, steer = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp') || touchInput.gas) throttle += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown') || touchInput.brake) throttle -= 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft') || touchInput.left) steer -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight') || touchInput.right) steer += 1;
  const handbrake = keys.has('Space') || touchInput.handbrake;
  const wantBoost = keys.has('ShiftLeft') || keys.has('ShiftRight') || touchInput.nitro;
  return { throttle, steer, handbrake, boost: wantBoost };
}

function djSay(kind, extra = {}) {
  const ctx = { district: districtOf(city, player.x, player.y), client: mission ? mission.client : '', drop: mission && mission.drop ? mission.drop.name : '', ...extra };
  hud.radio(dj.line(kind, ctx));
}
function toast(text) { hud.toast(text); }

// ---------------------------------------------------------------------------
// Simulation step (fixed 1/60)
// ---------------------------------------------------------------------------
function simulate(dt) {
  gw.time += dt;
  gw.heat = heat;
  const inp = readInput();

  // nitro tank
  if (inp.boost && player.nitro > 0.5) {
    if (player.boost <= 0) audio.sfx('nitro');
    player.boost = 1;
    player.nitro = Math.max(0, player.nitro - player.spec.nitroDrain * dt);
  } else {
    player.boost = 0;
    if (!inp.boost) player.nitro = Math.min(player.spec.nitroMax, player.nitro + player.spec.nitroRegen * dt);
  }
  inp.boost = player.boost > 0;

  player.surface = surfaceFactor(city.tileAt(player.x, player.y));
  const res = stepCar(player, inp, dt, city);

  // drift smoke
  if (player.drifting) {
    const cos = Math.cos(player.angle), sin = Math.sin(player.angle);
    if (Math.random() < 0.75) spawnSmoke(player.x - cos * 20 - sin * 8, player.y - sin * 20 + cos * 8);
    if (Math.random() < 0.5) spawnSmoke(player.x - cos * 20 + sin * 8, player.y - sin * 20 - cos * 8);
  }
  if (player.boost > 0 && Math.random() < 0.9) spawnSmoke(player.x - Math.cos(player.angle) * 24, player.y - Math.sin(player.angle) * 24);

  // collisions
  if (res.impact > 110) {
    const dmg = Math.min(34, (res.impact - 110) * 0.055);
    damagePlayer(dmg);
    if (mission) applyMissionDamage(mission, dmg);
    gw.camera.shake = Math.min(16, 4 + dmg * 0.6);
    burstSparks(player.x + Math.cos(player.angle) * 16, player.y + Math.sin(player.angle) * 16, 10);
    audio.sfx('crash');
    if (crashRadioCd <= 0) { crashRadioCd = 9; djSay('crash'); }
  }
  crashRadioCd -= dt;
  gw.damageFlash = Math.max(0, gw.damageFlash - dt * 2.4);
  gw.bustedFlash = Math.max(0, gw.bustedFlash - dt * 1.2);

  updateTraffic(dt);
  collideTraffic();
  updateCops(dt);
  if (gw.state !== 'playing') { updateParticles(dt); return; }
  updateMission(dt);
  if (!mission && !offer) {
    offerTimer -= dt;
    if (offerTimer <= 0) makeOffer();
  }
  updateParticles(dt);

  // camera follow with look-ahead
  const tx = player.x + player.vx * 0.26, ty = player.y + player.vy * 0.26;
  const k = 1 - Math.exp(-5.5 * dt);
  gw.camera.x = lerp(gw.camera.x, tx, k);
  gw.camera.y = lerp(gw.camera.y, ty, k);
  gw.camera.shake *= Math.exp(-7 * dt);
  if (gw.camera.shake < 0.05) gw.camera.shake = 0;

  // ambient radio chatter
  radioIdleTimer -= dt;
  if (radioIdleTimer <= 0) {
    radioIdleTimer = 13 + Math.random() * 8;
    if (heat >= 1) djSay('heat');
    else if (!mission) djSay(dj.ambientKind({ heat }));
  }

  // interaction prompt
  const gd = Math.hypot(player.x - city.poiById.garage.entrance.x, player.y - city.poiById.garage.entrance.y);
  if (gd < 118) hud.prompt(`<b>E</b> · Ray's Garage — upgrades${heat > 0.4 ? ' &amp; respray' : ''}`);
  else if (!mission && offer) hud.prompt(`<b>E</b> · Accept the Fixer's job`);
  else hud.prompt('');
}

// ---------------------------------------------------------------------------
// Interaction / menus
// ---------------------------------------------------------------------------
function interact() {
  if (gw.state === 'title') { startGame(); return; }
  if (gw.state === 'playing') {
    const gd = Math.hypot(player.x - city.poiById.garage.entrance.x, player.y - city.poiById.garage.entrance.y);
    if (gd < 118) openGarage();
    else if (!mission && offer) acceptOffer();
  } else if (gw.state === 'garage') closeGarage();
  else if (gw.state === 'help') closeHelp();
  else if (gw.state === 'wrecked' || gw.state === 'busted') respawnAfterIncident();
}

function unstuck() {
  if (gw.state !== 'playing') return;
  const speed = Math.hypot(player.vx, player.vy);
  if (speed > 70) return;
  const n = nearestNode(player.x, player.y);
  const p = nodePos(n.i, n.j);
  player.x = p.x; player.y = p.y; player.vx = 0; player.vy = 0;
  gw.camera.x = p.x; gw.camera.y = p.y;
  audio.sfx('ui');
}

function startGame() {
  audio.init(); audio.resume();
  audio.setMuted(save.muted); audio.setRadio(save.radioOn);
  $('titleScreen').classList.add('hidden');
  hud.setVisible(true);
  if (gw.state === 'title') {
    gw.traffic.length = 0; gw.cops.length = 0; gw.particles.length = 0; gw.floaters.length = 0;
    for (let i = 0; i < 18; i++) spawnTraffic(true);
    player.x = city.spawn.x; player.y = city.spawn.y; player.angle = city.spawn.angle;
    player.vx = 0; player.vy = 0; player.hp = player.spec.maxHp; player.nitro = player.spec.nitroMax;
    gw.camera.x = player.x; gw.camera.y = player.y;
    heat = 0; mission = null; offer = null; offerTimer = 0.9; route = []; gw.route = [];
    gw.time = 0;
    djSay('idle');
  }
  gw.state = 'playing';
  $('hud').classList.remove('hidden');
}

function togglePause() {
  if (gw.state === 'playing') {
    gw.state = 'paused';
    $('pauseModal').classList.remove('hidden');
    audio.sfx('ui');
  } else if (gw.state === 'paused') {
    gw.state = 'playing';
    $('pauseModal').classList.add('hidden');
    audio.sfx('ui');
  }
}

function openHelp() {
  helpReturn = gw.state;
  $('helpModal').classList.remove('hidden');
  $('pauseModal').classList.add('hidden');
  $('titleScreen').classList.add('hidden');
  gw.state = 'help';
}
function closeHelp() {
  $('helpModal').classList.add('hidden');
  if (helpReturn === 'title') { gw.state = 'title'; $('titleScreen').classList.remove('hidden'); }
  else if (helpReturn === 'paused') { gw.state = 'paused'; $('pauseModal').classList.remove('hidden'); }
  else { gw.state = 'playing'; }
}

function toggleMute() {
  save.muted = !save.muted; persist();
  audio.setMuted(save.muted);
  updateMuteButtons();
}
function toggleRadio() {
  save.radioOn = !save.radioOn; persist();
  audio.setRadio(save.radioOn);
  updateMuteButtons();
}
function updateMuteButtons() {
  $('muteBtn').textContent = save.muted ? '🔇' : '🔊';
  const mb = $('pauseMute'); if (mb) mb.textContent = save.muted ? 'Sound: Off' : 'Sound: On';
  const rb = $('pauseRadio'); if (rb) rb.textContent = save.radioOn ? 'Radio: On' : 'Radio: Off';
  const tb = $('titleSound'); if (tb) tb.textContent = save.muted ? 'Sound: Off' : 'Sound: On';
}

// --- garage ---
function openGarage() {
  if (gw.state !== 'playing') return;
  gw.state = 'garage';
  renderGarage();
  $('garageModal').classList.remove('hidden');
  audio.sfx('ui');
}
function closeGarage() {
  $('garageModal').classList.add('hidden');
  gw.state = 'playing';
  audio.sfx('ui');
}
function renderGarage() {
  const box = $('garageUpgrades');
  let html = '';
  UPGRADE_ORDER.forEach((key, i) => {
    const u = UPGRADES[key];
    const lvl = save.upgrades[key] || 0;
    const maxed = lvl >= u.max;
    const cost = maxed ? 0 : upgradeCost(key, lvl);
    const afford = save.cash >= cost;
    html += `<button class="upg-card${maxed ? ' maxed' : ''}${!maxed && !afford ? ' poor' : ''}" data-upg="${key}">
      <span class="upg-key">${i + 1}</span>
      <span class="upg-body"><span class="upg-name">${u.name} <em>Lv ${lvl}/${u.max}</em></span>
      <span class="upg-desc">${u.desc}</span></span>
      <span class="upg-cost">${maxed ? 'MAX' : fmtMoney(cost)}</span>
    </button>`;
  });
  box.innerHTML = html;
  box.querySelectorAll('.upg-card').forEach((b) => b.addEventListener('click', () => buyUpgrade(b.dataset.upg)));
  const stars = Math.ceil(heat);
  const rcost = stars > 0 ? 120 * stars : 0;
  const rb = $('resprayBtn');
  if (stars > 0) {
    rb.disabled = save.cash < rcost;
    rb.innerHTML = `Respray — clear ${stars}★ heat <b>${fmtMoney(rcost)}</b>`;
    rb.classList.remove('hidden');
  } else { rb.classList.add('hidden'); }
  $('garageCash').textContent = fmtMoney(save.cash);
  $('garageStats').innerHTML = `Top speed <b>${Math.round(player.spec.maxSpeed * 0.5)} km/h</b> · Grip <b>${player.spec.grip.toFixed(1)}</b> · Nitro <b>${Math.round(player.spec.nitroMax)}</b> · Chassis <b>${Math.round(player.hp)}/${player.spec.maxHp}</b>`;
}
function buyUpgrade(key) {
  if (gw.state !== 'garage') return;
  const u = UPGRADES[key];
  const lvl = save.upgrades[key] || 0;
  if (lvl >= u.max) return;
  const cost = upgradeCost(key, lvl);
  if (save.cash < cost) { audio.sfx('fail'); return; }
  save.cash -= cost;
  save.upgrades[key] = lvl + 1;
  applyUpgrades(key);
  persist();
  audio.sfx('cash');
  renderGarage();
}
function applyUpgrades(boughtKey) {
  const old = player.spec;
  const spec = carSpec(save.upgrades);
  player.spec = spec;
  if (boughtKey === 'armor') player.hp = Math.min(spec.maxHp, player.hp + (spec.maxHp - old.maxHp));
  else player.hp = Math.min(player.hp, spec.maxHp);
  if (boughtKey === 'nitro') player.nitro = Math.min(spec.nitroMax, player.nitro + (spec.nitroMax - old.nitroMax));
  player.nitro = Math.min(player.nitro, spec.nitroMax);
}
function respray() {
  const stars = Math.ceil(heat);
  if (stars <= 0) return;
  const cost = 120 * stars;
  if (save.cash < cost) { audio.sfx('fail'); return; }
  save.cash -= cost;
  heat = 0; gw.heat = 0; gw.cops.length = 0; evadeTimer = 0; bustedTimer = 0;
  persist(); audio.sfx('cash');
  toast('Resprayed — the heat is off your tail');
  renderGarage();
}

function resetSave() {
  if (!window.confirm('Reset all progress (cash, rep, upgrades)?')) return;
  save = JSON.parse(JSON.stringify(DEFAULT_SAVE));
  const oldSpec = player.spec;
  player.spec = carSpec(save.upgrades);
  player.hp = player.spec.maxHp; player.nitro = player.spec.nitroMax;
  persist(); refreshRank(); renderGarage(); updateMuteButtons();
  audio.setMuted(save.muted); audio.setRadio(save.radioOn);
}

// --- end modal ---
function showEndModal(title, msgHtml, btnLabel) {
  $('endTitle').textContent = title;
  $('endTitle').className = title === 'BUSTED' ? 'bust' : 'wreck';
  $('endMsg').innerHTML = msgHtml;
  $('endBtn').textContent = btnLabel;
  $('endModal').classList.remove('hidden');
  hud.setVisible(false);
}
function hideEndModal() {
  $('endModal').classList.add('hidden');
  hud.setVisible(true);
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------
window.addEventListener('keydown', (e) => {
  const code = e.code;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(code)) e.preventDefault();
  if (e.repeat) return;
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'Space'].includes(code)) keys.add(code);

  if (code === 'KeyE' || code === 'Enter') {
    if (gw.state === 'title') { startGame(); return; }
    if (gw.state === 'playing' || gw.state === 'garage' || gw.state === 'help' || gw.state === 'wrecked' || gw.state === 'busted') { interact(); return; }
  }
  if (code === 'Escape' || code === 'KeyP') {
    if (gw.state === 'playing' || gw.state === 'paused') togglePause();
    else if (gw.state === 'garage') closeGarage();
    else if (gw.state === 'help') closeHelp();
    return;
  }
  if (code === 'KeyM') { toggleMute(); return; }
  if (code === 'KeyR') { unstuck(); return; }
  if (gw.state === 'garage') {
    if (code.startsWith('Digit')) {
      const idx = parseInt(code.slice(5), 10) - 1;
      if (idx >= 0 && idx < UPGRADE_ORDER.length) buyUpgrade(UPGRADE_ORDER[idx]);
    }
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

// touch controls
function bindTouch(id, key) {
  const el = $(id);
  if (!el) return;
  const on = (e) => { e.preventDefault(); touchInput[key] = true; el.classList.add('down'); audio.init(); audio.resume(); };
  const off = (e) => { e.preventDefault(); touchInput[key] = false; el.classList.remove('down'); };
  el.addEventListener('pointerdown', on);
  el.addEventListener('pointerup', off);
  el.addEventListener('pointercancel', off);
  el.addEventListener('pointerleave', off);
}

function bindUI() {
  $('startBtn').addEventListener('click', startGame);
  $('howBtn').addEventListener('click', openHelp);
  $('closeHelp').addEventListener('click', closeHelp);
  $('closeHelp2').addEventListener('click', closeHelp);
  $('titleSound').addEventListener('click', () => { audio.init(); toggleMute(); });
  $('muteBtn').addEventListener('click', toggleMute);
  $('pauseBtn').addEventListener('click', togglePause);
  $('resumeBtn').addEventListener('click', togglePause);
  $('helpBtn').addEventListener('click', openHelp);
  $('pauseMute').addEventListener('click', toggleMute);
  $('pauseRadio').addEventListener('click', toggleRadio);
  $('resetBtn').addEventListener('click', resetSave);
  $('garageClose').addEventListener('click', closeGarage);
  $('resprayBtn').addEventListener('click', respray);
  $('endBtn').addEventListener('click', respawnAfterIncident);
  $('touchE').addEventListener('click', interact);
  bindTouch('tLeft', 'left'); bindTouch('tRight', 'right'); bindTouch('tGas', 'gas'); bindTouch('tBrake', 'brake');
  bindTouch('tDrift', 'handbrake'); bindTouch('tNitro', 'nitro');
  if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) $('touch').classList.remove('hidden');
}

// ---------------------------------------------------------------------------
// Render + main loop
// ---------------------------------------------------------------------------
function render() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, gw.viewW, gw.viewH);
  gw.state = gw.state; // no-op; keeps object shape for debugging
  drawWorld(ctx, gw);
}

let lastNow = performance.now();
let acc = 0;
const STEP = 1 / 60;

function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.1, (now - lastNow) / 1000);
  lastNow = now;

  if (gw.state === 'playing') {
    acc += dt;
    let steps = 0;
    while (acc >= STEP && steps < 5) { simulate(STEP); acc -= STEP; steps++; if (gw.state !== 'playing') break; }
    if (steps >= 5) acc = 0;
  } else if (gw.state === 'title' || gw.state === 'help' && helpReturn === 'title') {
    gw.time += dt;
    const cx = 2752, t = gw.time;
    gw.camera.x = cx + Math.sin(t * 0.11) * 950;
    gw.camera.y = cx + Math.cos(t * 0.083) * 820;
  }

  render();
  if (gw.state !== 'title') {
    gw.save = save; gw.heat = heat;
    if (gw.state !== 'help') hud.update(gw);
  }

  // audio continuous layers
  if (audio.ready) {
    let sirenDist = 1;
    for (const c of gw.cops) {
      const d = Math.hypot(c.x - player.x, c.y - player.y);
      sirenDist = Math.min(sirenDist, clamp(d / 900, 0, 1));
    }
    audio.update(dt, {
      speed: Math.hypot(player.vx, player.vy), throttle: keys.has('KeyW') || keys.has('ArrowUp') || touchInput.gas ? 1 : 0,
      drifting: player.drifting, slip: player.slip, boost: player.boost > 0, sirenDist, kind: 'player',
    });
  }
}

// ---------------------------------------------------------------------------
// Boot + QA hooks
// ---------------------------------------------------------------------------
function snapshot() {
  return {
    state: gw.state, x: Math.round(player.x), y: Math.round(player.y), angle: +player.angle.toFixed(2),
    speed: Math.round(Math.hypot(player.vx, player.vy)), hp: Math.round(player.hp), nitro: Math.round(player.nitro),
    cash: save.cash, rep: save.rep, rank: rankFor(save.rep).name, heat: +heat.toFixed(2), cops: gw.cops.length,
    traffic: gw.traffic.length, time: +gw.time.toFixed(2),
    mission: mission ? { id: mission.id, type: mission.type, phase: mission.phase, cpIndex: mission.cpIndex, timeLeft: +mission.timeLeft.toFixed(1), payout: mission.payoutNow, target: missionTarget(mission) } : null,
    offer: offer ? { id: offer.id, type: offer.type, title: offer.title, payout: offer.payout, timeLimit: offer.timeLimit } : null,
    completed: save.completed, upgrades: { ...save.upgrades },
  };
}
window.SunsetGetaway = { getState: snapshot };

if (new URLSearchParams(location.search).has('debug')) {
  window.__SG_DEBUG__ = {
    start: startGame,
    teleport(x, y) { player.x = x; player.y = y; player.vx = 0; player.vy = 0; gw.camera.x = x; gw.camera.y = y; },
    teleportToPoi(id, off = 0) {
      const p = city.poiById[id]; player.x = p.entrance.x; player.y = p.entrance.y + off; player.vx = 0; player.vy = 0; gw.camera.x = player.x; gw.camera.y = player.y;
    },
    teleportToTarget() { const t = missionTarget(mission); if (t) this.teleport(t.x, t.y); },
    giveOffer() { if (!mission) makeOffer(); },
    forceOffer(type) {
      if (mission) return null;
      for (let i = 0; i < 400; i++) {
        const c = director.generate({ rep: save.rep, cash: save.cash, x: player.x, y: player.y, completed: save.completed });
        if (!type || c.type === type) { offer = c; gw.offer = c; return c; }
      }
      return null;
    },
    accept() { acceptOffer(); },
    complete() { if (mission && mission.status === 'active') { mission.phase = 'dropoff'; completeMission(); } },
    setHeat(v) { heat = clamp(v, 0, 5); },
    setVel(vx, vy) { player.vx = vx; player.vy = vy; },
    face(a) { player.angle = a; },
    setHp(v) { player.hp = clamp(v, 1, player.spec.maxHp); },
    hurt(v) { damagePlayer(v); },
    addCash(v) { save.cash += v; persist(); refreshRank(); },
    setNitro(v) { player.nitro = v; },
    openGarage, closeGarage,
    spawnCop, respawnAfterIncident,
    setTime(t) { gw.time = t; },
    director, city,
    autopilot(on) { ap.on = !!on; if (ap.grid !== undefined) ap.grid = undefined; ap.prev = null; ap.target = null; ap.stuck = 0; },
    get mission() { return mission; },
    get offer() { return offer; },
    get heat() { return heat; },
    get cops() { return gw.cops; },
    get traffic() { return gw.traffic; },
  };
}

bindUI();
updateMuteButtons();
requestAnimationFrame(frame);
