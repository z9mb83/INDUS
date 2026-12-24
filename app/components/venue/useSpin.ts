import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { nextQuarter } from '@/lib/iso/orbit';

/**
 * The camera's angle round the plan: turned freely by a drag, or eased to the next side by a button.
 * While it moves, each frame goes to `paint` and React is left alone; `turn` follows once it stops.
 */
export function useSpin(paint: (turn: number) => void) {
  const [turn, setTurn] = useState(0);
  const [moving, setMoving] = useState(false);
  const now = useRef(0);
  const goal = useRef(0);
  const frame = useRef(0);
  const rest = useRef<ReturnType<typeof setTimeout>>(undefined);
  const draw = useRef(paint);
  draw.current = paint;

  const stop = () => {
    cancelAnimationFrame(frame.current);
    clearTimeout(rest.current);
  };
  useEffect(() => stop, []);
  const settle = useCallback(() => {
    setTurn(now.current);
    setMoving(false);
  }, []);

  const by = useCallback(
    (deg: number) => {
      stop();
      now.current += deg;
      goal.current = now.current;
      setMoving(true);
      // Many pointer moves can arrive in one frame; only the last is painted.
      frame.current = requestAnimationFrame(() => draw.current(now.current));
      rest.current = setTimeout(settle, 180);
    },
    [settle],
  );

  const to = useCallback(
    (deg: number) => {
      stop();
      const from = now.current;
      // Home the short way round.
      const end = deg + Math.round((from - deg) / 360) * 360;
      goal.current = end;
      if (from === end || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        now.current = end;
        settle();
        return;
      }
      setMoving(true);
      let start = 0;
      const tick = (t: number) => {
        start ||= t;
        const k = Math.min(1, (t - start) / 450);
        now.current = k === 1 ? end : from + (end - from) * (1 - Math.pow(1 - k, 3));
        draw.current(now.current);
        if (k < 1) frame.current = requestAnimationFrame(tick);
        else settle();
      };
      frame.current = requestAnimationFrame(tick);
    },
    [settle],
  );

  const step = useCallback((dir: 1 | -1) => to(goal.current === now.current ? nextQuarter(now.current, dir) : goal.current + dir * 90), [to]);

  return useMemo(() => ({ turn, moving, by, to, step }), [turn, moving, by, to, step]);
}
