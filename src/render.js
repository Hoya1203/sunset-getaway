// Canvas 2D renderer for SUNSET GETAWAY.
// Static city is pre-rendered into lazily-created 512px chunk canvases; everything
// dynamic (cars, markers, particles, lighting) is drawn on top every frame.

import { T, BLOCK, ROADW, ROAD_HALF, PITCH, GRID, M, MAP_TILES, WORLD, TL, CITY_X0, CITY_X1, LANE, clamp } from './config.js';

const CHUNK = 512;
const chunkCache = new Map();
export function clearChunkCache() { chunkCache.clear(); }
const FONT_DISPLAY = "'SG', 'Arial Black', Arial, sans-serif";
const FONT_UI = "'SG', Arial, sans-serif";

function rr(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function shade(hex, amt) {
  // amt -1..1 darken/lighten
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  if (amt >= 0) { r = r + (255 - r) * amt; g = g + (255 - g) * amt; b = b + (255 - b) * amt; }
  else { r *= 1 + amt; g *= 1 + amt; b *= 1 + amt; }
  const h = (v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0');
  return '#' + h(r) + h(g) + h(b);
}

// ---------------------------------------------------------------------------
// Static chunk painter
// ---------------------------------------------------------------------------
function paintChunk(city, cx, cy) {
  const c = document.createElement('canvas');
  c.width = CHUNK; c.height = CHUNK;
  const g = c.getContext('2d');
  const ox = cx * CHUNK, oy = cy * CHUNK;
  g.translate(-ox, -oy);

  // --- terrain tiles ---
  const tx0 = Math.max(0, Math.floor(ox / T)), tx1 = Math.min(MAP_TILES - 1, Math.floor((ox + CHUNK) / T));
  const ty0 = Math.max(0, Math.floor(oy / T)), ty1 = Math.min(MAP_TILES - 1, Math.floor((oy + CHUNK) / T));
  for (let ty = ty0; ty <= ty1; ty++) {
    for (let tx = tx0; tx <= tx1; tx++) {
      const k = city.tiles[ty * MAP_TILES + tx];
      const x = tx * T, y = ty * T;
      if (k === TL.WATER) {
        g.fillStyle = '#0c4258';
        g.fillRect(x, y, T, T);
        // painted waves
        g.strokeStyle = 'rgba(120,220,235,0.13)'; g.lineWidth = 2;
        const h = ((tx * 73 + ty * 37) % 23) / 23;
        g.beginPath();
        g.moveTo(x + 8, y + 14 + h * 30);
        g.quadraticCurveTo(x + 22, y + 8 + h * 30, x + 36, y + 14 + h * 30);
        g.quadraticCurveTo(x + 50, y + 20 + h * 30, x + 62, y + 14 + h * 30);
        g.stroke();
      } else if (k === TL.SAND) {
        g.fillStyle = '#f1d29b';
        g.fillRect(x, y, T, T);
        g.fillStyle = 'rgba(190,140,80,0.25)';
        for (let s = 0; s < 3; s++) {
          const sx = x + ((tx * 17 + ty * 29 + s * 23) % 56) + 4;
          const sy = y + ((tx * 31 + ty * 13 + s * 41) % 56) + 4;
          g.fillRect(sx, sy, 2, 2);
        }
      } else if (k === TL.ROAD) {
        g.fillStyle = '#2c2a3f';
        g.fillRect(x, y, T, T);
        g.fillStyle = 'rgba(255,255,255,0.025)';
        g.fillRect(x + ((tx * 7) % 20), y + ((ty * 11) % 30), 24, 2);
      } else if (k === TL.GRASS) {
        g.fillStyle = '#37725a';
        g.fillRect(x, y, T, T);
        g.fillStyle = 'rgba(255,255,255,0.05)';
        g.beginPath(); g.arc(x + ((tx * 23) % 40) + 12, y + ((ty * 17) % 40) + 12, 16, 0, 7); g.fill();
      } else if (k === TL.PARKING) {
        g.fillStyle = '#39364d';
        g.fillRect(x, y, T, T);
      } else if (k === TL.PLAZA) {
        g.fillStyle = '#c99c78';
        g.fillRect(x, y, T, T);
        g.strokeStyle = 'rgba(90,50,30,0.18)'; g.lineWidth = 1;
        g.strokeRect(x + 0.5, y + 0.5, T - 1, T - 1);
      }
    }
  }

  // --- road markings (world aligned) ---
  g.save();
  g.lineCap = 'butt';
  // center dashed lines on every road segment
  for (let i = 0; i <= GRID; i++) {
    const cxp = (M + i * PITCH + 1) * T; // vertical road centre x
    const y0 = Math.max((M + 0) * T, oy - 40), y1 = Math.min((M + GRID * PITCH + ROADW) * T, oy + CHUNK + 40);
    if (cxp >= ox - 10 && cxp <= ox + CHUNK + 10) {
      g.strokeStyle = 'rgba(255,210,120,0.55)'; g.lineWidth = 3; g.setLineDash([16, 16]);
      g.beginPath(); g.moveTo(cxp, y0); g.lineTo(cxp, y1); g.stroke();
    }
    const cyp = (M + i * PITCH + 1) * T;
    const x0 = Math.max((M + 0) * T, ox - 40), x1 = Math.min((M + GRID * PITCH + ROADW) * T, ox + CHUNK + 40);
    if (cyp >= oy - 10 && cyp <= oy + CHUNK + 10) {
      g.strokeStyle = 'rgba(255,210,120,0.55)'; g.lineWidth = 3; g.setLineDash([16, 16]);
      g.beginPath(); g.moveTo(x0, cyp); g.lineTo(x1, cyp); g.stroke();
    }
  }
  g.setLineDash([]);
  // crosswalks around intersections in view
  for (let j = 0; j <= GRID; j++) {
    for (let i = 0; i <= GRID; i++) {
      const nx = (M + i * PITCH + 1) * T, ny = (M + j * PITCH + 1) * T;
      if (nx < ox - 160 || nx > ox + CHUNK + 160 || ny < oy - 160 || ny > oy + CHUNK + 160) continue;
      g.fillStyle = 'rgba(240,236,228,0.55)';
      for (let s = 0; s < 4; s++) {
        // north & south crossings
        g.fillRect(nx - 40 + s * 22, ny - ROAD_HALF - 14, 12, 20);
        g.fillRect(nx - 40 + s * 22, ny + ROAD_HALF - 6, 12, 20);
        // west & east crossings
        g.fillRect(nx - ROAD_HALF - 14, ny - 40 + s * 22, 20, 12);
        g.fillRect(nx + ROAD_HALF - 6, ny - 40 + s * 22, 20, 12);
      }
    }
  }
  g.restore();

  // --- sidewalks & block base ---
  for (const blk of city.blocks) {
    if (blk.x1 < ox || blk.x0 > ox + CHUNK || blk.y1 < oy || blk.y0 > oy + CHUNK) continue;
    // sidewalk ring
    g.fillStyle = '#d7c4ac';
    g.fillRect(blk.x0 - 4, blk.y0 - 4, blk.x1 - blk.x0 + 8, blk.y1 - blk.y0 + 8);
    g.fillStyle = 'rgba(60,40,30,0.10)';
    g.fillRect(blk.x0 - 4, blk.y0 - 4, blk.x1 - blk.x0 + 8, 4);
    g.fillRect(blk.x0 - 4, blk.y1, blk.x1 - blk.x0 + 8, 4);
    g.fillRect(blk.x0 - 4, blk.y0 - 4, 4, blk.y1 - blk.y0 + 8);
    g.fillRect(blk.x1, blk.y0 - 4, 4, blk.y1 - blk.y0 + 8);
    // curb line
    g.strokeStyle = 'rgba(50,35,40,0.35)'; g.lineWidth = 2;
    g.strokeRect(blk.x0 - 4, blk.y0 - 4, blk.x1 - blk.x0 + 8, blk.y1 - blk.y0 + 8);
    if (blk.kind === 'park') {
      // diagonal path
      g.strokeStyle = '#e6cfae'; g.lineWidth = 26; g.lineCap = 'round';
      g.beginPath(); g.moveTo(blk.x0 + 10, blk.y0 + 192); g.lineTo(blk.x1 - 10, blk.y0 + 192); g.stroke();
      g.beginPath(); g.moveTo(blk.x0 + 192, blk.y0 + 10); g.lineTo(blk.x0 + 192, blk.y1 - 10); g.stroke();
    } else if (blk.kind === 'parking') {
      g.strokeStyle = 'rgba(255,255,255,0.25)'; g.lineWidth = 2;
      for (let s = 0; s < 6; s++) {
        g.beginPath(); g.moveTo(blk.x0 + 46, blk.y0 + 40 + s * 62); g.lineTo(blk.x0 + 250, blk.y0 + 40 + s * 62); g.stroke();
      }
    } else if (blk.kind === 'plaza') {
      g.strokeStyle = 'rgba(90,50,30,0.16)'; g.lineWidth = 1;
      for (let s = 0; s < 6; s++) {
        g.beginPath(); g.moveTo(blk.x0, blk.y0 + s * 64); g.lineTo(blk.x1, blk.y0 + s * 64); g.stroke();
        g.beginPath(); g.moveTo(blk.x0 + s * 64, blk.y0); g.lineTo(blk.x0 + s * 64, blk.y1); g.stroke();
      }
    }
  }

  // --- props (lamps, parked cars, fountain, benches) ---
  for (const p of city.props) {
    if (p.x < ox - 60 || p.x > ox + CHUNK + 60 || p.y < oy - 60 || p.y > oy + CHUNK + 60) continue;
    if (p.type === 'lamp') {
      const grd = g.createRadialGradient(p.x, p.y, 2, p.x, p.y, 70);
      grd.addColorStop(0, 'rgba(255,214,140,0.30)'); grd.addColorStop(1, 'rgba(255,214,140,0)');
      g.fillStyle = grd; g.beginPath(); g.arc(p.x, p.y, 70, 0, 7); g.fill();
      g.fillStyle = '#2a2438'; g.beginPath(); g.arc(p.x, p.y, 4, 0, 7); g.fill();
      g.fillStyle = '#ffe0a3'; g.beginPath(); g.arc(p.x, p.y, 2, 0, 7); g.fill();
    } else if (p.type === 'parked') {
      g.save(); g.translate(p.x, p.y); g.rotate(p.angle || 0);
      g.fillStyle = 'rgba(10,8,25,0.3)'; rr(g, -19, -9, 40, 22, 7); g.fill();
      g.fillStyle = p.color; rr(g, -20, -10, 40, 20, 7); g.fill();
      g.fillStyle = 'rgba(20,25,45,0.75)'; rr(g, -8, -7, 16, 14, 4); g.fill();
      g.restore();
    } else if (p.type === 'fountain') {
      g.fillStyle = '#b98b6a'; g.beginPath(); g.arc(p.x, p.y, 34, 0, 7); g.fill();
      g.fillStyle = '#66c8e8'; g.beginPath(); g.arc(p.x, p.y, 26, 0, 7); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.55)'; g.beginPath(); g.arc(p.x - 6, p.y - 7, 8, 0, 7); g.fill();
    } else if (p.type === 'bench') {
      g.fillStyle = '#7a5236'; g.fillRect(p.x - 18, p.y - 5, 36, 10);
    }
  }

  // --- buildings ---
  for (const b of city.buildings) {
    if (b.x + b.w < ox || b.x > ox + CHUNK || b.y + b.h < oy || b.y > oy + CHUNK) continue;
    // long golden-hour shadow
    g.fillStyle = 'rgba(15,10,45,0.30)';
    rr(g, b.x + 12, b.y + 14, b.w, b.h, 6); g.fill();
    // body
    const fill = b.fill;
    const grd = g.createLinearGradient(b.x, b.y, b.x + b.w, b.y + b.h);
    grd.addColorStop(0, shade(fill, 0.12)); grd.addColorStop(1, shade(fill, -0.22));
    g.fillStyle = grd; rr(g, b.x, b.y, b.w, b.h, 5); g.fill();
    g.strokeStyle = 'rgba(30,20,45,0.45)'; g.lineWidth = 2; rr(g, b.x, b.y, b.w, b.h, 5); g.stroke();
    // roof inset
    const inset = 7 + (b.landmark ? 10 : Math.round((b.tier || 0.5) * 8));
    if (b.w > inset * 2 + 10 && b.h > inset * 2 + 10) {
      const rg = g.createLinearGradient(b.x, b.y, b.x + b.w, b.y + b.h);
      rg.addColorStop(0, shade(fill, 0.28)); rg.addColorStop(1, shade(fill, -0.08));
      g.fillStyle = rg; rr(g, b.x + inset, b.y + inset, b.w - inset * 2, b.h - inset * 2, 4); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.25)'; g.lineWidth = 1.5; rr(g, b.x + inset, b.y + inset, b.w - inset * 2, b.h - inset * 2, 4); g.stroke();
    }
    // roof details: AC boxes / skylights
    if (b.w > 100 && b.h > 100) {
      g.fillStyle = 'rgba(40,30,60,0.22)';
      const ax = b.x + inset + 10, ay = b.y + inset + 10;
      g.fillRect(ax, ay, 18, 12); g.fillRect(ax + 24, ay, 12, 12);
      g.fillStyle = 'rgba(60,80,120,0.35)';
      g.fillRect(b.x + b.w - inset - 34, b.y + b.h - inset - 22, 22, 12);
    }
    // window ticks along edges (lights)
    if (!b.landmark) {
      g.fillStyle = 'rgba(255,240,200,0.20)';
      const cols = Math.floor(b.w / 26), rows = Math.floor(b.h / 26);
      for (let c = 0; c < cols; c++) g.fillRect(b.x + 8 + c * 26, b.y + 2, 10, 3);
      for (let r = 0; r < rows; r++) g.fillRect(b.x + 2, b.y + 8 + r * 26, 3, 10);
    }
    // neon sign
    if (b.signText) {
      g.save();
      g.font = b.landmark ? `900 30px ${FONT_DISPLAY}` : `800 15px ${FONT_UI}`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      const label = b.signText;
      const tw = Math.min(b.w - 20, g.measureText(label).width + 18);
      const sy = b.landmark ? b.y + 30 : b.y + 16;
      g.shadowColor = b.landmark ? b.signColor : (b.signColor || '#ff4d94');
      g.shadowBlur = b.landmark ? 22 : 10;
      g.fillStyle = 'rgba(20,12,40,0.72)';
      rr(g, b.x + b.w / 2 - tw / 2, sy - (b.landmark ? 17 : 10), tw, b.landmark ? 34 : 20, 6); g.fill();
      g.fillStyle = b.landmark ? '#fff8e6' : b.signColor;
      g.fillText(label, b.x + b.w / 2, sy + 1);
      g.shadowBlur = 0;
      g.restore();
    }
    if (b.landmark) {
      // entrance accent at the POI side
      const poi = city.poiById[b.poiId];
      if (poi) {
        let ex, ey;
        if (poi.side === 'N') { ex = poi.x0 + 192; ey = poi.y0 - 2; }
        else if (poi.side === 'S') { ex = poi.x0 + 192; ey = poi.y1 + 2; }
        else if (poi.side === 'W') { ex = poi.x0 - 2; ey = poi.y0 + 192; }
        else { ex = poi.x1 + 2; ey = poi.y0 + 192; }
        g.save();
        g.shadowColor = poi.color; g.shadowBlur = 18;
        g.fillStyle = poi.color;
        if (poi.side === 'N' || poi.side === 'S') g.fillRect(ex - 30, ey - 5, 60, 10);
        else g.fillRect(ex - 5, ey - 30, 10, 60);
        g.restore();
      }
    }
  }

  // --- trees ---
  for (const t of city.trees) {
    if (t.x < ox - 50 || t.x > ox + CHUNK + 50 || t.y < oy - 50 || t.y > oy + CHUNK + 50) continue;
    const sz = t.size || 1;
    g.fillStyle = 'rgba(15,10,40,0.26)';
    g.beginPath(); g.ellipse(t.x + 8 * sz, t.y + 9 * sz, 16 * sz, 9 * sz, 0, 0, 7); g.fill();
    if (t.kind === 'bush') {
      g.fillStyle = '#2f7a55';
      g.beginPath(); g.arc(t.x - 5 * sz, t.y, 10 * sz, 0, 7); g.arc(t.x + 5 * sz, t.y + 2 * sz, 9 * sz, 0, 7); g.arc(t.x, t.y - 5 * sz, 9 * sz, 0, 7); g.fill();
      g.fillStyle = 'rgba(160,230,150,0.25)'; g.beginPath(); g.arc(t.x - 2 * sz, t.y - 4 * sz, 5 * sz, 0, 7); g.fill();
    } else {
      // palm: trunk + fronds
      g.strokeStyle = '#8a5a36'; g.lineWidth = 4 * sz; g.lineCap = 'round';
      g.beginPath(); g.moveTo(t.x, t.y + 4 * sz); g.lineTo(t.x + 3 * sz, t.y - 2 * sz); g.stroke();
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * Math.PI * 2 + 0.3;
        g.strokeStyle = k % 2 ? '#2f8a5b' : '#43a86a';
        g.lineWidth = 3.4 * sz;
        g.beginPath();
        g.moveTo(t.x + 3 * sz, t.y - 2 * sz);
        g.quadraticCurveTo(t.x + 3 * sz + Math.cos(a) * 10 * sz, t.y - 2 * sz + Math.sin(a) * 10 * sz - 4 * sz,
          t.x + 3 * sz + Math.cos(a) * 17 * sz, t.y - 2 * sz + Math.sin(a) * 17 * sz + 2 * sz);
        g.stroke();
      }
      g.fillStyle = '#ffe6a7'; g.beginPath(); g.arc(t.x + 3 * sz, t.y - 2 * sz, 2.2 * sz, 0, 7); g.fill();
    }
  }

  return c;
}

