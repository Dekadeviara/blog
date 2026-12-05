import React, { useEffect, useState } from 'react';
import { ExternalLink, ShieldCheck } from 'lucide-react';
import type { AdBanner } from '../../types';
import { getTopInterestCategories } from '../../utils/interestTracker';

interface SidebarAdProps {
  category?: string;
  articleSlug?: string;
  excludeId?: string;
  ready?: boolean;
  onAdLoaded?: (adId: string | undefined) => void;
  className?: string;
}

export const SidebarAd: React.FC<SidebarAdProps> = ({
  category = '',
  articleSlug = '',
  excludeId,
  ready = true,
  onAdLoaded,
  className = '',
}) => {
  const [ad, setAd] = useState<AdBanner | null>(null);

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    const params = new URLSearchParams({
      placement: 'sidebar',
      inline: '1',
    });
    if (category) params.set('category', category);
    if (articleSlug) params.set('slug', articleSlug);
    if (excludeId) params.set('excludeId', excludeId);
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
  }, [category, articleSlug, excludeId, ready]);

  // Zero CLS: do not render an empty card when no sidebar ad is eligible
  if (!ad) return null;

  const trackClick = () => {
    const payload = JSON.stringify({
      placement: ad.placements?.[0] || 'sidebar',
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

  return (
    <div
      aria-label={`Sponsor Sidebar: ${ad.title}`}
      className={`rounded-2xl border border-[#EAECF0] bg-white overflow-hidden shadow-xs hover:shadow-md transition-all ${className}`}
    >
      <div className="px-3.5 py-2 bg-[#F9FAFB] border-b border-[#EAECF0] flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#667085]">
          <ShieldCheck className="w-3 h-3 text-[#101828]" />
          <span>Sponsored • Iklan Mitra</span>
        </span>
        {ad.sponsorName && (
          <span className="text-[10px] font-medium text-[#98A2B3] truncate max-w-[45%]">
            {ad.sponsorName}
          </span>
        )}
      </div>

      <a
        href={ad.targetUrl}
        target="_blank"
        rel="noopener noreferrer"
        onClick={trackClick}
        className="group block cursor-pointer"
      >
        <div className="aspect-[16/10] w-full bg-[#0C111D] overflow-hidden">
          <img
            src={ad.imageUrl}
            alt={ad.title}
            className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
          />
        </div>

        <div className="p-4 space-y-2.5">
          <h4 className="text-sm font-bold text-[#101828] group-hover:text-black leading-snug line-clamp-2">
            {ad.title}
          </h4>
          {ad.description && (
            <p className="text-xs text-[#667085] leading-relaxed line-clamp-2">
              {ad.description}
            </p>
          )}
          <div className="pt-1">
            <span className="w-full min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[var(--brand-accent)] group-hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold transition-colors">
              <span>{ad.ctaText || 'Kunjungi Penawaran'}</span>
              <ExternalLink className="w-3 h-3" />
            </span>
          </div>
        </div>
      </a>
    </div>
  );
};
