import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { convertHb, parse } from '../src/index.js';

const fixture = (name: string) => readFileSync(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url)), 'utf8');
const quartz = convertHb(fixture('heritage-asset-public-hb.md'));

const body = (source: string) => convertHb(source).markdown.split('---\n\n')[1].trim();

describe('convertHb on the Quartz template', () => {
  it('converts the Quartz template to the expected output', () => {
    expect(quartz.markdown).toBe(fixture('heritage-asset-public.expected.md'));
  });

  it('report matches the snapshot', () => {
    expect(quartz.report).toMatchSnapshot();
  });

  it('every TODO has a report entry and every entry has a TODO', () => {
    const comments = quartz.markdown.match(/<!-- TODO: convert by hand \(.*\)$/gm) ?? [];
    expect(comments.length).toBeGreaterThan(0);
    expect(comments).toEqual(quartz.report.todo.map((todo) => `<!-- TODO: convert by hand (${todo.reason})`));
  });

  it('converted output parses with no errors', () => {
    expect(parse(quartz.markdown).errors).toEqual([]);
  });
});

describe('convertHb rules', () => {
  it('turns a section marker into a ## heading and a ::Title:: group into ###', () => {
    expect(body('<!--section:asset-overview-->\n::IDs::\n::end::')).toBe('## Asset Overview\n### IDs');
  });

  it('opens an Overview section when a group comes first', () => {
    expect(body('::Names::\n::end::')).toBe('## Overview\n\n### Names');
  });

  it('keeps the Arches model name when given', () => {
    expect(convertHb('', { model: 'Place' }).markdown).toMatch(/^---\nmodel: Place\n---/);
  });

  it('writes an alias-only value as its last segment', () => {
    expect(body('::A::\n[Ref] {{ ha.ids.uuid.resourceid }}\n[Street] {{{ street }}}\n::end::')).toContain(
      '- Ref: resourceid\n- Street: street',
    );
  });

  it('drops each and if wrappers that only guard value lines', () => {
    const source = '::A::\n{{#each ha.addrs}}\n{{#if street.street_value}}\n[Street] {{{ street.street_value }}}\n{{/if}}\n{{/each}}\n::end::';
    expect(body(source)).toBe('## Overview\n\n### A\n- Street: street_value');
  });

  it('adds a where qualifier for an equal test', () => {
    const source = '::A::\n{{#each ha.d}}\n{{#if (equal kind "Y")}}\n[Note] {{{ note }}}\n{{/if}}\n{{/each}}\n::end::';
    expect(body(source)).toContain('- Note: note, where kind is Y');
  });

  it('converts the Names idiom', () => {
    const source = [
      '::Names::',
      '{{#if (includes ha.names "name_use" "Primary")}}',
      '{{#each ha.names}}',
      '{{#if (equal name_use "Primary")}}',
      '[Place Name] {{{ name }}}',
      '{{/if}}',
      '{{/each}}',
      '{{#each ha.names}}',
      '{{#if (not name_use "Primary")}}',
      '[Alternative Name] {{{ name }}}',
      '{{/if}}',
      '{{/each}}',
      '{{else}}',
      '{{#each ha.names}}',
      '{{#if @first}}',
      '[Place Name] {{{ name }}}',
      '{{else}}',
      '[Alternative Name] {{{ name }}}',
      '{{/if}}',
      '{{/each}}',
      '{{/if}}',
      '::end::',
    ].join('\n');
    const { markdown, report } = convertHb(source);
    expect(markdown).toContain(
      '- Place Name: name, where name_use is Primary, else the first\n- Alternative Name: name, the rest',
    );
    expect(report.todo).toEqual([]);
  });

  it('uses the each path for {{{ . }}} inside an each', () => {
    const source = '::A::\n{{#each a.b.types}}\n[Type] {{{ . }}}\n{{/each}}\n::end::';
    expect(body(source)).toContain('- Type: types');
  });

  it('reports {{{ . }}} outside an each', () => {
    const { report } = convertHb('::A::\n[Type] {{{ . }}}\n::end::');
    expect(report.todo.map((todo) => todo.reason)).toEqual(['"{{{ . }}}" outside an each']);
  });

  it('passes plain HTML through and drops Handlebars comments', () => {
    expect(body('<div class="x">\n{{! note }}\n</div>')).toBe('<div class="x">\n</div>');
  });

  it('turns anything else into a TODO above the commented-out original', () => {
    const { markdown, report } = convertHb('::A::\n[Lot] {{ lot }}/{{ plan }}\n::end::');
    expect(markdown).toContain('<!-- TODO: convert by hand (value is not a single alias)\n[Lot] {{ lot }}/{{ plan }}\n-->');
    expect(report.todo).toEqual([{ line: 2, reason: 'value is not a single alias', source: '[Lot] {{ lot }}/{{ plan }}' }]);
    expect(report.converted).toBe(0);
  });

  it('makes an unclosed block a TODO instead of dropping it', () => {
    const { report } = convertHb('{{#each a.b}}\n[X] {{{ x }}}');
    expect(report.todo.length).toBeGreaterThan(0);
  });
});
