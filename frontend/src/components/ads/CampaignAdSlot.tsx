import React, { useEffect, useRef, useState } from 'react';
import type { AdServedCampaign } from '../../types';

interface CampaignAdSlotProps {
  placementKey: string;
  articleSlug?: string;
  skipIfEmpty?: boolean;
  className?: string;
}

function safeAdHref(raw: string): string {
  const s = (raw || '').trim();
  if (!s) return '#';
  try {
    const u = new URL(s);
    if (u.protocol === 'http:' || u.protocol === 'https:') {
      return u.toString();
    }
  } catch {
    // ignore invalid URL
  }
  return '#';
}

export const CampaignAdSlot: React.FC<CampaignAdSlotProps> = ({
  placementKey,
  articleSlug = '',
  skipIfEmpty = false,
  className = '',
}) => {
  const [ad, setAd] = useState<AdServedCampaign | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const impressionSentRef = useRef(false);

  useEffect(() => {
    if (skipIfEmpty) {
      setAd(null);
      return;
    }
    let active = true;
    impressionSentRef.current = false;
    fetch(
      `/api/ads/campaigns/serve?placement=${encodeURIComponent(placementKey)}&slug=${encodeURIComponent(articleSlug)}`
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active) return;
        const list: AdServedCampaign[] = Array.isArray(json?.data) ? json.data : [];
        if (list.length === 0) {
          setAd(null);
          return;
        }
        const pick = list[Math.floor(Math.random() * list.length)];
        setAd(pick);
      })
      .catch(() => {
        if (active) setAd(null);
      });
    return () => {
      active = false;
    };
  }, [placementKey, articleSlug, skipIfEmpty]);

  // Viewability check: >= 50% visible for >= 1s in an active browser tab
  useEffect(() => {
    if (!ad || impressionSentRef.current) return;
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;

    let timer: number | null = null;
    let isIntersecting50 = false;

    const tryStartTimer = () => {
      if (impressionSentRef.current) return;
      if (isIntersecting50 && document.visibilityState === 'visible') {
        if (timer === null) {
          timer = window.setTimeout(() => {
            if (!impressionSentRef.current && isIntersecting50 && document.visibilityState === 'visible') {
              impressionSentRef.current = true;
              void fetch(`/api/ads/campaigns/${encodeURIComponent(ad.campaignId)}/track`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  eventType: 'impression',
                  impressionToken: ad.impressionToken,
                }),
              }).catch(() => {});
            }
          }, 1000);
        }
      } else if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        isIntersecting50 = Boolean(entry && entry.isIntersecting && entry.intersectionRatio >= 0.5);
        tryStartTimer();
      },
      { threshold: [0.5] }
    );
    observer.observe(el);

    const onVisibility = () => tryStartTimer();
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [ad]);

  if (!ad) return null;

  const href = safeAdHref(ad.targetUrl);
  const isWideLeaderboard = ad.width >= 600;

  return (
    <div ref={containerRef} className={`flex flex-col items-center ${className || 'my-5'}`}>
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => {
          void fetch(`/api/ads/campaigns/${encodeURIComponent(ad.campaignId)}/track`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ eventType: 'click' }),
            keepalive: true,
          }).catch(() => {});
        }}
        style={isWideLeaderboard ? undefined : { maxWidth: ad.width }}
        className={`relative block overflow-hidden border border-[#EAECF0] bg-white shadow-xs hover:shadow-md transition-shadow ${
          isWideLeaderboard ? 'w-full rounded-xl' : 'rounded-xl'
        }`}
      >
        <span className="absolute top-1.5 right-1.5 z-10 px-1.5 py-0.5 rounded bg-black/55 backdrop-blur-xs text-[9px] font-semibold uppercase tracking-wider text-white">
          Iklan
        </span>
        <img
          src={ad.imageUrl}
          alt={ad.campaignName}
          width={ad.width}
          height={ad.height}
          style={
            isWideLeaderboard
              ? { maxHeight: Math.max(96, ad.height) }
              : { width: ad.width, height: ad.height }
          }
          className={
            isWideLeaderboard
              ? 'w-full h-[76px] sm:h-[100px] md:h-[120px] object-cover block'
              : 'max-w-full object-contain block'
          }
        />
      </a>
    </div>
  );
};
