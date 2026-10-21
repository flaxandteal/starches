# Define how a model is searched

By default {{ product }} builds each model's search text and result card from its index template (the `$$$` split) and the keys in `prebuild.json`. A search definition replaces that for one model with a short YAML file. Fields are written the way they are in a [page template](howto-write-a-page-template.md): an alias, with optional qualifiers.

## Where the file goes

```
<site>/
  <projectFolder>/
    search/
      place.yaml
```

`<projectFolder>` is the brand's project folder (see [How the name is set](explanation-naming.md)). The file name is the model's graph `slug`, the same name the `pages/` folder uses. A model with no file is built as before.

## The keys

```yaml
index:
  - name_value
  - "{street}, {suburb}"
weights:
  name_value: 5
card:
  excerpt: description, where description_type is Summary
  status: register
filters:
  register: register
thumbnail:
  field: images
  identifier: [front]
geometry: geometry_feature
location: geometry_feature
```

| Key | What it does |
|---|---|
| `index` | Rules whose text Pagefind indexes, in order. The joined text is cut to `indexCharacters`, as before. |
| `weights` | Alias to number. Checked and recorded, but not applied: weights wait for Pagefind 1.5. The build prints one line saying so. |
| `card` | Name to rule. Each becomes a value in the result's metadata, joined with `, `. The name `excerpt` is written to `rawContent`, which is where the result card reads its excerpt. |
| `filters` | Filter name to rule. The values become the filter's list. |
| `thumbnail` | `field` is the file-list alias. `identifier` picks the image whose visibility label matches. |
| `geometry`, `location` | The alias to read the map geometry and the pin location from. The geometry kept for the detail-page map still carries polygons. |

Any other top-level key is an error.

### Rules and qualifiers

A rule is an alias or a dotted path (`names.name_value`), followed by qualifiers: `where <field> is <value>`, `else the first`, `the rest`, `as date`, `as link`, `as markdown`. They behave as in page templates.

### Variants

An `index` string with `{alias}` placeholders is a variant. The placeholders are filled in once for each tile of the repeating node they share, and the lines are joined with spaces. Every alias in a variant must share a repeating ancestor. `"{name_value}, {street}"` is an error, because names and addresses repeat separately. A placeholder that has no value in a tile is left empty, and a tile with no values at all is skipped.

### Reserved card keys

A card key may not be one of `resourceinstanceid`, `graphid`, `title`, `slug`, `designations`, `scopes`, `registries`, `geometry`, `location`, `thumbnailUrl` or `thumbnailAltText`.

## Card fields

Each key under `card` becomes a field of the result card. The builder records them per model in the build manifest, under `models.<graphid>.card`, as a list of `{name, type, nullable}`:

- `type` is the rule's `as` qualifier: `text` (the default), `date`, `link` or `markdown`. The `excerpt` key is always `markdown`.
- `nullable` is `true` unless the field's node is required in the graph. A card with an empty value simply hides that field when the template uses `data-if` or `hide-empty`.

Card values are stored in every search record, so keep them short. The builder warns when a model's card values average more than 2048 bytes (UTF-8) per record. It is a warning, not an error, and the limit is not configurable yet.

## Falling back to `prebuild.json`

Each key falls back on its own. A key the definition sets replaces the `prebuild.json` value for that model, and every key it leaves out is read from `prebuild.json` as before:

- no `filters` key: the `filters` from `graphSettings` or the top level are used;
- no `thumbnail`: the `thumbnail` settings are used;
- no `geometry` or `location`: `paths.geometry` and `paths.location` are used;
- no `index`, no `excerpt` in `card`, or an empty excerpt for a record: the index template is still rendered, and supplies the indexed text, or the excerpt, that the definition does not.

## Errors

A mistake in a definition fails the build. The message names the file and, where YAML gives one, the line:

```
search/place.yaml:3: Unknown field "name_valu" (line 3). Did you mean name_value?
search/place.yaml:1: Unknown key "indx". Allowed: index, weights, card, filters, thumbnail, geometry, location. Did you mean index?
search/place.yaml:2: Card key "title" is reserved. Reserved keys: ...
search/place.yaml:2: "{name_value}, {street}" mixes fields from unrelated repeating branches: ...
```

A bad qualifier is reported the same way, with the allowed qualifiers listed.
