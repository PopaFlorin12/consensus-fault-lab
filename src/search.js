import { simulate } from "./sim.js";
import { findViolations } from "./invariants.js";
import { randomFaults } from "./faults.js";

export function fails(config) {
  return findViolations(simulate(config)).length > 0;
}

export function findFailure({ protocol, n, profile, jitter, maxTime, fromSeed, tries }) {
  for (let k = 0; k < tries; k++) {
    const seed = (fromSeed + k) >>> 0;
    const faults = randomFaults(profile, n, seed, maxTime);
    const config = { protocol, n, seed, faults, jitter, maxTime, detect: null };
    if (fails(config)) return config;
  }
  return null;
}

// Greedy one-at-a-time removal: the result is 1-minimal, not necessarily the smallest failing set.
export function shrink(config) {
  let current = { ...config, faults: [...config.faults] };
  let removed = true;
  while (removed) {
    removed = false;
    for (let i = 0; i < current.faults.length; i++) {
      const candidate = { ...current, faults: current.faults.filter((_, k) => k !== i) };
      if (fails(candidate)) {
        current = candidate;
        removed = true;
        break;
      }
    }
  }
  return current;
}
