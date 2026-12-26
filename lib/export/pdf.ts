import type { Layout } from '../schema';
import { isRoof, isTerrace } from '../solver/roof';

/** A3 landscape: the usual sheet for a set of house drawings. Sizes in millimetres. */
export const SHEET = { w: 420, h: 297 };
/** A4 upright: a page anyone can print. */
export const A4 = { w: 210, h: 297 };

export interface Sheet {
  title: string;
  /** Which floor of the plan (one past the last is the roof); none for the outside view. */
  floor?: number;
  /** The table of doors and windows. */
  list?: true;
}

/** The drawings in a home's set, in order: the finished house, every floor, the roof, the door and window list. */
export function sheetsOf(l: Layout): Sheet[] {
  const n = l.floors.some((_, i) => isTerrace(l, i)) ? l.floors.length : l.floors.length + 1;
  return [
    { title: 'Outside view' },
    ...Array.from({ length: n }, (_, floor) => ({ floor, title: isRoof(l, floor) ? 'Roof plan' : floor === 0 ? 'Ground floor plan' : `Floor ${floor} plan` })),
    { title: 'Door and window list', list: true },
  ];
}

const SCALES = [50, 75, 100, 125, 150, 200, 250, 300, 400, 500, 750, 1000];
/** The largest usual scale (1:n) at which a drawing of `w` x `h` feet fits a box in millimetres. */
export function scaleFor(w: number, h: number, box: { w: number; h: number }): number {
  const need = Math.max((w * 304.8) / box.w, (h * 304.8) / box.h);
  return SCALES.find((s) => s >= need) ?? Math.ceil(need / 500) * 500;
}

/** A PDF whose pages are JPEG pictures, each filling a sheet of `size` millimetres. */
export function pdfOf(pages: { jpeg: Uint8Array; w: number; h: number }[], title: string, size = SHEET): Uint8Array<ArrayBuffer> {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const at: number[] = []; // where each object starts
  let length = 0;
  const put = (x: string | Uint8Array) => {
    const b = typeof x === 'string' ? enc.encode(x) : x;
    parts.push(b);
    length += b.length;
  };
  const obj = (body: string, stream?: Uint8Array) => {
    at.push(length);
    put(`${at.length} 0 obj\n${body}\n`);
    if (stream) {
      put('stream\n');
      put(stream);
      put('\nendstream\n');
    }
    put('endobj\n');
  };
  const pt = (mm: number) => ((mm * 72) / 25.4).toFixed(2);
  const [W, H] = [pt(size.w), pt(size.h)];
  // Any script in the title: UTF-16, as hexadecimal.
  const hex = `FEFF${Array.from({ length: title.length }, (_, i) => title.charCodeAt(i).toString(16).padStart(4, '0')).join('')}`;

  put('%PDF-1.4\n');
  put(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a])); // marks the file as binary
  obj('<< /Type /Catalog /Pages 2 0 R >>');
  obj(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${4 + i * 3} 0 R`).join(' ')}] >>`);
  obj(`<< /Title <${hex}> /Producer (INDUS) >>`);
  pages.forEach((p, i) => {
    const id = 4 + i * 3;
    const draw = enc.encode(`q ${W} 0 0 ${H} 0 0 cm /P Do Q`);
    obj(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /P ${id + 2} 0 R >> >> /Contents ${id + 1} 0 R >>`);
    obj(`<< /Length ${draw.length} >>`, draw);
    obj(`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>`, p.jpeg);
  });
  const xref = length;
  put(`xref\n0 ${at.length + 1}\n0000000000 65535 f \n${at.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`);
  put(`trailer\n<< /Size ${at.length + 1} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let o = 0;
  for (const b of parts) {
    out.set(b, o);
    o += b.length;
  }
  return out;
}
