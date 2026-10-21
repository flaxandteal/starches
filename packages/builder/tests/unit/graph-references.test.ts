import { unrecognisedGraphNames } from '../../src/assets';

const graphs: any = { models: { g1: { name: 'Heritage Place' } } };
const config = (over: any = {}): any => ({ filters: [], thumbnail: [], files: [], indexTemplates: {}, ...over });

describe('unrecognisedGraphNames', () => {
  it('accepts the display name', () => {
    const c = config({ filters: [{ graph: 'Heritage Place' }] });
    expect(unrecognisedGraphNames(c, graphs)).toEqual([]);
  });

  it('accepts the class name', () => {
    const c = config({ filters: [{ graph: 'HeritagePlace' }, { graph: 'heritageplace' }] });
    expect(unrecognisedGraphNames(c, graphs)).toEqual([]);
  });

  it('reports a name no model has', () => {
    const c = config({ filters: [{ graph: 'Shipwreck' }] });
    expect(unrecognisedGraphNames(c, graphs)).toEqual(['Shipwreck']);
  });

  it('checks filters, thumbnails, files and indexTemplates keys', () => {
    const c = config({
      filters: [{ graph: 'A' }],
      thumbnail: [{ graph: 'B' }, { graph: '*' }],
      files: [{ graph: 'C' }],
      indexTemplates: { D: 'd.hbs', _unknown: 'u.hbs', HeritagePlace: 'h.hbs' },
    });
    expect(unrecognisedGraphNames(c, graphs).sort()).toEqual(['A', 'B', 'C', 'D']);
  });
});
