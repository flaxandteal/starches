import { parse as parseYaml, YAMLParseError } from 'yaml';
import { marked, type Token, type Tokens } from 'marked';
import type { FieldRule, Frontmatter, Group, Html, Page, ParseError, Repeats, Section } from './ast.js';
import { parseFieldRule } from './qualifiers.js';

const FRONTMATTER_KEYS = ['model', 'title', 'hide-empty', 'repeats', 'icons', 'view', 'map'];
const REPEATS = ['rows', 'list', 'first'];
const VIEWS = ['public', 'full'];
const GROUP_ATTRS = ['icon', 'repeats'];
const HEADING_ATTRS = /\s*\{([^}]*)\}\s*$/;
const FRONTMATTER = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?\r?\n)?---[ \t]*(?:\r?\n|$)/;

const ALLOWED_FORMS =
  'a "## Section" heading, a "### Group" heading with optional {icon=name repeats=rows|list|first}, ' +
  'a "- Label: field" list item, a field rule on its own line, or HTML';

export function countLines(text: string): number {
  return text.split('\n').length - 1;
}

function disallowed(what: string, line: number): ParseError {
  return { line, message: `${what} is not allowed. Allowed forms: ${ALLOWED_FORMS}` };
}

function defaultFrontmatter(): Frontmatter {
  return { model: '', hideEmpty: true, repeats: 'rows', icons: true, view: 'public', map: false };
}

function parseFrontmatter(data: Record<string, unknown>, keyLine: (key: string) => number, errors: ParseError[]): Frontmatter {
  const frontmatter = defaultFrontmatter();

  function oneOf(key: string, allowed: string[]): string | undefined {
    const value = data[key];
    if (allowed.includes(String(value))) return String(value);
    errors.push({ line: keyLine(key), message: `Invalid ${key} "${value}". Allowed: ${allowed.join(', ')}` });
  }

  for (const key of Object.keys(data)) {
    if (!FRONTMATTER_KEYS.includes(key)) {
      errors.push({ line: keyLine(key), message: `Unknown frontmatter key "${key}". Allowed: ${FRONTMATTER_KEYS.join(', ')}` });
    }
  }

  if (typeof data.model === 'string' && data.model.trim()) {
    frontmatter.model = data.model.trim();
  } else {
    const line = 'model' in data ? keyLine('model') : 1;
    errors.push({ line, message: 'Missing required frontmatter key "model" (the name of the Arches model)' });
  }
  if ('title' in data) {
    const line = keyLine('title');
    const result =
      typeof data.title === 'string'
        ? parseFieldRule(data.title, line)
        : { error: { line, message: 'Invalid title. Use a field rule such as name_value' } };
    if ('rule' in result) frontmatter.title = result.rule;
    else errors.push(result.error);
  }
  for (const [key, field] of [['hide-empty', 'hideEmpty'], ['icons', 'icons'], ['map', 'map']] as const) {
    if (!(key in data)) continue;
    const value = oneOf(key, ['true', 'false']);
    if (value !== undefined) frontmatter[field] = value === 'true';
  }
  if ('repeats' in data) frontmatter.repeats = (oneOf('repeats', REPEATS) ?? 'rows') as Repeats;
  if ('view' in data) frontmatter.view = (oneOf('view', VIEWS) ?? 'public') as Frontmatter['view'];
  return frontmatter;
}

function parseGroupAttrs(text: string, line: number, errors: ParseError[]): Group['attrs'] {
  const attrs: Group['attrs'] = {};
  for (const pair of text.split(/\s+/).filter(Boolean)) {
    const [key, value] = pair.split('=');
    if (!GROUP_ATTRS.includes(key)) {
      errors.push({ line, message: `Unknown group attribute "${key}". Allowed: ${GROUP_ATTRS.join(', ')}` });
    } else if (!value) {
      errors.push({ line, message: `Group attribute "${key}" needs a value, as in ${key}=name` });
    } else if (key === 'icon') {
      attrs.icon = value;
    } else if (REPEATS.includes(value)) {
      attrs.repeats = value as Repeats;
    } else {
      errors.push({ line, message: `Invalid repeats "${value}". Allowed: ${REPEATS.join(', ')}` });
    }
  }
  return attrs;
}

