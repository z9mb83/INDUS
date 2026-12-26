/** Writing on a canvas that becomes a page of a PDF; sizes in whatever unit the canvas is scaled to. */
export const FONT = 'Helvetica, Arial, sans-serif';
export const INK = '#1b1f27';
export const GREY = '#5b6270';

export type Ctx = CanvasRenderingContext2D;

export function put(c: Ctx, text: string, x: number, y: number, size: number, { bold = false, color = INK, max = Infinity } = {}) {
  c.font = `${bold ? 700 : 400} ${size}px ${FONT}`;
  c.fillStyle = color;
  let t = text;
  while (t.length > 1 && c.measureText(t === text ? t : `${t}…`).width > max) t = t.slice(0, -1);
  c.fillText(t === text ? t : `${t.trimEnd()}…`, x, y);
}

/** Text over several lines; returns the y under it. */
export function wrap(c: Ctx, text: string, x: number, y: number, size: number, max: number, lines: number, opts: { bold?: boolean; color?: string } = {}): number {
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

/** The finished canvas as a picture for the PDF. */
export function page(canvas: HTMLCanvasElement) {
  // Not toBlob: a browser puts that off for seconds a page while its tab is out of view.
  const [type, data] = canvas.toDataURL('image/jpeg', 0.92).split(',');
  if (!type.includes('jpeg') || !data) throw new Error('A page could not be saved.');
  const made = { jpeg: Uint8Array.from(atob(data), (ch) => ch.charCodeAt(0)), w: canvas.width, h: canvas.height };
  canvas.width = 0; // give the memory back before the next page
  return made;
}
