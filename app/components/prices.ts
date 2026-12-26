import { useEffect, useState } from 'react';
import { DEFAULT_PRICES, readPrices, type Prices } from '@/lib/cost/estimate';

/** The person's finish, city and own building rates, kept in this browser for every home. */
const KEY = 'indus:prices';
export const PRICES_EVENT = 'indus-prices'; // they changed: in the cost panel, or by restoring a backup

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

/** The prices in use, kept up to date when a backup brings others. */
export function usePrices() {
  const [prices, setPrices] = useState<Prices>(DEFAULT_PRICES);
  useEffect(() => {
    const read = () => setPrices(savedPrices() ?? DEFAULT_PRICES);
    read();
    window.addEventListener(PRICES_EVENT, read);
    return () => window.removeEventListener(PRICES_EVENT, read);
  }, []);
  const change = (p: Prices) => {
    setPrices(p);
    // If saving fails, the rates still hold here until the page is closed.
    if (savePrices(p)) window.dispatchEvent(new Event(PRICES_EVENT));
  };
  return [prices, change] as const;
}