export function getChunk(city, cx, cy) {
  const key = cx + ',' + cy;
  let c = chunkCache.get(key);
  if (!c) { c = paintChunk(city, cx, cy); chunkCache.set(key, c); }
  return c;
}

// ---------------------------------------------------------------------------
// Cars
// ---------------------------------------------------------------------------
function carBody(ctx, x, y, angle, style, r = 19) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  // shadow
  ctx.fillStyle = 'rgba(8,5,28,0.35)';
  rr(ctx, -20 + 4, -11 + 5, 44, 22, 8); ctx.fill();
  // wheels
  ctx.fillStyle = '#15121f';
  rr(ctx, -14, -13, 9, 5, 2); ctx.fill();
  rr(ctx, 6, -13, 9, 5, 2); ctx.fill();
  rr(ctx, -14, 8, 9, 5, 2); ctx.fill();
  rr(ctx, 6, 8, 9, 5, 2); ctx.fill();
  // body
  const grd = ctx.createLinearGradient(-21, -11, 21, 11);
  grd.addColorStop(0, shade(style.body, 0.22));
  grd.addColorStop(0.55, style.body);
  grd.addColorStop(1, shade(style.body, -0.28));
  ctx.fillStyle = grd;
  rr(ctx, -21, -11, 44, 22, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(10,8,30,0.55)'; ctx.lineWidth = 1.5; rr(ctx, -21, -11, 44, 22, 7); ctx.stroke();
  // cabin / windshield
  ctx.fillStyle = 'rgba(16,22,48,0.82)';
  rr(ctx, -8, -8, 19, 16, 4); ctx.fill();
  ctx.fillStyle = 'rgba(140,210,255,0.35)';
  rr(ctx, 2, -7, 7, 14, 3); ctx.fill();
  // stripe
  if (style.stripe) {
    ctx.fillStyle = style.stripe;
    ctx.fillRect(-18, -2.2, 14, 4.4);
    ctx.fillRect(13, -2.2, 6, 4.4);
  }
  // lights
  ctx.fillStyle = '#fff2b8';
  ctx.fillRect(20, -9, 3, 5); ctx.fillRect(20, 4, 3, 5);
  ctx.fillStyle = '#ff4d4d';
  ctx.fillRect(-22, -9, 3, 5); ctx.fillRect(-22, 4, 3, 5);
  // police light bar
  if (style.cop) {
    const t = performance.now() / 1000;
    const a = Math.sin(t * 14) > 0;
    ctx.fillStyle = a ? '#ff2d55' : '#3a3a55';
    rr(ctx, -3, -10, 6, 20, 2); ctx.fill();
    ctx.fillStyle = a ? '#3a3a55' : '#2f8cff';
    rr(ctx, 3, -10, 6, 20, 2); ctx.fill();
  }
  ctx.restore();
  // glow / headlights cones
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  const beam = ctx.createLinearGradient(20, 0, 120, 0);
  beam.addColorStop(0, 'rgba(255,236,180,0.16)'); beam.addColorStop(1, 'rgba(255,236,180,0)');
  ctx.fillStyle = beam;
  ctx.beginPath(); ctx.moveTo(20, -8); ctx.lineTo(120, -34); ctx.lineTo(120, 34); ctx.lineTo(20, 8); ctx.closePath(); ctx.fill();
  ctx.restore();
}

