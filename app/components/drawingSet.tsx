import { createRoot } from 'react-dom/client';
import type { Layout } from '@/lib/schema';
import { pdfOf, scaleFor, SHEET, sheetsOf } from '@/lib/export/pdf';
import { openingsOf } from '@/lib/solver/openings';
import { roofLevel } from '@/lib/solver/roof';
import { save, svgText } from './exporters';
import { ftIn } from './format';
import House3D from './landing/House3D';
import PlanView from './PlanView';

const PX = 9.6; // pixels per millimetre (244 dpi); an A3 page stays under the size a phone's browser can draw
const M = 10; // margin
const FOOT = 24; // title strip
const BOX = { x: M + 4, y: M + 4, w: SHEET.w - 2 * M - 8, h: SHEET.h - 2 * M - FOOT - 8 };
const SIDE = 112; // the text column beside the outside view
const FONT = 'Helvetica, Arial, sans-serif';
const INK = '#1b1f27';
const GREY = '#5b6270';
const ROAD = { N: 'north', S: 'south', E: 'east', W: 'west' } as const;

export interface SetInfo {
  /** The name its owner gave it, if any. */
  name?: string;
  brief?: string;
  furniture: boolean;
}

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((ok, no) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => no(new Error('A drawing could not be turned into a picture.'));
    img.src = src;
  });

