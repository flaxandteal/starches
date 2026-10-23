import { describe, expect, it, jest } from "@jest/globals";
import { checkIdentities } from "../../src/ids";

function asset(slug: string, id: string | undefined, registries: string[] = []): any {
  return { slug, meta: { slug, resourceinstanceid: id, registries: JSON.stringify(registries) } };
}

describe("checkIdentities", () => {
  it("fails listing every slug without a resourceinstanceid", () => {
    const assets = [asset("a", "1"), asset("b", undefined), asset("c", undefined)];
    expect(() => checkIdentities(assets, false)).toThrow(/2 records have no resourceinstanceid: b, c\./);
  });

  it("warns instead when allowMissingIds is set", () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    checkIdentities([asset("b", undefined)], true);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("1 records have no resourceinstanceid: b"));
    warn.mockRestore();
  });

  it("still fails on a duplicate slug or id", () => {
    expect(() => checkIdentities([asset("a", "1"), asset("a", "2")], true)).toThrow(/Duplicate slug "a"/);
    expect(() => checkIdentities([asset("a", "1"), asset("b", "1")], true)).toThrow(/Duplicate resourceinstanceid "1"/);
  });
});
