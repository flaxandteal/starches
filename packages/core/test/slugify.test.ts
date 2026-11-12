import { describe, expect, it } from 'vitest';
import { slugify } from '../src/slugify.js';

// Expected values were produced once by running Alizarin 2.0.0-alpha.130's slugify on each input.
const cases: [string, unknown, string][] = [
  ['spaces', 'Hello World', 'hello-world'],
  ['underscores', 'snake_case_name', 'snake-case-name'],
  ['trim', '  Padded  ', 'padded'],
  ['punctuation', 'Punctuation, here! (ok)', 'punctuation-here-ok'],
  ['accents are dropped', 'Café Münster', 'caf-mnster'],
  ['leading and trailing hyphens', '--lead and trail--', 'lead-and-trail'],
  ['cut to 20 characters', 'a very long register name that exceeds twenty', 'a-very-long-register'],
  ['number input', 12345, '12345'],
  ['mixed separators', 'multi   space__mix', 'multi-space-mix'],
  ['already a slug', 'Already-slugged', 'already-slugged'],
  ['upper case', 'UPPER', 'upper'],
  ['repeated hyphens', 'x--y', 'x-y'],
  ['digits', 'Ab12 Cd34', 'ab12-cd34'],
  ['null is stringified', null, 'null'],
  ['empty string', '', ''],
];

describe('slugify', () => {
  it.each(cases)('%s', (_label, name, expected) => {
    expect(slugify(name)).toBe(expected);
  });

  it('throws when nothing is left', () => {
    expect(() => slugify('!!!')).toThrow('Slugification resulted in empty string for input: !!!');
  });
});
