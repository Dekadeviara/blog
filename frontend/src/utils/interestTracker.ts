const INTEREST_STORAGE_KEY = 'adt_reader_interests_v1';

type InterestScoreMap = Record<string, number>;

export function getInterestMap(): InterestScoreMap {
  try {
    const raw = localStorage.getItem(INTEREST_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function getTopInterestCategories(limit = 3): string[] {
  const map = getInterestMap();
  return Object.entries(map)
    .filter(([, score]) => typeof score === 'number' && score > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([cat]) => cat);
}

export function recordCategoryInterest(
  category: string,
  weight = 1,
  options?: { authToken?: string; visitorId?: string }
): void {
  const cat = (category || '').trim();
  if (!cat) return;

  try {
    const map = getInterestMap();
    map[cat] = (map[cat] || 0) + Math.max(1, weight);
    localStorage.setItem(INTEREST_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (options?.authToken) headers.Authorization = `Bearer ${options.authToken}`;
  if (options?.visitorId) headers['X-Visitor-Id'] = options.visitorId;

  void fetch('/api/interests/track', {
    method: 'POST',
    headers,
    body: JSON.stringify({ category: cat, weight: Math.max(1, weight) }),
  }).catch(() => {});
}

export async function syncInterestsFromServer(authToken?: string): Promise<void> {
  if (!authToken) return;
  try {
    const res = await fetch('/api/interests/me', {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (!res.ok) return;
    const json = await res.json();
    const top: string[] = Array.isArray(json?.topCategories) ? json.topCategories : [];
    if (top.length === 0) return;
    const map = getInterestMap();
    top.forEach((cat, idx) => {
      const serverMin = (top.length - idx) * 2;
      if ((map[cat] || 0) < serverMin) {
        map[cat] = serverMin;
      }
    });
    localStorage.setItem(INTEREST_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore network errors
  }
}
