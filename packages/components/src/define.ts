import { brand } from '@starches/contracts';

/** Registers `<elementPrefix>-<name>`; a second call for the same name does nothing. */
export function define(name: string, ctor: CustomElementConstructor): void {
  const tag = `${brand.elementPrefix}-${name}`;
  if (!customElements.get(tag)) customElements.define(tag, ctor);
}
