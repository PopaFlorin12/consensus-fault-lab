// First-load run and UI tuning. The seed was picked because it is easy to read: one split, Bully
// has a leader on each side of it, and Raft with the same faults replaces its cut-off leader.
// tests/defaults.test.js checks all of that.
export const FIRST_RUN = Object.freeze({
  protocol: "bully",
  n: 5,
  profile: "partitions",
  jitter: 1,
  maxTime: 120,
  seed: 3413,
});

// "Find a failure" scans this many seeds, in batches, reporting progress between batches.
export const SEARCH_TRIES = 5000;
export const SEARCH_BATCH = 200;

// Seeds per protocol for the comparison table on the page.
export const BENCH_SEEDS = 200;

export const PROTOCOL_LABELS = Object.freeze({
  bully: "Bully",
  ring: "Ring",
  raft: "Raft",
  "raft-amnesia": "Raft with amnesia (deliberate bug)",
});
