import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Clapperboard, Play } from 'lucide-react';
import type { Reel } from '../types';
import {
  extractYouTubeVideoId,
  resolveProductVideoUrl,
  shouldResolveDirectVideoUrl,
} from '../utils/videoEmbed';

interface LandingReelsShelfProps {
  authToken?: string;
  onSelectReel: (reelId: string) => void;
  onOpenAllReels: () => void;
}

interface ResolvedPreviewMedia {
  thumbnailUrl?: string;
  videoUrl?: string;
}

function formatViewsID(views: number): string {
  const n = Math.max(0, views || 0);
  if (n >= 1_000_000) {
    return `${(n / 1_000_000).toFixed(1).replace('.', ',')} jt x ditonton`;
  }
  if (n >= 1_000) {
    return `${(n >= 10_000 ? Math.round(n / 1_000).toString() : (n / 1_000).toFixed(1).replace('.', ','))} rb x ditonton`;
  }
  return `${n.toLocaleString('id-ID')} x ditonton`;
}

export const LandingReelsShelf: React.FC<LandingReelsShelfProps> = ({
  authToken = '',
  onSelectReel,
  onOpenAllReels,
}) => {
  const [reels, setReels] = useState<Reel[]>([]);
  const [loading, setLoading] = useState(true);
  const [resolvedMedia, setResolvedMedia] = useState<Record<string, ResolvedPreviewMedia>>({});
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const requestedPreviewIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const controller = new AbortController();
    const headers: Record<string, string> = {};
    if (authToken) headers.Authorization = `Bearer ${authToken}`;

    fetch('/api/reels', { headers, signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (controller.signal.aborted) return;
        const list: Reel[] = Array.isArray(json?.data) ? json.data : [];
        setReels(list.slice(0, 12));
      })
      .catch(() => {
        if (!controller.signal.aborted) setReels([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [authToken]);

  useEffect(() => {
    const candidates = reels
      .slice(0, 8)
      .filter(
        (r) =>
          !requestedPreviewIdsRef.current.has(r.id) &&
          !r.thumbnailUrl &&
          !extractYouTubeVideoId(r.videoUrl) &&
          shouldResolveDirectVideoUrl(r.videoUrl)
      );
    if (candidates.length === 0) return;

    candidates.forEach((r) => {
      requestedPreviewIdsRef.current.add(r.id);
      fetch(`/api/reels/resolve-video?url=${encodeURIComponent(r.videoUrl)}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((json) => {
          if (!json?.data) return;
          setResolvedMedia((prev) => ({
            ...prev,
            [r.id]: {
              thumbnailUrl: json.data.thumbnailUrl || undefined,
              videoUrl: json.data.kind === 'video' ? json.data.videoUrl : undefined,
            },
          }));
        })
        .catch(() => {});
    });
  }, [reels]);

  const updateScrollButtons = () => {
    const el = trackRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  };

  useEffect(() => {
    updateScrollButtons();
    window.addEventListener('resize', updateScrollButtons);
    return () => window.removeEventListener('resize', updateScrollButtons);
  }, [reels.length]);

  const handleScrollBy = (dir: -1 | 1) => {
    const el = trackRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(260, Math.round(el.clientWidth * 0.72)), behavior: 'smooth' });
  };

  if (loading || reels.length === 0) {
    return null;
  }

  return (
    <section
      aria-labelledby="landing-reels-heading"
      className="w-full bg-[#0F1117] text-white border-t border-white/10 py-10 sm:py-12"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header: Shorts / Watch Now style with brand accent + arrow controls + "Lihat semua" */}
        <div className="flex items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-[var(--brand-accent,#EA580C)] text-white flex items-center justify-center shrink-0 shadow-xs">
              <Clapperboard className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2
                  id="landing-reels-heading"
                  className="text-xl sm:text-2xl font-bold tracking-tight text-white"
                >
                  Reels
                </h2>
                <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full bg-white/10 text-[11px] font-medium text-slate-300">
                  Video Singkat
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {reels.length > 2 && (
              <div className="hidden sm:flex items-center gap-1.5 mr-1">
                <button
                  type="button"
                  onClick={() => handleScrollBy(-1)}
                  disabled={!canScrollLeft}
                  aria-label="Geser Reels ke kiri"
                  className="w-9 h-9 rounded-lg border border-white/15 bg-white/5 hover:bg-white/15 text-white flex items-center justify-center disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleScrollBy(1)}
                  disabled={!canScrollRight}
                  aria-label="Geser Reels ke kanan"
                  className="w-9 h-9 rounded-lg border border-white/15 bg-white/5 hover:bg-white/15 text-white flex items-center justify-center disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onOpenAllReels}
              className="min-h-[38px] px-4 py-1.5 rounded-full border border-white/20 bg-white/5 hover:bg-white/15 text-xs sm:text-sm font-semibold text-white transition-colors cursor-pointer"
            >
              Lihat semua
            </button>
          </div>
        </div>

        {/* Horizontal 9:16 YouTube-Shorts-Style Shelf */}
        <div
          ref={trackRef}
          onScroll={updateScrollButtons}
          className="flex gap-4 sm:gap-5 overflow-x-auto scrollbar-none snap-x snap-mandatory pb-2"
        >
          {reels.map((reel) => {
            const ytId = extractYouTubeVideoId(reel.videoUrl);
            const resolvedDirect = resolvedMedia[reel.id];
            const thumbSrc =
              reel.thumbnailUrl ||
              resolvedDirect?.thumbnailUrl ||
              (ytId ? `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg` : '');
            const baseParsed = resolveProductVideoUrl(reel.videoUrl);
            const previewVideoSrc =
              resolvedDirect?.videoUrl ||
              (baseParsed?.kind === 'video' ? baseParsed.embedUrl : '');
            const displayTitle = (reel.caption || reel.title || 'Reels').trim();

            return (
              <a
                key={reel.id}
                href={`/reels/${reel.id}`}
                onClick={(e) => {
                  if (!e.ctrlKey && !e.metaKey && !e.shiftKey) {
                    e.preventDefault();
                    onSelectReel(reel.id);
                  }
                }}
                className="group w-[46vw] sm:w-[205px] lg:w-[228px] shrink-0 snap-start block cursor-pointer"
              >
                <div className="relative aspect-[9/16] w-full rounded-2xl overflow-hidden bg-[#1A1D27] border border-white/10 group-hover:border-white/30 transition-all shadow-md">
                  {thumbSrc ? (
                    <img
                      src={thumbSrc}
                      alt={displayTitle}
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300 ease-out"
                    />
                  ) : previewVideoSrc ? (
                    <video
                      src={previewVideoSrc}
                      muted
                      playsInline
                      preload="metadata"
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300 ease-out"
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-[#1E2433] via-[#131722] to-[#0B0D14] flex items-center justify-center">
                      <Clapperboard className="w-8 h-8 text-white/30" />
                    </div>
                  )}

                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/20 pointer-events-none" />

                  <span
                    aria-hidden="true"
                    className="absolute top-2.5 right-2.5 w-8 h-8 rounded-full bg-black/55 backdrop-blur-xs text-white flex items-center justify-center group-hover:bg-[var(--brand-accent,#EA580C)] transition-colors"
                  >
                    <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                  </span>

                  {reel.category && reel.category.toLowerCase() !== 'umum' && (
                    <span className="absolute bottom-2.5 left-2.5 px-2 py-0.5 rounded-md bg-black/60 backdrop-blur-xs text-[10px] font-semibold text-white/95">
                      {reel.category}
                    </span>
                  )}
                </div>

                <h3 className="mt-2.5 text-sm font-semibold text-white leading-snug line-clamp-2 group-hover:underline">
                  {displayTitle}
                </h3>

                <p className="mt-1 text-xs text-slate-400 truncate">
                  {formatViewsID(reel.views)}
                  {reel.authorName ? ` • ${reel.authorName}` : ''}
                </p>
              </a>
            );
          })}
        </div>
      </div>
    </section>
  );
};
