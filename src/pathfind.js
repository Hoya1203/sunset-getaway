// Road-graph pathfinding on the intersection lattice (NODES x NODES).
// Used by the GPS route AI, civilian traffic spawning and police pursuit.

import { NODES, nodePos, PITCH, T, M } from './config.js';
export { nodePos };

function idx(i, j) { return j * NODES + i; }
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];

export function nearestNode(x, y) {
  const step = PITCH * T;
  let i = Math.round((x - (M + 1) * T) / step);
  let j = Math.round((y - (M + 1) * T) / step);
  i = Math.max(0, Math.min(NODES - 1, i));
  j = Math.max(0, Math.min(NODES - 1, j));
  return { i, j };
}

export function nodeDist(a, b) { return Math.abs(a.i - b.i) + Math.abs(a.j - b.j); }

// A* over a tiny 10x10 lattice. Deterministic tie-break (closed set / stable order).
export function findPath(a, b) {
  if (a.i === b.i && a.j === b.j) return [{ i: a.i, j: a.j }];
  const size = NODES * NODES;
  const g = new Float32Array(size).fill(Infinity);
  const f = new Float32Array(size).fill(Infinity);
  const came = new Int32Array(size).fill(-1);
  const open = [];
  const closed = new Uint8Array(size);
  const start = idx(a.i, a.j), goal = idx(b.i, b.j);
  g[start] = 0;
  f[start] = nodeDist(a, b);
  open.push(start);
  while (open.length) {
    // pop lowest f (linear scan is plenty for 100 nodes)
    let bi = 0;
    for (let k = 1; k < open.length; k++) {
      if (f[open[k]] < f[open[bi]] || (f[open[k]] === f[open[bi]] && open[k] < open[bi])) bi = k;
    }
    const cur = open.splice(bi, 1)[0];
    if (cur === goal) break;
    if (closed[cur]) continue;
    closed[cur] = 1;
    const ci = cur % NODES, cj = Math.floor(cur / NODES);
    for (const [di, dj] of DIRS) {
      const ni = ci + di, nj = cj + dj;
      if (ni < 0 || nj < 0 || ni >= NODES || nj >= NODES) continue;
      const nidx = idx(ni, nj);
      if (closed[nidx]) continue;
      const tentative = g[cur] + 1;
      if (tentative < g[nidx]) {
        came[nidx] = cur;
        g[nidx] = tentative;
        f[nidx] = tentative + Math.abs(ni - b.i) + Math.abs(nj - b.j);
        open.push(nidx);
      }
    }
  }
  if (came[goal] === -1 && goal !== start) return [];
  const path = [];
  let cur = goal;
  let guard = 0;
  while (cur !== -1 && guard++ < 500) {
    path.push({ i: cur % NODES, j: Math.floor(cur / NODES) });
    if (cur === start) break;
    cur = came[cur];
  }
  return path.reverse();
}

export function pathPoints(path) {
  return path.map((n) => nodePos(n.i, n.j));
}

// Full GPS route: from a world position to a world target, snapped to the road network.
export function routeTo(fromX, fromY, toX, toY) {
  const a = nearestNode(fromX, fromY), b = nearestNode(toX, toY);
  const path = findPath(a, b);
  const pts = pathPoints(path);
  // start from the actual position when already close to the first node
  const out = pts.length ? pts.slice() : [nodePos(a.i, a.j)];
  out.push({ x: toX, y: toY });
  return out;
}

// Total length of a polyline in px.
export function polylineLength(pts) {
  let d = 0;
  for (let k = 1; k < pts.length; k++) d += Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y);
  return d;
}

// Random-walk checkpoints for sprint missions along the lattice (no immediate backtrack).
export function randomWalkNodes(start, steps, rng) {
  const nodes = [{ i: start.i, j: start.j }];
  let prev = null, cur = start;
  for (let s = 0; s < steps; s++) {
    const opts = [];
    for (const [di, dj] of DIRS) {
      const ni = cur.i + di, nj = cur.j + dj;
      if (ni < 0 || nj < 0 || ni >= NODES || nj >= NODES) continue;
      if (prev && ni === prev.i && nj === prev.j) continue;
      opts.push({ i: ni, j: nj });
    }
    if (!opts.length) break;
    const nx = rng.pick(opts);
    nodes.push(nx);
    prev = cur; cur = nx;
  }
  return nodes;
}
