// Comparison table: one row per protocol, filled as the benchmark job reports rows.
import { PROTOCOL_LABELS } from "./defaults.js";

const DASH = "—";
const formatNumber = (value) => (value === null || value === undefined ? DASH : value.toFixed(1));

function cell(tag, text) {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}

function rowCells(row) {
  return [
    row.runs,
    row.failures,
    row.medianSplit ?? DASH,
    row.firstSeed ?? DASH,
    formatNumber(row.avgMessages),
    formatNumber(row.avgConvergence),
  ].map((value) => cell("td", String(value)));
}

function pendingCells() {
  const td = cell("td", "running…");
  td.colSpan = 6;
  td.className = "pending";
  return [td];
}

function tableRow(protocol, row) {
  const tr = document.createElement("tr");
  const th = cell("th", PROTOCOL_LABELS[protocol] ?? protocol);
  th.scope = "row";
  tr.append(th, ...(row ? rowCells(row) : pendingCells()));
  if (row && row.failures > 0) tr.className = "has-failures";
  return tr;
}

// rows: finished results so far; protocols: every protocol that will get a row.
export function renderBenchRows(tbody, protocols, rows) {
  const done = new Map(rows.map((row) => [row.protocol, row]));
  tbody.replaceChildren(...protocols.map((protocol) => tableRow(protocol, done.get(protocol))));
}

export function benchCaption(params) {
  return `${params.seeds} seeds per protocol (seeds 0–${params.seeds - 1}), ${params.n} nodes, ` +
    `profile "${params.profile}", jitter ${params.jitter}, maxTime ${params.maxTime}. ` +
    "Seed s gives every protocol the same faults. The median covers the failing runs, " +
    "the convergence average covers the runs that end with one leader known by every live node.";
}
