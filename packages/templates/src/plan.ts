import type { Field, FieldRule, Frontmatter, Html, Page, ParseError, Repeats, TextBlock } from './ast.js';
import { indexGraph, type GraphJson, type GraphNode, type GraphWarning } from './graph-index.js';
import { BUILT_IN_HANDLERS, placeholderPieces } from './qualifiers.js';
import { closest } from './suggest.js';

const FLATTENING_DATATYPES = ['concept-list', 'resource-instance-list', 'domain-value-list'];

export interface PlanStep {
  alias: string;
  /** True when the step is the top of a cardinality-n nodegroup, so it has one value per tile. */
  loop: boolean;
}

export interface ResolvedField {
  alias: string;
  datatype: string;
  nodegroup: string;
  /** From just below the model root down to the field. */
  chain: PlanStep[];
  /** The aliases of `chain` joined with `.`, as passed to `getValuesAtPath`. */
  path: string;
  /** True when the field is a list datatype, whose values are shown as one list. */
  flatten: boolean;
  /** Set when the field is a semantic node with children: its child fields, each read once per tile. */
  children?: ResolvedField[];
}

export interface PlannedRule extends FieldRule {
  field: ResolvedField;
  whereField?: ResolvedField;
  /** For a joined value: its literal text and fields in order. */
  parts?: (string | ResolvedField)[];
  labelField?: ResolvedField;
  /** For a site handler: every field of the tile, whose values the handler is given. */
  tileFields?: ResolvedField[];
}

export interface PlannedField extends Omit<Field, 'rule'> {
  rule: PlannedRule;
}

export interface PlannedText extends Omit<TextBlock, 'rule'> {
  rule: PlannedRule;
}

export interface PlannedGroup {
  type: 'group';
  line: number;
  title: string;
  icon?: string;
  repeats: Repeats;
  /** Alias of the loop step shared by every field, so the group repeats once per tile of it. */
  repeatsOn?: string;
  items: (PlannedField | PlannedText | Html)[];
}

export interface PlannedSection {
  type: 'section';
  line: number;
  title: string;
  blocks: (PlannedGroup | Html)[];
}

export interface Plan {
  model: string;
  title?: PlannedRule;
  hideEmpty: boolean;
  icons: boolean;
  view: Frontmatter['view'];
  /** Set only when the template turns the record map on. */
  map?: true;
  intro: Html[];
  sections: PlannedSection[];
}

export interface PlanResult {
  plan: Plan;
  errors: ParseError[];
  warnings: GraphWarning[];
}

export function loopAliases(field: ResolvedField): string[] {
  return field.chain.filter((step) => step.loop).map((step) => step.alias);
}

function deepestLoop(field: ResolvedField): string | undefined {
  return loopAliases(field).at(-1);
}

