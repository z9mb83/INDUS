import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  Building2,
  Calculator,
  Car,
  Compass,
  FileDown,
  Hammer,
  Layers,
  ListChecks,
  MessagesSquare,
  MousePointer2,
  Ruler,
  ShieldCheck,
  Sofa,
  Sparkles,
  Trees,
  Wand2,
} from 'lucide-react';
import { parseHeuristic, refineHeuristic } from '@/lib/agents/heuristic';
import { applyAdjustments, requirementsToConstraints } from '@/lib/solver/constraints';
import { solve } from '@/lib/solver/layout';
import { HeroPlan, RefineDemo } from './components/LandingDemo';

/** What a user gets out of INDUS. */
const features = [
  { icon: Compass, title: 'Plans that fit your plot', text: 'Any plot size and road side. Rooms land in the directions you ask for, inside legal setbacks.' },
  { icon: BookOpen, title: 'Rules, looked up and cited', text: 'Room-size standards, setbacks and Vastu guidance are searched for each plan, and every rule used is listed.' },
  { icon: Sofa, title: 'Fully furnished', text: 'Doors, windows, beds, sofas, kitchens, rugs, plants and over a hundred other pieces, drawn to scale.' },
  { icon: Layers, title: 'Every floor', text: 'Ground plus up to three floors, with a stair that lines up between them.' },
  { icon: Wand2, title: 'Change it by asking', text: '“Make the lawn bigger”, “move the kitchen east”. Only what you asked for changes, and old versions are kept.' },
  { icon: FileDown, title: 'Ready for CAD', text: 'Download a true-scale DXF for AutoCAD or LibreCAD, or a blueprint image to share.' },
];

/** The journey from first click to finished plan. */
const steps = [
  { icon: ListChecks, title: 'Answer a few questions', text: 'Plot size, which side the road is on, floors, bedrooms, extras like a pooja room, parking and lawn. Then add anything specific in your own words.' },
  { icon: MessagesSquare, title: 'Agents read your brief', text: 'A requirements agent turns your answers into hard facts. A rules agent searches building standards and Vastu notes for what applies.' },
  { icon: Compass, title: 'They plan the layout', text: 'A planning agent decides which rooms sit together, which stay apart, and which part of the plot each one goes in.' },
  { icon: ShieldCheck, title: 'The solver draws and checks 300 options', text: 'Every option is checked for tight rooms, missing doors and bad neighbours. A review agent fixes problems and the best three are kept.' },
  { icon: MousePointer2, title: 'Watch them build it', text: 'Agent cursors pick rooms, doors, windows and furniture from a toolbar and place them on the canvas, floor by floor.' },
  { icon: Sparkles, title: 'Refine and export', text: 'Ask for changes in plain words, compare versions, then download the plan.' },
];

const HERO_PROMPT = '40x60 north-facing 3BHK with pooja room and study, 1 car parking';
const DEMO_PROMPT = '30x50 east-facing 2BHK, small lawn, 1 car parking';
const DEMO_CHANGE = 'Make the lawn bigger';

/** Real solver output, computed once at build time (no LLM needed for the demo). */
function demoPlans() {
  const base = { plot: { width: 30, depth: 40, roadSide: 'E' as const, floors: 1 }, vastu: 'off' as const };
  const [hero] = solve(requirementsToConstraints(parseHeuristic(HERO_PROMPT, base)));
  const before = requirementsToConstraints(parseHeuristic(DEMO_PROMPT, base));
  const after = applyAdjustments(before, refineHeuristic(DEMO_CHANGE));
  return { hero, before: solve(before)[0], after: solve(after)[0] };
}

