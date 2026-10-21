import { describe, expect, it } from "vitest";
import { compare, parseArgs } from "./bench-compare.mjs";

const CAL = "calibrate: loop";
const baseline = {
  ratios: { "viewport filter: city": 0.01, "render: place-01 (typical)": 6 },
  wasmCalls: { "render: place-01 (typical)": 700 },
};

// One vitest bench run: each bench's median ms, scaled by `slow` (a slower runner) and `extra` per bench (a regression).
function run({ slow = 1, extra = {} } = {}) {
  const ms = { [CAL]: 1, "viewport filter: city": 0.01, "render: place-01 (typical)": 6, ...extra };
  const benchmarks = Object.entries(ms).map(([name, median]) => ({ name, median: median * slow }));
  return { files: [{ groups: [{ benchmarks }] }] };
}
const runs = (options) => [run(options), run(options), run(options)];
const verdict = (rows, name) => rows.find((r) => r.name === name).verdict;
const CITY = "viewport filter: city";

describe("bench-compare", () => {
  it("fails a bench 15% slower than baseline", () => {
    expect(verdict(compare(runs({ extra: { [CITY]: 0.0115 } }), {}, baseline), CITY)).toBe("FAIL");
  });

  it("passes a bench 5% slower than baseline", () => {
    expect(verdict(compare(runs({ extra: { [CITY]: 0.0105 } }), {}, baseline), CITY)).toBe("ok");
  });

  it("passes when the calibration loop slows by the same factor", () => {
    const rows = compare(runs({ slow: 3 }), {}, baseline);
    expect(rows.map((r) => r.verdict)).toEqual(["ok", "ok"]);
  });

  it("lists a bench missing from the baseline as new without failing", () => {
    const rows = compare(runs({ extra: { "brand new bench": 2 } }), {}, baseline);
    expect(verdict(rows, "brand new bench")).toBe("new");
    expect(rows.some((r) => r.verdict === "FAIL")).toBe(false);
  });

  it("fails when WASM calls per render increase", () => {
    const name = "render: place-01 (typical)";
    expect(verdict(compare(runs(), { [name]: 701 }, baseline), `${name} (WASM calls)`)).toBe("FAIL");
    expect(verdict(compare(runs(), { [name]: 700 }, baseline), `${name} (WASM calls)`)).toBe("ok");
  });
});

describe("parseArgs", () => {
  it("keeps a single run file without --wasm", () => {
    expect(parseArgs(["a.json"])).toEqual({ runFiles: ["a.json"], wasmFile: null, write: false });
  });

  it("keeps every run file without --wasm", () => {
    expect(parseArgs(["a.json", "b.json", "c.json"]).runFiles).toEqual(["a.json", "b.json", "c.json"]);
  });

  it("takes the file after --wasm as the WASM counts, not a run", () => {
    expect(parseArgs(["a.json", "--wasm", "w.json", "b.json", "--write"])).toEqual({
      runFiles: ["a.json", "b.json"],
      wasmFile: "w.json",
      write: true,
    });
  });
});
