import { useState, useEffect, useCallback } from 'react';
import type { PaywallSettings } from '../types';

const READ_HISTORY_KEY = 'read_articles_history';

function loadReadHistory(): string[] {
  try {
    const raw = localStorage.getItem(READ_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const unique: string[] = [];
    for (const item of parsed) {
      if (typeof item === 'string' && item.trim() && !unique.includes(item.trim())) {
        unique.push(item.trim());
      }
    }
    return unique;
  } catch {
    return [];
  }
}

function saveReadHistory(slugs: string[]) {
  try {
    localStorage.setItem(READ_HISTORY_KEY, JSON.stringify(slugs));
  } catch {
    // ignore storage quota errors
  }
}

export function useReadingQuota(isAuthenticated: boolean) {
  const [readSlugs, setReadSlugs] = useState<string[]>(loadReadHistory);
  const [paywallSettings, setPaywallSettings] = useState<PaywallSettings>({
    enabled: true,
    freeLimit: 10,
  });
  const [settingsLoaded, setSettingsLoaded] = useState(false);

  const refreshPaywallSettings = useCallback(async (): Promise<PaywallSettings | null> => {
    try {
      const res = await fetch('/api/settings/paywall');
      if (!res.ok) return null;
      const json = await res.json();
      const next: PaywallSettings = {
        enabled: json.enabled ?? json.data?.enabled ?? true,
        freeLimit: Number.isFinite(Number(json.freeLimit ?? json.data?.freeLimit))
          ? Math.max(0, Number(json.freeLimit ?? json.data?.freeLimit))
          : 10,
      };
      setPaywallSettings(next);
      return next;
    } catch {
      return null;
    } finally {
      setSettingsLoaded(true);
    }
  }, []);

  useEffect(() => {
    refreshPaywallSettings();
    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        refreshPaywallSettings();
      }
    };
    window.addEventListener('focus', refreshPaywallSettings);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    return () => {
      window.removeEventListener('focus', refreshPaywallSettings);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [refreshPaywallSettings]);

  const isQuotaExceededForSlug = useCallback(
    (slug: string, overrideSettings?: PaywallSettings, currentHistory?: string[]): boolean => {
      if (isAuthenticated) return false;
      const settings = overrideSettings || paywallSettings;
      if (!settings.enabled) return false;
      if (settings.freeLimit <= 0) return true;
      const history = currentHistory || readSlugs;
      if (history.includes(slug)) return false;
      return history.length >= settings.freeLimit;
    },
    [isAuthenticated, paywallSettings, readSlugs]
  );

  const recordArticleRead = useCallback(
    (slug: string) => {
      if (!slug || isAuthenticated) return;
      if (!paywallSettings.enabled || paywallSettings.freeLimit <= 0) return;
      setReadSlugs((prev) => {
        if (prev.includes(slug)) return prev;
        if (prev.length >= paywallSettings.freeLimit) return prev;
        const next = [...prev, slug];
        saveReadHistory(next);
        return next;
      });
    },
    [isAuthenticated, paywallSettings.enabled, paywallSettings.freeLimit]
  );

  const usedCount = readSlugs.length;
  const freeLimit = paywallSettings.freeLimit;
  const remainingQuota = Math.max(0, freeLimit - usedCount);

  return {
    readSlugs,
    usedCount,
    freeLimit,
    remainingQuota,
    paywallEnabled: paywallSettings.enabled,
    paywallSettings,
    settingsLoaded,
    setPaywallSettings,
    refreshPaywallSettings,
    isQuotaExceededForSlug,
    recordArticleRead,
  };
}
