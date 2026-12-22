'use client';

import { useState } from 'react';
import { ArrowUp, Download, Loader2 } from 'lucide-react';

/** Shared by the family and builder studios. */
export function Composer({ value, onChange, onSubmit, busy, placeholder, label, big = false, compact = false }: { value: string; onChange: (v: string) => void; onSubmit: () => void; busy: boolean; placeholder: string; label: string; big?: boolean; compact?: boolean }) {
  return (
    <div className={`flex items-end gap-2 rounded-lg bg-card shadow-sm ${compact ? 'p-1' : 'p-2'} ${big ? '' : 'border border-line focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/15'}`}>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            onSubmit();
          }
        }}
        rows={big ? 3 : compact ? 1 : 2}
        placeholder={placeholder}
        aria-label={label}
        className={`max-h-48 flex-1 resize-none bg-transparent px-1.5 outline-none placeholder:text-ink-3 ${big ? 'min-h-[76px] text-base' : compact ? 'min-h-[36px] py-2 text-sm' : 'min-h-[44px] text-sm'}`}
        disabled={busy}
        autoFocus={big}
      />
      <button
        onClick={onSubmit}
        disabled={busy || !value.trim()}
        className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md bg-accent font-medium text-on-accent hover:bg-accent-2 disabled:bg-ink-3/40 ${big ? 'h-10 px-4 text-sm' : 'h-9 w-9'}`}
        aria-label={label}
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : big ? <>{label} <ArrowUp className="h-4 w-4" /></> : <ArrowUp className="h-4 w-4" />}
      </button>
    </div>
  );
}

export interface ExportItem {
  group?: string;
  label: string;
  hint: string;
  fn: () => void;
}

export function ExportMenu({ items }: { items: ExportItem[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button onClick={() => setOpen((o) => !o)} className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-2.5 py-1.5 text-xs text-paper hover:bg-ink/90">
        <Download className="h-3.5 w-3.5" /> Export
      </button>
      {open && (
        <div className="absolute right-0 z-20 mt-1 w-60 overflow-hidden rounded-lg border border-line bg-card py-1 shadow-lg" onMouseLeave={() => setOpen(false)}>
          {items.map((it) => (
            <div key={it.label}>
              {it.group && <p className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-ink-3">{it.group}</p>}
              <button
                onClick={() => {
                  it.fn();
                  setOpen(false);
                }}
                className="flex w-full items-baseline justify-between gap-2 px-3 py-1.5 text-left text-xs hover:bg-paper-2"
              >
                <span>{it.label}</span>
                <span className="text-[11px] text-ink-3">{it.hint}</span>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
