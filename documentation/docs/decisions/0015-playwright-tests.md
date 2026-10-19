# 0015. Playwright for browser and end-to-end tests

**Status:** Accepted

## Context
Component and accessibility tests need a real browser. The existing end-to-end suites use Cypress, which does not cover Safari's engine.

## Decision
- Playwright powers the unit-test runner's browser mode for component and accessibility tests, and Playwright Test is used for new end-to-end tests on `next`. The main reason is WebKit coverage.
- The site repos' existing Cypress suites stay as they are until each site migrates.

## Consequences
- Tests run across Chromium, Firefox and WebKit.
- Two end-to-end tools coexist for a while.