function drawCopGlow(ctx, cop, t) {
  const a = Math.sin(t * 14) > 0 ? 0 : 1;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const grd = ctx.createRadialGradient(cop.x, cop.y, 2, cop.x, cop.y, 90);
  grd.addColorStop(0, a ? 'rgba(255,45,85,0.55)' : 'rgba(47,140,255,0.55)');
  grd.addColorStop(0.4, a ? 'rgba(255,45,85,0.18)' : 'rgba(47,140,255,0.18)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grd; ctx.beginPath(); ctx.arc(cop.x, cop.y, 90, 0, 7); ctx.fill();
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Main world draw
// ---------------------------------------------------------------------------
export function drawWorld(ctx, gw) {
  const { city, player, traffic, cops, particles, floaters, camera, route, mission, offer, time } = gw;
  const W = gw.viewW, H = gw.viewH;
  const zoom = camera.zoom;
  const shakeX = camera.shake ? (Math.random() * 2 - 1) * camera.shake : 0;
  const shakeY = camera.shake ? (Math.random() * 2 - 1) * camera.shake : 0;

  ctx.save();
  ctx.translate(W / 2 + shakeX, H / 2 + shakeY);
  ctx.scale(zoom, zoom);
  ctx.translate(-camera.x, -camera.y);

  const vw = W / zoom, vh = H / zoom;
  const left = camera.x - vw / 2, top = camera.y - vh / 2;
  const cx0 = Math.max(0, Math.floor(left / CHUNK)), cx1 = Math.min(Math.ceil(WORLD / CHUNK) - 1, Math.floor((left + vw) / CHUNK));
  const cy0 = Math.max(0, Math.floor(top / CHUNK)), cy1 = Math.min(Math.ceil(WORLD / CHUNK) - 1, Math.floor((top + vh) / CHUNK));
  // base sea colour under everything
  ctx.fillStyle = '#0c4258';
  ctx.fillRect(left, top, vw, vh);
  for (let cy = cy0; cy <= cy1; cy++) {
    for (let cx = cx0; cx <= cx1; cx++) {
      const chunk = getChunk(city, cx, cy);
      ctx.drawImage(chunk, cx * CHUNK, cy * CHUNK);
    }
  }

  // GPS route
  if (route && route.length > 1 && mission) {
    ctx.save();
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.setLineDash([18, 16]);
    ctx.lineDashOffset = -time * 60;
    ctx.strokeStyle = 'rgba(80,240,255,0.85)';
    ctx.shadowColor = '#4cc9f0'; ctx.shadowBlur = 12;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(route[0].x, route[0].y);
    for (let k = 1; k < route.length; k++) ctx.lineTo(route[k].x, route[k].y);
    ctx.stroke();
    ctx.restore();
  }

  // mission markers
  const pulse = 0.5 + 0.5 * Math.sin(time * 4);
  if (mission && mission.status === 'active') {
    const targets = mission.type === 'sprint'
      ? mission.checkpoints.map((c, i) => ({ ...c, i }))
      : [mission.phase === 'pickup' ? { ...mission.pickup, i: 0 } : { ...mission.drop, i: 1 }];
    for (const tg of targets) {
      const isMain = mission.type === 'sprint' ? tg.i === mission.cpIndex : true;
      const col = mission.phase === 'pickup' && mission.type !== 'sprint' ? '#ffd166' : mission.type === 'sprint' ? '#4cc9f0' : '#ff5d8f';
      ctx.save();
      ctx.translate(tg.x, tg.y);
      ctx.globalAlpha = isMain ? 1 : 0.38;
      ctx.strokeStyle = col; ctx.lineWidth = 5;
      ctx.shadowColor = col; ctx.shadowBlur = 18;
      ctx.beginPath(); ctx.arc(0, 0, 42 + pulse * 8, 0, 7); ctx.stroke();
      ctx.globalAlpha = (isMain ? 1 : 0.3) * 0.35;
      ctx.fillStyle = col; ctx.beginPath(); ctx.arc(0, 0, 42 + pulse * 8, 0, 7); ctx.fill();
      ctx.restore();
      // beacon diamond
      if (isMain) {
        ctx.save();
        ctx.translate(tg.x, tg.y - 60 - pulse * 10);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 16;
        ctx.fillRect(-9, -9, 18, 18);
        ctx.restore();
      }
    }
  }
  if (offer && !mission) {
    // subtle garage/home beacon while idle: pulsing ring at the player? no — keep clean
  }

  // traffic
  for (const car of traffic) {
    if (car.x < left - 60 || car.x > left + vw + 60 || car.y < top - 60 || car.y > top + vh + 60) continue;
    carBody(ctx, car.x, car.y, car.angle, { body: car.color, stripe: null });
  }

  // cops
  for (const cop of cops) {
    drawCopGlow(ctx, cop, time);
    carBody(ctx, cop.x, cop.y, cop.angle, { body: '#eef2f8', stripe: '#14182a', cop: true });
  }

  // player
  if (player && gw.state !== 'title') {
    carBody(ctx, player.x, player.y, player.angle, { body: '#23d5c4', stripe: '#fefae0' });
    if (player.boost > 0) {
      ctx.save(); ctx.translate(player.x, player.y); ctx.rotate(player.angle);
      ctx.globalCompositeOperation = 'lighter';
      const grd = ctx.createLinearGradient(-20, 0, -70, 0);
      grd.addColorStop(0, 'rgba(90,230,255,0.75)'); grd.addColorStop(1, 'rgba(90,230,255,0)');
      ctx.fillStyle = grd;
      ctx.beginPath(); ctx.moveTo(-18, -7); ctx.lineTo(-64 - Math.random() * 18, 0); ctx.lineTo(-18, 7); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  }

  // particles
  for (const p of particles) {
    const a = Math.max(0, p.life / p.maxLife);
    ctx.globalAlpha = a * (p.alpha ?? 1);
    if (p.type === 'smoke') {
      ctx.fillStyle = p.color || '#e9e4ea';
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1.6 - a * 0.6), 0, 7); ctx.fill();
    } else if (p.type === 'spark') {
      ctx.strokeStyle = p.color || '#ffd166'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.05, p.y - p.vy * 0.05); ctx.stroke();
    } else if (p.type === 'ring') {
      ctx.strokeStyle = p.color || '#fff'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size + (1 - a) * 40, 0, 7); ctx.stroke();
    } else {
      ctx.fillStyle = p.color || '#fff';
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, 7); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;

  // floating texts (world space)
  for (const f of floaters) {
    const a = Math.max(0, Math.min(1, f.life / f.maxLife * 1.6));
    ctx.globalAlpha = a;
    ctx.font = `800 ${f.size || 22}px ${FONT_UI}`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(15,10,40,0.8)';
    ctx.strokeText(f.text, f.x, f.y);
    ctx.fillStyle = f.color || '#fff';
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;

  ctx.restore();

  // --- screen space: speed lines & vignette ---
  if (player && player.boost > 0) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = 2;
    for (let k = 0; k < 22; k++) {
      const ang = (k / 22) * Math.PI * 2 + time * 0.6;
      const r0 = Math.min(W, H) * (0.42 + ((k * 37) % 10) * 0.012);
      const r1 = r0 + 70 + ((k * 53) % 40);
      const cx = W / 2, cy = H / 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
      ctx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
      ctx.stroke();
    }
    ctx.restore();
  }
  // warm vignette
  const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.74);
  vg.addColorStop(0, 'rgba(20,10,45,0)');
  vg.addColorStop(1, 'rgba(18,8,40,0.55)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);

  if (gw.damageFlash > 0) {
    ctx.fillStyle = `rgba(255,60,90,${Math.min(0.45, gw.damageFlash)})`;
    ctx.fillRect(0, 0, W, H);
  }
  if (gw.bustedFlash > 0) {
    ctx.fillStyle = `rgba(255,40,70,${Math.min(0.5, gw.bustedFlash * 0.5)})`;
    ctx.fillRect(0, 0, W, H);
  }
}

