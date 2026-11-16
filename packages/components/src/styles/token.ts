import { tokenProperty as propertyName } from '@starches/contracts/runtime';
import { unsafeCSS } from 'lit';

/** The custom property a design token is stored in, to re-point a token for the elements inside. */
export function tokenProperty(name: string) {
  return unsafeCSS(propertyName(name));
}

/** A reference to a design token by its dotted path, e.g. `token('card.gap')`. Design styles give no fallback, so a missing theme looks plain; only the focus ring has one, so it never disappears. */
export function token(name: string, fallback?: string) {
  return unsafeCSS(`var(${tokenProperty(name)}${fallback === undefined ? '' : `, ${fallback}`})`);
}
