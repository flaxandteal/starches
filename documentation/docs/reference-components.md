# Components reference

## Getting the site instance

A component never looks at `window` for the site instance (`provide`, `get`, `on`, `emit`). It reads it through `@lit/context`, from `packages/components/src/context.ts`:

- `instanceContext` is the context key, `Symbol.for('<slug>:instance')`. The key is a global symbol so that two bundles that each carry a copy of the module still match.
- `provideInstance(element, instance)` makes the instance available to everything below `element` (a plain element such as `document.body` works) and returns the `ContextProvider`; `setValue` on it replaces the instance and subscribed components update.
- `consumeInstance(this)` in a component's field or constructor returns a `ContextConsumer` (subscribed); read `.value`. With no provider above it, the host emits one `<eventPrefix>error` event and `.value` stays undefined.

```ts
class Example extends LitElement {
  instance = consumeInstance(this);
}
```

A component only calls `get(name)` for a name its config says exists: `get` waits for a `provide` and never resolves for a name never provided.

## Writing or overriding a component

Components use standard (TC39) decorators, not `static properties` or a constructor that sets defaults. Reactive properties are `accessor` fields with their default beside them:

```ts
import { LitElement, html } from 'lit';
import { property, state } from 'lit/decorators.js';
import { define } from './define.js';

export class Greeting extends LitElement {
  @property({ attribute: 'greeting-label' }) accessor label: string = 'Hello';
  @property({ attribute: false }) accessor data: Record<string, unknown> = {};
  @state() accessor open: boolean = false;
  @property() accessor note: string | undefined;

  render() {
    return html`<p>${this.label}</p>`;
  }
}

define('greeting', Greeting);
```

- An `accessor` cannot be optional (`note?: string`); write `string | undefined` instead.
- The tag comes from the configurable element prefix, so a component registers through `define()` and not `@customElement`. Each module also adds an `HTMLElementTagNameMap` entry keyed by that prefix.
- The decorators are lowered by esbuild, so every bundle builds with `target: 'es2022'` or lower (`buildUi` and Vitest both do). A target of `esnext` leaves `accessor` in the output and browsers reject it.
- When one function makes several classes with decorators, make each in its own function call (see `layoutOnlyElement` in `layout.ts`). In a loop, esbuild shares the lowered private field between the classes.

## One components bundle per page

Every page type loads its components in one bundle, so Lit loads once. `build` writes the bundle, `<slug>-<page>.js`, with the components that page's template places (`packages/ui-build/src/pages.ts` lists them), and the page partial links it:

```go-html-template
{% raw %}
{{ partial "<slug>/page-scripts.html" (dict "page" . "type" "map") }}
{% endraw %}
```

Every page also loads `<slug>-chrome.js`, the page chrome (below), from `baseof.html`. A site template that places a component its page type does not list gets no code for it: add the component to that page in `pages.ts`, or use a page template (`<projectFolder>/components/<name>.html`), whose support is in the map and asset bundles.

## The result list

`<slug>-result-list` (module `components/result-list`) renders an ordered list of result cards and loads each card only when it scrolls into view. It takes four properties and reads no state of its own:

- `ids: string[]`: the results in ranking order. Setting a new array cancels loads still pending from the old one; a late response is dropped. A card whose id is in both arrays keeps its element and its loaded data; removed cards go. Cards in or near view move with the change: kept cards slide to their new place, new cards fade in and removed cards fade out, each over 400 ms (Web Animations API). A change mid-motion cancels it and starts from where each card is. Off-screen cards move instantly, and under `prefers-reduced-motion` the update is instant.
- `load: (id) => Promise<card data>`: called once per visible card, never for one out of view. `TextSearch.getById` fits.
- `focusId`: scrolls that result into view, loads it, and moves keyboard focus to its title link (for returning from a detail page).
- `selectedId`: the record selected on the map. Its card gets `aria-current="true"` and the part `selected`, and after every `ids` change it is scrolled into view (nearest edge), so cards added around it never push it out of sight. It keeps its place in the order; the list never adds a card that is not in `ids`. Its title link takes focus once, when it is first selected, and only if focus was on the page body or in the list. When an `ids` change leaves it out, the list fires `<eventPrefix>deselect` (bubbles, composed) and marks nothing; the owner decides whether that clears the selection.

