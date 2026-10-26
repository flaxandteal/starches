# Audit a site's accessibility

Automated checks find roughly a third of WCAG problems. This page lists the rest, to check by hand before you publish or change a site's accessibility statement.

## What runs automatically

`packages/cli/test/e2e-axe.test.ts` builds a fresh site, serves it, and in Chromium, Firefox and WebKit runs axe (WCAG 2.2 AA tags) on the search home page, the map page after a search, an asset page and the asset list. It also tabs through the map page and checks that search, a result and a map control are reached in order, that focus is never stuck, and that every focused element shows a change in outline or shadow and stays in view.

`packages/cli/test/axe-baseline.json` lists today's known violations, each with its page, rule, selector and WCAG criterion. The test fails on a violation that is not listed, and on a listed one that no longer occurs, so the list only shrinks. To regenerate it after a fix, run the test with `UPDATE_AXE_BASELINE=1`, then read the diff: an entry must only disappear.

To run it against your own overrides, point the same checks at your built output: an override that drops a label fails there as it would here.

## Check by hand

Work through search, then a result, then the detail page, then back, each time.

| Check | Criterion | How |
|---|---|---|
| Screen reader, NVDA with Firefox | 1.3.1, 4.1.2 | The result count is announced after a search. Each result link, map control and tab has a name and a role. Returning from the detail page puts you back where you were. |
| Screen reader, VoiceOver with Safari | 1.3.1, 4.1.2 | The same path. |
| Zoom to 400% and reflow | 1.4.10 | At 1280 px wide and 400% zoom nothing needs horizontal scrolling except the map. |
| Text spacing | 1.4.12 | Apply the text-spacing bookmarklet. No text is cut off or overlaps. |
| Focus not obscured | 2.4.11 | Tab through each page with any sticky header or cookie banner showing. The focused element is never fully hidden. |
| Target size | 2.5.8 | Controls are at least 24 by 24 CSS pixels, or have that much space around them. |
| Dragging alternatives | 2.5.7 | Every drag has another way: the map pans with its buttons and the arrow keys, and the polygon tool can be done with clicks. |
| Consistent help | 3.2.6 | Contact and help links sit in the same place on every page. |
| Redundant entry | 3.3.7 | Nothing asks for the same information twice in one visit. Search terms and filters survive the trip to a detail page and back. |
| Reduced motion | 2.3.3 | With the operating system set to reduce motion, result cards do not slide or fade. |

## Where the results go

Record what you found, with the date and who tested, in the site's accessibility statement. See [Publish an accessibility statement](howto-publish-an-accessibility-statement.md). Failures that automation also finds belong in `axe-baseline.json` until fixed.
