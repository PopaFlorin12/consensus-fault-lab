// Compares protocols on the same random faults: seed s gives every protocol the same fault list.
import { simulate } from "./sim.js";
import { findViolations, splitTime } from "./invariants.js";
import { randomFaults } from "./faults.js";

// Parameters of the tables in README.md (checked by tests/readme-bench.test.js).
export const README_PROFILES = Object.freeze(["crashes", "partitions", "restarts", "chaos"]);
export const README_BENCH = Object.freeze({
  protocols: Object.freeze(["bully", "ring", "raft", "raft-amnesia"]),
  n: 5,
  jitter: 2,
  maxTime: 200,
  seeds: 300,
});

export function seedList(seeds) {
  if (Array.isArray(seeds)) return seeds.slice();
  return Array.from({ length: seeds }, (_, i) => i);
}

function average(values) {
  if (values.length === 0) return null;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function runOne(protocol, { n, profile, jitter, maxTime }, seed) {
  const faults = randomFaults(profile, n, seed, maxTime);
  const config = { protocol, n, seed, faults, jitter, maxTime, detect: null };
  const result = simulate(config);
  return { split: splitTime(findViolations(result)), metrics: result.metrics };
}

function benchProtocol(protocol, params, seeds) {
  const runs = seeds.map((seed) => ({ seed, ...runOne(protocol, params, seed) }));
  const failing = runs.filter((r) => r.split > 0);
  const converged = runs.map((r) => r.metrics.convergenceTime).filter((t) => t !== null);
  return {
    protocol,
    runs: runs.length,
    failures: failing.length,
    firstSeed: failing.length > 0 ? failing[0].seed : null,
    medianSplit: median(failing.map((r) => r.split)),
    avgMessages: average(runs.map((r) => r.metrics.messages)),
    avgConvergence: average(converged),
  };
}

export function benchmark({ protocols, n, profile, jitter, maxTime, seeds }) {
  const list = seedList(seeds);
  const params = { n, profile, jitter, maxTime };
  return protocols.map((protocol) => benchProtocol(protocol, params, list));
}

const formatNumber = (value) => (value === null ? "—" : value.toFixed(1));

function table(header, align, rows) {
  return [header, align, ...rows].map((cells) => `| ${cells.join(" | ")} |`).join("\n");
}

function failureCell({ runs, failures, medianSplit }) {
  if (failures === 0) return "0%";
  return `${((100 * failures) / runs).toFixed(1)}% (${medianSplit})`;
}

// One row per protocol, one column per fault profile: share of failing runs (median time with two leaders).
export function failuresMarkdown(params, profiles) {
  const columns = profiles.map((profile) => benchmark({ ...params, profile }));
  const rows = params.protocols.map((protocol, i) => [protocol, ...columns.map((rowsOf) => failureCell(rowsOf[i]))]);
  return table(["Protocol", ...profiles], ["---", ...profiles.map(() => "---:")], rows);
}

export function costMarkdown(rows) {
  return table(
    ["Protocol", "Avg election messages", "Avg convergence time"],
    ["---", "---:", "---:"],
    rows.map((r) => [r.protocol, formatNumber(r.avgMessages), formatNumber(r.avgConvergence)]),
  );
}
