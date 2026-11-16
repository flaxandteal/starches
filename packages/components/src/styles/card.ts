import { css } from 'lit';
import { token } from './token.js';

/** The result card's box, shared with the map popup that shows the same card. */
export const card = css`
  article {
    display: flex;
    flex-direction: column;
    gap: ${token('card.gap')};
    padding: ${token('card.padding')};
    border: 1px solid ${token('card.border')};
    border-radius: ${token('card.radius')};
    color: ${token('color.text.default')};
    background: ${token('card.background')};
  }

  img {
    max-width: 100%;
    height: auto;
  }

  h3 {
    margin: 0;
  }

  a {
    color: ${token('color.text.link')};
  }

  a:hover {
    color: ${token('color.text.link-hover')};
  }

  a:visited {
    color: ${token('color.text.link-visited')};
  }
`;
