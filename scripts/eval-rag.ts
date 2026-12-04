// Retrieval quality check: npx tsx scripts/eval-rag.ts
// Runs labelled questions through BM25-only and hybrid retrieval and reports hit@1, hit@3 and MRR.
import { retrieve } from '../lib/rag/retrieve';

const CASES: [string, string][] = [
  ['minimum kitchen size', 'room-standards#kitchen'],
  ['how big should a bedroom be', 'room-standards#habitable-rooms'],
  ['toilet and bathroom minimum dimensions', 'room-standards#bathrooms-and-water-closets'],
  ['staircase tread and riser', 'room-standards#staircases'],
  ['how wide should doors be', 'room-standards#doors'],
  ['window area for daylight and fresh air', 'room-standards#light-and-ventilation'],
  ['corridor width', 'room-standards#passages-and-corridors'],
  ['setbacks for a small plot', 'site-bylaws#setbacks-for-small-plots'],
  ['space for parking two cars', 'site-bylaws#car-parking'],
  ['garden in front of the house', 'site-bylaws#lawn-and-garden'],
  ['what does east facing plot mean', 'site-bylaws#plot-orientation-terms'],
  ['how much of the plot can I build on', 'site-bylaws#ground-coverage-and-far'],
  ['which rooms should be next to each other', 'planning-norms#required-adjacencies'],
  ['kitchen should not touch the toilet', 'planning-norms#restricted-adjacencies'],
  ['guests should not see bedrooms from the entrance', 'planning-norms#privacy'],
  ['where to put the main door', 'planning-norms#entrance-and-living-room'],
  ['duplex house with stairs', 'planning-norms#multi-storey-homes'],
  ['tiny 20 by 30 site ideas', 'planning-norms#small-plot-strategies'],
  // Paraphrases with little word overlap: where embeddings should help.
  ['how tall should the rooms be', 'room-standards#ceiling-heights'],
  ['keep the afternoon sun out of the house', 'planning-norms#light-and-orientation-in-india'],
];

async function run(mode: 'bm25' | 'hybrid') {
  process.env.RAG_MODE = mode;
  let h1 = 0;
  let h3 = 0;
  let mrr = 0;
  const misses: string[] = [];
  const t0 = performance.now();
  let first = 0;
  for (const [q, want] of CASES) {
    const t = performance.now();
    const { citations, mode: used } = await retrieve([q], 6);
    if (!first) first = performance.now() - t;
    if (used !== mode) throw new Error(`asked for ${mode}, retrieval used ${used}`);
    const rank = citations.findIndex((c) => c.id === want);
    if (rank === 0) h1++;
    if (rank >= 0 && rank < 3) h3++;
    if (rank >= 0) mrr += 1 / (rank + 1);
    if (rank !== 0) misses.push(`   "${q}" -> got ${citations[0]?.id ?? 'nothing'}${rank > 0 ? ` (wanted at #${rank + 1})` : ' (wanted not in top 6)'}`);
  }
  const n = CASES.length;
  const total = performance.now() - t0;
  console.log(`${mode.padEnd(6)} hit@1 ${h1}/${n}  hit@3 ${h3}/${n}  MRR ${(mrr / n).toFixed(2)}  first query ${first.toFixed(0)} ms, rest avg ${((total - first) / (n - 1)).toFixed(0)} ms`);
  for (const m of misses) console.log(m);
}

run('bm25').then(() => run('hybrid'));
