// Time cursor: slider, step to previous/next event, play/pause, and what happens at time t.
import { eventTimes, eventsAt, formatLeaders, leadersAt, nextTime, prevTime } from "./describe.js";

const TICK_MS = 100;
const MAX_EVENT_LINES = 12;

export function createTimeline(root, onCursor) {
  const slider = root.querySelector("#time-slider");
  const timeLabel = root.querySelector("#time-label");
  const back = root.querySelector("#step-back");
  const forward = root.querySelector("#step-forward");
  const play = root.querySelector("#play");
  const events = root.querySelector("#events");
  const leaders = root.querySelector("#leaders");

  let result = null;
  let times = [0];
  let time = 0;
  let timer = null;

  const maxTime = () => result?.config.maxTime ?? 0;

  function renderEvents() {
    const lines = eventsAt(result, time);
    const shown = lines.slice(0, MAX_EVENT_LINES);
    if (lines.length > shown.length) shown.push(`… and ${lines.length - shown.length} more`);
    if (shown.length === 0) shown.push("No election event at this time (heartbeats are not listed).");
    events.replaceChildren(...shown.map((text) => {
      const li = document.createElement("li");
      li.textContent = text;
      return li;
    }));
    leaders.textContent = formatLeaders(leadersAt(result, time));
  }

  function setTime(t) {
    if (!result) return;
    time = Math.min(maxTime(), Math.max(0, Math.round(t)));
    slider.value = String(time);
    timeLabel.textContent = `t = ${time}`;
    renderEvents();
    onCursor(time);
  }

  function stop() {
    if (timer !== null) clearInterval(timer);
    timer = null;
    play.textContent = "Play";
    play.setAttribute("aria-pressed", "false");
    events.setAttribute("aria-live", "polite");
  }

  // About 15 seconds for the whole run, whatever maxTime is.
  function tick() {
    const step = Math.max(1, Math.round(maxTime() / 150));
    setTime(time + step);
    if (time >= maxTime()) stop();
  }

  function start() {
    if (!result) return;
    if (time >= maxTime()) setTime(0);
    play.textContent = "Pause";
    play.setAttribute("aria-pressed", "true");
    // Announcing every tick would flood screen readers.
    events.setAttribute("aria-live", "off");
    timer = setInterval(tick, TICK_MS);
  }

  const togglePlay = () => (timer === null ? start() : stop());
  const stepBack = () => { stop(); setTime(prevTime(times, time)); };
  const stepForward = () => { stop(); setTime(nextTime(times, time)); };

  function onKey(event) {
    if (event.target === slider) return; // the range input handles arrows itself
    if (event.key === "ArrowLeft") stepBack();
    else if (event.key === "ArrowRight") stepForward();
    else return;
    event.preventDefault();
  }

  slider.addEventListener("input", () => { stop(); setTime(Number(slider.value)); });
  back.addEventListener("click", stepBack);
  forward.addEventListener("click", stepForward);
  play.addEventListener("click", togglePlay);
  root.addEventListener("keydown", onKey);

  function setResult(next, startTime = 0) {
    stop();
    result = next;
    times = eventTimes(result);
    slider.max = String(maxTime());
    setTime(startTime);
  }

  return { setResult, setTime, stop };
}
