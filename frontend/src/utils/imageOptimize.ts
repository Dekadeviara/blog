export function optimizeImageUrl(rawUrl: string | undefined, targetWidth: number, quality = 75): string {
  const url = (rawUrl || '').trim();
  if (!url) return '';
  if (!url.includes('images.unsplash.com')) return url;
  try {
    const parsed = new URL(url);
    parsed.searchParams.set('auto', 'format');
    parsed.searchParams.set('fit', 'crop');
    parsed.searchParams.set('w', String(targetWidth));
    parsed.searchParams.set('q', String(quality));
    return parsed.toString();
  } catch {
    return url;
  }
}

export function buildImageSrcSet(
  rawUrl: string | undefined,
  widths: number[],
  quality = 75
): string | undefined {
  const url = (rawUrl || '').trim();
  if (!url || !url.includes('images.unsplash.com')) return undefined;
  return widths
    .map((w) => `${optimizeImageUrl(url, w, quality)} ${w}w`)
    .join(', ');
}
