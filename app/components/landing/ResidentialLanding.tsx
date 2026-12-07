import Link from 'next/link';
import { ArrowRight, ArrowUpRight, BookOpen, Building2, Check, Compass, FileDown, Hammer, Layers, Sofa, Sparkles, Wand2 } from 'lucide-react';
import type { Layout } from '@/lib/schema';
import { HeroHome, RefineDemo } from '../LandingDemo';
import { Marquee, Odometer, Reveal } from './Motion';
import ModeToggle, { SwitchMode } from '../mode/ModeToggle';

const ROOMS = ['Master suite', 'Pooja room', 'Home office', 'Open kitchen', "Children's room", 'Car porch', 'Front lawn', 'Staircase that lines up', 'Utility and store'];

const FEATURES = [
  { icon: Compass, title: 'Fits your plot', text: 'Any plot size and road side. Rooms land in the directions you ask for, inside legal setbacks.' },
  { icon: BookOpen, title: 'Rules, cited', text: 'Room-size standards, setbacks and Vastu notes are looked up for each plan and listed.' },
  { icon: Sofa, title: 'Furnished to scale', text: 'Beds, sofas, kitchens, rugs and plants, so you can see how each room lives.' },
  { icon: Layers, title: 'Every floor', text: 'Ground plus up to three floors, with a stair that lines up between them.' },
  { icon: Wand2, title: 'Change it by asking', text: '“Move the kitchen east.” Only what you asked for changes; every version is kept.' },
  { icon: FileDown, title: 'Ready for your architect', text: 'A true-scale DXF for AutoCAD or LibreCAD, or an image to share with family.' },
];

function Label({ children }: { children: React.ReactNode }) {
  return (
    <p className="inline-flex items-center gap-2 rounded-full bg-accent-soft px-3 py-1 text-xs font-medium text-accent-2">
      <span className="h-1.5 w-1.5 rounded-full bg-accent" />
      {children}
    </p>
  );
}

