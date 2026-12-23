'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

/** Calls back once when the element scrolls into view. */
function useInView<T extends Element>(threshold = 0.2) {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setSeen(true);
          io.disconnect();
        }
      },
      { threshold },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [threshold]);
  return [ref, seen] as const;
}

/** Fades and lifts its children in when they scroll into view; `now` plays at once, for the top of the page. */
export function Reveal({ children, delay = 0, className = '', now = false }: { children: ReactNode; delay?: number; className?: string; now?: boolean }) {
  const [ref, seen] = useInView<HTMLDivElement>(0.08);
  return (
    <div ref={ref} className={`${now ? 'reveal-now' : `reveal ${seen ? 'in' : ''}`} ${className}`} style={now ? { animationDelay: `${delay}ms` } : { transitionDelay: `${delay}ms` }}>
      {children}
    </div>
  );
}

/**
 * Odometer: each digit rolls up to its value when the number scrolls into view.
 * Non-digits (₹, commas, %, spaces, letters) are shown as they are.
 */
export function Odometer({ value, className = '' }: { value: string; className?: string }) {
  const [ref, seen] = useInView<HTMLSpanElement>(0.4);
  return (
    <span ref={ref} className={`inline-flex overflow-hidden leading-[1.4] ${className}`} aria-label={value}>
      {[...value].map((ch, i) => {
        const d = ch.charCodeAt(0) - 48;
        if (d < 0 || d > 9) return <span key={i} aria-hidden>{ch}</span>;
        return (
          <span key={i} aria-hidden className="relative inline-block h-[1.4em] overflow-hidden [mask-image:linear-gradient(to_bottom,transparent,black_22%,black_78%,transparent)]">
            <span
              className="flex flex-col transition-transform duration-[1600ms] ease-[cubic-bezier(0.2,0.7,0.1,1)] motion-reduce:transition-none"
              style={{ transform: `translateY(-${seen ? d * 1.4 : 0}em)`, transitionDelay: `${i * 70}ms` }}
            >
              {Array.from({ length: 10 }, (_, n) => (
                <span key={n} className="h-[1.4em] leading-[1.4em]">
                  {n}
                </span>
              ))}
            </span>
          </span>
        );
      })}
    </span>
  );
}

/** An endless, slowly scrolling strip; the items are repeated so the loop is seamless. */
export function Marquee({ children }: { children: ReactNode }) {
  return (
    <div className="relative overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_10%,black_90%,transparent)]">
      <div className="marquee flex w-max">
        <div className="flex shrink-0 items-center">{children}</div>
        <div className="flex shrink-0 items-center" aria-hidden>
          {children}
        </div>
      </div>
    </div>
  );
}
