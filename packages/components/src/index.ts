import { definePageComponents } from './layout.js';

export { bind, markdownToSafeHtml, safeUrl } from './bind.js';
export { define } from './define.js';
export { definePageComponents, pageTemplate, renderLayout } from './layout.js';
export { ResultCard } from './result-card.js';

/** Components that ship a default; a build tells an override from a new component with this. */
export const defaultComponents = ['result-card'];

definePageComponents();
