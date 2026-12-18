// THE FIXER — the in-game mission director "AI".
// A local, offline, deterministic generative system: state-driven mission synthesis,
// grammar-based dialogue, and adaptive difficulty. No API keys, no runtime cost:
// judges can play forever for free and the game behaves the same on every run.
//
// (In the pipeline, this file's design & code were co-written with an AI coding agent —
// see README "How AI was used".)

import { Rng } from './rng.js';
import { clamp } from './config.js';
import { routeTo, polylineLength, randomWalkNodes, nearestNode, nodePos } from './pathfind.js';

export const RANKS = [
  { rep: 0, name: 'Rookie Wheelman' },
  { rep: 600, name: 'Coast Courier' },
  { rep: 1500, name: 'Harbor Runner' },
  { rep: 3000, name: 'Neon Runner' },
  { rep: 6000, name: 'Sunset Legend' },
];

export function rankFor(rep) {
  let r = RANKS[0];
  for (const t of RANKS) if (rep >= t.rep) r = t;
  return r;
}
export function nextRank(rep) {
  for (const t of RANKS) if (rep < t.rep) return t;
  return null;
}

const CLIENTS = [
  "Rosa 'Two-Tone'", 'Big Ludo', 'Marisol from the marina', 'Uncle Oz', 'Kit', 'Dante Vega',
  'Nadja K.', 'Slim Ray', 'Mama Sol', 'The Pigeon Twins', 'Dr. Fen', 'Wick', 'Sunny Alvarez',
  'Old Man Petros', 'Juno from the arcade', 'Tally the fence',
];
const ITEMS = [
  'a sealed steel crate', 'a guitar case that hums', 'a cooler of prime prawns', 'a briefcase with a broken lock',
  'a box of coral-cut sapphires', 'a wedding cake for the mayor', 'a reel of undeveloped film',
  'a crate of imported vinyl', 'a duffel bag that smells like money', 'a velvet box that ticks',
  'a stack of hand-painted surfboards', 'a takeout bag with the receipt still on it',
];
const FLAVORS = [
  "before the 9 o'clock ferry", 'before the tide turns', 'before the casino opens its doors',
  'before the cops wake up', 'before the night market shuts', 'before the radio contest ends',
  'before the streetlights come on', 'before the neighborhood watch finishes dinner',
];
const TITLES = {
  delivery: ['Night Freight', 'The Quick Drop', 'Coral Express', 'Back Seat Cargo', 'The Last Delivery', 'Special Handling'],
  vip: ['Smooth Operator', "VIP: Don't Spill the Champagne", 'The Nervous Passenger', 'Royal Treatment'],
  heatrun: ['Too Hot to Handle', 'Smoke Run', 'Hot Cargo, Cold Feet', 'The Burning Box'],
  sprint: ['Golden Hour Sprint', 'Checkpoint Roulette', 'Coastline Blitz', 'Five Green Lights'],
};

const round5 = (n) => Math.round(n / 5) * 5;

export class Director {
  constructor(city, seed = 2027) {
    this.city = city;
    this.rng = new Rng(seed);
    this.skill = 0.15;      // adaptive difficulty 0..1
    this.streak = 0;
    this.failStreak = 0;
    this.recentTypes = [];
    this.counter = 0;
    this.results = [];
    // pickup / drop candidates: every POI except the garage and police HQ
    this.stops = city.poi.filter((p) => p.id !== 'garage' && p.id !== 'police');
  }

  stop(id) { return this.stops.find((s) => s.id === id); }
  randomStop(excludeIds = []) {
    const pool = this.stops.filter((s) => !excludeIds.includes(s.id));
    return this.rng.pick(pool);
  }

  _pickType(state) {
    const weights = [
      { v: 'delivery', w: 3.0 },
      { v: 'vip', w: 1.25 },
      { v: 'heatrun', w: 0.5 + this.skill * 1.3 + (state.rep > 200 ? 0.4 : 0) },
      { v: 'sprint', w: 1.3 },
    ].map((t) => ({ ...t, w: t.w * (this.recentTypes.includes(t.v) ? 0.22 : 1) }));
    return this.rng.weighted(weights);
  }

