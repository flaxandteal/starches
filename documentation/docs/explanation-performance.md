# How {{ product }} keeps its speed

Speed is the top priority, so a change that makes a measured path slower does not merge. Two kinds of check enforce that.

## What is measured

| Measure | Where | How it is gated |
|---|---|---|
| Bundle bytes per page | `npm run verify` | Each page type is built minified the way `build` writes it, with every component it can use and every add-on switched on, and everything the page loads (its scripts and their shared chunks) is summed and compared with `bench/budgets.json`. Pages without a page bundle (`index`) and the component bundles are measured on their own. Over budget, or no budget, fails. |
| Viewport filter | `bench/search.bench.ts` | `FlatbushManager.filter` over 5,000 generated points, at city, region and whole-map sizes, and ten refilters in a row. |
| Search join | `bench/search.bench.ts` | The step that keeps search results inside the viewport, over 1,000 generated results. |
| Asset render | `bench/render.bench.ts` | Alizarin's `MarkdownRenderer.render` in Node for the largest and a typical fixture record. |
| WASM calls per render | `bench/render.bench.ts` | Every call into Alizarin's WebAssembly module during one warm render. More calls than the baseline fails. |

Bundle bytes are deterministic. They need no timing, network or native module, so they run in every `verify`. The 4.4 MB Alizarin WASM file is fetched separately at run time and is not part of the bundle bytes.

The timings run in the `bench` workflow on pull requests to `next`. Each bench is scored as a ratio to a fixed CPU loop (`calibrate: loop`) run in the same job, using the median of five runs. A ratio more than 10% above the one in `bench/baseline.json` fails. Milliseconds are printed for information only, because runners differ in speed.

Builder run time is not gated: it needs the native module, and a timing over 50 fixture records says nothing about real sites.

## Run it locally

```bash
npm run verify                 # includes the bundle size table
npm run bench                  # prints every bench
```

To compare with the baseline the way CI does, run the bench several times and pass the outputs to the comparison:

```bash
for i in 1 2 3 4 5; do
  BENCH_OUT=/tmp npm run bench -- --outputJson /tmp/bench-$i.json
done
node scripts/bench-compare.mjs /tmp/bench-*.json --wasm /tmp/wasm-calls.json
```

Timings are noisy on a busy machine. If a local run fails, run it again when the machine is quiet before trusting the result.

## Reading a failure

- `verify` prints a table of page or bundle, bytes, gzip, budget and delta. A row marked `OVER` names the one that grew. Budgets and `OVER` count raw minified bytes; the gzip column is what visitors download, so judge a raw increase by it (whitespace in readable stylesheets adds raw bytes but almost no gzipped ones).
- `bench-compare` prints one row per bench with the ratio, the baseline and a verdict: `ok`, `FAIL`, or `new` for a bench not yet in the baseline. A `new` bench never fails. The same output is uploaded as `bench-results.json`.
- A WASM calls row that fails means a render now crosses into WASM more often, even if the time looks fine.

## Raising a budget or rebaselining

Both are deliberate commits, reviewed like code.

To raise a bundle budget, edit the number in `bench/budgets.json` in the same pull request that grows the bundle, and say why in the description. For example, to allow the map page to grow to 1,340,000 bytes, change `"map": 1338326` to `"map": 1340000`.

To rebaseline the timings after an intended change, run the bench five times as above, then:

```bash
node scripts/bench-compare.mjs /tmp/bench-*.json --wasm /tmp/wasm-calls.json --write
```

This rewrites `bench/baseline.json`. Commit it with the change that moved the numbers.
