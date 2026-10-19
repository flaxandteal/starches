export interface HbTodo {
  line: number;
  reason: string;
  source: string;
}

export interface HbReport {
  /** Field lines written to the new template. */
  converted: number;
  todo: HbTodo[];
}

interface Line {
  kind: 'line';
  text: string;
  n: number;
}

interface Block {
  kind: 'block';
  type: 'each' | 'if';
  expr: string;
  raw: string;
  start: number;
  end: number;
  body: Node[];
  otherwise?: Node[];
}

type Node = Line | Block;
type Fail = { reason: string };
type Result = string[] | Fail;

interface Context {
  top: boolean;
  each?: string;
  where?: string;
}

const PATH = /^[\w.]+$/;
const INCLUDES = /^\(includes\s+([\w.]+)\s+"(\w+)"\s+"([^"]+)"\)$/;
const EQUAL = /^\(equal\s+([\w.]+)\s+"([^"]*)"\)$/;
const HELPER = /\b(clean|not|or|any|includes|pointToCoords)\b/;
const VALUE = /^\{\{\{?\s*([\w.]+)\s*\}\}\}?$/;

const last = (path: string) => path.split('.').pop()!;
const failed = (result: object): result is Fail => 'reason' in result;

function helperReason(what: string, expr: string, fallback: string): Fail {
  const helper = HELPER.exec(expr);
  if (helper) return { reason: `${what} uses the helper "${helper[1]}"` };
  if (expr.endsWith('.length')) return { reason: `${what} uses ".length"` };
  return { reason: fallback };
}

