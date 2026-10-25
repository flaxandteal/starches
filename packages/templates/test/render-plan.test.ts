import { beforeAll, describe, expect, it, vi } from 'vitest';
import { renderers } from 'alizarin';
import { parse, plan, type Plan, type PlannedGroup, type PlannedRule } from '../src/index.js';
import { renderPlan, resolveField, resolveGroup, type RenderedField, type RenderedGroup, type RenderedPage } from '../src/runtime/index.js';
import { caseIds, loadFixtures, placeGraphJson, publicIds } from './load-fixtures.js';

// Taken from the retired template helper's output on these fixtures.
const COORDINATES: Record<string, string[]> = {
  '86bec9ce-dd34-558a-8550-de81692b7693': ['54.47200000, -6.83800000'],
  'ca5516e6-1d50-5bd4-a3b4-a0721cbcbfb6': ['54.47200000, -6.82800000'],
  '42d64359-0496-5475-86ad-84ef5db8de78': ['54.47200000, -6.81800000'],
  '0543e06b-af42-54c7-b015-8b780cb82bfb': ['54.47200000, -6.80800000'],
  'ce6b5a23-5dba-5bf9-aae3-2205f636a3b7': ['54.47200000, -6.79800000'],
  '6dc17b42-56b2-57db-8aa3-baf99fec929d': ['54.47200000, -6.78800000'],
  'a89c97b6-8426-5e4e-8236-bf575bce660b': ['54.47200000, -6.77800000'],
  '1235a89d-7255-520d-a082-85d4a2629754': ['54.48200000, -6.84800000'],
  '61c8a531-d07d-53cf-9db7-2167f25f780e': ['54.48200000, -6.83800000'],
  '24f714c3-72e1-5473-bd54-1ca0758f0108': ['54.48200000, -6.82800000'],
  '45c962ef-107a-596e-8b3c-c42772a57061': [],
  'f7395bae-6ae1-5d15-9ca4-11e4e1f92665': [],
  'fdf195a2-b920-58cc-9eea-ecf98b31214a': ['54.49200000, -6.82800000'],
  'a0b03411-f11f-500d-937d-733eecc1451c': ['54.49200000, -6.81800000'],
  '55e87394-d9b6-53ef-b5de-197ddb26838b': ['54.49200000, -6.80800000'],
  'c2acf386-1932-5167-bfa5-868bbed287ec': ['54.49200000, -6.79800000'],
  '57cbfd97-1573-53d3-b6af-7448eec68faf': ['54.49200000, -6.78800000'],
  'f7dff12b-ce19-546e-b24e-77d086b87544': ['54.49200000, -6.77800000'],
  'f5f19b77-893a-525d-9dcb-c1b73ab45ba5': ['54.50200000, -6.84800000'],
  '7514946d-f9ef-5d81-a30b-bbdc9d29e547': ['54.50200000, -6.83800000'],
  '2878ab7f-5c00-5df4-8fb8-48d97bb760c8': ['54.50200000, -6.82800000'],
  '0c4b5d4b-d6f5-59e8-8a5f-6786f1d51153': ['54.50200000, -6.81800000'],
  '6d446276-6d99-5f6b-a966-b1dc24a5183a': ['54.50200000, -6.80800000'],
  '13255cba-7cc3-547e-b2d1-d9e66471fd57': ['54.50200000, -6.79800000'],
  'dbd4f289-0b9f-5840-a354-a8dfdd268da4': ['54.50200000, -6.78800000'],
  '69fbcd2c-2791-5191-8433-585bfa33cdda': ['54.50200000, -6.77800000'],
  '696ce9a8-8152-556c-a91c-a9c2adae8fd0': ['54.51200000, -6.84800000'],
  '1734589e-39b8-502e-8125-1e4868592ce1': ['54.51200000, -6.83800000'],
  '919fe876-d6d0-5542-98e8-13e8bcf07aa7': ['54.51200000, -6.82800000'],
  'd455bedd-5d29-57a9-9b3a-3f3cc945b89b': ['54.51200000, -6.81800000'],
  'ab2fd24b-c421-5b44-a8cd-7050c231d193': ['54.51200000, -6.80800000'],
  '68c58f5a-ed8a-54ed-9e56-50e4b1d06e4f': ['54.51200000, -6.79800000'],
  '02a11ad0-6d0d-58ff-8ab5-d7e0a78c0c32': ['54.51200000, -6.78800000'],
  '90b2cd6d-9975-546c-9b64-0b8ffd99e2a3': ['54.51200000, -6.77800000'],
  '0cca4d3f-3c7c-5cf2-b16f-36f137919d4b': ['54.52200000, -6.84800000'],
};

