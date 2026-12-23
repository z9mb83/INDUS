import { createRecents } from '@/lib/recents';
import { planProgram } from '@/lib/venue/program';
import { VENUES, VenueBrief } from '@/lib/venue/types';
import { newId } from '../sessions';

const KEY = 'indus-venue'; // what is open now: the brief, and which saved venue it is
export const venues = createRecents<VenueBrief>({ key: 'indus:venues', max: 12, parse: (d) => VenueBrief.safeParse(d).data ?? null });

export function venueTitle(b: VenueBrief, seats: number): string {
  return `${VENUES[b.concept.venue].label} ${b.site.width}×${b.site.depth} ft · ${seats ? `${seats} seats` : 'no dining room'}`;
}

interface OpenVenue {
  id: string;
  brief: VenueBrief;
  planned: boolean;
}

export function saveOpenVenue(v: OpenVenue) {
  try {
    localStorage.setItem(KEY, JSON.stringify(v));
  } catch {
    /* private mode */
  }
}

export function loadOpenVenue(): OpenVenue | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<OpenVenue> | null;
    if (!s) return null;
    const brief = VenueBrief.safeParse(s.brief);
    return brief.success ? { id: s.id ?? newId(), brief: brief.data, planned: !!s.planned } : null;
  } catch {
    return null;
  }
}

/** A venue planned before the list existed joins it. */
export function adoptOldVenue() {
  const v = loadOpenVenue();
  if (!v?.planned || venues.load(v.id)) return;
  if (venues.save({ id: v.id, title: venueTitle(v.brief, planProgram(v.brief).seats), updatedAt: Date.now(), data: v.brief })) saveOpenVenue(v);
}
