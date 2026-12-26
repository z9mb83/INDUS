/**
 * Reads the cells of a spreadsheet someone sends back: CSV, or the first sheet of an .xlsx, which is a zip
 * of XML files. Only what a filled-in quote sheet needs: text and numbers, formulas as their last result.
 */
export const MAX_FILE = 5e6;
const MAX_XML = 3e7; // a small zip can unpack to far more than it looks
const MAX_ROWS = 2000;
const MAX_COLS = 50;

export class SheetError extends Error {}

export async function readSheet(bytes: Uint8Array<ArrayBuffer>): Promise<string[][]> {
  if (bytes.length > MAX_FILE) throw new SheetError('This file is too big to be a quote sheet.');
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return readXlsx(bytes);
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) throw new SheetError('This is an old Excel file, or one with a password. Save it as .xlsx or CSV without a password and try again.');
  const wide = bytes[0] === 0xff && bytes[1] === 0xfe;
  return readCsv(new TextDecoder(wide ? 'utf-16le' : 'utf-8').decode(bytes));
}

export function readCsv(text: string): string[][] {
  const t = text.replace(/^\ufeff/, '');
  const count = (c: string) => t.split(c).length;
  const sep = [',', ';', '\t'].reduce((a, b) => (count(b) > count(a) ? b : a));
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const endRow = () => {
    row.push(cell);
    rows.push(row);
    row = [];
    cell = '';
  };
  for (let i = 0; i < t.length && rows.length < MAX_ROWS; i++) {
    const c = t[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (t[i + 1] === '"') cell += t[++i];
      else quoted = false;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === sep) {
      row.push(cell);
      cell = '';
    } else if (c === '\n') endRow();
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) endRow();
  return rows;
}

async function readXlsx(bytes: Uint8Array<ArrayBuffer>): Promise<string[][]> {
  const files = listZip(bytes);
  const open = async (name: string) => {
    const f = files.get(name);
    return f ? new TextDecoder().decode(await unpack(bytes, f)) : undefined;
  };
  const book = await open('xl/workbook.xml');
  if (!book) throw new SheetError('This is not an Excel file.');
  // The first sheet in the book is not always the file named sheet1.
  const id = /<(?:\w+:)?sheet\s[^>]*?r:id="([^"]+)"/.exec(book)?.[1];
  const link = [...((await open('xl/_rels/workbook.xml.rels')) ?? '').matchAll(/<Relationship\s[^>]*>/g)].map((m) => m[0]).find((r) => r.includes(`Id="${id}"`));
  const target = link && /Target="([^"]+)"/.exec(link)?.[1];
  const path = target ? (target.startsWith('/') ? target.slice(1) : `xl/${target}`) : 'xl/worksheets/sheet1.xml';
  const sheet = await open(path);
  if (!sheet) throw new SheetError('No sheet was found in this Excel file.');

  const texts = (xml: string) => [...xml.replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, '').matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)].map((m) => plain(m[1])).join('');
  const shared = [...((await open('xl/sharedStrings.xml')) ?? '').matchAll(/<(?:\w+:)?si>([\s\S]*?)<\/(?:\w+:)?si>/g)].map((m) => texts(m[1]));

  const rows: string[][] = [];
  for (const [, at, body = ''] of sheet.matchAll(/<(?:\w+:)?c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
    const ref = /\br="([A-Z]+)(\d+)"/.exec(at);
    if (!ref) continue;
    const col = [...ref[1]].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
    const r = Number(ref[2]) - 1;
    if (r >= MAX_ROWS || col >= MAX_COLS) continue;
    const type = /\bt="(\w+)"/.exec(at)?.[1];
    const v = /<(?:\w+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?v>/.exec(body)?.[1] ?? '';
    const text = type === 'inlineStr' ? texts(body) : type === 's' ? (shared[Number(v)] ?? '') : type === 'e' ? '' : plain(v);
    (rows[r] ??= [])[col] = text;
  }
  return Array.from(rows, (r) => Array.from(r ?? [], (c) => c ?? ''));
}

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = (s: string) =>
  s.replace(/&(?:#x([\da-f]{1,6})|#(\d{1,7})|(\w+));/gi, (all, hex, dec, name) => {
    if (name) return NAMED[name] ?? all;
    const n = hex ? parseInt(hex, 16) : Number(dec);
    return n <= 0x10ffff ? String.fromCodePoint(n) : '';
  });

interface Entry {
  method: number;
  size: number;
  at: number;
}

/** The files in a zip, from the index at its end. */
function listZip(b: Uint8Array): Map<string, Entry> {
  const v = new DataView(b.buffer, b.byteOffset, b.length);
  const files = new Map<string, Entry>();
  try {
    let end = b.length - 22;
    while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
    const n = v.getUint16(end + 10, true);
    let p = v.getUint32(end + 16, true);
    for (let i = 0; i < n; i++) {
      const len = v.getUint16(p + 28, true);
      files.set(new TextDecoder().decode(b.subarray(p + 46, p + 46 + len)), { method: v.getUint16(p + 10, true), size: v.getUint32(p + 20, true), at: v.getUint32(p + 42, true) });
      p += 46 + len + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
  } catch {
    throw new SheetError('This Excel file is damaged.');
  }
  return files;
}

async function unpack(b: Uint8Array<ArrayBuffer>, f: Entry): Promise<Uint8Array> {
  try {
    const v = new DataView(b.buffer, b.byteOffset, b.length);
    const from = f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true);
    const data = b.subarray(from, from + f.size);
    if (f.method === 0) return data;
    const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    const parts: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_XML) {
        void reader.cancel();
        throw new Error('too big');
      }
      parts.push(value);
    }
    const out = new Uint8Array(size);
    let o = 0;
    for (const p of parts) {
      out.set(p, o);
      o += p.length;
    }
    return out;
  } catch {
    throw new SheetError('This Excel file is damaged or too big.');
  }
}
