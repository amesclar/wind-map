import { describe, expect, it } from 'vitest';
import { barbFeatures } from '@chart-render/windBarb';

describe('barbFeatures (SCRUM-116, shared since SCRUM-697)', () => {
  it('draws a calm circle below 2 kt', () => {
    expect(barbFeatures(0)).toEqual({ rounded: 0, calm: true, pennants: 0, fullBarbs: 0, halfBarbs: 0 });
    expect(barbFeatures(1.4)).toMatchObject({ rounded: 1, calm: true });
    expect(barbFeatures(2).calm).toBe(false);
  });

  it('uses a full barb per 10 kt and a half barb for the remaining 5 or more', () => {
    expect(barbFeatures(5)).toMatchObject({ rounded: 5, pennants: 0, fullBarbs: 0, halfBarbs: 1 });
    expect(barbFeatures(10)).toMatchObject({ rounded: 10, pennants: 0, fullBarbs: 1, halfBarbs: 0 });
    expect(barbFeatures(25)).toMatchObject({ rounded: 25, pennants: 0, fullBarbs: 2, halfBarbs: 1 });
    expect(barbFeatures(2)).toMatchObject({ rounded: 2, fullBarbs: 0, halfBarbs: 0 });
  });

  it('promotes every 50 kt to a pennant', () => {
    expect(barbFeatures(50)).toMatchObject({ rounded: 50, pennants: 1, fullBarbs: 0, halfBarbs: 0 });
    expect(barbFeatures(55)).toMatchObject({ rounded: 55, pennants: 1, fullBarbs: 0, halfBarbs: 1 });
    expect(barbFeatures(110)).toMatchObject({ rounded: 110, pennants: 2, fullBarbs: 1, halfBarbs: 0 });
  });
});
