import { test } from "node:test";
import assert from "node:assert/strict";
import { findViolations, overlapTime, splitTime } from "../src/invariants.js";

function lead(node, term, from, to) {
  return { node, term, from, to };
}

function violations(...leaders) {
  return findViolations({ leaders });
}

test("same-term overlap is a violation at the overlap start, nodes sorted", () => {
  assert.deepEqual(violations(lead(2, 3, 0, 10), lead(1, 3, 4, 12)), [{ term: 3, time: 4, until: 10, nodes: [1, 2] }]);
});

test("hand-over at the same instant is not a violation", () => {
  assert.deepEqual(violations(lead(1, 1, 0, 5), lead(2, 1, 5, 9)), []);
  assert.deepEqual(violations(lead(1, null, 0, 5), lead(2, null, 5, 9)), []);
});

test("disjoint intervals are not a violation", () => {
  assert.deepEqual(violations(lead(1, 1, 0, 3), lead(2, 1, 6, 9)), []);
});

test("different terms overlapping are not a violation, but overlapTime counts them", () => {
  const leaders = [lead(1, 1, 0, 10), lead(2, 2, 5, 15)];
  assert.deepEqual(findViolations({ leaders }), []);
  assert.equal(overlapTime(leaders), 5);
});

test("null terms overlapping are a violation (Bully/Ring split brain)", () => {
  assert.deepEqual(violations(lead(5, null, 0, 20), lead(2, null, 8, 30)), [{ term: null, time: 8, until: 20, nodes: [2, 5] }]);
});

test("overlapTime ignores null terms", () => {
  assert.equal(overlapTime([lead(5, null, 0, 20), lead(2, null, 8, 30)]), 0);
});

test("the same node twice is never a violation", () => {
  assert.deepEqual(violations(lead(3, 1, 0, 10), lead(3, 1, 5, 15)), []);
});

test("violations are sorted by time", () => {
  const result = violations(lead(1, 7, 50, 60), lead(2, 7, 55, 70), lead(3, 2, 10, 30), lead(4, 2, 20, 40));
  assert.deepEqual(result, [
    { term: 2, time: 20, until: 30, nodes: [3, 4] },
    { term: 7, time: 55, until: 60, nodes: [1, 2] },
  ]);
});

test("three overlapping leaders give one violation per pair", () => {
  const result = violations(lead(1, 4, 0, 10), lead(2, 4, 2, 10), lead(3, 4, 6, 10));
  assert.equal(result.length, 3);
  assert.deepEqual(result.map((v) => v.time), [2, 6, 6]);
});

test("empty leaders give no violations and zero overlap", () => {
  assert.deepEqual(violations(), []);
  assert.equal(overlapTime([]), 0);
});

test("overlapTime only counts time when two terms are live together", () => {
  const leaders = [lead(1, 1, 0, 10), lead(2, 2, 8, 20), lead(3, 3, 18, 25)];
  assert.equal(overlapTime(leaders), 4);
});

test("splitTime adds up separate failures and counts overlapping ones once", () => {
  const separate = violations(lead(1, 1, 0, 10), lead(2, 1, 8, 20), lead(3, 1, 15, 30));
  assert.equal(splitTime(separate), 2 + 5);
  const nested = violations(lead(1, 4, 0, 10), lead(2, 4, 2, 10), lead(3, 4, 6, 10));
  assert.equal(nested.length, 3);
  assert.equal(splitTime(nested), 8);
  assert.equal(splitTime([]), 0);
});

test("findViolations does not mutate its input", () => {
  const leaders = [lead(2, 1, 0, 10), lead(1, 1, 3, 8)];
  const copy = structuredClone(leaders);
  findViolations({ leaders });
  assert.deepEqual(leaders, copy);
});