function BuildButton({ size = 'md' }: { size?: 'sm' | 'md' }) {
  return (
    <Link
      href="/studio?new=1"
      className={`inline-flex items-center gap-2 rounded-md bg-accent font-medium text-white shadow-sm transition-colors hover:bg-accent-2 ${size === 'sm' ? 'px-4 py-2 text-sm' : 'px-6 py-3'}`}
    >
      <Hammer className={size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
      Build your home
    </Link>
  );
}

function BuilderButton({ size = 'md' }: { size?: 'sm' | 'md' }) {
  return (
    <Link
      href="/projects?new=1"
      className={`inline-flex items-center gap-2 rounded-md border border-ink/20 bg-card font-medium text-ink shadow-sm transition-colors hover:border-ink/40 ${size === 'sm' ? 'px-4 py-2 text-sm' : 'px-6 py-3'}`}
    >
      <Building2 className={size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
      Plan a project
    </Link>
  );
}

/** What builders get. */
const builderFeatures = [
  { icon: Building2, title: 'Towers and floors', text: 'Give the land, road sides and your 2, 3 and 4 BHK mix. INDUS works out how many towers, how tall, and how many flats on each floor.' },
  { icon: Car, title: 'Parking that adds up', text: 'Cars needed for every flat size plus visitors, placed in open bays, stilt and basements, sized to what is actually short.' },
  { icon: Trees, title: 'Parks, clubhouse, fire road', text: 'Open space, a clubhouse, pool and play area, with a fire road around every tower and safe gaps between them.' },
  { icon: Calculator, title: 'Feasibility in rupees', text: 'FSI, coverage and setback checks, an area statement, total cost, revenue, profit and break-even rate. Every rate is editable.' },
];

function SectionHead({ kicker, title, text }: { kicker: string; title: string; text?: string }) {
  return (
    <div className="max-w-2xl">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-accent">{kicker}</p>
      <h2 className="mt-2 font-display text-4xl tracking-tight md:text-5xl">{title}</h2>
      {text && <p className="mt-3 text-ink-2">{text}</p>}
    </div>
  );
}

export default function Home() {
  const { hero, before, after } = demoPlans();
  return (
    <main className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-line/70 bg-paper/85 backdrop-blur">
        <nav className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3">
          <Link href="/" className="flex items-center gap-2">
            <div className="grid h-8 w-8 place-items-center rounded-md bg-ink font-display text-lg text-paper">I</div>
            <span className="font-display text-2xl tracking-tight">INDUS</span>
          </Link>
          <div className="hidden items-center gap-6 text-sm text-ink-2 md:flex">
            <a href="#what" className="hover:text-ink">
              What it does
            </a>
            <a href="#how" className="hover:text-ink">
              How it works
            </a>
            <a href="#builders" className="hover:text-ink">
              For builders
            </a>
            <a href="#cad" className="hover:text-ink">
              CAD export
            </a>
          </div>
          <BuildButton size="sm" />
        </nav>
      </header>

      <section className="blueprint-grid">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 pb-20 pt-12 md:pt-20 lg:grid-cols-[1.05fr_1fr]">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-line bg-card px-3 py-1 text-xs text-ink-2">
              <span className="h-1.5 w-1.5 rounded-full bg-accent" /> AI agents that design floor plans
            </p>
            <h1 className="mt-5 font-display text-5xl leading-[1.02] tracking-tight md:text-7xl">
              Describe your home. <em className="text-accent">Watch it get built.</em>
            </h1>
            <p className="mt-5 max-w-xl text-lg text-ink-2">
              INDUS turns a few answers about your plot into a complete, furnished floor plan. A team of AI agents checks building rules, lays out every room, reviews its
              own work and explains each choice.
            </p>
            <div className="mt-8 grid max-w-xl gap-3 sm:grid-cols-2">
              <Link href="/studio?new=1" className="group rounded-lg border border-accent/40 bg-card p-4 shadow-sm transition-colors hover:border-accent">
                <p className="kicker">For families</p>
                <p className="mt-1 flex items-center gap-2 font-semibold">
                  <Hammer className="h-4 w-4 text-accent" /> Build your home <ArrowRight className="ml-auto h-4 w-4 text-ink-3 transition-transform group-hover:translate-x-0.5" />
                </p>
                <p className="mt-1 text-sm text-ink-2">One plot, a furnished plan for every floor.</p>
              </Link>
              <Link href="/projects?new=1" className="group rounded-lg border border-line bg-card p-4 shadow-sm transition-colors hover:border-ink/40">
                <p className="kicker">For builders</p>
                <p className="mt-1 flex items-center gap-2 font-semibold">
                  <Building2 className="h-4 w-4 text-accent" /> Plan a project <ArrowRight className="ml-auto h-4 w-4 text-ink-3 transition-transform group-hover:translate-x-0.5" />
                </p>
                <p className="mt-1 text-sm text-ink-2">Towers, parking, parks and the numbers.</p>
              </Link>
            </div>
            <p className="mt-4 text-sm text-ink-3">Free, no sign-up. Your plans stay in your browser.</p>
          </div>
          <HeroPlan layout={hero} prompt={HERO_PROMPT} />
        </div>
      </section>

      <section id="what" className="scroll-mt-16 border-t border-line">
        <div className="mx-auto max-w-6xl px-5 py-20">
          <SectionHead kicker="What INDUS does" title="A floor plan you can actually take to an architect." text="Not a sketch generator. Every plan is solved geometry: rooms that fit, walls that line up, doors that open somewhere sensible." />
          <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((f) => (
              <li key={f.title} className="rounded-lg border border-line bg-card p-5 shadow-sm">
                <div className="grid h-9 w-9 place-items-center rounded-md bg-accent-soft">
                  <f.icon className="h-4 w-4 text-accent-2" />
                </div>
                <h3 className="mt-4 font-semibold">{f.title}</h3>
                <p className="mt-1.5 text-sm text-ink-2">{f.text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section id="how" className="scroll-mt-16 border-t border-line bg-paper-2/60">
        <div className="mx-auto max-w-6xl px-5 py-20">
          <SectionHead
            kicker="How it works"
            title="From a few answers to a finished plan."
            text="A LangGraph pipeline on free, open-source models. The language models decide; a solver guarantees the result is buildable."
          />
          <ol className="relative mt-12 grid gap-x-8 gap-y-10 md:grid-cols-2 lg:grid-cols-3">
            {steps.map((s, i) => (
              <li key={s.title} className="relative">
                <div className="flex items-center gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-accent/40 bg-card font-mono text-sm text-accent-2">{i + 1}</span>
                  <s.icon className="h-4 w-4 text-ink-3" />
                </div>
                <h3 className="mt-4 text-lg font-semibold">{s.title}</h3>
                <p className="mt-1.5 text-sm text-ink-2">{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="border-t border-line">
        <div className="mx-auto max-w-6xl px-5 py-20">
          <RefineDemo before={before} after={after} change={DEMO_CHANGE} />
        </div>
      </section>

      <section id="builders" className="scroll-mt-16 border-t border-line">
        <div className="mx-auto max-w-6xl px-5 py-20">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <SectionHead
              kicker="For builders"
              title="A whole project, planned and costed."
              text="Tell INDUS the land, the roads and the flats you want to sell. It lays out the towers, parking and open spaces, checks them against the rules, and shows whether the project pays."
            />
            <BuilderButton />
          </div>
          <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {builderFeatures.map((f) => (
              <li key={f.title} className="rounded-lg border border-line bg-card p-5 shadow-sm">
                <div className="grid h-9 w-9 place-items-center rounded-md bg-accent-soft">
                  <f.icon className="h-4 w-4 text-accent-2" />
                </div>
                <h3 className="mt-4 font-semibold">{f.title}</h3>
                <p className="mt-1.5 text-sm text-ink-2">{f.text}</p>
              </li>
            ))}
          </ul>
          <p className="mt-6 text-sm text-ink-3">Starts from general Indian rules (NBC). Change FSI, setbacks, parking and rates to match your city.</p>
        </div>
      </section>

      <section id="cad" className="scroll-mt-16 border-t border-line bg-paper-2/60">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-20 lg:grid-cols-[1fr_1.2fr]">
          <SectionHead
            kicker="CAD export"
            title="Take it further."
            text="Export any floor as a DXF drawing that opens in AutoCAD, LibreCAD, DraftSight or BricsCAD at true scale, so an architect can pick it up from there."
          />
          <ul className="grid gap-3 sm:grid-cols-2">
            {[
              { icon: Ruler, title: 'Exact dimensions', text: 'Feet-and-inches or millimetres, measured from the same geometry you see.' },
              { icon: Layers, title: 'Proper layers', text: 'Walls, doors, glazing, stairs, furniture, text and dimensions each on their own layer.' },
              { icon: FileDown, title: 'Drafting conventions', text: 'Walls cut at openings, door swings, glazing lines, stair arrows, dimension strings.' },
              { icon: Sparkles, title: 'Blueprint style', text: 'PNG or SVG in white-on-blue, or exactly as shown on screen.' },
            ].map((f) => (
              <li key={f.title} className="rounded-lg border border-line bg-card p-4">
                <f.icon className="h-4 w-4 text-accent-2" />
                <h3 className="mt-2 text-sm font-semibold">{f.title}</h3>
                <p className="mt-1 text-sm text-ink-2">{f.text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="border-t border-line">
        <div className="mx-auto max-w-6xl px-5 py-20">
          <div className="blueprint-grid flex flex-col items-start justify-between gap-6 rounded-xl border border-line bg-card px-8 py-12 md:flex-row md:items-center">
            <div>
              <h2 className="font-display text-4xl tracking-tight">Ready to start?</h2>
              <p className="mt-2 text-ink-2">A few quick questions, then the agents get to work.</p>
            </div>
            <div className="flex flex-wrap gap-3">
              <BuildButton />
              <BuilderButton />
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-8 text-sm text-ink-3">
          <p className="max-w-2xl">INDUS makes concept plans to discuss with an architect. Setbacks and bylaws vary by city; confirm with your local authority before building.</p>
          <span className="font-display text-lg text-ink-2">INDUS</span>
        </div>
      </footer>
    </main>
  );
}
