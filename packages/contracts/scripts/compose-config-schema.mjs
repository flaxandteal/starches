// Composes packages/*/schemas/config.part.json into the runtime config schema, and that plus the build keys into the site.yaml schema. `--check` exits 1 when a committed file is stale.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const OUT = "packages/contracts/schemas/config.schema.json";
const SITE_OUT = "packages/contracts/schemas/site.schema.json";
const COMMENT = "Composed from packages/*/schemas/config.part.json by compose-config-schema.mjs; edit the parts.";

// Takes [{ path, json }] with core first; throws when two parts declare the same key.
export function composeConfigSchema(fragments) {
  const [core, ...others] = fragments;
  const schema = { $comment: COMMENT, ...core.json, properties: {}, $defs: {} };
  const owner = { properties: {}, $defs: {} };
  for (const { path, json } of fragments) {
    for (const [keyword, value] of Object.entries(json)) {
      if (path !== core.path && keyword !== "properties" && keyword !== "$defs") {
        throw new Error(`${path} sets "${keyword}"; only the core part may`);
      }
      if (keyword !== "properties" && keyword !== "$defs") continue;
      for (const [name, def] of Object.entries(value)) {
        if (owner[keyword][name]) throw new Error(`${name} is declared by ${owner[keyword][name]} and ${path}`);
        owner[keyword][name] = path;
        schema[keyword][name] = def;
      }
    }
  }
  if (Object.keys(schema.$defs).length === 0) delete schema.$defs;
  return schema;
}

export function readFragments() {
  const parts = readdirSync(join(root, "packages"))
    .filter((dir) => dir !== "core")
    .sort()
    .map((dir) => `packages/${dir}/schemas/config.part.json`);
  return ["packages/core/schemas/config.part.json", ...parts].flatMap((path) => {
    try {
      return [{ path, json: JSON.parse(readFileSync(join(root, path), "utf8")) }];
    } catch (error) {
      if (error.code === "ENOENT" || error.code === "ENOTDIR") return [];
      throw error;
    }
  });
}

export function composedText() {
  return JSON.stringify(composeConfigSchema(readFragments()), null, 2) + "\n";
}

// The site.yaml keys that are neither runtime config nor prebuild.json keys.
function siteOnlyProperties() {
  return {
    models: {
      type: "object",
      description: "Graph id to its model file under prebuild/graphs/resource_models (what prebuild/graphs.json held).",
      additionalProperties: {
        type: "object",
        required: ["name"],
        properties: {
          name: { type: "string", description: "Model file name, without .json." },
          resources: { type: "array", items: { type: "string" }, description: "Business data files that hold this graph's resources." },
        },
      },
    },
    permissions: {
      type: "object",
      description: "Graph name to true (public), or to nodegroup alias: true, false or { path, allowed } (what prebuild/permissions.json held). Never reaches a page.",
    },
    pages: { type: "string", description: "Folder of page templates, relative to the site. Defaults to pages/ in the project folder." },
  };
}

// Build keys that site.yaml keeps beside the runtime keys of their feature; the loader strips them before config reaches a page.
function buildOnlySubkeys(config) {
  return {
    map: {
      presets: {
        type: "object",
        description: "Map presets by name; a page names one with map: <name> in its front matter.",
        additionalProperties: {
          type: "object",
          additionalProperties: false,
          description: "One preset: the map view of the pages that name it.",
          properties: {
            center: { type: "array", items: { type: "number" }, minItems: 2, maxItems: 2, description: "[longitude, latitude]." },
            zoom: { type: "number", description: "Starting zoom." },
            mobileZoom: { type: "number", description: "Zoom on narrow screens." },
            basemaps: config.properties.map.properties.basemaps,
          },
        },
      },
      index: {
        anyOf: [
          { const: false },
          {
            type: "object",
            additionalProperties: false,
            properties: {
              join: { enum: ["pagefind", "record"], description: "What map features are keyed on: pagefind (Pagefind hashes) by default while the Pagefind indexer runs, else record (record ids). record while Pagefind runs is a build error, because the map could not find a point's card." },
              category: { type: "string", description: "The filter whose first value is each map point's category." },
              slimFgb: { type: "boolean", description: "When joined, write only what the map filters on and the hash to fetch the card by. On unless set to false." },
            },
          },
        ],
        description: "Options for the built-in map indexer, which writes the spatial index; false leaves it out.",
      },
    },
    search: {
      index: {
        anyOf: [{ const: false }, { type: "object", additionalProperties: false, properties: {} }],
        description: "Options for the built-in Pagefind indexer, which has none yet; false leaves it out.",
      },
      cards: {
        type: "object",
        additionalProperties: false,
        description: "Options for the card store, which holds each result's card.",
        properties: {
          store: { enum: ["single", "sharded"], description: "single writes one cards file; sharded writes shards plus an index from hash to shard." },
          shardSize: { type: "integer", minimum: 1, description: "Cards per shard when the store is sharded." },
        },
      },
    },
    theme: {
      tokens: { type: "object", description: "Design token overrides for the theme, as nested YAML: see the design tokens reference." },
    },
  };
}

// Throws when two of the parts declare the same key, as composeConfigSchema does.
export function composeSiteSchema(config, prebuild) {
  const parts = [["config.schema.json", config], ["prebuild.schema.json", prebuild], ["site keys", { properties: siteOnlyProperties() }]];
  const schema = {
    $comment: "Composed from config.schema.json, prebuild.schema.json and the site-only keys by compose-config-schema.mjs.",
    $schema: config.$schema,
    $id: "https://schemas.invalid/contracts/site.schema.json",
    title: "SiteFile",
    description: "site.yaml, or the config folder flattened to the same shape: all of a site's config. Runtime keys reach the page; models, sources, graphs, indexes, permissions, the other build keys and the build keys under a runtime key (map.presets, map.index, search.index, search.cards, theme.tokens) never do.",
    type: "object",
    additionalProperties: false,
    properties: {},
    $defs: {},
  };
  const owner = { properties: {}, $defs: {} };
  for (const [path, json] of parts) {
    for (const keyword of ["properties", "$defs"]) {
      for (const [name, def] of Object.entries(json[keyword] ?? {})) {
        if (owner[keyword][name]) throw new Error(`${name} is declared by ${owner[keyword][name]} and ${path}`);
        owner[keyword][name] = path;
        schema[keyword][name] = def;
      }
    }
  }
  for (const [key, subkeys] of Object.entries(buildOnlySubkeys(config))) {
    const runtime = schema.properties[key];
    schema.properties[key] = { ...runtime, properties: { ...runtime.properties, ...subkeys } };
  }
  return schema;
}

export function siteText() {
  const prebuild = JSON.parse(readFileSync(join(root, "packages/contracts/schemas/prebuild.schema.json"), "utf8"));
  return JSON.stringify(composeSiteSchema(JSON.parse(composedText()), prebuild), null, 2) + "\n";
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const [out, text] of [[OUT, composedText()], [SITE_OUT, siteText()]]) {
    if (!process.argv.includes("--check")) {
      writeFileSync(join(root, out), text);
    } else if (readFileSync(join(root, out), "utf8") !== text) {
      console.error(`${out} is stale; run node packages/contracts/scripts/compose-config-schema.mjs`);
      process.exit(1);
    }
  }
}
