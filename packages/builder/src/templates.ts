/** Strip whitespace and lowercase, so "Heritage Place" and "HeritagePlace" compare equal. */
export function normalizeGraphName(name: string): string {
  return name.replace(/\s+/g, '').toLowerCase();
}
