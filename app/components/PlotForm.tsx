'use client';

import type { Side } from '@/lib/schema';

export interface FormState {
  width: number;
  depth: number;
  roadSide: Side;
  floors: number;
}

function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  disabled,
  label,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-lg border border-line bg-paper p-0.5">
      {options.map((o) => (
        <button
          key={String(o.value)}
          role="radio"
          aria-checked={value === o.value}
          disabled={disabled}
          onClick={() => onChange(o.value)}
          className={`flex-1 rounded-md px-2 py-1 text-xs font-medium transition ${value === o.value ? 'bg-accent text-on-accent shadow-sm' : 'text-ink-2 hover:text-ink'} disabled:cursor-not-allowed`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export default function PlotForm({ value, onChange, disabled }: { value: FormState; onChange: (v: FormState) => void; disabled?: boolean }) {
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => onChange({ ...value, [k]: v });
  const num = (k: 'width' | 'depth') => (
    <label className="block">
      <span className="text-xs text-ink-3">{k === 'width' ? 'Width (frontage)' : 'Depth'}</span>
      <div className="mt-1 flex items-center rounded-lg border border-line bg-paper px-2.5 focus-within:border-ink/40">
        <input
          type="number"
          min={15}
          max={300}
          value={value[k]}
          disabled={disabled}
          onChange={(e) => {
            const n = Number(e.target.value);
            if (Number.isFinite(n)) set(k, Math.min(300, Math.max(0, n)));
          }}
          onBlur={() => set(k, Math.min(300, Math.max(15, value[k] || 15)))}
          className="w-full bg-transparent py-1.5 font-mono text-sm outline-none disabled:text-ink-3"
        />
        <span className="text-xs text-ink-3">ft</span>
      </div>
    </label>
  );
  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between">
        <h2 className="kicker">Plot</h2>
        <span className="font-mono text-xs text-ink-3">{Math.round(value.width * value.depth)} sq ft</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {num('width')}
        {num('depth')}
      </div>
      <div>
        <span className="text-xs text-ink-3">Road on the</span>
        <div className="mt-1">
          <Segmented
            label="Road side"
            disabled={disabled}
            value={value.roadSide}
            onChange={(v) => set('roadSide', v)}
            options={[
              { value: 'N', label: 'North' },
              { value: 'E', label: 'East' },
              { value: 'S', label: 'South' },
              { value: 'W', label: 'West' },
            ]}
          />
        </div>
      </div>
      <div className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2">
        <span className="text-xs text-ink-3">Floors</span>
        <Segmented
          label="Floors"
          disabled={disabled}
          value={value.floors}
          onChange={(v) => set('floors', v)}
          options={[
            { value: 1, label: 'G' },
            { value: 2, label: 'G+1' },
            { value: 3, label: 'G+2' },
          ]}
        />
      </div>
    </div>
  );
}
