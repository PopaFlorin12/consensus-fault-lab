import { test } from "node:test";
import assert from "node:assert/strict";
import { FIRST_RUN } from "../src/ui/defaults.js";
import { findFailure } from "../src/search.js";
import { simulate } from "../src/sim.js";
import { findViolations, splitTime } from "../src/invariants.js";

test("the first run on the page tells the whole story: Bully splits for long, Raft replaces its cut-off leader", () => {
  const { seed, ...params } = FIRST_RUN;
  const config = findFailure({ ...params, fromSeed: seed, tries: 1 });
  assert.ok(config, `seed ${seed} does not fail any more: pick another FIRST_RUN in src/ui/defaults.js`);
  assert.equal(config.protocol, "bully");
  assert.deepEqual(config.faults.map((fault) => fault.type), ["partition", "heal"]);
  assert.ok(splitTime(findViolations(simulate(config))) >= 30);

  const raft = simulate({ ...config, protocol: "raft" });
  assert.deepEqual(findViolations(raft), []);
  assert.deepEqual(raft.leaders.map((leader) => leader.term), [1, 2]);
  assert.ok(raft.metrics.overlapTime > 0);
});
