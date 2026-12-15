// Page state and wiring: current config -> simulate -> verdict, diagram, timeline.
import { simulate } from "../sim.js";
import { findViolations } from "../invariants.js";
import { randomFaults } from "../faults.js";
import { encodeConfig, decodeConfig } from "../share.js";
import { BENCH_SEEDS, FIRST_RUN, PROTOCOL_LABELS, SEARCH_TRIES } from "./defaults.js";
import { createJobRunner } from "./jobs.js";
import { createControls } from "./controls.js";
import { createTimeline } from "./timeline.js";
import { renderSummary } from "./summary.js";
import { benchCaption, renderBenchRows } from "./bench-view.js";
import { renderDiagram } from "./diagram.js";
import { timeX } from "./diagram-parts.js";

const MAX_SEED = 2 ** 32 - 1;
const BENCH_PROTOCOLS = ["bully", "ring", "raft", "raft-amnesia"];
const SHARED_RUN = "Showing the run stored in the link. The fault profile is only used for the next search.";
const byId = (id) => document.getElementById(id);
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

const state = { config: null, result: null, violations: [], diagram: null, busy: false };
const runner = createJobRunner();
const controls = createControls();
const diagramBox = byId("diagram");
const timeline = createTimeline(byId("timeline"), moveCursor);

function setStatus(text, kind = "info") {
  const status = byId("status");
  status.textContent = text;
  status.dataset.kind = kind;
}

function refreshButtons() {
  controls.setBusy(state.busy, { canShrink: state.violations.length > 0 });
}

// Keeps the cursor visible while stepping or playing.
function moveCursor(t) {
  if (!state.diagram) return;
  state.diagram.setCursor(t);
  const x = timeX(t);
  const { scrollLeft, clientWidth } = diagramBox;
  if (x < scrollLeft + 40 || x > scrollLeft + clientWidth - 40) {
    const behavior = reducedMotion.matches ? "auto" : "smooth";
    diagramBox.scrollTo({ left: Math.max(0, x - clientWidth / 2), behavior });
  }
}

function render() {
  const result = simulate(state.config);
  const violations = findViolations(result);
  Object.assign(state, { result, violations });
  renderSummary(result, violations);
  const start = violations.length > 0 ? violations[0].time : 0;
  state.diagram = renderDiagram(diagramBox, result, violations, { cursor: start });
  timeline.setResult(result, start);
  refreshButtons();
}

function show(config, profile) {
  state.config = config;
  controls.writeControls(config, profile);
  render();
}

function configFromSeed(params, seed) {
  const faults = randomFaults(params.profile, params.n, seed, params.maxTime);
  return { protocol: params.protocol, n: params.n, seed, faults, jitter: params.jitter, maxTime: params.maxTime, detect: null };
}

// Runs a job with busy state; cancellation is silent, other errors are shown.
async function runJob(type, payload, onProgress) {
  state.busy = true;
  refreshButtons();
  try {
    return { value: await runner.run(type, payload, onProgress) };
  } catch (error) {
    if (error?.name === "CancelledError") return { cancelled: true };
    setStatus(`Something went wrong: ${error?.message ?? error}`, "error");
    return { error };
  } finally {
    state.busy = false;
    refreshButtons();
  }
}

const progressText = ({ done, total }) => `Searching… checked ${done} / ${total} seeds`;

async function search(params) {
  setStatus(`Searching… checked 0 / ${params.tries} seeds`);
  const outcome = await runJob("search", { params }, (p) => setStatus(progressText(p)));
  if (outcome.cancelled) setStatus("Search cancelled.");
  return outcome;
}

function loadFirstRun() {
  const shared = decodeConfig(location.hash);
  if (shared) {
    show(shared);
    setStatus(SHARED_RUN);
    return;
  }
  show(configFromSeed(FIRST_RUN, FIRST_RUN.seed), FIRST_RUN.profile);
  setStatus(`Example: Bully fails at seed ${FIRST_RUN.seed}. Step through it, then switch the protocol to Raft.`);
}