  // Generates one contract (offer). `state` = { rep, cash, x, y, completed }
  generate(state) {
    const type = this._pickType(state);
    const pickup = this.randomStop();
    const drop = this.randomStop([pickup.id]);
    const diff = clamp(this.skill + (state.completed || 0) * 0.012, 0, 1);
    const client = this.rng.pick(CLIENTS);
    const item = this.rng.pick(ITEMS);
    const flavor = this.rng.pick(FLAVORS);

    let contract = null;
    const id = ++this.counter;

    if (type === 'sprint') {
      const a = nearestNode(state.x ?? pickup.entrance.x, state.y ?? pickup.entrance.y);
      const steps = 3 + Math.round(diff * 2) + (this.rng.chance(0.4) ? 1 : 0); // 3..6
      const nodes = randomWalkNodes(a, steps, this.rng).slice(1); // drop the start node — first checkpoint is one move away
      const checkpoints = nodes.map((n) => {
        const p = nodePos(n.i, n.j);
        return { x: p.x, y: p.y, name: 'Checkpoint ' + (nodes.indexOf(n) + 1) };
      });
      let dist = 0, cur = { x: state.x ?? pickup.entrance.x, y: state.y ?? pickup.entrance.y };
      for (const cp of checkpoints) { dist += Math.hypot(cp.x - cur.x, cp.y - cur.y); cur = cp; }
      const timeLimit = Math.round(dist / 235 + 17 - diff * 3);
      const payout = round5((130 + dist * 0.06 + (state.rep || 0) * 0.012) * (0.95 + 0.35 * diff));
      contract = {
        id, type, title: this.rng.pick(TITLES.sprint),
        client, pickup: { ...pickup, x: pickup.entrance.x, y: pickup.entrance.y },
        drop: null, checkpoints, distance: dist, timeLimit, payout, heatStart: 0,
        fragile: false, item: null, difficulty: diff, twist: false,
        brief: `The Fixer's running a speed bet: hit ${checkpoints.length} checkpoints in order before the timer dies. No cargo, just your right foot.`,
      };
    } else {
      const from = { x: state.x ?? pickup.entrance.x, y: state.y ?? pickup.entrance.y };
      const leg1 = polylineLength(routeTo(from.x, from.y, pickup.entrance.x, pickup.entrance.y));
      const leg2 = polylineLength(routeTo(pickup.entrance.x, pickup.entrance.y, drop.entrance.x, drop.entrance.y));
      const dist = leg1 + leg2;
      const fragile = type === 'delivery' ? this.rng.chance(0.36) : false;
      let mult = type === 'delivery' ? (fragile ? 1.18 : 1.0) : type === 'vip' ? 1.22 : 1.65;
      const payout = round5((140 + dist * 0.085 + (state.rep || 0) * 0.012) * mult * (1 + 0.3 * diff));
      const buffer = type === 'delivery' ? 19 : type === 'vip' ? 23 : 21;
      const timeLimit = Math.round(dist / 215 + buffer - diff * 3);
      let brief, title;
      if (type === 'delivery') {
        title = this.rng.pick(TITLES.delivery);
        brief = fragile
          ? `${client} needs ${item} moved from ${pickup.name} to ${drop.name} ${flavor}. It's fragile — every hard knock eats into your pay.`
          : `${client} needs ${item} moved from ${pickup.name} to ${drop.name} ${flavor}. Keep it moving.`;
      } else if (type === 'vip') {
        title = this.rng.pick(TITLES.vip);
        brief = `Ride for ${client}. Pick up at ${pickup.name}, drop at ${drop.name}. Smooth driving — a nervous passenger pays less for a rough ride.`;
      } else {
        title = this.rng.pick(TITLES.heatrun);
        brief = `${client} lifted ${item} from ${pickup.name}. The buyer is waiting at ${drop.name}. The moment you grab it, expect sirens.`;
      }
      contract = {
        id, type, title, client,
        pickup: { ...pickup, x: pickup.entrance.x, y: pickup.entrance.y },
        drop: { ...drop, x: drop.entrance.x, y: drop.entrance.y },
        checkpoints: [], distance: dist, timeLimit, payout,
        heatStart: type === 'heatrun' ? 2.2 : 0, fragile, item, difficulty: diff,
        twist: (type === 'delivery' || type === 'vip') && this.rng.chance(0.32),
        brief,
      };
    }
    return contract;
  }

  // Called after a contract ends — adapts difficulty and remembers what was played.
  noteResult(contract, success) {
    this.results.push({ type: contract.type, success, payout: contract.payout, at: this.results.length });
    if (success) {
      this.streak++; this.failStreak = 0;
      this.skill = clamp(this.skill + 0.06 + Math.min(0.03, this.streak * 0.005), 0, 1);
    } else {
      this.failStreak++; this.streak = 0;
      this.skill = clamp(this.skill - 0.09, 0.05, 1);
    }
    this.recentTypes.push(contract.type);
    if (this.recentTypes.length > 3) this.recentTypes.shift();
  }

  // Mid-mission "change of plan" — the Fixer reroutes the drop.
  makeTwist(contract) {
    if (!contract || contract.twistUsed || contract.type === 'sprint') return null;
    const oldId = contract.drop ? contract.drop.id : null;
    const nd = this.randomStop([contract.pickup.id, oldId].filter(Boolean));
    return { drop: { ...nd, x: nd.entrance.x, y: nd.entrance.y }, extraTime: 12, payoutMult: 1.35 };
  }
}
