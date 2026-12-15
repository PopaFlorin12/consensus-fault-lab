// The part two intervals [from, to) share, or null. They overlap only if each starts before
// the other ends, so a hand-over at the same instant is not a violation.
function sharedInterval(a, b) {
  const time = Math.max(a.from, b.from);
  const until = Math.min(a.to, b.to);
  return time < until ? { time, until } : null;
}

// Bully and Ring have term null: null === null, so any overlap there counts.
export function findViolations(result) {
  const leaders = result.leaders;
  const violations = [];
  for (let i = 0; i < leaders.length; i++) {
    for (let j = i + 1; j < leaders.length; j++) {
      const a = leaders[i];
      const b = leaders[j];
      if (a.node === b.node || a.term !== b.term) continue;
      const shared = sharedInterval(a, b);
      if (shared === null) continue;
      const nodes = [a.node, b.node].sort((x, y) => x - y);
      violations.push({ term: a.term, ...shared, nodes });
    }
  }
  return violations.sort((x, y) => x.time - y.time || x.nodes[0] - y.nodes[0]);
}

// Total time covered by at least one violation. Tells a short hand-over, where the old leader
// has not heard the news yet, from a split brain that lasts as long as the partition.
export function splitTime(violations) {
  let total = 0;
  let covered = 0;
  for (const { time, until } of violations) {
    total += Math.max(0, until - Math.max(time, covered));
    covered = Math.max(covered, until);
  }
  return total;
}

// Time with at least two live leaders from different terms (Raft's stale, isolated leader).
// Not a violation: the old leader can no longer gather a majority.
export function overlapTime(leaders) {
  const points = [...new Set(leaders.flatMap((l) => [l.from, l.to]))].sort((a, b) => a - b);
  let total = 0;
  for (let k = 0; k + 1 < points.length; k++) {
    const t = points[k];
    const terms = new Set(
      leaders.filter((l) => l.from <= t && t < l.to && l.term !== null).map((l) => l.term),
    );
    if (terms.size >= 2) total += points[k + 1] - t;
  }
  return total;
}
