import { describe, expect, it } from "@jest/globals";
import { assertSomePublic } from "../../src/private-only";

describe("assertSomePublic", () => {
  it("names the count and the fix when every record is private", () => {
    expect(() => assertSomePublic(273, 0)).toThrow(/All 273 records are private; build with --include-private/);
  });

  it("passes when some record is kept, or nothing was loaded", () => {
    expect(() => assertSomePublic(273, 1)).not.toThrow();
    expect(() => assertSomePublic(0, 0)).not.toThrow();
  });
});
