// mulberry32: tiny, fast and good enough for simulation; the only source of randomness in the core.
function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashLabel(label) {
  let h = 2166136261;
  for (const ch of String(label)) {
    h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  }
  return h >>> 0;
}

export function createRng(seed) {
  const base = seed >>> 0;
  const next = mulberry32(base);
  return {
    next,
    nextInt(lo, hi) {
      return lo + Math.floor(next() * (hi - lo + 1));
    },
    pick(items) {
      return items[Math.floor(next() * items.length)];
    },
    // Independent stream per purpose, so adding a draw in one place does not shift another.
    fork(label) {
      return createRng((base ^ hashLabel(label)) >>> 0);
    },
  };
}
