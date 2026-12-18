// Mission lifecycle — pure functions shared by the game loop and the test page.

export const PICKUP_RADIUS = 58;
export const DROPOFF_RADIUS = 64;
export const CHECKPOINT_RADIUS = 72;

export function createMission(contract) {
  return {
    ...contract,
    status: 'active',
    phase: contract.type === 'sprint' ? 'checkpoint' : 'pickup',
    cpIndex: 0,
    age: 0,
    timeLeft: contract.timeLimit,
    totalTime: contract.timeLimit,
    condition: 100,   // fragile cargo integrity
    comfort: 100,     // VIP comfort
    twistUsed: false,
    payoutNow: contract.payout,
    pickedAt: null,
    tip: 0,
    damageTaken: 0,
  };
}

export function missionTarget(m) {
  if (!m) return null;
  if (m.type === 'sprint') return m.checkpoints[Math.min(m.cpIndex, m.checkpoints.length - 1)] || null;
  return m.phase === 'pickup' ? m.pickup : m.drop;
}

export function missionObjective(m) {
  if (!m) return '';
  if (m.type === 'sprint') return `Checkpoint ${Math.min(m.cpIndex + 1, m.checkpoints.length)} / ${m.checkpoints.length}`;
  if (m.phase === 'pickup') {
    if (m.type === 'vip') return `Pick up ${m.client} at ${m.pickup.name}`;
    if (m.type === 'heatrun') return `Grab the hot cargo at ${m.pickup.name}`;
    return `Pick up the cargo at ${m.pickup.name}`;
  }
  if (m.type === 'vip') return `Drop ${m.client} at ${m.drop.name}`;
  if (m.type === 'heatrun') return `Deliver to the buyer at ${m.drop.name}`;
  return `Deliver to ${m.drop.name}`;
}

// Advance the clock and test arrival. Returns a list of events:
//  {type:'picked'} {type:'checkpoint', index} {type:'completed'} {type:'failed', reason}
export function tickMission(m, dt, px, py) {
  const events = [];
  if (!m || m.status !== 'active') return events;
  m.age += dt;
  m.timeLeft -= dt;
  if (m.timeLeft <= 0) {
    m.timeLeft = 0;
    m.status = 'failed';
    events.push({ type: 'failed', reason: 'timeout' });
    return events;
  }
  const target = missionTarget(m);
  if (!target) return events;
  const d = Math.hypot(px - target.x, py - target.y);

  if (m.type === 'sprint') {
    if (d < CHECKPOINT_RADIUS) {
      m.cpIndex++;
      if (m.cpIndex >= m.checkpoints.length) {
        m.status = 'completed';
        events.push({ type: 'completed' });
      } else {
        events.push({ type: 'checkpoint', index: m.cpIndex });
      }
    }
    return events;
  }

  if (m.phase === 'pickup') {
    if (d < PICKUP_RADIUS) {
      m.phase = 'dropoff';
      m.pickedAt = m.age;
      events.push({ type: 'picked' });
    }
  } else if (m.phase === 'dropoff') {
    if (d < DROPOFF_RADIUS) {
      m.status = 'completed';
      events.push({ type: 'completed' });
    }
  }
  return events;
}

// Cargo/passenger damage from a collision or scrape. dmg = impact points (>0).
export function applyMissionDamage(m, dmg) {
  if (!m || m.status !== 'active' || m.type === 'sprint' || m.phase !== 'dropoff') return;
  m.damageTaken += dmg;
  if (m.fragile) m.condition = Math.max(40, m.condition - dmg * 0.8);
  if (m.type === 'vip') m.comfort = Math.max(30, m.comfort - dmg * 1.4);
}

// Final payout for a completed mission: base condition bonus + time tip.
export function completionPayout(m) {
  let base = m.payoutNow;
  if (m.type === 'delivery' && m.fragile) base *= 0.6 + 0.4 * (m.condition / 100);
  if (m.type === 'vip') base *= 0.45 + 0.55 * (m.comfort / 100);
  const tip = Math.round(m.payoutNow * 0.15 * Math.max(0, m.timeLeft / m.totalTime));
  return { base: Math.round(base), tip, total: Math.round(base) + tip };
}

// Change of plan: new destination, extra time, bigger payout.
export function applyTwist(m, twist) {
  if (!m || m.twistUsed || !twist) return false;
  m.drop = twist.drop;
  m.extraTimeApplied = twist.extraTime;
  m.totalTime += twist.extraTime;
  m.timeLeft += twist.extraTime;
  m.payoutNow = Math.round((m.payoutNow * twist.payoutMult) / 5) * 5;
  m.twistUsed = true;
  return true;
}
