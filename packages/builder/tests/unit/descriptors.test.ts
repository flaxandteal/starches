import { describe, it, expect } from "@jest/globals";
import { applyDescriptors } from "../../src/stages/descriptors.ts";

const resource = () => ({ resourceinstance: { name: "Old 1.2", descriptors: null as any } });

describe("applyDescriptors", () => {
  it("recomputes from a plain-object result with snake_case keys", () => {
    const r = resource();
    const ok = applyDescriptors(r, {
      getDescriptors: () => ({ name: "New", description: "d", slug: "s", map_popup: "p" }),
    });
    expect(ok).toBe(true);
    expect(r.resourceinstance.name).toBe("New");
    expect(r.resourceinstance.descriptors).toEqual({ name: "New", description: "d", slug: "s", map_popup: "p" });
  });

  it("leaves the resource alone for an empty result", () => {
    const r = resource();
    expect(applyDescriptors(r, { getDescriptors: () => ({}) })).toBe(true);
    expect(r.resourceinstance.name).toBe("Old 1.2");
  });

  it("reports a throwing wasm call", () => {
    const boom = () => { throw new Error("x"); };
    expect(applyDescriptors(resource(), { getDescriptors: boom })).toBe(false);
  });
});
