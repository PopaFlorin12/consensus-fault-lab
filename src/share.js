// Shareable links: a simulation config <-> base64url text for location.hash.
//
// Link text is UNTRUSTED: anyone can craft a URL. decodeConfig therefore never
// throws, rejects anything that is not exactly a valid config (no missing or
// extra keys, every number in range) and returns a fresh canonical object, so
// nothing from the link reaches the simulator or the DOM unchecked.
// No DOM and no Buffer: only globalThis btoa/atob and TextEncoder/TextDecoder,
// so this works in browsers and in Node.

export const LIMITS = { minN: 3, maxN: 9, maxJitter: 5, minMaxTime: 1, maxMaxTime: 2000, maxFaults: 40 };
export const PROTOCOLS = ["bully", "ring", "raft", "raft-amnesia"];

const MAX_SEED = 4294967295;
const MAX_TEXT_LENGTH = 8000;
const BASE64URL = /^[A-Za-z0-9_-]*$/;
const CONFIG_KEYS = ["protocol", "n", "seed", "jitter", "maxTime", "faults", "detect"];
const FAULT_KEYS = {
  crash: ["time", "type", "node"],
  recover: ["time", "type", "node"],
  partition: ["time", "type", "groups"],
  heal: ["time", "type"],
};
const DETECT_KEYS = ["time", "node"];

// ---------- canonical form ----------

function canonicalFault(fault) {
  if (fault.type === "partition") {
    return { time: fault.time, type: fault.type, groups: fault.groups.map((group) => [...group]) };
  }
  if (fault.type === "heal") return { time: fault.time, type: fault.type };
  return { time: fault.time, type: fault.type, node: fault.node };
}

function canonicalDetect(detect) {
  return detect == null ? null : { time: detect.time, node: detect.node };
}

function canonicalConfig(config) {
  return {
    protocol: config.protocol,
    n: config.n,
    seed: config.seed,
    jitter: config.jitter,
    maxTime: config.maxTime,
    faults: (config.faults ?? []).map(canonicalFault),
    detect: canonicalDetect(config.detect),
  };
}

// ---------- base64url (UTF-8 safe) ----------

function toBase64Url(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return globalThis.btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// Throws on malformed input; callers catch.
function fromBase64Url(text) {
  const base64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const binary = globalThis.atob(padded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

// ---------- validation ----------

function isIntIn(value, min, max) {
  return Number.isInteger(value) && value >= min && value <= max;
}

function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(object, keys) {
  const own = Object.keys(object);
  return own.length === keys.length && keys.every((key) => Object.prototype.hasOwnProperty.call(object, key));
}

function validNode(node, n) {
  return isIntIn(node, 1, n);
}

function validGroups(groups, n) {
  if (!Array.isArray(groups) || groups.length === 0) return false;
  const seen = new Set();
  for (const group of groups) {
    if (!Array.isArray(group) || group.length === 0) return false;
    for (const node of group) {
      if (!validNode(node, n) || seen.has(node)) return false;
      seen.add(node);
    }
  }
  return true;
}

function validFault(fault, n, maxTime) {
  if (!isPlainObject(fault) || typeof fault.type !== "string") return false;
  if (!Object.prototype.hasOwnProperty.call(FAULT_KEYS, fault.type)) return false;
  if (!hasExactKeys(fault, FAULT_KEYS[fault.type])) return false;
  if (!isIntIn(fault.time, 0, maxTime)) return false;
  if (fault.type === "partition") return validGroups(fault.groups, n);
  if (fault.type === "heal") return true;
  return validNode(fault.node, n);
}

function validFaults(faults, n, maxTime) {
  return Array.isArray(faults)
    && faults.length <= LIMITS.maxFaults
    && faults.every((fault) => validFault(fault, n, maxTime));
}

function validDetect(detect, n, maxTime) {
  if (detect === null) return true;
  return isPlainObject(detect)
    && hasExactKeys(detect, DETECT_KEYS)
    && isIntIn(detect.time, 0, maxTime)
    && validNode(detect.node, n);
}

function validScalars(config) {
  return PROTOCOLS.includes(config.protocol)
    && isIntIn(config.n, LIMITS.minN, LIMITS.maxN)
    && isIntIn(config.seed, 0, MAX_SEED)
    && isIntIn(config.jitter, 0, LIMITS.maxJitter)
    && isIntIn(config.maxTime, LIMITS.minMaxTime, LIMITS.maxMaxTime);
}

function validConfig(config) {
  return isPlainObject(config)
    && hasExactKeys(config, CONFIG_KEYS)
    && validScalars(config)
    && validFaults(config.faults, config.n, config.maxTime)
    && validDetect(config.detect, config.n, config.maxTime);
}

function parsePayload(text) {
  try {
    return JSON.parse(fromBase64Url(text));
  } catch {
    return undefined;
  }
}

// ---------- public API ----------

export function encodeConfig(config) {
  return toBase64Url(JSON.stringify(canonicalConfig(config)));
}

export function decodeConfig(text) {
  if (typeof text !== "string") return null;
  const body = text.startsWith("#") ? text.slice(1) : text;
  if (body.length === 0 || body.length > MAX_TEXT_LENGTH || !BASE64URL.test(body)) return null;
  const parsed = parsePayload(body);
  return validConfig(parsed) ? canonicalConfig(parsed) : null;
}
