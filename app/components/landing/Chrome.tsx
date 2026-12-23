import Link from 'next/link';
import { Building2, Home, UtensilsCrossed } from 'lucide-react';
import ModeToggle, { SwitchMode, type Mode } from '../mode/ModeToggle';

/** The bar at the top of each landing page. */
export function LandingHeader({ links, cta }: { links: [href: string, label: string][]; cta: { href: string; label: string } }) {
  return (
    <header className="sticky top-0 z-30 border-b border-chrome-line bg-chrome/85 text-on-chrome backdrop-blur">
      <nav aria-label="Main" className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-3 sm:px-6">
        <Link href="/" className="font-display text-2xl">
          INDUS
        </Link>
        <div className="hidden items-center gap-8 text-sm text-on-chrome-2 lg:flex">
          {links.map(([href, label]) => (
            <a key={href} href={href} className="transition-colors hover:text-on-chrome">
              {label}
            </a>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <ModeToggle />
          <Link href={cta.href} className="btn-lux hidden rounded-full px-4 py-2 text-sm font-semibold md:inline-flex">
            {cta.label}
          </Link>
        </div>
      </nav>
    </header>
  );
}

const SIDES: Record<Mode, [string, typeof Home]> = {
  residential: ['Design a home', Home],
  commercial: ['Plan a development', Building2],
  hospitality: ['Plan a restaurant', UtensilsCrossed],
};

/** The foot of each landing page: the other two sides of INDUS, and what the plans are for. */
export function LandingFooter({ mode }: { mode: Mode }) {
  return (
    <footer className="border-t border-chrome-line bg-chrome text-on-chrome-2">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-6 py-10 text-sm lg:flex-row lg:items-center lg:justify-between">
        <span className="font-display text-xl text-on-chrome">INDUS</span>
        <div className="flex flex-wrap gap-x-6 gap-y-3">
          {(Object.keys(SIDES) as Mode[])
            .filter((m) => m !== mode)
            .map((m) => {
              const [label, Icon] = SIDES[m];
              return (
                <SwitchMode key={m} to={m} className="inline-flex items-center gap-2 py-1 text-on-chrome hover:text-chrome-accent">
                  <Icon className="h-4 w-4" /> {label}
                </SwitchMode>
              );
            })}
        </div>
        <p className="max-w-md text-xs leading-relaxed">Concept plans to discuss with an architect. Rules vary by city; confirm with your local authority before building.</p>
      </div>
    </footer>
  );
}