/** Every drawing of a home on titled A3 sheets, in one PDF; floor plans are all to the same scale. */
export async function drawingSet(l: Layout, info: SetInfo): Promise<Uint8Array<ArrayBuffer>> {
  const sheets = sheetsOf(l);
  const plot = `${l.plot.width} × ${l.plot.depth} ft`;
  const name = info.name?.trim() || `Home on a ${plot} plot`;
  // The drawings are made out of sight, whatever is on the screen.
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-9999px;top:0;width:800px;height:600px;overflow:hidden';
  host.setAttribute('aria-hidden', 'true');
  document.body.append(host);
  const root = createRoot(host);
  try {
    await new Promise<void>((done) => {
      const Ready = () => <i ref={(el) => void (el && setTimeout(done, 60))} />;
      root.render(
        <>
          {sheets.map((s) => (s.list ? null : s.floor === undefined ? <House3D key="out" layout={l} outside stacked start="done" /> : <PlanView key={s.floor} layout={l} floor={s.floor} showFurniture={info.furniture} marks />))}
          <Ready />
        </>,
      );
    });
    const svgs = [...host.querySelectorAll('svg')];
    const plans = svgs.slice(1).map((s) => s.viewBox.baseVal);
    const scale = scaleFor(Math.max(...plans.map((v) => v.width)), Math.max(...plans.map((v) => v.height)), BOX);

    const pages = [];
    for (const [i, sheet] of sheets.entries()) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(SHEET.w * PX);
      canvas.height = Math.round(SHEET.h * PX);
      const c = canvas.getContext('2d');
      if (!c) throw new Error('This browser cannot draw the pages.');
      c.scale(PX, PX); // from here on, millimetres
      c.fillStyle = '#ffffff';
      c.fillRect(0, 0, SHEET.w, SHEET.h);

      if (sheet.list) {
        table(c, l);
        strip(c, name, sheet.title, l.name, 'No scale', `${i + 1} of ${sheets.length}`);
        pages.push(page(canvas));
        continue;
      }
      const outside = sheet.floor === undefined;
      const vb = svgs[i].viewBox.baseVal;
      const box = outside ? { ...BOX, w: BOX.w - SIDE } : BOX;
      const k = outside ? Math.min(box.w / vb.width, box.h / vb.height) : 304.8 / scale;
      const [w, h] = [vb.width * k, vb.height * k];
      // Printed on white: the screen's cream paper would only cost ink.
      const svg = svgText(svgs[i], w * PX, h * PX).replace(/#fffdf8/g, '#ffffff');
      c.drawImage(await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`), box.x + (box.w - w) / 2, box.y + (box.h - h) / 2, w, h);

      if (outside) cover(c, l, name, info.brief, sheets.map((s) => s.title), plot);
      strip(c, name, sheet.title, l.name, outside ? 'Not to scale' : `1:${scale} at A3`, `${i + 1} of ${sheets.length}`);

      pages.push(page(canvas));
    }
    return pdfOf(pages, `${name} - drawings`);
  } finally {
    root.unmount();
    host.remove();
  }
}

function page(canvas: HTMLCanvasElement) {
  // Not toBlob: a browser puts that off for seconds a page while its tab is out of view.
  const [type, data] = canvas.toDataURL('image/jpeg', 0.92).split(',');
  if (!type.includes('jpeg') || !data) throw new Error('A page could not be saved.');
  const made = { jpeg: Uint8Array.from(atob(data), (ch) => ch.charCodeAt(0)), w: canvas.width, h: canvas.height };
  canvas.width = 0; // give the memory back before the next page
  return made;
}

export async function downloadSet(l: Layout, info: SetInfo, file: string) {
  save(new Blob([await drawingSet(l, info)], { type: 'application/pdf' }), file);
}

type Ctx = CanvasRenderingContext2D;

function put(c: Ctx, text: string, x: number, y: number, size: number, { bold = false, color = INK, max = Infinity } = {}) {
  c.font = `${bold ? 700 : 400} ${size}px ${FONT}`;
  c.fillStyle = color;
  let t = text;
  while (t.length > 1 && c.measureText(t === text ? t : `${t}…`).width > max) t = t.slice(0, -1);
  c.fillText(t === text ? t : `${t.trimEnd()}…`, x, y);
}

/** Text over several lines; returns the y under it. */
function wrap(c: Ctx, text: string, x: number, y: number, size: number, max: number, lines: number, opts: { bold?: boolean; color?: string } = {}): number {
  c.font = `${opts.bold ? 700 : 400} ${size}px ${FONT}`;
  const words = text.trim().split(/\s+/);
  let n = 0;
  while (words.length && n < lines) {
    let line = words.shift()!;
    while (words.length && (n === lines - 1 || c.measureText(`${line} ${words[0]}`).width <= max)) line += ` ${words.shift()}`; // the last line takes the rest, cut short
    put(c, line, x, y + n * size * 1.35, size, { ...opts, max });
    c.font = `${opts.bold ? 700 : 400} ${size}px ${FONT}`;
    n++;
  }
  return y + n * size * 1.35;
}

/** Frame and title strip. */
function strip(c: Ctx, name: string, title: string, variant: string, scale: string, sheet: string) {
  const [x0, y0, x1, y1] = [M, M, SHEET.w - M, SHEET.h - M];
  const top = y1 - FOOT;
  c.strokeStyle = INK;
  c.lineWidth = 0.5;
  c.strokeRect(x0, y0, x1 - x0, y1 - y0);
  const cols = [x0, x0 + 130, x0 + 240, x0 + 300, x0 + 350, x1];
  c.lineWidth = 0.3;
  c.beginPath();
  c.moveTo(x0, top);
  c.lineTo(x1, top);
  for (const x of cols.slice(1, -1)) {
    c.moveTo(x, top);
    c.lineTo(x, y1);
  }
  c.stroke();
  const cells: [string, string, string][] = [
    ['HOME', name, 'Check with a licensed architect before construction'],
    ['DRAWING', title, variant],
    ['SCALE', scale, ''],
    ['DATE', new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }), ''],
    ['SHEET', sheet, 'INDUS'],
  ];
  cells.forEach(([label, value, note], i) => {
    const max = cols[i + 1] - cols[i] - 6;
    put(c, label, cols[i] + 3, top + 5.5, 2.4, { color: GREY });
    put(c, value, cols[i] + 3, top + 13, i < 2 ? 5.5 : 4.4, { bold: true, max });
    if (note) put(c, note, cols[i] + 3, top + 19.5, 2.9, { color: GREY, max });
  });
}

/** The door and window list: what each mark on the plans stands for, and how many there are. */
function table(c: Ctx, l: Layout) {
  const { levels, types } = openingsOf(l);
  const x0 = BOX.x + 6;
  const x1 = BOX.x + BOX.w - 6;
  put(c, 'Door and window list', x0, BOX.y + 13, 7, { bold: true });
  put(c, 'The marks are written beside each door and window on the plans.', x0, BOX.y + 20, 3.4, { color: GREY });

  const cols: { head: string; at: number; right?: boolean }[] = [];
  let x = x0;
  const col = (head: string, w: number, right = false) => {
    cols.push({ head, at: right ? x + w - 6 : x, right });
    x += w;
  };
  col('MARK', 18);
  col('TYPE', 58);
  col('WIDTH × HEIGHT', 38);
  col('IN MM', 34);
  col('SILL', 20);
  const each = Math.min(20, 90 / (levels.length + 1));
  for (const v of levels) col(v.toUpperCase(), each, true);
  col('TOTAL', each, true);
  col('ROOMS', x1 - x);
  const cell = (i: number, y: number, text: string, size: number, opts: { bold?: boolean; color?: string } = {}) => {
    const { at, right } = cols[i];
    const max = right ? each - 1 : (cols[i + 1]?.at ?? x1) - at - 3;
    c.textAlign = right ? 'right' : 'left';
    put(c, text, at, y, size, { ...opts, max });
    c.textAlign = 'left';
  };
  const line = (y: number, color: string, width: number) => {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.beginPath();
    c.moveTo(x0, y);
    c.lineTo(x1, y);
    c.stroke();
  };

  const top = BOX.y + 34;
  const h = Math.min(10, (BOX.h - 34 - 34) / (types.length + 1));
  const size = Math.min(3.9, h * 0.42);
  cols.forEach((k, i) => cell(i, top - 3, k.head, 2.5, { bold: true, color: GREY }));
  line(top, INK, 0.4);
  const mm = (ft: number) => Math.round(ft * 304.8);
  types.forEach((t, r) => {
    const y = top + r * h + h * 0.62;
    const row = [t.mark, t.type, `${ftIn(t.width)} × ${ftIn(t.height)}`, `${mm(t.width)} × ${mm(t.height)}`, t.sill === undefined ? '–' : ftIn(t.sill), ...t.counts.map((n) => (n ? String(n) : '–')), String(t.total)];
    row.forEach((text, i) => cell(i, y, text, size, { bold: i === 0 || i === row.length - 1, color: text === '–' ? '#a3a8b3' : INK }));
    // Many rooms take a second, smaller line.
    const at = cols[cols.length - 1].at;
    c.font = `400 ${size}px ${FONT}`;
    const rooms = t.rooms.join(', ');
    if (c.measureText(rooms).width <= x1 - at) put(c, rooms, at, y, size);
    else wrap(c, rooms, at, y - h * 0.18, size * 0.78, x1 - at, 2);
    line(top + (r + 1) * h, '#d5d8de', 0.2);
  });
  const end = top + types.length * h;
  line(end, INK, 0.4);
  const sum = (i: number) => types.reduce((n, t) => n + t.counts[i], 0);
  cell(1, end + h * 0.62, 'All openings', size, { bold: true });
  levels.forEach((_, i) => cell(5 + i, end + h * 0.62, String(sum(i)), size, { bold: true }));
  cell(5 + levels.length, end + h * 0.62, String(types.reduce((n, t) => n + t.total, 0)), size, { bold: true });
  put(c, 'Sizes are of the openings in the wall; frames and shutters are made to fit inside them.', x0, end + h + 9, 3.2, { color: GREY });
  put(c, 'The plan fixes the widths. Heights and sills are usual ones: confirm them, and measure on site, before ordering.', x0, end + h + 14.5, 3.2, { color: GREY });
}

/** The first sheet's text column: what the home is, and the list of drawings. */
function cover(c: Ctx, l: Layout, name: string, brief: string | undefined, titles: string[], plot: string) {
  const x = SHEET.w - M - SIDE;
  const max = SIDE - 10;
  let y = wrap(c, name, x, M + 22, 8.5, max, 3, { bold: true }) + 3;
  if (brief?.trim() && brief.trim() !== name) y = wrap(c, brief, x, y, 3.8, max, 7, { color: GREY }) + 6;
  const head = (t: string) => {
    y += 4;
    put(c, t, x, y, 2.8, { bold: true, color: GREY });
    c.strokeStyle = '#c4c8d0';
    c.lineWidth = 0.25;
    c.beginPath();
    c.moveTo(x, y + 2.5);
    c.lineTo(x + max, y + 2.5);
    c.stroke();
    y += 9;
  };
  const row = (a: string, b: string) => {
    put(c, a, x, y, 3.9, { color: GREY });
    put(c, b, x + 38, y, 3.9, { bold: true, max: max - 38 });
    y += 6.6;
  };
  const up = roofLevel(l) - 1;
  head('THE HOME');
  row('Plot', plot);
  row('Road', `On the ${ROAD[l.plot.roadSide]}`);
  row('Building', `${ftIn(l.building.w)} × ${ftIn(l.building.h)}`);
  row('Storeys', up ? `Ground + ${up}` : 'Ground only');
  row('Footprint', `${Math.round(l.builtArea)} sq ft`);
  head('DRAWINGS');
  titles.forEach((t, i) => row(`Sheet ${i + 1}`, t));
}
