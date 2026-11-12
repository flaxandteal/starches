import fs from "fs";
import path from "path";
import { brand } from "@starches/contracts";
import { SITE_FILE } from "@starches/contracts/node";

const SAMPLE_SITE_YAML = `# All of this site's config. Runtime keys (map, search, asset, theme, components and so on) reach the page;
# the build keys (models, sources, graphs, indexes, permissions, pages) never do.
# Schema: packages/contracts/schemas/site.schema.json. Guide: documentation/docs/configuration.md.

# Runtime settings.
search:
  minSearchZoom: 6
# map:
#   basemaps: [openfreemap-liberty]
# theme:
#   name: default
# Components to ship; an empty list ships them all.
components: []

# Named map settings a page picks with \`map: <name>\` in its front matter.
presets:
  map:
    home:
      center: [0, 20]
      zoom: 2

# Graph id to its model file in prebuild/graphs/resource_models/.
models:
  example-graph-id:
    name: Example Model
    resources: [example.json]

# How each graph is indexed.
graphs:
  HeritageAsset:
    search: pages/heritage-asset.search.md

customDatatypes:
  example-custom-datatype: non-localized-string

# The business data to build from.
sources:
  - resources: prebuild/business_data/example.json
    slugPrefix: EX_

# Which nodegroups of each graph are public. Never reaches a page.
permissions:
  ExampleModel:
    "": true
    names: true
    descriptions: true
    location_data: true
    geometry: true
`;

const SAMPLE_SEARCH = `## Searchable

- monument_name, all

## Card

- excerpt: description, all
`;

const SAMPLE_GITIGNORE = `preindex
business_data
reference_data
graphs
fgb
`;

export async function init(targetDir: string = ".") {
    const prebuildDir = path.join(targetDir, "prebuild");

    console.log(`Initializing starches-builder in ${path.resolve(targetDir)}`);

    // Check if prebuild directory already exists
    if (fs.existsSync(prebuildDir)) {
        console.error(`Error: prebuild directory already exists at ${prebuildDir}`);
        console.error("Refusing to overwrite existing configuration.");
        process.exit(1);
    }

    // Create directory structure
    console.log("Creating directory structure...");
    await fs.promises.mkdir(path.join(prebuildDir, "reference_data", "collections"), { recursive: true });

    // Write configuration files
    console.log("Writing configuration files...");
    await fs.promises.writeFile(path.join(targetDir, SITE_FILE), SAMPLE_SITE_YAML);

    await fs.promises.writeFile(
        path.join(prebuildDir, ".gitignore"),
        SAMPLE_GITIGNORE
    );

    const pagesDir = path.join(targetDir, brand.projectFolder, "pages");
    await fs.promises.mkdir(pagesDir, { recursive: true });
    await fs.promises.writeFile(path.join(pagesDir, "heritage-asset.search.md"), SAMPLE_SEARCH);

    console.log("\nInitialization complete!");
}
