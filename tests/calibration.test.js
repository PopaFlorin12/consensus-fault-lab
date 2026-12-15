import { test } from "node:test";
import assert from "node:assert/strict";
import { simulate } from "../src/sim.js";
import { findViolations } from "../src/invariants.js";

const MAX_TIME = 200;

function leaderCrash(protocol, n) {
  return simulate({
    protocol,
    n,
    seed: 1,
    jitter: 0,
    maxTime: MAX_TIME,
    faults: [{ time: 0, type: "crash", node: n }],
    detect: { time: 0, node: 1 },
  });
}

function finalLeaders(result) {
  return result.leaders.filter((l) => l.to === MAX_TIME).map((l) => l.node);
}

for (let n = 3; n <= 9; n++) {
  test(`bully n=${n}: n*n-n-1 messages, convergence 5, leader n-1`, () => {
    const result = leaderCrash("bully", n);
    assert.equal(result.metrics.messages, n * n - n - 1);
    assert.equal(result.metrics.convergenceTime, 5);
    assert.deepEqual(finalLeaders(result), [n - 1]);
    assert.deepEqual(findViolations(result), []);
  });

  test(`ring n=${n}: 2n messages, convergence 2n, leader n-1`, () => {
    const result = leaderCrash("ring", n);
    assert.equal(result.metrics.messages, 2 * n);
    assert.equal(result.metrics.convergenceTime, 2 * n);
    assert.deepEqual(finalLeaders(result), [n - 1]);
    assert.deepEqual(findViolations(result), []);
  });
}

test("n=5 matches the course numbers: Bully 19 msgs / 5, Ring 10 msgs / 10", () => {
  const bully = leaderCrash("bully", 5);
  const ring = leaderCrash("ring", 5);
  assert.deepEqual(
    [bully.metrics.messages, bully.metrics.convergenceTime, ring.metrics.messages, ring.metrics.convergenceTime],
    [19, 5, 10, 10],
  );
});

test("with detect set there are no heartbeats", () => {
  assert.equal(leaderCrash("bully", 5).metrics.heartbeats, 0);
  assert.equal(leaderCrash("ring", 5).metrics.heartbeats, 0);
});

test("the crashed leader's zero-length interval is dropped", () => {
  for (const protocol of ["bully", "ring"]) {
    const result = leaderCrash(protocol, 5);
    assert.ok(result.leaders.every((l) => l.node !== 5), `${protocol}: node 5 still listed`);
  }
});
