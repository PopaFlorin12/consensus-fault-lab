import { test } from "node:test";
import assert from "node:assert/strict";
import { simulate } from "../src/sim.js";
import { findViolations } from "../src/invariants.js";

const N = 5;
const MAX_TIME = 200;

function run(faults = [], jitter = 0, seed = 1) {
  return simulate({ protocol: "ring", n: N, seed, faults, jitter, maxTime: MAX_TIME, detect: null });
}

function finalLeaders(result) {
  return result.leaders.filter((l) => l.to === MAX_TIME).map((l) => l.node);
}

for (let jitter = 0; jitter <= 5; jitter++) {
  test(`no faults, jitter ${jitter}: node n leads the whole run with heartbeats only`, () => {
    for (const seed of [1, 2, 3]) {
      const result = run([], jitter, seed);
      assert.deepEqual(result.leaders, [{ node: N, term: null, from: 0, to: MAX_TIME }]);
      assert.deepEqual(findViolations(result), []);
      assert.equal(result.metrics.convergenceTime, 0);
      assert.equal(result.metrics.messages, 0);
      assert.ok(result.metrics.heartbeats > 0);
      assert.equal(result.metrics.overlapTime, 0);
    }
  });
}

test("leader crash without detect: node n-1 takes over, no violations", () => {
  const result = run([{ time: 20, type: "crash", node: N }]);
  assert.deepEqual(finalLeaders(result), [N - 1]);
  assert.deepEqual(findViolations(result), []);
  assert.ok(result.metrics.messages > 0);
  assert.notEqual(result.metrics.convergenceTime, null);
});

test("leader crash with jitter still ends with node n-1", () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const result = run([{ time: 20, type: "crash", node: N }], 2, seed);
    assert.deepEqual(finalLeaders(result), [N - 1], `seed ${seed}`);
  }
});

test("partition [[1,2],[3,4,5]]: split brain is reported", () => {
  const result = run([
    { time: 20, type: "partition", groups: [[1, 2], [3, 4, 5]] },
    { time: 120, type: "heal" },
  ]);
  const violations = findViolations(result);
  assert.ok(violations.length > 0, "expected a split-brain violation");
  assert.ok(violations.every((v) => v.term === null));
  assert.ok(violations.every((v) => v.time >= 20));
});

test("messages to a crashed node are lost", () => {
  const crashAt = 20;
  const result = run([{ time: crashAt, type: "crash", node: N }]);
  const toCrashed = result.trace.filter((e) => e.type === "message" && e.to === N && e.time >= crashAt);
  assert.ok(toCrashed.length > 0, "no message was sent to the crashed node");
  assert.ok(toCrashed.every((e) => e.outcome === "lost"));
});

test("a crashed non-leader in the ring is skipped", () => {
  const result = run([
    { time: 10, type: "crash", node: 2 },
    { time: 20, type: "crash", node: N },
  ]);
  assert.deepEqual(finalLeaders(result), [N - 1]);
  assert.deepEqual(findViolations(result), []);
});

test("ring never uses terms", () => {
  const result = run([{ time: 20, type: "crash", node: N }], 2);
  assert.ok(result.leaders.every((l) => l.term === null));
});
