# How {{ product }} is tested

Three layers, each catching a different kind of change.

| Layer | Runner | Where | Catches |
|---|---|---|---|
| Unit | Vitest (jsdom, and node for packages) | `assets/__tests__/`, the root `packages` project | Logic errors in URL handling, config parsing and contracts |
| Browser | Vitest with Playwright (Chromium) | `*.browser.test.ts` | Layout, focus and accessibility problems that need a real browser |
| Golden | Jest | `packages/builder/tests/golden/` | Any change to what the builder writes |

`TESTING.md` at the repository root covers running the unit and browser layers.

## Golden builder tests

The golden tests run the whole builder over the synthetic dataset in `packages/fixtures`: the ETL step for each business data file, then the index step. They do it twice, once public-only and once with private resources included. Everything is built in a temp directory, so the repository stays clean.

The outputs are decoded into readable JSON, sorted, and compared with committed snapshots in `packages/builder/tests/golden/__snapshots__/`:

- the Pagefind records (one per resource, with their metadata)
- the FlatGeobuf features
- the flatbush ids, with Pagefind hashes replaced by the record url
- the `definitions/` file list and per-model resource indexes

Pagefind hashes and other values that change on every build are not snapshotted.

One test records what happens today to a resource with no `resourceinstanceid`: the builder rejects the whole file with a parse error.

### Running them

The tests need the native builder module first:

```bash
npm run build:native -w packages/builder
npm test -w packages/builder
```

### Changing an output on purpose

1. Make the builder change and run the tests. The failing snapshot shows a diff of exactly what changed.
2. Read the diff. Every changed line should be something you meant to change.
3. Update the snapshots: `npm test -w packages/builder -- -u`.
4. Commit the changed `.snap` files with the code change, and say in the commit what changed in the output.

A snapshot diff you cannot explain is a bug, not something to update away.

## The built site, in three browsers

A fourth check works on pages as assembled, not parts. `packages/cli/test/e2e-axe.test.ts` builds a fresh site with the command line tool, serves it, and runs axe and a keyboard pass in Chromium, Firefox and WebKit. Known violations live in `packages/cli/test/axe-baseline.json`; the test fails on a new one and on a listed one that is gone, so the list can only shrink. The site is built once per test run and shared with the other suites that need one (`test/site-chrome.e2e.test.ts`); the site libraries' `npm install` is kept in `node_modules/.cache/e2e-site/`, keyed on the library list and the lockfile, so a rerun only runs `build` and `hugo`. It skips when Hugo or the builder's native module is missing, and the `site-e2e` CI job sets `SITE_E2E_REQUIRED` so that there it cannot skip. What automation cannot prove is in [Audit a site's accessibility](howto-audit-accessibility.md).
