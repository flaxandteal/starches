import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { brand } from '@starches/contracts';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { init } from '../src/init.js';

const STUB = `import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2);
if (process.env.STUB_LOG) appendFileSync(process.env.STUB_LOG, args.join(' ') + '\\n');
if (process.env.STUB_FAIL === args[0]) process.exit(3);
if (args[0] === 'init') {
  const prebuild = join(args[2], 'prebuild');
  mkdirSync(join(prebuild, 'indexTemplates'), { recursive: true });
  writeFileSync(join(prebuild, 'prebuild.json'), '{"sources":[]}');
  writeFileSync(join(prebuild, 'graphs.json'), '{}');
}
`;

// Stands in for the builder bin, which loads a native module; it records its arguments and init writes a sample prebuild/.
const tempDir = () => mkdtempSync(join(tmpdir(), 'cli-test-'));
const binEnv = `${brand.slug.toUpperCase()}_BUILDER_BIN`;
function useStub(): void {
  const file = join(tempDir(), 'stub-bin.mjs');
  writeFileSync(file, STUB);
  process.env[binEnv] = file;
}

/** A temp site seeded with the fixture prebuild/. */
function fixtureSite(): string {
  const fixtures = dirname(createRequire(import.meta.url).resolve(`${brand.npmScope}/fixtures/package.json`));
  const site = tempDir();
  cpSync(join(fixtures, 'data', 'prebuild'), join(site, 'prebuild'), { recursive: true });
  return site;
}

beforeEach(() => {
  useStub();
});
afterEach(() => {
  delete process.env[binEnv];
});

const root = (site: string) => join(site, brand.projectFolder);

describe('init', () => {
  it('creates the project folder from the fixture graphs', () => {
    const site = fixtureSite();
    const { created } = init(site);
    for (const file of ['pages/place.md', 'pages/person.md', 'search/place.yaml', 'search/person.yaml', 'components/README.md']) {
      expect(existsSync(join(root(site), file)), file).toBe(true);
    }
    expect(created).toHaveLength(7);
    expect(readFileSync(join(root(site), 'pages/place.md'), 'utf8')).toContain('model: Place');
    expect(readFileSync(join(root(site), 'search/place.yaml'), 'utf8')).toMatch(/^index:\n {2}- \w+/);
    expect(readFileSync(join(root(site), 'search/place.yaml'), 'utf8')).not.toMatch(/^card:/m);
  });

  it('running init twice changes nothing', () => {
    const site = fixtureSite();
    const first = init(site);
    const before = first.created.map((file) => [file, readFileSync(file, 'utf8'), statSync(file).mtimeMs]);
    const second = init(site);
    expect(second.created).toEqual([]);
    expect(second.kept.sort()).toEqual([...first.created].sort());
    for (const [file, bytes, mtime] of before) {
      expect(readFileSync(file as string, 'utf8')).toBe(bytes);
      expect(statSync(file as string).mtimeMs).toBe(mtime);
    }
  });

  it('never overwrites an edited file', () => {
    const site = fixtureSite();
    mkdirSync(join(root(site), 'pages'), { recursive: true });
    const page = join(root(site), 'pages/place.md');
    writeFileSync(page, 'my edits\n');
    const { kept } = init(site);
    expect(readFileSync(page, 'utf8')).toBe('my edits\n');
    expect(kept).toContain(page);
  });

  it('copies only missing prebuild files', () => {
    const site = tempDir();
    mkdirSync(join(site, 'prebuild'));
    writeFileSync(join(site, 'prebuild/graphs.json'), 'mine');
    init(site);
    expect(readFileSync(join(site, 'prebuild/graphs.json'), 'utf8')).toBe('mine');
    expect(readFileSync(join(site, 'prebuild/prebuild.json'), 'utf8')).toBe('{"sources":[]}');
    expect(existsSync(join(site, 'static/templates'))).toBe(false);
  });
});
