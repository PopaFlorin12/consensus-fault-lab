import { test } from "node:test";
import assert from "node:assert/strict";
import { simulate } from "../src/sim.js";
import { findViolations } from "../src/invariants.js";

const N = 5;
const MAX_TIME = 200;

function run(faults = [], jitter = 0, seed = 1) {
  return simulate({ protocol: "raft", n: N, seed, faults, jitter, maxTime: MAX_TIME, detect: null });
}

function finalLeaders(result) {
  return result.leaders.filter((l) => l.to === MAX_TIME);
}

function firstLeader(seed) {
  const result = run([], 0, seed);
  assert.ok(result.leaders.length > 0, `seed ${seed}: nobody was elected`);
  return result.leaders[0];
}

function assertOneNodePerTerm(result, label) {
  const owner = new Map();
  for (const l of result.leaders) {
    if (owner.has(l.term)) assert.equal(owner.get(l.term), l.node, `${label}: term ${l.term} reused`);
    owner.set(l.term, l.node);
  }
}

test("no faults: exactly one leader eventually and no violations (seeds 0..199, jitter 0..3)", () => {
  for (let jitter = 0; jitter <= 3; jitter++) {
    for (let seed = 0; seed < 200; seed++) {
      const label = `seed ${seed}, jitter ${jitter}`;
      const result = run([], jitter, seed);
      assert.equal(finalLeaders(result).length, 1, label);
      assert.notEqual(result.metrics.convergenceTime, null, label);
      assert.deepEqual(findViolations(result), [], label);
    }
  }
});

test("there is no leader at time 0", () => {
  for (let seed = 0; seed < 20; seed++) {
    assert.ok(run([], 0, seed).leaders.every((l) => l.from > 0));
  }
});

test("terms are numbers", () => {
  for (const l of run([], 1, 3).leaders) assert.equal(typeof l.term, "number");
});

test("leader crash: a different node leads with a higher term", () => {
  for (let seed = 0; seed < 20; seed++) {
    const first = firstLeader(seed);
    const result = run([{ time: first.from + 5, type: "crash", node: first.node }], 0, seed);
    const [last] = finalLeaders(result);
    assert.ok(last, `seed ${seed}: no leader after the crash`);
    assert.notEqual(last.node, first.node, `seed ${seed}`);
    assert.ok(last.term > first.term, `seed ${seed}: term did not grow`);
    assert.deepEqual(findViolations(result), [], `seed ${seed}`);
  }
});

test("isolated old leader: no violation, but overlap time is positive", () => {
  for (let seed = 0; seed < 10; seed++) {
    const first = firstLeader(seed);
    const others = Array.from({ length: N }, (_, i) => i + 1).filter((id) => id !== first.node);
    const faults = [
      { time: first.from + 5, type: "partition", groups: [[first.node], others] },
      { time: first.from + 80, type: "heal" },
    ];
    const result = run(faults, 0, seed);
    assert.deepEqual(findViolations(result), [], `seed ${seed}`);
    assert.ok(result.metrics.overlapTime > 0, `seed ${seed}: expected a stale leader overlap`);
    const terms = new Set(result.leaders.map((l) => l.term));
    assert.ok(terms.size >= 2, `seed ${seed}: expected two terms`);
    assert.equal(finalLeaders(result).length, 1, `seed ${seed}: no single leader after heal`);
  }
});

test("a term is never led by two different nodes, even with crashes and partitions", () => {
  for (let seed = 0; seed < 100; seed++) {
    const faults = [
      { time: 20, type: "crash", node: 1 + (seed % N) },
      { time: 50, type: "partition", groups: [[1, 2], [3, 4, 5]] },
      { time: 70, type: "recover", node: 1 + (seed % N) },
      { time: 110, type: "heal" },
      { time: 130, type: "crash", node: 1 + ((seed + 2) % N) },
    ];
    const result = run(faults, 2, seed);
    assertOneNodePerTerm(result, `seed ${seed}`);
    assert.deepEqual(findViolations(result), [], `seed ${seed}`);
  }
});

test("minority side of a partition never elects a leader", () => {
  for (let seed = 0; seed < 20; seed++) {
    const result = run([{ time: 0, type: "partition", groups: [[1, 2], [3, 4, 5]] }], 1, seed);
    assert.ok(result.leaders.every((l) => l.node >= 3), `seed ${seed}`);
  }
});
