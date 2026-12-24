'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Maximize2, Minus, Move, Plus, Rotate3d } from 'lucide-react';

interface View {
  k: number;
  x: number;
  y: number;
}

const MIN = 0.5;
const MAX = 8;
const FIT: View = { k: 1, x: 0, y: 0 };

/**
 * Pan and zoom for the drawing: wheel or pinch to zoom toward the pointer, drag to pan,
 * double-click or the fit button to reset. A drag never counts as a click on a room.
 * With a finger, the page scrolls as usual until the drawing is zoomed in; then the finger pans it.
 *
 * With `onTurn` (a 3D view), a drag turns the view instead, by mouse or finger, and a button switches
 * the drag to moving. With `scrollPast`, the wheel scrolls the page once the drawing is zoomed right out.
 */
export default function PlanCanvas({
  children,
  resetKey,
  overlay,
  onTurn,
  onReset,
  scrollPast = false,
}: {
  children: ReactNode;
  resetKey: string;
  overlay?: ReactNode;
  onTurn?: (px: number) => void;
  onReset?: () => void;
  scrollPast?: boolean;
}) {
  const least = scrollPast ? 1 : MIN;
  const [moving, setMoving] = useState(false);
  const turns = !!onTurn && !moving;
  const lastX = useRef(0);
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>(FIT);
  const drag = useRef<{ px: number; py: number; vx: number; vy: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  const fingers = useRef(new Map<number, { x: number; y: number }>());

  useEffect(() => setView(FIT), [resetKey]);
  const reset = () => {
    setView(FIT);
    setMoving(false);
    onReset?.();
  };
  const zoomed = useRef(1);
  zoomed.current = view.k;

  const zoomAt = useCallback((factor: number, cx?: number, cy?: number) => {
    const el = box.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const px = cx ?? r.width / 2;
    const py = cy ?? r.height / 2;
    setView((v) => {
      const k = Math.min(MAX, Math.max(least, v.k * factor));
      if (scrollPast && k === 1) return FIT; // right out: back in the middle
      const s = k / v.k;
      return { k, x: px - (px - v.x) * s, y: py - (py - v.y) * s };
    });
  }, [least, scrollPast]);

  // Wheel needs a non-passive listener so the page does not scroll while zooming.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (scrollPast && e.deltaY > 0 && zoomed.current <= 1) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomAt, scrollPast]);

  return (
    <div className="relative h-full w-full overflow-hidden">
      <div
        ref={box}
        className="h-full w-full select-none"
        style={{ cursor: drag.current?.moved ? 'grabbing' : 'grab', touchAction: view.k > 1 || (onTurn && moving) ? 'none' : 'pan-y' }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          if (e.pointerType === 'touch') {
            fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (fingers.current.size > 1 || (view.k <= 1 && !onTurn)) {
              drag.current = null;
              return;
            }
          }
          lastX.current = e.clientX;
          drag.current = { px: e.clientX, py: e.clientY, vx: view.x, vy: view.y, moved: false };
        }}
        onPointerMove={(e) => {
          const was = fingers.current.get(e.pointerId);
          if (was && fingers.current.size === 2) {
            const other = [...fingers.current].find(([id]) => id !== e.pointerId)![1];
            const before = Math.hypot(was.x - other.x, was.y - other.y);
            const now = Math.hypot(e.clientX - other.x, e.clientY - other.y);
            const r = e.currentTarget.getBoundingClientRect();
            if (before > 0) zoomAt(now / before, (e.clientX + other.x) / 2 - r.left, (e.clientY + other.y) / 2 - r.top);
            suppressClick.current = true;
          }
          if (was) fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          const d = drag.current;
          if (!d) return;
          const dx = e.clientX - d.px;
          const dy = e.clientY - d.py;
          if (!d.moved && Math.hypot(dx, dy) < 4) return;
          if (!d.moved) (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          d.moved = true;
          if (turns) {
            onTurn!(e.clientX - lastX.current);
            lastX.current = e.clientX;
            return;
          }
          setView((v) => ({ ...v, x: d.vx + dx, y: d.vy + dy }));
        }}
        onPointerUp={(e) => {
          const pinched = fingers.current.size > 1;
          fingers.current.delete(e.pointerId);
          suppressClick.current = !!drag.current?.moved || pinched;
          drag.current = null;
        }}
        onPointerCancel={(e) => {
          fingers.current.delete(e.pointerId);
          drag.current = null;
        }}
        onClickCapture={(e) => {
          if (suppressClick.current) {
            e.stopPropagation();
            suppressClick.current = false;
          }
        }}
        onDoubleClick={reset}
      >
        <div className="h-full w-full origin-top-left" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}>
          {children}
        </div>
      </div>
      {overlay}
      <div className="absolute bottom-3 right-3 flex items-center overflow-hidden rounded-lg border border-line bg-card/95 text-ink-2 shadow-sm backdrop-blur">
        {onTurn && (
          <button
            onClick={() => setMoving((m) => !m)}
            aria-pressed={moving}
            className="tap inline-flex h-8 items-center gap-1.5 border-r border-line px-2.5 text-[11px] hover:bg-paper-2"
            title={moving ? 'Dragging moves the drawing. Click to turn it instead.' : 'Dragging turns the view. Click to move the drawing instead.'}
          >
            {moving ? <Move className="h-3.5 w-3.5" /> : <Rotate3d className="h-3.5 w-3.5" />} Drag: {moving ? 'move' : 'turn'}
          </button>
        )}
        <button onClick={() => zoomAt(1 / 1.25)} className="tap grid h-8 w-8 place-items-center hover:bg-paper-2" aria-label="Zoom out" title="Zoom out">
          <Minus className="h-3.5 w-3.5" />
        </button>
        <button onClick={reset} className="h-8 min-w-12 border-x border-line px-1.5 font-mono text-[11px] hover:bg-paper-2" title="Fit to screen (double-click the plan)">
          {Math.round(view.k * 100)}%
        </button>
        <button onClick={() => zoomAt(1.25)} className="tap grid h-8 w-8 place-items-center hover:bg-paper-2" aria-label="Zoom in" title="Zoom in">
          <Plus className="h-3.5 w-3.5" />
        </button>
        <button onClick={reset} className="tap grid h-8 w-8 place-items-center border-l border-line hover:bg-paper-2" aria-label="Fit to screen" title="Fit to screen">
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
