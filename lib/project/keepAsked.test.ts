import { describe, expect, it } from 'vitest';
import { keepAsked, type ProjectAdjust } from './adjust';

// What a free model actually returned for the first request below: it filled in rules and the park on its own.
const guessed: ProjectAdjust = {
  layout: 'middle',
  openSpaceFactor: 1.5,
  flats: [{ bhk: 3, factor: 1.4 }],
  rules: { baseFsi: 1.5, premiumFsi: 0.5, maxHeight: 60, maxCoverage: 0.4, openSpacePct: 30 },
  money: { saleRate: 9000 },
  parking: 'surface',
  shops: { on: true },
};

describe('keepAsked', () => {
  it('keeps only what the request talks about', () => {
    expect(keepAsked(guessed, 'Premium towers facing the park, more 3BHK')).toEqual({ flats: [{ bhk: 3, factor: 1.4 }] });
  });
  it('keeps rules, money and park size when they are asked for', () => {
    const out = keepAsked(guessed, 'FSI is 2.5 here, sale rate 9000 per sq ft, and make the park bigger in the middle');
    expect(Object.keys(out).sort()).toEqual(['layout', 'money', 'openSpaceFactor', 'rules']);
  });
  it('does not match topics inside other words', () => {
    // towers ≠ "rs", storey ≠ "store", residential ≠ "side", carpet ≠ "car"
    expect(keepAsked(guessed, 'residential towers, 20 storey, bigger carpet')).toEqual({});
  });
});

describe('keepAsked counts', () => {
  it('drops a tower count the request never gave', () => {
    expect(keepAsked({ towers: 4, flats: [{ bhk: 3, factor: 1.4 }] }, 'Premium towers facing the park, more 3BHK')).toEqual({ flats: [{ bhk: 3, factor: 1.4 }] });
  });
  it('keeps counts written as digits, words or G+N', () => {
    expect(keepAsked({ towers: 6 }, 'Make it 6 towers')).toEqual({ towers: 6 });
    expect(keepAsked({ towers: 3 }, 'three towers please')).toEqual({ towers: 3 });
    expect(keepAsked({ floors: 16 }, 'Go G+15')).toEqual({ floors: 16 });
    expect(keepAsked({ floors: 20 }, '20 floors')).toEqual({ floors: 20 });
    expect(keepAsked({ floors: 30 }, 'taller towers')).toEqual({});
  });
  it('keeps added towers only with more / fewer', () => {
    expect(keepAsked({ addTowers: 1 }, 'add one more tower')).toEqual({ addTowers: 1 });
    expect(keepAsked({ addTowers: 2 }, 'premium towers')).toEqual({});
  });
});
