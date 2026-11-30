import type { User } from '../types';

export interface SavedAccount {
  id: string;
  name: string;
  email: string;
  avatar?: string;
  role?: User['role'];
  lastUsedAt: number;
}

const SAVED_ACCOUNTS_KEY = 'polindra_saved_accounts';
const MAX_SAVED_ACCOUNTS = 5;

export function getSavedAccounts(): SavedAccount[] {
  try {
    const raw = localStorage.getItem(SAVED_ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is SavedAccount =>
          Boolean(item && typeof item.email === 'string' && item.email.trim() !== '')
      )
      .sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0));
  } catch {
    return [];
  }
}

export function upsertSavedAccount(user: Pick<User, 'id' | 'name' | 'email' | 'avatar' | 'role'>): SavedAccount[] {
  const email = (user.email || '').trim().toLowerCase();
  if (!email) return getSavedAccounts();

  const existing = getSavedAccounts().filter((acc) => acc.email.toLowerCase() !== email);
  const next: SavedAccount[] = [
    {
      id: user.id,
      name: user.name || email.split('@')[0],
      email: user.email.trim(),
      avatar: user.avatar || '',
      role: user.role,
      lastUsedAt: Date.now(),
    },
    ...existing,
  ].slice(0, MAX_SAVED_ACCOUNTS);

  try {
    localStorage.setItem(SAVED_ACCOUNTS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

export function removeSavedAccount(email: string): SavedAccount[] {
  const target = (email || '').trim().toLowerCase();
  const next = getSavedAccounts().filter((acc) => acc.email.toLowerCase() !== target);
  try {
    localStorage.setItem(SAVED_ACCOUNTS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}
