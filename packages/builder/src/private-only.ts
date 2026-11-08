/** Stops an index build whose preindex files hold no records while private ones are left out, which would otherwise fail later with an empty-index error. */
export function assertSomePublic(preindexFiles: number, indexed: number, includePrivate: boolean): void {
  if (preindexFiles > 0 && indexed === 0 && !includePrivate) {
    throw new Error('No public records to index; if the records are private, build with --include-private, or mark them public.');
  }
}