The map search page drives `selectedId` from the site instance's `select` event: "View on map" on a card, a marker click and the map's feature list each select their record, closing that record's popup clears it, and a `deselect` from the list clears it only once the map has stopped moving, so the views passed through during a fly do not count.

The selected card's default style is a 3px outline in `color.border.strong`. A site restyles it from page CSS with `<slug>-result-list::part(selected)`; the view-on-map link stays in the site's own card markup.

Visibility is measured against the nearest ancestor that really scrolls (its content is taller than its box), or the viewport when none does. An ancestor that has `overflow: auto` but grows to fit the list is skipped, so it does not make every card count as visible. Placeholders are `aria-hidden` and the list is `aria-busy` until the first card arrives; the result count is announced by the count component, not by the list.

## The result count

`<slug>-result-count` (module `components/result-count`) announces how many results are showing. It always renders a `role="status"` region (polite live region), empty until `shown` is set, so the first count is announced. Setting the same count again changes nothing in the DOM, so readers do not announce it twice. Numbers are bound as text.

| Property | Attribute | Meaning |
|---|---|---|
| `shown` | `shown` | Number of results showing; nothing renders while unset. |
| `total` | `total` | Total results, used by the "first of" message. |
| `first` | `first` | Boolean: the list is cut short, so use the "first" messages. |
| `labelAll` | `label-all` | Default `Showing all {shown} search results`. |
| `labelFirst` | `label-first` | Default `Showing first {shown} search results`. |
| `labelFirstOf` | `label-first-of` | Default `Showing first {shown} / {total} search results`. |

Parts: `count`. Tokens: `color.text.default`, `font.size.base`. Events: none. Page template name: `result-count`, bound to `shown`, `total` and `text` (the message as plain text).

## The notice

`<slug>-notice` (module `components/notice`) is a `role="status"` message with an optional action. Put a `<button data-action="...">` or link inside the element; it shows beside the message, and its handler stays in `csp-actions.ts`. Nothing shows until `message` is set.

| Property | Attribute | Meaning |
|---|---|---|
| `message` | `message` | The text to show. |

Parts: `notice`, `message`. Slot: the default slot holds the action. Tokens: `color.border.strong`, `color.text.default`, `space.sm`, `font.size.sm`. Events: none. Page template name: `notice`, bound to `message`.

## The credit

`<slug>-credit` (module `components/credit`) is the "built by" link to the company named in `brand.ts`. The boolean `hidden` attribute turns it off.

| Property | Attribute | Meaning |
|---|---|---|
| `label` | `label` | Text before the company name; default `Built by`. |

Parts: `credit`, `link`. Tokens: `color.text.muted`, `color.text.link`, `color.text.link-hover`, `color.text.link-visited`, `font.size.sm`. Events: none. Page template name: `credit`, bound to `label`, `name` and `url`.

## The page chrome

Five components draw the parts every page shares. Their module is `components/<name>`, and each is overridable with `<projectFolder>/components/<name>.html|css`, `data-light-dom` included (see [Customise a component](howto-customise-a-component.md)). `build` bundles them as their own page type, `<slug>-chrome.js`, which the `baseof.html` that `init` writes loads on every page; its Lit code is shared with the page bundles. Each draws from the chrome tokens (`header`, `footer`, `breadcrumb`, `page-header`) and is laid out by container width, never the viewport. Events: none.

