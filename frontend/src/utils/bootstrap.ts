import type {
  AdBanner,
  Article,
  Category,
  HeroBannerSettings,
  PaywallSettings,
  Reel,
  SiteCMSConfig,
} from '../types';

export interface PublicBootstrapPayload {
  cms?: SiteCMSConfig;
  articles?: Article[];
  categories?: Category[];
  heroSettings?: HeroBannerSettings;
  ads?: AdBanner[];
  hasActiveCampaigns?: boolean;
  paywall?: PaywallSettings;
  reels?: Reel[];
}

declare global {
  interface Window {
    __adtBootstrapPromise?: Promise<PublicBootstrapPayload | null>;
  }
}

let cachedPromise: Promise<PublicBootstrapPayload | null> | null = null;

function hasStoredUserSession(): boolean {
  try {
    return Boolean(localStorage.getItem('polindra_auth_user'));
  } catch {
    return false;
  }
}

export function startBootstrapPrefetch(): Promise<PublicBootstrapPayload | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (cachedPromise) return cachedPromise;
  if (window.__adtBootstrapPromise) {
    cachedPromise = window.__adtBootstrapPromise;
    return cachedPromise;
  }

  const path = window.location.pathname;
  if (path.startsWith('/admin') || path.startsWith('/super-admin')) {
    return Promise.resolve(null);
  }

  const endpoint = hasStoredUserSession() ? '/api/bootstrap?auth=1' : '/api/bootstrap';
  cachedPromise = fetch(endpoint, { credentials: 'same-origin' })
    .then((res) => (res.ok ? res.json() : null))
    .then((json) => (json && json.success ? (json as PublicBootstrapPayload) : null))
    .catch(() => null);

  return cachedPromise;
}

export function consumeBootstrapPrefetch(): Promise<PublicBootstrapPayload | null> {
  if (!cachedPromise) {
    return startBootstrapPrefetch();
  }
  const p = cachedPromise;
  cachedPromise = null;
  return p;
}
