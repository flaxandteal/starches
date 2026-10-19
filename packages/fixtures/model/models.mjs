// Readable description of the two fixture models and their concept collections.
// scripts/generate.mjs turns this into the model CSVs that Alizarin's loader reads.

const CRM = "http://www.cidoc-crm.org/cidoc-crm/";

const ONTOLOGY = {
  semantic: ["E53_Place", "P53_has_former_or_current_location"],
  string: ["E41_Appellation", "P1_is_identified_by"],
  concept: ["E55_Type", "P2_has_type"],
  "concept-list": ["E55_Type", "P2_has_type"],
  "geojson-feature-collection": ["E94_Space_Primitive", "P168_place_is_defined_by"],
  "resource-instance-list": ["E21_Person", "P12_occurred_in_the_presence_of"],
};

// [parent alias, alias, name, datatype, cardinality, collection]
const PLACE_NODES = [
  [null, "names", "Names", "semantic", "n"],
  ["names", "name_value", "Name", "string", "1"],
  ["names", "name_use_type", "Name Use Type", "concept", "1", "Place Terms"],
  [null, "addresses", "Addresses", "semantic", "n"],
  ["addresses", "street", "Street", "string", "1"],
  ["addresses", "suburb", "Suburb", "string", "1"],
  ["addresses", "postcode", "Postcode", "string", "1"],
  ["addresses", "county", "County", "string", "1"],
  [null, "descriptions", "Descriptions", "semantic", "n"],
  ["descriptions", "description", "Description", "string", "1"],
  ["descriptions", "description_type", "Description Type", "concept", "1", "Place Terms"],
  [null, "classifications", "Classifications", "semantic", "n"],
  ["classifications", "classification_label", "Classification Label", "string", "1"],
  ["classifications", "classification_details", "Classification Details", "semantic", "n"],
  ["classification_details", "classification_types", "Classification Types", "concept-list", "1", "Place Terms"],
  ["classification_details", "classification_note", "Classification Note", "string", "1"],
  [null, "geometry", "Geometry", "semantic", "n"],
  ["geometry", "geometry_feature", "Geometry Feature", "geojson-feature-collection", "1"],
  [null, "register", "Register", "concept", "1", "Registers and Roles"],
  [null, "related_person", "Related Person", "resource-instance-list", "1"],
];

const PERSON_NODES = [
  [null, "person_name", "Person Name", "string", "1"],
  [null, "person_role", "Person Role", "concept", "1", "Registers and Roles"],
];

const REGISTRY_NODES = [[null, "registry_name", "Registry Name", "string", "1"]];

// [collection, concept label, parent label]
const COLLECTIONS = [
  ["Place Terms", "Primary"],
  ["Place Terms", "Alternative"],
  ["Place Terms", "Summary"],
  ["Place Terms", "History"],
  ["Place Terms", "Building"],
  ["Place Terms", "Church", "Building"],
  ["Place Terms", "Mill", "Building"],
  ["Place Terms", "Monument"],
  ["Place Terms", "Cairn", "Monument"],
  ["Place Terms", "Bridge"],
  ["Registers and Roles", "Register A"],
  ["Registers and Roles", "Register B"],
  ["Registers and Roles", "Curator"],
  ["Registers and Roles", "Owner"],
  ["Registers and Roles", "Surveyor"],
];

function csvRow(cells) {
  return cells.map((c) => (/[",\n]/.test(c) ? `"${c.replaceAll('"', '""')}"` : c)).join(",");
}

function nodesCsv(nodes) {
  const header = "parent_alias,alias,name,datatype,cardinality,ontology_class,parent_property,description,collection_name,required,searchable,exportable,sortorder";
  const rows = nodes.map(([parent, alias, name, datatype, cardinality, collection], i) => {
    const [cls, prop] = ONTOLOGY[datatype];
    return csvRow([parent ?? "", alias, name, datatype, cardinality, CRM + cls, CRM + prop, "", collection ?? "", "false", "true", "true", String(i + 1)]);
  });
  return [header, ...rows].join("\n") + "\n";
}

function graphCsv(name) {
  return `name,ontology_class,author,description,is_resource\n${csvRow([name, CRM + "E27_Site", "", `Synthetic ${name} fixture model`, "true"])}\n`;
}

const collectionsCsv = ["collection_name,concept_label,parent_label,sort_order", ...COLLECTIONS.map(([c, label, parent], i) => csvRow([c, label, parent ?? "", String(i + 1)]))].join("\n") + "\n";

export const MODELS = [
  { name: "Place", graph: graphCsv("Place"), nodes: nodesCsv(PLACE_NODES), collections: collectionsCsv },
  { name: "Person", graph: graphCsv("Person"), nodes: nodesCsv(PERSON_NODES), collections: collectionsCsv },
  { name: "Registry", graph: graphCsv("Registry"), nodes: nodesCsv(REGISTRY_NODES), collections: collectionsCsv },
];
export { csvRow };
