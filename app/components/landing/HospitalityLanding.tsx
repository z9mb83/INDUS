import Link from 'next/link';
import { ArrowRight, Building2, Car, ChefHat, ClipboardList, Flame, Home, IndianRupee, Ruler, ShieldCheck, Users, UtensilsCrossed } from 'lucide-react';
import { EQUIPMENT } from '@/lib/venue/equipment';
import { CUISINES, VENUE_TYPES, VENUES, ZONE_TYPES } from '@/lib/venue/types';
import ModeToggle, { SwitchMode } from '../mode/ModeToggle';
import EquipmentBrowser from '../venue/EquipmentBrowser';
import { Marquee, Odometer, Reveal } from './Motion';

const STATIONS = ['Tandoor station', 'Dosa griddle', 'Wok range', 'Walk-in cold room', 'Espresso bar', 'Pizza deck oven', 'Dishwash line', 'Billing counter', 'Booths and banquettes', 'Delivery packing'];

/** What the setup will ask, step by step (docs/phase-3-hospitality-plan.md, 3a.2). */
const STEPS: { icon: typeof Ruler; title: string; asks: string[] }[] = [
  { icon: Ruler, title: 'Site', asks: ['Plot, a space in a building, or a shop in an INDUS project', 'Size, roads, guest and service entrances', 'Ground, mezzanine or two floors; ceiling height', 'Gas line, drain and exhaust already there?'] },
  { icon: UtensilsCrossed, title: 'Concept', asks: ['Café, quick service, casual dining, cloud kitchen and more', 'Cuisines: North and South Indian, Chinese, pizza, bakery…', 'Veg, non-veg or both; separate lines; Jain kitchen', 'Table or counter service, alcohol, open kitchen'] },
  { icon: Users, title: 'Seating capacity', asks: ['How many seats, or as many as fit', '2, 4 and 6-seaters, booths, bar stools, high tables', 'Private dining room and outdoor seating', 'Waiting area; wheelchair seats always included'] },
  { icon: ChefHat, title: 'Kitchen', asks: ['Full, finishing or central kitchen; menu size', 'Tandoor, bakery, pizza oven', 'Walk-in cold room or reach-in fridges', 'LPG bank or piped gas; staff per shift; delivery'] },
  { icon: Car, title: 'Parking and guests', asks: ['Parking: yes or no', 'Car and two-wheeler spaces; valet drop-off', "Men's, women's and accessible washrooms", 'Baby changing, smoking area, kids’ corner, stage'] },
  { icon: IndianRupee, title: 'Money', asks: ['Budget, or "tell me what it costs"', 'Economy, standard or premium fit-out', 'Average bill, occupancy, rent, food cost', 'Setup cost, running cost and break-even'] },
  { icon: ShieldCheck, title: 'Rules', asks: ['City and state rules', 'Fire safety, building code and food hygiene, cited', 'Vastu for the kitchen, if wanted', 'Anything specific, in your own words'] },
];

const ROADMAP: [string, string, string, boolean][] = [
  ['3a', 'Food outlets, in 2D', 'Setup, space plan, kitchen flow, equipment, seating and parking for cafés, quick service, casual dining and cloud kitchens.', true],
  ['3b', '3D and kitchen drawings', 'Agents building the kitchen in 3D, the equipment schedule, the gas, water, drain and power points, and cited rules.', false],
  ['3c', 'Hotels', 'Room floors, a podium with the lobby, restaurants and banquets, and back-of-house.', false],
  ['3d', 'Fit out builder shops', 'Turn a shop in an INDUS development into a café, a restaurant or a store.', false],
];

