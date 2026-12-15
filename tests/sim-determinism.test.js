import { test } from "node:test";
import assert from "node:assert/strict";
import { simulate } from "../src/sim.js";

const PROTOCOLS = ["bully", "ring", "raft", "raft-amnesia"];

const FAULTS = [
  { time: 30, type: "crash", node: 3 },
  { time: 60, type: "recover", node: 3 },
  { time: 80, type: "partition", groups: [[1, 2], [3, 4, 5]] },
  { time: 120, type: "heal" },
];

function config(protocol, seed) {
  return { protocol, n: 5, seed, faults: FAULTS, jitter: 2, maxTime: 200, detect: null };
}

for (const protocol of PROTOCOLS) {
  test(`${protocol}: the same config twice gives identical results`, () => {
    assert.deepEqual(simulate(config(protocol, 17)), simulate(config(protocol, 17)));
  });

  test(`${protocol}: a different seed with jitter changes the trace`, () => {
    assert.notDeepEqual(simulate(config(protocol, 1)).trace, simulate(config(protocol, 2)).trace);
  });

  test(`${protocol}: result echoes the config and has all metric fields`, () => {
    const result = simulate(config(protocol, 3));
    assert.equal(result.config.protocol, protocol);
    assert.equal(result.config.seed, 3);
    for (const key of ["messages", "heartbeats", "convergenceTime", "overlapTime"]) {
      assert.ok(key in result.metrics, `missing metric ${key}`);
    }
  });
}

test("simulate does not mutate the input config", () => {
  const input = config("bully", 4);
  const copy = structuredClone(input);
  simulate(input);
  assert.deepEqual(input, copy);
});

test("unknown protocol throws", () => {
  assert.throws(() => simulate({ ...config("bully", 1), protocol: "paxos" }));
});

test("trace times never go backwards", () => {
  for (const protocol of PROTOCOLS) {
    const { trace } = simulate(config(protocol, 5));
    for (let i = 1; i < trace.length; i++) {
      assert.ok(trace[i].time >= trace[i - 1].time, `${protocol}: trace out of order at ${i}`);
    }
  }
});

test("leader intervals are half-open, non-empty and inside [0, maxTime]", () => {
  for (const protocol of PROTOCOLS) {
    for (const leader of simulate(config(protocol, 6)).leaders) {
      assert.ok(leader.from < leader.to, `${protocol}: empty interval`);
      assert.ok(leader.from >= 0 && leader.to <= 200, `${protocol}: interval out of range`);
    }
  }
});
