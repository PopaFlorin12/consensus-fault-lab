// Module worker: runs search, shrink and benchmark off the main thread.
// Protocol: in { id, type, payload }; out { id, kind: 'progress' | 'done' | 'error', ... }.
import { TASKS } from "./tasks.js";

const noPause = async () => {};

self.onmessage = async (event) => {
  const { id, type, payload } = event.data;
  const report = (progress) => self.postMessage({ id, kind: "progress", progress });
  try {
    const task = TASKS[type];
    if (!task) throw new Error(`Unknown task: ${type}`);
    const value = await task(payload, report, noPause);
    self.postMessage({ id, kind: "done", value });
  } catch (error) {
    self.postMessage({ id, kind: "error", message: String(error?.message ?? error) });
  }
};
