// NEON FM 88.8 — the in-game radio DJ.
// Generates fresh one-liners from live game state with a small grammar (no repeats for the last few lines).

import { Rng } from './rng.js';

export const STATION = 'NEON FM 88.8';

const TEMPLATES = {
  idle: [
    "Good evening, Palmaro. It's golden hour and somebody out there is about to make a questionable decision.",
    "You're riding with DJ Marisol on 88.8. Keep the top down and the paperwork clean.",
    "Traffic is light, the sunset is doing its thing, and the Fixer's phone is suspiciously busy tonight.",
    "Another perfect sunset on the coast. Somebody, somewhere, is definitely late for something.",
    "If you're cruising the old harbor, say hi to the pelicans. They don't tip, but they don't snitch.",
    "This is 88.8 — the only station that knows how much is in your glovebox.",
    "Word from the tower: the palm trees are swaying about four knots of pure gossip.",
    "Stay off the sand unless you enjoy your suspension crying.",
  ],
  mission_start: [
    "Looks like you picked up a hobby, {district}. The Fixer's line just lit up.",
    "And they're off! {client} is counting on you — no pressure, {district}.",
    "Fresh contract, {district}. Keep the paint shiny and the clock's feelings hurt.",
    "Somebody just sent a job your way. The clock starts now — don't let the sunset down.",
  ],
  pickup: [
    "Cargo secured. Now drive like the road owes you money.",
    "You've got it. The buyer at {drop} won't wait forever.",
    "Loaded and rolling. Radio's with you all the way to {drop}.",
    "And it's in the car. Nice and easy — or fast and famous.",
  ],
  complete: [
    "And that's the drop! {client} pays, the Fixer smiles, and the coast keeps spinning.",
    "Job done, {district}. Don't spend it all on one spoiler.",
    "Cha-ching. That's what a clean run sounds like on 88.8.",
    "Paid in full. The sunset looks a little richer, doesn't it?",
  ],
  fail: [
    "Ouch. The clock beat you this time — shake it off, {district}.",
    "The Fixer ain't mad. Just... disappointed. Same time next job?",
    "Tough break. Even the best wheelmen clip a curb once in a while.",
    "That one's going in the outtakes. Dust yourself off and try again.",
  ],
  heat: [
    "Heads up, {district}: the scanner is lighting up like a pinball machine.",
    "You hear that? That's the sound of the police finding their keys.",
    "Your wanted stars are showing. Maybe find some quiet streets for a minute.",
    "The cops are playing your song tonight. Lose them and the radio gets much nicer.",
  ],
  evaded: [
    "And the police just... lost interest. 'Insufficient evidence,' they'll say.",
    "Clean again. Not a trace, not a tire mark, not a witness.",
    "You lost them! The Fixer is almost impressed.",
  ],
  crash: [
    "Oof. That's going to buff right out. Probably.",
    "Somewhere a body shop owner just felt a disturbance in the force.",
    "Easy on the paint, {district}. It's a classic in the making.",
  ],
  nitro: [
    "Nitrous! Hold onto your eyebrows, {district}.",
    "Nothing says 'calm' like a nitrous tank at golden hour.",
  ],
  twist: [
    "Change of plan! The Fixer says the drop moved — new pin on your map, bonus on the payout.",
    "Huh — the client just blinked. New destination, more money. Keep rolling!",
  ],
  busted: [
    "And the cops get their perp walk. Smile — you're on the evening news.",
    "Busted. The judge is a regular listener, but he ain't forgiving.",
  ],
  wrecked: [
    "The tow truck is already on its way. That's going to cost you.",
    "Engine's smoking like a diner grill. Ray will fix it — for a price.",
  ],
  rankup: [
    "Hold up — the coast's talking about you. You just hit {rank}!",
    "New name on the scene: {rank}. The Fixer is telling everybody.",
  ],
};

export class RadioDJ {
  constructor(seed = 888) {
    this.rng = new Rng(seed);
    this.recent = [];
    this.current = '';
  }

  line(kind, ctx = {}) {
    const pool = TEMPLATES[kind] || TEMPLATES.idle;
    let fresh = pool.filter((t) => !this.recent.includes(t));
    if (!fresh.length) { this.recent = []; fresh = pool.filter((t) => t !== this._lastRaw); }
    if (!fresh.length) fresh = pool;
    const t = this.rng.pick(fresh);
    this._lastRaw = t;
    const text = t
      .replace(/\{district\}/g, ctx.district || 'Palmaro')
      .replace(/\{client\}/g, ctx.client || 'the client')
      .replace(/\{drop\}/g, ctx.drop || 'the drop')
      .replace(/\{rank\}/g, ctx.rank || 'Sunset Legend');
    this.recent.push(t);
    if (this.recent.length > 8) this.recent.shift();
    this.current = text;
    return text;
  }

  // Pick the most relevant kind for the current situation (used by the idle chatter timer).
  ambientKind(state) {
    if (state.heat >= 1) return this.rng.chance(0.5) ? 'heat' : 'idle';
    return 'idle';
  }
}

export function districtOf(city, x, y) {
  if (!city) return 'Palmaro';
  const blk = city.blockAt(x, y);
  if (blk) {
    if (blk.poi) return blk.poi.name;
    const names = ['Neon Row', 'Coral Heights', 'Old Harbor', 'Palm Heights', 'Marina District', 'Casino Strip', 'Sunset Blvd', 'Pigeon Plaza', 'Dockside'];
    return names[(blk.bi * 3 + blk.bj * 5) % names.length];
  }
  return 'Palmaro Coast';
}
