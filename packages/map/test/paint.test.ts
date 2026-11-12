import { buildTokens } from '@starches/tokens';
import { describe, expect, it, vi } from 'vitest';
import { tokenProperty } from '@starches/contracts';
import { paintTokens, readPaint } from '../src/paint.js';

// Each fake element is its own computed style: custom property name to value.
vi.stubGlobal('getComputedStyle', (el: Record<string, string>) => ({ getPropertyValue: (name: string) => el[name] ?? '' }));
const element = (tokens: Record<string, string> = {}) => tokens as unknown as Element;

describe('readPaint', () => {
  it('gives the old literals when no token is set', () => {
    const paint = readPaint(element());
    expect(paint.drawColor).toBe('#09549f');
    expect(paint.boundaryFillOpacity).toBe(0.4);
    expect(paint.registerStrokeColor).toBe('rgba(0, 0, 0, 0)');
    expect(paint.assetTextOffsetY).toBe(1.25);
    expect(paint.markerSelectedIconColor).toBe('#09549f');
  });

  it('reads tokens set on the element, as numbers where the value is a number', () => {
    const paint = readPaint(element({
      [tokenProperty('map.draw.color')]: ' #123456 ',
      [tokenProperty('map.boundary.fill-opacity')]: '0.75',
    }));
    expect(paint.drawColor).toBe('#123456');
    expect(paint.boundaryFillOpacity).toBe(0.75);
    expect(paint.drawLineWidth).toBe(2);
  });

  it('reads each token under the property name the build emits', () => {
    const emitted = new Map(buildTokens().tokens.map((t) => [t.path, t.name]));
    expect(paintTokens.length).toBe(29);
    for (const path of paintTokens) expect(tokenProperty(path), path).toBe(emitted.get(path));
  });
});
