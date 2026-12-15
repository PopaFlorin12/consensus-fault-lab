// Pure helpers that turn a simulation result into plain-English text for the timeline.
// No DOM here, so the same code runs in the browser and in Node tests.

const HEARTBEAT_KIND = /heartbeat|append/i;

export function isHeartbeat(entry) {
  if (!entry || entry.type !== "message") return false;
  return entry.heartbeat ?? HEARTBEAT_KIND.test(String(entry.kind ?? ""));
}

function visibleEvents(result) {
  const trace = (result && result.trace) || [];
  return trace.filter((entry) => !isHeartbeat(entry));
}

export function eventTimes(result) {
  const maxTime = (result && result.config && result.config.maxTime) || 0;
  const times = new Set([0, maxTime]);
  for (const entry of visibleEvents(result)) {
    if (entry.type === "message" && Number.isFinite(entry.sentAt)) times.add(entry.sentAt);
    if (Number.isFinite(entry.time)) times.add(entry.time);
  }
  return [...times].sort((a, b) => a - b);
}

const nodeName = (id) => `n${id}`;
const termSuffix = (term) => (term === null || term === undefined ? "" : ` (term ${term})`);
const kindName = (kind) => String(kind ?? "").toUpperCase();

function formatGroups(groups, n) {
  const listed = new Set(groups.flat());
  const alone = [];
  for (let id = 1; id <= n; id += 1) {
    if (!listed.has(id)) alone.push([id]);
  }
  return [...groups, ...alone].map((group) => `{${group.join(",")}}`).join(" | ");
}

function messageSentences(entry, t) {
  const kind = kindName(entry.kind);
  const from = nodeName(entry.from);
  const to = nodeName(entry.to);
  const term = termSuffix(entry.term);
  const lines = [];
  if (entry.sentAt === t) lines.push(`${from} sends ${kind} to ${to}${term}`);
  if (entry.time === t) {
    lines.push(entry.outcome === "lost"
      ? `${kind} from ${from} to ${to} is lost${term}`
      : `${to} receives ${kind} from ${from}${term}`);
  }
  return lines;
}

function eventSentence(entry, n) {
  switch (entry.type) {
    case "crash": return `${nodeName(entry.node)} crashes`;
    case "recover": return `${nodeName(entry.node)} recovers`;
    case "partition": return `Network splits: ${formatGroups(entry.groups || [], n)}`;
    case "heal": return "Network heals";
    case "leader": return `${nodeName(entry.node)} becomes leader${termSuffix(entry.term)}`;
    case "stepdown": return `${nodeName(entry.node)} steps down${termSuffix(entry.term)}`;
    default: return null;
  }
}

export function eventsAt(result, t) {
  const n = (result && result.config && result.config.n) || 0;
  const sentences = [];
  for (const entry of visibleEvents(result)) {
    if (entry.type === "message") {
      sentences.push(...messageSentences(entry, t));
    } else if (entry.time === t) {
      const sentence = eventSentence(entry, n);
      if (sentence) sentences.push(sentence);
    }
  }
  return sentences;
}

export function leadersAt(result, t) {
  const leaders = (result && result.leaders) || [];
  return leaders
    .filter((leader) => leader.from <= t && t < leader.to)
    .map((leader) => ({ node: leader.node, term: leader.term }));
}

export function nextTime(times, t) {
  if (!times.length) return t;
  const found = times.find((time) => time > t);
  return found === undefined ? times[times.length - 1] : found;
}

export function prevTime(times, t) {
  if (!times.length) return t;
  for (let i = times.length - 1; i >= 0; i -= 1) {
    if (times[i] < t) return times[i];
  }
  return times[0];
}

export function formatLeaders(leaders) {
  if (!leaders.length) return "Leaders alive: none";
  const names = leaders.map((leader) => `${nodeName(leader.node)}${termSuffix(leader.term)}`);
  return `Leaders alive: ${names.join(", ")}`;
}
