import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isHeartbeat, eventTimes, eventsAt, leadersAt, nextTime, prevTime, formatLeaders,
} from "../src/ui/describe.js";

const bully = {
  config: { protocol: "bully", n: 5, maxTime: 40 },
  trace: [
    { type: "crash", node: 5, time: 0 },
    { type: "message", from: 1, to: 5, kind: "election", term: null, sentAt: 0, time: 0, outcome: "lost", heartbeat: false },
    { type: "message", from: 1, to: 2, kind: "election", term: null, sentAt: 0, time: 1, outcome: "delivered", heartbeat: false },
    { type: "leader", node: 4, term: null, time: 5 },
    { type: "message", from: 4, to: 1, kind: "heartbeat", term: null, sentAt: 10, time: 11, outcome: "delivered" },
  ],
  leaders: [
    { node: 5, term: null, from: 0, to: 0 },
    { node: 4, term: null, from: 5, to: 40 },
  ],
  metrics: {},
};

const raft = {
  config: { protocol: "raft", n: 6, maxTime: 60 },
  trace: [
    { type: "leader", node: 1, term: 1, time: 2 },
    { type: "message", from: 1, to: 2, kind: "AppendEntries", term: 1, sentAt: 4, time: 5, outcome: "delivered", heartbeat: true },
    { type: "partition", groups: [[1, 2], [3, 4, 5]], time: 10 },
    { type: "message", from: 3, to: 4, kind: "requestVote", term: 2, sentAt: 17, time: 18, outcome: "delivered", heartbeat: false },
    { type: "message", from: 3, to: 1, kind: "requestVote", term: 2, sentAt: 17, time: 18, outcome: "lost", heartbeat: false },
    { type: "leader", node: 3, term: 2, time: 20 },
    { type: "heal", time: 30 },
    { type: "stepdown", node: 1, term: 1, time: 32 },
  ],
  leaders: [
    { node: 1, term: 1, from: 2, to: 32 },
    { node: 3, term: 2, from: 20, to: 60 },
  ],
  metrics: {},
};

test("isHeartbeat uses the flag first, then the kind name", () => {
  assert.equal(isHeartbeat({ type: "message", kind: "heartbeat" }), true);
  assert.equal(isHeartbeat({ type: "message", kind: "AppendEntries" }), true);
  assert.equal(isHeartbeat({ type: "message", kind: "election" }), false);
  assert.equal(isHeartbeat({ type: "message", kind: "appendEntries", heartbeat: false }), false);
  assert.equal(isHeartbeat({ type: "message", kind: "vote", heartbeat: true }), true);
  assert.equal(isHeartbeat({ type: "crash", node: 1, time: 0 }), false);
});

test("Bully sentences have no term and messages are described on both ends", () => {
  assert.deepEqual(eventsAt(bully, 0), [
    "n5 crashes",
    "n1 sends ELECTION to n5",
    "ELECTION from n1 to n5 is lost",
    "n1 sends ELECTION to n2",
  ]);
  assert.deepEqual(eventsAt(bully, 1), ["n2 receives ELECTION from n1"]);
  assert.deepEqual(eventsAt(bully, 5), ["n4 becomes leader"]);
});

test("heartbeats are excluded from sentences and times", () => {
  assert.deepEqual(eventsAt(bully, 10), []);
  assert.deepEqual(eventsAt(bully, 11), []);
  assert.deepEqual(eventTimes(bully), [0, 1, 5, 40]);
  assert.deepEqual(eventsAt(raft, 4), []);
  assert.deepEqual(eventsAt(raft, 5), []);
});

test("Raft sentences carry the term, including a lost message", () => {
  assert.deepEqual(eventsAt(raft, 17), [
    "n3 sends REQUESTVOTE to n4 (term 2)",
    "n3 sends REQUESTVOTE to n1 (term 2)",
  ]);
  assert.deepEqual(eventsAt(raft, 18), [
    "n4 receives REQUESTVOTE from n3 (term 2)",
    "REQUESTVOTE from n3 to n1 is lost (term 2)",
  ]);
  assert.deepEqual(eventsAt(raft, 20), ["n3 becomes leader (term 2)"]);
  assert.deepEqual(eventsAt(raft, 30), ["Network heals"]);
  assert.deepEqual(eventsAt(raft, 32), ["n1 steps down (term 1)"]);
});

test("a partition lists nodes that are in no group as alone", () => {
  assert.deepEqual(eventsAt(raft, 10), ["Network splits: {1,2} | {3,4,5} | {6}"]);
});

test("eventTimes is sorted, unique and includes 0 and maxTime", () => {
  assert.deepEqual(eventTimes(raft), [0, 2, 10, 17, 18, 20, 30, 32, 60]);
});

test("leader intervals are half-open at the handover instant", () => {
  assert.deepEqual(leadersAt(bully, 0), []);
  assert.deepEqual(leadersAt(bully, 4), []);
  assert.deepEqual(leadersAt(bully, 5), [{ node: 4, term: null }]);
  assert.deepEqual(leadersAt(bully, 40), []);
  assert.deepEqual(leadersAt(raft, 25), [{ node: 1, term: 1 }, { node: 3, term: 2 }]);
  assert.deepEqual(leadersAt(raft, 31), [{ node: 1, term: 1 }, { node: 3, term: 2 }]);
  assert.deepEqual(leadersAt(raft, 32), [{ node: 3, term: 2 }]);
});

test("nextTime and prevTime move strictly and clamp at the ends", () => {
  const times = [0, 2, 10, 60];
  assert.equal(nextTime(times, 0), 2);
  assert.equal(nextTime(times, 3), 10);
  assert.equal(nextTime(times, 60), 60);
  assert.equal(prevTime(times, 10), 2);
  assert.equal(prevTime(times, 11), 10);
  assert.equal(prevTime(times, 0), 0);
  assert.equal(nextTime([], 7), 7);
  assert.equal(prevTime([], 7), 7);
});

test("formatLeaders writes terms only when present", () => {
  assert.equal(formatLeaders([]), "Leaders alive: none");
  assert.equal(formatLeaders([{ node: 5, term: 2 }]), "Leaders alive: n5 (term 2)");
  assert.equal(formatLeaders([{ node: 4, term: null }]), "Leaders alive: n4");
});
