// Verdict banner, metrics and the fault list. Text only (textContent), never innerHTML.
import { PROTOCOL_LABELS } from "./defaults.js";
import { partitionText } from "./diagram-parts.js";
import { splitTime } from "../invariants.js";

const byId = (id) => document.getElementById(id);
const nodeList = (nodes) => nodes.map((id) => `n${id}`).join(" and ");
const isRaft = (protocol) => protocol === "raft" || protocol === "raft-amnesia";

function termText(violation, protocol) {
  if (violation.term === null || violation.term === undefined) {
    return `(${PROTOCOL_LABELS[protocol] ?? protocol} has no terms, so any overlap counts)`;
  }
  return `(same term ${violation.term})`;
}

function verdictText(violations, protocol) {
  if (violations.length === 0) return "No two leaders in the same term";
  const first = violations[0];
  const more = violations.length > 1 ? ` — ${violations.length} violations in total` : "";
  return `FAILURE: two leaders ${nodeList(first.nodes)} from t=${first.time} to t=${first.until} ` +
    `${termText(first, protocol)}${more}`;
}

function renderVerdict(violations, protocol) {
  const banner = byId("verdict");
  const failed = violations.length > 0;
  banner.className = failed ? "verdict verdict-fail" : "verdict verdict-ok";
  byId("verdict-icon").textContent = failed ? "✖" : "✔";
  byId("verdict-text").textContent = verdictText(violations, protocol);
}

function renderRunInfo(config, faultCount) {
  const label = PROTOCOL_LABELS[config.protocol] ?? config.protocol;
  const faults = faultCount === 1 ? "1 fault" : `${faultCount} faults`;
  byId("run-info").textContent =
    `${label} · ${config.n} nodes · seed ${config.seed} · jitter ${config.jitter} · ` +
    `maxTime ${config.maxTime} · ${faults}`;
}

function overlapNote(protocol) {
  if (isRaft(protocol)) {
    return "Time an old leader, cut off in an older term, was still alive next to the new one. " +
      "It has no majority, so it cannot commit anything, and it steps down when it hears the " +
      "higher term: not a failure.";
  }
  return "Always 0 here: Bully and Ring have no terms, so any overlap of two leaders is a failure.";
}

function metricRows(metrics, violations, protocol) {
  const convergence = metrics.convergenceTime === null ? "never" : String(metrics.convergenceTime);
  return [
    ["Time with two leaders", String(splitTime(violations)),
      "In the same term, over the whole run. Short: a hand-over the old leader has not heard of yet. " +
      "Long: a split brain, with one leader on each side of a partition."],
    ["Messages", String(metrics.messages), "Election messages, heartbeats not included."],
    ["Heartbeats", String(metrics.heartbeats), 'Periodic "I am alive" messages.'],
    ["Convergence time", convergence, "Time after the last fault until one leader is known by every live node."],
    ["Overlap time", String(metrics.overlapTime), overlapNote(protocol)],
  ];
}

function renderMetrics(metrics, violations, protocol) {
  const list = byId("metrics");
  const items = metricRows(metrics, violations, protocol).map(([name, value, note]) => {
    const item = document.createElement("div");
    item.className = "metric";
    const dt = document.createElement("dt");
    dt.textContent = name;
    const dd = document.createElement("dd");
    dd.textContent = value;
    const small = document.createElement("dd");
    small.className = "metric-note";
    small.textContent = note;
    item.append(dt, dd, small);
    return item;
  });
  list.replaceChildren(...items);
}

export function faultText(fault, n) {
  const at = `t=${fault.time}`;
  if (fault.type === "partition") return `${at} ${partitionText(fault.groups, n)}`;
  if (fault.type === "heal") return `${at} heal`;
  return `${at} ${fault.type} n${fault.node}`;
}

function renderFaults(faults, n) {
  const list = byId("fault-list");
  const lines = faults.length ? faults.map((fault) => faultText(fault, n)) : ["No faults"];
  list.replaceChildren(...lines.map((text) => {
    const li = document.createElement("li");
    li.textContent = text;
    return li;
  }));
}

export function renderSummary(result, violations) {
  const { config } = result;
  renderVerdict(violations, config.protocol);
  renderRunInfo(config, config.faults.length);
  renderMetrics(result.metrics, violations, config.protocol);
  renderFaults(config.faults, config.n);
}
