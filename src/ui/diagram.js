// Space-time diagram: one lane per node, time on x, messages as oblique arrows.
// Colours come only from CSS classes (diagram.css) so light/dark themes both work.

import {
  LANE_GAP, TOP, BOTTOM, laneY, timeX, svgWidth, svgHeight, isHeartbeat,
  svgEl, layer, line, rect, label, arrowMarker, lostCross,
  laneSegments, partitionIntervals, groupRuns, partitionText,
  staleOverlaps, failureSpans, violationText, messageTitle, describeRun,
} from "./diagram-parts.js";

const STALE_TEXT = "old leader, no majority (overlap, not a failure)";
let diagramCount = 0;

const withTitle = (el, text) => {
  el.append(svgEl("title", {}, text));
  return el;
};

function stripePattern(id, bgClass, lineClass, size, angle) {
  const pattern = svgEl("pattern", {
    id, width: size, height: size, patternUnits: "userSpaceOnUse",
    patternTransform: `rotate(${angle})`,
  });
  pattern.append(rect(0, 0, size, size, bgClass), line(0, 0, 0, size, lineClass));
  return pattern;
}

function drawDefs(ctx) {
  const defs = svgEl("defs");
  defs.append(
    arrowMarker(ctx.ids.arrow, "arrow-head"),
    arrowMarker(ctx.ids.arrowHb, "arrow-head heartbeat"),
    stripePattern(ctx.ids.hatch, "hatch-bg", "hatch-line", 6, 45),
    stripePattern(ctx.ids.stripes, "stale-bg", "stale-line", 10, -45),
  );
  return defs;
}

function drawAxis(ctx) {
  const g = layer("axis");
  const step = ctx.maxTime > 120 ? 20 : 10;
  for (let t = 0; t <= ctx.maxTime; t += step) {
    const x = timeX(t);
    g.append(
      line(x, TOP - 8, x, ctx.height - BOTTOM, "grid"),
      svgEl("text", { x, y: 12, class: "tick-label", "text-anchor": "middle" }, String(t)),
    );
  }
  return g;
}

function drawPartitions(ctx) {
  const g = layer("partitions");
  for (const part of partitionIntervals(ctx.trace, ctx.maxTime)) {
    const x = timeX(part.from);
    const width = timeX(part.to) - x;
    for (const run of groupRuns(part.groups, ctx.n)) {
      const y = laneY(run.firstNode) - LANE_GAP / 2;
      const height = (run.lastNode - run.firstNode + 1) * LANE_GAP;
      g.append(rect(x, y, width, height, `partition ${run.cls}`));
    }
    const text = partitionText(part.groups, ctx.n);
    g.append(withTitle(label(x, ctx.height - 4, text, "partition-label", ctx.width), text));
  }
  return g;
}

function drawStale(ctx) {
  const g = layer("stale-overlaps");
  for (const overlap of staleOverlaps(ctx.leaders)) {
    const x = timeX(overlap.from);
    const area = rect(x, TOP, timeX(overlap.to) - x, ctx.height - TOP - BOTTOM, "stale");
    area.setAttribute("fill", `url(#${ctx.ids.stripes})`);
    g.append(
      withTitle(area, `${STALE_TEXT}, t=${overlap.from}–${overlap.to}`),
      label(x, TOP - 3, STALE_TEXT, "stale-label", ctx.width),
    );
  }
  return g;
}

function drawLanes(ctx) {
  const g = layer("lanes");
  for (const seg of laneSegments(ctx.trace, ctx.n, ctx.maxTime)) {
    const y = laneY(seg.node);
    const cls = seg.up ? "lane up" : "lane down";
    const state = seg.up ? "up" : "crashed";
    g.append(withTitle(line(timeX(seg.from), y, timeX(seg.to), y, cls),
      `n${seg.node} ${state}, t=${seg.from}–${seg.to}`));
  }
  for (let node = 1; node <= ctx.n; node += 1) {
    g.append(svgEl("text", { x: timeX(0) + 2, y: laneY(node) - 10, class: "lane-label" }, `n${node}`));
  }
  return g;
}

// The label goes in the first plain part of the band that has room for it.
function bandLabel(leader, spans, y) {
  const name = leader.term === null || leader.term === undefined ? "leader" : `T${leader.term}`;
  const room = 8 + 6 * name.length;
  const starts = [leader.from, ...spans.map((span) => span.to)];
  const ends = [...spans.map((span) => span.from), leader.to];
  const slot = starts.findIndex((from, i) => timeX(ends[i]) - timeX(from) >= room);
  return slot < 0 ? null : svgEl("text", { x: timeX(starts[slot]) + 3, y: y + 4, class: "band-label" }, name);
}

