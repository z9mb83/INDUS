import { describe, expect, it } from 'vitest';
import { retrieve } from './retrieve';

describe('retrieve', () => {
  it('finds the kitchen size rule by keywords (BM25)', async () => {
    process.env.RAG_MODE = 'bm25';
    const { citations, mode } = await retrieve(['minimum kitchen size and width']);
    expect(mode).toBe('bm25');
    expect(citations[0].id).toBe('room-standards#kitchen');
  });

  it('hybrid search finds semantically related rules', async () => {
    process.env.RAG_MODE = 'hybrid';
    const { citations, mode } = await retrieve(['how much room do I need to park my vehicle']);
    expect(mode).toBe('hybrid');
    expect(citations.map((c) => c.id)).toContain('site-bylaws#car-parking');
  }, 60000);
});
