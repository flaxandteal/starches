import { transform } from 'esbuild';
import { describe, expect, it } from 'vitest';
import { minifyCssTemplates } from '../src/minify-css.js';

// esbuild keeps the space after a colon in an at-rule's condition, where it means nothing.
const cssOf = async (text: string) => (await transform(text, { loader: 'css', minify: true })).code.replaceAll(': ', ':');

describe('minifyCssTemplates', () => {
  it('collapses whitespace and comments, and drops the last semicolon of a block', () => {
    const source = [
      'const styles = css`',
      '  /* the host */',
      '  :host {',
      '    display: block;',
      '    margin: 0 auto;',
      '  }',
      '',
      '  .a :hover,',
      '  .b > .c {',
      '    width: calc(100% - 2px);',
      '  }',
      '`;',
    ].join('\n');
    expect(minifyCssTemplates(source)).toBe('const styles = css`:host{display:block;margin:0 auto}.a :hover,.b > .c{width:calc(100% - 2px)}`;');
  });

  it('keeps each interpolation in place, with the spaces a value needs around it', () => {
    const source = "css`\n  .a {\n    border: 1px solid ${token('colour.border')};\n    padding: ${token('space.sm')} ${token('space.md')};\n  }\n  ${unsafeCSS(extra)}\n`";
    expect(minifyCssTemplates(source)).toBe("css`.a{border:1px solid ${token('colour.border')};padding:${token('space.sm')} ${token('space.md')}}${unsafeCSS(extra)}`");
  });

  it('keeps strings and escapes exactly as written', () => {
    const source = "css`\n  .a::before {\n    content: '  a  /* b */  ';\n  }\n  .b::before {\n    content: '\\\\2212';\n  }\n  .c\\\\31  .d {\n    color: red;\n  }\n`";
    expect(minifyCssTemplates(source)).toBe("css`.a::before{content:'  a  /* b */  '}.b::before{content:'\\\\2212'}.c\\\\31  .d{color:red}`");
  });

  it('leaves @media and @container blocks meaning the same CSS', async () => {
    const text = '\n  @media (min-width: 40rem) {\n    h1 { font-size: 2rem; }\n  }\n  @container card (min-width: 30rem) {\n    .a { display: grid; }\n  }\n';
    const minified = minifyCssTemplates(`css\`${text}\``).slice(4, -1);
    expect(minified).toBe('@media (min-width:40rem){h1{font-size:2rem}}@container card (min-width:30rem){.a{display:grid}}');
    expect(await cssOf(minified)).toBe(await cssOf(text));
  });

  it('leaves html and untagged templates, and code that only looks like a css template, as written', () => {
    const source = [
      'const a = html`<p>  ${x}  </p>`;',
      'const b = `  a  { b }  `;',
      "const c = 'css`  a  { b }  `';",
      '// css`  a  { b }  `',
      'const d = /`/.test(e) ? `${f}.css` : css`  .g { h: i; }  `;',
    ].join('\n');
    const expected = source.replace('css`  .g { h: i; }  `', 'css`.g{h:i}`');
    expect(minifyCssTemplates(source)).toBe(expected);
  });

  it('minifies a css template nested in an interpolation', () => {
    const source = 'html`<p>  ${open ? css`  .a { b: c; }  ` : nothing}  </p>`';
    expect(minifyCssTemplates(source)).toBe('html`<p>  ${open ? css`.a{b:c}` : nothing}  </p>`');
  });

  it('leaves a template as written when a string runs across an interpolation', () => {
    const source = "css`\n  .a::before { content: '  ${label}  '; }\n`";
    expect(minifyCssTemplates(source)).toBe(source);
  });
});
