# Binding attributes

Component overrides are plain HTML. `bind()` fills them from data with these attributes; there is no template engine.

| Attribute | Effect |
|---|---|
| `data-field="key"` | Sets the element's text. `key` may be a dotted path (`a.b`); `.` is the current item inside `data-each`. |
| `data-attr="name"` | With `data-field`, sets the attribute `name` instead of the text. Nothing is set when the value is empty. |
| `data-pass` | With `data-field`, hands the value to the element's `data` property instead of setting its text. This places a component inside a template: `<<elementPrefix>-nodegroup data-each="blocks" data-field="." data-pass>`. |
| `data-each="key"` | Repeats the element once per item of the array, binding each copy to its item. |
| `data-if="key"` | Removes the element when the value is missing, `null`, `""` or an empty array. |
| `data-markdown="key"` | Renders the value as Markdown, then sanitises the HTML. |

## Example card override

```html
<article>
  <h3><a data-field="url" data-attr="href"><span data-field="title"></span></a></h3>
  <em data-if="status" data-field="status"></em>
  <div data-markdown="excerpt"></div>
  <ul><li data-each="tags" data-field="."></li></ul>
</article>
```

A result card's data is the record's whole `meta` plus `title`, `url`, `excerpt`, `thumbnailUrl`, `thumbnailAltText`, `slug` and `location`, so a site-added meta key such as `status` binds with no code.

## What is escaped

`data-field` and `data-attr` write text and attribute values, never markup: a value of `<img onerror=...>` shows as that text. `data-markdown` is the only place data becomes HTML, and it passes through DOMPurify, which strips scripts and event handlers.

## URL rule

`data-attr` on `href`, `src`, `action` or `formaction` leaves the attribute unset unless the value is `http:`, `https:`, `mailto:` or relative. A record value cannot become a `javascript:` link.
