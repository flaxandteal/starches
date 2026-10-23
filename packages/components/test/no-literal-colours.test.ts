import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildTokens } from '@starches/tokens';
import { describe, expect, it } from 'vitest';

const NAMED = 'red|green|blue|black|white|gray|grey|orange|yellow|purple|pink|brown|silver|gold|navy|teal|cyan|magenta|lime|maroon|olive|aqua|fuchsia';
const COLOUR = new RegExp(`#[0-9a-fA-F]{3,8}\\b|\\b(?:rgba?|hsla?)\\(|:\\s*(?:${NAMED})\\s*[;}]|\\s(?:${NAMED})\\s*[;}]`);
const MEDIA = /@media[^{]*\((?:min|max)-width/;
const TOKEN_CALL = /\btoken\(\s*'([^']+)'\s*\)/g;
const CSS_TEMPLATE = /css`([^`]*)`/g;

function sources(dir: string, skip: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (path === skip) return [];
    if (entry.isDirectory()) return sources(path, skip);
    return path.endsWith('.ts') ? [path] : [];
  });
}

const files = [
  ...sources('packages/components/src', ''),
  ...sources('packages/map/src', 'packages/map/src/indexer'),
];
const known = new Set(buildTokens().tokens.map((t) => t.path));

describe('component styles', () => {
  it('scans some files', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it.each(files)('%s has no colour literal or viewport media query in css templates', (file) => {
    const text = readFileSync(file, 'utf8');
    const templates = [...text.matchAll(CSS_TEMPLATE)].map((m) => m[1]);
    for (const template of templates) {
      expect(template, 'colour literal').not.toMatch(COLOUR);
      expect(template, 'viewport media query').not.toMatch(MEDIA);
    }
  });

  it.each(files)('%s names only tokens the build has', (file) => {
    const names = [...readFileSync(file, 'utf8').matchAll(TOKEN_CALL)].map((m) => m[1]);
    for (const name of names) expect(known.has(name), `token('${name}')`).toBe(true);
  });

  it('resolves the card tokens', () => {
    expect([...known]).toEqual(expect.arrayContaining(['card.gap', 'card.border', 'card.padding', 'color.text.link']));
  });
});
