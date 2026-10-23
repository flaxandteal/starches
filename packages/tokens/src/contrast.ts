/** A declared foreground, background and the least WCAG contrast ratio they must reach. */
export type Pair = [foreground: string, background: string, minimum: number];

export interface PairResult {
  foreground: string;
  background: string;
  foregroundValue: string;
  backgroundValue: string;
  minimum: number;
  ratio: number | null;
  /** Set when the pair fails, or when a colour cannot be measured. */
  problem?: string;
}

interface Colour {
  rgb: [number, number, number];
  alpha: number;
}

function parseColour(value: string): Colour | null {
  const text = value.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(text);
  if (hex) {
    const digits = hex[1].length <= 4 ? [...hex[1]].map((d) => d + d).join('') : hex[1];
    const byte = (i: number) => parseInt(digits.slice(i, i + 2), 16);
    return { rgb: [byte(0), byte(2), byte(4)], alpha: digits.length === 8 ? byte(6) / 255 : 1 };
  }
  const fn = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(text);
  if (!fn) return null;
  const alpha = fn[4] === undefined ? 1 : fn[4].endsWith('%') ? parseFloat(fn[4]) / 100 : parseFloat(fn[4]);
  return { rgb: [Number(fn[1]), Number(fn[2]), Number(fn[3])], alpha };
}

function luminance([r, g, b]: [number, number, number]): number {
  const [lr, lg, lb] = [r, g, b].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
}

function ratioOf(a: Colour, b: Colour): number {
  const [x, y] = [luminance(a.rgb), luminance(b.rgb)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** Why a colour cannot take part in a contrast check, or null if it can. */
function unmeasurable(label: string, path: string, value: string, colour: Colour | null): string | null {
  if (!colour) return `${label} ${path} (${value}) is not a hex or rgb() colour`;
  if (colour.alpha < 1) return `${label} ${path} (${value}) is not opaque, so its contrast depends on what is behind it`;
  return null;
}

/** Truncates to two places so a ratio just under its minimum is never shown as meeting it. */
export function formatRatio(ratio: number): string {
  return (Math.floor(ratio * 100) / 100).toFixed(2);
}

/** Measures each pair against a theme's resolved token values; a pair with a `problem` fails. */
export function checkTheme(values: Record<string, string | number>, pairs: Pair[]): PairResult[] {
  return pairs.map(([foreground, background, minimum]) => {
    for (const path of [foreground, background]) {
      if (!(path in values)) throw new Error(`contrast pair uses unknown token ${path}`);
    }
    const foregroundValue = String(values[foreground]);
    const backgroundValue = String(values[background]);
    const result: PairResult = { foreground, background, foregroundValue, backgroundValue, minimum, ratio: null };
    const fg = parseColour(foregroundValue);
    const bg = parseColour(backgroundValue);
    const problem = unmeasurable('foreground', foreground, foregroundValue, fg) ?? unmeasurable('background', background, backgroundValue, bg);
    if (problem) return { ...result, problem };
    const ratio = ratioOf(fg as Colour, bg as Colour);
    if (ratio >= minimum) return { ...result, ratio };
    return { ...result, ratio, problem: `${foreground} ${foregroundValue} on ${background} ${backgroundValue} is ${formatRatio(ratio)}:1, needs ${minimum}:1` };
  });
}
