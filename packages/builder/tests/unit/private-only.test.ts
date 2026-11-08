import { describe, expect, it } from "@jest/globals";
import { assertSomePublic } from "../../src/private-only";

describe("assertSomePublic", () => {
  it("names the fix when nothing is indexed and private records are left out", () => {
    expect(() => assertSomePublic(2, 0, false)).toThrow(/No public records to index; if the records are private, build with --include-private/);
  });

  it("passes when there are no preindex files at all", () => {
    expect(() => assertSomePublic(0, 0, false)).not.toThrow();
  });

  it("passes when a record is indexed, or private records are included", () => {
    expect(() => assertSomePublic(2, 1, false)).not.toThrow();
    expect(() => assertSomePublic(2, 0, true)).not.toThrow();
  });
});
