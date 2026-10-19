export { bind, safeUrl } from './bind.js';
export { clearOverrides, overrideFor, registerOverride, type Override, type ResolvedOverride } from './overrides.js';
export { define, definePlain, getStructureSheet, OverridableElement } from './define.js';
export { ResultCard } from './result-card.js';

/** Components that ship a default; a build tells an override from a new component with this. */
export const defaultComponents = ['result-card'];
