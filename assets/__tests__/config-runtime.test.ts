// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

describe('generated config runtime', () => {
  it('regenerating the browser normaliser gives no diff', () => {
    const root = resolve(__dirname, '../..');
    const out = join(mkdtempSync(join(tmpdir(), 'config-runtime-')), 'config-runtime.js');
    execFileSync('node', ['adapters/hugo/config/bundle-config-runtime.mjs', out], { cwd: root });
    expect(readFileSync(out, 'utf8')).toBe(readFileSync(join(root, 'assets/generated/config-runtime.js'), 'utf8'));
  }, 60000);
});
