'use client';

import { useEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import Link from 'next/link';
import ModeToggle from './mode/ModeToggle';

/**
 * A number box that lets you finish typing: the value is passed on while it is in range, and only
 * pulled into range when you leave the box (so "50" can be typed when the minimum is 15).
 */
export function NumberInput({ value, onChange, min = 0, max = Infinity, step = 1, className = '', label, inputRef }: { value: number; onChange: (n: number) => void; min?: number; max?: number; step?: number; className?: string; label?: string; inputRef?: Ref<HTMLInputElement> }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const n = Number(draft);
    if (draft.trim() !== '' && Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n)));
    setDraft(null);
  };
  return (
    <input
      ref={inputRef}
      type="number"
      inputMode="decimal"
      min={min}
      max={Number.isFinite(max) ? max : undefined}
      step={step}
      aria-label={label}
      value={draft ?? (Number.isFinite(value) ? value : min)}
      onChange={(e) => {
        const text = e.target.value;
        setDraft(text);
        const n = Number(text);
        if (text.trim() !== '' && Number.isFinite(n) && n >= min && n <= max) onChange(n);
      }}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && commit()}
      className={className}
    />
  );
}

/** Closes a menu on a click or tap outside it, or on Escape. Put the ref on the element holding the button and the menu. */
export function useDismiss<T extends HTMLElement>(open: boolean, close: () => void) {
  const ref = useRef<T>(null);
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) latest.current();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      latest.current();
      ref.current?.querySelector<HTMLElement>('[aria-expanded]')?.focus();
    };
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  return ref;
}

/** Keeps a conversation box showing the start of its latest message (or the end while the agents work). Does nothing where the box does not scroll, as on phones. */
export function useChatScroll(messages: number, busy: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    const last = [...box.querySelectorAll<HTMLElement>('[data-msg]')].pop();
    const top = busy || !last ? box.scrollHeight : last.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - 12;
    box.scrollTo({ top });
  }, [messages, busy]);
  return ref;
}

/** A long answer as short paragraphs of two sentences, so it can be skimmed. */
export function Prose({ text }: { text: string }) {
  if (text.length < 260 || text.includes('\n')) return <span className="whitespace-pre-line">{text}</span>;
  const sentences = text.split(/(?<=[.!?])\s+(?=[A-Z])/);
  const paras: string[] = [];
  for (let i = 0; i < sentences.length; i += 2) paras.push(sentences.slice(i, i + 2).join(' '));
  return (
    <div className="space-y-2.5">
      {paras.map((p, i) => (
        <p key={i}>{p}</p>
      ))}
    </div>
  );
}

/** The bar at the top of all three studios. */
export function StudioHeader({ name, saved, provider, action }: { name: string; saved?: ReactNode; provider?: { label: string; configured: boolean } | null; action?: ReactNode }) {
  // "Claude Opus 5.5, falling back to X" is long: show the model in use, and the rest on hover.
  const model = provider?.label.split(', falling back')[0];
  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-chrome-line bg-chrome px-4 text-on-chrome sm:px-5">
      <div className="flex min-w-0 items-center gap-3">
        <Link href="/" aria-label="INDUS home" className="font-display text-2xl">
          INDUS
        </Link>
        {saved ? <div className="hidden min-w-0 max-w-64 border-l border-chrome-line pl-3 md:block">{saved}</div> : <span className="hidden border-l border-chrome-line pl-3 text-xs text-on-chrome-2 md:inline">{name}</span>}
      </div>
      <div className="flex shrink-0 items-center gap-2 text-xs">
        {provider && (
          <span
            title={`Model serving the agents: ${provider.label}`}
            className={`hidden min-w-0 max-w-72 items-center gap-1.5 truncate px-2 lg:inline-flex ${provider.configured ? 'text-on-chrome-2' : 'text-warn'}`}
          >
            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${provider.configured ? 'bg-ok' : 'bg-warn'}`} />
            <span className="truncate">{provider.configured ? model : 'No model key, using the built-in rules'}</span>
          </span>
        )}
        <ModeToggle />
        {action}
      </div>
    </header>
  );
}
