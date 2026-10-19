import { beforeEach, describe, expect, it } from "@jest/globals";

import { REGISTRIES, addRegistries, registriesToRegcode } from "../../src/utils";

describe("register order", () => {
  beforeEach(() => {
    REGISTRIES.length = 0;
  });

  it("gives the same order and regcodes whatever order registers are first seen in", () => {
    addRegistries(["b", "a", "c"]);
    const first = { order: [...REGISTRIES], regcode: registriesToRegcode(["c", "a"]) };

    REGISTRIES.length = 0;
    addRegistries(["c", "a"]);
    addRegistries(["b", "a"]);
    const second = { order: [...REGISTRIES], regcode: registriesToRegcode(["c", "a"]) };

    expect(first.order).toEqual(["a", "b", "c"]);
    expect(first.regcode).toBe(1 + 4);
    expect(second).toEqual(first);
  });
});
