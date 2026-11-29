import type { SponsorAd } from '../types';

export interface SavedSponsorAdItem {
  id: string;
  orderId: string;
  secretToken: string;
  sponsorName: string;
  title: string;
  packageName: string;
  status?: string;
  paymentStatus?: string;
  savedAt: string;
}

const STORAGE_KEY = 'insight_sponsor_ads_history_v1';
const MAX_ITEMS = 12;

export function readSponsorHistory(): SavedSponsorAdItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedSponsorAdItem =>
        Boolean(item && (item.secretToken || item.orderId) && item.title)
    );
  } catch {
    return [];
  }
}

export function saveSponsorHistoryItem(ad: SponsorAd): SavedSponsorAdItem[] {
  if (typeof window === 'undefined' || (!ad.secretToken && !ad.orderId)) {
    return [];
  }
  const existing = readSponsorHistory();
  const entry: SavedSponsorAdItem = {
    id: ad.id,
    orderId: ad.orderId,
    secretToken: ad.secretToken,
    sponsorName: ad.sponsorName,
    title: ad.title,
    packageName: ad.packageName,
    status: ad.status,
    paymentStatus: ad.paymentStatus,
    savedAt: new Date().toISOString(),
  };

  const filtered = existing.filter(
    (item) =>
      item.id !== ad.id &&
      item.orderId !== ad.orderId &&
      item.secretToken !== ad.secretToken
  );
  const next = [entry, ...filtered].slice(0, MAX_ITEMS);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota restrictions
  }
  return next;
}

export function removeSponsorHistoryItem(orderIdOrToken: string): SavedSponsorAdItem[] {
  if (typeof window === 'undefined') return [];
  const next = readSponsorHistory().filter(
    (item) => item.orderId !== orderIdOrToken && item.secretToken !== orderIdOrToken
  );
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}
