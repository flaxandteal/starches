# 0016. Licence for the contracts package

**Status:** Open. This is a decision for the project owner.

## Context
The contracts package holds the types, schemas, manifest schema and validators that both the builder and the frontend depend on. The wider project is AGPL-licensed, and pull requests are accepted under MIT to keep relicensing possible.

## Options
- **MIT.** Third parties can target the output formats without taking on the AGPL, which helps outside tools and plugins adopt them. It gives up copyleft on this one package.
- **AGPL, like the rest.** Consistent with the project, but a third party building against the formats must comply with the AGPL.

## Decision
None yet. The lean in planning was towards MIT, but it was explicitly left as a call to make.

## Consequences
Until it is decided, the package should not be published for outside use.
