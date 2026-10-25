# Template System

{{ product }} renders pages from Hugo layouts and web components. Hugo handles the overall page structure; the components (result cards, the asset page, the map popup) draw the dynamic content in the browser.

## Overview

There are three kinds of template:

1. **Hugo layouts** — HTML page structures in `layouts/`. {{ product }} provides defaults; your site can override them.
{% raw %}
2. **Component templates** — optional HTML overrides for a component, under `components/` in your project folder.
3. **Page templates** — Markdown files that list the fields of an asset page (see [Write a page template](howto-write-a-page-template.md)).

### Provided Hugo Layouts

| Layout | Path | Purpose |
|--------|------|---------|
| Map partial | `partials/starches/map.html` | Map and search results layout |
| Asset partial | `partials/starches/asset.html` | Asset detail page layout |
| Home page | `_default/home.html` | Search home page, written by `init`; renders the map partial |
| Asset page | `_default/asset.html` | Full asset detail page |

These can be used as-is or overridden by placing a file at the same path in your project's `layouts/` directory.

### Filter list template

`filter-list-template.html` in `static/templates/` is plain HTML for one filter pill. The search script fetches it from `/templates/filter-list-template.html` and fills it in, so a site overrides it by placing its own file at that path.

---

## Map Page (`map.html`)

The map page combines an interactive map with search functionality and a results list.

### Required Elements

When overriding the map layout, these elements **must** be present:

#### Search Input

Pagefind attaches to an element with `id="search"`. You can use either:

- An `<input>` tag — for a custom-styled search input:
  ```html
  <input id="search" type="text" placeholder="Search..." />
  ```
- A `<div>` tag — Pagefind will inject its default search UI:
  ```html
  <div id="search"></div>
  ```

Without this element, search will not function.

#### Results Container

```html
<div id="results"></div>
```

Search results are injected into this element. You must also provide a `result-card-template.html` (see below) to control how individual results are displayed.

### Content Page Front Matter

The map page is configured via Hugo front matter in `content/_index.md`, rendered by the `home.html` that `init` writes:

```yaml
---
title: 'Heritage Register'
tabTitle: 'Search: Heritage Register'
url: '/map'                      # Route for the map page (default: /map)
type: '_default'
includeSearch: true
center: "[144, -22.5]"           # Map center [longitude, latitude]
zoom: 4.5                        # Default zoom level
mobileZoom: 3                    # Zoom level on mobile devices
breadcrumbs:                     # Optional breadcrumb navigation
  - name: 'Home'
    url: '/'
  - name: 'Search'
    active: 'true'
search_config:
  useCustomInput: true           # Use custom input (not Pagefind default)
map_config:
  defaultBasemap: "vector"       # ID of the default basemap
  basemaps:                      # Available basemap layers
    - id: "vector"
      label: "Map"
      config:
        type: "arcgis-vector"    # Basemap type
        url: "https://..."       # Tile server URL
        attribution: "..."
    - id: "aerial"
      label: "Aerial"
      config:
        type: "raster"
        tiles: "https://.../{z}/{y}/{x}"
        attribution: "..."
  overlays:                      # Optional overlay layers
    - id: "cadastre"
      label: "Cadastral Parcels"
      visible: false             # Hidden by default
      config:
        type: "wms-export"
        tiles: "https://...?bbox={bbox-epsg-3857}&..."
---

Content below front matter appears on the page (e.g. cultural advice notices).
```

### Map Configuration Options

**Basemap types:**
- `arcgis-vector` — ArcGIS vector tile server
- `raster` — Standard raster tile URL with `{z}/{y}/{x}` placeholders

**Overlay types:**
- `wms-export` — WMS/ArcGIS export endpoint with `{bbox-epsg-3857}` placeholder

---

## Asset Page (`asset.html`)

The asset page draws a record from its model's page template, `<projectFolder>/pages/<graph slug>.md`, compiled into a page plan at build time (see [Write a page template](howto-write-a-page-template.md)). Each `## Section` of the template becomes a tab of `<slug>-record-tabs`, and a template can place one section on its own with `<slug>-record-section name="<section-slug>">` (see [Components](reference-components.md#the-asset-page)). A model with no page template shows its title and a notice, and the build warns naming the model.

---

## Result Card

The map page's results render through `<slug>-result-list` and `<slug>-result-card`. To change a card, override the component's `result-card.html` (see the migration notes). Available variables:

| Variable | Description |
|----------|-------------|
| `url` | URL to the asset detail page for this resource |
| `slug` | Slug identifier for the resource |
| `title` | Resource title or display name |
| `thumbnailURL` | URL for the thumbnail image (if available) |
| `excerpt` | Text generated during indexing from the index template |
| `location` | Coordinates of the resource on the map |

---

## Map Popup (`components/map-popup.html`)

The popup that appears when clicking a marker is the `<slug>-map-popup` component, a component. Override it with `components/map-popup.html` and `.css` under your project folder (see the migration notes). Available fields: `title`, `excerpt` (markdown, bind with `data-markdown`), `url`, `location`, and any field your `popupFields` adds.

---

## Markdown Templates

The asset page reads only page templates. To bring over an old Handlebars markdown template such as `heritage-asset-public-hb.md`, convert it with the CLI's `template convert` command and finish the `<!-- TODO -->` comments it leaves (see [Write a page template](howto-write-a-page-template.md)).

{% endraw %}
