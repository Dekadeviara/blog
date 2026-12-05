import React, { useEffect, useState } from 'react';
import { BadgeCheck, ArrowRight } from 'lucide-react';
import type { AdBanner } from '../../types';
import { getTopInterestCategories } from '../../utils/interestTracker';

interface InArticleAdProps {
  category?: string;
  articleSlug?: string;
  onAdLoaded?: (adId: string | undefined) => void;
  className?: string;
}

export const InArticleAd: React.FC<InArticleAdProps> = ({
  category = '',
  articleSlug = '',
  onAdLoaded,
  className = '',
}) => {
  const [ad, setAd] = useState<AdBanner | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({
      placement: 'in-article',
      inline: '1',
    });
    if (category) params.set('category', category);
    if (articleSlug) params.set('slug', articleSlug);
    const interests = getTopInterestCategories(3);
    if (interests.length > 0) params.set('interestCategories', interests.join(','));

    fetch(`/api/ads/serve?${params.toString()}`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((json) => {
        const picked: AdBanner | null = json.data || null;
        setAd(picked);
        onAdLoaded?.(picked?.id);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setAd(null);
        onAdLoaded?.(undefined);
      });

    return () => controller.abort();
  }, [category, articleSlug]);

  // Zero Layout Shift (CLS): render nothing when no eligible sponsor ad exists
  if (!ad) return null;

  const trackClick = () => {
    const payload = JSON.stringify({
      placement: ad.placements?.[0] || 'in-article',
      articleSlug,
      pagePath: typeof window !== 'undefined' ? window.location.pathname : '/',
    });
    const url = `/api/ads/${encodeURIComponent(ad.id)}/click`;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
        const blob = new Blob([payload], { type: 'application/json' });
        if (navigator.sendBeacon(url, blob)) return;
      }
    } catch {
      // fallback to keepalive fetch
    }
    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true,
    }).catch(() => {});
  };

  const sponsorLabel = ad.sponsorName?.trim() || 'Mitra Sponsor';

  return (
    <aside
      aria-label={`Iklan Sponsor: ${ad.title}`}
      className={`my-7 sm:my-9 rounded-2xl border border-[#EAECF0] bg-gradient-to-br from-[#F9FAFB] to-white overflow-hidden shadow-xs hover:shadow-md transition-all ${className}`}
    >
      <div className="px-4 py-2 border-b border-[#EAECF0] bg-white/80 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#475467]">
          <BadgeCheck className="w-3.5 h-3.5 text-[#101828]" />
          <span>Rekomendasi Mitra • Sponsored</span>
        </span>
        <span className="text-[11px] font-medium text-[#667085] truncate max-w-[45%]">
          {sponsorLabel}
        </span>
      </div>

      <a
        href={ad.targetUrl}
        target="_blank"
        rel="noopener noreferrer"
        onClick={trackClick}
        className="group flex flex-col sm:flex-row items-stretch cursor-pointer"
      >
        <div className="sm:w-56 md:w-64 aspect-[16/9] sm:aspect-auto sm:min-h-[148px] bg-[#0C111D] overflow-hidden shrink-0">
          <img
            src={ad.imageUrl}
            alt={ad.title}
            className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
          />
        </div>

        <div className="flex-1 min-w-0 p-4 sm:p-5 flex flex-col justify-between gap-3">
          <div className="space-y-1.5">
            <h4 className="text-sm sm:text-base font-bold text-[#101828] group-hover:text-black leading-snug line-clamp-2">
              {ad.title}
            </h4>
            {ad.description && (
              <p className="text-xs sm:text-[13px] text-[#475467] leading-relaxed line-clamp-2">
                {ad.description}
              </p>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-[11px] font-mono text-[#98A2B3] truncate">
              {ad.targetUrl.replace(/^https?:\/\//, '').replace(/\/$/, '')}
            </span>
            <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--brand-accent)] group-hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold shrink-0 transition-colors">
              <span>{ad.ctaText || 'Kunjungi Penawaran'}</span>
              <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
            </span>
          </div>
        </div>
      </a>
    </aside>
  );
};
