import Link from 'next/link';
import { ArrowRight, Building2, Home } from 'lucide-react';
import type { ProjectLayout } from '@/lib/project/types';
import SitePlanView from '../project/SitePlanView';
import Skyline from './Skyline';
import { Marquee, Odometer, Reveal } from './Motion';
import ModeToggle, { SwitchMode } from '../mode/ModeToggle';

const CAPABILITIES = ['Tower massing', 'Flat plans for every type', 'FSI and setback checks', 'Duplex penthouse suites', 'Shopping blocks', 'Basement and stilt parking', 'Feasibility in rupees', 'Break-even and margins', 'True-scale CAD drawings'];

function Label({ children, dark = false }: { children: React.ReactNode; dark?: boolean }) {
  return (
    <p className={`flex items-center gap-3 text-[11px] font-medium uppercase tracking-[0.32em] ${dark ? 'text-gold' : 'text-accent'}`}>
      <span className={`h-px w-8 ${dark ? 'bg-gold/60' : 'bg-accent/50'}`} />
      {children}
    </p>
  );
}

function GoldButton({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="group inline-flex items-center gap-2.5 rounded-full bg-gradient-to-b from-[#e6c987] to-[#b8914a] px-7 py-3.5 text-sm font-semibold text-noir shadow-[0_10px_40px_-10px_rgba(212,176,106,0.7)] transition-[filter] hover:brightness-110"
    >
      {children}
      <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}

function GhostButton({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="inline-flex items-center gap-2.5 rounded-full border border-gold/40 px-7 py-3.5 text-sm font-medium text-[#f1dca8] transition-colors hover:border-gold hover:bg-gold/10">
      {children}
    </Link>
  );
}

/** A screen of the app in a slim window frame. */
function Window({ title, children, dark = false }: { title: string; children: React.ReactNode; dark?: boolean }) {
  return (
    <div className={`overflow-hidden rounded-xl border ${dark ? 'border-gold/20 bg-[#141210] shadow-[0_40px_120px_-40px_rgba(0,0,0,0.9)]' : 'border-line bg-card shadow-[0_40px_100px_-50px_rgba(21,19,15,0.45)]'}`}>
      <div className={`flex items-center gap-1.5 border-b px-4 py-2.5 ${dark ? 'border-gold/15' : 'border-line'}`}>
        <span className="h-2 w-2 rounded-full bg-[#d4b06a]/70" />
        <span className="h-2 w-2 rounded-full bg-[#d4b06a]/40" />
        <span className="h-2 w-2 rounded-full bg-[#d4b06a]/20" />
        <span className={`ml-3 truncate text-[10px] uppercase tracking-[0.25em] ${dark ? 'text-[#a39a88]' : 'text-ink-3'}`}>{title}</span>
      </div>
      {children}
    </div>
  );
}

const crore = (n: number) => `₹${Math.round(n / 1e7)} Cr`;

/** The commercial side: developments with towers, suites and shops, in noir and gold. */
export default function CommercialLanding({ project }: { project: ProjectLayout }) {
  const passed = project.checks.filter((c) => c.ok).length;

  return (
    <main className="only-commercial min-h-screen bg-paper">
      {/* ───────── Hero ───────── */}
      <section className="relative overflow-hidden bg-noir text-[#f4efe6]">
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <div className="absolute left-1/2 top-[38%] h-[700px] w-[1100px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(212,176,106,0.16),transparent)]" />
          <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(212,176,106,0.05)_1px,transparent_1px)] bg-[size:120px_100%]" />
        </div>

        <header className="relative z-10">
          <nav className="mx-auto flex max-w-7xl items-center justify-between gap-6 px-6 py-6">
            <Link href="/" className="font-display text-2xl tracking-[0.2em] text-[#f4efe6]">
              INDUS
            </Link>
            <div className="hidden items-center gap-9 text-[11px] uppercase tracking-[0.25em] text-[#a39a88] md:flex">
              <a href="#projects" className="transition-colors hover:text-gold">Projects</a>
              <a href="#process" className="transition-colors hover:text-gold">Process</a>
              <a href="#drawings" className="transition-colors hover:text-gold">Drawings</a>
            </div>
            <ModeToggle />
          </nav>
        </header>

        <div className="relative z-10 mx-auto max-w-7xl px-6 pt-10 text-center md:pt-16">
          <Reveal>
            <div className="flex justify-center">
              <Label dark>Residential-commercial developments</Label>
            </div>
          </Reveal>
          <Reveal delay={120}>
            <h1 className="mx-auto mt-8 max-w-5xl font-display text-[3.4rem] leading-[0.95] md:text-[6.5rem]">
              Describe it.
              <br />
              <em className="glow-text pr-2">Watch it rise.</em>
            </h1>
          </Reveal>
          <Reveal delay={240}>
            <p className="mx-auto mt-8 max-w-2xl text-lg leading-relaxed text-[#b9b0a0]">
              Five acres of towers, penthouse suites and a shopping block. INDUS lays it out, checks every bylaw and prices it, in seconds.
            </p>
          </Reveal>
          <Reveal delay={360}>
            <div className="mt-10 flex flex-wrap justify-center gap-4">
              <GoldButton href="/projects?new=1">
                <Building2 className="h-4 w-4" /> Plan a development
              </GoldButton>
              <GhostButton href="#projects">See a worked example</GhostButton>
            </div>
          </Reveal>

          <div className="relative mx-auto mt-10 max-w-6xl">
            <Skyline layout={project} className="w-full" />
            {/* Facts about the project in the scene */}
            <div className="pointer-events-none absolute left-0 top-[18%] hidden w-56 rounded-xl border border-gold/20 bg-[#141210]/80 p-4 text-left backdrop-blur md:block">
              <p className="text-[10px] uppercase tracking-[0.25em] text-[#a39a88]">This project</p>
              <p className="mt-2 font-display text-3xl text-[#f4efe6]">{project.areas.totalFlats} homes</p>
              <p className="mt-1 text-xs text-[#a39a88]">
                {project.towers.length} towers · {project.areas.suites?.count ?? 0} duplex suites · {project.shops?.shops ?? 0} shops
              </p>
            </div>
            <div className="pointer-events-none absolute bottom-[18%] right-0 hidden w-56 rounded-xl border border-gold/20 bg-[#141210]/80 p-4 text-left backdrop-blur md:block">
              <p className="text-[10px] uppercase tracking-[0.25em] text-[#a39a88]">Projected profit</p>
              <p className="mt-2 font-display text-3xl text-gold">{crore(project.money.profit)}</p>
              <p className="mt-1 text-xs text-[#a39a88]">
                {Math.round(project.money.margin * 100)}% margin · {passed} of {project.checks.length} rules met
              </p>
            </div>
          </div>
        </div>

        <div className="relative z-10 border-y border-gold/15 py-6">
          <Marquee>
            {CAPABILITIES.map((c) => (
              <span key={c} className="flex items-center gap-10 px-5 font-display text-2xl italic text-[#cbbfa8]">
                {c}
                <span className="text-gold">✦</span>
              </span>
            ))}
          </Marquee>
        </div>

        <dl className="relative z-10 mx-auto grid max-w-7xl grid-cols-2 gap-y-10 px-6 py-16 md:grid-cols-4">
          {[
            [String(project.areas.totalFlats), 'homes planned on 5 acres'],
            ['360', 'site layouts tested'],
            [String(Math.round(project.money.revenue / 1e7)), 'crore of sales, worked out'],
            [`${passed}`, 'building rules checked'],
          ].map(([v, k], i) => (
            <Reveal key={k} delay={i * 100} className="text-center">
              <dt className="font-display text-6xl text-[#f4efe6]">
                <Odometer value={v} />
              </dt>
              <dd className="mt-3 text-[11px] uppercase tracking-[0.25em] text-[#a39a88]">{k}</dd>
            </Reveal>
          ))}
        </dl>
      </section>

      {/* ───────── Projects ───────── */}
      <section id="projects" className="relative scroll-mt-4 overflow-hidden bg-noir text-[#f4efe6]">
        <div aria-hidden className="pointer-events-none absolute -left-40 top-20 h-[600px] w-[800px] rounded-full bg-[radial-gradient(closest-side,rgba(212,176,106,0.12),transparent)]" />
        <div className="relative mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)] items-center gap-16 px-6 py-28 lg:grid-cols-[1.1fr_1fr]">
          <Reveal className="order-2 lg:order-1">
            <Window title="Builder studio · 5 acres · 18 m road" dark>
              <div className="bg-[#f7f4ef] p-3">
                <div className="aspect-[4/3.4]">
                  <SitePlanView layout={project} />
                </div>
              </div>
              <div className="grid grid-cols-4 divide-x divide-gold/15 border-t border-gold/15 text-center">
                {[
                  ['FSI', (project.areas.proposedFsiM2 / project.areas.landM2).toFixed(2)],
                  ['Revenue', crore(project.money.revenue)],
                  ['Margin', `${Math.round(project.money.margin * 100)}%`],
                  ['Rules', `${passed}/${project.checks.length}`],
                ].map(([k, v]) => (
                  <div key={k} className="px-2 py-4">
                    <div className="font-display text-2xl">{v}</div>
                    <div className="mt-1 text-[10px] uppercase tracking-[0.2em] text-[#a39a88]">{k}</div>
                  </div>
                ))}
              </div>
            </Window>
          </Reveal>
          <Reveal delay={150} className="order-1 lg:order-2">
            <Label dark>For developers</Label>
            <h2 className="mt-6 font-display text-5xl leading-[1.02] md:text-6xl">
              Five acres, planned and priced <em className="glow-text">before lunch.</em>
            </h2>
            <p className="mt-6 text-lg leading-relaxed text-[#b9b0a0]">
              Give the land, the roads and the homes you want to sell. INDUS lays out the towers, suites, shops and parking, checks the bylaws and shows whether the
              project pays.
            </p>
            <ul className="mt-10 grid gap-x-8 gap-y-4 sm:grid-cols-2">
              {['Towers and flats per floor from your BHK mix', 'Duplex penthouse suites on top', 'A shopping block at the road', 'Parking for every home and shop', 'Park, clubhouse, pool and fire road', 'Cost, revenue, profit and break-even'].map((p) => (
                <li key={p} className="flex items-start gap-3 text-sm text-[#d8cfbf]">
                  <span className="mt-1.5 text-[10px] text-gold">✦</span>
                  {p}
                </li>
              ))}
            </ul>
            <div className="mt-12">
              <GoldButton href="/projects?new=1">
                <Building2 className="h-4 w-4" /> Plan a development
              </GoldButton>
            </div>
          </Reveal>
        </div>
      </section>

      {/* ───────── Process ───────── */}
      <section id="process" className="scroll-mt-4">
        <div className="mx-auto max-w-7xl px-6 py-28">
          <Reveal className="mx-auto max-w-3xl text-center">
            <div className="flex justify-center">
              <Label>The process</Label>
            </div>
            <h2 className="mt-6 font-display text-5xl leading-[1.02] md:text-6xl">
              Agents decide. <em className="glow-text pr-1">Geometry guarantees.</em>
            </h2>
            <p className="mt-6 text-lg text-ink-2">AI agents read your brief and the building rules; a solver makes sure every room it draws actually fits.</p>
          </Reveal>
          <ol className="mt-20 grid gap-px overflow-hidden rounded-2xl border border-line bg-line md:grid-cols-2 lg:grid-cols-4">
            {[
              ['Your brief', 'Land, roads, your 2, 3 and 4 BHK mix, suites and shops, then anything else in your own words.'],
              ['The rules', 'One agent turns the brief into facts; another looks up FSI, setbacks, parking and room sizes.'],
              ['The search', 'Hundreds of site layouts are built and tested while you watch, then every flat is planned room by room.'],
              ['Your drawings', 'Change anything by asking, compare options, and export site, floor and flat DXFs with a feasibility report.'],
            ].map(([t, d], i) => (
              <li key={t} className="bg-card">
                <Reveal delay={i * 100} className="h-full p-8">
                  <span className="font-display text-5xl italic text-accent/80">{['I', 'II', 'III', 'IV'][i]}</span>
                  <h3 className="mt-6 text-lg font-medium">{t}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink-2">{d}</p>
                </Reveal>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ───────── Drawings ───────── */}
      <section id="drawings" className="scroll-mt-4 border-t border-line bg-card">
        <div className="mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)] gap-12 px-6 py-24 lg:grid-cols-[1fr_1.3fr]">
          <Reveal>
            <Label>Drawings</Label>
            <h2 className="mt-6 font-display text-5xl leading-[1.02]">Ready for your architect.</h2>
          </Reveal>
          <Reveal delay={120}>
            <dl className="grid gap-x-10 gap-y-8 sm:grid-cols-2">
              {[
                ['CAD at true scale', 'DXF for AutoCAD, LibreCAD, DraftSight or BricsCAD, in feet-and-inches or millimetres.'],
                ['Proper layers', 'Walls, doors, glazing, furniture, text and dimensions each on their own layer.'],
                ['Feasibility report', 'Area statement, costs, revenue and profit as a spreadsheet.'],
                ['Presentation images', 'PNG or SVG, as shown or in classic blueprint style.'],
              ].map(([t, d]) => (
                <div key={t} className="border-t border-line pt-5">
                  <dt className="font-medium">{t}</dt>
                  <dd className="mt-1.5 text-sm leading-relaxed text-ink-2">{d}</dd>
                </div>
              ))}
            </dl>
          </Reveal>
        </div>
      </section>

      {/* ───────── Final call ───────── */}
      <section className="relative overflow-hidden bg-noir text-center text-[#f4efe6]">
        <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 h-[500px] w-[900px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(212,176,106,0.18),transparent)]" />
        <Reveal className="relative mx-auto max-w-3xl px-6 py-32">
          <p className="text-[11px] font-medium uppercase tracking-[0.32em] text-gold">Begin</p>
          <h2 className="mt-8 font-display text-5xl leading-[1.02] md:text-7xl">
            Your next landmark <em className="glow-text">starts here.</em>
          </h2>
          <p className="mt-6 text-[#b9b0a0]">Free, no sign-up. Your plans stay in your browser.</p>
          <div className="mt-12 flex flex-wrap justify-center gap-4">
            <GoldButton href="/projects?new=1">
              <Building2 className="h-4 w-4" /> Plan a development
            </GoldButton>
          </div>
        </Reveal>
      </section>

      <footer className="border-t border-gold/15 bg-noir text-[#8a8170]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-6 px-6 py-10 text-xs">
          <span className="font-display text-xl tracking-[0.2em] text-[#f4efe6]">INDUS</span>
          <SwitchMode to="residential" className="inline-flex items-center gap-2 text-[#cbbfa8] hover:text-gold">
            <Home className="h-3.5 w-3.5" /> Building a single home? Switch to Residential
          </SwitchMode>
          <p className="max-w-xl leading-relaxed">Concept plans to discuss with an architect. Setbacks and bylaws vary by city; confirm with your local authority before building.</p>
        </div>
      </footer>
    </main>
  );
}
