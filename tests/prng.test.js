import { test } from "node:test";
import assert from "node:assert/strict";
import { createRng } from "../src/prng.js";

function draws(rng, count) {
  return Array.from({ length: count }, () => rng.next());
}

test("same seed gives the same sequence", () => {
  assert.deepEqual(draws(createRng(42), 50), draws(createRng(42), 50));
});

test("different seeds give different sequences", () => {
  assert.notDeepEqual(draws(createRng(1), 20), draws(createRng(2), 20));
});

test("next stays in [0, 1)", () => {
  const rng = createRng(7);
  for (const value of draws(rng, 5000)) {
    assert.ok(value >= 0 && value < 1, `out of range: ${value}`);
  }
});

test("nextInt is inclusive on both ends and stays in bounds", () => {
  const rng = createRng(123);
  const seen = new Set();
  for (let i = 0; i < 10000; i++) {
    const value = rng.nextInt(3, 7);
    assert.ok(Number.isInteger(value));
    assert.ok(value >= 3 && value <= 7, `out of range: ${value}`);
    seen.add(value);
  }
  assert.deepEqual([...seen].sort(), [3, 4, 5, 6, 7]);
});

test("nextInt with lo === hi always returns lo", () => {
  const rng = createRng(9);
  for (let i = 0; i < 100; i++) assert.equal(rng.nextInt(4, 4), 4);
});

test("pick returns an element of the list", () => {
  const rng = createRng(5);
  const items = ["a", "b", "c"];
  for (let i = 0; i < 200; i++) assert.ok(items.includes(rng.pick(items)));
});

test("fork is deterministic for the same seed and label", () => {
  assert.deepEqual(draws(createRng(11).fork("net"), 30), draws(createRng(11).fork("net"), 30));
});

test("forks with different labels are independent streams", () => {
  const root = createRng(11);
  const a = draws(root.fork("a"), 30);
  const b = draws(root.fork("b"), 30);
  assert.notDeepEqual(a, b);
  assert.notDeepEqual(a, draws(createRng(11), 30));
});

test("forking does not advance the parent stream", () => {
  const parent = createRng(77);
  const child = parent.fork("x");
  draws(child, 10);
  assert.deepEqual(draws(parent, 20), draws(createRng(77), 20));
});

test("drawing from the parent does not change a later fork", () => {
  const used = createRng(77);
  draws(used, 10);
  assert.deepEqual(draws(used.fork("x"), 20), draws(createRng(77).fork("x"), 20));
});