function titleCase(slug: string): string {
  return slug
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/** Groups the lines into `#each`/`#if` blocks. An unclosed block is flattened back into lines, which then become TODOs. */
function scan(lines: string[]): Node[] {
  const root: Node[] = [];
  const open: { block: Block; inElse: boolean }[] = [];
  const into = () => {
    const top = open[open.length - 1];
    if (!top) return root;
    return top.inElse ? top.block.otherwise! : top.block.body;
  };

  lines.forEach((text, index) => {
    const n = index + 1;
    const trimmed = text.trim();
    const head = /^\{\{#(each|if)\s+([^{}]*?)\s*\}\}$/.exec(trimmed);
    const close = /^\{\{\/(each|if)\}\}$/.exec(trimmed);
    const top = open[open.length - 1];
    if (/^\{\{!.*\}\}$/.test(trimmed)) return;
    if (head) {
      open.push({ block: { kind: 'block', type: head[1] as 'each' | 'if', expr: head[2], raw: text, start: n, end: n, body: [] }, inElse: false });
    } else if (trimmed === '{{else}}' && top && !top.inElse) {
      top.inElse = true;
      top.block.otherwise = [];
    } else if (close && top?.block.type === close[1]) {
      open.pop();
      top.block.end = n;
      into().push(top.block);
    } else {
      into().push({ kind: 'line', text, n });
    }
  });

  while (open.length) {
    const { block } = open.pop()!;
    const parent = into();
    parent.push({ kind: 'line', text: block.raw, n: block.start }, ...block.body);
    if (block.otherwise) parent.push({ kind: 'line', text: '{{else}}', n: block.start }, ...block.otherwise);
  }
  return root;
}

/** Converts a Handlebars `*-hb.md` template to the page format; what it cannot convert becomes a TODO comment and a report entry. */
export function convertHb(source: string, options: { model?: string } = {}): { markdown: string; report: HbReport } {
  const sourceLines = source.replace(/\r\n/g, '\n').split('\n');
  const report: HbReport = { converted: 0, todo: [] };
  let sectionSeen = false;

  function parseField(line: string, ctx: Context): { label: string; alias: string } | Fail {
    const field = /^\[([^\]{}]+)\]\s*(.*)$/.exec(line.trim());
    if (!field) return { reason: 'line is not a [Label] value line' };
    const value = VALUE.exec(field[2].trim());
    if (!value) return helperReason('value', field[2], 'value is not a single alias');
    if (value[1] === '.' && !ctx.each) return { reason: '"{{{ . }}}" outside an each' };
    return { label: field[1].trim(), alias: last(value[1] === '.' ? ctx.each! : value[1]) };
  }

  function convertLine(node: Line, ctx: Context): Result {
    const text = node.text.trim();
    if (text === '') return [''];
    if (/^::.*::$/.test(text) || /^<!--section:[\w-]+-->$/.test(text)) {
      if (!ctx.top) return { reason: 'a group or section inside a block' };
      return convertHeading(text);
    }
    if (text.startsWith('[')) {
      const field = parseField(text, ctx);
      if (failed(field)) return field;
      report.converted++;
      return [`- ${field.label}: ${field.alias}${ctx.where ?? ''}`];
    }
    if (text.startsWith('<') && !text.includes('{{')) return [node.text];
    return { reason: 'line is not a field, a group or plain HTML' };
  }

  function convertHeading(text: string): Result {
    const section = /^<!--section:([\w-]+)-->$/.exec(text);
    if (section) {
      sectionSeen = true;
      return [`## ${titleCase(section[1])}`];
    }
    if (text === '::end::') return [''];
    const title = text.slice(2, -2).trim();
    if (title.includes('{{')) return { reason: 'group title is built from data' };
    const heading = `### ${title}`;
    if (sectionSeen) return [heading];
    sectionSeen = true;
    return ['## Overview', '', heading];
  }

  function convertAll(nodes: Node[], ctx: Context): Result {
    const out: string[] = [];
    for (const node of nodes) {
      const result = convertNode(node, ctx);
      if (failed(result)) return result;
      out.push(...result);
    }
    return out;
  }

  function convertNode(node: Node, ctx: Context): Result {
    return node.kind === 'line' ? convertLine(node, ctx) : convertBlock(node, ctx);
  }

  function convertBlock(block: Block, ctx: Context): Result {
    const inner = { ...ctx, top: false };
    if (block.type === 'each') {
      if (block.otherwise) return { reason: 'each with an else branch' };
      if (!PATH.test(block.expr)) return { reason: 'each over an expression' };
      return convertAll(block.body, { ...inner, each: block.expr });
    }
    const names = INCLUDES.test(block.expr) ? namesIdiom(block) : undefined;
    if (names) return names;
    if (block.otherwise) return { reason: 'if with an else branch' };
    if (PATH.test(block.expr) && !block.expr.endsWith('.length')) return convertAll(block.body, inner);
    const equal = EQUAL.exec(block.expr);
    if (equal && !ctx.where) {
      return convertAll(block.body, { ...inner, where: `, where ${last(equal[1])} is ${equal[2]}` });
    }
    return helperReason('condition', block.expr, 'condition is not supported');
  }

  const content = (nodes: Node[] = []) => nodes.filter((node) => node.kind === 'block' || node.text.trim());

  function only(nodes: Node[] | undefined, type: Block['type'], expr: string): Block | undefined {
    const [first, ...rest] = content(nodes);
    if (rest.length || first?.kind !== 'block' || first.type !== type || first.expr !== expr) return undefined;
    return first;
  }

  function fieldIn(nodes: Node[] | undefined) {
    const [line, ...rest] = content(nodes);
    if (rest.length || line?.kind !== 'line') return undefined;
    const field = parseField(line.text, { top: false });
    return failed(field) ? undefined : field;
  }

  function guardedField(each: Block | undefined, expr: string) {
    const guard = only(each?.body, 'if', expr);
    return fieldIn(guard?.body);
  }

  // The Names idiom: a primary name, the other names, and a fallback when none is marked primary.
  function namesIdiom(block: Block): Result | undefined {
    const [, list, field, value] = INCLUDES.exec(block.expr)!;
    const [first, second, ...extra] = content(block.body);
    const [fallback, ...extraElse] = content(block.otherwise);
    if (!second || extra.length || extraElse.length) return undefined;

    const primary = guardedField(only([first], 'each', list), `(equal ${field} "${value}")`);
    const alternate = guardedField(only([second], 'each', list), `(not ${field} "${value}")`);
    const firstOrRest = only(only([fallback], 'each', list)?.body, 'if', '@first');
    const asPrimary = fieldIn(firstOrRest?.body);
    const asAlternate = fieldIn(firstOrRest?.otherwise);
    if (!primary || !alternate || !asPrimary || !asAlternate) return undefined;
    const same = (a: { label: string; alias: string }, b: { label: string; alias: string }) =>
      a.label === b.label && a.alias === b.alias;
    if (!same(primary, asPrimary) || !same(alternate, asAlternate)) return undefined;

    report.converted += 2;
    return [
      `- ${primary.label}: ${primary.alias}, where ${last(field)} is ${value}, else the first`,
      `- ${alternate.label}: ${alternate.alias}, the rest`,
    ];
  }

  const out: string[] = [];
  for (const node of scan(sourceLines)) {
    const result = convertNode(node, { top: true });
    if (!failed(result)) {
      out.push(...result);
      continue;
    }
    const start = node.kind === 'line' ? node.n : node.start;
    const end = node.kind === 'line' ? node.n : node.end;
    const original = sourceLines.slice(start - 1, end).join('\n');
    report.todo.push({ line: start, reason: result.reason, source: original });
    out.push('', `<!-- TODO: convert by hand (${result.reason})`, original.replaceAll('-->', '-- >'), '-->', '');
  }

  const model = options.model ?? 'CHANGE-ME  # set this to the Arches model name';
  const body = out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return { markdown: `---\nmodel: ${model}\n---\n\n${body}\n`, report };
}
