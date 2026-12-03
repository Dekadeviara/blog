export const COOKIE_SESSION_MARKER = '__cookie__';

let fetchInstalled = false;

/**
 * Installs a lightweight fetch wrapper for same-origin `/api/` requests so:
 * 1. HttpOnly cookies are always sent (`credentials: 'same-origin'`).
 * 2. The non-secret COOKIE_SESSION_MARKER is stripped from Authorization headers
 *    so session JWTs never live in JS memory or localStorage.
 */
export function installCookieAuthFetch(): void {
  if (typeof window === 'undefined' || fetchInstalled) return;
  fetchInstalled = true;

  const origFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const isSameOriginAPI =
      urlStr.startsWith('/api/') ||
      urlStr === '/api' ||
      urlStr.startsWith(`${window.location.origin}/api/`);

    if (!isSameOriginAPI) {
      return origFetch(input, init);
    }

    const nextInit: RequestInit = {
      ...init,
      credentials: init?.credentials || 'same-origin',
    };

    if (init?.headers) {
      const hdrs = new Headers(init.headers);
      const authVal = hdrs.get('Authorization');
      if (authVal && authVal.trim() === `Bearer ${COOKIE_SESSION_MARKER}`) {
        hdrs.delete('Authorization');
      }
      nextInit.headers = hdrs;
    }

    return origFetch(input, nextInit);
  };
}

export function sanitizeExternalLinkURL(raw?: string): string {
  const s = (raw || '').trim();
  if (!s) return '';
  if (s.startsWith('/') && !s.startsWith('//')) return s;
  try {
    const parsed = new URL(s, window.location.origin);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return '';
  }
  return '';
}

export function sanitizeImageURL(raw?: string): string {
  const s = (raw || '').trim();
  if (!s) return '';
  if (s.startsWith('/') && !s.startsWith('//')) return s;
  const lower = s.toLowerCase();
  if (
    lower.startsWith('data:image/png;base64,') ||
    lower.startsWith('data:image/jpeg;base64,') ||
    lower.startsWith('data:image/jpg;base64,') ||
    lower.startsWith('data:image/webp;base64,') ||
    lower.startsWith('data:image/gif;base64,')
  ) {
    return s;
  }
  return sanitizeExternalLinkURL(s);
}
