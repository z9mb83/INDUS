import { describe, expect, it } from 'vitest';
import { applyRuleGuards, parseHeuristic } from './heuristic';

describe('rule guards on the model’s reading of a brief', () => {
  it('puts back a kitchen, living room and bathroom the model left out', () => {
    const prompt = '30x40 east-facing 2BHK, 1 car parking, small lawn';
    const rules = parseHeuristic(prompt, { plot: { width: 30, depth: 40, roadSide: 'E', floors: 1 }, vastu: 'off' });
    const llm = { ...rules, rooms: [{ type: 'master_bedroom' as const, size: 'medium' as const }, { type: 'bedroom' as const, size: 'medium' as const }] };
    const types = applyRuleGuards(prompt, llm, rules).rooms.map((r) => r.type);
    expect(types).toContain('kitchen');
    expect(types).toContain('living');
    expect(types).toContain('bathroom');
    expect(types.filter((t) => t === 'bedroom' || t === 'master_bedroom')).toHaveLength(2);
  });
});
