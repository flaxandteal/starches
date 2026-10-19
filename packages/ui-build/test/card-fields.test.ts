import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildUi } from '../src/bundle.js';
import { checkCardFields, findOverrides } from '../src/resolve-overrides.js';
import { outDir, siteFrom } from './fixtures/site.js';

function manifestWithStatus(): string {
  const file = join(outDir(), 'manifest.json');
  const card = [{ name: 'status', type: 'text', nullable: true }];
  writeFileSync(file, JSON.stringify({ formatVersion: 1, models: { g1: { name: 'Place', card } } }));
  return file;
}

function check(fixture: string, manifest: string) {
  const siteDir = siteFrom(fixture);
  checkCardFields(siteDir, findOverrides(siteDir), manifest);
}

describe('card field check', () => {
  it('accepts a field from the card schema', () => {
    expect(() => check('card-status', manifestWithStatus())).not.toThrow();
  });

  it('rejects a misspelt field with a suggestion', () => {
    expect(() => check('card-typo', manifestWithStatus())).toThrow(/result-card\.html: "stauts" is not a card field\. Did you mean status\?/);
  });

  it('rejects a site field when the manifest has no card schema', () => {
    const file = join(outDir(), 'manifest.json');
    writeFileSync(file, JSON.stringify({ formatVersion: 1, models: { g1: { name: 'Place' } } }));
    expect(() => check('card-status', file)).toThrow(/"status" is not a card field/);
  });

  it('accepts the fixed card fields with no manifest', async () => {
    const file = join(outDir(), 'manifest.json');
    writeFileSync(file, JSON.stringify({ formatVersion: 1 }));
    expect(() => check('card-fixed', file)).not.toThrow();
    const built = await buildUi({ siteDir: siteFrom('card-typo'), outDir: outDir() });
    expect(built.overrides.map((o) => o.name)).toEqual(['result-card']);
  });

  it('does not check new components', () => {
    expect(() => check('new-component', manifestWithStatus())).not.toThrow();
  });
});
