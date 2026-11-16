import { readFile } from 'node:fs/promises';
import { sep } from 'node:path';
import type { Plugin } from 'esbuild';

const cssTag = /(?:^|[^\w$.])css$/;
// A `/` after one of these starts a regular expression; after anything else it divides.
const regexAfter = /(?:^|[(,=:[!&|?{};+\-*%<>~^]|\b(?:return|typeof|case|do|else|in|of|void|yield|await))\s*$/;
// A CSS escape as written in a template: the backslash (itself escaped for JavaScript) and the character, or up to six hex digits and the one space that ends them.
const cssEscape = /\\\\(?:[0-9a-fA-F]{1,6}\s?|[^])/y;
const quote = /['"]/;
// Punctuation a space beside is redundant: after any of these, or before any but the colon, which a selector such as `.a :hover` needs.
const tight = (chars: string, c: string) => c !== '' && chars.includes(c);

// The static parts of one css template minified, or as written when a part leaves a string or comment open, or holds a JavaScript escape other than `\\`.
function minifyParts(parts: string[]): string[] {
  if (parts.some((part) => /\\[^\\]/.test(part.replaceAll('\\\\', '')))) return parts;
  const minified: string[] = [];
  for (const [index, part] of parts.entries()) {
    let out = '';
    let i = 0;
    while (i < part.length) {
      cssEscape.lastIndex = i;
      const escape = cssEscape.exec(part);
      if (escape) {
        out += escape[0];
        i += escape[0].length;
        continue;
      }
      const c = part[i];
      if (quote.test(c)) {
        let end = i + 1;
        while (end < part.length && part[end] !== c) end += part.startsWith('\\\\', end) ? 3 : 1;
        if (end >= part.length) return parts;
        out += part.slice(i, end + 1);
        i = end + 1;
        continue;
      }
      if (/\s/.test(c) || part.startsWith('/*', i)) {
        while (i < part.length && (/\s/.test(part[i]) || part.startsWith('/*', i))) {
          if (part[i] !== '/') {
            i++;
            continue;
          }
          const end = part.indexOf('*/', i + 2);
          if (end < 0) return parts;
          i = end + 2;
        }
        // At either end of a part an interpolation sits next to the space, so the space stays unless punctuation on this side makes it redundant.
        const before = out.at(-1) ?? (index === 0 ? '{' : '');
        const after = part[i] ?? (index === parts.length - 1 ? '}' : '');
        if (!tight('{};,:', before) && !tight('{};,', after)) out += ' ';
        continue;
      }
      if (c === '}' && out.endsWith(';')) out = out.slice(0, -1);
      out += c;
      i++;
    }
    minified.push(out);
  }
  return minified;
}

/** Rewrites TypeScript source with the static CSS of each css`…` template minified, leaving its `${…}` interpolations as written. */
export function minifyCssTemplates(source: string): string {
  let i = 0;

  // Copies code up to the `}` that closes the current interpolation, or to the end of the source.
  function code(inInterpolation: boolean): string {
    let out = '';
    let depth = 0;
    while (i < source.length) {
      const c = source[i];
      if (c === '`') {
        out += template(cssTag.test(out.slice(-4)));
        continue;
      }
      let end = -1;
      if (quote.test(c)) {
        end = i + 1;
        while (end < source.length && source[end] !== c) end += source[end] === '\\' ? 2 : 1;
        end++;
      } else if (source.startsWith('//', i)) {
        end = source.indexOf('\n', i);
        if (end < 0) end = source.length;
      } else if (source.startsWith('/*', i)) {
        end = source.indexOf('*/', i + 2) + 2;
      } else if (c === '/' && regexAfter.test(out.slice(-20))) {
        end = i + 1;
        let inClass = false;
        while (end < source.length && (inClass || source[end] !== '/')) {
          if (source[end] === '\\') end++;
          else if (source[end] === '[') inClass = true;
          else if (source[end] === ']') inClass = false;
          end++;
        }
        end++;
      }
      if (end > i) {
        out += source.slice(i, end);
        i = end;
        continue;
      }
      if (c === '{') depth++;
      if (c === '}' && depth-- === 0 && inInterpolation) return out;
      out += c;
      i++;
    }
    return out;
  }

  function template(isCss: boolean): string {
    const parts = [''];
    const expressions: string[] = [];
    i++;
    while (i < source.length && source[i] !== '`') {
      if (source[i] === '\\') {
        parts[parts.length - 1] += source.slice(i, i + 2);
        i += 2;
      } else if (source.startsWith('${', i)) {
        i += 2;
        expressions.push(code(true));
        i++;
        parts.push('');
      } else {
        parts[parts.length - 1] += source[i];
        i++;
      }
    }
    i++;
    const written = isCss ? minifyParts(parts) : parts;
    return `\`${written.map((part, index) => (index === 0 ? part : `\${${expressions[index - 1]}}${part}`)).join('')}\``;
  }

  return code(false);
}

/** Minifies the css`…` templates of the TypeScript under `packagesDir` as esbuild loads it; Lit keeps a template's whitespace, and esbuild's own minify leaves template contents alone. */
export function minifyCssPlugin(packagesDir: string): Plugin {
  return {
    name: 'minify-css-templates',
    setup(build) {
      build.onLoad({ filter: /\.ts$/ }, async ({ path }) => {
        if (!path.startsWith(packagesDir + sep) || path.includes('node_modules')) return undefined;
        const source = await readFile(path, 'utf8');
        if (!source.includes('css`')) return undefined;
        return { contents: minifyCssTemplates(source), loader: 'ts' };
      });
    },
  };
}
