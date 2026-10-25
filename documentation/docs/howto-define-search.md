# Define how a model is searched

Each graph's search text, result card, filters, map geometry and thumbnail are set in one place: its entry under `graphs` in `prebuild/prebuild.json`. Fields are written the way they are in a [page template](howto-write-a-page-template.md): an alias, with optional qualifiers. The builder expands each alias to its full node path once, when it reads the config, so the rules cost nothing extra per record.

## An example

```json
{
  "graphs": {
    "*": {
      "text": { "characters": 300 }
    },
    "Heritage Place": {
      "fields": {
        "geometry": "geospatial_coordinates",
        "Category": "monument_type, all, then ancestors.0",
        "images": "images",
        "excerpt": "description, where description_type is Summary",
        "address": "addresses, all",
        "names": "monument_name, all"
      },
      "geometry": "geometry",
      "filters": ["Category"],
      "thumbnail": { "field": "images", "identifier": ["front"] },
      "card": ["excerpt", "address"],
      "text": { "index": ["names", "address"], "characters": 2000, "warnOnly": true },
      "files": [{ "node": ".images", "prefix": "https://cdn.example.org/media" }]
    }
  },
  "indexes": { "map": { "join": "pagefind", "category": "Category" } }
}
```

A key under `graphs` is a model's name as `graphs.json` gives it (spaces and case do not matter, so `HeritagePlace` works too) or its graph id. A key that matches no model is reported as a warning. `"*"` is the entry for every graph that has none of its own; it may only set `text`.

## The keys of a graph

