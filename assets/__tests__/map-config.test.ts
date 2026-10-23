import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

describe('generated basemap presets', () => {
  it('regenerating gives no diff', () => {
    const root = resolve(__dirname, '../..');
    const out = join(mkdtempSync(join(tmpdir(), 'basemap-presets-')), 'basemap-presets.js');
    execFileSync('node', ['packages/contracts/scripts/bundle-basemap-presets.mjs', out], { cwd: root });
    expect(readFileSync(out, 'utf8')).toBe(readFileSync(join(root, 'assets/generated/basemap-presets.js'), 'utf8'));
  }, 60000);
});
