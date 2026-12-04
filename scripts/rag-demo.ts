// npx tsx scripts/rag-demo.ts "question"
import { retrieve } from '../lib/rag/retrieve';

const q = process.argv.slice(2).join(' ') || 'how much room do I need to park my vehicle';
retrieve([q]).then(({ mode, citations }) => {
  console.log(mode);
  for (const c of citations) console.log(c.score, c.id);
});
