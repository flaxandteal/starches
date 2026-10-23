import { brand } from '@starches/contracts';
import { css, unsafeCSS } from 'lit';

/** A reference to a design token by its dotted path, e.g. `token('card.gap')`. Design styles give no fallback, so a missing theme looks plain. */
export function token(name: string) {
  return unsafeCSS(`var(${brand.cssPrefix}-${name.replaceAll('.', '-')})`);
}

/** Applied to every component, with or without a page template: focus ring, screen-reader-only text, reduced motion. */
export const structure = css`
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

export const card = css`
  article {
    display: flex; flex-direction: column; gap: ${token('card.gap')}; padding: ${token('card.padding')};
    border: 1px solid ${token('card.border')}; color: ${token('color.text.default')};
  }
  a { color: ${token('color.text.link')}; }
  a:hover { color: ${token('color.text.link-hover')}; }
  a:visited { color: ${token('color.text.link-visited')}; }
  img { max-width: 100%; height: auto; }
  h3 { margin: 0; }
`;
