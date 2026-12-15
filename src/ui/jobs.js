// Runs one task at a time in a module worker, falling back to the main thread when
// workers are unavailable (old browsers, unusual origins). Starting a job cancels the previous one.
import { TASKS } from "./tasks.js";

export class CancelledError extends Error {
  constructor() {
    super("cancelled");
    this.name = "CancelledError";
  }
}

const yieldToPage = () => new Promise((resolve) => setTimeout(resolve, 0));

export function createJobRunner() {
  let worker = null;
  let workerBroken = typeof Worker !== "function";
  let job = null;
  let lastId = 0;

  function settle(target, outcome, value) {
    if (job !== target) return;
    job = null;
    if (outcome === "done") target.resolve(value);
    else target.reject(value);
  }

  function runOnMainThread(target) {
    const pause = async () => {
      await yieldToPage();
      if (target.cancelled) throw new CancelledError();
    };
    TASKS[target.type](target.payload, target.onProgress, pause).then(
      (value) => settle(target, "done", value),
      (error) => settle(target, "error", error),
    );
  }

  function handleMessage({ data }) {
    if (!job || data.id !== job.id) return;
    if (data.kind === "progress") job.onProgress(data.progress);
    else if (data.kind === "done") settle(job, "done", data.value);
    else settle(job, "error", new Error(data.message));
  }

  // The worker script failed to load: never try it again, finish the job here.
  function handleWorkerFailure() {
    workerBroken = true;
    dropWorker();
    if (job) runOnMainThread(job);
  }

  function ensureWorker() {
    if (worker || workerBroken) return worker;
    try {
      worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
      worker.onmessage = handleMessage;
      worker.onerror = handleWorkerFailure;
    } catch {
      workerBroken = true;
    }
    return worker;
  }

  function dropWorker() {
    if (worker) worker.terminate();
    worker = null;
  }

  function cancel() {
    if (!job) return;
    const target = job;
    job = null;
    target.cancelled = true;
    target.reject(new CancelledError());
    dropWorker(); // a busy worker cannot be interrupted, so it is replaced
  }

  function run(type, payload, onProgress = () => {}) {
    cancel();
    return new Promise((resolve, reject) => {
      lastId += 1;
      job = { id: lastId, type, payload, onProgress, resolve, reject, cancelled: false };
      const target = ensureWorker();
      if (target) target.postMessage({ id: job.id, type, payload });
      else runOnMainThread(job);
    });
  }

  return { run, cancel };
}
