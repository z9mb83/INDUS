import Link from 'next/link';
import { ArrowRight, BookOpen, Compass, FileDown, Layers, MessagesSquare, Ruler, ShieldCheck, Sparkles } from 'lucide-react';
import { parseHeuristic, refineHeuristic } from '@/lib/agents/heuristic';
import { applyAdjustments, requirementsToConstraints } from '@/lib/solver/constraints';
import { solve } from '@/lib/solver/layout';
import { HeroPlan, RefineDemo } from './components/LandingDemo';

const steps = [
  { icon: MessagesSquare, title: 'Read', text: 'An agent reads your request: plot size, facing, rooms, where you want them, lawn and parking. Hard facts are double-checked by rules.' },
  { icon: BookOpen, title: 'Look up rules', text: 'RAG search over room-size standards, setback bylaws and planning norms. Every rule used is cited in the result.' },
  { icon: Compass, title: 'Plan', text: 'Your wishes become a room graph: which rooms sit together, which stay apart, which part of the plot each one goes in.' },
  { icon: Ruler, title: 'Draw', text: 'A solver lays out 300 candidate houses inside the setbacks, with doors, windows and furniture, and keeps the best three.' },
  { icon: ShieldCheck, title: 'Review', text: 'Rule checks look for tight rooms, missing doors and bad neighbours. A review agent proposes fixes and the plan is redrawn.' },
  { icon: Sparkles, title: 'Explain', text: 'You get three variants with scores, the checks, the rules applied and a plain-English explanation.' },
];

const examples = [
  '30x40 east-facing 2BHK, kitchen in southeast, bigger lawn',
  '40x60 north-facing 3BHK with pooja room and study, attached bathrooms',
  '30x50 west-facing 4BHK duplex, parking separate from lawn',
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

export default function Home() {
  const { hero, before, after } = demoPlans();
  return (
    <main className="min-h-screen">
      <div className="blueprint-grid">
        <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
          <div className="flex items-center gap-2">
            <div className="grid h-8 w-8 place-items-center rounded-md bg-ink font-display text-lg text-paper">I</div>
            <span className="font-display text-xl tracking-tight">INDUS</span>
          </div>
          <Link href="/studio" className="rounded-full border border-ink/15 bg-card px-4 py-2 text-sm font-medium hover:border-ink/30">
            Open studio
          </Link>
        </header>

        <section className="mx-auto grid max-w-6xl items-center gap-10 px-5 pb-20 pt-8 md:pt-14 lg:grid-cols-[1.05fr_1fr]">
          <div>
            <p className="mb-4 text-xs font-semibold uppercase tracking-[0.18em] text-accent">Intelligent Native Design &amp; Urban Structuring</p>
            <h1 className="font-display text-4xl leading-[1.05] tracking-tight md:text-6xl">Describe your home. Get a drawn floor plan.</h1>
            <p className="mt-5 max-w-xl text-lg text-ink-2">
              Tell INDUS your plot and what you want. AI agents check building rules, lay out every room with real doors, windows and furniture, review their own work and
              explain each choice. Download it as a CAD drawing when you are done.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/studio" className="inline-flex items-center gap-2 rounded-full bg-accent px-6 py-3 font-medium text-white shadow-sm hover:bg-accent-2">
                Start designing <ArrowRight className="h-4 w-4" />
              </Link>
              <span className="text-sm text-ink-3">Free, no sign-up. Plans stay in your browser.</span>
            </div>
            <div className="mt-8">
              <p className="text-xs text-ink-3">Try one:</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {examples.map((e) => (
                  <Link key={e} href={`/studio?prompt=${encodeURIComponent(e)}`} className="rounded-full border border-line bg-card px-3 py-1.5 text-sm text-ink-2 hover:border-accent hover:text-accent">
                    {e}
                  </Link>
                ))}
              </div>
            </div>
          </div>
          <HeroPlan layout={hero} prompt={HERO_PROMPT} />
        </section>
      </div>

      <section className="border-t border-line bg-card/70">
        <div className="mx-auto max-w-6xl px-5 py-16">
          <RefineDemo before={before} after={after} change={DEMO_CHANGE} />
        </div>
      </section>

      <section className="border-t border-line">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-16 lg:grid-cols-[1fr_1.2fr]">
          <div>
            <h2 className="font-display text-3xl tracking-tight">Take it to CAD.</h2>
            <p className="mt-3 text-ink-2">
              Export any floor as a DXF drawing that opens in AutoCAD, LibreCAD, DraftSight or BricsCAD at true scale, so an architect can pick it up from there. Or save
              it as a blueprint image to share.
            </p>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2">
            {[
              { icon: Ruler, title: 'Exact dimensions', text: 'Feet-and-inches (architectural units) or millimetres, measured from the same geometry you see.' },
              { icon: Layers, title: 'Proper layers', text: 'Walls, doors, glazing, stairs, furniture, text and dimensions each on their own layer.' },
              { icon: FileDown, title: 'Drafting conventions', text: 'Walls cut at openings, door swings, window glazing lines, stair arrows, dimension strings.' },
              { icon: Sparkles, title: 'Blueprint style', text: 'PNG or SVG in white-on-blue, or exactly as shown on screen.' },
            ].map((f) => (
              <li key={f.title} className="rounded-xl border border-line bg-card p-4">
                <f.icon className="h-4 w-4 text-accent" />
                <h3 className="mt-2 text-sm font-semibold">{f.title}</h3>
                <p className="mt-1 text-sm text-ink-2">{f.text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="border-t border-line bg-card/70">
        <div className="mx-auto max-w-6xl px-5 py-16">
          <h2 className="font-display text-3xl tracking-tight">How the agents work</h2>
          <p className="mt-2 max-w-2xl text-ink-2">A LangGraph pipeline on free, open-source models. The language model never draws geometry; it only decides, and the solver guarantees a buildable result.</p>
          <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {steps.map((s, i) => (
              <li key={s.title} className="rounded-xl border border-line bg-card p-5">
                <div className="flex items-center gap-3">
                  <span className="font-mono text-xs text-ink-3">0{i + 1}</span>
                  <s.icon className="h-4 w-4 text-accent" />
                  <h3 className="font-semibold">{s.title}</h3>
                </div>
                <p className="mt-2 text-sm text-ink-2">{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-8 text-sm text-ink-3">
          <p>INDUS makes concept plans to discuss with an architect. Setbacks and bylaws vary by city; confirm with your local authority before building.</p>
          <Link href="/studio" className="font-medium text-accent hover:text-accent-2">
            Open the studio →
          </Link>
        </div>
      </footer>
    </main>
  );
}
