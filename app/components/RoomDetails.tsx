'use client';

import { X } from 'lucide-react';
import type { FurnitureKind, Layout } from '@/lib/schema';
import { interior } from '@/lib/solver/furniture';
import { ftIn } from './format';

const FURNITURE_NAMES: Partial<Record<FurnitureKind, string>> = {
  bed_king: 'King bed (6×6½ ft)',
  bed_queen: 'Queen bed (5×6½ ft)',
  bed_single: 'Single bed (3×6½ ft)',
  nightstand: 'Bedside table',
  wardrobe: 'Wardrobe',
  sofa3: '3-seater sofa',
  sofa2: '2-seater sofa',
  armchair: 'Armchair',
  coffee_table: 'Coffee table',
  tv_unit: 'TV unit',
  dining_table: 'Dining table',
  counter: 'Kitchen platform',
  sink_kitchen: 'Kitchen sink',
  hob: 'Hob',
  fridge: 'Refrigerator',
  wc: 'WC',
  basin: 'Wash basin',
  shower: 'Shower area',
  desk: 'Desk',
  chair: 'Chair',
  bookshelf: 'Bookshelf',
  pooja_unit: 'Pooja unit',
  shelves: 'Shelves',
  washing_machine: 'Washing machine',
  utility_sink: 'Utility sink',
};

const DIR_NAMES: Record<string, string> = { N: 'north', S: 'south', E: 'east', W: 'west', NE: 'north-east', NW: 'north-west', SE: 'south-east', SW: 'south-west', C: 'centre' };

export default function RoomDetails({ layout, floor, roomId, onClose }: { layout: Layout; floor: number; roomId: string; onClose: () => void }) {
  const f = layout.floors[floor];
  const room = f?.rooms.find((r) => r.id === roomId);
  if (!f || !room) return null;
  const inner = interior(room, layout.building);
  const near = (x: number, y: number) => x >= room.x - 0.5 && x <= room.x + room.w + 0.5 && y >= room.y - 0.5 && y <= room.y + room.h + 0.5;
  const doors = f.doors.filter((d) => near(d.x, d.y));
  const windows = f.windows.filter((w) => w.roomId === room.id);
  const counts = new Map<string, number>();
  for (const it of f.furniture.filter((x) => x.roomId === room.id)) {
    const name = FURNITURE_NAMES[it.kind];
    if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const issues = layout.issues.filter((i) => i.rooms?.includes(room.id) && i.severity !== 'info');
  const doorText = doors.map((d) => (d.main ? 'main double door' : d.kind === 'opening' ? 'open arch' : d.kind === 'double' ? 'double door' : d.kind === 'sliding' ? 'sliding door to the balcony' : `${ftIn(d.width)} door`));

  return (
    <div className="absolute bottom-3 left-3 w-72 rounded-xl border border-line bg-card/95 p-3.5 text-xs shadow-lg backdrop-blur" onPointerDown={(e) => e.stopPropagation()}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-display text-base leading-tight">{room.label}</p>
          <p className="mt-0.5 text-ink-3">
            {layout.floors.length > 1 ? `${floor === 0 ? 'Ground floor' : `Floor ${floor}`} · ` : ''}
            {DIR_NAMES[room.actualDirection] ?? room.actualDirection} of the house
          </p>
        </div>
        <button onClick={onClose} className="rounded p-0.5 text-ink-3 hover:bg-paper-2 hover:text-ink" aria-label="Close room details">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5">
        <dt className="text-ink-3">Clear size</dt>
        <dd className="text-right font-mono">
          {ftIn(inner.w)} × {ftIn(inner.h)}
        </dd>
        <dt className="text-ink-3">Carpet area</dt>
        <dd className="text-right font-mono">{Math.round(inner.w * inner.h)} sq ft</dd>
        <dt className="text-ink-3">Doors</dt>
        <dd className="text-right">{doorText.length ? doorText.join(', ') : 'none'}</dd>
        <dt className="text-ink-3">Windows</dt>
        <dd className="text-right">{windows.length ? windows.map((w) => `${ftIn(w.width)} ${w.kind}`).join(', ') : 'none'}</dd>
      </dl>
      {counts.size > 0 && (
        <p className="mt-2.5 leading-relaxed text-ink-2">
          <span className="text-ink-3">Furniture: </span>
          {[...counts].map(([n, c]) => (c > 1 ? `${c} × ${n}` : n)).join(', ')}
        </p>
      )}
      {issues.map((i, k) => (
        <p key={k} className={`mt-2 rounded-md border-l-2 bg-paper px-2 py-1 leading-snug ${i.severity === 'error' ? 'border-err' : 'border-warn'}`}>
          {i.message}
        </p>
      ))}
    </div>
  );
}
