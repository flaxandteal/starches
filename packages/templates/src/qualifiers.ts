import type { FieldRule, ParseError } from './ast.js';

export const ALLOWED_QUALIFIERS =
  'where <field> is <value>, else the first, the rest, as date, as link, as markdown';

const TARGET = /^[a-z0-9_]+(\.[a-z0-9_]+)*$/;
const WHERE = /^where\s+(\S+)\s+is\s+(.+)$/;
const AS = /^as\s+(date|link|markdown)$/;

function invalidTarget(text: string, line: number): { error: ParseError } {
  const message =
    `Invalid field target "${text}". Use an alias such as name_value or a dotted path such as ` +
    'names.name_value (lowercase letters, digits and underscores)';
  return { error: { line, message } };
}

/** Parses `target, qualifier, ...` into a rule, or returns the first problem found. */
export function parseFieldRule(text: string, line: number): { rule: FieldRule } | { error: ParseError } {
  const [first, ...qualifiers] = text.split(',').map((piece) => piece.trim());
  if (!TARGET.test(first)) return invalidTarget(first, line);

  const rule: FieldRule = { target: first };
  let previous = '';
  const seen = new Set<string>();
  for (const qualifier of qualifiers) {
    const where = WHERE.exec(qualifier);
    const as = AS.exec(qualifier);
    let kind: string;
    if (where) {
      kind = 'where';
      if (!TARGET.test(where[1])) return invalidTarget(where[1], line);
      rule.where = { field: where[1], value: where[2].trim() };
    } else if (qualifier === 'else the first') {
      kind = 'else';
      if (previous !== 'where') {
        return { error: { line, message: '"else the first" must come straight after a "where" qualifier' } };
      }
      rule.elseFirst = true;
    } else if (qualifier === 'the rest') {
      kind = 'rest';
      rule.rest = true;
    } else if (as) {
      kind = 'as';
      rule.as = as[1] as 'date' | 'link' | 'markdown';
    } else {
      return { error: { line, message: `Unknown qualifier "${qualifier}". Allowed: ${ALLOWED_QUALIFIERS}` } };
    }
    if (seen.has(kind)) {
      return { error: { line, message: `Duplicate qualifier "${qualifier}"` } };
    }
    seen.add(kind);
    previous = kind;
  }
  return { rule };
}
