import { brand } from '@starches/contracts';
import { LitElement, html, nothing, type TemplateResult } from 'lit';
import { bind } from './bind.js';
import { overrideFor, styleSheetFrom } from './overrides.js';

const structureCss = `
:host { display: block; }
:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
.sr-only {
  position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; border: 0;
  overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap;
}
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important; animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important; scroll-behavior: auto !important;
  }
}
`;

let structureSheet: CSSStyleSheet | undefined;

/** The always-applied structure stylesheet: focus-visible, screen-reader-only text, reduced motion. */
export function getStructureSheet(): CSSStyleSheet {
  structureSheet ??= styleSheetFrom(structureCss);
  return structureSheet;
}

/** Base for components that accept an override template and design; subclasses supply the default markup. */
export class OverridableElement extends LitElement {
  static componentName = '';
  static defaultCss = '';
  static defaultSheet: CSSStyleSheet | undefined;
  static properties = { data: { attribute: false } };

  declare data: Record<string, unknown>;

  constructor() {
    super();
    this.data = {};
  }

  protected renderDefault(): TemplateResult | typeof nothing {
    return nothing;
  }

  connectedCallback(): void {
    super.connectedCallback();
    const ctor = this.constructor as typeof OverridableElement;
    const override = overrideFor(ctor.componentName);
    ctor.defaultSheet ??= styleSheetFrom(ctor.defaultCss);
    const design = override.href ? undefined : (override.sheet ?? ctor.defaultSheet);
    (this.renderRoot as ShadowRoot).adoptedStyleSheets = design ? [getStructureSheet(), design] : [getStructureSheet()];
  }

  protected render(): TemplateResult | typeof nothing | Node {
    const override = overrideFor((this.constructor as typeof OverridableElement).componentName);
    const link = override.href ? html`<link rel="stylesheet" href=${override.href}>` : nothing;
    if (!override.template) return html`${link}${this.renderDefault()}`;
    const content = override.template.content.cloneNode(true) as DocumentFragment;
    bind(content, this.data);
    return html`${link}${content}`;
  }
}

/** Registers `<elementPrefix>-<name>`; a second call for the same name does nothing. */
export function define(name: string, ctor: CustomElementConstructor): void {
  const tag = `${brand.elementPrefix}-${name}`;
  if (!customElements.get(tag)) customElements.define(tag, ctor);
}

/** Registers a presentational element that renders only its override markup. */
export function definePlain(name: string): void {
  define(
    name,
    class extends OverridableElement {
      static componentName = name;
    },
  );
}
