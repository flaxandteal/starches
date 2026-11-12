import { tokenProperty as propertyName } from '@starches/contracts/runtime';
import { css, unsafeCSS } from 'lit';

/** The custom property a design token is stored in, to re-point a token for the elements inside. */
export function tokenProperty(name: string) {
  return unsafeCSS(propertyName(name));
}

/** A reference to a design token by its dotted path, e.g. `token('card.gap')`. Design styles give no fallback, so a missing theme looks plain; only the focus ring has one, so it never disappears. */
export function token(name: string, fallback?: string) {
  return unsafeCSS(`var(${tokenProperty(name)}${fallback === undefined ? '' : `, ${fallback}`})`);
}

/** Applied to every component, with or without a page template: focus ring, screen-reader-only text, reduced motion. */
export const structure = css`
  :host { display: block; }
  :focus-visible {
    outline: ${token('focus.ring-width', '2px')} solid ${token('color.focus.outline', 'currentColor')};
    box-shadow: 0 0 0 calc(2 * ${token('focus.ring-width', '2px')}) ${token('color.focus.ring', 'transparent')};
  }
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

export const card = css`
  article {
    display: flex; flex-direction: column; gap: ${token('card.gap')}; padding: ${token('card.padding')};
    border: 1px solid ${token('card.border')}; border-radius: ${token('card.radius')};
    background: ${token('card.background')}; color: ${token('color.text.default')};
  }
  a { color: ${token('color.text.link')}; }
  a:hover { color: ${token('color.text.link-hover')}; }
  a:visited { color: ${token('color.text.link-visited')}; }
  img { max-width: 100%; height: auto; }
  h3 { margin: 0; }
`;
