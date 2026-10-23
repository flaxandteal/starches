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

## One components bundle per page

Every page type loads its components in one bundle, so Lit loads once. Each partial that places an element registers its module, and the page template ends with the bundle partial:

```go-html-template
{% raw %}
{{ .Page.Store.Add (printf "%s-modules" site.Data.brand.slug) (slice "components/result-card") }}
{{ partial "<slug>/components-bundle.html" . }}
{% endraw %}
```

A module is the folder and file stem under `assets/<npmScope>/` (the map elements use `map/map-element`). The partial builds one script from the deduplicated list, outputs nothing for an empty list, and outputs its script at most once per page, so it may be called from inside another partial. A site template adds its own components the same way.
