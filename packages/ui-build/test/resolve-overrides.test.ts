import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { brand } from '@starches/contracts';
import { findOverrides, templatesHtml } from '../src/resolve-overrides.js';
import { siteFrom } from './fixtures/site.js';

describe('findOverrides', () => {
  it('finds html and css overrides and marks new components', () => {
    const found = findOverrides(siteFrom('overrides'));
    expect(found.map((o) => o.name)).toEqual(['opening-hours', 'result-card']);
    const card = found.find((o) => o.name === 'result-card');
    expect(card).toMatchObject({ isNew: false });
    expect(card?.html).toContain('OVERRIDE-CARD-MARKER');
    expect(card?.css).toContain('rgb(1, 2, 3)');
    const hours = found.find((o) => o.name === 'opening-hours');
    expect(hours).toMatchObject({ isNew: true });
    expect(hours?.css).toBeUndefined();
    expect(hours?.html).toContain('NEW-COMPONENT-MARKER');
  });

  it('restyles a component outside the defaults without making it new', () => {
    const [relations] = findOverrides(siteFrom('tool-css'));
    expect(relations).toMatchObject({ name: 'relations', isNew: false });
    expect(relations.css).toContain('rgb(4, 5, 6)');
  });

  it('a component named after an inherited key such as constructor is new', () => {
    const siteDir = siteFrom();
    const components = join(siteDir, brand.projectFolder, 'components');
    mkdirSync(components, { recursive: true });
    writeFileSync(join(components, 'constructor.html'), '<p>x</p>');
    expect(findOverrides(siteDir)).toMatchObject([{ name: 'constructor', isNew: true }]);
  });

  it('no components folder gives no overrides', () => {
    expect(findOverrides(siteFrom())).toEqual([]);
  });

  it('rejects an invalid component file name', () => {
    expect(() => findOverrides(siteFrom('bad-name'))).toThrow('Bad_Name.html');
  });

  it('rejects a stray stylesheet with no component', () => {
    expect(() => findOverrides(siteFrom('stray-css'))).toThrow('orphan.css');
  });

  it('rejects a component containing </template>', () => {
    expect(() => templatesHtml([{ name: 'x', html: '<p></template><script>', isNew: true }])).toThrow('</template>');
  });
});
