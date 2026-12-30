# Consensus Fault Lab

A deterministic browser lab for leader election under faults (Bully, Ring, Raft). It searches random crashes and network splits for a run with two leaders, shrinks that run to the faults that matter, and replays it step by step on a space-time diagram.

Run the demo: clone this repo, run `npm start` (Node 24 or newer, nothing to install) and open http://127.0.0.1:8000. Details in [Run locally](#run-locally).

![Space-time diagram of a Bully run: the network splits and nodes n2 and n5 are both leader until it heals](docs/screenshot.png)

## What you can do in 30 seconds

- Open the demo. It starts with a Bully run where a network split leaves one leader on each side.
- Switch the protocol to Raft: same seed, same split, but the cut-off leader is replaced without a failure.
- Press "Find a failure" to search more seeds, then "Shrink" to remove every fault that is not needed for it.
- Pick "Raft with amnesia" and the `restarts` profile: the search finds a bug that was put there on purpose.
- Copy the link: the whole configuration, faults included, is stored in the URL, so anyone who opens it sees the same run.

## Results

Share of runs with two leaders at the same time in the same term. In brackets: the median time those runs spend with two leaders. Each column uses 300 random fault schedules, the same ones for every protocol (5 nodes, jitter 2, 200 time units).

<!-- failures:start -->
| Protocol | crashes | partitions | restarts | chaos |
| --- | ---: | ---: | ---: | ---: |
| bully | 31.3% (4) | 100.0% (28) | 100.0% (30) | 91.3% (22) |
| ring | 23.7% (3) | 93.0% (14) | 95.0% (15) | 82.3% (8) |
| raft | 0% | 0% | 0% | 0% |
| raft-amnesia | 0% | 0% | 4.7% (127) | 0% |
<!-- failures:end -->

- **Splits break Bully and Ring, and for long.** Neither needs a majority, so each side of a split can elect its own leader.
- **With crashes only, their failures are short.** A returning node takes over and the old leader hears about it one message later, or a slow answer makes a node claim the leadership too early.
- **Raft has none.** `raft-amnesia` forgets its term and its vote when it restarts. Only `restarts` exposes that, and then the two leaders usually stay even after the network heals: Raft has no rule for two leaders in one term, because it should never happen.

What the elections cost in the `crashes` profile:

<!-- cost:start -->
| Protocol | Avg election messages | Avg convergence time |
| --- | ---: | ---: |
| bully | 43.0 | 1.8 |
| ring | 33.3 | 4.3 |
| raft | 36.9 | 3.2 |
| raft-amnesia | 36.6 | 3.3 |
<!-- cost:end -->

Convergence is counted from the last fault, which is often a node coming back, so these averages are shorter than a full election after a leader crash. Runs that never settle are left out of the average.

Both tables are computed by `src/bench.js` and checked by `tests/readme-bench.test.js`. If they drift, the test fails and prints the new table.

## What counts as a failure

A failure is two leaders alive at the same time in the same term.

- Bully and Ring have no terms, so any overlap of two live leaders counts, even one time unit long. That is why the page and the table also show how long it lasts.
- Raft can briefly have an old leader that is isolated in an older term while a new leader is elected in a higher term. That old leader has no majority, so it cannot commit anything, and it steps down as soon as it hears the higher term. This time is reported separately as `overlapTime` and is not counted as a failure.
- Bully and Ring assume a synchronous network and perfect failure detection. The lab shows what happens when that assumption breaks, not that the algorithms are wrong.

## How the checker is tested

- `tests/invariants.test.js` runs the checker on small hand-written histories with a known answer.
- Calibration against my earlier [bully-vs-ring](https://github.com/PopaFlorin12/bully-vs-ring) simulator: with jitter 0, leader n crashing at t=0 and node 1 noticing it, Bully uses n² − n − 1 messages and finishes in 5 time units, and Ring uses 2n messages and finishes in 2n time units, for n = 3..9.
- `raft-amnesia` is Raft with a deliberate bug. The random search has to find it on its own, and correct Raft has to survive the same faults, plus 300 seeds of every profile.
- Shrink results are checked: the shrunk configuration still fails, and removing any single remaining fault makes the failure disappear.

## How it is built

```
src/prng.js                 seeded PRNG, the only source of randomness (no Math.random, no Date)
src/queue.js                event queue ordered by time, then by insertion
src/sim.js                  delivery, partitions, crashes; builds trace, leaders, metrics
src/invariants.js           finds two live leaders in the same term at the same time, and for how long
src/protocols/bully.js      Bully election
src/protocols/ring.js       Ring election
src/protocols/raft.js       Raft leader election
src/protocols/raft-amnesia.js  Raft that forgets its term and vote on recovery (deliberate bug)
src/faults.js               fault profiles: crashes, partitions, restarts, chaos
src/search.js               findFailure over many seeds, greedy shrink of the faults
src/bench.js                runs every protocol on the same seeds and faults, README tables
src/share.js                configuration in the URL hash, validated on load
src/ui/                     diagram, timeline, describe, controls, summary, bench-view,
                            jobs + worker (search runs off the main thread), app
index.html, style.css       the page
```

Every protocol exports `{ init, onMessage, onTimer, onRecover }`. Ring also uses the optional `onLost` hook: the simulator tells the sender when a message could not be delivered, which models the perfect failure detector Ring assumes.

`convergenceTime` is measured from the last fault: the first moment after which exactly one live leader exists and every live node follows it, until the end of the run (`null` if that never happens).

Timing rules:

- A message takes 1 + a random integer in 0..jitter time units.
- Bully and Ring: the leader sends a heartbeat every 2 units, and a node suspects the leader after 4 + jitter units of silence. They wait 3 units for an answer whatever the jitter is: that is the synchronous assumption the lab puts under pressure.
- Raft: heartbeat every 2 units; election timeout random in [6 + 2·jitter, 12 + 4·jitter]; `currentTerm` and `votedFor` survive crashes.
- Partitions are checked at delivery time: a message crossing groups, or sent to a crashed node, is lost.

## Run locally

```
npm start
```

This runs `node serve.mjs`, which serves the project on http://127.0.0.1:8000 only. A server is needed because browsers block ES modules loaded from `file://`. Zero dependencies. Needs Node 24 or newer (checked with 24 and 26).

## Test

```
npm test
```

This runs `node --test`. The stricter form below (checked with Node 26) lets the tests only read project files: no writes, no network, no child processes.

```
node --permission --allow-fs-read=. --test-isolation=none --test
```

## Limits

- Only leader election, no log replication.
- Simulated integer time, not real clocks.
- The search is not a proof: finding no failure on the tried seeds does not mean there is none.
- Small clusters only (n = 3..9).

## License

MIT
