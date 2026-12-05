export interface ResolvedProductVideo {
  kind: 'iframe' | 'video' | 'link';
  providerLabel: string;
  embedUrl: string;
  sourceUrl: string;
}

function parseYouTubeStartSeconds(rawT: string | null): number {
  if (!rawT) return 0;
  const trimmed = rawT.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  const match = trimmed.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/i);
  if (!match) return 0;
  const h = Number(match[1] || 0);
  const m = Number(match[2] || 0);
  const s = Number(match[3] || 0);
  return h * 3600 + m * 60 + s;
}

export function extractYouTubeVideoId(raw?: string | null): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return '';
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return '';
  }
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const path = parsed.pathname;
  let ytId = '';
  if (host === 'youtu.be') {
    ytId = path.split('/').filter(Boolean)[0] || '';
  } else if (
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'music.youtube.com' ||
    host === 'youtube-nocookie.com'
  ) {
    if (path === '/watch') {
      ytId = parsed.searchParams.get('v') || '';
    } else {
      const segs = path.split('/').filter(Boolean);
      if (
        segs.length >= 2 &&
        (segs[0] === 'embed' || segs[0] === 'shorts' || segs[0] === 'live' || segs[0] === 'v')
      ) {
        ytId = segs[1];
      }
    }
  }
  return /^[A-Za-z0-9_-]{6,20}$/.test(ytId) ? ytId : '';
}

export function resolveProductVideoUrl(raw?: string | null): ResolvedProductVideo | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('/api/uploads/')) {
    return {
      kind: 'video',
      providerLabel: 'Video Unggahan',
      embedUrl: trimmed,
      sourceUrl: trimmed,
    };
  }

  if (/^data:video\/(mp4|webm|ogg);base64,/i.test(trimmed)) {
    return {
      kind: 'video',
      providerLabel: 'Video Unggahan',
      embedUrl: trimmed,
      sourceUrl: '',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const path = parsed.pathname;

  // YouTube (youtube.com, m.youtube.com, youtu.be, youtube-nocookie.com)
  const ytId = extractYouTubeVideoId(trimmed);
  if (ytId) {
    const startSec = parseYouTubeStartSeconds(
      parsed.searchParams.get('t') || parsed.searchParams.get('start')
    );
    const qs = new URLSearchParams({
      rel: '0',
      modestbranding: '1',
      playsinline: '1',
      iv_load_policy: '3',
    });
    if (startSec > 0) qs.set('start', String(startSec));
    return {
      kind: 'iframe',
      providerLabel: 'YouTube',
      embedUrl: `https://www.youtube-nocookie.com/embed/${ytId}?${qs.toString()}`,
      sourceUrl: parsed.toString(),
    };
  }

  // Vimeo
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const segs = path.split('/').filter(Boolean);
    const vimeoId = segs.find((s) => /^\d{5,15}$/.test(s)) || '';
    if (vimeoId) {
      return {
        kind: 'iframe',
        providerLabel: 'Vimeo',
        embedUrl: `https://player.vimeo.com/video/${vimeoId}`,
        sourceUrl: parsed.toString(),
      };
    }
  }

  // TikTok
  if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) {
    const m = path.match(/\/video\/(\d{8,25})/);
    if (m?.[1]) {
      return {
        kind: 'iframe',
        providerLabel: 'TikTok',
        embedUrl: `https://www.tiktok.com/embed/v2/${m[1]}`,
        sourceUrl: parsed.toString(),
      };
    }
  }

  // Dailymotion
  if (host === 'dailymotion.com' || host === 'dai.ly') {
    const segs = path.split('/').filter(Boolean);
    const dmId =
      host === 'dai.ly' ? segs[0] || '' : segs[0] === 'video' ? segs[1] || '' : '';
    if (/^[A-Za-z0-9]{5,15}$/.test(dmId)) {
      return {
        kind: 'iframe',
        providerLabel: 'Dailymotion',
        embedUrl: `https://www.dailymotion.com/embed/video/${dmId}`,
        sourceUrl: parsed.toString(),
      };
    }
  }

  // Google Drive preview
  if (host === 'drive.google.com') {
    const m = path.match(/\/file\/d\/([A-Za-z0-9_-]{10,64})/);
    if (m?.[1]) {
      return {
        kind: 'iframe',
        providerLabel: 'Google Drive',
        embedUrl: `https://drive.google.com/file/d/${m[1]}/preview`,
        sourceUrl: parsed.toString(),
      };
    }
  }

  // Loom
  if (host === 'loom.com') {
    const m = path.match(/\/(?:share|embed)\/([A-Za-z0-9]{16,40})/);
    if (m?.[1]) {
      return {
        kind: 'iframe',
        providerLabel: 'Loom',
        embedUrl: `https://www.loom.com/embed/${m[1]}`,
        sourceUrl: parsed.toString(),
      };
    }
  }

  // Direct MP4 / WebM / OGG / M4V video file
  if (/\.(mp4|webm|ogg|m4v)(\?.*)?$/i.test(path)) {
    return {
      kind: 'video',
      providerLabel: 'Video Langsung',
      embedUrl: parsed.toString(),
      sourceUrl: parsed.toString(),
    };
  }

  // Generic external video link fallback
  return {
    kind: 'link',
    providerLabel: host,
    embedUrl: parsed.toString(),
    sourceUrl: parsed.toString(),
  };
}

export function shouldResolveDirectVideoUrl(raw?: string | null): boolean {
  const trimmed = (raw || '').trim();
  if (!trimmed || trimmed.startsWith('/api/uploads/') || trimmed.startsWith('data:')) {
    return false;
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return false;
  }
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  if (/\.(mp4|webm|ogg|m4v)(\?.*)?$/i.test(parsed.pathname)) {
    return false;
  }
  if (
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'youtu.be' ||
    host === 'youtube-nocookie.com' ||
    host === 'vimeo.com' ||
    host === 'player.vimeo.com' ||
    host === 'drive.google.com' ||
    host === 'loom.com'
  ) {
    return false;
  }
  return true;
}