/** The residential side: homes for families, in warm ivory and terracotta. */
export default function ResidentialLanding({ home, before, after, prompt, change }: { home: Layout; before: Layout; after: Layout; prompt: string; change: string }) {
  return (
    <main className="only-residential min-h-screen overflow-x-hidden bg-paper">
      <header className="sticky top-0 z-30 border-b border-line/70 bg-paper/80 backdrop-blur">
        <nav className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-6 py-3.5">
          <Link href="/" className="font-display text-2xl">
            INDUS<span className="text-accent">.</span>
          </Link>
          <div className="hidden items-center gap-8 text-sm text-ink-2 lg:flex">
            <a href="#features" className="hover:text-ink">What you get</a>
            <a href="#how" className="hover:text-ink">How it works</a>
            <a href="#home-drawings" className="hover:text-ink">Drawings</a>
          </div>
          <div className="flex items-center gap-3">
            <ModeToggle />
            <Link href="/studio?new=1" className="btn-lux hidden rounded-full px-4 py-2 text-sm font-medium sm:inline-flex">
              Design my home
            </Link>
          </div>
        </nav>
      </header>

      {/* ───────── Hero ───────── */}
      <section className="relative">
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute -right-40 -top-32 h-[520px] w-[520px] rounded-full bg-[radial-gradient(closest-side,rgba(224,138,95,0.35),transparent)]" />
          <div className="absolute -left-40 top-64 h-[480px] w-[480px] rounded-full bg-[radial-gradient(closest-side,rgba(95,127,99,0.22),transparent)]" />
        </div>
        <div className="relative mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)] items-center gap-14 px-6 pb-20 pt-14 lg:grid-cols-[1.05fr_1fr] lg:pt-20">
          <div>
            <Reveal>
              <Label>For families building a home</Label>
            </Reveal>
            <Reveal delay={100}>
              <h1 className="mt-6 font-display text-5xl leading-[1.02] md:text-7xl">
                Your home,
                <br />
                <em className="gold-text pr-1">drawn around your life.</em>
              </h1>
            </Reveal>
            <Reveal delay={200}>
              <p className="mt-6 max-w-xl text-lg leading-relaxed text-ink-2">
                Answer a few questions about your plot and your family. INDUS lays out every room, checks the rules, furnishes each floor and explains its choices, in under a
                minute.
              </p>
            </Reveal>
            <Reveal delay={300}>
              <div className="mt-9 flex flex-wrap gap-3">
                <Link href="/studio?new=1" className="btn-lux group inline-flex items-center gap-2 rounded-full px-7 py-3.5 font-medium">
                  <Hammer className="h-4 w-4" /> Design my home <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </Link>
                <a href="#refine" className="inline-flex items-center gap-2 rounded-full border border-ink/15 bg-card px-7 py-3.5 font-medium text-ink transition-colors hover:border-ink/40">
                  See it change a plan
                </a>
              </div>
            </Reveal>
            <Reveal delay={400}>
              <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-ink-2">
                {['Free, no sign-up', 'Furnished plans', 'Vastu-aware', 'CAD export'].map((t) => (
                  <li key={t} className="flex items-center gap-1.5">
                    <Check className="h-4 w-4 text-sage" /> {t}
                  </li>
                ))}
              </ul>
            </Reveal>
          </div>

          <Reveal delay={200} className="relative">
            <div className="relative rotate-[1.2deg] rounded-[1.75rem] border border-line bg-card p-4 shadow-[0_50px_100px_-40px_rgba(120,60,30,0.45)] transition-transform duration-500 hover:rotate-0">
              <HeroHome layout={home} prompt={prompt} />
            </div>
            <div className="absolute -left-6 top-16 hidden rounded-2xl border border-line bg-card/95 px-4 py-3 shadow-lg backdrop-blur md:block">
              <p className="text-[11px] text-ink-3">Your brief</p>
              <p className="font-display text-lg">3BHK · 40 × 60 ft</p>
            </div>
            <div className="absolute -right-4 bottom-20 hidden rounded-2xl border border-line bg-card/95 px-4 py-3 shadow-lg backdrop-blur md:block">
              <p className="text-[11px] text-ink-3">Plan score</p>
              <p className="font-display text-lg text-accent">{home.scores.overall} / 100</p>
            </div>
          </Reveal>
        </div>

        <div className="border-y border-line bg-card/60 py-5">
          <Marquee>
            {ROOMS.map((r) => (
              <span key={r} className="flex items-center gap-8 px-4 font-display text-2xl italic text-ink-2">
                {r}
                <span className="text-accent">✿</span>
              </span>
            ))}
          </Marquee>
        </div>
      </section>

      {/* ───────── Numbers ───────── */}
      <section className="mx-auto grid max-w-7xl grid-cols-2 gap-y-10 px-6 py-20 md:grid-cols-4">
        {[
          ['300', 'layouts tried for every plan'],
          ['100+', 'pieces of furniture, to scale'],
          ['4', 'floors per home'],
          ['₹0', 'to use, no sign-up'],
        ].map(([v, k], i) => (
          <Reveal key={k} delay={i * 100} className="text-center">
            <div className="font-display text-6xl text-ink">
              <Odometer value={v} />
            </div>
            <p className="mt-2 text-sm text-ink-3">{k}</p>
          </Reveal>
        ))}
      </section>

      {/* ───────── Features ───────── */}
      <section id="features" className="scroll-mt-20">
        <div className="mx-auto max-w-7xl px-6 pb-24">
          <Reveal className="max-w-2xl">
            <Label>What you get</Label>
            <h2 className="mt-5 font-display text-4xl leading-[1.05] md:text-5xl">
              A real plan, <em className="text-accent">not a sketch.</em>
            </h2>
            <p className="mt-4 text-lg text-ink-2">Every plan is solved geometry: rooms that fit, walls that line up and doors that open somewhere sensible.</p>
          </Reveal>
          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f, i) => (
              <Reveal key={f.title} delay={(i % 3) * 100}>
                <div className="group h-full rounded-3xl border border-line bg-card p-7 transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_30px_60px_-30px_rgba(120,60,30,0.35)]">
                  <span className="grid h-12 w-12 place-items-center rounded-2xl bg-accent-soft transition-colors group-hover:bg-accent">
                    <f.icon className="h-5 w-5 text-accent transition-colors group-hover:text-white" />
                  </span>
                  <h3 className="mt-6 font-display text-xl">{f.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink-2">{f.text}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ───────── Refine ───────── */}
      <section id="refine" className="scroll-mt-20 border-y border-line bg-paper-2/60">
        <div className="mx-auto max-w-7xl px-6 py-24">
          <Reveal>
            <RefineDemo before={before} after={after} change={change} />
          </Reveal>
        </div>
      </section>

      {/* ───────── How ───────── */}
      <section id="how" className="scroll-mt-20">
        <div className="mx-auto max-w-7xl px-6 py-24">
          <Reveal className="mx-auto max-w-2xl text-center">
            <Label>How it works</Label>
            <h2 className="mt-5 font-display text-4xl leading-[1.05] md:text-5xl">
              From a few answers <em className="text-accent">to a finished plan.</em>
            </h2>
          </Reveal>
          <ol className="relative mt-16 grid gap-10 md:grid-cols-4">
            <div aria-hidden className="absolute left-0 right-0 top-6 hidden border-t border-dashed border-accent/30 md:block" />
            {[
              ['Tell us about your plot', 'Size, road side, floors, bedrooms and extras like a pooja room, parking or lawn.'],
              ['Agents read your brief', 'One turns it into facts; another looks up room sizes, setbacks and Vastu notes.'],
              ['Watch the plan appear', 'Hundreds of layouts are tried live; the best three are kept and checked.'],
              ['Refine and download', 'Ask for changes in plain words, compare versions, then export.'],
            ].map(([t, d], i) => (
              <Reveal key={t} delay={i * 120} className="relative">
                <li className="list-none">
                  <span className="relative grid h-12 w-12 place-items-center rounded-full border border-accent/30 bg-card font-display text-lg text-accent shadow-sm">{i + 1}</span>
                  <h3 className="mt-5 font-display text-xl">{t}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink-2">{d}</p>
                </li>
              </Reveal>
            ))}
          </ol>
        </div>
      </section>

      {/* ───────── Drawings ───────── */}
      <section id="home-drawings" className="scroll-mt-20 border-t border-line bg-card">
        <div className="mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)] items-center gap-12 px-6 py-20 lg:grid-cols-[1fr_1.2fr]">
          <Reveal>
            <Label>Drawings</Label>
            <h2 className="mt-5 font-display text-4xl leading-[1.05]">Take it to your architect.</h2>
            <p className="mt-4 text-ink-2">Export any floor at true scale, so the conversation starts from a real plan.</p>
          </Reveal>
          <Reveal delay={120}>
            <ul className="grid gap-4 sm:grid-cols-2">
              {['DXF for AutoCAD, LibreCAD, DraftSight or BricsCAD', 'Feet-and-inches or millimetres', 'Walls, doors, furniture and text on their own layers', 'PNG or SVG to share with family'].map((t) => (
                <li key={t} className="flex items-start gap-3 rounded-2xl bg-paper p-4 text-sm text-ink-2">
                  <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                  {t}
                </li>
              ))}
            </ul>
          </Reveal>
        </div>
      </section>

      {/* ───────── Call ───────── */}
      <section className="mx-auto max-w-7xl px-6 py-24">
        <Reveal>
          <div className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-[#b04a26] via-[#c25f37] to-[#8e3a1d] px-8 py-16 text-center text-white md:px-16">
            <div aria-hidden className="pointer-events-none absolute -right-20 -top-20 h-80 w-80 rounded-full bg-white/10" />
            <div aria-hidden className="pointer-events-none absolute -bottom-24 -left-16 h-72 w-72 rounded-full bg-white/10" />
            <h2 className="relative mx-auto max-w-2xl font-display text-4xl leading-[1.05] md:text-6xl">Let&apos;s draw your home.</h2>
            <p className="relative mt-4 text-white/80">Free, no sign-up. Your plans stay in your browser.</p>
            <Link href="/studio?new=1" className="relative mt-9 inline-flex items-center gap-2 rounded-full bg-white px-8 py-3.5 font-medium text-[#8e3a1d] shadow-lg transition-transform hover:-translate-y-0.5">
              <Hammer className="h-4 w-4" /> Design my home
            </Link>
          </div>
        </Reveal>
      </section>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-8 text-sm text-ink-3">
          <span className="font-display text-xl text-ink">
            INDUS<span className="text-accent">.</span>
          </span>
          <SwitchMode to="commercial" className="inline-flex items-center gap-2 text-ink-2 hover:text-accent">
            <Building2 className="h-4 w-4" /> Planning a development? Switch to Commercial <ArrowUpRight className="h-3.5 w-3.5" />
          </SwitchMode>
          <p className="max-w-md text-xs">Concept plans to discuss with an architect. Setbacks and bylaws vary by city; confirm with your local authority before building.</p>
        </div>
      </footer>
    </main>
  );
}
