import type { Citation } from '@/lib/schema';
import { M2_PER_ACRE, type ProjectInput, type ProjectLayout } from '@/lib/project/types';
import { createRecents } from '@/lib/recents';
import { newId } from '../sessions';
import type { ProjectSetup } from './ProjectWizard';

export interface PVersion {
  prompt: string;
  at: number;
  input: ProjectInput;
  layouts: ProjectLayout[];
  citations: Citation[];
  explanation: string;
}
export interface Msg {
  role: 'user' | 'agent' | 'error';
  text: string;
  brief?: boolean;
}
export interface SavedProject {
  setup: ProjectSetup;
  versions: PVersion[];
  current: number;
  messages: Msg[];
}

export const PROJECT_KEY = 'indus:project'; // what is open now: a saved project's id, or a setup not planned yet
export const projects = createRecents<SavedProject>({
  key: 'indus:projects',
  max: 6,
  parse: (d) => {
    const s = d as SavedProject | null;
    return s?.setup && Array.isArray(s.messages) && Array.isArray(s.versions) && s.versions.length ? s : null;
  },
  // Drop the oldest undo step, but never the version on screen.
  shrink: (s) => (s.versions.length < 2 ? null : s.current > 0 ? { ...s, versions: s.versions.slice(1), current: s.current - 1 } : { ...s, versions: s.versions.slice(0, -1) }),
});

export function projectTitle(v: PVersion): string {
  const l = v.layouts[0];
  const acres = (v.input.land.width * v.input.land.depth) / M2_PER_ACRE;
  return `${l.areas.totalFlats.toLocaleString('en-IN')} flats · ${l.towers.length} tower${l.towers.length === 1 ? '' : 's'} · ${acres.toFixed(2)} acres`;
}

type Slot = (Partial<SavedProject> & { openId?: string }) | null;
const slot = (): Slot => JSON.parse(localStorage.getItem(PROJECT_KEY) ?? 'null');

/** A project saved before the list existed is moved into it, so nothing overwrites it. */
export function adoptOldProject() {
  try {
    const raw = localStorage.getItem(PROJECT_KEY);
    const s = slot();
    if (!raw || !s?.setup || !s.versions?.length) return;
    const v = s.versions[Math.min(s.current ?? 0, s.versions.length - 1)];
    const id = newId();
    localStorage.removeItem(PROJECT_KEY); // make room before writing the copy
    const ok = projects.save({ id, title: projectTitle(v), updatedAt: v.at, data: s as SavedProject });
    localStorage.setItem(PROJECT_KEY, ok ? JSON.stringify({ openId: id }) : raw);
  } catch {
    /* unreadable or private mode */
  }
}

/** What to open: the last project, a setup not planned yet, or nothing. */
export function loadProject(fresh: boolean): { id: string; name?: string; saved: SavedProject } | { setup: ProjectSetup } | null {
  adoptOldProject();
  if (fresh) return null;
  try {
    const s = slot();
    const saved = s?.openId ? projects.load(s.openId) : null;
    if (saved) return { id: saved.id, name: saved.name, saved: saved.data };
    return s?.setup && !s.openId ? { setup: s.setup } : null;
  } catch {
    return null;
  }
}
