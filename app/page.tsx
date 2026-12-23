import { parseHeuristic, refineHeuristic } from '@/lib/agents/heuristic';
import { applyAdjustments, requirementsToConstraints } from '@/lib/solver/constraints';
import { solve } from '@/lib/solver/layout';
import { solveProject } from '@/lib/project/massing';
import { DEFAULT_AMENITIES, DEFAULT_FLATS, DEFAULT_MONEY, DEFAULT_SHOPS, GENERIC_INDIA } from '@/lib/project/regs';
import { planVenue } from '@/lib/venue/furnish';
import { defaultBrief } from '@/lib/venue/types';
import ResidentialLanding from './components/landing/ResidentialLanding';
import CommercialLanding from './components/landing/CommercialLanding';
import HospitalityLanding from './components/landing/HospitalityLanding';

const HERO_PROMPT = '40x60 north-facing 3BHK with pooja room and study, 1 car parking';
const DEMO_PROMPT = '30x50 east-facing 2BHK, small lawn, 1 car parking';
const DEMO_CHANGE = 'Make the lawn bigger';

/** Real solver output, computed once at build time (no LLM needed for the demos). */
function demo() {
  const base = { plot: { width: 30, depth: 40, roadSide: 'E' as const, floors: 1 }, vastu: 'off' as const };
  const [home] = solve(requirementsToConstraints(parseHeuristic(HERO_PROMPT, base)));
  const before = requirementsToConstraints(parseHeuristic(DEMO_PROMPT, base));
  const after = applyAdjustments(before, refineHeuristic(DEMO_CHANGE));
  const [project] = solveProject({
    land: { width: 150, depth: 135, roads: [{ side: 'N', width: 18 }] },
    flats: DEFAULT_FLATS,
    amenities: DEFAULT_AMENITIES,
    parking: 'stilt+basement',
    rules: GENERIC_INDIA,
    money: DEFAULT_MONEY,
    suites: { perTower: 2, carpet: 4000, bhk: 4, premiumPct: 20 },
    shops: { ...DEFAULT_SHOPS, on: true },
  });
  const { layout, furnished } = planVenue(defaultBrief('casual_dining'));
  return { venue: { layout, furnished }, home, before: solve(before)[0], after: solve(after)[0], project };
}

/**
 * All three landing pages are rendered; the Residential / Commercial / Hospitality toggle shows one of them
 * (through <html data-mode>), so switching is instant and the page stays static.
 */
export default function Page() {
  const { venue, home, before, after, project } = demo();
  return (
    <>
      <ResidentialLanding home={home} before={before} after={after} prompt={HERO_PROMPT} change={DEMO_CHANGE} />
      <CommercialLanding project={project} />
      <HospitalityLanding venue={venue} />
    </>
  );
}
