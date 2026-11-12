import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../packages/record/src/alizarin-loader.ts', () => ({}));
vi.mock('alizarin', () => ({}));
vi.mock('../graph-treegrid.js', () => ({}));

const attack = '<img src=x onerror="window.__xss = 1">';

beforeEach(() => {
  document.body.innerHTML = '<div id="graph-name"></div><div id="wkrm-info"></div><div id="tree-container"></div>';
});

describe('graph detail', () => {
  it('shows a graph id from the URL as text when no graph matches', async () => {
    const { renderGraph } = await import('../graph-detail');
    await renderGraph({ wkrms: new Map() } as any, attack);
    const container = document.getElementById('tree-container')!;
    expect(container.textContent).toBe(`Graph not found: ${attack}`);
    expect(container.querySelector('img')).toBeNull();
  });

  it('shows the graph name and description as text in the summary', async () => {
    const { renderGraph } = await import('../graph-detail');
    const wkrm = { graphId: 'g1', modelClassName: 'Heritage', meta: { name: attack, description: attack } };
    const gm = { wkrms: new Map([['Heritage', wkrm]]), get: async () => ({ graph: { nodes: [1, 2] }, getRoot: () => null }) };
    await renderGraph(gm as any, 'g1');
    const info = document.getElementById('wkrm-info')!;
    expect([...info.querySelectorAll('p')].map((p) => p.textContent)).toEqual([`Name: ${attack}`, 'Class: Heritage', attack]);
    expect(info.querySelector('dd')?.textContent).toBe('2');
    expect(info.querySelector('img')).toBeNull();
  });
});
