import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { parse, plan, scaffold } from '../src/index.js';

const require = createRequire(import.meta.url);
// The fixtures package shares this package's npm scope, so a rename needs no change here.
const scope = require('../package.json').name.split('/')[0];
const fixtures = path.dirname(require.resolve(`${scope}/fixtures/package.json`));
const load = (name: string) =>
  JSON.parse(readFileSync(path.join(fixtures, `data/prebuild/graphs/resource_models/${name}.json`), 'utf8'));

describe('scaffold', () => {
  it('scaffolds every nodegroup and data node of Place', () => {
    const markdown = scaffold(load('Place'));
    expect(markdown).toContain('- Name Use Type: name_use_type');
    expect(markdown).toContain('### Classification Details\n- Classification Types: classification_types');
    expect(markdown).toMatchSnapshot();
  });

  it('orders groups by card sortorder', () => {
    const place = load('Place');
    const graph = place.graph[0];
    graph.cards.forEach((card: { sortorder: number }, index: number) => {
      card.sortorder = graph.cards.length - index;
    });
    const titles = parse(scaffold(place)).page.sections[0].blocks.map((block) => (block as { title: string }).title);
    expect(titles).toEqual([
      'Related Person',
      'Register',
      'Geometry',
      'Classifications',
      'Classification Details',
      'Descriptions',
      'Addresses',
      'Names',
    ]);
  });

  it.each(['Place', 'Person'])('a scaffold parses and plans with no errors (%s)', (name) => {
    const graph = load(name);
    const { page, errors } = parse(scaffold(graph));
    expect(errors).toEqual([]);
    expect(page.sections[0].blocks.length).toBeGreaterThan(0);
    expect(plan(page, graph).errors).toEqual([]);
  });
});
