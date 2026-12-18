// SUNSET GETAWAY — shared constants & tiny pure helpers.
// Everything in this file is browser-safe (no DOM access).

export const T = 64;            // tile size in world units (px)
export const BLOCK = 6;         // interior tiles per city block
export const ROADW = 2;         // road width in tiles
export const PITCH = BLOCK + ROADW; // 8 tiles between parallel road centres
export const GRID = 9;          // blocks per side
export const M = 6;             // margin tiles (2 sand + 4 water) around the city
export const MAP_TILES = M * 2 + GRID * PITCH + ROADW; // 86
export const WORLD = MAP_TILES * T; // 5504
export const NODES = GRID + 1;  // 10 x 10 intersections
export const LANE = 32;         // lane offset from road centre line (half of one lane)
export const ROAD_HALF = ROADW * T / 2; // 64

// tile kinds
export const TL = { WATER: 0, SAND: 1, ROAD: 2, URBAN: 3, GRASS: 4, PARKING: 5, PLAZA: 6 };

// City rectangle in world px (the road grid's outer edge)
export const CITY_X0 = M * T;
export const CITY_Y0 = M * T;
export const CITY_X1 = (M + GRID * PITCH + ROADW) * T;
export const CITY_Y1 = CITY_X1;

export const SAND_MARGIN = 2 * T; // drivable sand strip outside the city rect

export function nodePos(i, j) {
  return { x: (M + i * PITCH + 1) * T, y: (M + j * PITCH + 1) * T };
}

export function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function dist(ax, ay, bx, by) { return Math.hypot(bx - ax, by - ay); }
export function angleDiff(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
export function fmtMoney(n) { return '$' + Math.round(n).toLocaleString('en-US'); }
export function fmtTime(s) {
  s = Math.max(0, s);
  const m = Math.floor(s / 60), r = Math.floor(s % 60);
  return m + ':' + String(r).padStart(2, '0');
}

// tile classification straight from a world position (mirrors generateCity's tiling rules)
export function tileKindAt(x, y) {
  const tx = Math.floor(x / T), ty = Math.floor(y / T);
  if (tx < 0 || ty < 0 || tx >= MAP_TILES || ty >= MAP_TILES) return TL.WATER;
  const inCityX = tx >= M && tx < M + GRID * PITCH + ROADW;
  const inCityY = ty >= M && ty < M + GRID * PITCH + ROADW;
  if (!inCityX || !inCityY) {
    const dx = tx < M ? M - tx : tx >= M + GRID * PITCH + ROADW ? tx - (M + GRID * PITCH + ROADW) + 1 : 0;
    const dy = ty < M ? M - ty : ty >= M + GRID * PITCH + ROADW ? ty - (M + GRID * PITCH + ROADW) + 1 : 0;
    const d = Math.max(dx, dy);
    return d <= 2 ? TL.SAND : TL.WATER;
  }
  const rx = (tx - M) % PITCH, ry = (ty - M) % PITCH;
  if (rx < ROADW || ry < ROADW) return TL.ROAD;
  return TL.URBAN; // block interior: refined by the city's block map when needed
}

export function isRoadBand(v) {
  const rel = (v - M * T) % (PITCH * T);
  return rel >= 0 && rel < ROADW * T;
}

export function isOnRoad(x, y) {
  if (x < CITY_X0 || y < CITY_Y0 || x > CITY_X1 || y > CITY_Y1) return false;
  const rx = (x - M * T) % (PITCH * T), ry = (y - M * T) % (PITCH * T);
  return rx < ROADW * T || ry < ROADW * T;
}

// Surface speed multiplier: sand & grass & plazas are slower than asphalt.
export function surfaceFactor(kind) {
  switch (kind) {
    case TL.ROAD: return 1;
    case TL.SAND: return 0.72;
    case TL.GRASS: return 0.66;
    case TL.PARKING: return 0.95;
    case TL.PLAZA: return 0.88;
    default: return 0.9;
  }
}

export const GAME_TITLE = 'SUNSET GETAWAY';
export const SAVE_KEY = 'sunset-getaway.save.v1';