/** Parses a Markdown page template into an AST; every problem is returned in `errors`, never thrown. */
export function parse(source: string): { page: Page; errors: ParseError[] } {
  const errors: ParseError[] = [];
  const block = FRONTMATTER.exec(source);
  const body = block ? source.slice(block[0].length) : source;
  let data: Record<string, unknown> = {};
  try {
    data = parseYaml(block?.[1] ?? '') ?? {};
  } catch (e) {
    const line = e instanceof YAMLParseError ? e.linePos?.[0].line ?? 1 : 1;
    const message = `Invalid frontmatter YAML: ${(e as Error).message.split('\n')[0]}`;
    const error = { line: line + 1, message };
    return { page: { frontmatter: defaultFrontmatter(), intro: [], sections: [] }, errors: [error] };
  }

  const offset = countLines(source) - countLines(body);
  const frontmatterLines = source.split('\n').slice(0, offset);
  const keyLine = (key: string) => {
    const index = frontmatterLines.findIndex((text) => text.startsWith(`${key}:`));
    return index + 1;
  };
  const page: Page = { frontmatter: parseFrontmatter(data, keyLine, errors), intro: [], sections: [] };

  let section: Section | undefined;
  let group: Group | undefined;
  let line = offset + 1;

  function addHtml(html: Html) {
    (group?.items ?? section?.blocks ?? page.intro).push(html);
  }
  function addRule(text: string, at: number): FieldRule | undefined {
    const result = parseFieldRule(text, at);
    if ('rule' in result) return result.rule;
    errors.push(result.error);
  }
  function addListItems(list: Tokens.List) {
    let at = line;
    for (const item of list.items) {
      const itemLine = at;
      at += countLines(item.raw);
      if (item.tokens.some((t) => t.type === 'list')) {
        errors.push(disallowed('A nested list', itemLine));
        continue;
      }
      const colon = item.text.indexOf(':');
      if (colon <= 0 || item.text.includes('\n')) {
        errors.push({ line: itemLine, message: `Invalid field line "${item.text.split('\n')[0]}". Write it as "- Label: field"` });
        continue;
      }
      const rule = addRule(item.text.slice(colon + 1), itemLine);
      if (rule) group!.items.push({ type: 'field', line: itemLine, label: item.text.slice(0, colon).trim(), rule });
    }
  }

  for (const token of marked.lexer(body) as Token[]) {
    switch (token.type) {
      case 'space':
        break;
      case 'heading': {
        const heading = token as Tokens.Heading;
        if (heading.depth === 2) {
          section = { type: 'section', line, title: heading.text, blocks: [] };
          group = undefined;
          page.sections.push(section);
        } else if (heading.depth === 3 && section) {
          const match = HEADING_ATTRS.exec(heading.text);
          const title = match ? heading.text.slice(0, match.index) : heading.text;
          const attrs = match ? parseGroupAttrs(match[1], line, errors) : {};
          group = { type: 'group', line, title, attrs, items: [] };
          section.blocks.push(group);
        } else if (heading.depth === 3) {
          errors.push({ line, message: 'A "###" group must sit under a "##" section' });
        } else {
          errors.push(disallowed(`A level ${heading.depth} heading`, line));
        }
        break;
      }
      case 'html':
        addHtml({ type: 'html', line, html: token.raw.replace(/\n+$/, '') });
        break;
      case 'list':
        if (group) addListItems(token as Tokens.List);
        else errors.push({ line, message: 'A field must sit under a ### group' });
        break;
      case 'paragraph':
        if (token.raw.startsWith('<')) {
          addHtml({ type: 'html', line, html: token.raw.replace(/\n+$/, '') });
          break;
        }
        if (!group) {
          errors.push({ line, message: 'A text block must sit under a ### group' });
          break;
        }
        (token as Tokens.Paragraph).text.split('\n').forEach((text, i) => {
          const rule = addRule(text, line + i);
          if (rule) group!.items.push({ type: 'text', line: line + i, rule });
        });
        break;
      default:
        errors.push(disallowed(token.type === 'code' ? 'A code block' : `A ${token.type}`, line));
    }
    line += countLines(token.raw);
  }
  return { page, errors };
}
