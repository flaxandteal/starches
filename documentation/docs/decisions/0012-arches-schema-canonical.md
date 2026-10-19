# 0012. The Arches schema is the canonical model

**Status:** Accepted

## Context
The pieces of the system talk through contracts rather than each other's code, so there must be one agreed data model underneath them.

## Decision
- Every input is transformed into Arches graphs and tiles. The Arches schema is good, graphs can be changed to fit most datasets, and this is not expected to change soon.
- Alizarin stays the frontend data layer, with no generic data-adapter abstraction over it.
- The one seam we keep is the builder's input side, which is pluggable. A different output schema later would mean new builder outputs plus a new frontend data provider. The contracts leave room for that without building it.

## Consequences
- Data already published is Arches-shaped, which makes a move to full Arches smooth.
- We do not carry the cost of an adapter layer we do not need.
