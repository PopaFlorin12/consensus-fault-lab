import { test } from "node:test";
import assert from "node:assert/strict";
import { findFailure, shrink, fails } from "../src/search.js";
import { randomFaults } from "../src/faults.js";
import { simulate } from "../src/sim.js";
import { findViolations } from "../src/invariants.js";

const SEARCH = { protocol: "bully", n: 5, profile: "crashes", jitter: 2, maxTime: 200, fromSeed: 0, tries: 500 };

let cached;
function found() {
  if (cached === undefined) cached = findFailure(SEARCH);
  return cached;
}

function without(config, index) {
  return { ...config, faults: config.faults.filter((_, i) => i !== index) };
}

function assertSubsequence(part, whole) {
  let cursor = 0;
  for (const item of part) {
    while (cursor < whole.length && whole[cursor] !== item) cursor++;
    assert.ok(cursor < whole.length, "shrunk fault is not one of the original objects, in order");
    cursor++;
  }
}

test("findFailure finds a failing bully config with the search parameters", () => {
  const config = found();
  assert.ok(config, "no failure in 500 seeds");
  assert.equal(config.protocol, "bully");
  assert.equal(config.n, 5);
  assert.equal(config.jitter, 2);
  assert.equal(config.maxTime, 200);
  assert.equal(config.detect, null);
  assert.ok(config.seed >= 0 && config.seed < 500);
  assert.deepEqual(config.faults, randomFaults("crashes", 5, config.seed, 200));
  assert.equal(fails(config), true);
});

test("fails agrees with findViolations", () => {
  const config = found();
  assert.ok(config);
  assert.equal(fails(config), findViolations(simulate(config)).length > 0);
  assert.equal(fails({ ...config, faults: [] }), false);
});

test("findFailure returns the first failing seed", () => {
  const config = found();
  assert.ok(config);
  for (let seed = 0; seed < config.seed; seed++) {
    const candidate = { ...config, seed, faults: randomFaults("crashes", 5, seed, 200) };
    assert.equal(fails(candidate), false, `seed ${seed} also fails`);
  }
});

test("findFailure respects fromSeed", () => {
  const config = found();
  assert.ok(config);
  const next = findFailure({ ...SEARCH, fromSeed: config.seed + 1 });
  if (next) assert.ok(next.seed > config.seed);
});

test("shrink keeps the failure with a subset of the original faults", () => {
  const original = found();
  assert.ok(original);
  const small = shrink(original);
  assert.equal(fails(small), true);
  assert.ok(small.faults.length <= original.faults.length);
  assert.ok(small.faults.length > 0);
  assertSubsequence(small.faults, original.faults);
  assert.equal(small.protocol, original.protocol);
  assert.equal(small.seed, original.seed);
});

test("shrink result is minimal: dropping any one fault makes it pass", () => {
  const original = found();
  assert.ok(original);
  const small = shrink(original);
  for (let i = 0; i < small.faults.length; i++) {
    assert.equal(fails(without(small, i)), false, `still fails without fault ${i}`);
  }
});

test("shrink does not mutate its input", () => {
  const original = found();
  assert.ok(original);
  const before = structuredClone(original);
  const faults = original.faults;
  shrink(original);
  assert.deepEqual(original, before);
  assert.equal(original.faults, faults);
});

test("findFailure with zero tries returns null", () => {
  assert.equal(findFailure({ ...SEARCH, tries: 0 }), null);
});
