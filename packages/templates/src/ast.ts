export type Repeats = 'rows' | 'list' | 'first';

export interface FieldRule {
  target: string;
  where?: { field: string; value: string };
  elseFirst?: true;
  rest?: true;
  first?: true;
  all?: true;
  /** A property path walked on each value found, such as `ancestors.0`. */
  then?: string;
  /** A built-in handler (date, link, markdown, coordinates) or the name of one the site provides. */
  as?: string;
  /** A quoted `{name}` placeholder string; `target` is its first placeholder. */
  join?: string;
  /** Another field of the same tile whose value labels each value. */
  labelFrom?: string;
}

export interface ParseError {
  line: number;
  message: string;
}

export interface Frontmatter {
  model: string;
  title?: FieldRule;
  hideEmpty: boolean;
  repeats: Repeats;
  icons: boolean;
  view: 'public' | 'full';
  /** Whether the record page shows the record map. */
  map: boolean;
}

export interface Field {
  type: 'field';
  line: number;
  label: string;
  rule: FieldRule;
}

export interface TextBlock {
  type: 'text';
  line: number;
  rule: FieldRule;
}

export interface Html {
  type: 'html';
  line: number;
  html: string;
}

export interface Group {
  type: 'group';
  line: number;
  title: string;
  attrs: { icon?: string; repeats?: Repeats };
  items: (Field | TextBlock | Html)[];
}

export interface Section {
  type: 'section';
  line: number;
  title: string;
  blocks: (Group | Html)[];
}

export interface Page {
  frontmatter: Frontmatter;
  /** HTML that appears before the first `##` heading. */
  intro: Html[];
  sections: Section[];
}
