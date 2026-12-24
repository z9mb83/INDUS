import type { VenueScene } from '@/lib/venue/scene';
import { drawOrder, makeOrbit, mix, type Orbit } from '@/lib/iso/orbit';

/** The road along the top of the plan. */
export const roadOf = (W: number) => ({ x: -6, y: -9, w: W + 12, h: 8 });
/** Text size for a plan of this size, in feet. */
export const textSize = (W: number, D: number) => Math.max(1.2, Math.min(3, Math.max(W, D) / 40));
/** Left-facing sides are lit and right-facing ones shaded; the quarter views show the two colours in full. */
export const shade = (facing: number) => (facing - 0.1464) / 0.7072;
/** Outline width of a block, by its height. */
export const lineOf = (b: { z0: number; z1: number; stroke?: string }) => (b.stroke ? Math.max(0.04, Math.min(0.25, (b.z1 - b.z0) / 60)) : 0);

/**
 * Paints the finished venue onto a canvas at any angle. The same picture as Venue3D's SVG, which is
 * sharp at every zoom and names each piece on hover but has thousands of shapes for the browser to
 * move; this stands in for it while the view turns.
 */
export function venuePainter(scene: VenueScene, box: readonly number[], roadLabel: string) {
  const { W, D } = scene;
  const orders = new Map<number, VenueScene['blocks']>();
  const fs = textSize(W, D);
  return (canvas: HTMLCanvasElement, turn: number) => {
    const ctx = canvas.getContext('2d');
    const size = canvas.getBoundingClientRect(); // on screen, so with the zoom
    if (!ctx || !size.width) return;
    const sharp = Math.min(window.devicePixelRatio || 1, 2, 2200 / Math.max(size.width, size.height));
    const w = Math.round(size.width * sharp);
    const h = Math.round(size.height * sharp);
    if (canvas.width !== w || canvas.height !== h) ((canvas.width = w), (canvas.height = h));
    const view: Orbit = makeOrbit(W, D, turn);
    if (!orders.has(view.quadrant)) orders.set(view.quadrant, drawOrder(scene.blocks, view.near));
    const k = Math.min(w / box[2], h / box[3]);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.setTransform(k, 0, 0, k, w / 2 - (box[0] + box[2] / 2) * k, h / 2 - (box[1] + box[3] / 2) * k);
    ctx.lineJoin = 'round';

    const shape = (list: [number, number][], fill: string, stroke?: string, line = 0) => {
      ctx.beginPath();
      list.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      if (stroke && line) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = line;
        ctx.stroke();
      }
    };
    const flat = (r: { x: number; y: number; w: number; h: number }, z = 0): [number, number][] => [view.at(r.x, r.y, z), view.at(r.x + r.w, r.y, z), view.at(r.x + r.w, r.y + r.h, z), view.at(r.x, r.y + r.h, z)];

    shape(flat({ x: 0, y: 0, w: W, h: D }), '#ebe5d8', '#c9bea9', 0.2);
    const road = roadOf(W);
    shape(flat(road), '#5b625d');
    for (const f of scene.floors) shape(flat(f.r), f.fill, f.stroke, 0.18);

    const tones = new Map<string, string>();
    const tone = (a: string, b: string, facing: number) => {
      const key = a + b + facing;
      let c = tones.get(key);
      if (!c) tones.set(key, (c = mix(a, b, shade(facing))));
      return c;
    };
    for (const b of orders.get(view.quadrant)!) {
      const { x, y, w: bw, h: bh } = b.r;
      const nx = view.near.x > 0 ? x + bw : x;
      const ny = view.near.y > 0 ? y + bh : y;
      const line = lineOf(b);
      ctx.globalAlpha = b.opacity ?? 1;
      shape([view.at(nx, y, b.z0), view.at(nx, y + bh, b.z0), view.at(nx, y + bh, b.z1), view.at(nx, y, b.z1)], tone(b.colors[0], b.colors[1], view.facing.x), b.stroke, line);
      shape([view.at(x, ny, b.z0), view.at(x + bw, ny, b.z0), view.at(x + bw, ny, b.z1), view.at(x, ny, b.z1)], tone(b.colors[0], b.colors[1], view.facing.y), b.stroke, line);
      shape(flat(b.r, b.z1), b.colors[2], b.stroke, line);
    }
    ctx.globalAlpha = 1;

    const family = getComputedStyle(canvas).fontFamily;
    const spaced = (em: number, px: number) => {
      if ('letterSpacing' in ctx) ctx.letterSpacing = `${em * px}px`;
    };
    ctx.textAlign = 'center';
    ctx.font = `${fs}px ${family}`;
    spaced(0.3, fs);
    ctx.save();
    ctx.translate(...view.at(W / 2, road.y + road.h / 2));
    ctx.rotate((view.textAngle * Math.PI) / 180);
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#e9eee9';
    ctx.fillText(roadLabel, 0, 0);
    ctx.restore();
    ctx.textBaseline = 'alphabetic';
    ctx.font = `600 ${fs * 0.85}px ${family}`;
    spaced(0.06, fs * 0.85);
    ctx.strokeStyle = '#fbf6ee';
    ctx.lineWidth = fs * 0.25;
    ctx.fillStyle = '#3a2e26';
    for (const lb of scene.labels) {
      const [x, y] = view.at(lb.x, lb.y, lb.z);
      ctx.strokeText(lb.text, x, y);
      ctx.fillText(lb.text, x, y);
    }
  };
}
