// Procedural city generator for SUNSET GETAWAY — Palmaro Coast.
// Deterministic for a given seed: tiles, blocks, buildings, trees, POIs, colliders.

import { T, BLOCK, ROADW, PITCH, GRID, M, MAP_TILES, TL, nodePos, CITY_X0, CITY_X1 } from './config.js';
import { Rng } from './rng.js';

const BUILDING_COLORS = [
  '#f2b8a2', '#e9c46a', '#f4a261', '#e07a5f', '#2a9d8f', '#8ecae6', '#ffb4a2',
  '#cdb4db', '#ffc8dd', '#a8dadc', '#f1e3d3', '#d4a373', '#ffd6a5', '#b8c0ff',
  '#f7a072', '#90be6d', '#f9c74f', '#ffadad', '#a0c4ff', '#f4acb7',
];

// Fixed points of interest. `b` = [block x, block y] in the 9x9 block grid.
const POI_TABLE = [
  { id: 'garage',  name: "RAY'S GARAGE",    short: 'G', b: [4, 4], color: '#ffd166', side: 'N' },
  { id: 'diner',   name: 'NEON DINER',      short: 'D', b: [2, 4], color: '#ff5d8f', side: 'S' },
  { id: 'casino',  name: 'CORAL CASINO',    short: 'C', b: [6, 2], color: '#ffd166', side: 'W' },
  { id: 'marina',  name: 'PALMARO MARINA',  short: 'M', b: [1, 7], color: '#4cc9f0', side: 'N' },
  { id: 'yacht',   name: 'YACHT CLUB',      short: 'Y', b: [7, 7], color: '#4cc9f0', side: 'N' },
  { id: 'motel',   name: 'MOTEL AZUL',      short: 'Z', b: [1, 2], color: '#9b8cff', side: 'E' },
  { id: 'harbor',  name: 'OLD HARBOR',      short: 'H', b: [7, 4], color: '#ff8c42', side: 'W' },
  { id: 'heights', name: 'PALM HEIGHTS',    short: 'P', b: [4, 1], color: '#80ed99', side: 'S' },
  { id: 'pigeon',  name: 'PIGEON PLAZA',    short: 'Q', b: [4, 7], color: '#ffa8c9', side: 'N' },
  { id: 'arcade',  name: 'STARLIGHT ARCADE',short: 'A', b: [6, 5], color: '#c77dff', side: 'E' },
  { id: 'dock',    name: 'DOCK 9',          short: '9', b: [0, 5], color: '#ffb703', side: 'N' },
  { id: 'police',  name: 'POLICE HQ',       short: 'K', b: [3, 1], color: '#4895ef', side: 'S' },
];

const NEON_WORDS = ['HOTEL', 'SURF', 'TACOS', 'CLUB', 'PIZZA', 'OPEN', 'PAWN', 'MOTEL', 'LIQUOR', 'TATTOO', 'ARCADE', 'RADIO', 'CAFE', 'BILLIARDS', '24H'];
const NEON_COLORS = ['#ff4d94', '#3ddcff', '#ffd166', '#b388ff', '#ff8c42', '#5ef2b3'];

function blockPx(bi, bj) {
  const x0 = (M + bi * PITCH + ROADW) * T;
  const y0 = (M + bj * PITCH + ROADW) * T;
  return { x0, y0, x1: x0 + BLOCK * T, y1: y0 + BLOCK * T };
}

function splitLot(rng, rect, depth, out) {
  const { x, y, w, h } = rect;
  const canV = w >= 150, canH = h >= 150;
  if (depth <= 0 || (!canV && !canH)) { out.push(rect); return; }
  if (w * h < 150 * 150 && rng.chance(0.55)) { out.push(rect); return; }
  const vertical = w > h ? rng.chance(0.82) : rng.chance(0.18);
  if (vertical && canV) {
    const cut = Math.round(w * rng.range(0.38, 0.62));
    splitLot(rng, { x, y, w: cut, h }, depth - 1, out);
    splitLot(rng, { x: x + cut, y, w: w - cut, h }, depth - 1, out);
  } else if (canH) {
    const cut = Math.round(h * rng.range(0.38, 0.62));
    splitLot(rng, { x, y, w, h: cut }, depth - 1, out);
    splitLot(rng, { x, y: y + cut, w, h: h - cut }, depth - 1, out);
  } else {
    out.push(rect);
  }
}

