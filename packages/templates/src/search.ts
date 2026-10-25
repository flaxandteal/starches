import { marked, type Token, type Tokens } from 'marked';
import type { Group, ParseError, Section } from './ast.js';
import { parseFieldRule } from './qualifiers.js';

const SECTIONS = ['Searchable', 'Card'];
const CARD_KEY = /^[A-Za-z][A-Za-z0-9_]*$/;

/** A `## Searchable` entry, in the `text.index` form: a field rule, or a string of `{alias}` placeholders. */
export interface SearchEntry {
  line: number;
  text: string;
}

/** A `- key: rule` card key, whose value is the rule's values as plain text. */
export interface CardRuleKey {
  line: number;
  key: string;
  rule: string;
}

/** A `### key` card key, whose value is markdown: literal blocks, and one group per `| label | rule |` table row. */
export interface CardMarkdownKey {
  line: number;
  key: string;
  section: Section;
}

export interface SearchFile {
  searchable: SearchEntry[];
  card: (CardRuleKey | CardMarkdownKey)[];
}

function countLines(text: string): number {
  return text.split('\n').length - 1;
}

/** Parses a `<model>.search.md` file; every problem is returned in `errors`, never thrown. */
export function parseSearch(source: string): { file: SearchFile; errors: ParseError[] } {
  const errors: ParseError[] = [];
  const file: SearchFile = { searchable: [], card: [] };
  let section: string | undefined;
  let markdown: CardMarkdownKey | undefined;
  let line = 1;

  function addKey(key: string, at: number): boolean {
    if (!CARD_KEY.test(key)) {
      errors.push({ line: at, message: `Invalid card key "${key}". Use letters, digits and underscores, starting with a letter` });
    } else if (file.card.some((entry) => entry.key === key)) {
      errors.push({ line: at, message: `Duplicate card key "${key}"` });
    } else {
      return true;
    }
    return false;
  }

  function addListItems(list: Tokens.List) {
    let at = line;
    for (const item of list.items) {
      const itemLine = at;
      at += countLines(item.raw);
      const text = item.text.trim();
      if (item.tokens.some((t) => t.type === 'list') || text.includes('\n')) {
        errors.push({ line: itemLine, message: 'A list item must be one line, with no nested list' });
        continue;
      }
      if (section === 'Searchable') {
        const entry = text.replace(/^"(.*)"$/, '$1');
        const result = parseFieldRule(entry.includes('{') ? `"${entry}"` : entry, itemLine);
        if ('error' in result) errors.push(result.error);
        else file.searchable.push({ line: itemLine, text: entry });
        continue;
      }
      const colon = text.indexOf(':');
      if (colon <= 0) {
        errors.push({ line: itemLine, message: `Invalid card line "${text}". Write it as "- key: field rule"` });
        continue;
      }
      const key = text.slice(0, colon).trim();
      const rule = text.slice(colon + 1).trim();
      const result = parseFieldRule(rule, itemLine);
      if ('error' in result) errors.push(result.error);
      else if (addKey(key, itemLine)) file.card.push({ line: itemLine, key, rule });
    }
  }

  function addTable(table: Tokens.Table, into: Section) {
    const [header, divider] = table.raw.split('\n');
    into.blocks.push({ type: 'html', line, html: `${header}\n${divider}\n` });
    table.rows.forEach((cells, i) => {
      const rowLine = line + 2 + i;
      if (cells.length !== 2) {
        errors.push({ line: rowLine, message: 'A card table row is "| label | field rule |"' });
        return;
      }
      const result = parseFieldRule(cells[1].text, rowLine);
      if ('error' in result) {
        errors.push(result.error);
        return;
      }
      const group: Group = { type: 'group', line: rowLine, title: '', attrs: {}, items: [{ type: 'field', line: rowLine, label: cells[0].text, rule: result.rule }] };
      into.blocks.push(group);
    });
    into.blocks.push({ type: 'html', line, html: '\n' });
  }

  for (const token of marked.lexer(source) as Token[]) {
    if (token.type === 'heading' && (token as Tokens.Heading).depth === 2) {
      const title = (token as Tokens.Heading).text.trim();
      if (!SECTIONS.includes(title)) errors.push({ line, message: `Unknown section "${title}". Allowed: ${SECTIONS.map((s) => `## ${s}`).join(', ')}` });
      section = title;
      markdown = undefined;
    } else if (token.type === 'heading' && (token as Tokens.Heading).depth === 3 && section === 'Card') {
      const key = (token as Tokens.Heading).text.trim();
      markdown = { line, key, section: { type: 'section', line, title: key, blocks: [] } };
      if (addKey(key, line)) file.card.push(markdown);
    } else if (markdown) {
      if (token.type === 'table') addTable(token as Tokens.Table, markdown.section);
      else markdown.section.blocks.push({ type: 'html', line, html: token.raw });
    } else if (token.type === 'list' && SECTIONS.includes(section ?? '')) {
      addListItems(token as Tokens.List);
    } else if (token.type !== 'space') {
      const message = section === 'Card'
        ? 'Under "## Card", write "- key: field rule" lines or a "### key" heading with markdown'
        : 'Write "## Searchable" with a list of entries, then "## Card"';
      errors.push({ line, message: `A ${token.type === 'heading' ? 'heading' : token.type} is not allowed here. ${message}` });
    }
    line += countLines(token.raw);
  }
  return { file, errors };
}
