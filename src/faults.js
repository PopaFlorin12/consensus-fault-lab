import { createRng } from "./prng.js";

const MAX_FAULTS = 40;
const FIRST_START = 5;

export const PROFILES = {
  crashes: {
    name: "crashes",
    description: "One to three node crashes, each usually followed by a recovery after a delay.",
    minEpisodes: 1,
    maxEpisodes: 3,
    kinds: ["crash"],
    recoverChance: 0.85,
    healChance: 1,
    minDuration: 5,
    maxDuration: 40,
  },
  partitions: {
    name: "partitions",
    description: "One or two network splits into two random non-empty groups, each healed after a delay.",
    minEpisodes: 1,
    maxEpisodes: 2,
    kinds: ["partition"],
    recoverChance: 1,
    healChance: 1,
    minDuration: 10,
    maxDuration: 50,
  },
  restarts: {
    name: "restarts",
    description: "One or two network splits. Every node on one side restarts right after the split, then it heals.",
    minEpisodes: 1,
    maxEpisodes: 2,
    kinds: ["restart-side"],
    recoverChance: 1,
    healChance: 1,
    minDuration: 15,
    maxDuration: 50,
  },
  chaos: {
    name: "chaos",
    description: "Two to four episodes mixing crashes and partitions, most of them undone after a delay.",
    minEpisodes: 2,
    maxEpisodes: 4,
    kinds: ["crash", "partition"],
    recoverChance: 0.8,
    healChance: 0.9,
    minDuration: 5,
    maxDuration: 40,
  },
};

export function randomFaults(profile, n, seed, maxTime) {
  const settings = PROFILES[profile];
  if (!settings) throw new Error(`Unknown fault profile: ${profile}`);
  const rng = createRng(seed).fork("faults");
  const episodes = rng.nextInt(settings.minEpisodes, settings.maxEpisodes);
  const faults = [];
  for (let k = 0; k < episodes; k++) {
    faults.push(...episode(rng, settings, n, maxTime));
  }
  return faults.sort((a, b) => a.time - b.time).slice(0, MAX_FAULTS);
}

function episode(rng, settings, n, maxTime) {
  const kind = rng.pick(settings.kinds);
  const start = startTime(rng, maxTime);
  const end = start + duration(rng, settings, start, maxTime);
  if (kind === "crash" || n < 2) return crashEpisode(rng, settings, n, start, end);
  if (kind === "restart-side") return restartSideEpisode(rng, settings, n, start, end);
  return partitionEpisode(rng, settings, n, start, end);
}

function crashEpisode(rng, settings, n, start, end) {
  const node = rng.nextInt(1, n);
  const events = [{ time: start, type: "crash", node }];
  if (rng.next() < settings.recoverChance) events.push({ time: end, type: "recover", node });
  return events;
}

function partitionEpisode(rng, settings, n, start, end) {
  const events = [{ time: start, type: "partition", groups: splitInTwo(rng, n) }];
  if (rng.next() < settings.healChance) events.push({ time: end, type: "heal" });
  return events;
}

// A power blip on one side of a split: the nodes there come back after 1 to 3 time units,
// cut off from the old leader. Only what they stored before the crash can protect them.
function restartSideEpisode(rng, settings, n, start, end) {
  const [split, ...heal] = partitionEpisode(rng, settings, n, start, end);
  const restarts = rng.pick(split.groups).flatMap((node) => {
    const down = Math.min(start + rng.nextInt(1, 3), end);
    const up = Math.min(down + rng.nextInt(1, 3), end);
    return [{ time: down, type: "crash", node }, { time: up, type: "recover", node }];
  });
  return [split, ...restarts, ...heal];
}

function startTime(rng, maxTime) {
  const hi = Math.max(0, Math.floor(maxTime * 0.6));
  const lo = Math.min(FIRST_START, hi);
  return rng.nextInt(lo, hi);
}

// Keeps the undo event before maxTime whenever there is room for it.
function duration(rng, settings, start, maxTime) {
  const hi = Math.max(1, Math.min(settings.maxDuration, maxTime - 1 - start));
  const lo = Math.min(settings.minDuration, hi);
  return rng.nextInt(lo, hi);
}

function splitInTwo(rng, n) {
  const ids = shuffle(rng, Array.from({ length: n }, (_, i) => i + 1));
  const cut = rng.nextInt(1, n - 1);
  const groups = [ids.slice(0, cut), ids.slice(cut)].map((g) => g.sort((a, b) => a - b));
  return groups.sort((a, b) => a[0] - b[0]);
}

function shuffle(rng, items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = rng.nextInt(0, i);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