const compile = (body: string, front = ''): Plan => {
  const { page, errors } = parse(`---\nmodel: Place\n${front}---\n## S\n${body}\n`);
  expect(errors).toEqual([]);
  const result = plan(page, placeGraphJson);
  expect(result.errors).toEqual([]);
  return result.plan;
};

const group = (page: RenderedPage, index = 0) => page.sections[0].blocks[index] as RenderedGroup;
const texts = (page: RenderedPage, index = 0) =>
  group(page, index).rows.map((row) => row.flatMap((item) => (item.type === 'html' ? [] : item.values.map((v) => v.text))));
const flat = (page: RenderedPage, index = 0) => texts(page, index).flat();

let resources: Record<string, any> = {};
const load = async (caseName: string, index = 0) => {
  const id = caseIds(caseName)[index];
  resources[id] ??= await (await loadFixtures()).getResource(id, false);
  return resources[id];
};
const render = async (caseName: string, body: string, front = '', index = 0) =>
  renderPlan(await load(caseName, index), compile(body, front));

// What MarkdownRenderer.render gives for a field, with its HTML wrapper removed.
const markdown = new renderers.MarkdownRenderer({
  conceptValueToUrl: async () => null,
  domainValueToUrl: async () => null,
  resourceReferenceToUrl: async (rr: any) => await rr.getSlug().then((s: string) => s && `?slug=${s}`),
  geojsonToUrl: undefined,
} as any);
const plain = (leaf: unknown) => String(leaf).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

function expectedLeaves(output: any, rule: PlannedRule): string[] {
  let nodes: any[] = [output];
  for (const step of rule.field.chain) {
    nodes = nodes.flatMap((node) => (Array.isArray(node) ? node : [node])).filter(Boolean);
    if (step.alias === rule.field.alias && rule.where) {
      const sibling = rule.whereField!.alias;
      nodes = nodes.filter((node) => plain(node[sibling]) === rule.where!.value);
    }
    nodes = nodes.map((node) => node[step.alias]);
  }
  return nodes
    .flat()
    .filter((leaf) => leaf !== undefined && leaf !== null)
    .map(plain);
}

const PARITY_FIELDS = [
  'name_value',
  'street',
  'suburb',
  'postcode',
  'county',
  'classification_types',
  'description, where description_type is Summary',
  'register',
  'related_person',
];

beforeAll(async () => {
  resources = {};
  await loadFixtures();
}, 60000);