Lists of links (`links`, `trail`) are JSON attributes of `{ "label", "url" }` objects. A URL whose scheme is not http(s) or mailto is dropped. In Hugo, the `site-header.html` and `site-footer.html` partials fill them from `site` in the site config (see [Configuration](configuration.md#one-siteyaml)). Without that key they fall back to Hugo's `title`, `menus.main` and `menus.footer`; the header then falls back to a Home link, and the footer to the accessibility page. The header's heading is the home page's `title`. On a page with `includeSearch`, the partial puts the map's search box and filters in the header's `search` slot; other pages get the form. A plain site writes the same attributes in its own HTML.

| Component | Attributes | Slots | Parts | Page template data |
|---|---|---|---|---|
| `<slug>-skip-link` | `target` (id, default `main`), `label` (default `Skip to main content`) | none | `link` | `href`, `label` |
| `<slug>-site-header` | `name`, `href` (default `/`), `logo` (image URL, shown in place of the name), `logo-alt` (default the name), `links`, `nav-label` (default `Main`), `heading` (the register's name; shows the second row), `heading-href` (makes the heading a link there instead of the page's `h1`), `search-href` (a form that opens that page with `searchTerm`), `search-position` (`start`, `center` or `end`), `search-label` (default `Search the records`) | `nav`, `search` | `header`, `top`, `bar`, `home`, `logo`, `nav`, `lower`, `register`, `heading`, `search`, `search-form` | `name`, `href`, `logo` (`src`, `alt`), `links`, `navLabel`, `heading`, `headingHref`, `searchHref`, `searchPosition`, `searchLabel` |
| `<slug>-breadcrumbs` | `trail`, the last entry being the current page; `label` (default `Breadcrumb`) | none | `nav`, `list` | `label`, `earlier`, `current` |
| `<slug>-page-header` | `heading` (the page's `h1`), `lead` | `actions` | `header`, `text`, `heading`, `lead` | `heading`, `lead` |
| `<slug>-site-footer` | `links`, `nav-label` (default `Footer`) | `links`, `credit` (default `<slug>-credit`) | `footer`, `bar`, `nav` | `links`, `navLabel` |

- The skip link stays hidden until it has focus. The element it names needs `tabindex="-1"` to take focus; the scaffolded `baseof.html` has `<main id="main" tabindex="-1">`.
- The header and footer are the page's `banner` and `contentinfo` landmarks, and their links sit in a labelled `nav`. Inside the footer, the link and muted-text tokens point at the footer's, so the credit reads on the dark band.
- The breadcrumbs mark the current page with `aria-current="page"` and give it no link. The separator is drawn by CSS, so screen readers do not announce it.

## The asset sections

`<slug>-section`, `<slug>-nodegroup` and `<slug>-field` (modules `components/section`, `components/nodegroup`, `components/field`) display a planned page: the `RenderedSection`, `RenderedGroup` and `RenderedField` values from `<npmScope>/templates`. Set each one's `data` property; the section renders its groups with `<slug>-nodegroup`.

| Element | `data` | Renders |
|---|---|---|
| `section` | `RenderedSection` | A `<section>` labelled (`aria-labelledby`) by its `<h2>`, an "Open all / Close all" button when it has two groups or more, then its groups and HTML blocks. |
| `nodegroup` | `RenderedGroup` | An open `<slug>-accordion` whose summary is an `<h3>` (its `icon` class on a decorative `aria-hidden` span), then one `<dl>` per row of fields; text items are paragraphs. |
| `field` | `RenderedField` | A `<dl>` with the label as `<dt>` and each value as a `<dd>`. |

Values by kind: `text` is plain text, `date` is a `<time datetime>`, `link` is an `<a>` through `safeUrl` (an unsafe address shows as text), and `markdown` values and HTML blocks go through DOMPurify before they reach the page.

Heading levels are fixed (h2 for sections, h3 for groups) because the asset page's `h1` is the record title. A site whose layout needs other levels replaces the markup with a page template.

Parts: `section`, `title` (section and group), `open-all`, `icon`, `row`, `text`, `field`, `label`, `value`, `list`. Tokens: `color.text.default`, `color.text.muted`, `color.text.link`, `color.text.link-hover`, `color.text.link-visited`, `font.family.heading`, `font.size.lg`, `font.size.sm`, `space.sm`, and `button.*` for the open-all button. Events: none. Page template names, bound to the element's `data`:

- `section`: `title` and `blocks`.
- `nodegroup`: `title`, `icon` and `rows`; each row has `items` (a field item has `label` and `values`, each value `text`, `kind` and `href`).
- `field`: `label` and `values`. It applies inside the `<dl>` of both `field` and `nodegroup`, so write `<dt>` and `<dd>` elements.

### The accordion

`<slug>-accordion` (module `components/accordion`) is one collapsible item on native `<details>` and `<summary>`, so the browser handles the keyboard (Enter and Space on the summary) and announces the open state; no script mirrors it. Put the heading in the `summary` slot and the body in the default slot. The `open` attribute opens it and reflects the item's state. The nodegroup draws each group through it, open.

A section with two groups or more shows an "Open all / Close all" button above them. It opens or closes every accordion in that section, including any opened or closed by hand, and its label says what the next click does. Another component can offer the same control with `OpenAllController` from the same module: call its `toggle()` from a button, and read `open` for the label.

Parts: `details`, `summary`, `body`. Tokens: `accordion.border`, `accordion.padding`, `accordion.summary.background`, `accordion.summary.text`, `accordion.icon`, `radius.default`, `space.sm`. The +/− icon turns as it changes, and stops under reduced motion. Events: none. A site restyles it with `accordion.css`; replacing the markup is done in `nodegroup.html`, as Quartz does.

## The asset page

`<slug>-asset-page` (module `components/asset-page`) wraps an asset page and hands its record to the elements below it through `@lit/context`. It has no styling (`display: contents`) and renders a `<slot>`. The page script sets its `record` property (an `AssetRecord`: `id`, `graphId`, `title`, `publicView`, `markdown` (the full view only), `nodes`, `images`, `navigation`, `content`); a record set before the element is defined is kept. Furniture reads it with a `ContextConsumer` on `recordContext` from `components/context`. Define `asset-page` before the furniture that reads it: a consumer that connects before any provider exists is never told about one added later.

The base `asset.html` puts the page in four plain areas, `data-area="header"`, `main`, `aside` and `actions`; the theme lays them out.

The record content comes only from `record.content`, the model's page plan rendered by `renderPlan`. `asset.render` and `asset.useCardRendering` are retired, and setting either is a config error saying so.

`<slug>-record-tabs` (module `components/record-tabs`) shows each section of the plan as a tab, following the WAI-ARIA tabs pattern: the selected tab is the only tab stop, the arrow keys move between tabs and wrap at the ends, Home and End go to the first and last, and a click selects. Each panel holds a `<slug>-record-section` for its section. The base `asset.html` places it in `main`. Attributes: `label` names the tab list, and `empty-label` is the text of the `<slug>-notice` shown when the model has no page plan. Parts: `tablist`, `tab`, `panel`. Tokens: `tabs.gap`, `tabs.tab.text`, `tabs.tab.background`, `tabs.tab.border`, `tabs.active.text`, `tabs.active.background`, `tabs.indicator.color`, `tabs.indicator.width`, `space.sm`, `space.md`.

`<slug>-record-section name="<section-slug>"` (module `components/record-section`) draws one section of the plan as a `<slug>-section`, so a template can place a section outside the tabs. The name is the section's title in lowercase with words joined by hyphens: `## Asset Location` is `asset-location`. It draws nothing while the record has no section of that name.

`<slug>-record-content` (module `components/record-content`) draws every section one after another, with no tabs; it renders nothing while `content` is unset.

`<slug>-pdf-export` builds its document from `record.content`: the title, then each section heading, then each group as a header with its fields as label and value rows.

## Related records

`<slug>-relations` (module `components/relations`) lists the current record's related records, one native `<details>` per relationship (open by default; Enter and Space toggle it). It reads the record from the asset page provider and the `relations` and `modelName` values from the site instance, so it is only for sites with `ros_madair` set; it is not in the default component set, so a CLI-built site lists it; the base `asset.html` places it in `aside` and registers it only inside that condition, and `get('relations')` never resolves on a site without it. The fetch is a `@lit/task` keyed on the record id and runs on page load: a named spinner while it is pending, nothing when there are no relations or the provider fails. It renders in light DOM with the `related-resources-banner__*` class names so theme CSS applies, including the size of the `<summary>` targets. Links are `?slug=…`, with `&full=true` outside the public view. The `label` attribute is the heading text.

## The treegrid

`<slug>-treegrid` (module `components/treegrid`) shows rows of data as a tree you can open and close, following the W3C APG treegrid pattern. It takes three properties:

- `data: { ariaLabel?, columns, rows }`:
  - `columns` is `{ label, width? }[]`.
  - Each row is `{ cells?, children?, expanded?, value? }`. A row with `children` can be opened and starts open unless `expanded` is `false`.
  - A cell is either a string or `{ text, title?, className?, pill?, href? }`. `href` goes through `safeUrl`.
  - Setting new data closes and opens rows as the data says again, and gives the first row the tab stop.
- `renderRow: (row, level) => content[]`: the row hook. It returns what to show in each cell, one entry per column, as a string or a Lit template, and the element puts each in its `<td>`. Use it when the plain cells are not enough: markdown values or a button in a cell. `row.value` carries whatever the hook needs; the element never reads it. A click handler in the hook's own template replaces the old record grid's `onLinkClick`.
- `label` (attribute): the grid's accessible name. If it is not set, `data.ariaLabel` is used, and then "Tree Grid".

`toggleExpandAll()` opens every row; called again, it puts the rows back as the data starts them. It returns `true` while every row is open.

The keyboard and focus behaviour is the `TreegridNavigation` controller (`controllers/treegrid-navigation.ts`):

- **One tab stop.** At first it is the first row. After that it is the row last focused, and the links and buttons in that row join the tab order.
- **Up and Down** move between the rows that are showing.
- **Right** opens a closed row, then moves into its cells.
- **Left** closes an open row, then moves to its parent; from a cell, it moves one cell left and then back to the row.
- **Home and End** go to the first and last row, or to the first and last cell when focus is in a cell.
- **Control+Home and Control+End** go to the first and last row, keeping the column.
- **Enter** in a row's first cell opens or closes the row. Enter anywhere else, such as on a link, is left to the browser.
- **Mouse:** clicking the arrow, or double-clicking a row, opens or closes it.
- Arrows held with Shift, Alt or Meta are ignored, and so is the browser's own handling of Left, Right, Home and End in an `<input>`.
- There is no type-ahead: none of the old grids had it.

How the old grids map onto it:

- **The graph page** (`<graph-treegrid>`): its data is already this shape, so it sets `data` as it was and the default cells draw it.
- **The record page's full view** (`<tree-grid>`):
  - one row per node, its name, value, alias, datatype and path held in `value`;
  - a `renderRow` hook draws them, the value as markdown, with a Raw button;
  - lists of more than five values start with `expanded: false`;
  - "Show all nodes" builds the rows with the empty nodes merged in from the graph skeleton;
  - "Expand all nodes" is `toggleExpandAll()`.

  The full view (`packages/record/src/debug-view.ts`) owns the two buttons and the raw-value dialog.
- **`<relations-treegrid>`** is a wrapper that turns `{ outgoing, incoming, resolveModelName }` into two groups of rows. It keeps its unprefixed tag and its `aria-label` attribute for external projects (MIGRATION-NOTES 52).

A site that places either element in its own templates lists it in `components` (`treegrid`, `relations-treegrid`); neither is in the default set.

```ts
// before: <graph-treegrid>
const grid = document.createElement('graph-treegrid');
grid.setAttribute('aria-label', 'Graph structure');
grid.data = { columns, rows };

// after
import '@<scope>/components/treegrid';
const grid = document.createElement('<slug>-treegrid');
grid.label = 'Graph structure';
grid.data = { columns, rows };
```

Styles use the `color.surface.*`, `color.text.*`, `color.action.primary*` and `color.border.strong` tokens. Each level indents its first cell by 2.5ch, down to 30 levels.

## The search trail and the result pager

`<slug>-search-trail` (module `components/search-trail`) lists the search that led to the record (term, filters, map area) and links back to it. `<slug>-result-pager` (module `components/result-pager`) shows Previous, "Result n of m" and Next. Both read `record.navigation` from the asset page provider and place nothing themselves from page code. Text is bound through Lit, so a term containing markup shows as text. The page script fills `navigation` from the saved search context; the elements never read search state.

Each is a `<nav>` with its own accessible name (`label`, default "Search trail" and "Search results"), so a page with two pagers should give the second a different `label`. The pager shows nothing while `navigation.total` is unset; the trail then shows only the back link. A missing neighbour is plain text, never a dead link.

The template supplies the links it wants styled as slotted children: `<a slot="prev">` and `<a slot="next">` in the pager, `<a slot="back">` in the trail. The component sets their `href` (and `rel` on the pager's); with none, plain default links render. Attributes: pager `label`, `prev-label`, `next-label`, `result-label`, `of-label`; trail `label`, `back-label`, `search-label`, `area-label`.

Parts: pager `pager`, `prev`, `next`, `position`; trail `trail`, `back`, `list`. Tokens: `color.text.default`, `color.text.link`, `color.text.link-hover`, `color.text.link-visited`, `color.text.muted`, `space.sm`, `space.md`. Events: none. Page template names `search-trail` (bound to `term`, `filters` as `name` and `values`, `area`, `backHref`) and `result-pager` (`position`, `total`, `prevHref`, `nextHref`, `prevLabel`, `nextLabel`).

## The image gallery

`<slug>-image-gallery` (module `components/image-gallery`) shows the record's images in a Swiper carousel. It reads the images from the asset page provider; outside one, set its `images` property, or its `images` attribute to a JSON list of `ImageInput`s (the `gallery` shortcode does this). It renders into the page, not a shadow root, so Swiper's stylesheet and the theme style `.swiper`, `.swiper-slide` and the classes you add on the element. With no images it hides itself.

With `show-modal`, each slide is a `button.slide-open` that opens the image modal (below), which the gallery places itself; the page needs no modal markup. The `hero` config moves on every 6 seconds and has a `button.autoplay-toggle` ("Pause slideshow" / "Play slideshow"). It starts paused when the visitor prefers reduced motion.

Attributes: `config` (`hero` by default, or `coverflow`), `show-modal`, `count` (show that many images, chosen at random), `images`. Swiper is provided by the site (like MapLibre's plugins, it is left out of the bundle and resolved from the site's `node_modules`); the repository installs it as a dev dependency for tests and type checks only. The element is not in the default component set: a site lists `image-gallery` in its components, and the Hugo asset template registers it for the asset page. Events: none.

## The image modal

`<slug>-image-modal` (module `components/image-modal`) is the larger view the gallery and the figure open. It is not placed on its own. Its `images` property is a list of `ImageInput`s, and `show(index)` opens a modal `<dialog>` on one of them: the image (or, for a `video/*` type, a video with controls), its caption, Previous and Next (with more than one image; the arrow keys step too), "Download original" and "Download reduced image", and Close. The dialog is named by the caption, which is a polite live region, so stepping announces the new caption. The rest of the page is inert while it is open. Escape, Close or a click on the backdrop closes it, and focus goes back to what opened it.

Parts: `dialog`, `image`, `video`, `caption`, `actions`, `previous`, `next`, `download`, `close`. Tokens: `media.backdrop.background`, `media.backdrop.text`, `button.secondary.background`, `button.secondary.text`, `button.secondary.border`, `button.radius`, `button.padding-block`, `button.padding-inline`, `space.sm`, `space.md`, `font.size.sm`. Events: none.

## Figure, image grid and video

These place media in a page's content (see [Add images and video to a page](howto-add-images-and-video.md)). All three are in the default component set and need no site-provided library.

`<slug>-figure` (module `components/figure`) is an image with its caption and credit. The image is a button that opens the image modal. Attributes: `src`, `alt`, `caption`, `credit`, `original` (the full-size download; `src` without it). Parts: `figure`, `open`, `image`, `caption`, `credit`. Tokens: `media.caption.background`, `media.caption.text`, `space.xs`, `font.size.sm`.

`<slug>-image-grid` (module `components/image-grid`) lays out the figures placed inside it: one column, two from a 30rem container, three from 48rem. Part: `grid`. Token: `space.md`.

`<slug>-video` (module `components/video`) plays a file with `controls` and a captions `<track>`, or embeds a YouTube (`youtube-nocookie.com`) or Vimeo link in an `<iframe>` titled with `label`. With `thumbnail` it shows a poster button with "Watch" and `duration` badges until activated, then shows the player, moves focus to it and starts it. Nothing plays before that. A child with `slot="transcript"` goes in a native `<details>` "Transcript" toggle. Attributes: `src`, `label` (default "Video"), `captions`, `captions-lang` (default `en`), `thumbnail`, `duration`. Parts: `frame`, `player`, `poster`, `transcript`. Tokens: `media.backdrop.background`, `media.overlay.background`, `media.overlay.text`, `accordion.border`, `accordion.padding`, `accordion.summary.background`, `accordion.summary.text`, `accordion.icon`, `radius.default`, `space.xs`, `space.sm`, `font.size.sm`, `font.size.base`. `embedUrl(src)` from the same module returns the player address for a link, or undefined for a file.

## PDF export

`<slug>-pdf-export` (module `components/pdf-export`) downloads the provided record as a PDF. Place it in the `actions` area with your own button as its child (`<button type="button" class="…">`); with no child a default button renders. A click builds the document from `record.markdown`, `nodes`, `title` and `images` (`pdf-document.ts`) and loads `/js/pdfmake.min.js` and `/js/vfs_fonts.js` on the first click only. While it runs the button is `disabled` with `aria-busy="true"` and a polite status shows `busy-label`; a failure shows `error-label` as an alert and enables the button again. It renders nothing until the record has markdown.

Attributes: `label` (default button text, "Download PDF"), `busy-label`, `error-label`. Parts: `button`, `status`, `error`. Events: none. `html-to-pdfmake` is site-provided, like the other optional libraries.

## Bundle size

`npm run verify` bundles the default component set the way `buildUi` does and checks it against the `components` entry of `bench/budgets.json`. A task that adds a component raises that entry to the measured size and says why.

## The map

`<slug>-map` (module `map/map-element`, from `packages/map/src/map-element.ts`) is the page's map. The Hugo partial `<slug>/map-element.html` places it from the page front matter and registers its module; the page then calls the components bundle partial after the map bundle, which provides what the element reads.

Attributes:

- `center`: JSON `[lng, lat]`.
- `zoom`, and `mobile-zoom` for touch devices.
- `primary`: on a page with several maps, the one provided as `map`; with none marked, the first to load.
- `toolbar-label`: the toolbar's accessible name (i18n key `<slug>_map_toolbar`).

The element renders a `.map` container in its light DOM, so MapLibre's stylesheet and the theme's control styles apply. `MapController` (`map-controller.ts`) owns the MapLibre map: on connect it reads `config`, `mapHost` and `selectionPolygon` from the site instance, loads the spatial index, basemaps and overlays, adds the record layers and runs the features `map.features` lists; on disconnect it tears the features down and removes the map. Layer colours and sizes are the `map.*` design tokens, read once from the element (`readPaint` in `paint.ts`).

It provides `map` (the primary map), `mapManager` (`setMapCover`, `getLayerManager`), `flatbushManager` and `mapLoad` on the site instance, and sets `window.map`, `window.resetView`, `window.selectFeatureAtCoordinates` and `window.showFeaturePopup` for the page scripts that still read them.

The zoom, compass and reset buttons form one toolbar (`role="toolbar"`); the arrow keys and Home/End move between its buttons, and only one of them is in the tab order. A feature adds its own buttons there with `addButton({ label, icon, pressed, onClick })`: `label` names the button, `icon` is its CSS class list, `pressed` makes it a toggle (`aria-pressed`), and the returned object has `setPressed` and `remove`. A marker popup takes focus when it opens; Escape closes it and returns focus to where it was.

## The map feature list

`<slug>-map-features` (module `map/map-features`, from `packages/map/src/map-features.ts`) lists the records in the map's current view as links, so a person who cannot use the map gets the same information and actions. It is a separate element placed after the map; the Hugo partial `<slug>/map-features.html` outputs it, and `map.html` includes it only when `map.featureList` is `true`. With the key unset the page is byte-identical to before.

- Records are the ids the spatial index places in each `bounds` event, nearest the map centre first, cut to `maxMapPoints`. The count uses `<slug>-result-count` ("n places in this area", or "First n of m places" when cut) and the entries are a `<slug>-result-list`, so only entries scrolled into view load their card. A card's title, link and excerpt come from the same fragment the map popup reads.
- Enter on an entry emits `select` with its record id and keeps focus; the map highlights the place and centres on it without taking focus. A second Enter on that entry follows its link, and a click on the link always does.
- `<slug>-map` shows a "skip the map" link before the canvas when the page has a list. It moves focus to the list's heading, so the next Tab reaches the first entry.
- Attributes: `heading`, `label-all` and `label-first-of` (the Hugo partial fills them from the `map_features_*` strings; `{shown}` and `{total}` are replaced). `skip-label` on the map element carries the skip link text.
