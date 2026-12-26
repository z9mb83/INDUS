import { readPrices, type Prices } from '@/lib/cost/estimate';

/** The person's finish, city and own building rates, kept in this browser for every home. */
const KEY = 'indus:prices';
export const PRICES_EVENT = 'indus-prices'; // they changed other than in the panel: a backup was restored

/** Null when nothing has been chosen yet. */
export function savedPrices(): Prices | null {
  const raw = localStorage.getItem(KEY);
  return raw === null ? null : readPrices(raw);
}

export function savePrices(p: Prices): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
    return true;
  } catch {
    return false; // storage full or off
  }
}
