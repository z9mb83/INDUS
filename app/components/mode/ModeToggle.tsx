'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Building2, Home } from 'lucide-react';

/**
 * INDUS has two sides: Residential (homes for families) and Commercial (developments).
 * The mode lives on <html data-mode> and in localStorage; the theme follows it through CSS.
 */
export type Mode = 'residential' | 'commercial';
const KEY = 'indus-mode';

export function readMode(): Mode {
  return typeof document !== 'undefined' && document.documentElement.dataset.mode === 'commercial' ? 'commercial' : 'residential';
}

/** The mode's accent as a plain colour, for SVG drawings (they are also exported as files, where CSS variables would not resolve). */
export function accentHex(): string {
  return readMode() === 'commercial' ? '#8c6a2e' : '#b04a26';
}

/**
 * The accent for SVG drawings, safe for server rendering: starts with the residential colour
 * (what the server renders), then follows the live mode after mount and on every switch.
 */
export function useAccent(): string {
  const [hex, setHex] = useState('#b04a26');
  useEffect(() => {
    setHex(accentHex());
    const on = () => setHex(accentHex());
    window.addEventListener('indus-mode', on);
    return () => window.removeEventListener('indus-mode', on);
  }, []);
  return hex;
}

/** Switch the theme, with a short colour cross-fade. */
export function applyMode(m: Mode) {
  const html = document.documentElement;
  if (html.dataset.mode === m) return;
  html.classList.add('mode-switching');
  html.dataset.mode = m;
  try {
    localStorage.setItem(KEY, m);
  } catch {
    /* private mode */
  }
  window.setTimeout(() => html.classList.remove('mode-switching'), 600);
  window.dispatchEvent(new CustomEvent('indus-mode', { detail: m }));
}

/** A page that belongs to one side sets the mode when it opens (for in-app navigation). */
export function useMode(m: Mode) {
  useEffect(() => {
    const html = document.documentElement;
    if (html.dataset.mode !== m) {
      html.dataset.mode = m;
      try {
        localStorage.setItem(KEY, m);
      } catch {
        /* private mode */
      }
    }
  }, [m]);
}

/** Residential | Commercial switch for the top-right corner. In a studio it also moves to the other studio. */
export default function ModeToggle({ className = '' }: { className?: string }) {
  const router = useRouter();
  const path = usePathname();
  const [mode, setMode] = useState<Mode>('residential');

  useEffect(() => {
    setMode(readMode());
    const on = (e: Event) => setMode((e as CustomEvent<Mode>).detail);
    window.addEventListener('indus-mode', on);
    return () => window.removeEventListener('indus-mode', on);
  }, [path]);

  const pick = (m: Mode) => {
    if (m === mode) return;
    applyMode(m);
    setMode(m);
    if (path.startsWith('/studio') && m === 'commercial') router.push('/projects');
    else if (path.startsWith('/projects') && m === 'residential') router.push('/studio');
  };

  const opts: [Mode, string, typeof Home][] = [
    ['residential', 'Residential', Home],
    ['commercial', 'Commercial', Building2],
  ];
  return (
    <div role="radiogroup" aria-label="Residential or commercial" className={`relative inline-grid grid-cols-2 rounded-full border border-chrome-line bg-on-chrome/5 p-1 text-xs ${className}`}>
      {/* Sliding thumb */}
      <span
        aria-hidden
        className="btn-lux absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-full transition-transform duration-300 ease-out"
        style={{ transform: mode === 'commercial' ? 'translateX(100%)' : 'none' }}
      />
      {opts.map(([m, label, Icon]) => (
        <button
          key={m}
          role="radio"
          aria-checked={mode === m}
          onClick={() => pick(m)}
          className={`relative z-10 inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-1.5 font-medium transition-colors duration-300 ${mode === m ? 'text-[var(--lux-text)]' : 'text-on-chrome-2 hover:text-on-chrome'}`}
        >
          <Icon className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">{label}</span>
        </button>
      ))}
    </div>
  );
}

/** A plain link-style button that switches mode, for cross-links in the page body. */
export function SwitchMode({ to, children, className = '' }: { to: Mode; children: React.ReactNode; className?: string }) {
  return (
    <button
      onClick={() => {
        applyMode(to);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }}
      className={className}
    >
      {children}
    </button>
  );
}
