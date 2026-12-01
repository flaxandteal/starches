import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse, parseFieldRule } from '../src/index.js';

const example = readFileSync(new URL('./fixtures/c11-example.md', import.meta.url), 'utf8');

const FORMS =
  'a "## Section" heading, a "### Group" heading with optional {icon=name repeats=rows|list|first}, ' +
  'a "- Label: field" list item, a field rule on its own line, or HTML';
const QUALIFIERS =
  'where <field> is <value>, else the first, the rest, the first, all, then <property path>, ' +
  'as date, as link, as markdown, as coordinates, as <handler name>, label from <field>';

const withModel = (body: string, frontmatter = '') => `---\nmodel: Asset\n${frontmatter}---\n${body}`;
const inGroup = (line: string) => withModel(`## S\n### G\n${line}\n`);

describe('parse', () => {
  it('parses the C11 example', () => {
    const primary = {
      target: 'monument_name',
      where: { field: 'monument_name_use_type', value: 'Primary' },
      elseFirst: true,
    };
    const { page, errors } = parse(example);
    expect(errors).toEqual([]);
    expect(page).toEqual({
      frontmatter: {
        model: 'Heritage Asset',
        title: primary,
        hideEmpty: true,
        repeats: 'rows',
        icons: true,
        view: 'public',
        map: false,
      },
      intro: [],
      sections: [
        {
          type: 'section',
          line: 9,
          title: 'Overview',
          blocks: [
            {
              type: 'group',
              line: 11,
              title: 'Names',
              attrs: { icon: 'label', repeats: 'list' },
              items: [
                { type: 'field', line: 12, label: 'Place Name', rule: primary },
                { type: 'field', line: 13, label: 'Alternative Name', rule: { target: 'monument_name', rest: true } },
              ],
            },
            {
              type: 'group',
              line: 15,
              title: 'Address',
              attrs: { icon: 'place' },
              items: [
                { type: 'field', line: 16, label: 'Local Government Area', rule: { target: 'county_value' } },
                { type: 'field', line: 17, label: 'Street Address', rule: { target: 'street_value' } },
                { type: 'field', line: 18, label: 'Suburb', rule: { target: 'town_or_city_value' } },
                { type: 'field', line: 19, label: 'Postcode', rule: { target: 'postcode_value' } },
              ],
            },
            {
              type: 'group',
              line: 21,
              title: 'Summary',
              attrs: { icon: 'description' },
              items: [
                {
                  type: 'text',
                  line: 22,
                  rule: { target: 'description', where: { field: 'description_type', value: 'Summary' } },
                },
              ],
            },
          ],
        },
        {
          type: 'section',
          line: 24,
          title: 'Location',
          blocks: [{ type: 'html', line: 25, html: '<site-map></site-map>' }],
        },
      ],
    });
  });

  it('applies frontmatter defaults', () => {
    const { page, errors } = parse('---\nmodel: Asset\n---\n');
    expect(errors).toEqual([]);
    expect(page.frontmatter).toEqual({ model: 'Asset', hideEmpty: true, repeats: 'rows', icons: true, view: 'public', map: false });
  });

  it('reads explicit frontmatter values', () => {
    const { page, errors } = parse(withModel('', 'hide-empty: false\nrepeats: first\nicons: false\nview: full\nmap: true\n'));
    expect(errors).toEqual([]);
    expect(page.frontmatter).toMatchObject({ hideEmpty: false, repeats: 'first', icons: false, view: 'full', map: true });
  });

  it.each([
    ['name_value', 'name_value'],
    ['names.name_value', 'names.name_value'],
  ])('accepts an alias or a dotted path: %s', (text, target) => {
    const { page, errors } = parse(inGroup(`- Name: ${text}`));
    expect(errors).toEqual([]);
    expect(page.sections[0].blocks[0]).toMatchObject({ items: [{ rule: { target } }] });
  });

  it.each([
    ['as date', { target: 'a', as: 'date' }],
    ['as link', { target: 'a', as: 'link' }],
    ['as markdown', { target: 'a', as: 'markdown' }],
    ['the rest', { target: 'a', rest: true }],
    ['where b is Some Value', { target: 'a', where: { field: 'b', value: 'Some Value' } }],
    ['where b is X, else the first', { target: 'a', where: { field: 'b', value: 'X' }, elseFirst: true }],
    ['where b is X, as date', { target: 'a', where: { field: 'b', value: 'X' }, as: 'date' }],
    ['the first', { target: 'a', first: true }],
    ['all', { target: 'a', all: true }],
    ['all, then ancestors.0', { target: 'a', all: true, then: 'ancestors.0' }],
    ['as coordinates', { target: 'a', as: 'coordinates' }],
    ['as heritage_status', { target: 'a', as: 'heritage_status' }],
    ['label from role_type', { target: 'a', labelFrom: 'role_type' }],
  ])('parses every qualifier: %s', (qualifier, rule) => {
    expect(parseFieldRule(`a, ${qualifier}`, 3)).toEqual({ rule });
  });

  it.each([
    ['"{lot}/{plan}"', { target: 'lot', join: '{lot}/{plan}' }],
    ['"{start}, {end}", the first', { target: 'start', join: '{start}, {end}', first: true }],
    ['"{a} ({b})", label from c, as tidy', { target: 'a', join: '{a} ({b})', labelFrom: 'c', as: 'tidy' }],
  ])('parses a joined value: %s', (text, rule) => {
    expect(parseFieldRule(text, 3)).toEqual({ rule });
  });

  it('reads a joined value from a field line, commas and all', () => {
    const { page, errors } = parse(inGroup('- Lot on Plan: "{lot}, {plan}", where lot_type is Freehold'));
    expect(errors).toEqual([]);
    expect(page.sections[0].blocks[0]).toMatchObject({
      items: [{ label: 'Lot on Plan', rule: { target: 'lot', join: '{lot}, {plan}', where: { field: 'lot_type', value: 'Freehold' } } }],
    });
  });

  it('passes HTML through unchanged', () => {
    const html = '<div class="x">\n  <site-map data-a="1"></site-map>\n</div>';
    const { page, errors } = parse(withModel(`${html}\n\n## S\n${html}\n\n### G\n${html}\n`));
    expect(errors).toEqual([]);
    const items = [page.intro[0], page.sections[0].blocks[0], (page.sections[0].blocks[1] as any).items[0]];
    expect(items.map((item) => (item as any).html)).toEqual([html, html, html]);
  });

  it('counts the frontmatter lines in error line numbers', () => {
    const source = '---\nmodel: Asset\nrepeats: rows\nicons: true\n---\n#### Deep\n';
    expect(source.split('\n').indexOf('---', 1) + 1).toBe(5);
    expect(parse(source).errors).toEqual([{ line: 6, message: `A level 4 heading is not allowed. Allowed forms: ${FORMS}` }]);
  });

  it('reads frontmatter written with CRLF line endings', () => {
    const { page, errors } = parse('---\r\nmodel: Asset\r\nhide-empty: false\r\n---\r\n');
    expect(errors).toEqual([]);
    expect(page.frontmatter).toMatchObject({ model: 'Asset', hideEmpty: false });
  });

  it('reads frontmatter after a byte order mark', () => {
    const { page, errors } = parse('\uFEFF---\nmodel: Asset\nhide-empty: false\n---\n');
    expect(errors).toEqual([]);
    expect(page.frontmatter).toMatchObject({ model: 'Asset', hideEmpty: false });
  });

  it('never throws on invalid frontmatter YAML', () => {
    const { errors } = parse('---\nmodel: [unclosed\n---\n');
    expect(errors).toHaveLength(1);
    expect(errors[0].message).toMatch(/^Invalid frontmatter YAML/);
    expect(errors[0].line).toBe(3);
  });

  const cases: [string, string, number, string][] = [
    ['missing model', '---\ntitle: a\n---\n', 1, 'Missing required frontmatter key "model" (the name of the Arches model)'],
    ['hide-empty maybe', withModel('', 'hide-empty: maybe\n'), 3, 'Invalid hide-empty "maybe". Allowed: true, false'],
    ['repeats some', withModel('', 'repeats: some\n'), 3, 'Invalid repeats "some". Allowed: rows, list, first'],
    ['view private', withModel('', 'view: private\n'), 3, 'Invalid view "private". Allowed: public, full'],
    ['map yes', withModel('', 'map: yes\n'), 3, 'Invalid map "yes". Allowed: true, false'],
    [
      'unknown frontmatter key',
      withModel('', 'colour: red\n'),
      3,
      'Unknown frontmatter key "colour". Allowed: model, title, hide-empty, repeats, icons, view, map',
    ],
    [
      'unknown group attribute',
      withModel('## S\n### G {size=big}\n'),
      5,
      'Unknown group attribute "size". Allowed: icon, repeats',
    ],
    ['invalid group repeats', withModel('## S\n### G {repeats=some}\n'), 5, 'Invalid repeats "some". Allowed: rows, list, first'],
    [
      'else the first without where',
      inGroup('- A: a, else the first'),
      6,
      '"else the first" must come straight after a "where" qualifier',
    ],
    [
      'unknown qualifier',
      inGroup('- A: a, colour'),
      6,
      `Unknown qualifier "colour". Allowed: ${QUALIFIERS}`,
    ],
    ['joined value with no placeholder', inGroup('- A: "lot/plan"'), 6, 'Joined value "lot/plan" has no {field} placeholder'],
    [
      'joined value with no closing quote',
      inGroup('- A: "{lot}/{plan}'),
      6,
      'Invalid joined value "{lot}/{plan}. Write it as "{field}/{field}", then any qualifiers after a comma',
    ],
    [
      'joined value with a built-in handler',
      inGroup('- A: "{lot}/{plan}", as date'),
      6,
      'A joined value takes no "then" or built-in "as"; only a handler of your own, as in "as my_handler"',
    ],
    ['bad label from field', inGroup('- A: a, label from Role'), 6, 'Invalid field target "Role". Use an alias such as name_value or a dotted path such as names.name_value (lowercase letters, digits and underscores)'],
    ['duplicate qualifier', inGroup('- A: a, the rest, the rest'), 6, 'Duplicate qualifier "the rest"'],
    ['the first with all', inGroup('- A: a, the first, all'), 6, 'Use one of "the first" and "all", not both'],
    ['bad then path', inGroup('- A: a, then ancestors..0'), 6, 'Invalid property path "ancestors..0" after "then". Use dotted names or numbers, such as ancestors.0'],
    ['field outside a group', withModel('## S\n- A: a\n'), 5, 'A field must sit under a ### group'],
    ['text block outside a group', withModel('## S\na\n'), 5, 'A text block must sit under a ### group'],
    ['#### heading', withModel('## S\n### G\n#### Deep\n'), 6, `A level 4 heading is not allowed. Allowed forms: ${FORMS}`],
    ['nested list', inGroup('- A: a\n  - B: b'), 6, `A nested list is not allowed. Allowed forms: ${FORMS}`],
    ['code block', inGroup('```\ncode\n```'), 6, `A code block is not allowed. Allowed forms: ${FORMS}`],
    [
      'capital letter in target',
      inGroup('- A: Name_value'),
      6,
      'Invalid field target "Name_value". Use an alias such as name_value or a dotted path such as names.name_value (lowercase letters, digits and underscores)',
    ],
    [
      'space in target',
      inGroup('- A: name value'),
      6,
      'Invalid field target "name value". Use an alias such as name_value or a dotted path such as names.name_value (lowercase letters, digits and underscores)',
    ],
    ['field line without a label', inGroup('- just_a_field'), 6, 'Invalid field line "just_a_field". Write it as "- Label: field"'],
  ];

  it.each(cases)('reports one error for %s', (_name, source, line, message) => {
    expect(parse(source).errors).toEqual([{ line, message }]);
  });

  it('numbers list items individually', () => {
    const { errors } = parse(inGroup('- A: a\n- B: b\n- C: C'));
    expect(errors.map((e) => e.line)).toEqual([8]);
  });
});
