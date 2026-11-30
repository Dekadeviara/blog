export interface LinkPreviewResult {
  imageUrl: string;
  title: string;
  description: string;
  url: string;
}

export function isValidHttpUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      parsed.hostname.includes('.')
    );
  } catch {
    return false;
  }
}

async function fetchMicrolinkFallback(rawUrl: string): Promise<LinkPreviewResult> {
  const res = await fetch(
    `https://api.microlink.io/?url=${encodeURIComponent(rawUrl.trim())}`
  );
  const json = await res.json().catch(() => null);
  if (!res.ok || json?.status !== 'success' || !json?.data) {
    throw new Error('Gagal mengambil foto pratinjau dari link tujuan');
  }
  const img =
    (typeof json.data.image?.url === 'string' && json.data.image.url) ||
    (typeof json.data.logo?.url === 'string' && json.data.logo.url) ||
    '';
  return {
    imageUrl: img,
    title: typeof json.data.title === 'string' ? json.data.title : '',
    description: typeof json.data.description === 'string' ? json.data.description : '',
    url: typeof json.data.url === 'string' ? json.data.url : rawUrl.trim(),
  };
}

export async function fetchLinkPreview(rawUrl: string): Promise<LinkPreviewResult> {
  try {
    const res = await fetch(
      `/api/ads/preview-link?url=${encodeURIComponent(rawUrl.trim())}`
    );
    const data = await res.json().catch(() => null);
    if (res.ok && data?.success && data?.data) {
      const imageUrl = typeof data.data.imageUrl === 'string' ? data.data.imageUrl : '';
      if (imageUrl) {
        return {
          imageUrl,
          title: typeof data.data.title === 'string' ? data.data.title : '',
          description: typeof data.data.description === 'string' ? data.data.description : '',
          url: typeof data.data.url === 'string' ? data.data.url : rawUrl.trim(),
        };
      }
    }
  } catch {
    // Fallback to client-side microlink lookup below
  }

  return fetchMicrolinkFallback(rawUrl);
}
