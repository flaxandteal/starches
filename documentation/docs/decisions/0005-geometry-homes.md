# 0005. Where geometry lives

**Status:** Proposed. Pending the slim-feature-file spike (task 016), which measures size and load time before a final decision. (Decision D6, contract C3)

## Context
Geometry is currently copied into several stores, and the card properties are copied into the map features. Filtering on a configured filter fails when only the map is active, because the map features lack it.

## Decision
- The feature file holds the ID, the full geometry (multi-part kept) and only what the map styles on.
- The text index keeps one point for cards, and card fields as structured metadata. Geometry leaves the text index once the map draws from the feature file.
- The spatial index holds one bounding box per resource, not a point, which fixes off-screen anchors.
- Clicking a map feature loads its card from the text index by ID.

## Consequences
- Each piece of data has one home, and the filter bug goes away.
- The decision depends on the spike showing the size and speed are acceptable. If not, this record is superseded.
