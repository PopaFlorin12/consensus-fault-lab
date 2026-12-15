// Fixed synchronous-model timeout: deliberately not scaled with jitter.
const TIMEOUT = 3;
const HEARTBEAT_EVERY = 2;
// The loss is reported one delivery delay after sending, so the skip waits the rest of TIMEOUT.
const SKIP_DELAY = TIMEOUT - 1;

function init(ctx) {
  const st = ctx.state;
  Object.assign(st, { leader: ctx.n, isLeader: false, electing: false, skipCount: 0, skips: {} });
  ctx.follow(ctx.n);
  if (ctx.id !== ctx.n) return armSuspect(ctx);
  st.isLeader = true;
  ctx.becomeLeader(null);
  if (ctx.heartbeats) sendHeartbeats(ctx);
}

function armSuspect(ctx) {
  if (ctx.heartbeats) ctx.setTimer("suspect", 4 + ctx.jitter);
}

function sendHeartbeats(ctx) {
  ctx.broadcast("HEARTBEAT", {}, { heartbeat: true });
  ctx.setTimer("heartbeat", HEARTBEAT_EVERY);
}

function successor(ctx, step) {
  return ((ctx.id - 1 + step) % ctx.n) + 1;
}

function forward(ctx, kind, payload, step = 1) {
  ctx.send(successor(ctx, step), kind, payload);
}

// Timer names are replaced on re-arm, so check-leader always belongs to the latest election.
function startElection(ctx) {
  ctx.state.electing = true;
  forward(ctx, "ELECTION", { ids: [ctx.id] });
  ctx.setTimer("check-leader", 2 * ctx.n * TIMEOUT);
}

function claimLeadership(ctx) {
  const st = ctx.state;
  const wasLeader = st.isLeader;
  st.isLeader = true;
  ctx.clearTimer("suspect");
  ctx.becomeLeader(null);
  if (ctx.heartbeats && !wasLeader) ctx.setTimer("heartbeat", HEARTBEAT_EVERY);
}

function accept(ctx, leader) {
  const st = ctx.state;
  st.electing = false;
  st.leader = leader;
  if (leader === ctx.id) return claimLeadership(ctx);
  if (st.isLeader) {
    st.isLeader = false;
    ctx.clearTimer("heartbeat");
    ctx.stepDown(null);
  }
  ctx.follow(leader);
  armSuspect(ctx);
}

function onElection(ctx, { ids }) {
  if (!ids.includes(ctx.id)) return forward(ctx, "ELECTION", { ids: [...ids, ctx.id] });
  const leader = Math.max(...ids);
  accept(ctx, leader);
  forward(ctx, "COORDINATOR", { leader, visited: [ctx.id] });
}

function onCoordinator(ctx, { leader, visited }) {
  if (visited.includes(ctx.id)) return;
  accept(ctx, leader);
  forward(ctx, "COORDINATOR", { leader, visited: [...visited, ctx.id] });
}

function onMessage(ctx, msg) {
  const st = ctx.state;
  if (!st.isLeader && msg.from === st.leader) armSuspect(ctx);
  if (msg.kind === "ELECTION") onElection(ctx, msg.payload);
  else if (msg.kind === "COORDINATOR") onCoordinator(ctx, msg.payload);
  else if (!(st.isLeader && msg.from < ctx.id)) accept(ctx, msg.from);
}

function onLost(ctx, msg) {
  if (msg.kind !== "ELECTION" && msg.kind !== "COORDINATOR") return;
  const st = ctx.state;
  const name = `skip-${++st.skipCount}`;
  const step = (((msg.to - ctx.id) % ctx.n) + ctx.n) % ctx.n;
  st.skips[name] = { kind: msg.kind, payload: msg.payload, step };
  ctx.setTimer(name, SKIP_DELAY);
}

function skip(ctx, { kind, payload, step }) {
  if (kind === "COORDINATOR" && successor(ctx, step) === ctx.state.leader) return startElection(ctx);
  forward(ctx, kind, payload, step + 1);
}

function onTimer(ctx, name) {
  const st = ctx.state;
  if (name === "detect" || name === "suspect") startElection(ctx);
  else if (name === "check-leader" && st.electing) startElection(ctx);
  else if (name === "heartbeat" && st.isLeader) sendHeartbeats(ctx);
  else if (name in st.skips) {
    const pending = st.skips[name];
    delete st.skips[name];
    skip(ctx, pending);
  }
}

function onRecover(ctx) {
  Object.assign(ctx.state, { isLeader: false, electing: false, skips: {} });
  startElection(ctx);
}

export default { init, onMessage, onTimer, onRecover, onLost };
