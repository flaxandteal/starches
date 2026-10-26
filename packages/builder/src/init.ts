import fs from "fs";
import path from "path";
import { brand } from "@starches/contracts";
import { SITE_FILE } from "@starches/contracts/node";

const SAMPLE_SITE_YAML = `# All of this site's config. Runtime keys (map, search, asset, theme, components and so on) reach the page;
# the build keys (models, sources, graphs, indexes, permissions, pages) never do.
# Schema: packages/contracts/schemas/site.schema.json. Guide: documentation/docs/configuration.md.

# Runtime settings.
minSearchZoom: 10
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

const SAMPLE_PUBLIC_TEMPLATE_HERITAGE = `## Names

{{#if ha.display_name }}
<em>{{ ha.display_name }}</em>
{{/if}}

{{#each ha.monument_names }}
- {{ monument_name }}
{{/each}}

## Classification

{{#if ha.category_type }}
[Category Type](@category_type): {{{ ha.category_type }}}
{{/if}}

{{#if ha.monument_type_n1 }}
[Heritage Asset Type](@monument_type_n1): {{{ ha.monument_type_n1 }}}
{{/if}}

{{#if ha.characterization }}
[Characterization](@characterization):

{{#each ha.characterization }}
- {{{ . }}}
{{/each}}
{{/if}}

{{#if ha.historical_period_type }}
{{#each ha.historical_period_type }}
[Period](@historical_period_type): {{{ . }}}
{{/each}}
{{/if}}

## Reference Numbers

{{#if ha.heritage_asset_references.hb_number }}
[HB No.](@hb_number): {{ ha.heritage_asset_references.hb_number }}

{{/if}}
{{#if ha.heritage_asset_references.smr_number }}
[SMR No.](@smr_number): {{ ha.heritage_asset_references.smr_number }}

{{/if}}
{{#if ha.heritage_asset_references.ihr_number }}
[IHR No.](@ihr_number): {{ ha.heritage_asset_references.ihr_number }}

{{/if}}

## Summary

[Condition Type](@condition_type): {{{ defaulty ha.condition_type (defaulty ha.condition_description.condition "(none)") }}}

## Descriptions

[Descriptions](@descriptions)

{{#each ha.descriptions }}

### {{{ clean description_type }}}

{{{ replace (replace description "_x000D_" "") "\\n" "<br/>" }}}

---

{{/each}}

{{#if ha.use_phases}}

## Use Phases

{{#each ha.use_phases }}
[Use Phase](@use_phase): {{ . }}
{{/each}}

{{/if}}

{{#if ha.construction_phases}}

## Construction Phases

{{#each ha.construction_phases }}
[Asset type](@monument_type): {{{ phase_classification.monument_type }}}

---

{{/each}}

{{/if}}

## Location

### Addresses

{{#each ha.location_data.addresses }}
| Address |       |
| --- | ----- |
{{#if building_name.building_name_value }}
| [Building Name](@building_name) | {{ building_name.building_name_value }} |
{{/if}}
{{#if full_address }}
| [Full Address](@full_address) | {{{ nl (replace full_address "_x000D_" "") "<br/>" }}} |
{{/if}}
{{#if town_or_city.town_or_city_value }}
| [Town/City](@town_or_city) | {{ town_or_city.town_or_city_value }} |
{{/if}}
{{#if townlands.townland }}
| [Townland](@townlands) | {{{ townlands.townland }}} |
{{/if}}
{{#if county.county_value }}
| [County](@county) | {{{ county.county_value }}} |
{{/if}}
{{#if locality.locality_value }}
| [Ward](@locality) | {{ locality.locality_value }} |
{{/if}}

{{/each}}

### Administrative Areas

| Area | Name |
| ---- | ---- |
{{#each ha.location_data.localities_administrative_areas }}
| [{{{ clean area_type }}}](@localities_administrative_areas) | {{{ area_names.area_name }}} |
{{/each}}
| [Council](@council) | {{{ defaulty ha.location_data.council "(none)" }}} |

[OS Map No.](@current_base_map_name): {{ defaulty ha.location_data.geometry.current_base_map.current_base_map_names.current_base_map_name "(none)"}}

[Geometric Properties](@spatial_metadata_notes): {{ defaulty ha.location_data.geometry.spatial_metadata_descriptions.spatial_metadata_notes "(none)"}}

[Grid Reference](@irish_grid_reference_tm65_): {{ defaulty ha.location_data.national_grid_references.irish_grid_reference_tm65_ "(none)"}}

## Dates

{{#each ha.construction_phases }}
{{#if construction_phase_timespan.construction_phase_display_date }}
[Construction](@construction_phase_display_date): {{ construction_phase_timespan.construction_phase_display_date }}
{{/if}}
{{/each}}

{{#if ha.sign_off.input_date.input_date_value }}
[Record established](@input_date): {{{ ha.sign_off.input_date.input_date_value }}}
{{/if}}

{{#if ha.associated_actors.length }}
## People &amp; Organisations

{{#each ha.associated_actors }}
### {{{ associated_actor.role_type }}}

{{{ associated_actor.actor }}}

{{/each}}

{{/if}}

## Designation

{{#if ha.designation_and_protection_assignment.length }}
{{#each ha.designation_and_protection_assignment }}

| {{{ default designation_or_protection_type "N/A" }}} | &nbsp; |
| ------ | ------ |
{{#each designation_and_protection_timespan.recommended_designation_type }}
| [Recommended Designation](@recommended_designation_type) | {{{ . }}} |
{{/each}}
{{#if designation_names.designation_name }}
| [Name](@designation_name) | {{ designation_names.designation_name }} |
{{/if}}
{{#if grade }}
| [Grade](@grade) | {{{ default grade "N/A" }}} |
{{/if}}
{{#if scheduling_criteria }}
| [Criteria for Listing](@scheduling_criteria) | {{{ join scheduling_criteria ", " }}} |
{{/if}}
{{#if designation_and_protection_timespan.designation_start_date }}
| [Start Date](@designation_start_date) | {{{ designation_and_protection_timespan.designation_start_date }}} |
{{/if}}
{{#if designation_and_protection_timespan.designation_amendment_date }}
| [Amendment Date](@designation_amendment_date) | {{{ designation_and_protection_timespan.designation_amendment_date }}} |
{{/if}}
{{#if designation_and_protection_timespan.designation_end_date }}
| [End Date](@designation_end_date) | {{{ designation_and_protection_timespan.designation_end_date }}} |
{{/if}}
{{#if extent_of_designation_or_protection }}
{{#each extent_of_designation_or_protection }}
{{#if description_of_extent }}
| [Description of Extent](@description_of_extent) | {{{ nl description_of_extent "<br/>" }}} |
{{/if}}
{{#if geospatial_extent }}
| [Geospatial Extent](@geospatial_extent) | (see map) |
{{/if}}
{{/each}}
{{/if}}

{{/each}}
{{else}}
### (No designation)

_NB: some physical assets have overlapping entries across multiple records, which could carry designations._
{{/if}}

{{#if images }}

## Images

| &nbsp; | Image | &nbsp; |
| - | ----- | - |
{{#each images }}
| Image {{ plus @index 1 }} | {{ image.external_cross_reference }} | {{dialogLink id=(concat "image_" index) linkText="Show"}} |
{{/each}}

{{/if}}

{{#if files }}

## Files

| &nbsp; | Name | File
| ----- | - | - |
{{#each files }}
| File {{ plus @index 1 }} | {{ external_cross_reference }} | [{{ defaulty external_cross_reference_notes.external_cross_reference_description "Download"}}]({{ nospace (clean url) }}) |
{{/each}}

{{/if}}

{{#if ecrs }}

## Cross References

| &nbsp; | Name | Description
| ----- | - | - |
{{#each ecrs }}
| #{{ plus @index 1 }} | {{{ external_cross_reference_source }}} | {{ external_cross_reference }} |
{{/each}}

{{/if}}
`;

const SAMPLE_PUBLIC_TEMPLATE_UNKNOWN = `# {{ type }}: {{ title }}

(no template yet)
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

    // Create static/templates directory for Hugo templates
    const templatesDir = path.join(targetDir, "static", "templates");
    await fs.promises.mkdir(templatesDir, { recursive: true });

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

    // Write public templates (for full page rendering)
    console.log("Writing public templates...");
    await fs.promises.writeFile(
        path.join(templatesDir, "heritage-asset-public-hb.md"),
        SAMPLE_PUBLIC_TEMPLATE_HERITAGE
    );

    await fs.promises.writeFile(
        path.join(templatesDir, "_unknown-public-hb.md"),
        SAMPLE_PUBLIC_TEMPLATE_UNKNOWN
    );

    console.log("\nInitialization complete!");
    console.log("\nNext steps:");
    console.log("1. Place your Arches resource model graphs in prebuild/graphs/resource_models/");
    console.log("2. Place your business data JSON files in prebuild/business_data/");
    console.log("3. Place your RDM collections in prebuild/reference_data/collections/");
    console.log(`4. Update sources in ${SITE_FILE} to reference your data`);
    console.log(`5. Update models in ${SITE_FILE} to map your graph IDs`);
    console.log(`6. Customize permissions in ${SITE_FILE} for your nodegroup visibility`);
    console.log("7. Run 'starches-builder etl <file> <prefix>' to process your data");
    console.log("8. Run 'starches-builder index' to build search indexes");
}
