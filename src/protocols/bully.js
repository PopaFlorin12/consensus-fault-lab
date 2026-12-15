// Fixed synchronous-model timeout: deliberately not scaled with jitter.
const TIMEOUT = 3;
const HEARTBEAT_EVERY = 2;

function init(ctx) {
  const st = ctx.state;
  Object.assign(st, { leader: ctx.n, isLeader: false, electing: false, gotOk: false });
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

// Timer names are replaced on re-arm, so a firing check always belongs to the current round.
function startElection(ctx) {
  const st = ctx.state;
  if (st.electing) return;
  st.electing = true;
  st.gotOk = false;
  if (ctx.id === ctx.n) return claimLeadership(ctx);
  for (let to = ctx.id + 1; to <= ctx.n; to++) ctx.send(to, "ELECTION");
  ctx.setTimer("check-ok", TIMEOUT);
  ctx.setTimer("check-leader", 3 * TIMEOUT);
}

function stopElecting(ctx) {
  ctx.state.electing = false;
  ctx.clearTimer("check-ok");
  ctx.clearTimer("check-leader");
}

function claimLeadership(ctx) {
  const st = ctx.state;
  const wasLeader = st.isLeader;
  stopElecting(ctx);
  st.isLeader = true;
  st.leader = ctx.id;
  ctx.clearTimer("suspect");
  ctx.becomeLeader(null);
  for (let to = 1; to < ctx.id; to++) ctx.send(to, "COORDINATOR");
  if (ctx.heartbeats && !wasLeader) ctx.setTimer("heartbeat", HEARTBEAT_EVERY);
}

function followLeader(ctx, leader) {
  stopElecting(ctx);
  ctx.state.leader = leader;
  ctx.follow(leader);
  armSuspect(ctx);
}

function stepDownTo(ctx, leader) {
  ctx.state.isLeader = false;
  ctx.clearTimer("heartbeat");
  ctx.stepDown(null);
  followLeader(ctx, leader);
}

// A claim from a lower id is bullied instead of followed (e.g. a recovered node hearing a lower leader's heartbeat).
function onClaim(ctx, from) {
  if (ctx.state.isLeader) {
    if (from > ctx.id) stepDownTo(ctx, from);
  } else if (from < ctx.id) {
    startElection(ctx);
  } else {
    followLeader(ctx, from);
  }
}

function onMessage(ctx, msg) {
  const st = ctx.state;
  if (!st.isLeader && msg.from === st.leader) armSuspect(ctx);
  if (msg.kind === "ELECTION") {
    ctx.send(msg.from, "OK");
    startElection(ctx);
  } else if (msg.kind === "OK") {
    st.gotOk = true;
  } else {
    onClaim(ctx, msg.from);
  }
}

function onTimer(ctx, name) {
  const st = ctx.state;
  if (name === "detect" || name === "suspect") startElection(ctx);
  else if (name === "check-ok" && st.electing && !st.gotOk) claimLeadership(ctx);
  else if (name === "check-leader" && st.electing) {
    st.electing = false;
    startElection(ctx);
  } else if (name === "heartbeat" && st.isLeader) sendHeartbeats(ctx);
}

function onRecover(ctx) {
  Object.assign(ctx.state, { isLeader: false, electing: false, gotOk: false });
  startElection(ctx);
}

export default { init, onMessage, onTimer, onRecover };