/** Expands each field alias of a parsed page to its node chain and works out where groups repeat. */
export function plan(page: Page, graph: GraphJson | { graph: GraphJson[] }): PlanResult {
  const index = indexGraph(graph);
  const errors: ParseError[] = [];
  const warnings: GraphWarning[] = [...index.warnings];

  function chainTo(node: GraphNode): PlanStep[] {
    const chain: PlanStep[] = [];
    for (let current: GraphNode | undefined = node; current && current !== index.root; ) {
      const isGroupTop = current.nodeid === current.nodegroup_id;
      const loop = isGroupTop && index.cardinalities.get(current.nodegroup_id!) === 'n';
      chain.unshift({ alias: current.alias ?? current.nodeid, loop });
      const parentId = index.parents.get(current.nodeid);
      current = parentId === undefined ? undefined : index.nodes.get(parentId);
    }
    return chain;
  }

  function unknown(alias: string, line: number): undefined {
    const near = closest(alias, index.aliases.keys());
    const hint = near ? ` Did you mean ${near}?` : '';
    errors.push({ line, message: `Unknown field "${alias}" (line ${line}).${hint}` });
  }

  function childNamed(parent: GraphNode, alias: string): GraphNode | undefined {
    for (const node of index.nodes.values()) {
      if (node.alias === alias && index.parents.get(node.nodeid) === parent.nodeid) return node;
    }
  }

  function resolve(target: string, line: number): ResolvedField | undefined {
    let node: GraphNode | undefined;
    for (const alias of target.split('.')) {
      const parent = node;
      const next = parent ? childNamed(parent, alias) : index.aliases.get(alias);
      if (!next) {
        if (parent && index.aliases.has(alias)) {
          errors.push({ line, message: `Field "${alias}" is not under "${parent.alias}" in "${target}" (line ${line})` });
          return undefined;
        }
        return unknown(alias, line);
      }
      node = next;
    }
    if (!node || node === index.root) {
      errors.push({ line, message: `"${target}" is the model root, not a field (line ${line})` });
      return undefined;
    }
    return toField(node);
  }

  function toField(node: GraphNode): ResolvedField {
    const chain = chainTo(node);
    const field: ResolvedField = {
      alias: node.alias!,
      datatype: node.datatype,
      nodegroup: node.nodegroup_id!,
      chain,
      path: chain.map((step) => step.alias).join('.'),
      flatten: FLATTENING_DATATYPES.includes(node.datatype),
    };
    if (node.datatype === 'semantic') {
      const children: ResolvedField[] = [];
      for (const child of index.nodes.values()) {
        if (child.alias && child.datatype !== 'semantic' && index.parents.get(child.nodeid) === node.nodeid) children.push(toField(child));
      }
      if (children.length > 0) field.children = children;
    }
    return field;
  }

  function inTile(other: ResolvedField, name: string, rule: FieldRule, field: ResolvedField, line: number): boolean {
    if (other.nodegroup === field.nodegroup) return true;
    const message =
      `"${name}" must be in the same tile as "${rule.target}", ` +
      `but they are in different nodegroups (line ${line})`;
    errors.push({ line, message });
    return false;
  }

  function tileFieldsOf(field: ResolvedField): ResolvedField[] {
    const fields: ResolvedField[] = [];
    for (const node of index.nodes.values()) {
      if (node.alias && node.datatype !== 'semantic' && node.nodegroup_id === field.nodegroup) fields.push(toField(node));
    }
    return fields;
  }

  const handlersWarned = new Set<string>();

  function planRule(rule: FieldRule, line: number): PlannedRule | undefined {
    const field = resolve(rule.target, line);
    if (!field) return undefined;
    const planned: PlannedRule = { ...rule, field };
    if (rule.where) {
      const whereField = resolve(rule.where.field, line);
      if (!whereField || !inTile(whereField, `where ${rule.where.field}`, rule, field, line)) return undefined;
      planned.whereField = whereField;
    }
    if (rule.join) {
      const parts: (string | ResolvedField)[] = [];
      for (const [i, piece] of placeholderPieces(rule.join).entries()) {
        if (i % 2 === 0) {
          if (piece) parts.push(piece);
          continue;
        }
        const part = resolve(piece, line);
        if (!part || !inTile(part, `{${piece}}`, rule, field, line)) return undefined;
        parts.push(part);
      }
      planned.parts = parts;
    }
    if (rule.labelFrom) {
      const labelField = resolve(rule.labelFrom, line);
      if (!labelField || !inTile(labelField, `label from ${rule.labelFrom}`, rule, field, line)) return undefined;
      planned.labelField = labelField;
    }
    if (rule.as && !BUILT_IN_HANDLERS.includes(rule.as)) {
      planned.tileFields = tileFieldsOf(field);
      if (!handlersWarned.has(rule.as)) {
        handlersWarned.add(rule.as);
        warnings.push({
          line,
          message: `"as ${rule.as}" (line ${line}) is not a built-in handler, so the site must provide format:${rule.as} in site.ts. Built in: ${BUILT_IN_HANDLERS.join(', ')}`,
        });
      }
    }
    return planned;
  }

  function checkGroup(title: string, line: number, fields: ResolvedField[]): string | undefined {
    const looping = fields.filter((field) => loopAliases(field).length > 0);
    for (const [i, a] of looping.entries()) {
      for (const b of looping.slice(i + 1)) {
        if (loopAliases(a).some((alias) => loopAliases(b).includes(alias))) continue;
        warnings.push({
          line,
          message:
            `Group "${title}" (line ${line}) mixes unrelated repeating fields: ${a.alias} (in ${deepestLoop(a)}) ` +
            `and ${b.alias} (in ${deepestLoop(b)}). Consider splitting it into two groups.`,
        });
        return undefined;
      }
    }
    if (fields.length === 0 || looping.length !== fields.length) return undefined;
    const deepest = deepestLoop(fields[0]);
    return fields.every((field) => deepestLoop(field) === deepest) ? deepest : undefined;
  }

  const modelName = page.frontmatter.model;
  if (modelName !== index.name) {
    errors.push({ line: 1, message: `The page is for model "${modelName}" but the graph is "${index.name}"` });
  }

  const { frontmatter } = page;
  const planned: Plan = {
    model: modelName,
    hideEmpty: frontmatter.hideEmpty,
    icons: frontmatter.icons,
    view: frontmatter.view,
    intro: page.intro,
    sections: [],
  };
  if (frontmatter.title) planned.title = planRule(frontmatter.title, 1);
  if (frontmatter.map) planned.map = true;

  for (const section of page.sections) {
    const blocks: PlannedSection['blocks'] = [];
    for (const block of section.blocks) {
      if (block.type === 'html') {
        blocks.push(block);
        continue;
      }
      const items: PlannedGroup['items'] = [];
      for (const item of block.items) {
        if (item.type === 'html') {
          items.push(item);
          continue;
        }
        const rule = planRule(item.rule, item.line);
        if (rule) items.push({ ...item, rule });
      }
      const fields = items.flatMap((item) => (item.type === 'html' ? [] : [item.rule.field]));
      const group: PlannedGroup = {
        type: 'group',
        line: block.line,
        title: block.title,
        repeats: block.attrs.repeats ?? frontmatter.repeats,
        items,
      };
      if (block.attrs.icon) group.icon = block.attrs.icon;
      const repeatsOn = checkGroup(block.title, block.line, fields);
      if (repeatsOn) group.repeatsOn = repeatsOn;
      blocks.push(group);
    }
    planned.sections.push({ type: 'section', line: section.line, title: section.title, blocks });
  }
  return { plan: planned, errors, warnings };
}
