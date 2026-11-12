import { describe, it, expect, beforeEach, afterEach, jest } from "@jest/globals";
import { staticStore } from "alizarin/inline";
import { relatedCache } from "../../src/stages/related-cache.ts";
import type { RecordContext } from "../../src/types.ts";

const NAMES: Record<string, string> = { "p-public": "Ada Pellow", "p-private": "Kit Marrowby" };

/** A record whose one tile links to both people, with tile data as Maps, as the WASM backend hands it over. */
function state() {
  const link = (resourceId: string) => new Map([["resourceId", resourceId]]);
  const tiles = [{ tileid: "t1", data: new Map([["nref", [link("p-public"), link("p-private")]]]) }];
  return { graphId: "g1", resource: { tiles }, asset: {}, span: {} } as any;
}

async function cachedTitles(includePrivate: boolean): Promise<string[]> {
  const result = await relatedCache(state(), { includePrivate } as RecordContext);
  const entry = result?.resource.__cache?.t1?.nref;
  if (!entry) return [];
  return (entry._ ?? [entry]).map((linked: any) => linked.title);
}

describe("related-records cache", () => {
  beforeEach(() => {
    jest.spyOn(staticStore.registry, "getFull").mockImplementation(((id: string) => ({
      resourceinstance: { graph_id: "g2", name: NAMES[id], descriptors: { name: null } },
    })) as any);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  // Intended, as on master: the linking node's own permission decides whether the name shows.
  it("caches public and private links alike in a public build", async () => {
    expect(await cachedTitles(false)).toEqual(["Ada Pellow", "Kit Marrowby"]);
  });

  it("caches both links in a private build", async () => {
    expect(await cachedTitles(true)).toEqual(["Ada Pellow", "Kit Marrowby"]);
  });
});
