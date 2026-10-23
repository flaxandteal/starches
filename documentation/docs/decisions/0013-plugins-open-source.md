# 0013. Plugins are open source; the setup is the paid service

> Superseded by the add-on layering (2026-10-22): optional features are config-gated bundles and map features, not plugins.

**Status:** Accepted

## Context
Better maps, historic overlays and extra page types are sold as optional extras to small heritage clients. The core is AGPL-licensed, and a paid-licence plugin model would conflict with that.

## Decision
- Plugins are open source like the core. The client pays for setting a plugin up and configuring it, not for a licence.
- A plugin API and plugin packages make this possible, and each plugin brings its own config schema fragment.

## Consequences
- No licensing conflict with the core.
- Plugins can be published and reused freely, and the commercial value is in the setup work and hosting.
