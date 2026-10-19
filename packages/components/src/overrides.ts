import { brand } from '@starches/contracts';

export interface Override {
  html?: string;
  css?: string;
  href?: string;
}

export interface ResolvedOverride {
  template?: HTMLTemplateElement;
  sheet?: CSSStyleSheet;
  href?: string;
}

const registry = new Map<string, ResolvedOverride>();

/** Parses markup into a template without innerHTML; scripts in it stay inert. */
export function templateFrom(html: string): HTMLTemplateElement {
  const template = document.createElement('template');
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  template.content.append(...parsed.body.childNodes);
  return template;
}

export function styleSheetFrom(css: string): CSSStyleSheet {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  return sheet;
}

/** Registers replacement markup and design for a component; the build generates these calls. */
export function registerOverride(name: string, override: Override): void {
  const resolved: ResolvedOverride = { href: override.href };
  if (override.html !== undefined) resolved.template = templateFrom(override.html);
  if (override.css !== undefined) resolved.sheet = styleSheetFrom(override.css);
  registry.set(name, resolved);
}

export function clearOverrides(): void {
  registry.clear();
}

/** Returns the registered override, else a <template data-<slug>="name"> found in the document. */
export function overrideFor(name: string): ResolvedOverride {
  const registered = registry.get(name);
  if (registered) return registered;
  const template = document.querySelector<HTMLTemplateElement>(`template[data-${brand.slug}="${CSS.escape(name)}"]`);
  return template ? { template } : {};
}
