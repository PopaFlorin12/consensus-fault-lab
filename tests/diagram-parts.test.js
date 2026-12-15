import { test } from "node:test";
import assert from "node:assert/strict";
import { failureSpans, violationText } from "../src/ui/diagram-parts.js";
import { findViolations } from "../src/invariants.js";

const lead = (node, term, from, to) => ({ node, term, from, to });

test("only the overlapping part of a leader band is a failure", () => {
  const leaders = [lead(3, null, 42, 44), lead(4, null, 43, 200)];
  const violations = findViolations({ leaders });
  assert.deepEqual(failureSpans(leaders[0], violations), [{ from: 43, to: 44 }]);
  assert.deepEqual(failureSpans(leaders[1], violations), [{ from: 43, to: 44 }]);
});

test("overlaps with several leaders are merged when they touch and kept apart otherwise", () => {
  const leaders = [lead(5, null, 0, 100), lead(1, null, 10, 20), lead(2, null, 15, 30), lead(3, null, 60, 70)];
  const violations = findViolations({ leaders });
  assert.deepEqual(failureSpans(leaders[0], violations), [{ from: 10, to: 30 }, { from: 60, to: 70 }]);
});

test("a leader of another term has no failure span", () => {
  const leaders = [lead(1, 1, 0, 50), lead(2, 2, 20, 80), lead(3, 2, 30, 40)];
  const violations = findViolations({ leaders });
  assert.deepEqual(failureSpans(leaders[0], violations), []);
  assert.deepEqual(failureSpans(leaders[1], violations), [{ from: 30, to: 40 }]);
});

test("violationText names the nodes, and the term when there is one", () => {
  assert.equal(violationText({ term: null, nodes: [1, 4] }), "TWO LEADERS: n1 + n4");
  assert.equal(violationText({ term: 2, nodes: [1, 4] }), "TWO LEADERS: n1 + n4 (term 2)");
});
