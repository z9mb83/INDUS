import { describe, expect, it } from 'vitest';
import { parseHeuristic } from '../agents/heuristic';
import type { Layout } from '../schema';
import { requirementsToConstraints } from '../solver/constraints';
import { solve } from '../solver/layout';
import { A4, pdfOf, scaleFor, sheetsOf } from './pdf';

const plan = (t: string): Layout => solve(requirementsToConstraints(parseHeuristic(t, { plot: { width: 30, depth: 40, roadSide: 'E', floors: 1 }, vastu: 'off' })), 1, 40)[0];

describe('the drawing set', () => {
  it('has the outside view, every floor and the roof, once each', () => {
    const l = plan('30x40 west-facing 3BHK, G+2');
    expect(sheetsOf(l).map((s) => s.title)).toEqual(['Outside view', 'Ground floor plan', 'Floor 1 plan', 'Floor 2 plan', 'Roof plan', 'Door and window list']);
    expect(sheetsOf(l).at(-2)!.floor).toBe(3);
    const open = { ...l, floors: l.floors.map((f, k) => (k < 2 ? f : { ...f, rooms: [f.rooms[0], { ...f.rooms[0], id: 'terrace-2-0' }] })) };
    expect(sheetsOf(open).map((s) => s.title)).toEqual(['Outside view', 'Ground floor plan', 'Floor 1 plan', 'Roof plan', 'Door and window list']);
    expect(sheetsOf(plan('30x40 east-facing 2BHK'))).toHaveLength(4);
  });

  it('picks the largest usual scale that fits', () => {
    expect(scaleFor(56, 46, { w: 400, h: 250 })).toBe(75);
    expect(scaleFor(10, 10, { w: 400, h: 250 })).toBe(50);
    for (const [w, h] of [[76, 56], [30, 90], [216, 166], [9000, 10]]) {
      const s = scaleFor(w, h, { w: 400, h: 250 });
      expect((w * 304.8) / s).toBeLessThanOrEqual(400);
      expect((h * 304.8) / s).toBeLessThanOrEqual(250);
    }
  });

  it('writes a file whose index points at every object and whose pictures are whole', () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 1, 2, 3, 0x0a, 0xff, 0xd9]);
    const text = Buffer.from(pdfOf([{ jpeg, w: 20, h: 10 }, { jpeg, w: 20, h: 10 }], 'घर (1)')).toString('latin1');
    expect(text.startsWith('%PDF-1.4\n')).toBe(true);
    expect(text.endsWith('%%EOF\n')).toBe(true);
    const start = Number(/startxref\n(\d+)/.exec(text)![1]);
    expect(text.slice(start, start + 5)).toBe('xref\n');
    const offsets = [...text.slice(start).matchAll(/(\d{10}) 00000 n /g)].map((m) => Number(m[1]));
    expect(offsets).toHaveLength(3 + 2 * 3);
    offsets.forEach((o, i) => expect(text.slice(o).startsWith(`${i + 1} 0 obj\n`)).toBe(true));
    expect(text.split(Buffer.from(jpeg).toString('latin1'))).toHaveLength(3);
    expect(text).toContain('/MediaBox [0 0 1190.55 841.89]'); // A3
    expect(text).toContain('/Title <FEFF0918');
    expect(Buffer.from(pdfOf([{ jpeg, w: 20, h: 10 }], 'x', A4)).toString('latin1')).toContain('/MediaBox [0 0 595.28 841.89]');
  });
});
