// Readable description of the fixture resources. Every value is invented; geometry sits on farmland inland in Northern Ireland, inside VIEW.
// A resource lists the cases it exists to cover, and generate.mjs turns that into data/README.md and data/cases.json.

const PLACE_STEMS = ["Harrow", "Quill", "Tarn", "Brindle", "Ashby", "Corvin", "Dunmere", "Elder", "Fenwick", "Gorse"];
const PLACE_KINDS = ["Mill", "Chapel", "Bridge", "Cairn"];
const PERSON_NAMES = ["Ada Pellow", "Bram Tolliver", "Cora Veldt", "Dov Ankerby", "Esme Rushworth", "Fenn Calloway", "Gwen Hartnoll", "Hale Mortimer", "Iris Dunmore", "Joss Wrenfield", "Kit Marrowby"];
const ROLES = ["Curator", "Owner", "Surveyor"];
const KIND_TYPES = { Mill: "Mill", Chapel: "Church", Bridge: "Bridge", Cairn: "Cairn" };

// Private places are the ones whose number is in this list.
const PRIVATE = [14, 15, 16, 17];
const LONG_DESCRIPTION_PLACE = 18;
const NO_ID_PLACE = 13;
// A public place that points at the one private person.
const LINKS_TO_PRIVATE_PLACE = 23;
const PRIVATE_PERSON = 11;

const pad = (n) => String(n).padStart(2, "0");
const placeKey = (n) => `place-${pad(n)}`;
const personKey = (n) => `person-${pad(n)}`;

function feature(geometry) {
  return JSON.stringify({ type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry }] });
}

// The map view that frames every fixture: the 8-column grid below, a few kilometres across.
export const VIEW = { center: [-6.81, 54.49], zoom: 11 };

function geometryFor(n, shape) {
  const lon = -6.85 + (n % 8) * 0.01;
  const lat = 54.47 + Math.floor(n / 8) * 0.01;
  if (shape === "point") return feature({ type: "Point", coordinates: [lon + 0.002, lat + 0.002] });
  if (shape === "line") return feature({ type: "LineString", coordinates: [[lon, lat], [lon + 0.003, lat + 0.001], [lon + 0.006, lat + 0.004]] });
  return feature({ type: "Polygon", coordinates: [[[lon, lat], [lon + 0.004, lat], [lon + 0.004, lat + 0.004], [lon, lat + 0.004], [lon, lat]]] });
}

function longDescription() {
  const sentence = "The structure stands on a low rise above the tidal flats and was recorded in three surveys, each noting a different phase of repair. ";
  let text = "";
  while (text.length <= 2200) text += sentence;
  return text.trim();
}

// Cases per place number; anything not listed gets one primary name, one address and a point.
const MULTI_NAME_PRIMARY = [1, 2];
const MULTI_NAME_NO_PRIMARY = [3, 4];
const MULTI_ADDRESS = [5, 6];
const NESTED_CLASSIFICATION = [7, 8];
const MULTI_GEOMETRY = [9, 10];
const NO_GEOMETRY = [11, 12];
const RELATED = [19, 20];

