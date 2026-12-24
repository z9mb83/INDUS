'use client';

import { memo, useMemo, useRef, useState, type ComponentProps } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { orbitBox } from '@/lib/iso/orbit';
import { venueScene } from '@/lib/venue/scene';
import PlanCanvas from '../PlanCanvas';
import { roadOf, venuePainter } from './paint';
import Venue3D from './Venue3D';
import { useSpin } from './useSpin';

const DEG_PER_PX = 0.4;
const Drawing = memo(Venue3D);

/** The venue's 3D view, turned by dragging or a side at a time by the arrows. It keeps its own angle, so turning redraws the drawing and nothing else. */
export default function TurnView(props: Omit<ComponentProps<typeof Venue3D>, 'turn' | 'fill' | 'build'>) {
  const { layout, furnished, floor = 0, runKey, roadLabel = 'ROAD' } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  const paint = useMemo(() => {
    const scene = venueScene(layout, furnished, floor);
    return venuePainter(scene, orbitBox(scene.W, scene.D, [roadOf(scene.W)], 12), roadLabel);
  }, [layout, furnished, floor, roadLabel]);
  const { turn, moving, by, to, step } = useSpin((deg) => canvas.current && paint(canvas.current, deg));
  // Turning the view skips the rest of the agents' build: it can only be painted finished.
  const show = `${String(runKey)}-${floor}`;
  const [skipped, setSkipped] = useState('');
  if (moving && skipped !== show) setSkipped(show);

  const arrow = 'tap absolute top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full border border-line bg-card/90 text-ink-2 hover:text-ink';
  return (
    <PlanCanvas
      resetKey={String(floor)}
      scrollPast
      onTurn={(px) => by(px * DEG_PER_PX)}
      onReset={() => to(0)}
      overlay={
        <>
          <button onClick={() => step(-1)} aria-label="Turn the view left" title="Turn left" className={`left-2 ${arrow}`}>
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button onClick={() => step(1)} aria-label="Turn the view right" title="Turn right" className={`right-2 ${arrow}`}>
            <ChevronRight className="h-4 w-4" />
          </button>
        </>
      }
    >
      <div className="relative h-full w-full">
        <div className={`h-full ${moving ? 'invisible' : ''}`}>
          <Drawing layout={layout} furnished={furnished} floor={floor} runKey={runKey} roadLabel={roadLabel} build={skipped !== show} fill turn={turn} />
        </div>
        <canvas ref={canvas} aria-hidden className={`pointer-events-none absolute inset-0 h-full w-full font-sans ${moving ? '' : 'invisible'}`} />
      </div>
    </PlanCanvas>
  );
}
