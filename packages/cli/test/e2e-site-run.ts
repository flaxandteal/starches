import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestProject } from 'vitest/node';

declare module 'vitest' {
  export interface ProvidedContext { e2eSiteRun: string }
}

/** Vitest global setup: one folder per test run, where the first e2e suite builds the site and the others wait for it. */
export default function setup(project: TestProject) {
  const dir = mkdtempSync(join(tmpdir(), 'e2e-site-'));
  project.provide('e2eSiteRun', dir);
  return () => rmSync(dir, { recursive: true, force: true });
}
