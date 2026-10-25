# 0005. Where geometry lives

**Status:** Accepted, with a condition. The slim-feature-file spike (task 016) shows the slim file is much smaller and faster to read, but a map that still draws markers from card data pays up to 300 fragment requests per viewport. Slim becomes the default only once markers are drawn from the feature file. (Decision D6, contract C3)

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

## Spike results
The builder option `slimFgb` writes `{hash, regcode, filters, category}` per point. The frontend reads a feature that has a `hash` and no `meta` as slim, and loads its card from the record's Pagefind fragment. The default output is unchanged.

Measured by `bench/search.bench.ts` on the 5,000-point synthetic set (`bench/synthetic.ts`). Machine: Intel Core i7-1370P, Linux x86_64, Node 25.2.1, vitest bench under jsdom. Times are means of one run and vary by about a factor of two between runs on this machine, so compare the ratios.

| Measure | Fat (today) | Slim |
|---|---|---|
| FGB bytes, all 5,000 points | 6,599,840 | 800,200 |
| FGB bytes gzipped, all 5,000 points | 922,239 | 150,204 |
| FGB bytes, region viewport (1,253 points) | 1,654,136 | 200,680 |
| Marker fragments for the viewport (300 requests, gzipped) | 0 | 98,306 |
| Viewport total bytes, including marker fragments | 1,654,136 | 298,986 |
| Bytes for one popup card | 0 | 328 |
| FGB deserialize, region viewport | 8.6 ms | 5.1 ms |
| Card data, per feature | 0.0003 ms (in memory) | 0.35 ms (decode only) |
| Card data for 300 markers | 0 | 60 ms (decode only) |

How to read this:
- **The JS writer adds no spatial index**, which the native `reindexFgb` adds later. A region read is therefore modelled as a file holding only the region's features, and whole-file figures are for all 5,000 points.
- **Network is not modelled.** The slim viewport is 300 extra requests. The decode figures are CPU only.
- **Synthetic fragments compress far better than real ones.** The text repeats ten words, so 328 bytes per fragment is a floor; the fat file's per-feature bytes (about 1,320) are the more reliable figure.
- **Quartz** has 7,677 points. At the measured bytes per feature, the FGB is about 10 MB fat (the live file is 12 MB) and about 1.2 MB slim. Gzipped, about 1.4 MB against 0.23 MB.

## Decision
Adopt the slim feature file, but not yet as the default.
- **Per feature it wins.** The file is 8 times smaller and reads about 1.7 times faster.
- **The map-only marker path loses today.** `search.ts` calls `data()` for up to `maxMapPoints` (300) results to build markers from `meta.location`, `meta.title` and the excerpt. In slim mode each is a fragment request. That is 300 requests and about 60 ms of decoding on every viewport change, against none today. Speed is the deciding criterion, so slim must not become the default while markers need card data.
- **So the condition is:** slim becomes the default when the map draws markers from the feature file (tasks 041 and 042), which needs only the point and `category`. Cards then load by hash on click, which costs one 328-byte-or-larger request.

## Consequences for later tasks
- **041 and 042** (spatial provider, viewport) draw markers from the feature file, which removes the 300 fetches. They then flip `slimFgb` on by default. Done in 168: markers come from the Flatbush index (065), and the map reads the feature file once and keeps it.
- **044** (Pagefind provider) owns card-by-hash. It should absorb `assets/pagefind-fragment.ts`, which already caches by hash and decodes both fragment forms.
- `SearchManager.getDocByHash` called `loadChunk`, which Pagefind's module does not export and which loads index chunks, not fragments. It now uses the fragment loader.
- `nearest()` and the clicked-feature handler still read `regcode`, so slim keeps it.
