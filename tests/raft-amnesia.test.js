import { test } from "node:test";
import assert from "node:assert/strict";
import { simulate } from "../src/sim.js";
import { findViolations } from "../src/invariants.js";
import { PROFILES, randomFaults } from "../src/faults.js";
import { findFailure, shrink } from "../src/search.js";

const N = 5;
const MAX_TIME = 200;
const SEEDS = 200;

function run(protocol, seed, faults) {
  return simulate({ protocol, n: N, seed, jitter: 0, maxTime: MAX_TIME, detect: null, faults });
}

// Three followers of the term-1 leader crash, are cut off from it and come back.
// Correct Raft remembers term 1 and its vote, so they elect someone in term 2.
// With amnesia they restart at term 0 and can elect a second leader in term 1.
function amnesiaScenario(seed) {
  const first = run("raft", seed, []).leaders[0];
  if (!first || first.term !== 1) return null;
  const others = [1, 2, 3, 4, 5].filter((id) => id !== first.node);
  const amnesiacs = others.slice(0, 3);
  const time = first.from + 3;
  return [
    ...amnesiacs.map((node) => ({ time, type: "crash", node })),
    { time, type: "partition", groups: [[first.node, others[3]], amnesiacs] },
    ...amnesiacs.map((node) => ({ time: time + 1, type: "recover", node })),
  ];
}

let cached;
function findHit() {
  if (cached !== undefined) return cached;
  cached = null;
  for (let seed = 0; seed < SEEDS && !cached; seed++) {
    const faults = amnesiaScenario(seed);
    if (faults && findViolations(run("raft-amnesia", seed, faults)).length > 0) cached = { seed, faults };
  }
  return cached;
}

test("the checker catches raft-amnesia: two leaders in one term for some seed", () => {
  const hit = findHit();
  assert.ok(hit, `no violation found for raft-amnesia in seeds 0..${SEEDS - 1}`);
  const [violation] = findViolations(run("raft-amnesia", hit.seed, hit.faults));
  assert.equal(violation.term, 1);
  assert.notEqual(violation.nodes[0], violation.nodes[1]);
});

test("correct raft has zero violations on the same seeds and faults", () => {
  const hit = findHit();
  assert.ok(hit, "no failing seed for raft-amnesia");
  for (let seed = 0; seed <= hit.seed; seed++) {
    const faults = amnesiaScenario(seed);
    if (!faults) continue;
    assert.deepEqual(findViolations(run("raft", seed, faults)), [], `raft broke on seed ${seed}`);
  }
});

test("the random search finds the amnesia bug on its own, and shrink keeps the split and some restarts", () => {
  const config = findFailure({
    protocol: "raft-amnesia", n: N, profile: "restarts", jitter: 2, maxTime: MAX_TIME, fromSeed: 0, tries: 300,
  });
  assert.ok(config, "no failing seed in 0..299 with the restarts profile");
  const small = shrink(config);
  const types = new Set(small.faults.map((fault) => fault.type));
  assert.ok(types.has("partition") && types.has("crash") && types.has("recover"), [...types].join());
  assert.deepEqual(findViolations(simulate({ ...config, protocol: "raft" })), []);
});

for (const profile of Object.keys(PROFILES)) {
  test(`correct raft has zero violations on random faults: ${profile}`, () => {
    for (let seed = 0; seed < 300; seed++) {
      const faults = randomFaults(profile, N, seed, MAX_TIME);
      const result = simulate({ protocol: "raft", n: N, seed, jitter: 2, maxTime: MAX_TIME, detect: null, faults });
      assert.deepEqual(findViolations(result), [], `raft broke on ${profile} seed ${seed}`);
    }
  });
}

test("raft-amnesia behaves like raft without faults", () => {
  for (let seed = 0; seed < 20; seed++) {
    const base = { n: N, seed, jitter: 1, maxTime: MAX_TIME, detect: null, faults: [] };
    const amnesia = simulate({ ...base, protocol: "raft-amnesia" });
    const raft = simulate({ ...base, protocol: "raft" });
    assert.deepEqual(amnesia.leaders, raft.leaders, `seed ${seed}`);
    assert.deepEqual(amnesia.trace, raft.trace, `seed ${seed}`);
  }
});
