import { afterAll, describe, it, expect } from "@jest/globals";
import fs from "fs";
import path from "path";
import { applyDescriptors } from "../../src/stages/descriptors.ts";
import { cli_etl } from "../../src/cli/index";
import { inDir, quietly, removeWorkDirs, trackedWorkDir } from "../golden/helpers";

const resource = () => ({ resourceinstance: { name: "", descriptors: null as any } });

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
    expect(r.resourceinstance.name).toBe("");
  });

  it("keeps a stored name and never asks for a recomputation", () => {
    const r = { resourceinstance: { name: "Agora House", descriptors: { name: "Agora House" } } };
    const boom = () => { throw new Error("recomputed"); };
    expect(applyDescriptors(r, { getDescriptors: boom })).toBe(true);
    expect(r.resourceinstance.name).toBe("Agora House");
  });

  it("reports a throwing wasm call", () => {
    const boom = () => { throw new Error("x"); };
    expect(applyDescriptors(resource(), { getDescriptors: boom })).toBe(false);
  });
});

describe("etl over records with several name tiles", () => {
  afterAll(removeWorkDirs);

  it("keeps the names stored in the export", async () => {
    const workDir = trackedWorkDir();
    // The fixture graph has no descriptor function; with one, Alizarin can recompute names from any of the name tiles.
    const graphFile = path.join(workDir, "prebuild/graphs/resource_models/Place.json");
    const graph = JSON.parse(fs.readFileSync(graphFile, "utf8"));
    const place = graph.graph[0];
    place.functions_x_graphs = [{
      id: "5b0c2a52-8d33-4c3e-9a56-1d2f8f0a6b11",
      function_id: "60000000-0000-0000-0000-000000000001",
      graph_id: place.graphid,
      config: { descriptor_types: { name: { nodegroup_id: "985efe9d-183f-55fd-9736-46ccd5e6dd0e", string_template: "<Name>" } } },
    }];
    fs.writeFileSync(graphFile, JSON.stringify(graph));

    await quietly(() => inDir(workDir, () => cli_etl("prebuild/business_data/place-public.json", "PL_", false)));

    const dir = path.join(workDir, "docs/definitions/business_data");
    const written = fs.readdirSync(dir).map((name) => JSON.parse(fs.readFileSync(path.join(dir, name), "utf8")));
    const byLegacyId = new Map(written.map((r) => [r.resourceinstance.legacyid, r]));
    for (const [legacyId, name] of [["place-01", "Quill Mill"], ["place-02", "Tarn Mill"], ["place-03", "Brindle Mill"], ["place-04", "Ashby Mill"]]) {
      const record = byLegacyId.get(legacyId);
      expect([legacyId, record?.resourceinstance.name, record?.metadata.title]).toEqual([legacyId, name, name]);
    }
  }, 300000);
});
