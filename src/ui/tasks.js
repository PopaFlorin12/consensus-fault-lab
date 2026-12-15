// Long-running jobs, shared by the worker and the main-thread fallback.
// Each task reports progress with `report` and awaits `pause()` between batches:
// in the worker pause does nothing, on the main thread it yields so the page stays responsive.
import { findFailure, shrink } from "../search.js";
import { benchmark } from "../bench.js";
import { SEARCH_BATCH } from "./defaults.js";

const MAX_SEED = 2 ** 32 - 1;

async function searchTask({ params }, report, pause) {
  const tries = Math.min(params.tries, MAX_SEED - params.fromSeed + 1);
  for (let done = 0; done < tries; done += SEARCH_BATCH) {
    const batch = Math.min(SEARCH_BATCH, tries - done);
    const config = findFailure({ ...params, fromSeed: params.fromSeed + done, tries: batch });
    report({ done: done + batch, total: tries });
    if (config !== null) return config;
    await pause();
  }
  return null;
}

async function shrinkTask({ config }) {
  return shrink(config);
}

async function benchTask({ params }, report, pause) {
  let rows = [];
  for (const [index, protocol] of params.protocols.entries()) {
    rows = [...rows, ...benchmark({ ...params, protocols: [protocol] })];
    report({ done: index + 1, total: params.protocols.length, rows });
    await pause();
  }
  return rows;
}

export const TASKS = Object.freeze({ search: searchTask, shrink: shrinkTask, bench: benchTask });
