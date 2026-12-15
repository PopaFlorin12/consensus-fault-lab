import { createRng } from "./prng.js";
import { createQueue } from "./queue.js";
import { overlapTime } from "./invariants.js";
import bully from "./protocols/bully.js";
import ring from "./protocols/ring.js";
import raft from "./protocols/raft.js";
import raftAmnesia from "./protocols/raft-amnesia.js";

const PROTOCOLS = { bully, ring, raft, "raft-amnesia": raftAmnesia };
const DEFAULTS = { faults: [], jitter: 0, maxTime: 200, detect: null };

export function simulate(input) {
  const config = { ...DEFAULTS, ...input, faults: input.faults ?? [], detect: input.detect ?? null };
  const protocol = PROTOCOLS[config.protocol];
  if (!protocol) throw new Error(`Unknown protocol: ${config.protocol}`);
  return createWorld(config, protocol).run();
}

function createWorld(config, protocol) {
  const { n, seed, jitter, maxTime, detect } = config;
  const root = createRng(seed);
  const network = root.fork("network");
  const queue = createQueue();
  const trace = [];
  const leaders = [];
  const nodes = {};
  for (let id = 1; id <= n; id++) {
    nodes[id] = { id, alive: true, state: {}, timers: new Map(), known: null, lead: null, rng: root.fork(`node-${id}`) };
  }
  let groupOf = null;
  let now = 0;
  let nextToken = 0;
  let messages = 0;
  let heartbeats = 0;
  let stableSince = null;

  function call(node, hook, arg) {
    if (protocol[hook]) protocol[hook](makeCtx(node), arg);
  }

  function makeCtx(node) {
    return {
      id: node.id, n, now, jitter, heartbeats: detect === null, state: node.state,
      send: (to, kind, payload, opts) => send(node.id, to, kind, payload, opts),
      broadcast(kind, payload, opts) {
        for (let to = 1; to <= n; to++) if (to !== node.id) send(node.id, to, kind, payload, opts);
      },
      setTimer: (name, delay) => setTimer(node, name, now + delay),
      clearTimer: (name) => node.timers.delete(name),
      becomeLeader: (term = null) => becomeLeader(node, term),
      stepDown: (term = null) => stepDown(node, term),
      follow: (leaderId) => { node.known = leaderId; },
      randomInt: (lo, hi) => node.rng.nextInt(lo, hi),
    };
  }

  function send(from, to, kind, payload = {}, opts = {}) {
    const msg = { from, to, kind, term: payload?.term ?? null, payload, sentAt: now, heartbeat: Boolean(opts.heartbeat) };
    queue.push(now + 1 + network.nextInt(0, jitter), { type: "deliver", msg });
  }

  function setTimer(node, name, time) {
    const token = nextToken++;
    node.timers.set(name, token);
    queue.push(time, { type: "timer", node: node.id, name, token });
  }

  // Checked on arrival: a message in flight when a partition starts, or sent to a crashed node, is lost.
  function reachable(from, to) {
    return nodes[to].alive && (groupOf === null || groupOf[from] === groupOf[to]);
  }

  function deliver(msg) {
    const ok = reachable(msg.from, msg.to);
    const { from, to, kind, term, sentAt, heartbeat } = msg;
    trace.push({ type: "message", from, to, kind, term, sentAt, time: now, outcome: ok ? "delivered" : "lost", heartbeat });
    if (heartbeat) heartbeats++;
    else messages++;
    if (ok) call(nodes[to], "onMessage", msg);
    else if (nodes[from].alive) call(nodes[from], "onLost", msg);
  }

  function fireTimer(event) {
    const node = nodes[event.node];
    if (!node.alive || node.timers.get(event.name) !== event.token) return;
    node.timers.delete(event.name);
    call(node, "onTimer", event.name);
  }

  function becomeLeader(node, term) {
    node.known = node.id;
    if (node.lead && node.lead.term === term) return;
    closeLead(node);
    node.lead = { node: node.id, term, from: now, to: maxTime };
    leaders.push(node.lead);
    trace.push({ type: "leader", node: node.id, term, time: now });
  }

  function stepDown(node, term) {
    if (!node.lead) return;
    closeLead(node);
    node.known = null;
    trace.push({ type: "stepdown", node: node.id, term, time: now });
  }

  function closeLead(node) {
    if (node.lead) node.lead.to = now;
    node.lead = null;
  }

  function applyFault(fault) {
    const node = nodes[fault.node];
    if (fault.type === "crash" && node?.alive) {
      node.alive = false;
      node.timers.clear();
      closeLead(node);
      trace.push({ type: "crash", node: node.id, time: now });
    } else if (fault.type === "recover" && node && !node.alive) {
      node.alive = true;
      node.known = null;
      trace.push({ type: "recover", node: node.id, time: now });
      call(node, "onRecover");
    } else if (fault.type === "partition") {
      groupOf = groupMap(fault.groups, n);
      trace.push({ type: "partition", groups: fault.groups, time: now });
    } else if (fault.type === "heal") {
      groupOf = null;
      trace.push({ type: "heal", time: now });
    }
  }

  function handle(event) {
    if (event.type === "deliver") deliver(event.msg);
    else if (event.type === "timer") fireTimer(event);
    else applyFault(event.fault);
  }

  // Stable = exactly one live leader and every live node knows it.
  function observe() {
    const alive = Object.values(nodes).filter((node) => node.alive);
    const leading = alive.filter((node) => node.lead);
    const stable = leading.length === 1 && alive.every((node) => node.known === leading[0].id);
    if (!stable) stableSince = null;
    else if (stableSince === null) stableSince = now;
  }

  function run() {
    for (const fault of config.faults) queue.push(fault.time, { type: "fault", fault });
    if (detect) setTimer(nodes[detect.node], "detect", detect.time);
    for (let id = 1; id <= n; id++) if (protocol.init) protocol.init(makeCtx(nodes[id]));
    while (queue.size > 0 && queue.peekTime() < maxTime) {
      const time = queue.peekTime();
      if (time !== now) {
        observe();
        now = time;
      }
      handle(queue.pop());
    }
    observe();
    return finish();
  }

  function finish() {
    const closed = leaders.filter((l) => l.to > l.from).map((l) => ({ ...l }));
    const faultTimes = config.faults.map((f) => f.time).filter((t) => t < maxTime);
    const reference = Math.max(0, ...faultTimes, detect ? detect.time : 0);
    const convergenceTime = stableSince === null ? null : Math.max(0, stableSince - reference);
    return {
      config,
      trace,
      leaders: closed,
      metrics: { messages, heartbeats, convergenceTime, overlapTime: overlapTime(closed) },
    };
  }

  return { run };
}

// Nodes missing from every group are isolated on their own.
function groupMap(groups, n) {
  const map = {};
  groups.forEach((group, index) => group.forEach((id) => { map[id] = index; }));
  for (let id = 1; id <= n; id++) if (!(id in map)) map[id] = groups.length + id;
  return map;
}
