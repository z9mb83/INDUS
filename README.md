# INDUS
### Intelligent Native Design & Urban Structuring System

Describe a home in plain English and INDUS draws it: walls, doors, windows, furniture, parking and lawn, with three variants to compare and a chat to refine them.

> "40x60 north-facing 3BHK with pooja room and study, attached bathrooms, 1 car parking"

The plan comes back as a drafted floor plan (solid walls, single and double swing doors, archways, windows, beds, sofas, dining table, kitchen platform, WC, shower, staircase, car), scored for placement, adjacency and access, room sizes and space use, with every rule check listed.

## How it works

```
prompt + plot form ─► /api/plan (streams each agent step)
                        │  LangGraph state machine (lib/agents/graph.ts)
  parse      LLM → structured requirements (zod). Dimensions, road side and floors
             written in the prompt are read by rules and always win.
  retrieve   RAG over knowledge/*.md (room standards, planning norms, site bylaws):
             BM25 + MiniLM embeddings, cited in the result
  plan       requirements → constraints: zoning relative to the road, room sizes,
             required / forbidden neighbours, setbacks, parking and lawn
  solve      deterministic solver: 300 candidates (guillotine slicing), doors,
             windows and furniture placed for each, best 3 distinct kept
  review     critic LLM suggests adjustments when the score is low (max 2 loops)
  explain    LLM writes a short rationale
```

The LLM never draws geometry; it only produces structured data. The solver guarantees rooms that do not overlap, fit inside the setbacks and can all be reached from the main door. Every LLM step has a rule-based fallback, so a plan is produced even with no model available.

Refinements ("make the lawn bigger", "move the kitchen to the north-west") edit the current constraints and re-solve instead of starting over. State lives in the browser; there is no database.

## Models (free only)

| Where | Provider | Setting |
|---|---|---|
| Production (Vercel) | [Groq](https://console.groq.com) free tier, Llama 3.3 70B | `LLM_PROVIDER=groq`, `GROQ_API_KEY` |
| Backup | [OpenRouter](https://openrouter.ai) free models (Gemma 4, with automatic fallbacks) | `LLM_PROVIDER=openrouter`, `OPENROUTER_API_KEY` |
| Local development | [Ollama](https://ollama.com), `qwen2.5:3b` or `qwen2.5:7b` | `LLM_PROVIDER=ollama` |

Embeddings for RAG run inside the app (transformers.js), so retrieval needs no external service.

## Run locally

Requires Node.js 20+.

```bash
npm install
cp .env.example .env.local      # pick a provider and add its key
npm run dev                     # http://localhost:3000
```

For Ollama: install it, run `ollama pull qwen2.5:3b`, and set `LLM_PROVIDER=ollama` in `.env.local`. On a CPU-only machine a plan takes 1–2 minutes; Groq takes a few seconds.

Other scripts:

| Command | What it does |
|---|---|
| `npm test` | Solver and retrieval tests (vitest) |
| `npm run typecheck` | TypeScript check |
| `npm run plan:cli -- "30x40 east facing 2BHK"` | Runs the full agent pipeline in the terminal |
| `npm run build:index` | Rebuilds `lib/rag/index.json` after editing `knowledge/*.md` |
| `npm run test:fuzz` | 300 random plots and requests; checks no overlaps, every room reachable, furniture inside walls |
| `npm run eval:rag` | Retrieval quality on 20 labelled questions (keyword vs hybrid) |
| `npm run eval:parse` | Live check of how well the configured LLM reads requests, alone and with rule guards |

## Deploy on Vercel

1. Create a free API key at [console.groq.com](https://console.groq.com).
2. Import this repository in Vercel (framework: Next.js, no build settings to change).
3. Add environment variables: `LLM_PROVIDER=groq` and `GROQ_API_KEY=<your key>`. Optionally `OPENROUTER_API_KEY` as a backup.
4. Deploy. `GET /api/health` reports which provider is active.

If the embedding model makes the function too large or slow on cold start, set `RAG_MODE=bm25` to use keyword retrieval only.

## Project layout

```
app/                 Next.js App Router: landing, /studio, /api/plan, /api/health
app/components/      PlanView (SVG drafting), symbols (doors, furniture, stairs), form, trace, review
lib/agents/          LangGraph graph, prompts, rule-based parser, normaliser
lib/llm/provider.ts  Groq / OpenRouter / Ollama switch, JSON extraction and validation
lib/rag/             chunking, embeddings, hybrid retrieval, prebuilt index
lib/solver/          constraints, slicing, site, doors, furniture, scoring, layout search
knowledge/           rule documents used for retrieval
docs/phase2/         material for later phases (Vastu)
```

Coordinates are in feet: x runs east, y runs south.

## Roadmap

- **Phase 1 (this build):** prompt-driven planning with realistic drafting, road-relative zoning, no Vastu.
- **Phase 2:** optional Vastu scoring (rules already drafted in `docs/phase2/vastu.md`).
- **Phase 3:** food outlets, restaurants and hotels, plus fitting out the builder's shops (plan in `docs/phase-3-hospitality-plan.md`).
- Later: non-rectangular rooms, 3D view, cost estimate.

## Limits

- Rooms are rectangles produced by slicing the building footprint; L-shaped rooms and courtyards are not supported yet.
- Groq's free tier has per-minute and daily rate limits, fine for a demo.
