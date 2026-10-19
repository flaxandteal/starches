import { describe, expect, it, jest } from "@jest/globals";
import fs from "fs";
import os from "os";
import path from "path";

import { checkIdentities, idsEntries, writeIds } from "../../src/ids";
import { IndexEntry } from "../../src/types";
import { REGISTRIES, addRegistries } from "../../src/utils";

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

describe("idsEntries", () => {
  REGISTRIES.length = 0;
  addRegistries(["state", "local"]);
  const located = (slug: string, hash: string, id: string | null): [IndexEntry, unknown] => [new IndexEntry([0, 0], hash, 1, id, slug), {}];
  const assets = [asset("z-located", "1"), asset("b-plain", "2", ["local"]), asset("a-plain", undefined), asset("m-unhashed", "3"), asset("a-located", "4")];
  const hashes = { "z-located": "hz", "b-plain": "hb", "a-plain": "ha", "a-located": "hl" };
  const entries = idsEntries([located("z-located", "hz", "1"), located("a-located", "hl", "4")], assets, hashes);

  it("puts located records first in flatbush order, then the rest by slug", () => {
    expect(entries.map((e) => e[2])).toEqual(["z-located", "a-located", "a-plain", "b-plain"]);
  });

  it("gives unlocated records a hash, id, slug and regcode", () => {
    expect(entries[3]).toEqual(["hb", "2", "b-plain", registriesRegcode()]);
    expect(entries[3][3]).toBeGreaterThan(0);
  });

  it("writes null for a missing id", async () => {
    expect(entries[2]).toEqual(["ha", null, "a-plain", 0]);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ids-"));
    await writeIds(dir, entries);
    const text = fs.readFileSync(path.join(dir, "ids.json"), "utf8");
    expect(text).not.toContain("\n");
    expect(JSON.parse(text)[2]).toEqual(["ha", null, "a-plain", 0]);
    fs.rmSync(dir, { recursive: true });
  });
});

function registriesRegcode() {
  return 2 ** REGISTRIES.indexOf("local");
}