| Key | What it does |
|---|---|
| `fields` | Field name to rule. The other keys name these fields. |
| `search` | A [search file](#a-search-file) that gives the search text and the card instead of `text.index` and `card`. |
| `text` | What Pagefind indexes: see [Text](#text). |
| `card` | Fields written to each result's metadata under their own names. The field `excerpt` is written to `rawContent`, where the result card reads its excerpt. |
| `filters` | Fields used as search filters and map filters, under their own names. |
| `geometry` | The field holding the map geometry. The geometry kept for the detail-page map still carries polygons. |
| `location` | The field holding the map pin. Without it, the pin is the centre of the geometry. |
| `thumbnail` | `field` is the file-list field. `identifier` picks the image whose visibility label matches one of its values. |
| `registries` | A field whose values are the record's registers. A linked record gives its own slug; any other value is slugified. Registers become the `tags` filter and each map point's `regcode`. |
| `designations` | A field whose values become the `designations` filter. |
| `files` | URL rewriting for file lists, as before: `node`, `prefix`, `variants` and `matchUrlPrefix`. |
| `template`, `slugPrefixes` | Copied to the model's entry in the [build manifest](reference-manifest.md). |

`indexes.map.category` names the filter whose first value is each map point's category.

Every record lists every filter of every graph, so a record whose graph has no `Category` field has an empty `Category` filter. This is how the filters behaved when they were set at the top level.

## Rules and qualifiers

A rule is an alias or a dotted path (`names.name_value`), followed by qualifiers. Those of page templates work here: `where <field> is <value>`, `else the first`, `the rest`, `as date`, `as link`, `as markdown`. Three more choose how many values a field takes:

| Qualifier | Meaning |
|---|---|
| `the first` | The values of the first tile, by sort order. This is the default in `prebuild.json`. |
| `all` | The values of every tile, flattened into one list. |
| `then <property path>` | Walks properties of each value found, such as `then ancestors.0` for a concept's top ancestor. |

`the first` and `all` work in page templates too, where without either a field follows its group's `repeats`.

So `geospatial_coordinates` reads the geometry of the first `geometry` tile, as the old path `location_data.geometry.0.geospatial_coordinates` did, and `monument_type, all, then ancestors.0` gives the top ancestor of every monument type in every construction phase.

### A field that names a nodegroup

A rule can name a semantic node with children, such as `addresses`. Its value is one object per tile, keyed by child alias, with each child's display value:

```json
[{ "street": "45 Mere Road", "suburb": "Underby", "postcode": "ZZ5 9QB", "county": "Ravensfold" }]
```

On the card it is written as that JSON list, and the manifest gives its type as `object`. Filters, geometry, location, the thumbnail, registries, designations and `text.index` each need one string per value, so naming a nodegroup there is an error that lists the fields to choose from:

```
prebuild.json: graphs.Place.filters: "address" names the nodegroup addresses, which has no single value. Name one of its fields: street, suburb, postcode, county
```

## Text

| Key | What it does |
|---|---|
| `index` | Field names whose values are indexed, in order. Without it the search text is the record's title. |
| `characters` | The indexed text is cut to this many characters. Default 300. |
| `warnOnly` | Warn about longer text instead of cutting it. |

An `index` string with `{name}` placeholders is a variant. The placeholders are filled in once for each tile of the repeating node their fields share, and the lines are joined with spaces. `"{name}, {street}"` is an error when names and addresses repeat separately. A placeholder with no value in a tile is left empty, and a tile with no values at all is skipped.

The excerpt is the `excerpt` card field and nothing else; a record whose field is empty has an empty excerpt. A graph with neither `index` nor `card` indexes its title, and the build warns once for it.

Handlebars index templates (`text.template`, `prebuild/indexTemplates/`) are no longer read: the build stops and names `text.index` and `card`. `MIGRATION-NOTES.md` converts a template line by line.

### Reserved card names

A card field may not be named `resourceinstanceid`, `graphid`, `title`, `slug`, `designations`, `scopes`, `registries`, `geometry`, `location`, `thumbnailUrl` or `thumbnailAltText`.

## A search file

The search text and the card can instead be written in one markdown file per model, `<projectFolder>/pages/<model slug>.search.md`, which the graph points at:

```json
"Heritage Place": {
  "search": "pages/heritage_place.search.md",
  "text": { "characters": 2000, "warnOnly": true }
}
```

The path is relative to the project folder. A graph that sets `search` and also `text.index` or `card` fails the build with an error naming the graph; the other keys (`fields`, `filters`, `text.characters` and the rest) work as before. `init` writes a starter file for each model, listing its string fields as searchable.

The file has two sections. Rules are written as in a page template, against the graph's aliases, so it needs no `fields`.

- **`## Searchable`** lists the entries of `text.index`, one per line: a field rule, or a string of `{alias}` placeholders filled in once per tile the fields share. A rule takes the first tile's values unless it says `all`, as in `prebuild.json`, so an entry gives the same text as the inline one it replaces.
- **`## Card`** lists the card keys:
    - `- key: rule` gives a plain value, as a `card` field does.
    - A `### key` heading followed by markdown gives a markdown value. In a table, each row is `| label | field rule |` and is written once per tile of a repeating field, and left out when it has no value; `label from <field>` puts that tile's value in place of the label, and a quoted `"{alias}, {alias}"` rule joins fields of one tile. Anything else under the heading is kept as written. A key whose rows all come out empty is left out.

Every key is written to the card store and the record's metadata under its own name (`excerpt` under `rawContent`), so a card template places it with `data-field="key"`, or `data-markdown="key"` for a markdown value. Markdown values are stored as markdown text, never HTML; `data-markdown` renders them through its sanitiser. Card keys follow the [reserved names](#reserved-card-names), so the address goes under a key such as `address`, not `location`.

Quartz's search file, from its Handlebars index template:

```markdown
## Searchable

- resourceid
- "{street_value}, {town_or_city_value}, {postcode_value}"
- "{county_value}"
- record_type
- monument_name, all
- "{lot}{plan}"
- "{lot}/{plan}"
- "{lot} {plan}"
- description, where description_type is Notes, all
- description, where description_type is Summary, all
- actor, all

## Card

- id: resourceid
- lga: county_value, all
- classification: designation_name_use_type, all
- address: "{street_value}, {town_or_city_value}", all

### excerpt

| | |
|---|---|
| **ID:** | resourceid |
| **LGA:** | county_value |
| **Classification:** | designation_name_use_type |
| **Location:** | "{street_value}, {town_or_city_value}" |
| **Associated actor:** | actor, label from role_type |
```

Its excerpt for one Quartz record. A record with two addresses gets two LGA and two Location rows, and one row per associated actor labelled with its role:

```markdown
| | |
|---|---|
| **LGA:** | ROCKHAMPTON REGIONAL COUNCIL |
| **Location:** | East Street, MOUNT MORGAN |
```

Errors in the file name the file and line:

```
<projectFolder>/pages/heritage_place.search.md:7: Unknown field "monument_nam". Did you mean monument_name?
<projectFolder>/pages/heritage_place.search.md:29: A card table row is "| label | field rule |"
prebuild.json: graphs.HeritagePlace sets both search and card; keep one
```

## Card fields in the manifest

The builder records each graph's card fields in the build manifest, under `models.<graphid>.card`, as a list of `{name, type, nullable}`:

- `type` is the rule's `as` qualifier: `text` (the default), `date`, `link` or `markdown`. `excerpt` and a search file's `### key` values are always `markdown`, and a nodegroup is `object`.
- `nullable` is `true` unless the field's node is required in the graph.

Card values are stored in every search record, so keep them short. The builder warns when a model's card values average more than 2048 bytes (UTF-8) per record.

## Errors

A mistake fails the build, and every problem is listed with the key it is under:

```
prebuild.json: graphs.Place.fields.name: Unknown field "name_valu". Did you mean name_value?
prebuild.json: graphs.Place.filters: "nme" is not a field. Fields: name
prebuild.json: graphs.Place.indx: unknown key
prebuild.json: "paths" is no longer read; use graphs.<graph>.geometry and graphs.<graph>.location, each naming a field. See MIGRATION-NOTES.md.
```

`text.template` and the keys `graphSettings`, `indexTemplates`, `indexCharacters`, `indexCharactersWarnOnly`, `paths`, `filters`, `thumbnail` and `files`, and `search/<model>.yaml` files, are no longer read. `MIGRATION-NOTES.md` shows a config before and after.
