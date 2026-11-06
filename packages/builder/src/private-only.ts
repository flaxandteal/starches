/** Stops a build whose records were all dropped as private, which would otherwise fail later with an empty-index error. */
export function assertSomePublic(loaded: number, kept: number): void {
  if (loaded > 0 && kept === 0) {
    throw new Error(`All ${loaded} records are private; build with --include-private, or mark them public.`);
  }
}
