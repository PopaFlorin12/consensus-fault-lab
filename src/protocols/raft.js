// Raft leader election only (no log). currentTerm and votedFor live in ctx.state,
// which survives crashes, so a node never votes twice in the same term.

const HEARTBEAT_EVERY = 2;

function majority(n) {
  return Math.floor(n / 2) + 1;
}

function armElection(ctx) {
  const { jitter } = ctx;
  ctx.setTimer("election", ctx.randomInt(6 + 2 * jitter, 12 + 4 * jitter));
}

function armRetry(ctx) {
  ctx.setTimer("retry", 2 + 2 * ctx.jitter);
}

function becomeFollower(ctx) {
  const s = ctx.state;
  if (s.role === "leader") ctx.stepDown(s.currentTerm);
  s.role = "follower";
  s.votes = [];
  ctx.clearTimer("heartbeat");
  ctx.clearTimer("retry");
  armElection(ctx);
}

function adoptNewerTerm(ctx, term) {
  const s = ctx.state;
  if (typeof term !== "number" || term <= s.currentTerm) return;
  s.currentTerm = term;
  s.votedFor = null;
  becomeFollower(ctx);
}

function sendHeartbeats(ctx) {
  ctx.broadcast("AppendEntries", { term: ctx.state.currentTerm }, { heartbeat: true });
  ctx.setTimer("heartbeat", HEARTBEAT_EVERY);
}

function becomeLeaderNow(ctx) {
  const s = ctx.state;
  s.role = "leader";
  ctx.becomeLeader(s.currentTerm);
  ctx.clearTimer("election");
  ctx.clearTimer("retry");
  sendHeartbeats(ctx);
}

function checkMajority(ctx) {
  if (ctx.state.votes.length >= majority(ctx.n)) becomeLeaderNow(ctx);
}

function startElection(ctx) {
  const s = ctx.state;
  s.currentTerm += 1;
  s.role = "candidate";
  s.votedFor = ctx.id;
  s.votes = [ctx.id];
  armElection(ctx);
  ctx.broadcast("RequestVote", { term: s.currentTerm });
  armRetry(ctx);
  checkMajority(ctx);
}

function resendVoteRequests(ctx) {
  const s = ctx.state;
  if (s.role !== "candidate") return;
  for (let to = 1; to <= ctx.n; to++) {
    if (to !== ctx.id && !s.votes.includes(to)) ctx.send(to, "RequestVote", { term: s.currentTerm });
  }
  armRetry(ctx);
}

function onRequestVote(ctx, msg) {
  const s = ctx.state;
  const candidate = msg.from;
  const granted = msg.payload.term === s.currentTerm && (s.votedFor === null || s.votedFor === candidate);
  if (granted) {
    s.votedFor = candidate;
    armElection(ctx);
  }
  ctx.send(candidate, "Vote", { term: s.currentTerm, granted });
}

// Only votes for the current candidacy count: a reply from an older term, or one that
// arrives after this node stepped back to follower in the same term, is ignored.
function onVote(ctx, msg) {
  const s = ctx.state;
  if (s.role !== "candidate" || msg.payload.term !== s.currentTerm || !msg.payload.granted) return;
  if (s.votes.includes(msg.from)) return;
  s.votes.push(msg.from);
  checkMajority(ctx);
}

function onAppendEntries(ctx, msg) {
  const s = ctx.state;
  if (msg.payload.term < s.currentTerm) {
    ctx.send(msg.from, "AppendReply", { term: s.currentTerm }, { heartbeat: true });
    return;
  }
  // Two leaders in one term cannot happen in correct Raft; if a buggy variant gets there,
  // leave both in place so the invariant checker sees the violation instead of hiding it.
  if (s.role === "leader") return;
  becomeFollower(ctx);
  ctx.follow(msg.from);
}

const HANDLERS = {
  RequestVote: onRequestVote,
  Vote: onVote,
  AppendEntries: onAppendEntries,
};

export default {
  init(ctx) {
    const s = ctx.state;
    s.currentTerm = 0;
    s.votedFor = null;
    s.role = "follower";
    s.votes = [];
    armElection(ctx);
  },

  onMessage(ctx, msg) {
    adoptNewerTerm(ctx, msg.payload?.term);
    const handler = HANDLERS[msg.kind];
    if (handler) handler(ctx, msg);
  },

  onTimer(ctx, name) {
    const s = ctx.state;
    if (name === "election" && s.role !== "leader") startElection(ctx);
    else if (name === "retry") resendVoteRequests(ctx);
    else if (name === "heartbeat" && s.role === "leader") sendHeartbeats(ctx);
  },

  // The sim already closed any leadership on crash and cleared all timers.
  onRecover(ctx) {
    const s = ctx.state;
    s.role = "follower";
    s.votes = [];
    armElection(ctx);
  },
};
