import { unrecognisedGraphNames } from '../../src/assets';

const graphs: any = { models: { g1: { name: 'Heritage Place' } } };
const config = (keys: string[]): any => ({ sources: [], graphs: Object.fromEntries(keys.map((key) => [key, {}])) });

describe('unrecognisedGraphNames', () => {
  it('accepts the display name, the class name and the graph id', () => {
    expect(unrecognisedGraphNames(config(['Heritage Place', 'HeritagePlace', 'heritageplace', 'g1']), graphs)).toEqual([]);
  });

  it('reports a key no model has, and never the "*" default', () => {
    expect(unrecognisedGraphNames(config(['Shipwreck', '*']), graphs)).toEqual(['Shipwreck']);
  });
});
