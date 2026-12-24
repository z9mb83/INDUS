'use client';

import { useState } from 'react';
import { ArrowUp, Download, Loader2 } from 'lucide-react';
import { useDismiss } from './ui';

/** Shared by the family and builder studios. */
export function Composer({ value, onChange, onSubmit, busy, placeholder, label, big = false, compact = false }: { value: string; onChange: (v: string) => void; onSubmit: () => void; busy: boolean; placeholder: string; label: string; big?: boolean; compact?: boolean }) {
  return (
    <div className={`flex items-end gap-2 rounded-lg bg-card shadow-sm ${compact ? 'p-1' : 'p-2'} ${big ? '' : 'field border border-line'}`}>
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
        className={`field-sizing-content max-h-48 min-w-0 flex-1 resize-none bg-transparent px-1.5 outline-none placeholder:text-ink-3 ${big ? 'min-h-[76px] text-base' : compact ? 'min-h-[36px] py-2 text-sm' : 'min-h-[44px] text-sm'}`}
        disabled={busy}
        autoFocus={big}
      />
      <button
        onClick={onSubmit}
        disabled={busy || !value.trim()}
        className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md bg-accent font-medium text-on-accent hover:bg-accent-2 disabled:bg-paper-2 disabled:text-ink-3 ${big ? 'h-10 px-4 text-sm' : 'h-9 w-9'}`}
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
  fn: () => unknown;
}

export function ExportMenu({ items }: { items: ExportItem[] }) {
  const [open, setOpen] = useState(false);
  const [left, setLeft] = useState(0); // where the menu starts, from the button's left edge
  const [making, setMaking] = useState(false); // a file that takes a moment
  const [failed, setFailed] = useState(false);
  const run = async (it: ExportItem) => {
    setOpen(false);
    setFailed(false);
    setMaking(true);
    try {
      await it.fn();
    } catch (e) {
      console.error(e);
      setFailed(true);
    } finally {
      setMaking(false);
    }
  };
  const box = useDismiss<HTMLDivElement>(open, () => setOpen(false));
  const toggle = () => {
    // Under the button's right end, moved as far as needed to stay on the screen: on a phone the button can be anywhere in the row.
    const b = box.current?.getBoundingClientRect();
    const width = 256;
    if (b) setLeft(Math.max(8, Math.min(b.right - width, document.documentElement.clientWidth - width - 8)) - b.left);
    setOpen((o) => !o);
  };
  return (
    <div ref={box} className="relative shrink-0">
      <button onClick={toggle} disabled={making} aria-busy={making} aria-expanded={open} aria-label="Export" className="tap inline-flex items-center justify-center gap-1.5 rounded-lg bg-ink px-2.5 py-1.5 text-xs font-medium text-paper hover:bg-ink/90">
        {making ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />} <span className="hidden sm:inline">{making ? 'Saving…' : 'Export'}</span>
      </button>
      {failed && !open && (
        <p role="alert" style={{ left }} className="absolute z-20 mt-1 w-64 rounded-lg border border-line bg-popover px-3 py-2 text-xs text-ink shadow-2xl">
          The file could not be made. Please try again.
        </p>
      )}
      {open && (
        <div style={{ left }} className="absolute z-20 mt-1 max-h-[70vh] w-64 overflow-y-auto rounded-lg border border-line bg-popover py-1 shadow-2xl">
          {items.map((it) => (
            <div key={it.label}>
              {it.group && <p className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-ink-3">{it.group}</p>}
              <button
                onClick={() => run(it)}
                className="flex w-full items-baseline justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-paper-2"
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
