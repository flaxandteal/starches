# 0014. Basemap presets in site config

**Status:** Accepted (contract C4)

## Context
Each site pastes full basemap definitions into page front matter. With nothing set the map has no basemap, a default basemap id can match nothing, and attribution can be empty, which the OpenStreetMap licence does not allow.

## Decision
- Basemaps and overlays are defined in site config. A page overrides only what differs, such as centre, zoom and which overlays are on.
- Built-in presets, referenced by ID, cover a small set of free global services with correct attribution. One preset is the default, so a new site has a working map with no config.
- Regional services are full definitions in a site's config, or presets from a small regional plugin. The catalogue grows with clients.
- Schema rules: the default basemap must match a defined ID, attribution is required for every basemap and overlay, and API-key placeholders are filled from environment variables at build time.

## Consequences
- New sites start from config alone.
- The catalogue stays small until a second client needs a regional service.
