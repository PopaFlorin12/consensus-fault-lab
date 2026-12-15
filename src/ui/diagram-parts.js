// Pure helpers for the space-time diagram: layout constants, SVG element builders
// and trace analysis (lane segments, partition intervals, stale-leader overlaps).

export const PX_PER_UNIT = 8;
export const LANE_GAP = 44;
export const TOP = 36;
export const BOTTOM = 16;
export const LEFT = 12;
export const RIGHT = 24;
// Labels closer than this to the right edge are anchored at their end instead.
const EDGE_ROOM = 220;
const SVG_NS = "http://www.w3.org/2000/svg";

const PROTOCOL_NAMES = {
  bully: "Bully",
  ring: "Ring",
  raft: "Raft",
  "raft-amnesia": "Raft with amnesia bug",
};

export const laneY = (node) => TOP + (node - 1) * LANE_GAP + LANE_GAP / 2;
export const timeX = (t) => LEFT + t * PX_PER_UNIT;
export const svgWidth = (maxTime) => LEFT + maxTime * PX_PER_UNIT + RIGHT;
export const svgHeight = (n) => TOP + n * LANE_GAP + BOTTOM;
export const isHeartbeat = (m) => m.heartbeat ?? /heartbeat|append/i.test(String(m.kind ?? ""));

export function svgEl(tag, attrs = {}, text) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value !== undefined && value !== null) node.setAttribute(key, String(value));
  }
  if (text !== undefined) node.textContent = text;
  return node;
}

export const layer = (cls) => svgEl("g", { class: cls });

export const line = (x1, y1, x2, y2, cls, extra = {}) =>
  svgEl("line", { x1, y1, x2, y2, class: cls, ...extra });

export const rect = (x, y, width, height, cls) =>
  svgEl("rect", { x, y, width: Math.max(width, 0), height: Math.max(height, 0), class: cls });

// Text that flips to end-anchoring near the right edge so it never gets clipped.
export function label(x, y, str, cls, totalWidth) {
  const nearEdge = x > totalWidth - EDGE_ROOM;
  return svgEl("text", {
    x: nearEdge ? x - 4 : x + 4,
    y,
    class: cls,
    "text-anchor": nearEdge ? "end" : "start",
  }, str);
}

export function arrowMarker(id, cls) {
  const marker = svgEl("marker", {
    id, viewBox: "0 0 10 10", refX: 9, refY: 5,
    markerWidth: 8, markerHeight: 8, markerUnits: "userSpaceOnUse", orient: "auto",
  });
  marker.append(svgEl("path", { d: "M0,0 L10,5 L0,10 z", class: cls }));
  return marker;
}

export function lostCross(x, y) {
  const g = layer("msg-x-group");
  g.append(line(x - 3, y - 3, x + 3, y + 3, "msg-x"), line(x - 3, y + 3, x + 3, y - 3, "msg-x"));
  return g;
}

// Up/down segments per node, from crash/recover trace entries.
export function laneSegments(trace, n, maxTime) {
  const state = new Map();
  for (let node = 1; node <= n; node += 1) state.set(node, { up: true, since: 0 });
  const segments = [];
  for (const entry of trace) {
    if (entry.type !== "crash" && entry.type !== "recover") continue;
    const current = state.get(entry.node);
    const goingDown = entry.type === "crash";
    if (!current || current.up !== goingDown) continue; // ignore repeated crash / recover
    segments.push({ node: entry.node, up: current.up, from: current.since, to: entry.time });
    state.set(entry.node, { up: !goingDown, since: entry.time });
  }
  for (const [node, current] of state) {
    segments.push({ node, up: current.up, from: current.since, to: Math.max(maxTime, current.since) });
  }
  return segments;
}

// Partition intervals: from a partition entry until the next partition/heal or maxTime.
export function partitionIntervals(trace, maxTime) {
  const intervals = [];
  let open = null;
  for (const entry of trace) {
    if (entry.type !== "partition" && entry.type !== "heal") continue;
    if (open) intervals.push({ ...open, to: entry.time });
    open = entry.type === "partition" ? { groups: entry.groups ?? [], from: entry.time } : null;
  }
  if (open) intervals.push({ ...open, to: Math.max(maxTime, open.from) });
  return intervals;
}

