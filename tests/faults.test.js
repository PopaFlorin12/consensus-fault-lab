import { test } from "node:test";
import assert from "node:assert/strict";
import { PROFILES, randomFaults } from "../src/faults.js";

const PROFILE_NAMES = ["crashes", "partitions", "restarts", "chaos"];
const TYPES = new Set(["crash", "recover", "partition", "heal"]);

function* cases(maxTime = 200) {
  for (const profile of PROFILE_NAMES) {
    for (let n = 3; n <= 9; n++) {
      for (let seed = 0; seed < 30; seed++) {
        yield { profile, n, seed, maxTime, faults: randomFaults(profile, n, seed, maxTime) };
      }
    }
  }
}

function label({ profile, n, seed }) {
  return `${profile} n=${n} seed=${seed}`;
}

function assertGroupsCover(groups, n, where) {
  assert.ok(Array.isArray(groups) && groups.length >= 1, `${where}: groups must be a non-empty array`);
  const all = groups.flat().sort((a, b) => a - b);
  assert.deepEqual(all, Array.from({ length: n }, (_, i) => i + 1), `${where}: groups must cover 1..n once`);
  for (const group of groups) assert.ok(group.length > 0, `${where}: empty group`);
}

test("PROFILES has every expected profile, each with name and description", () => {
  for (const name of PROFILE_NAMES) assert.ok(PROFILES[name], `missing profile ${name}`);
  for (const [key, profile] of Object.entries(PROFILES)) {
    assert.equal(typeof profile.name, "string", `${key}.name`);
    assert.equal(typeof profile.description, "string", `${key}.description`);
    assert.ok(profile.name.length > 0 && profile.description.length > 0);
  }
});

test("randomFaults is deterministic", () => {
  for (const profile of PROFILE_NAMES) {
    assert.deepEqual(randomFaults(profile, 5, 42, 200), randomFaults(profile, 5, 42, 200));
  }
});

test("different seeds usually give different faults", () => {
  for (const profile of PROFILE_NAMES) {
    const distinct = new Set();
    for (let seed = 0; seed < 10; seed++) distinct.add(JSON.stringify(randomFaults(profile, 5, seed, 200)));
    assert.ok(distinct.size > 1, `${profile}: every seed gave the same faults`);
  }
});

test("faults are sorted, bounded, well-formed and at most 40", () => {
  for (const c of cases()) {
    const where = label(c);
    assert.ok(Array.isArray(c.faults), where);
    assert.ok(c.faults.length <= 40, `${where}: ${c.faults.length} faults`);
    for (let i = 0; i < c.faults.length; i++) {
      const fault = c.faults[i];
      assert.ok(TYPES.has(fault.type), `${where}: bad type ${fault.type}`);
      assert.ok(Number.isFinite(fault.time) && fault.time >= 0 && fault.time <= c.maxTime, `${where}: bad time`);
      if (i > 0) assert.ok(fault.time >= c.faults[i - 1].time, `${where}: not sorted`);
      if (fault.type === "crash" || fault.type === "recover") {
        assert.ok(Number.isInteger(fault.node) && fault.node >= 1 && fault.node <= c.n, `${where}: bad node`);
      }
      if (fault.type === "partition") assertGroupsCover(fault.groups, c.n, where);
    }
  }
});

test("crashes profile only crashes and recovers", () => {
  for (let seed = 0; seed < 30; seed++) {
    for (const fault of randomFaults("crashes", 5, seed, 200)) {
      assert.ok(fault.type === "crash" || fault.type === "recover", `seed ${seed}: ${fault.type}`);
    }
  }
});

test("partitions profile only partitions and heals", () => {
  for (let seed = 0; seed < 30; seed++) {
    for (const fault of randomFaults("partitions", 5, seed, 200)) {
      assert.ok(fault.type === "partition" || fault.type === "heal", `seed ${seed}: ${fault.type}`);
    }
  }
});

test("restarts profile: only one side of the split restarts, and every node is back up at the end", () => {
  for (let n = 3; n <= 9; n++) {
    for (let seed = 0; seed < 200; seed++) {
      const faults = randomFaults("restarts", n, seed, 200);
      const where = `n=${n} seed=${seed}`;
      const down = new Set();
      for (const { type, node } of faults) {
        if (type === "crash") down.add(node);
        if (type === "recover") down.delete(node);
      }
      assert.equal(down.size, 0, `${where}: a node stays down`);
      const splits = faults.filter((fault) => fault.type === "partition");
      if (splits.length !== 1) continue;
      const restarted = [...new Set(faults.filter((f) => f.type === "crash").map((f) => f.node))].sort((a, b) => a - b);
      assert.ok(splits[0].groups.some((group) => group.join() === restarted.join()), `${where}: restarted ${restarted}`);
    }
  }
});

test("profiles produce some faults", () => {
  for (const profile of PROFILE_NAMES) {
    let total = 0;
    for (let seed = 0; seed < 10; seed++) total += randomFaults(profile, 5, seed, 200).length;
    assert.ok(total > 0, `${profile}: never produced a fault`);
  }
});

test("works with a short maxTime of 20", () => {
  for (const c of cases(20)) {
    for (const fault of c.faults) assert.ok(fault.time >= 0 && fault.time <= 20, label(c));
    assert.ok(c.faults.length <= 40, label(c));
  }
});

test("unknown profile throws", () => {
  assert.throws(() => randomFaults("meteor", 5, 1, 200));
});
