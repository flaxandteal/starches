/** Whether the visitor asks for less motion; false where there is no `matchMedia`. */
export function reducedMotion(): boolean {
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}
