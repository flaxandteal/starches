import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brand } from '@starches/contracts';
import { describe, expect, it } from 'vitest';

const pkgDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const bin = join(pkgDir, 'dist', 'bin.js');
const run = (...args: string[]) => spawnSync(process.execPath, [bin, ...args], { encoding: 'utf8' });

describe('bin', () => {
  it('committed bin name matches brand.cliName', () => {
    const pkg = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'));
    expect(pkg.bin).toEqual({ [brand.cliName]: 'dist/bin.js' });
  });

  it('the built bin is executable', () => {
    expect(statSync(bin).mode & 0o111).not.toBe(0);
  });

  it('template convert writes the output and prints the report', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cli-test-'));
    const file = join(dir, 'place-hb.md');
    writeFileSync(file, '<!--section:overview-->\n[Name] {{{ names.name_value }}}\n[Lot] {{ lot }}/{{ plan }}\n');
    const result = run('template', 'convert', file, '--model', 'place');
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('converted 1 field lines, 1 to convert by hand');
    const out = readFileSync(join(dir, 'place.md'), 'utf8');
    expect(out).toContain('- Name: name_value');
    expect(out).toContain('TODO');
  });

  it('init stops on an Astro site with exit 1, and --adapter plain gets past it', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cli-test-'));
    writeFileSync(join(dir, 'astro.config.mjs'), 'export default {};\n');
    const stopped = run('init', '--dir', dir, '--no-install');
    expect(stopped.status).toBe(1);
    expect(stopped.stderr).toContain("Astro isn't supported yet; use `--adapter plain` for the bundle only.");
    const plain = run('init', '--dir', dir, '--no-install', '--adapter', 'plain');
    expect(plain.status, plain.stderr).toBe(0);
    expect(plain.stdout).toContain('Site generator: plain (from --adapter)');
  });

  it('init says which generator it found and ends with what to update, in order', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cli-test-'));
    writeFileSync(join(dir, 'hugo.yaml'), 'title: x\n');
    const result = run('init', '--dir', dir, '--no-install');
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toMatch(/^Site generator: hugo\n/);
    expect(result.stdout).not.toContain('Next steps');
    const updates = result.stdout.slice(result.stdout.indexOf('What to update:')).split('\n').slice(1, 6);
    expect(updates.map((line) => line.split(' ')[1])).toEqual(['permissions', 'graphs', 'map.presets.home', `${join(dir, 'content/accessibility.md')}:`, `${brand.projectFolder}/config/:`]);
  });

  it('unknown command exits 1 with usage', () => {
    const result = run('frobnicate');
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Unknown command: frobnicate');
    expect(result.stderr).toContain(`Usage: ${brand.cliName}`);
  });
});