// ---------------------------------------------------------------------------
// Minimap
// ---------------------------------------------------------------------------
const MM_BASE = 344;
let mmBase = null;

export function buildMinimapBase(city) {
  if (mmBase && mmBase.citySeed === city.seed) return mmBase;
  const c = document.createElement('canvas');
  c.width = MM_BASE; c.height = MM_BASE;
  const g = c.getContext('2d');
  const s = MM_BASE / WORLD;
  g.fillStyle = '#0c4258'; g.fillRect(0, 0, MM_BASE, MM_BASE);
  const ts = Math.ceil(T * s) + 0.4;
  for (let ty = 0; ty < MAP_TILES; ty++) {
    for (let tx = 0; tx < MAP_TILES; tx++) {
      const k = city.tiles[ty * MAP_TILES + tx];
      let col = null;
      if (k === TL.SAND) col = '#d9be8e';
      else if (k === TL.ROAD) col = '#8c86a8';
      else if (k === TL.URBAN) col = '#3d3556';
      else if (k === TL.GRASS) col = '#2f6b50';
      else if (k === TL.PARKING) col = '#4a4560';
      else if (k === TL.PLAZA) col = '#a9815f';
      if (col) { g.fillStyle = col; g.fillRect(tx * T * s, ty * T * s, ts, ts); }
    }
  }
  // POI dots
  for (const p of city.poi) {
    g.fillStyle = p.id === 'garage' ? '#ffd166' : 'rgba(255,255,255,0.5)';
    g.beginPath(); g.arc(p.entrance.x * s, p.entrance.y * s, p.id === 'garage' ? 4.5 : 2.2, 0, 7); g.fill();
  }
  mmBase = c; mmBase.citySeed = city.seed;
  return c;
}

