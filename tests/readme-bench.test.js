import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { benchmark, costMarkdown, failuresMarkdown, README_BENCH, README_PROFILES } from "../src/bench.js";

function readmeBlock(name) {
  const text = readFileSync(new URL("../README.md", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const [startMark, endMark] = [`<!-- ${name}:start -->`, `<!-- ${name}:end -->`];
  const start = text.indexOf(startMark);
  const end = text.indexOf(endMark);
  assert.ok(start !== -1 && end > start, `README.md must contain the ${name} markers in order`);
  return text.slice(start + startMark.length, end).trim();
}

function assertReadme(name, expected) {
  if (readmeBlock(name) !== expected) {
    assert.fail(`README table is out of date. Paste this between the ${name} markers:\n\n${expected}\n`);
  }
}

test("costMarkdown formats missing values as a dash", () => {
  const table = costMarkdown([{ protocol: "raft", avgMessages: 12.34, avgConvergence: null }]);
  assert.equal(table.split("\n").at(-1), "| raft | 12.3 | — |");
});

test("benchmark gives every protocol the same seeds", () => {
  const rows = benchmark({ ...README_BENCH, profile: "chaos", protocols: ["bully", "raft"], seeds: [3, 4] });
  assert.deepEqual(rows.map((r) => r.runs), [2, 2]);
  for (const row of rows) {
    assert.ok(row.firstSeed === null || [3, 4].includes(row.firstSeed));
    assert.equal(row.medianSplit === null, row.failures === 0);
  }
});

test("README failure table matches the simulator", () => {
  assertReadme("failures", failuresMarkdown(README_BENCH, README_PROFILES));
});

test("README cost table matches the simulator", () => {
  assertReadme("cost", costMarkdown(benchmark({ ...README_BENCH, profile: "crashes" })));
});