function placeRows(n) {
  const stem = PLACE_STEMS[n % PLACE_STEMS.length];
  const kind = PLACE_KINDS[Math.floor(n / PLACE_STEMS.length) % PLACE_KINDS.length];
  const base = `${stem} ${kind}`;
  const key = placeKey(n);
  const register = n % 2 === 0 ? "Register A" : "Register B";
  const related = RELATED.includes(n) ? personKey(1) : n === LINKS_TO_PRIVATE_PLACE ? personKey(PRIVATE_PERSON) : n % 5 === 0 ? personKey((n % 10) + 1) : "";

  const names = [];
  names.push([base, MULTI_NAME_NO_PRIMARY.includes(n) ? "Alternative" : "Primary"]);
  if (MULTI_NAME_PRIMARY.includes(n)) names.push([`${stem} Old ${kind}`, "Alternative"], [`The ${base}`, "Alternative"]);
  if (MULTI_NAME_NO_PRIMARY.includes(n)) names.push([`${stem} ${kind} House`, "Alternative"]);

  const addresses = [[`${n} Quill Lane`, "Tarnside", `ZZ${n % 9} ${n % 7}QA`, "Ravensfold"]];
  if (MULTI_ADDRESS.includes(n)) addresses.push([`${n + 40} Mere Road`, "Underby", `ZZ${n % 9} 9QB`, "Ravensfold"]);

  const descriptions = [[n === LONG_DESCRIPTION_PLACE ? longDescription() : `A ${kind.toLowerCase()} recorded for the ${stem} area.`, "Summary"]];
  if (n % 3 === 0) descriptions.push([`History of ${base}: rebuilt after the flood.`, "History"]);

  const classifications = [[`${kind} class`, KIND_TYPES[kind], ""]];
  if (NESTED_CLASSIFICATION.includes(n)) {
    classifications.push([`Secondary class`, `${KIND_TYPES[kind]},Building`, "Listed twice"], [`Third class`, "Monument,Bridge", ""]);
  }

  const geometries = [];
  if (!NO_GEOMETRY.includes(n)) geometries.push(geometryFor(n, "point"));
  if (MULTI_GEOMETRY.includes(n)) geometries.push(geometryFor(n, "polygon"), geometryFor(n, "line"));

  const total = Math.max(names.length, addresses.length, descriptions.length, classifications.length, geometries.length);
  const rows = [];
  for (let i = 0; i < total; i++) {
    const name = names[i] ?? ["", ""];
    const address = addresses[i] ?? ["", "", "", ""];
    const description = descriptions[i] ?? ["", ""];
    const classification = classifications[i] ?? ["", "", ""];
    rows.push({
      ResourceID: key,
      name_value: name[0],
      name_use_type: name[1],
      street: address[0],
      suburb: address[1],
      postcode: address[2],
      county: address[3],
      description: description[0],
      description_type: description[1],
      classification_label: classification[0],
      classification_types: classification[1],
      classification_note: classification[2],
      geometry_feature: geometries[i] ?? "",
      register: i === 0 ? register : "",
      related_person: i === 0 ? related : "",
    });
  }

  const cases = [];
  if (MULTI_NAME_PRIMARY.includes(n)) cases.push("multi-name-with-primary");
  if (MULTI_NAME_NO_PRIMARY.includes(n)) cases.push("multi-name-no-primary");
  if (MULTI_ADDRESS.includes(n)) cases.push("multi-address");
  if (NESTED_CLASSIFICATION.includes(n)) cases.push("nested-classification-concept-list");
  if (MULTI_GEOMETRY.includes(n)) cases.push("multi-geometry");
  if (NO_GEOMETRY.includes(n)) cases.push("no-geometry");
  if (n === NO_ID_PLACE) cases.push("no-resourceinstanceid");
  if (PRIVATE.includes(n)) cases.push("private");
  if (n === LONG_DESCRIPTION_PLACE) cases.push("long-description");
  if (RELATED.includes(n)) cases.push("related-resource");
  if (n === LINKS_TO_PRIVATE_PLACE) cases.push("links-to-private");
  if (n === 21) cases.push("register-a");
  if (n === 22) cases.push("register-b");

  return { key, rows, cases, private: PRIVATE.includes(n), noId: n === NO_ID_PLACE };
}

function personRows(n) {
  return {
    key: personKey(n),
    rows: [{ ResourceID: personKey(n), person_name: PERSON_NAMES[n - 1], person_role: ROLES[n % ROLES.length] }],
    cases: n === 1 ? ["related-resource-target"] : n === PRIVATE_PERSON ? ["private-person"] : [],
    private: n === PRIVATE_PERSON,
  };
}

const range = (count) => Array.from({ length: count }, (_, i) => i + 1);

export const PLACE_COLUMNS = ["ResourceID", "name_value", "name_use_type", "street", "suburb", "postcode", "county", "description", "description_type", "classification_label", "classification_types", "classification_note", "geometry_feature", "register", "related_person"];
export const PERSON_COLUMNS = ["ResourceID", "person_name", "person_role"];
export const PLACES = range(40).map(placeRows);
export const PEOPLE = range(11).map(personRows);

export const CASES = {
  "multi-name-with-primary": "Several names, one of them use type Primary",
  "multi-name-no-primary": "Several names, all Alternative, none Primary",
  "multi-address": "Two address tiles",
  "nested-classification-concept-list": "Classification tiles (n) with a child tile (n) holding a concept list",
  "multi-geometry": "Three geometry tiles: point, polygon and line",
  "no-geometry": "No geometry tile at all",
  "no-resourceinstanceid": "The resource has no resourceinstanceid",
  "private": "In place-private.json, whose source is not public (every other place is in place-public.json)",
  "long-description": "A Summary description of more than 2,000 characters",
  "related-resource": "Points at a Person through resource-instance-list",
  "related-resource-target": "The Person that related-resource places point at",
  "links-to-private": "A public place that points at a private Person through resource-instance-list",
  "private-person": "In person-private.json, whose source is not public",
  "register-a": "Register is Register A",
  "register-b": "Register is Register B",
};