function drawBands(ctx) {
  const g = layer("bands");
  for (const leader of ctx.leaders) {
    const y = laneY(leader.node);
    const spans = failureSpans(leader, ctx.violations);
    const bar = (from, to, cls) => rect(timeX(from), y - 6, timeX(to) - timeX(from), 12, cls);
    const group = svgEl("g", { class: "band-group" });
    group.append(bar(leader.from, leader.to, "band"));
    for (const span of spans) {
      const failed = bar(span.from, span.to, "band violation");
      failed.setAttribute("fill", `url(#${ctx.ids.hatch})`);
      group.append(bar(span.from, span.to, "band-cut"), failed);
    }
    const text = bandLabel(leader, spans, y);
    if (text) group.append(text);
    const title = `n${leader.node} leader${leader.term == null ? "" : ` (term ${leader.term})`}, ` +
      `t=${leader.from}–${leader.to}` + spans.map((s) => `, two leaders t=${s.from}–${s.to}`).join("");
    g.append(withTitle(group, title));
  }
  return g;
}

function drawMessage(ctx, m) {
  const heartbeat = isHeartbeat(m);
  const lost = m.outcome === "lost";
  const cls = ["msg", heartbeat && "heartbeat", lost && "lost"].filter(Boolean).join(" ");
  const g = svgEl("g", { class: cls });
  const [x1, y1, x2, y2] = [timeX(m.sentAt), laneY(m.from), timeX(m.time), laneY(m.to)];
  const marker = heartbeat ? ctx.ids.arrowHb : ctx.ids.arrow;
  g.append(line(x1, y1, x2, y2, "msg-line", lost ? {} : { "marker-end": `url(#${marker})` }));
  if (lost) g.append(lostCross(x2, y2));
  return withTitle(g, messageTitle(m));
}

function drawMessages(ctx) {
  const g = layer("messages");
  const messages = ctx.trace.filter((e) => e.type === "message");
  // Heartbeats first so election messages stay on top.
  const ordered = [...messages.filter(isHeartbeat), ...messages.filter((m) => !isHeartbeat(m))];
  for (const m of ordered) g.append(drawMessage(ctx, m));
  return g;
}

function drawViolations(ctx) {
  const g = layer("violations");
  for (const v of ctx.violations) {
    const x = timeX(v.time);
    const top = laneY(Math.min(...v.nodes)) - LANE_GAP / 2 + 2;
    const bottom = laneY(Math.max(...v.nodes)) + LANE_GAP / 2 - 2;
    const text = `${violationText(v)}, t=${v.time}–${v.until}`;
    g.append(
      withTitle(line(x, top, x, bottom, "violation-line"), text),
      label(x, top + 9, text, "violation-label", ctx.width),
    );
  }
  return g;
}

function drawCursor(ctx) {
  const g = layer("cursor");
  const mark = line(0, TOP - 14, 0, ctx.height - BOTTOM, "cursor-line");
  const text = svgEl("text", { y: 25, class: "cursor-label" });
  g.append(mark, text);
  const setCursor = (t) => {
    if (t === null || t === undefined || !Number.isFinite(t)) {
      g.setAttribute("visibility", "hidden");
      return;
    }
    const x = timeX(t);
    const nearEdge = x > ctx.width - 60;
    mark.setAttribute("x1", x);
    mark.setAttribute("x2", x);
    text.setAttribute("x", nearEdge ? x - 4 : x + 4);
    text.setAttribute("text-anchor", nearEdge ? "end" : "start");
    text.textContent = `t=${t}`;
    g.removeAttribute("visibility");
  };
  return { g, setCursor };
}

function lastTime(result) {
  const times = (result.trace ?? []).map((e) => e.time).filter(Number.isFinite);
  const ends = (result.leaders ?? []).map((l) => l.to).filter(Number.isFinite);
  return Math.max(result.config.maxTime ?? 0, ...times, ...ends);
}

export function renderDiagram(container, result, violations, { cursor = null } = {}) {
  const id = `diagram-${(diagramCount += 1)}`;
  const n = result.config.n;
  const maxTime = lastTime(result);
  const ctx = {
    n, maxTime, violations: violations ?? [],
    trace: result.trace ?? [], leaders: result.leaders ?? [],
    width: svgWidth(maxTime), height: svgHeight(n),
    ids: {
      arrow: `${id}-arrow`, arrowHb: `${id}-arrow-hb`,
      hatch: `${id}-hatch`, stripes: `${id}-stripes`,
    },
  };
  const { title, desc } = describeRun(result, ctx.violations);
  const svg = svgEl("svg", {
    class: "diagram", role: "img", width: ctx.width, height: ctx.height,
    viewBox: `0 0 ${ctx.width} ${ctx.height}`,
    "aria-labelledby": `${id}-title ${id}-desc`,
  });
  const cursorLayer = drawCursor(ctx);
  svg.append(
    svgEl("title", { id: `${id}-title` }, title),
    svgEl("desc", { id: `${id}-desc` }, desc),
    drawDefs(ctx), drawPartitions(ctx), drawStale(ctx), drawAxis(ctx), drawLanes(ctx),
    drawBands(ctx), drawMessages(ctx), drawViolations(ctx), cursorLayer.g,
  );
  cursorLayer.setCursor(cursor);
  container.classList.add("diagram-scroll");
  container.replaceChildren(svg);
  return { setCursor: cursorLayer.setCursor };
}
