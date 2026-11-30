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

export async function fetchLinkPreview(rawUrl: string): Promise<LinkPreviewResult> {
  const res = await fetch(
    `/api/ads/preview-link?url=${encodeURIComponent(rawUrl.trim())}`
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.success) {
    throw new Error(data?.error || 'Gagal mengambil foto pratinjau dari link');
  }
  return {
    imageUrl: typeof data.data?.imageUrl === 'string' ? data.data.imageUrl : '',
    title: typeof data.data?.title === 'string' ? data.data.title : '',
    description: typeof data.data?.description === 'string' ? data.data.description : '',
    url: typeof data.data?.url === 'string' ? data.data.url : rawUrl.trim(),
  };
}
