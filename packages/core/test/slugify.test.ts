import { describe, expect, it } from 'vitest';
import { slugify } from '../src/slugify.js';

// Expected values were produced once by running Alizarin 2.0.0-alpha.130's slugify on each input.
const cases: [string, unknown[], string][] = [
  ['spaces', ['Hello World'], 'hello-world'],
  ['underscores', ['snake_case_name'], 'snake-case-name'],
  ['trim', ['  Padded  '], 'padded'],
  ['punctuation', ['Punctuation, here! (ok)'], 'punctuation-here-ok'],
  ['accents are dropped', ['Café Münster'], 'caf-mnster'],
  ['leading and trailing hyphens', ['--lead and trail--'], 'lead-and-trail'],
  ['cut to 20 characters', ['a very long register name that exceeds twenty'], 'a-very-long-register'],
  ['maxLength', ['abcdefghij', 5], 'abcde'],
  ['underscore replaces first hyphen only', ['Two Words Here', 100, true], 'two_words-here'],
  ['underscore on hyphenated input', ['a-b-c-d', 100, true], 'a_b-c-d'],
  ['underscore with spaces', ['a b c', 100, true], 'a_b-c'],
  ['underscore with no hyphen', ['a_b', 100, true], 'a_b'],
  ['number input', [12345], '12345'],
  ['mixed separators', ['multi   space__mix'], 'multi-space-mix'],
  ['already a slug', ['Already-slugged'], 'already-slugged'],
  ['upper case', ['UPPER'], 'upper'],
  ['repeated hyphens', ['x--y'], 'x-y'],
  ['digits', ['Ab12 Cd34'], 'ab12-cd34'],
  ['null is stringified', [null], 'null'],
  ['empty string', [''], ''],
];

describe('slugify', () => {
  it.each(cases)('%s', (_label, args, expected) => {
    expect(slugify(...(args as [unknown, number?, boolean?]))).toBe(expected);
  });

  it('throws when nothing is left', () => {
    expect(() => slugify('!!!')).toThrow('Slugification resulted in empty string for input: !!!');
  });
});
