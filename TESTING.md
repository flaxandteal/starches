# Testing

Vitest runs three projects, all configured in `vitest.config.ts`. The builder uses jest, and contracts and fixtures have their own config, so the root run skips them.

| Project | Environment | Files | Use for |
|---|---|---|---|
| `unit` | jsdom | `**/*.test.ts` | pure logic, URL handling, config parsing |
| `packages` | node | `packages/{core,ros-madair,templates,ui-build,cli}/test/**/*.test.ts` | the plain-folder packages, which have no config of their own |
| `browser` | Chromium via Playwright | `**/*.browser.test.ts`, including `packages/components` | anything needing real layout, focus or accessibility checks |

Unit tests live in `assets/__tests__/`. Browser tests sit in `test/` (or next to the code) and must end in `.browser.test.ts`.

## Running

```bash
npx playwright install chromium   # once, for the browser project
npm test                          # builds the CLI (pretest), then all projects, once
npm run test:watch                # watch mode
npm run test:coverage             # all projects with coverage
npx vitest run --project unit     # one project
npm run verify                    # runs the full suite as part of the gate
```

`assets/__tests__/setup.ts` loads the jest-dom matchers for the unit project.

## Accessibility helper

`test/axe.ts` exports `expectNoAxeViolations(el, opts?)`. It runs axe-core with the `wcag2a`, `wcag2aa`, `wcag21aa` and `wcag22aa` tags and throws a summary naming each violated rule and the offending elements. Call it from a `*.browser.test.ts` after mounting the component:

```ts
await expectNoAxeViolations(mountedElement);
```

Automated axe checks do not replace the manual WCAG 2.2 AA audit.

## Coverage ratchet

`vitest.config.ts` sets `coverage.thresholds` (statements and lines) at the measured baseline, rounded down. Coverage covers every file under `assets/`, so the number is low while most files are untested. `npm run test:coverage` fails if it drops below the threshold. When coverage rises, raise the thresholds in the same commit; never lower them.

The CLI tests spawn `packages/cli/dist/bin.js`, so `npm test` builds it first with `npm run build:cli`. Run that yourself before `npx vitest run --project packages`.
