import { test } from "node:test";
import assert from "node:assert/strict";
import { encodeConfig, decodeConfig, PROTOCOLS } from "../src/share.js";

// base64url of arbitrary text, to build hand-crafted (broken) payloads.
function b64url(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const encodeJson = (value) => b64url(JSON.stringify(value));

const ALL_FAULTS = [
  { time: 0, type: "crash", node: 5 },
  { time: 10, type: "recover", node: 5 },
  { time: 20, type: "partition", groups: [[1, 2], [3, 4, 5]] },
  { time: 30, type: "heal" },
];

function baseConfig(overrides = {}) {
  return { protocol: "raft", n: 5, seed: 42, jitter: 2, maxTime: 200, faults: ALL_FAULTS, detect: null, ...overrides };
}

function expectBroken(text) {
  let result;
  assert.doesNotThrow(() => { result = decodeConfig(text); });
  assert.equal(result, null, `expected null for ${String(text).slice(0, 60)}`);
}

test("round trip for every protocol, detect null and set", () => {
  for (const protocol of PROTOCOLS) {
    for (const detect of [null, { time: 3, node: 1 }]) {
      const config = baseConfig({ protocol, detect });
      const text = encodeConfig(config);
      assert.match(text, /^[A-Za-z0-9_-]+$/);
      assert.deepEqual(decodeConfig(text), config);
      assert.deepEqual(decodeConfig("#" + text), config);
    }
  }
});

test("round trip for each fault type on its own", () => {
  for (const fault of ALL_FAULTS) {
    const config = baseConfig({ faults: [fault] });
    assert.deepEqual(decodeConfig(encodeConfig(config)), config);
  }
});

test("encode canonicalises key order and missing detect", () => {
  const scrambled = {
    faults: [{ node: 2, type: "crash", time: 1 }, { groups: [[1], [2, 3]], type: "partition", time: 2 }],
    maxTime: 50, seed: 7, n: 3, jitter: 0, protocol: "bully",
  };
  const expected = {
    protocol: "bully", n: 3, seed: 7, jitter: 0, maxTime: 50,
    faults: [{ time: 1, type: "crash", node: 2 }, { time: 2, type: "partition", groups: [[1], [2, 3]] }],
    detect: null,
  };
  const decoded = decodeConfig(encodeConfig(scrambled));
  assert.deepEqual(decoded, expected);
  assert.deepEqual(Object.keys(decoded), Object.keys(expected));
  assert.equal(encodeConfig(scrambled), encodeConfig(expected));
});

test("encode does not mutate its input", () => {
  const config = baseConfig({ detect: { time: 1, node: 2 } });
  const snapshot = structuredClone(config);
  encodeConfig(config);
  assert.deepEqual(config, snapshot);
});

test("decode returns a fresh object", () => {
  const text = encodeConfig(baseConfig());
  const first = decodeConfig(text);
  first.faults[2].groups[0].push(9);
  assert.deepEqual(decodeConfig(text), baseConfig());
});

test("broken text returns null", () => {
  for (const text of ["", "#", "%%%", "not base64!", "A", "A".repeat(9000), undefined, null, 42, {}]) {
    expectBroken(text);
  }
});

test("non-config JSON returns null", () => {
  for (const json of ["not json", "[]", "null", "42", '"text"', "{}"]) expectBroken(b64url(json));
});

test("missing or extra keys return null", () => {
  const { seed, ...missingSeed } = baseConfig();
  const { detect, ...missingDetect } = baseConfig();
  expectBroken(encodeJson(missingSeed));
  expectBroken(encodeJson(missingDetect));
  expectBroken(encodeJson({ ...baseConfig(), extra: 1 }));
  expectBroken(encodeJson(baseConfig({ faults: [{ time: 0, type: "heal", node: 1 }] })));
  expectBroken(encodeJson(baseConfig({ faults: [{ time: 0, type: "crash" }] })));
  expectBroken(encodeJson(baseConfig({ detect: { time: 1, node: 1, extra: true } })));
  expectBroken(b64url('{"__proto__":{},' + JSON.stringify(baseConfig()).slice(1)));
});

test("out-of-range scalars return null", () => {
  const bad = [
    { n: 2 }, { n: 10 }, { n: 4.5 }, { n: "5" },
    { seed: -1 }, { seed: 2 ** 32 }, { seed: 1.5 },
    { jitter: 6 }, { jitter: -1 },
    { maxTime: 0 }, { maxTime: 2001 },
    { protocol: "paxos" }, { protocol: "RAFT" },
  ];
  for (const override of bad) expectBroken(encodeJson(baseConfig({ ...override, faults: [] })));
});

test("invalid faults return null", () => {
  const crashAt = (time, node) => ({ time, type: "crash", node });
  const badFaultLists = [
    "not an array",
    Array.from({ length: 41 }, () => crashAt(1, 1)),
    [crashAt(1, 0)],
    [crashAt(1, 6)],
    [crashAt(201, 1)],
    [crashAt(-1, 1)],
    [{ time: 1, type: "explode", node: 1 }],
    [{ time: 1, type: "partition", groups: [] }],
    [{ time: 1, type: "partition", groups: [[1, 2], []] }],
    [{ time: 1, type: "partition", groups: [[1, 2], [2, 3]] }],
    [{ time: 1, type: "partition", groups: [[1, 1]] }],
    [{ time: 1, type: "partition", groups: [["1"], [2]] }],
    [{ time: 1, type: "partition", groups: [[1], [6]] }],
    [null],
  ];
  for (const faults of badFaultLists) expectBroken(encodeJson(baseConfig({ faults })));
});

test("exactly 40 faults is accepted", () => {
  const faults = Array.from({ length: 40 }, (_, i) => ({ time: i, type: "heal" }));
  assert.deepEqual(decodeConfig(encodeJson(baseConfig({ faults }))), baseConfig({ faults }));
});

test("invalid detect returns null", () => {
  for (const detect of [{ time: 1, node: 0 }, { time: 1, node: 6 }, { time: 201, node: 1 }, { time: 1 }, 5, []]) {
    expectBroken(encodeJson(baseConfig({ detect })));
  }
});