describe('renderPlan', () => {
  it('matches MarkdownRenderer values for every planned field on every Place fixture', async () => {
    const ids = publicIds;
    const planned = compile(PARITY_FIELDS.map((field) => `### ${field.split(',')[0]}\n- F: ${field}`).join('\n'), 'hide-empty: false\n');
    let compared = 0;
    for (const id of ids) {
      const resource: any = (resources[id] ??= await (await loadFixtures()).getResource(id, false));
      const output = await markdown.render(resource);
      const page = await renderPlan(resource, planned);
      planned.sections[0].blocks.forEach((block, i) => {
        const rule = ((block as PlannedGroup).items[0] as { rule: PlannedRule }).rule;
        const actual = flat(page, i);
        expect(actual.sort(), `${id} ${rule.target}`).toEqual(expectedLeaves(output, rule).sort());
        compared += actual.length;
      });
    }
    expect(ids.length).toBeGreaterThan(10);
    expect(compared).toBeGreaterThan(ids.length * 4);
  }, 120000);

  it('group under addresses gives one row per address tile', async () => {
    const page = await render('multi-address', '### Address\n- Street: street\n- Suburb: suburb\n- Postcode: postcode\n- County: county');
    expect(texts(page)).toEqual([
      ['5 Quill Lane', 'Tarnside', 'ZZ5 5QA', 'Ravensfold'],
      ['45 Mere Road', 'Underby', 'ZZ5 9QB', 'Ravensfold'],
    ]);
  });

  const LABELLED_NAMES = ['Primary: Quill Mill', 'Alternative: Quill Old Mill', 'Alternative: The Quill Mill'];
  const PRIMARY = '### Name\n- Name: name_value, where name_use_type is Primary, else the first';

  it('where Primary, else the first: picks the Primary name', async () => {
    const page = await render('multi-name-with-primary', PRIMARY, 'repeats: first\n');
    expect(flat(page)).toEqual(['Quill Mill']);
  });

  it('where Primary, else the first: falls back to the first name when none is Primary', async () => {
    const resource = await load('multi-name-no-primary');
    const all = await renderPlan(resource, compile('### Names\n- Name: name_value', 'repeats: list\n'));
    expect(flat(all).length).toBeGreaterThan(1);
    const page = await renderPlan(resource, compile(PRIMARY, 'repeats: first\n'));
    expect(flat(page)).toEqual([flat(all)[0]]);
  });

  it('the rest gives the other names', async () => {
    const body = `### Names\n- Name: name_value, where name_use_type is Primary, else the first\n- Other: name_value, the rest`;
    const page = await render('multi-name-with-primary', body, 'repeats: list\n');
    const [row] = group(page).rows;
    const values = row.map((item) => (item.type === 'field' ? item.values.map((v) => v.text) : []));
    expect(values).toEqual([['Quill Mill'], ['Quill Old Mill', 'The Quill Mill']]);
  });

  it('repeats list merges values, repeats first keeps one', async () => {
    const body = '### Names\n- Name: name_value';
    const list = await render('multi-name-with-primary', body, 'repeats: list\n');
    expect(texts(list)).toEqual([['Quill Mill', 'Quill Old Mill', 'The Quill Mill']]);
    const first = await render('multi-name-with-primary', body, 'repeats: first\n');
    expect(texts(first)).toEqual([['Quill Mill']]);
    const rows = await render('multi-name-with-primary', body);
    expect(texts(rows)).toEqual([['Quill Mill'], ['Quill Old Mill'], ['The Quill Mill']]);
  });

  it('the first keeps the first tile and all keeps every tile, whatever the group repeats', async () => {
    const first = await render('multi-name-with-primary', '### Names\n- Name: name_value, the first', 'repeats: list\n');
    expect(flat(first)).toEqual(['Quill Mill']);
    const all = await render('multi-name-with-primary', '### Names\n- Name: name_value, all', 'repeats: list\n');
    expect(flat(all)).toEqual(['Quill Mill', 'Quill Old Mill', 'The Quill Mill']);
  });

  it('then walks a property of each value found', async () => {
    const resource = await load('multi-name-with-primary');
    const rule = (compile('### Names\n- Name: name_value, all, then length').sections[0].blocks[0] as PlannedGroup).items[0] as { rule: PlannedRule };
    const lengths = await resolveField(resource, rule.rule);
    expect(lengths.map((value) => value.text)).toEqual(['10', '14', '14']);
  });

  it('a rule that names a nodegroup gives one object per tile, keyed by child alias', async () => {
    const resource = await load('multi-address');
    const rule = (compile('### Addresses\n- Address: addresses, all').sections[0].blocks[0] as PlannedGroup).items[0] as { rule: PlannedRule };
    const rows = await resolveGroup(resource, rule.rule);
    expect(rows.length).toBeGreaterThan(1);
    expect(Object.keys(rows[0]).sort()).toEqual(['county', 'postcode', 'street', 'suburb']);
    expect(rows.map((row) => row.street)).toContain('45 Mere Road');
  });

  it('hide-empty drops empty fields and groups', async () => {
    const body = '### Person\n- Related: related_person\n- Register: register\n### Map\n- Geometry: geometry_feature';
    const hidden = await render('no-geometry', body);
    const [row] = group(hidden).rows;
    expect(row).toHaveLength(1);
    expect(texts(hidden)).toEqual([['Register B']]);
    expect(hidden.sections[0].blocks).toHaveLength(1);

    const shown = await render('no-geometry', body, 'hide-empty: false\n');
    expect(shown.sections[0].blocks).toHaveLength(2);
    expect(group(shown).rows[0]).toHaveLength(2);
    expect(group(shown, 1).rows[0][0]).toMatchObject({ type: 'field', values: [] });
  });

  it('nested concept list flattens per classification tile', async () => {
    const page = await render('nested-classification-concept-list', '### Types\n- Types: classification_types');
    expect(texts(page).map((row) => row.length).sort()).toEqual([1, 2, 2]);
    expect(flat(page)).toContain('Mill');
  });

  it('a joined value is filled once per tile', async () => {
    const body = '### Address\n- Address: "{street}, {suburb}"';
    const rows = await render('multi-address', body);
    expect(texts(rows)).toEqual([['5 Quill Lane, Tarnside'], ['45 Mere Road, Underby']]);
    const list = await render('multi-address', body, 'repeats: list\n');
    expect(texts(list)).toEqual([['5 Quill Lane, Tarnside', '45 Mere Road, Underby']]);
  });

  it('as coordinates gives lat, lng to 8 places on every Place fixture', async () => {
    const planned = compile('### Map\n- Coordinates: geometry_feature, as coordinates', 'repeats: list\nhide-empty: false\n');
    const found: string[] = [];
    for (const id of publicIds) {
      const resource: any = (resources[id] ??= await (await loadFixtures()).getResource(id, false));
      const actual = flat(await renderPlan(resource, planned));
      expect(actual, id).toEqual(COORDINATES[id]);
      found.push(...actual);
    }
    expect(found.length).toBeGreaterThan(10);
    expect(found[0]).toMatch(/^-?\d+\.\d{8}, -?\d+\.\d{8}$/);
  });

  it('label from labels each value with its own tile', async () => {
    const body = '### Names\n- Name: name_value, label from name_use_type';
    const labelled = (page: RenderedPage) =>
      group(page).rows.flatMap((row) => row.map((item) => (item.type === 'field' ? `${item.label}: ${item.values.map((v) => v.text)}` : '')));
    expect(labelled(await render('multi-name-with-primary', body))).toEqual(LABELLED_NAMES);
    expect(labelled(await render('multi-name-with-primary', body, 'repeats: list\n'))).toEqual(LABELLED_NAMES);
  });

  it('a site handler marks each value with its name and the values of its tile', async () => {
    const page = await render('multi-address', '### Address\n- Street: street, as tidy');
    const [first] = group(page).rows[0] as RenderedField[];
    expect(first.values).toEqual([
      { text: '5 Quill Lane', kind: 'text', handler: 'tidy', tile: { street: '5 Quill Lane', suburb: 'Tarnside', postcode: 'ZZ5 5QA', county: 'Ravensfold' } },
    ]);
  });

  it('resolves only planned paths', async () => {
    const resource = await load('multi-address');
    const planned = compile('### Address\n- Street: street\n- Postcode: postcode\n### Name\n- Name: name_value, where name_use_type is Primary\n- Register: register');
    const allowed = new Set<string>(['addresses', 'names']);
    for (const block of planned.sections[0].blocks) {
      for (const item of (block as PlannedGroup).items) {
        const { rule } = item as { rule: PlannedRule };
        allowed.add(rule.field.path);
        if (rule.whereField) allowed.add(rule.whereField.path);
      }
    }

    const seen: string[] = [];
    const viewModels = resource.$.getValuesAtPath.bind(resource.$);
    const wasm = resource.$.wasmWrapper;
    const wasmValues = wasm.getValuesAtPath.bind(wasm);
    const getViewModelsAtPath = vi.fn();
    const patched = { getValuesAtPath: (path: string, tile?: string) => (seen.push(path), viewModels(path, tile)), getViewModelsAtPath };
    const wrapper = { getValuesAtPath: (path: string, tile?: string) => (seen.push(path), wasmValues(path, tile)) };
    await renderPlan({ $: { ...patched, wasmWrapper: wrapper } }, planned);

    expect(seen.length).toBeGreaterThan(4);
    expect(seen.filter((path) => !allowed.has(path))).toEqual([]);
    expect(getViewModelsAtPath).not.toHaveBeenCalled();
  });
});
