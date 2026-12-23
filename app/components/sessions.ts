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
  createdAt: number;
  updatedAt: number;
  form: FormState;
  messages: ChatMessage[];
  versions: Version[];
  current: number; // index into versions
}

const KEY = 'indus:sessions';
export const MAX_SESSIONS = 6;
const MAX_VERSIONS = 10;

function readAll(): Session[] {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Session[]) : [];
  } catch {
    return [];
  }
}

/** Save, newest first. If the browser runs out of space, drop the oldest plans, then the oldest versions. */
export function saveSession(s: Session) {
  let all = [{ ...s, versions: s.versions.slice(-MAX_VERSIONS), current: Math.min(s.current, MAX_VERSIONS - 1) }, ...readAll().filter((x) => x.id !== s.id)].slice(0, MAX_SESSIONS);
  for (let tries = 0; tries < 12; tries++) {
    try {
      localStorage.setItem(KEY, JSON.stringify(all));
      return;
    } catch {
      if (all.length > 1) all = all.slice(0, -1);
      else if (all[0].versions.length > 1) {
        const v = all[0].versions.slice(1);
        all = [{ ...all[0], versions: v, current: Math.max(0, all[0].current - 1) }];
      } else return;
    }
  }
}

export function loadSession(id: string): Session | undefined {
  return readAll().find((s) => s.id === id);
}

export function latestSession(): Session | undefined {
  return readAll()[0];
}

export function listSessions(): Pick<Session, 'id' | 'title' | 'updatedAt' | 'form'>[] {
  return readAll().map(({ id, title, updatedAt, form }) => ({ id, title, updatedAt, form }));
}

export function deleteSession(id: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify(readAll().filter((s) => s.id !== id)));
  } catch {
    /* ignore */
  }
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