export function generateCity(seed = 88) {
  const rng = new Rng(seed);
  const tiles = new Uint8Array(MAP_TILES * MAP_TILES);
  const cityEnd = M + GRID * PITCH + ROADW; // exclusive tile bound

  // --- 1. terrain tiles -------------------------------------------------
  for (let ty = 0; ty < MAP_TILES; ty++) {
    for (let tx = 0; tx < MAP_TILES; tx++) {
      let kind;
      if (tx < M || ty < M || tx >= cityEnd || ty >= cityEnd) {
        const dx = tx < M ? M - tx : tx >= cityEnd ? tx - cityEnd + 1 : 0;
        const dy = ty < M ? M - ty : ty >= cityEnd ? ty - cityEnd + 1 : 0;
        kind = Math.max(dx, dy) <= 2 ? TL.SAND : TL.WATER;
      } else {
        const rx = (tx - M) % PITCH, ry = (ty - M) % PITCH;
        kind = (rx < ROADW || ry < ROADW) ? TL.ROAD : TL.URBAN;
      }
      tiles[ty * MAP_TILES + tx] = kind;
    }
  }

  // --- 2. blocks ---------------------------------------------------------
  const poiByBlock = new Map();
  const poi = POI_TABLE.map((p) => {
    const [bi, bj] = p.b;
    const bp = blockPx(bi, bj);
    // entrance sits in the road lane on the chosen side of the block
    let ex, ey;
    if (p.side === 'N') { ex = bp.x0 + 192; ey = bp.y0 - 32; }
    else if (p.side === 'S') { ex = bp.x0 + 192; ey = bp.y1 + 32; }
    else if (p.side === 'W') { ex = bp.x0 - 32; ey = bp.y0 + 192; }
    else { ex = bp.x1 + 32; ey = bp.y0 + 192; }
    const obj = { id: p.id, name: p.name, short: p.short, color: p.color, bi, bj, ...bp, entrance: { x: ex, y: ey }, side: p.side };
    poiByBlock.set(bj * GRID + bi, obj);
    return obj;
  });
  const poiById = Object.fromEntries(poi.map((p) => [p.id, p]));

  const blocks = [];
  for (let bj = 0; bj < GRID; bj++) {
    for (let bi = 0; bi < GRID; bi++) {
      const idx = bj * GRID + bi;
      const bp = blockPx(bi, bj);
      let kind, p = null;
      if (poiByBlock.has(idx)) { kind = 'landmark'; p = poiByBlock.get(idx); }
      else {
        const r = rng.next();
        kind = r < 0.80 ? 'urban' : r < 0.895 ? 'park' : r < 0.965 ? 'parking' : 'plaza';
      }
      const blk = { bi, bj, idx, kind, x0: bp.x0, y0: bp.y0, x1: bp.x1, y1: bp.y1, poi: p };
      blocks.push(blk);
      // paint block tiles
      const tk = kind === 'park' ? TL.GRASS : kind === 'parking' ? TL.PARKING : kind === 'plaza' ? TL.PLAZA : TL.URBAN;
      for (let ty = M + bj * PITCH + ROADW; ty < M + bj * PITCH + ROADW + BLOCK; ty++) {
        for (let tx = M + bi * PITCH + ROADW; tx < M + bi * PITCH + ROADW + BLOCK; tx++) {
          tiles[ty * MAP_TILES + tx] = tk;
        }
      }
    }
  }

  // --- 3. buildings, trees, props -----------------------------------------
  const buildings = [];
  const trees = [];
  const props = [];
  const colliders = []; // AABB list {x,y,w,h,kind}

  const addRect = (x, y, w, h) => colliders.push({ x, y, w, h });

  for (const blk of blocks) {
    const bx = blk.x0, by = blk.y0, bw = blk.x1 - blk.x0; // 384
    if (blk.kind === 'landmark') {
      const inset = 24;
      const rect = { x: bx + inset, y: by + inset, w: bw - inset * 2, h: bw - inset * 2 };
      buildings.push({
        ...rect, fill: blk.poi.color, tier: 2, landmark: true, poiId: blk.poi.id,
        signText: blk.poi.name, signColor: '#fff4d6', bodyTint: '#2b2d42',
        windows: { cols: 6, rows: 5 }, collider: true,
      });
      addRect(rect.x, rect.y, rect.w, rect.h);
      // small planters at the corners
      trees.push({ x: bx + 14, y: by + bw - 14, size: 0.8, kind: 'palm' });
      trees.push({ x: bx + bw - 14, y: by + 14, size: 0.8, kind: 'palm' });
      props.push({ type: 'lamp', x: bx + 8, y: by + 8 });
      props.push({ type: 'lamp', x: bx + bw - 8, y: by + bw - 8 });
    } else if (blk.kind === 'urban') {
      const lots = [];
      splitLot(rng, { x: bx + 18, y: by + 18, w: bw - 36, h: bw - 36 }, 3, lots);
      for (const lot of lots) {
        const inX = rng.range(4, 12), inY = rng.range(4, 12);
        const rect = {
          x: lot.x + inX, y: lot.y + inY,
          w: Math.max(40, lot.w - inX - rng.range(4, 12)),
          h: Math.max(40, lot.h - inY - rng.range(4, 12)),
        };
        rect.w = Math.min(rect.w, bx + bw - 12 - rect.x);
        rect.h = Math.min(rect.h, by + bw - 12 - rect.y);
        const hasSign = rng.chance(0.34);
        const b = {
          ...rect,
          fill: rng.pick(BUILDING_COLORS),
          tier: rng.range(0.2, 1),
          landmark: false,
          signText: hasSign ? rng.pick(NEON_WORDS) : null,
          signColor: hasSign ? rng.pick(NEON_COLORS) : null,
          windows: { cols: Math.max(2, Math.round(rect.w / 34)), rows: Math.max(2, Math.round(rect.h / 34)) },
          collider: true,
        };
        buildings.push(b);
        addRect(rect.x, rect.y, rect.w, rect.h);
      }
      // palms on the sidewalk ring
      const n = rng.int(1, 4);
      for (let k = 0; k < n; k++) {
        const side = rng.int(0, 3);
        const t = rng.range(0.15, 0.85);
        if (side === 0) trees.push({ x: bx + bw * t, y: by + 8, size: rng.range(0.7, 1.05), kind: 'palm' });
        else if (side === 1) trees.push({ x: bx + bw * t, y: by + bw - 8, size: rng.range(0.7, 1.05), kind: 'palm' });
        else if (side === 2) trees.push({ x: bx + 8, y: by + bw * t, size: rng.range(0.7, 1.05), kind: 'palm' });
        else trees.push({ x: bx + bw - 8, y: by + bw * t, size: rng.range(0.7, 1.05), kind: 'palm' });
      }
      props.push({ type: 'lamp', x: bx + 4, y: by + 4 });
      props.push({ type: 'lamp', x: bx + bw - 4, y: by + bw - 4 });
    } else if (blk.kind === 'park') {
      const n = rng.int(7, 12);
      for (let k = 0; k < n; k++) {
        const tx = bx + rng.range(34, bw - 34), ty = by + rng.range(34, bw - 34);
        const sz = rng.range(0.8, 1.25);
        trees.push({ x: tx, y: ty, size: sz, kind: rng.chance(0.3) ? 'bush' : 'palm' });
        addRect(tx - 7 * sz, ty - 7 * sz, 14 * sz, 14 * sz);
      }
      props.push({ type: 'bench', x: bx + 192, y: by + 192 });
    } else if (blk.kind === 'parking') {
      const n = rng.int(4, 9);
      for (let k = 0; k < n; k++) {
        const px = bx + 60 + (k % 2) * 150 + rng.range(-8, 8);
        const py = by + 70 + Math.floor(k / 2) * 74 + rng.range(-6, 6);
        if (px < bx + bw - 30 && py < by + bw - 20) props.push({ type: 'parked', x: px, y: py, angle: rng.chance(0.5) ? 0 : Math.PI, color: rng.pick(BUILDING_COLORS) });
      }
      trees.push({ x: bx + 18, y: by + 18, size: 0.8, kind: 'palm' });
    } else if (blk.kind === 'plaza') {
      // fountain
      addRect(bx + 192 - 30, by + 192 - 30, 60, 60);
      props.push({ type: 'fountain', x: bx + 192, y: by + 192 });
      for (const [dx, dy] of [[40, 40], [344, 40], [40, 344], [344, 344]]) {
        trees.push({ x: bx + dx, y: by + dy, size: 0.95, kind: 'palm' });
        addRect(bx + dx - 7, by + dy - 7, 14, 14);
      }
    }
  }

  // street lamps along the roads (at every block corner area) — purely decorative
  for (let bj = 0; bj < GRID; bj += 2) {
    for (let bi = 0; bi < GRID; bi += 2) {
      const bp = blockPx(bi, bj);
      props.push({ type: 'lamp', x: bp.x0 - 10, y: bp.y0 - 10 });
    }
  }

  // --- 4. spatial hash for colliders --------------------------------------
  const HASH = 256;
  const hashW = Math.ceil((MAP_TILES * T) / HASH) + 1;
  const buckets = Array.from({ length: hashW * hashW }, () => []);
  colliders.forEach((c, i) => {
    const x0 = Math.floor(c.x / HASH), y0 = Math.floor(c.y / HASH);
    const x1 = Math.floor((c.x + c.w) / HASH), y1 = Math.floor((c.y + c.h) / HASH);
    for (let gy = y0; gy <= y1; gy++) for (let gx = x0; gx <= x1; gx++) {
      if (gx >= 0 && gy >= 0 && gx < hashW && gy < hashW) buckets[gy * hashW + gx].push(i);
    }
  });

  function collidersNear(x, y, r) {
    const out = [];
    const x0 = Math.floor((x - r) / HASH), y0 = Math.floor((y - r) / HASH);
    const x1 = Math.floor((x + r) / HASH), y1 = Math.floor((y + r) / HASH);
    const seen = new Set();
    for (let gy = y0; gy <= y1; gy++) for (let gx = x0; gx <= x1; gx++) {
      if (gx < 0 || gy < 0 || gx >= hashW || gy >= hashW) continue;
      for (const i of buckets[gy * hashW + gx]) {
        if (!seen.has(i)) { seen.add(i); out.push(colliders[i]); }
      }
    }
    return out;
  }

  function tileAt(x, y) {
    const tx = Math.floor(x / T), ty = Math.floor(y / T);
    if (tx < 0 || ty < 0 || tx >= MAP_TILES || ty >= MAP_TILES) return TL.WATER;
    return tiles[ty * MAP_TILES + tx];
  }

  function blockAt(x, y) {
    const tx = Math.floor(x / T), ty = Math.floor(y / T);
    if (tx < M || ty < M || tx >= M + GRID * PITCH + ROADW || ty >= M + GRID * PITCH + ROADW) return null;
    const bi = Math.floor((tx - M) / PITCH), bj = Math.floor((ty - M) / PITCH);
    if (bi < 0 || bj < 0 || bi >= GRID || bj >= GRID) return null;
    return blocks[bj * GRID + bi];
  }

  function pointInBuilding(x, y) {
    for (const c of collidersNear(x, y, 2)) {
      if (x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h) return true;
    }
    return false;
  }

  // line of sight between two world points (sampled against building colliders)
  function hasLOS(ax, ay, bx, by) {
    const d = Math.hypot(bx - ax, by - ay);
    const steps = Math.max(2, Math.ceil(d / 22));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (pointInBuilding(ax + (bx - ax) * t, ay + (by - ay) * t)) return false;
    }
    return true;
  }

  const spawnNode = nodePos(4, 4);
  const spawn = { x: spawnNode.x - 96, y: spawnNode.y + 32, angle: 0 };

  return {
    seed, tiles, blocks, buildings, trees, props, poi, poiById, colliders,
    collidersNear, tileAt, blockAt, pointInBuilding, hasLOS, spawn,
  };
}
