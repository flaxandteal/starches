import { css } from 'lit';
import { token } from './token.js';

/** Applied to every component, with or without a page template: focus ring, screen-reader-only text, reduced motion. */
export const structure = css`
  :host {
    display: block;
  }

  :focus-visible {
    outline: ${token('focus.ring-width', '2px')} solid ${token('color.focus.outline', 'currentColor')};
    box-shadow: 0 0 0 calc(2 * ${token('focus.ring-width', '2px')}) ${token('color.focus.ring', 'transparent')};
  }

  .sr-only {
    position: absolute;
    margin: -1px;
    padding: 0;
    border: 0;
    width: 1px;
    height: 1px;
    white-space: nowrap;
    overflow: hidden;
    clip: rect(0 0 0 0);
  }

  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after {
      scroll-behavior: auto !important;
      transition-duration: 0.01ms !important;
      animation-duration: 0.01ms !important;
      animation-iteration-count: 1 !important;
    }
  }
`;
