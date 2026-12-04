/**
 * Sentence embeddings computed inside the app with transformers.js
 * (all-MiniLM-L6-v2, 384 dims, ~23 MB quantised). No external API needed.
 * The model downloads on first use into a cache dir (/tmp on Vercel).
 */
export const EMBED_MODEL = 'Xenova/all-MiniLM-L6-v2';

type Extractor = (texts: string[], opts: { pooling: 'mean'; normalize: boolean }) => Promise<{ tolist(): number[][] }>;

let extractorPromise: Promise<Extractor> | null = null;

async function getExtractor(): Promise<Extractor> {
  if (!extractorPromise) {
    extractorPromise = (async () => {
      const t = await import('@huggingface/transformers');
      t.env.cacheDir = process.env.VERCEL ? '/tmp/hf-cache' : `${process.cwd()}/.cache/hf`;
      t.env.allowLocalModels = false;
      const pipe = await t.pipeline('feature-extraction', EMBED_MODEL, { dtype: 'q8' });
      return pipe as unknown as Extractor;
    })().catch((e) => {
      extractorPromise = null;
      throw e;
    });
  }
  return extractorPromise;
}

export async function embed(texts: string[]): Promise<number[][]> {
  const extractor = await getExtractor();
  const out = await extractor(texts, { pooling: 'mean', normalize: true });
  return out.tolist();
}

export function cosine(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s; // vectors are normalised
}
