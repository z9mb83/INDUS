// Builds lib/rag/index.json from knowledge/*.md: chunks + embeddings.
// Run after editing the knowledge base: npm run build:index
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chunkMarkdown } from '../lib/rag/chunk';
import { EMBED_MODEL, embed } from '../lib/rag/embed';

async function main() {
  const dir = path.join(process.cwd(), 'knowledge');
  const chunks = readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .sort()
    .flatMap((f) => chunkMarkdown(f, readFileSync(path.join(dir, f), 'utf8')));
  let vectors: number[][] | null = null;
  try {
    vectors = await embed(chunks.map((c) => `${c.title}. ${c.text}`));
  } catch (e) {
    console.warn(`Embedding failed, writing a BM25-only index: ${(e as Error).message}`);
  }
  const index = {
    model: vectors ? EMBED_MODEL : null,
    builtAt: new Date().toISOString(),
    chunks: chunks.map((c, i) => ({ ...c, embedding: vectors ? vectors[i].map((v) => Math.round(v * 1e4) / 1e4) : null })),
  };
  writeFileSync(path.join(process.cwd(), 'lib/rag/index.json'), JSON.stringify(index));
  console.log(`Indexed ${chunks.length} chunks from ${dir}${vectors ? ` with ${EMBED_MODEL}` : ' (no embeddings)'}`);
}

main();