export function drawMinimap(g, size, gw) {
  const { city, player, cops, route, mission, offer } = gw;
  const base = buildMinimapBase(city);
  const s = size / WORLD;
  g.clearRect(0, 0, size, size);
  g.save();
  g.beginPath(); g.roundRect ? g.roundRect(0, 0, size, size, 14) : g.rect(0, 0, size, size); g.clip();
  g.drawImage(base, 0, 0, size, size);
  // route
  if (route && route.length > 1 && mission) {
    g.strokeStyle = '#4cc9f0'; g.lineWidth = 3; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(route[0].x * s, route[0].y * s);
    for (let k = 1; k < route.length; k++) g.lineTo(route[k].x * s, route[k].y * s);
    g.stroke();
  }
  // mission markers
  if (mission && mission.status === 'active') {
    const tg = mission.type === 'sprint'
      ? mission.checkpoints[Math.min(mission.cpIndex, mission.checkpoints.length - 1)]
      : (mission.phase === 'pickup' ? mission.pickup : mission.drop);
    if (tg) {
      g.fillStyle = mission.phase === 'pickup' && mission.type !== 'sprint' ? '#ffd166' : mission.type === 'sprint' ? '#4cc9f0' : '#ff5d8f';
      g.beginPath(); g.arc(tg.x * s, tg.y * s, 5, 0, 7); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 1.5; g.stroke();
    }
  }
  // cops
  for (const c of cops) {
    const blink = Math.sin(performance.now() / 90) > 0;
    g.fillStyle = blink ? '#ff2d55' : '#2f8cff';
    g.beginPath(); g.arc(c.x * s, c.y * s, 3.5, 0, 7); g.fill();
  }
  // player arrow
  if (player) {
    g.save();
    g.translate(player.x * s, player.y * s);
    g.rotate(player.angle + Math.PI / 2);
    g.fillStyle = '#ffffff'; g.strokeStyle = '#0d1b2a'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, -8); g.lineTo(5.5, 6); g.lineTo(0, 3); g.lineTo(-5.5, 6); g.closePath();
    g.fill(); g.stroke();
    g.restore();
  }
  g.restore();
  g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 2;
  if (g.roundRect) { g.beginPath(); g.roundRect(1, 1, size - 2, size - 2, 13); g.stroke(); }
}
