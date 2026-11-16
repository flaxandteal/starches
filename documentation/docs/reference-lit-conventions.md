# Lit component conventions

How every component in `packages/components` is laid out and written. These rules follow the Lit docs ([lit.dev](https://lit.dev/docs/)). Where Lit leaves a choice open, the choice made here is marked **ours**. Review a component against this page. The lint rules listed at the end catch what they can, as warnings.

## The package

```
packages/components/src/
  index.ts          the package's one door: everything other packages may use
  components/       the custom elements, grouped by feature
    layout/         site-header, site-footer, skip-link, breadcrumbs, page-header, notice, credit, layout-only
    record/         asset-page, record-tabs, record-section, record-content, nodegroup, field, section, relations, accordion
    media/          image-gallery, image-grid, image-modal, figure, video
    search/         result-card, result-list, result-pager, result-count, search-trail, map-popup, search-input, search-filters
    export/         pdf-export, and pdf-document (its plain document builder)
  controllers/      reactive controllers: behaviour shared between components (Vue's composables)
  context/          @lit/context contexts: state shared down the tree (Vue's store): the site instance, the record, open-all
  styles/           CSS shared by several components: tokens, focus ring, screen-reader text, reduced motion
  utils/            plain functions: safe URLs, sanitised markdown, page templates, element definition
```

- **Each component has its own folder,** named after its tag without the prefix: `components/record/accordion/accordion.ts`. Its test sits beside it as `accordion.browser.test.ts`, which the root `browser` project runs in Chromium. A controller's test sits beside the controller the same way.
- **What an import's path tells you:**
  - `controllers/` → it hooks into a component's update cycle;
  - `context/` → it is shared state;
  - `utils/` → it is a plain function;
  - `components/` → it is an element.
- **Other packages import only through the package's doors,** never from a path inside it. `package.json` `exports` lists `@<scope>/components`, for everything except the elements, and one door per element (`@<scope>/components/result-card`), because importing an element's module registers its tag and a page bundles only the elements it places. Inside the package, import by relative path.
- **Group by feature, not by kind.** A new component goes in the feature folder a reader would look in first. A controller or context used by only one feature still lives in `controllers/` or `context/`, so readers always know where that kind of code is.

### The map package's elements

`packages/map` has three elements, each in its feature folder with its controller and test beside it: `element/map-element.ts`, `list/map-features.ts` and `record/record-map.ts`. They follow this page, with one difference. MapLibre's stylesheet targets `.maplibregl-*` from the page, so the map and the record map render in light DOM. The few rules they need to work at all (the skip link's hiding, the record map's box) are a `css` sheet in the module, adopted on the document once in `connectedCallback`, not `static styles`. Everything else about their look is the theme's.

## A component file

Members go in this order, top to bottom (**ours**: Lit sets no order). Leave out any that are empty.

1. `static styles`
2. public reactive properties (`@property`)
3. internal reactive state (`@state`)
4. context (`@consume`, `@provide`)
5. controllers, as class fields
6. lifecycle callbacks, in the order Lit calls them: `createRenderRoot`, `connectedCallback`, `willUpdate`, `updated`, `disconnectedCallback`
7. event handlers (`private onToggle`)
8. `render()`, then any private render helpers it calls

After the class come the `define(...)` call and the `HTMLElementTagNameMap` entry.

### Decorators

These are TypeScript's **experimental decorators**, which Lit recommends because they compile smaller than standard decorators ([Decorators](https://lit.dev/docs/components/decorators/)). The settings are `experimentalDecorators: true` and `useDefineForClassFields: false`, with no `accessor` keyword.

- **A decorator goes on its own line, above its field.**
- Give every field a type and a default where it has one.

```ts
// before
@property({ type: Boolean, reflect: true }) accessor open: boolean = false;

// after
@property({ type: Boolean, reflect: true })
open = false;
```

### No constructor

Controllers and context are **class fields** ([Reactive controllers](https://lit.dev/docs/composition/controllers/), [Context](https://lit.dev/docs/data/context/)). A component has a constructor only for work that can't be a field, and a comment says why.

```ts
// before
constructor() {
  super();
  new ContextConsumer(this, {
    context: openAllContext,
    subscribe: true,
    callback: (value) => {
      if (value) this.open = value.open;
    },
  });
}

// after
@consume({ context: openAllContext, subscribe: true })
@state()
openAll?: OpenAll;

protected willUpdate(changed: PropertyValues<this>) {
  if (changed.has('openAll') && this.openAll) this.open = this.openAll.open;
}
```

```ts
// before
constructor() {
  super();
  new SelectedInView(this);
  new Motion(this);
}

// after
private cards = new LazyCards(this);
protected selectedInView = new SelectedInView(this);
protected motion = new Motion(this);
```

- `@consume` sets the field but does not mark it changed, so add `@state()` when `willUpdate` reads it from `changed`.
- A `ContextConsumer` field becomes `@consume` + `@state()` on a field of the context's type, and keeps its privacy: `private record = new ContextConsumer(this, { context: recordContext, subscribe: true })` becomes `@consume({ context: recordContext, subscribe: true }) @state() private record?: AssetRecord`, read as `this.record` instead of `this.record.value`.
- A provider element puts `@provide` above `@property` on the value it hands down (`asset-page`), in place of a `ContextProvider` field and a `setValue` in `willUpdate`.
- A controller the class reads (`this.cards.loaded`) is `private`. A controller only created for its hooks is `protected`: `noUnusedLocals` rejects a `private` field that is never read.
- Controllers run their hooks in the order the fields create them. Keep that order when moving fields, and say why in one line where it matters.

Repeated lifecycle boilerplate becomes a controller. Components that overrode `connectedCallback` only to adopt their page template's sheet now have one field:

```ts
protected layoutSheet = new LayoutSheet(this, 'accordion');
```

`LayoutSheet` is in `controllers/layout-sheet.ts`.

### The search store

Search state lives in `searchStore` (`@<scope>/pagefind/store`), a [nanostores](https://github.com/nanostores/nanostores) module, not in context, so the map glue and site plugins read the same values without a component. A component reads it through a `StoreController` or `MultiStoreController` field from `@nanostores/lit`, takes `.value` or `.values` at the top of `render()`, and changes it only from an event handler, with the store's actions (`setFilter`) or an atom's `set`.

```ts
private store = new MultiStoreController(this, [searchStore.available, searchStore.filters, searchStore.total]);

render() {
  const [available, selected, total] = this.store.values;
  ...
}
```

`result-list` and `result-count` read the store only with their `search` attribute, because `map-features` gives them its own values.

## Styles

Styles live **in the component**, in `static styles` with the `css` tag. Lit calls this "almost always" the best way ([Styles](https://lit.dev/docs/components/styles/)). Shared styles come from `styles/` and go first in the array. Never load a stylesheet with `<link>`. A component that renders into the page instead of a shadow root (`createRenderRoot()` returns `this`: `image-gallery`, `relations`) has no styles of its own; the theme styles its classes.

Write the CSS the way a stylesheet is written:

- **one declaration per line;**
- **rules in document order:**
  - `:host` first;
  - then the elements in the order `render()` produces them;
  - then states (`:hover`, `[open]`, `::after`);
  - media and container queries last;
- **declarations grouped in this order** (**ours**):
  1. layout: `display`, `position`, flex and grid properties, `gap`, `container-type`;
  2. box: `margin`, `padding`, `border`, `border-radius`, sizes;
  3. type: `font-*`, `line-height`, `text-*`, `color`;
  4. visual: `background`, `box-shadow`, `opacity`, `cursor`;
  5. motion: `transition`, `animation`, `transform`;
- design values come from `token(...)`, never from literal colours or sizes.

```ts
// before
static styles = [
  structure,
  css`
    :host { container-type: inline-size; margin-block-end: ${token('space.sm')}; }
    summary {
      display: flex; align-items: center; justify-content: space-between; gap: ${token('space.sm')};
      padding: ${token('accordion.padding')}; cursor: pointer; list-style: none;
      background: ${token('accordion.summary.background')}; color: ${token('accordion.summary.text')};
    }
  `,
];

// after
static styles = [
  structure,
  css`
    :host {
      container-type: inline-size;
      margin-block-end: ${token('space.sm')};
    }

    summary {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: ${token('space.sm')};
      padding: ${token('accordion.padding')};
      list-style: none;
      color: ${token('accordion.summary.text')};
      background: ${token('accordion.summary.background')};
      cursor: pointer;
    }
  `,
];
```

## Templates

- **No `innerHTML`, `unsafeHTML` or `unsafeSVG`.** The one exception is sanitised content, which goes only through `utils/markdown.ts`: `markdownHtml(text)` for markdown and `sanitisedHtml(html)` for a planned HTML block. That module is the one place reviewed for it. The sanitiser itself, `markdownToSafeHtml` in `utils/safe-html.ts`, has no Lit in it, so `bind()` and the PDF export use it without pulling in the directive.
- **No `style=` attributes and no `styleMap`.** Set a class, or a CSS custom property on the host for a value only known at run time (`this.style.setProperty('--x', ...)`, from a controller).
- **Every URL from data goes through `safeUrl`.**
- Bind properties with `.prop=`, booleans with `?attr=`, and events with `@event=`. Never call `addEventListener` on the element's own template.

## Lint

All of these run as **warnings** for now.

| Rule | Catches |
|---|---|
| `eslint-plugin-lit` (recommended set) | bindings Lit can't use, duplicate attributes, template mistakes |
| `lit-analyzer` (`lit-plugin` checks) | unknown elements, properties and attributes in templates, against `HTMLElementTagNameMap` |
| `no-restricted-syntax`: `innerHTML`, `outerHTML`, `insertAdjacentHTML` | raw HTML outside `utils/markdown.ts` |
| `no-restricted-imports`: `lit/directives/unsafe-html.js`, `lit/directives/style-map.js` | the same, through directives |
| `no-restricted-imports`: `@<scope>/*/src/*`, `@<scope>/*/dist/*` | deep imports past a package's door |