async function findFailureClicked() {
  const params = controls.readControls();
  const fromSeed = state.config ? (state.config.seed + 1) % (MAX_SEED + 1) : 0;
  const outcome = await search({ ...params, fromSeed, tries: SEARCH_TRIES });
  if (outcome.value) {
    show(outcome.value, params.profile);
    setStatus(`Found a failure at seed ${outcome.value.seed}.`);
  } else if ("value" in outcome) {
    const label = PROTOCOL_LABELS[params.protocol] ?? params.protocol;
    const hint = params.protocol === "raft-amnesia" && params.profile !== "restarts"
      ? " Its bug needs nodes that restart while cut off from the leader: try the \"restarts\" profile."
      : "";
    setStatus(`No two leaders in the same term for ${label} in seeds ${fromSeed}–${fromSeed + SEARCH_TRIES - 1}. ` +
      `This is not a proof that none exists.${hint}`);
  }
}

async function shrinkClicked() {
  const before = state.config.faults.length;
  setStatus("Shrinking: removing faults that are not needed for the failure…");
  const outcome = await runJob("shrink", { config: state.config });
  if (outcome.cancelled) setStatus("Shrink cancelled.");
  if (!outcome.value) return;
  show(outcome.value);
  const plural = (count) => `${count} ${count === 1 ? "fault" : "faults"}`;
  setStatus(`Shrink: ${plural(before)} → ${plural(outcome.value.faults.length)}. ` +
    "Removing any one of the remaining faults makes the failure disappear.");
}

async function compareClicked() {
  const { n, profile, jitter, maxTime } = controls.readControls();
  const params = { protocols: BENCH_PROTOCOLS, n, profile, jitter, maxTime, seeds: BENCH_SEEDS };
  const tbody = byId("bench-body");
  byId("bench-caption").textContent = benchCaption(params);
  byId("bench-table").hidden = false;
  renderBenchRows(tbody, BENCH_PROTOCOLS, []);
  setStatus("Comparing protocols…");
  const outcome = await runJob("bench", { params }, (p) => {
    renderBenchRows(tbody, BENCH_PROTOCOLS, p.rows);
    setStatus(`Comparing protocols… ${p.done} / ${p.total} done`);
  });
  if (outcome.value) {
    renderBenchRows(tbody, BENCH_PROTOCOLS, outcome.value);
    setStatus("Comparison done.");
  } else if (outcome.cancelled) {
    setStatus("Comparison cancelled.");
  }
}

async function copyLinkClicked() {
  if (!state.config) return;
  history.replaceState(null, "", `#${encodeConfig(state.config)}`);
  controls.showShareUrl(location.href);
  setStatus("Copy the selected link (Ctrl+C / Cmd+C). Anyone who opens it sees this exact run.");
  try {
    await navigator.clipboard.writeText(location.href);
    setStatus("Link copied. Anyone who opens it sees this exact run.");
  } catch {
    // Clipboard blocked: the selected link above is the fallback.
  }
}

// Same seed and same faults, only the protocol changes.
function protocolChanged() {
  if (!state.config) return;
  show({ ...state.config, protocol: controls.readControls().protocol });
  setStatus("Same seed, same faults, different protocol.");
}

function jitterChanged() {
  if (!state.config) return;
  show({ ...state.config, jitter: controls.readControls().jitter });
  setStatus("Same seed and faults, new jitter.");
}

// n, profile and maxTime change which faults make sense, so they are drawn again from the seed.
function faultParamsChanged() {
  if (!state.config) return;
  const params = controls.readControls();
  show(configFromSeed(params, state.config.seed), params.profile);
  setStatus(`Faults drawn again from seed ${state.config.seed} with profile "${params.profile}".`);
}

function hashChanged() {
  const shared = decodeConfig(location.hash);
  if (!shared) return;
  runner.cancel();
  show(shared);
  setStatus(SHARED_RUN);
}

controls.on("find", "click", findFailureClicked);
controls.on("cancel", "click", () => runner.cancel());
controls.on("shrink", "click", shrinkClicked);
controls.on("compare", "click", compareClicked);
controls.on("copyLink", "click", copyLinkClicked);
controls.on("protocol", "change", protocolChanged);
controls.on("jitter", "change", jitterChanged);
controls.on("n", "change", faultParamsChanged);
controls.on("profile", "change", faultParamsChanged);
controls.on("maxTime", "change", faultParamsChanged);
window.addEventListener("hashchange", hashChanged);

loadFirstRun();
