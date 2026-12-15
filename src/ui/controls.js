// Form elements: populate, read, write, enable/disable. No simulation logic here.
import { PROFILES } from "../faults.js";
import { LIMITS, PROTOCOLS } from "../share.js";
import { PROTOCOL_LABELS } from "./defaults.js";

const byId = (id) => document.getElementById(id);

function option(value, text) {
  const el = document.createElement("option");
  el.value = value;
  el.textContent = text;
  return el;
}

function clampInt(value, min, max, fallback) {
  const number = Number.parseInt(value, 10);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

export function createControls() {
  const els = {
    protocol: byId("protocol"),
    n: byId("n"),
    jitter: byId("jitter"),
    profile: byId("profile"),
    profileDesc: byId("profile-desc"),
    maxTime: byId("max-time"),
    find: byId("find"),
    cancel: byId("cancel"),
    shrink: byId("shrink"),
    copyLink: byId("copy-link"),
    shareUrl: byId("share-url"),
    compare: byId("compare"),
  };

  function populate() {
    els.protocol.replaceChildren(...PROTOCOLS.map((p) => option(p, PROTOCOL_LABELS[p] ?? p)));
    els.profile.replaceChildren(...Object.keys(PROFILES).map((name) => option(name, name)));
    Object.assign(els.n, { min: LIMITS.minN, max: LIMITS.maxN });
    Object.assign(els.jitter, { min: 0, max: LIMITS.maxJitter });
    Object.assign(els.maxTime, { min: LIMITS.minMaxTime, max: LIMITS.maxMaxTime });
  }

  function showProfileDescription() {
    els.profileDesc.textContent = PROFILES[els.profile.value]?.description ?? "";
  }

  function readControls() {
    return {
      protocol: PROTOCOLS.includes(els.protocol.value) ? els.protocol.value : PROTOCOLS[0],
      n: clampInt(els.n.value, LIMITS.minN, LIMITS.maxN, 5),
      jitter: clampInt(els.jitter.value, 0, LIMITS.maxJitter, 0),
      profile: PROFILES[els.profile.value] ? els.profile.value : Object.keys(PROFILES)[0],
      maxTime: clampInt(els.maxTime.value, LIMITS.minMaxTime, LIMITS.maxMaxTime, 200),
    };
  }

  function writeControls(config, profile) {
    els.protocol.value = config.protocol;
    els.n.value = String(config.n);
    els.jitter.value = String(config.jitter);
    els.maxTime.value = String(config.maxTime);
    if (profile && PROFILES[profile]) els.profile.value = profile;
    showProfileDescription();
  }

  function setBusy(busy, { canShrink }) {
    els.find.disabled = busy;
    els.compare.disabled = busy;
    els.shrink.disabled = busy || !canShrink;
    els.cancel.hidden = !busy;
    els.cancel.disabled = !busy;
  }

  function showShareUrl(url) {
    els.shareUrl.hidden = false;
    els.shareUrl.value = url;
    els.shareUrl.focus();
    els.shareUrl.select();
  }

  function on(name, event, handler) {
    els[name].addEventListener(event, handler);
  }

  populate();
  els.profile.addEventListener("change", showProfileDescription);
  showProfileDescription();
  return { readControls, writeControls, setBusy, showShareUrl, on };
}