const groupIndexOf = (groups, node) => groups.findIndex((g) => g.includes(node));

// Consecutive lanes sharing a group, so each run becomes one background rect.
export function groupRuns(groups, n) {
  const runs = [];
  for (let node = 1; node <= n; node += 1) {
    const index = groupIndexOf(groups, node);
    const cls = index >= 0 ? `group-${index % 4}` : "group-alone";
    const last = runs[runs.length - 1];
    if (last && index >= 0 && last.index === index && last.lastNode === node - 1) {
      runs[runs.length - 1] = { ...last, lastNode: node };
    } else {
      runs.push({ index, cls, firstNode: node, lastNode: node });
    }
  }
  return runs;
}

export function partitionText(groups, n) {
  const parts = groups.map((g) => `{${g.join(",")}}`);
  for (let node = 1; node <= n; node += 1) {
    if (groupIndexOf(groups, node) < 0) parts.push(`{${node}}`);
  }
  return `partition ${parts.join(" | ")}`;
}

// Intervals with >= 2 live leaders holding different (non-null) terms.
export function staleOverlaps(leaders) {
  const termed = leaders.filter((l) => l.term !== null && l.term !== undefined && l.to > l.from);
  const points = [...new Set(termed.flatMap((l) => [l.from, l.to]))].sort((a, b) => a - b);
  const intervals = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const [from, to] = [points[i], points[i + 1]];
    const terms = new Set(termed.filter((l) => l.from <= from && l.to > from).map((l) => l.term));
    if (terms.size < 2) continue;
    const last = intervals[intervals.length - 1];
    if (last && last.to === from) intervals[intervals.length - 1] = { ...last, to };
    else intervals.push({ from, to });
  }
  return intervals;
}

const sameTerm = (a, b) => (a ?? null) === (b ?? null);

// The parts of one leader's band during which another leader of the same term is alive.
export function failureSpans(leader, violations) {
  const spans = [];
  for (const v of violations) {
    const involved = v.nodes.includes(leader.node) && sameTerm(v.term, leader.term) &&
      leader.from <= v.time && v.time < leader.to;
    if (!involved) continue;
    const last = spans[spans.length - 1];
    if (last && v.time <= last.to) last.to = Math.max(last.to, v.until);
    else spans.push({ from: v.time, to: v.until });
  }
  return spans;
}

export const violationText = (v) =>
  `TWO LEADERS: ${v.nodes.map((id) => `n${id}`).join(" + ")}` +
  (v.term !== null && v.term !== undefined ? ` (term ${v.term})` : "");

export function messageTitle(m) {
  const kind = String(m.kind ?? "message").toUpperCase();
  const term = m.term !== null && m.term !== undefined ? ` (term ${m.term})` : "";
  const end = m.outcome === "lost" ? `lost at t=${m.time}` : `delivered at t=${m.time}`;
  return `n${m.from} → n${m.to} ${kind}${term}, sent t=${m.sentAt}, ${end}`;
}

export function describeRun(result, violations) {
  const { protocol, n, seed } = result.config;
  const name = PROTOCOL_NAMES[protocol] ?? String(protocol);
  const leaders = result.leaders ?? [];
  const distinct = new Set(leaders.map((l) => l.node)).size;
  const first = violations[0];
  const verdict = first
    ? `Failure: two leaders ${first.nodes.map((id) => `n${id}`).join(" and ")} at the same time` +
      (first.term !== null && first.term !== undefined ? ` in term ${first.term}` : "") +
      (violations.length > 1 ? ` (${violations.length} violations in total).` : ".")
    : "No two leaders in the same term.";
  return {
    title: `Space-time diagram: ${name}, ${n} nodes, seed ${seed}`,
    desc: `${name} with ${n} nodes. ${leaders.length} leader periods held by ${distinct} ` +
      `distinct nodes. ${verdict}`,
  };
}
