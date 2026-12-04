import Link from 'next/link';
import { ArrowRight, BookOpen, Compass, MessagesSquare, Ruler, ShieldCheck, Sparkles } from 'lucide-react';

const steps = [
  { icon: MessagesSquare, title: 'Parse', text: 'An agent reads your request and pulls out plot, rooms, sizes, directions and wishes.' },
  { icon: BookOpen, title: 'Retrieve', text: 'RAG search over NBC room standards, setback bylaws and residential planning norms.' },
  { icon: Compass, title: 'Plan', text: 'Wishes become a room graph: required and forbidden neighbours, target zones, area weights.' },
  { icon: Ruler, title: 'Solve', text: 'A deterministic solver lays out 150 candidates inside the setbacks and keeps the best three.' },
  { icon: ShieldCheck, title: 'Review', text: 'Rule checks flag problems; a critic agent proposes fixes and the plan is re-solved.' },
  { icon: Sparkles, title: 'Explain', text: 'You get the plans, scores, the rules that were applied and a plain-English rationale.' },
];

const examples = [
  '30x40 east-facing 2BHK, kitchen in southeast, bigger lawn',
  '40x60 north-facing 3BHK with pooja room and study, attached bathrooms',
  '30x50 west-facing 4BHK duplex, parking separate from lawn',
];

export default function Home() {
  return (
    <main className="blueprint-grid min-h-screen">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <div className="flex items-center gap-2">
          <div className="grid h-8 w-8 place-items-center rounded-md bg-ink font-display text-lg text-paper">I</div>
          <span className="font-display text-xl tracking-tight">INDUS</span>
        </div>
        <Link href="/studio" className="rounded-full border border-ink/15 bg-card px-4 py-2 text-sm font-medium hover:border-ink/30">
          Open studio
        </Link>
      </header>

      <section className="mx-auto max-w-6xl px-5 pb-16 pt-10 md:pt-20">
        <p className="mb-4 text-xs font-semibold uppercase tracking-[0.18em] text-accent">Intelligent Native Design &amp; Urban Structuring</p>
        <h1 className="max-w-3xl font-display text-4xl leading-[1.05] tracking-tight md:text-6xl">
          Design your home by simply describing it.
        </h1>
        <p className="mt-5 max-w-2xl text-lg text-ink-2">
          Tell INDUS your plot and what you want. A team of AI agents checks building rules, lays out every room with doors, windows and furniture, reviews its own work and
          explains every choice. Built on free, open-source models.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Link
            href="/studio"
            className="inline-flex items-center gap-2 rounded-full bg-accent px-6 py-3 font-medium text-white shadow-sm hover:bg-accent-2"
          >
            Start designing <ArrowRight className="h-4 w-4" />
          </Link>
          <span className="text-sm text-ink-3">No sign-up. Plans are generated in your browser session.</span>
        </div>
        <div className="mt-8 flex flex-wrap gap-2">
          {examples.map((e) => (
            <Link
              key={e}
              href={`/studio?prompt=${encodeURIComponent(e)}`}
              className="rounded-full border border-line bg-card px-3 py-1.5 text-sm text-ink-2 hover:border-accent hover:text-accent"
            >
              “{e}”
            </Link>
          ))}
        </div>
      </section>

      <section className="border-t border-line bg-card/70">
        <div className="mx-auto max-w-6xl px-5 py-14">
          <h2 className="font-display text-2xl tracking-tight">How the agents work</h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {steps.map((s, i) => (
              <div key={s.title} className="rounded-xl border border-line bg-card p-5">
                <div className="flex items-center gap-3">
                  <span className="font-mono text-xs text-ink-3">0{i + 1}</span>
                  <s.icon className="h-4 w-4 text-accent" />
                  <h3 className="font-semibold">{s.title}</h3>
                </div>
                <p className="mt-2 text-sm text-ink-2">{s.text}</p>
              </div>
            ))}
          </div>
          <p className="mt-8 max-w-3xl text-sm text-ink-3">
            INDUS produces concept plans for discussion with an architect. Setbacks and bylaws vary by city; confirm with your local development
            authority before building.
          </p>
        </div>
      </section>
    </main>
  );
}
