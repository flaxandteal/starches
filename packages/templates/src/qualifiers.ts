import type { FieldRule, ParseError } from './ast.js';

export const ALLOWED_QUALIFIERS =
  'where <field> is <value>, else the first, the rest, the first, all, then <property path>, ' +
  'as date, as link, as markdown, as coordinates, as <handler name>, label from <field>';

/** The `as` handlers the renderer applies itself; any other name is looked up on the site as `format:<name>`. */
export const BUILT_IN_HANDLERS = ['date', 'link', 'markdown', 'coordinates'];

const TARGET = /^[a-z0-9_]+(\.[a-z0-9_]+)*$/;
const WHERE = /^where\s+(\S+)\s+is\s+(.+)$/;
const AS = /^as\s+([A-Za-z][A-Za-z0-9_-]*)$/;
const LABEL_FROM = /^label from\s+(\S+)$/;
const THEN = /^then\s+(\S+)$/;
const PROPERTY_PATH = /^[A-Za-z0-9_]+(\.[A-Za-z0-9_]+)*$/;

function invalidTarget(text: string, line: number): { error: ParseError } {
  const message =
    `Invalid field target "${text}". Use an alias such as name_value or a dotted path such as ` +
    'names.name_value (lowercase letters, digits and underscores)';
  return { error: { line, message } };
}

/** Splits a `{name}` placeholder string: the placeholders are at the odd positions, and a string with none is one placeholder. */
export function placeholderPieces(entry: string): string[] {
  return entry.includes("{") ? entry.split(/\{([^}]*)\}/) : ["", entry];
}

/** A quoted `"{a}/{b}"` string as a rule on its first placeholder, with the qualifiers that follow it. */
function parseJoin(text: string, line: number): { rule: FieldRule; qualifiers: string } | { error: ParseError } {
  const close = text.indexOf('"', 1);
  const rest = text.slice(close + 1).trim();
  if (close < 0 || (rest !== '' && !rest.startsWith(','))) {
    return { error: { line, message: `Invalid joined value ${text}. Write it as "{field}/{field}", then any qualifiers after a comma` } };
  }
  const join = text.slice(1, close);
  const names = placeholderPieces(join).filter((_piece, i) => i % 2 === 1);
  if (!join.includes('{')) return { error: { line, message: `Joined value "${join}" has no {field} placeholder` } };
  for (const name of names) {
    if (!TARGET.test(name)) return invalidTarget(name, line);
  }
  return { rule: { target: names[0], join }, qualifiers: rest.slice(1) };
}

/** Parses `target, qualifier, ...` or `"{a} - {b}", qualifier, ...` into a rule, or returns the first problem found. */
export function parseFieldRule(text: string, line: number): { rule: FieldRule } | { error: ParseError } {
  text = text.trim();
  let rule: FieldRule;
  let qualifiers: string[];
  if (text.startsWith('"')) {
    const joined = parseJoin(text, line);
    if ('error' in joined) return joined;
    rule = joined.rule;
    qualifiers = joined.qualifiers.trim() === '' ? [] : joined.qualifiers.split(',').map((piece) => piece.trim());
  } else {
    const [first, ...rest] = text.split(',').map((piece) => piece.trim());
    if (!TARGET.test(first)) return invalidTarget(first, line);
    rule = { target: first };
    qualifiers = rest;
  }

  let previous = '';
  const seen = new Set<string>();
  for (const qualifier of qualifiers) {
    const where = WHERE.exec(qualifier);
    const as = AS.exec(qualifier);
    const then = THEN.exec(qualifier);
    const labelFrom = LABEL_FROM.exec(qualifier);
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
    } else if (qualifier === 'the first' || qualifier === 'all') {
      kind = 'first or all';
      if (seen.has(kind)) {
        return { error: { line, message: `Use one of "the first" and "all", not both` } };
      }
      if (qualifier === 'all') rule.all = true;
      else rule.first = true;
    } else if (then) {
      kind = 'then';
      if (!PROPERTY_PATH.test(then[1])) {
        return { error: { line, message: `Invalid property path "${then[1]}" after "then". Use dotted names or numbers, such as ancestors.0` } };
      }
      rule.then = then[1];
    } else if (as) {
      kind = 'as';
      rule.as = as[1];
    } else if (labelFrom) {
      kind = 'label';
      if (!TARGET.test(labelFrom[1])) return invalidTarget(labelFrom[1], line);
      rule.labelFrom = labelFrom[1];
    } else {
      return { error: { line, message: `Unknown qualifier "${qualifier}". Allowed: ${ALLOWED_QUALIFIERS}` } };
    }
    if (seen.has(kind)) {
      return { error: { line, message: `Duplicate qualifier "${qualifier}"` } };
    }
    seen.add(kind);
    previous = kind;
  }
  if (rule.join && (rule.then || BUILT_IN_HANDLERS.includes(rule.as ?? ''))) {
    return { error: { line, message: `A joined value takes no "then" or built-in "as"; only a handler of your own, as in "as my_handler"` } };
  }
  return { rule };
}
