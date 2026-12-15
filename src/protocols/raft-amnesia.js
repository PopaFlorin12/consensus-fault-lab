// INTENTIONALLY BROKEN Raft, used to show that the invariant checker catches real bugs.
// On recovery the node forgets currentTerm and votedFor (as if they were not persisted),
// so it can vote for one candidate, crash, recover, and vote for another in the same term.
import raft from "./raft.js";

export default {
  ...raft,
  onRecover(ctx) {
    ctx.state.currentTerm = 0;
    ctx.state.votedFor = null;
    raft.onRecover(ctx);
  },
};
