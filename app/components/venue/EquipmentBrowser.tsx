'use client';

import { useMemo, useState } from 'react';
import { Droplets, Flame, Search, Wind, Zap } from 'lucide-react';
import { EQUIP_GROUPS, EQUIPMENT, type EquipGroup, type Equipment } from '@/lib/venue/equipment';
import { CUISINE_LABEL, VENUES } from '@/lib/venue/types';

const inr = (n: number) => (n >= 100000 ? `₹${(n / 100000).toFixed(n >= 1000000 ? 0 : 1)} L` : `₹${Math.round(n / 1000)}k`);
const ft = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(1)}`;

function Needs({ x }: { x: Equipment }) {
  const tag = 'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium';
  return (
    <div className="flex flex-wrap gap-1">
      {x.gasKw ? (
        <span className={`${tag} bg-warn/15 text-warn`}>
          <Flame className="h-3 w-3" /> Gas {x.gasKw} kW
        </span>
      ) : null}
      {x.powerKw ? (
        <span className={`${tag} bg-[#7aa2ff]/15 text-[#a9c1ff]`}>
          <Zap className="h-3 w-3" /> {x.powerKw < 1 ? `${Math.round(x.powerKw * 1000)} W` : `${x.powerKw} kW`} · {x.phase === 3 ? '3-phase' : '1-phase'}
        </span>
      ) : null}
      {x.water || x.drain ? (
        <span className={`${tag} bg-[#4fd1c5]/15 text-[#8be6dc]`}>
          <Droplets className="h-3 w-3" /> {[x.water && 'Water', x.drain && 'drain'].filter(Boolean).join(' + ')}
        </span>
      ) : null}
      {x.hood ? (
        <span className={`${tag} bg-paper-2 text-ink-2`}>
          <Wind className="h-3 w-3" /> Under hood
        </span>
      ) : null}
    </div>
  );
}

/** Browse the equipment inventory by group, with search: the items the venue agents will place. */
export default function EquipmentBrowser() {
  const [group, setGroup] = useState<EquipGroup | 'All'>('Cooking');
  const [q, setQ] = useState('');
  const items = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return EQUIPMENT.filter((x) => (words.length ? true : group === 'All' || x.group === group)).filter((x) => {
      const needs = [x.gasKw && 'gas', x.powerKw && `power electric ${x.phase === 3 ? '3-phase three-phase' : '1-phase single-phase'}`, x.water && 'water', x.drain && 'drain', x.hood && 'hood'].filter(Boolean).join(' ');
      const hay = `${x.name} ${x.group} ${needs} ${(x.cuisines ?? []).map((c) => CUISINE_LABEL[c]).join(' ')} ${(x.venues ?? []).map((v) => VENUES[v].label).join(' ')}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [group, q]);

  return (
    <div className="rounded-2xl border border-line bg-card shadow-[0_30px_80px_-50px_rgba(16,32,26,0.5)]">
      <div className="space-y-3 border-b border-line p-4">
        <label className="field flex items-center gap-2 rounded-lg border border-line bg-paper px-3 py-2 text-sm">
          <Search className="h-4 w-4 text-ink-3" />
          <input value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the equipment" placeholder="Search, e.g. tandoor, 3-phase, dosa, freezer" className="w-full bg-transparent outline-none placeholder:text-ink-3" />
        </label>
        <div className="scroll-row gap-1.5 py-0.5">
          {(['All', ...EQUIP_GROUPS] as const).map((g) => {
            const n = g === 'All' ? EQUIPMENT.length : EQUIPMENT.filter((x) => x.group === g).length;
            const on = !q && group === g;
            return (
              <button key={g} onClick={() => { setGroup(g); setQ(''); }} className={`tap shrink-0 whitespace-nowrap rounded-full border px-3 py-1 text-xs ${on ? 'border-accent bg-accent text-on-accent' : 'border-line text-ink-2 hover:border-ink/30'}`}>
                {g} <span className={on ? 'opacity-75' : 'text-ink-3'}>{n}</span>
              </button>
            );
          })}
        </div>
      </div>
      <p className="px-4 pt-3 text-xs text-ink-3">
        {items.length} item{items.length === 1 ? '' : 's'} · sizes in feet (width × depth × height) · prices are indicative, for a standard fit-out
      </p>
      <ul className="scrollbar-thin grid max-h-[560px] grid-cols-[minmax(0,1fr)] gap-2 overflow-y-auto p-4 md:grid-cols-2">
        {items.map((x) => (
          <li key={x.id} className="rounded-xl border border-line bg-paper p-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-ink">{x.name}</p>
                <p className="mt-0.5 text-[11px] text-ink-3">
                  {ft(x.w)} × {ft(x.d)} × {ft(x.h)} ft{x.clear ? ` · ${ft(x.clear)} ft working space` : ''}
                  {x.seats ? ` · ${x.seats} seat${x.seats > 1 ? 's' : ''}` : ''}
                </p>
              </div>
              <span className="shrink-0 font-mono text-xs text-accent-2">{x.cost[1] ? inr(x.cost[1]) : '—'}</span>
            </div>
            <div className="mt-2">
              <Needs x={x} />
            </div>
            {(x.cuisines || x.venues) && (
              <p className="mt-2 text-[11px] text-ink-3">
                {x.cuisines ? `For ${x.cuisines.map((c) => CUISINE_LABEL[c]).join(', ')}` : ''}
                {x.cuisines && x.venues ? ' · ' : ''}
                {x.venues ? `${x.venues.map((v) => VENUES[v].label.split(' /')[0]).join(', ')}` : ''}
              </p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
