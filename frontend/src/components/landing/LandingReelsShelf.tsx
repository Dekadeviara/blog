import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Clapperboard, Play } from 'lucide-react';
import type { Reel } from '../../types';
import {
  extractYouTubeVideoId,
  resolveProductVideoUrl,
  shouldResolveDirectVideoUrl,
} from '../../utils/videoEmbed';

interface LandingReelsShelfProps {
  authToken?: string;
  initialReels?: Reel[] | null;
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
  initialReels,
  onSelectReel,
  onOpenAllReels,
}) => {
  const [reels, setReels] = useState<Reel[]>(() =>
    Array.isArray(initialReels) ? initialReels.slice(0, 12) : []
  );
  const [loading, setLoading] = useState(() => initialReels === undefined || initialReels === null);
  const [resolvedMedia, setResolvedMedia] = useState<Record<string, ResolvedPreviewMedia>>({});
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [sectionInView, setSectionInView] = useState(
    () => typeof IntersectionObserver === 'undefined'
  );
  const sectionRef = useRef<HTMLElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const requestedPreviewIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (sectionInView || loading) return;
    const el = sectionRef.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setSectionInView(true);
      return;
    }
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setSectionInView(true);
          obs.disconnect();
        }
      },
      { threshold: 0.05, rootMargin: '80px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [sectionInView, loading, reels.length]);

  useEffect(() => {
    if (initialReels === null) {
      setLoading(true);
      return;
    }
    if (Array.isArray(initialReels)) {
      setReels(initialReels.slice(0, 12));
      setLoading(false);
      return;
    }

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
  }, [authToken, initialReels]);

  useEffect(() => {
    if (!sectionInView) return;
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
  }, [reels, sectionInView]);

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
      ref={sectionRef}
      aria-labelledby="landing-reels-heading"
      className="cv-auto-sm w-full bg-[#FFFFFF] text-[#101828] border-t border-[#EAECF0] py-10 sm:py-12"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header: matches LandingCategoryShowcase section style */}
        <div className="flex items-center justify-between gap-4 mb-5 sm:mb-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              aria-hidden="true"
              className="w-2.5 h-2.5 rounded-[2px] bg-[var(--brand-accent,#EA580C)] shrink-0"
            />
            <h2
              id="landing-reels-heading"
              className="text-xl sm:text-[26px] font-bold tracking-tight text-[#101828]"
            >
              Reels
            </h2>
            <span className="hidden sm:inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#F2F4F7] border border-[#EAECF0] text-[11px] font-medium text-[#475467]">
              Video Singkat
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {reels.length > 2 && (
              <div className="hidden sm:flex items-center gap-1.5 mr-1">
                <button
                  type="button"
                  onClick={() => handleScrollBy(-1)}
                  disabled={!canScrollLeft}
                  aria-label="Geser Reels ke kiri"
                  className="w-9 h-9 rounded-lg border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-[#344054] flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleScrollBy(1)}
                  disabled={!canScrollRight}
                  aria-label="Geser Reels ke kanan"
                  className="w-9 h-9 rounded-lg border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-[#344054] flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onOpenAllReels}
              className="min-h-[38px] px-4 py-1.5 rounded-lg border border-[#E4E7EC] hover:border-[var(--brand-accent,#EA580C)] bg-white hover:bg-[#F9FAFB] text-xs sm:text-sm font-semibold text-[var(--brand-accent-hover,#C2410C)] transition-colors cursor-pointer"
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
                <div className="relative aspect-[9/16] w-full rounded-2xl overflow-hidden bg-[#F2F4F7] border border-[#EAECF0] group-hover:border-[#D0D5DD] transition-all shadow-xs group-hover:shadow-md">
                  {thumbSrc ? (
                    <img
                      src={thumbSrc}
                      alt={displayTitle}
                      width={228}
                      height={405}
                      loading="lazy"
                      decoding="async"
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
                    <div className="w-full h-full bg-gradient-to-br from-[#F2F4F7] via-[#E4E7EC] to-[#D0D5DD] flex items-center justify-center">
                      <Clapperboard className="w-8 h-8 text-[#98A2B3]" />
                    </div>
                  )}

                  <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-black/15 pointer-events-none" />

                  <span
                    aria-hidden="true"
                    className="absolute top-2.5 right-2.5 w-8 h-8 rounded-full bg-black/55 backdrop-blur-xs text-white flex items-center justify-center group-hover:bg-[var(--brand-accent,#EA580C)] transition-colors"
                  >
                    <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                  </span>

                  {reel.category && reel.category.toLowerCase() !== 'umum' && (
                    <span className="absolute bottom-2.5 left-2.5 px-2 py-0.5 rounded-md bg-white/90 backdrop-blur-xs text-[10px] font-semibold text-[#101828]">
                      {reel.category}
                    </span>
                  )}
                </div>

                <h3 className="mt-2.5 text-sm sm:text-[15px] font-bold text-[#101828] leading-snug line-clamp-2 group-hover:underline">
                  {displayTitle}
                </h3>

                <p className="mt-1 text-xs text-[#667085] truncate">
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
