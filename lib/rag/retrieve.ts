import type { Citation } from '../schema';
import { tokenize } from './chunk';
import { cosine, embed } from './embed';
import indexJson from './index.json';

interface IndexedChunk {
  id: string;
  source: string;
  title: string;
  text: string;
  embedding: number[] | null;
}

const INDEX = indexJson as { model: string | null; chunks: IndexedChunk[] };

// ---- BM25 over the chunk texts (always available, no model needed) ----
// Section titles count twice: a query about "kitchen" should prefer the kitchen section.
const docs = INDEX.chunks.map((c) => {
  const section = c.title.split(' > ').pop() ?? c.title;
  return tokenize(`${c.title} ${section} ${c.text}`);
});
const avgLen = docs.reduce((s, d) => s + d.length, 0) / Math.max(docs.length, 1);
const df = new Map<string, number>();
for (const d of docs) for (const t of new Set(d)) df.set(t, (df.get(t) ?? 0) + 1);

function bm25(query: string): number[] {
  const q = tokenize(query);
  const N = docs.length;
  const k1 = 1.4;
  const b = 0.75;
  return docs.map((d) => {
    const tf = new Map<string, number>();
    for (const t of d) tf.set(t, (tf.get(t) ?? 0) + 1);
    let s = 0;
    for (const t of new Set(q)) {
      const f = tf.get(t);
      if (!f) continue;
      const idf = Math.log(1 + (N - (df.get(t) ?? 0) + 0.5) / ((df.get(t) ?? 0) + 0.5));
      s += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * d.length) / avgLen)));
    }
    return s;
  });
}

async function embedWithTimeout(text: string, ms: number): Promise<number[] | null> {
  try {
    const result = await Promise.race([
      embed([text]).then((v) => v[0]),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), ms)),
    ]);
    return result;
  } catch (e) {
    // Keyword search still works; log why embeddings failed so it shows in the host's logs.
    console.warn('[rag] embeddings unavailable, using keywords only:', (e as Error)?.stack ?? e);
    return null;
  }
}

export interface RetrieveResult {
  citations: Citation[];
  mode: 'hybrid' | 'bm25';
}

/**
 * Hybrid retrieval: BM25 keyword scores + embedding cosine similarity,
 * each normalised to 0..1 and averaged. Falls back to BM25 when embeddings
 * are disabled (RAG_MODE=bm25), missing from the index, or slow to load.
 */
export async function retrieve(queries: string[], k = 6): Promise<RetrieveResult> {
  const useEmbeddings = process.env.RAG_MODE !== 'bm25' && INDEX.model && INDEX.chunks[0]?.embedding;
  const combined = new Array(INDEX.chunks.length).fill(0);
  let mode: RetrieveResult['mode'] = 'bm25';
  for (const q of queries) {
    const kw = bm25(q);
    const maxKw = Math.max(...kw, 1e-9);
    let sem: number[] | null = null;
    if (useEmbeddings) {
      const qv = await embedWithTimeout(q, 20000);
      if (qv) {
        sem = INDEX.chunks.map((c) => cosine(qv, c.embedding!));
        mode = 'hybrid';
      }
    }
    // Both signals are min-max scaled per query so neither dominates; meaning gets a slightly larger share.
    const semMin = sem ? Math.min(...sem) : 0;
    const semMax = sem ? Math.max(...sem) : 1;
    const W = Number(process.env.RAG_SEM_WEIGHT ?? 0.6);
    INDEX.chunks.forEach((_, i) => {
      const k1 = kw[i] / maxKw;
      const s = sem ? (1 - W) * k1 + W * ((sem[i] - semMin) / Math.max(semMax - semMin, 1e-9)) : k1;
      combined[i] = Math.max(combined[i], s);
    });
  }
  const ranked = INDEX.chunks
    .map((c, i) => ({ c, s: combined[i] }))
    .filter((x) => x.s > 0.05)
    .sort((a, b) => b.s - a.s)
    .slice(0, k);
  return {
    mode,
    citations: ranked.map(({ c, s }) => ({ id: c.id, source: c.source, title: c.title, text: c.text, score: Math.round(s * 100) / 100 })),
  };
}
