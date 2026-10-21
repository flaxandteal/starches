import { brand } from '@starches/contracts';
import { css, unsafeCSS } from 'lit';

const gap = unsafeCSS(`${brand.cssPrefix}-card-gap`);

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
  article { display: flex; flex-direction: column; gap: var(${gap}, 0.5rem); padding: 1rem; border: 1px solid #767676; }
  img { max-width: 100%; height: auto; }
  h3 { margin: 0; }
`;