/** The hospitality side: restaurants, cafés and hotels, in deep green and saffron. */
export default function HospitalityLanding() {
  const kitchenItems = EQUIPMENT.filter((x) => ['Cooking', 'Refrigeration', 'Prep', 'Washing', 'Exhaust & safety'].includes(x.group)).length;
  return (
    <main className="only-hospitality min-h-screen overflow-x-hidden bg-paper">
      {/* ───────── Hero ───────── */}
      <section className="relative overflow-hidden bg-[#10201a] text-[#f3f1e8]">
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <div className="absolute left-1/2 top-[30%] h-[640px] w-[1000px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(240,180,76,0.16),transparent)]" />
          <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(240,180,76,0.05)_1px,transparent_1px)] bg-[size:96px_100%]" />
        </div>

        <header className="relative z-10">
          <nav className="mx-auto flex max-w-7xl items-center justify-between gap-6 px-6 py-6">
            <Link href="/" className="font-display text-2xl tracking-[0.2em] text-[#f3f1e8]">
              INDUS
            </Link>
            <div className="hidden items-center gap-9 text-[11px] uppercase tracking-[0.25em] text-[#9fb0a5] md:flex">
              <a href="#venues" className="transition-colors hover:text-[#f0b44c]">Venues</a>
              <a href="#inventory" className="transition-colors hover:text-[#f0b44c]">Equipment</a>
              <a href="#roadmap" className="transition-colors hover:text-[#f0b44c]">Roadmap</a>
            </div>
            <ModeToggle />
          </nav>
        </header>

        <div className="relative z-10 mx-auto max-w-5xl px-6 pb-16 pt-10 text-center md:pt-16">
          <Reveal>
            <p className="inline-flex items-center gap-2 rounded-full border border-[#f0b44c]/30 bg-[#f0b44c]/10 px-3 py-1 text-[11px] uppercase tracking-[0.25em] text-[#f6c565]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#f0b44c]" /> Restaurants, cafés and bars · live now · hotels next
            </p>
          </Reveal>
          <Reveal delay={120}>
            <h1 className="mx-auto mt-8 max-w-4xl font-display text-[3.2rem] leading-[0.98] md:text-[5.6rem]">
              Every seat, every burner,
              <br />
              <em className="glow-text pr-2">planned.</em>
            </h1>
          </Reveal>
          <Reveal delay={240}>
            <p className="mx-auto mt-8 max-w-2xl text-lg leading-relaxed text-[#b8c4bb]">
              Tell INDUS the space, the menu and how many guests. Its agents will lay out the dining room, the kitchen line and the stores, keep the food moving one way, check the rules and price every piece of equipment.
            </p>
          </Reveal>
          <Reveal delay={360}>
            <div className="mt-10 flex flex-wrap justify-center gap-4">
              <Link href="/venue" className="btn-lux group inline-flex items-center gap-2.5 rounded-full px-7 py-3.5 text-sm font-semibold">
                <Flame className="h-4 w-4" /> Plan a venue
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </Link>
              <a href="#inventory" className="inline-flex items-center gap-2.5 rounded-full border border-[#f0b44c]/40 px-7 py-3.5 text-sm font-medium text-[#f6dfae] transition-colors hover:border-[#f0b44c] hover:bg-[#f0b44c]/10">
                Browse the equipment
              </a>
            </div>
          </Reveal>
        </div>

        <div className="relative z-10 border-y border-[#f0b44c]/15 py-6">
          <Marquee>
            {STATIONS.map((c) => (
              <span key={c} className="flex items-center gap-10 px-5 font-display text-2xl italic text-[#cfd8d0]">
                {c}
                <span className="text-[#f0b44c]">✦</span>
              </span>
            ))}
          </Marquee>
        </div>

        <dl className="relative z-10 mx-auto grid max-w-7xl grid-cols-2 gap-y-10 px-6 py-16 md:grid-cols-4">
          {[
            [String(EQUIPMENT.length), 'pieces of equipment'],
            [String(kitchenItems), 'for the kitchen alone'],
            [String(VENUE_TYPES.length), 'kinds of venue'],
            [String(ZONE_TYPES.length), 'zones, front to back'],
          ].map(([v, k], i) => (
            <Reveal key={k} delay={i * 100} className="text-center">
              <dt className="font-display text-6xl text-[#f3f1e8]">
                <Odometer value={v} />
              </dt>
              <dd className="mt-3 text-[11px] uppercase tracking-[0.25em] text-[#9fb0a5]">{k}</dd>
            </Reveal>
          ))}
        </dl>
      </section>

      {/* ───────── Venues ───────── */}
      <section id="venues" className="scroll-mt-4">
        <div className="mx-auto max-w-7xl px-6 py-24">
          <Reveal>
            <p className="kicker">Venues</p>
            <h2 className="mt-3 max-w-3xl font-display text-4xl leading-tight md:text-5xl">From a coffee counter to a 200-seat banquet.</h2>
            <p className="mt-4 max-w-2xl text-ink-2">
              Each kind of venue starts from its own space per seat and kitchen size. These are common rules of thumb, used as starting values you can change; legal minimums come from the cited codes.
            </p>
          </Reveal>
          <div className="mt-12 grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {VENUE_TYPES.map((v, i) => {
              const info = VENUES[v];
              return (
                <Reveal key={v} delay={(i % 4) * 80}>
                  <div className="glow-hover h-full rounded-2xl border border-line bg-card p-5">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-display text-xl leading-tight">{info.label}</h3>
                      {info.first && <span className="shrink-0 rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-medium text-accent-2">First</span>}
                    </div>
                    <p className="mt-2 text-sm text-ink-2">{info.blurb}</p>
                    <dl className="mt-4 space-y-1 text-xs text-ink-3">
                      <div className="flex justify-between gap-2">
                        <dt>Dining space per seat</dt>
                        <dd className="shrink-0 whitespace-nowrap font-mono text-ink-2">{info.sqftPerSeat[0] ? `${info.sqftPerSeat[0]}–${info.sqftPerSeat[1]} sq ft` : 'no dining room'}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt>{info.sqftPerSeat[0] ? 'Kitchen vs dining' : 'Kitchen share'}</dt>
                        <dd className="shrink-0 whitespace-nowrap font-mono text-ink-2">
                          {Math.round(info.kitchenShare[0] * 100)}–{Math.round(info.kitchenShare[1] * 100)}%
                        </dd>
                      </div>
                    </dl>
                  </div>
                </Reveal>
              );
            })}
          </div>
        </div>
      </section>

      {/* ───────── What it asks ───────── */}
      <section className="border-y border-line bg-paper-2/60">
        <div className="mx-auto max-w-7xl px-6 py-24">
          <Reveal>
            <p className="kicker">The setup</p>
            <h2 className="mt-3 max-w-3xl font-display text-4xl leading-tight md:text-5xl">Seven short steps, then the agents take over.</h2>
            <p className="mt-4 max-w-2xl text-ink-2">
              Seats, parking, the menu and the budget decide the plan. {CUISINES.length} cuisines each bring their own stations: a tandoor for North Indian, a dosa griddle and wet grinder for South Indian, a wok range for Chinese.
            </p>
          </Reveal>
          <ol className="mt-12 grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s, i) => (
              <Reveal key={s.title} delay={(i % 4) * 80}>
                <li className="glow-hover h-full rounded-2xl border border-line bg-card p-5">
                  <div className="flex items-center gap-3">
                    <span className="grid h-9 w-9 place-items-center rounded-full bg-accent-soft text-accent">
                      <s.icon className="h-4 w-4" />
                    </span>
                    <p className="text-[11px] uppercase tracking-[0.2em] text-ink-3">Step {i + 1}</p>
                  </div>
                  <h3 className="mt-3 font-display text-xl">{s.title}</h3>
                  <ul className="mt-2 space-y-1.5 text-sm text-ink-2">
                    {s.asks.map((a) => (
                      <li key={a} className="flex gap-2">
                        <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-accent" />
                        {a}
                      </li>
                    ))}
                  </ul>
                </li>
              </Reveal>
            ))}
            <Reveal delay={240}>
              <li className="flex h-full flex-col justify-between rounded-2xl bg-[#10201a] p-5 text-[#f3f1e8]">
                <ClipboardList className="h-6 w-6 text-[#f0b44c]" />
                <div>
                  <h3 className="mt-6 font-display text-xl">What comes out</h3>
                  <p className="mt-2 text-sm text-[#b8c4bb]">The plan and 3D view, seats by type, the equipment schedule, gas, water, drain and power points, parking against the rules, cited checks, and the setup cost with break-even.</p>
                  <Link href="/venue" className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-[#f0b44c] hover:text-[#f6c565]">
                    Start the setup <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </li>
            </Reveal>
          </ol>
        </div>
      </section>

      {/* ───────── Inventory ───────── */}
      <section id="inventory" className="scroll-mt-4">
        <div className="mx-auto max-w-7xl px-6 py-24">
          <Reveal>
            <p className="kicker">The inventory</p>
            <h2 className="mt-3 max-w-3xl font-display text-4xl leading-tight md:text-5xl">{EQUIPMENT.length} pieces, each with what it needs.</h2>
            <p className="mt-4 max-w-2xl text-ink-2">
              Burners, tandoors, cold rooms, dishwashers, bars, booths and shopfronts. Every item knows its gas, power, water, drain and exhaust needs, so the agents can keep burners under the hood, sinks on the drain wall and three-phase loads where the supply is.
            </p>
          </Reveal>
          <div className="mt-10">
            <EquipmentBrowser />
          </div>
        </div>
      </section>

      {/* ───────── Roadmap ───────── */}
      <section id="roadmap" className="scroll-mt-4 border-t border-line bg-paper-2/60">
        <div className="mx-auto max-w-7xl px-6 py-24">
          <Reveal>
            <p className="kicker">Roadmap</p>
            <h2 className="mt-3 max-w-3xl font-display text-4xl leading-tight md:text-5xl">Being built in four steps.</h2>
          </Reveal>
          <ol className="mt-12 grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2 lg:grid-cols-4">
            {ROADMAP.map(([k, title, body, now], i) => (
              <Reveal key={k} delay={i * 80}>
                <li className={`h-full rounded-2xl border p-5 ${now ? 'border-accent bg-card shadow-[0_20px_60px_-40px_rgba(47,107,79,0.8)]' : 'border-line bg-card'}`}>
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-sm text-accent">{k}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${now ? 'bg-accent text-on-accent' : 'bg-paper-2 text-ink-3'}`}>{now ? 'In progress' : 'Next'}</span>
                  </div>
                  <h3 className="mt-3 font-display text-xl">{title}</h3>
                  <p className="mt-2 text-sm text-ink-2">{body}</p>
                </li>
              </Reveal>
            ))}
          </ol>
          <div className="mt-14 flex flex-wrap items-center gap-3 text-sm text-ink-2">
            <span>Meanwhile:</span>
            <SwitchMode to="residential" className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-4 py-2 hover:border-ink/30">
              <Home className="h-4 w-4" /> Design a home
            </SwitchMode>
            <SwitchMode to="commercial" className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-4 py-2 hover:border-ink/30">
              <Building2 className="h-4 w-4" /> Plan a development
            </SwitchMode>
          </div>
        </div>
      </section>
    </main>
  );
}
