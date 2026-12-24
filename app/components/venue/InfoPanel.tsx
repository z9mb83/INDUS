'use client';

import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { X } from 'lucide-react';

const TABS = [
  ['overview', 'Overview'],
  ['checks', 'Checks'],
  ['space', 'Space'],
  ['money', 'Money'],
  ['equipment', 'Equipment'],
] as const;
export type InfoTab = (typeof TABS)[number][0];

/** Everything about the plan that is not the plan: a panel beside it on a computer, a full sheet on a phone. */
export default function InfoPanel({ tab, onTab, onClose, children }: { tab: InfoTab; onTab: (t: InfoTab) => void; onClose: () => void; children: ReactNode }) {
  const close = useRef<HTMLButtonElement>(null);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    close.current?.focus({ preventScroll: true });
    const key = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', key);
    // As a sheet it covers the page, so the page behind must not scroll.
    const sheet = window.matchMedia('(max-width: 1023px)');
    const lock = () => (document.body.style.overflow = sheet.matches ? 'hidden' : '');
    lock();
    sheet.addEventListener('change', lock);
    return () => {
      document.removeEventListener('keydown', key);
      sheet.removeEventListener('change', lock);
      document.body.style.overflow = '';
    };
  }, [onClose]);
  useEffect(() => {
    if (body.current) body.current.scrollTop = 0;
  }, [tab]);

  const arrows = (e: KeyboardEvent<HTMLDivElement>) => {
    const move = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!move) return;
    e.preventDefault();
    const next = TABS[(TABS.findIndex(([k]) => k === tab) + move + TABS.length) % TABS.length][0];
    onTab(next);
    document.getElementById(`info-${next}`)?.focus();
  };

  return (
    <aside aria-label="More info" className="fixed inset-0 z-40 flex flex-col bg-card lg:relative lg:inset-auto lg:z-auto lg:min-h-0 lg:rounded-xl lg:border lg:border-line">
      <div className="flex min-h-0 flex-1 flex-col lg:absolute lg:inset-0">
        <div className="flex items-center justify-between gap-3 px-5 pt-4">
          <h2 className="font-display text-2xl">More info</h2>
          <button ref={close} onClick={onClose} aria-label="Close more info" className="tap grid h-8 w-8 place-items-center rounded-md border border-line text-ink-2 hover:text-ink">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div role="tablist" aria-label="More info" onKeyDown={arrows} className="scroll-row mt-3 shrink-0 gap-4 border-b border-line px-5">
          {TABS.map(([k, l]) => (
            <button
              key={k}
              id={`info-${k}`}
              role="tab"
              aria-selected={tab === k}
              aria-controls="info-body"
              tabIndex={tab === k ? 0 : -1}
              onClick={() => onTab(k)}
              className={`tap -mb-px shrink-0 border-b-2 pb-2 text-sm ${tab === k ? 'border-accent text-ink' : 'border-transparent text-ink-2 hover:text-ink'}`}
            >
              {l}
            </button>
          ))}
        </div>
        <div ref={body} id="info-body" role="tabpanel" aria-labelledby={`info-${tab}`} tabIndex={0} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
          {children}
        </div>
      </div>
    </aside>
  );
}
