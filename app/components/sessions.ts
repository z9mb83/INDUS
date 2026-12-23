import { createRecents } from '@/lib/recents';
import type { Setup } from './SetupWizard';
import type { Citation, Constraints, Layout, Requirements } from '@/lib/schema';
import type { FormState } from './PlotForm';

/** One generated or refined state of a plan. */
export interface Version {
  prompt: string;
  at: number;
  requirements: Requirements;
  constraints: Constraints;
  layouts: Layout[];
  citations: Citation[];
  explanation: string;
}

export interface ChatMessage {
  role: 'user' | 'agent' | 'error' | 'note';
  text: string;
  /** The brief a plan was generated from (not a refinement); it can be edited to regenerate. */
  brief?: boolean;
  /** Setup answers the brief was made from, so editing reopens them. */
  setup?: Setup;
}

/** A plan the user is working on: its versions (for undo) and the chat that produced them. */
export interface Session {
  id: string;
  title: string;
  name?: string; // the user's own name for it
  createdAt: number;
  updatedAt: number;
  form: FormState;
  messages: ChatMessage[];
  versions: Version[];
  current: number; // index into versions
}

const MAX_VERSIONS = 10;
type HomeData = Omit<Session, 'id' | 'title' | 'name' | 'updatedAt'>;

/** Saved homes are stored flat, as they were before the other studios had a list. */
export const homes = createRecents<HomeData>({
  key: 'indus:sessions',
  max: 20,
  parse: (d) => {
    const s = d as HomeData | null;
    return s?.form && Array.isArray(s.messages) && Array.isArray(s.versions) && s.versions.length ? s : null;
  },
  shrink: (s) => (s.versions.length < 2 ? null : s.current > 0 ? { ...s, versions: s.versions.slice(1), current: s.current - 1 } : { ...s, versions: s.versions.slice(0, -1) }),
  pack: ({ data, ...x }) => ({ ...x, ...data }),
  unpack: (raw) => {
    const { id, title, name, updatedAt, ...data } = raw as Session;
    return { id, title, name, updatedAt, data };
  },
});

export function saveSession({ id, title, updatedAt, ...s }: Omit<Session, 'name'>) {
  const cut = Math.max(0, s.versions.length - MAX_VERSIONS);
  homes.save({ id, title, updatedAt, data: { ...s, versions: s.versions.slice(cut), current: Math.max(0, s.current - cut) } });
}

export function loadSession(id: string): Session | undefined {
  const x = homes.load(id);
  if (!x) return undefined;
  const { data, ...row } = x;
  return { ...row, ...data };
}

export function latestSession(): Session | undefined {
  const first = homes.list()[0];
  return first && loadSession(first.id);
}

export function newId(): string {
  return Math.random().toString(36).slice(2, 10);
}

export function titleFor(prompt: string): string {
  const t = prompt.trim().replace(/\s+/g, ' ');
  return t.length > 60 ? `${t.slice(0, 57)}…` : t;
}

export function timeAgo(ts: number): string {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(ts).toLocaleDateString();
}
