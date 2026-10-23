# 0010. Installing into an existing project; optional libraries are plugins

> Superseded by the add-on layering (2026-10-22): optional features are config-gated bundles and map features, not plugins.

**Status:** Accepted (contract C13)

## Context
Sites should adopt the tool the way they adopt any other: install it, set the project up, build. Today several libraries are imported by the source but installed only by the sites.

## Decision
- One umbrella package provides the CLI, builder, components and Hugo integration, so a site installs one thing.
- An `init` command scaffolds the project folder and never overwrites an existing file. A `build` command produces the output, and any static site generator reads it.
- Hugo integration comes from `node_modules` through module mounts, so no Go module import is needed. The old module path keeps working during migration.
- The base install carries no optional feature libraries. PDF export, map drawing, the image carousel and ArcGIS vector basemaps each become a plugin with its own dependency.

## Consequences
- The base must build and run without any plugin installed.
- Features that need those libraries are opt-in per project.
