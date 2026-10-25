import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { brand } from '@starches/contracts';
import { describe, expect, it } from 'vitest';
import { parseSearch, scaffoldSearch } from '../src/index.js';

const require = createRequire(import.meta.url);
const fixtures = path.dirname(require.resolve(`${brand.npmScope}/fixtures/package.json`));

const FILE = `## Searchable

- name_value, all
- "{street}, {suburb}"
- {street} {postcode}

## Card

- names: name_value, all
- type: register

### excerpt

| | |
|---|---|
| **Street:** | street |
| **Name:** | name_value, label from name_use_type |

Text after.
`;

describe('parseSearch', () => {
  it('reads searchable entries, plain card keys, and a markdown key with one group per table row', () => {
    const { file, errors } = parseSearch(FILE);
    expect(errors).toEqual([]);
    expect(file.searchable).toEqual([
      { line: 3, text: 'name_value, all' },
      { line: 4, text: '{street}, {suburb}' },
      { line: 5, text: '{street} {postcode}' },
    ]);
    expect(file.card.slice(0, 2)).toEqual([
      { line: 9, key: 'names', rule: 'name_value, all' },
      { line: 10, key: 'type', rule: 'register' },
    ]);
    const excerpt = file.card[2];
    expect('section' in excerpt && excerpt.section.blocks).toEqual([
      { type: 'html', line: 14, html: '| | |\n|---|---|\n' },
      { type: 'group', line: 16, title: '', attrs: {}, items: [{ type: 'field', line: 16, label: '**Street:**', rule: { target: 'street' } }] },
      {
        type: 'group', line: 17, title: '', attrs: {},
        items: [{ type: 'field', line: 17, label: '**Name:**', rule: { target: 'name_value', labelFrom: 'name_use_type' } }],
      },
      { type: 'html', line: 14, html: '\n' },
      { type: 'html', line: 19, html: 'Text after.\n' },
    ]);
  });

  it('reports bad rules, rows, keys and sections with their lines', () => {
    const source = '## Searchable\n\n- name_value, sometimes\n\n## Card\n\n- title name_value\n- 1x: street\n\n### notes\n\n| a | b | c |\n|---|---|---|\n| x | y | z |\n\n## Other\n';
    expect(parseSearch(source).errors).toEqual([
      { line: 3, message: expect.stringContaining('Unknown qualifier "sometimes"') },
      { line: 7, message: 'Invalid card line "title name_value". Write it as "- key: field rule"' },
      { line: 8, message: 'Invalid card key "1x". Use letters, digits and underscores, starting with a letter' },
      { line: 14, message: 'A card table row is "| label | field rule |"' },
      { line: 16, message: 'Unknown section "Other". Allowed: ## Searchable, ## Card' },
    ]);
  });

  it('rejects a duplicate card key', () => {
    expect(parseSearch('## Card\n\n- a: street\n\n### a\n\ntext\n').errors).toEqual([{ line: 5, message: 'Duplicate card key "a"' }]);
  });
});

describe('scaffoldSearch', () => {
  it('lists every string node of Place as searchable, and parses cleanly', () => {
    const source = scaffoldSearch(JSON.parse(readFileSync(path.join(fixtures, 'data/prebuild/graphs/resource_models/Place.json'), 'utf8')));
    const { file, errors } = parseSearch(source);
    expect(errors).toEqual([]);
    expect(file.searchable.map(({ text }) => text)).toEqual(['name_value', 'street', 'suburb', 'postcode', 'county', 'description', 'classification_label', 'classification_note']);
    expect(file.card).toEqual([]);
  });
});
