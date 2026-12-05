import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, X } from 'lucide-react';
import { parseFrequencyMinutes, type AdBanner, type AdPlacement } from '../../types';

const DISMISS_STORAGE_PREFIX = 'polindra_ad_dismissed_';

function normalizeCssUnit(raw: string | undefined, fallback: string): string {
  const s = (raw || '').trim();
  if (!s) return fallback;
  if (/^\d+(\.\d+)?$/.test(s)) return `${s}px`;
  return s;
}

function safeExternalAdUrl(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '#';
  try {
    const u = new URL(trimmed);
    if (u.protocol === 'http:' || u.protocol === 'https:') {
      return u.toString();
    }
  } catch {
    // invalid URL
  }
  return '#';
}

export function trackAdEvent(
  adId: string,
  eventType: 'impression' | 'click' | 'close',
  placement: AdPlacement,
  articleSlug = ''
) {
  const payload = JSON.stringify({
    eventType,
    placement,
    articleSlug,
    pagePath: typeof window !== 'undefined' ? window.location.pathname : '/',
  });
  const url = `/api/ads/${encodeURIComponent(adId)}/track`;

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([payload], { type: 'application/json' });
      if (navigator.sendBeacon(url, blob)) {
        return;
      }
    }
  } catch {
    // fallback to fetch keepalive
  }

  fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: payload,
    keepalive: true,
  }).catch(() => {
    // ignore background tracking error
  });
}

export function matchesAdArticleTarget(
  ad: AdBanner,
  category?: string,
  articleSlug?: string
): boolean {
  const slugs = ad.targetArticleSlugs || [];
  if (slugs.length > 0) {
    if (!articleSlug || !slugs.includes(articleSlug)) return false;
  }
  if (ad.targetCategory) {
    if (!category || ad.targetCategory !== category) return false;
  }
  return true;
}

export function pickAdForSlot(
  ads: AdBanner[],
  placement: AdPlacement,
  category?: string,
  inlineOnly = false,
  articleSlug?: string,
  excludeIds?: string[]
): AdBanner | undefined {
  const excludedSet = excludeIds && excludeIds.length > 0 ? new Set(excludeIds) : null;
  const now = Date.now();
  const candidates = ads.filter((ad) => {
    if (excludedSet?.has(ad.id)) return false;
    if (!ad.isActive) return false;
    if (ad.startDate && new Date(ad.startDate).getTime() > now) return false;
    if (ad.endDate && new Date(ad.endDate).getTime() < now) return false;
    if (ad.maxImpressions && ad.maxImpressions > 0 && ad.impressions >= ad.maxImpressions) {
      return false;
    }
    if (inlineOnly && ad.useCustomPosition) return false;
    if (!ad.placements.includes(placement)) return false;
    if (placement.startsWith('article_')) {
      return matchesAdArticleTarget(ad, category, articleSlug);
    }
    if (ad.targetCategory && category && ad.targetCategory !== category) return false;
    return true;
  });
  if (candidates.length <= 1) return candidates[0];
  const totalWeight = candidates.reduce((sum, a) => sum + Math.max(1, a.weight || 1), 0);
  let r = Math.floor(Math.random() * totalWeight) + 1;
  for (const ad of candidates) {
    r -= Math.max(1, ad.weight || 1);
    if (r <= 0) return ad;
  }
  return candidates[0];
}

function getDismissRemainingMs(ad: AdBanner): number {
  if (typeof window === 'undefined') return 0;
  const key = `${DISMISS_STORAGE_PREFIX}${ad.id}`;

  if (ad.frequency === 'always') {
    return 0;
  }
  if (ad.frequency === 'once_per_session') {
    return window.sessionStorage.getItem(key) === '1' ? Number.POSITIVE_INFINITY : 0;
  }
  if (ad.frequency === 'once_per_day') {
    const raw = window.localStorage.getItem(key);
    if (!raw) return 0;
    const ts = Number(raw);
    if (!Number.isFinite(ts)) return 0;
    const rem = 24 * 60 * 60 * 1000 - (Date.now() - ts);
    return rem > 0 ? rem : 0;
  }

  const mins = parseFrequencyMinutes(ad.frequency);
  if (mins !== null) {
    const raw = window.localStorage.getItem(key);
    if (!raw) return 0;
    const ts = Number(raw);
    if (!Number.isFinite(ts)) return 0;
    const rem = mins * 60 * 1000 - (Date.now() - ts);
    return rem > 0 ? rem : 0;
  }
  return 0;
}

function markDismissedByFrequency(ad: AdBanner) {
  if (typeof window === 'undefined') return;
  const key = `${DISMISS_STORAGE_PREFIX}${ad.id}`;
  if (ad.frequency === 'once_per_session') {
    window.sessionStorage.setItem(key, '1');
  } else if (ad.frequency === 'once_per_day' || parseFrequencyMinutes(ad.frequency) !== null) {
    window.localStorage.setItem(key, String(Date.now()));
  }
}

interface FloatingOverlayProps {
  ad?: AdBanner;
  placement: AdPlacement;
  articleSlug?: string;
  isPopupMode: boolean;
  onVisibilityChange?: (visible: boolean) => void;
}

const FloatingAdOverlay: React.FC<FloatingOverlayProps> = ({
  ad,
  placement,
  articleSlug = '',
  isPopupMode,
  onVisibilityChange,
}) => {
  const [visible, setVisible] = useState(false);
  const [recheckTick, setRecheckTick] = useState(0);
  const trackedRef = useRef<string>('');
  const repeatTimerRef = useRef<number | null>(null);
  const onVisibilityChangeRef = useRef(onVisibilityChange);
  onVisibilityChangeRef.current = onVisibilityChange;

  useEffect(() => {
    onVisibilityChangeRef.current?.(Boolean(ad && visible && isPopupMode));
    return () => {
      onVisibilityChangeRef.current?.(false);
    };
  }, [ad, visible, isPopupMode]);

  const scheduleRepeatWakeup = (delayMs: number) => {
    if (repeatTimerRef.current !== null) {
      window.clearTimeout(repeatTimerRef.current);
      repeatTimerRef.current = null;
    }
    if (Number.isFinite(delayMs) && delayMs > 0 && delayMs <= 24 * 60 * 60 * 1000) {
      repeatTimerRef.current = window.setTimeout(() => {
        trackedRef.current = '';
        setRecheckTick((t) => t + 1);
      }, delayMs);
    }
  };

  useEffect(() => {
    return () => {
      if (repeatTimerRef.current !== null) {
        window.clearTimeout(repeatTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!ad) {
      setVisible(false);
      return;
    }
    const remMs = getDismissRemainingMs(ad);
    if (remMs > 0) {
      setVisible(false);
      scheduleRepeatWakeup(remMs);
      return;
    }
    const showAd = () => {
      setVisible(true);
      const key = `${ad.id}|${placement}|${articleSlug}|${recheckTick}`;
      if (trackedRef.current !== key) {
        trackedRef.current = key;
        trackAdEvent(ad.id, 'impression', placement, articleSlug);
      }
    };
    if (isPopupMode || placement.startsWith('landing_')) {
      let fired = false;
      const cleanup = () => {
        window.clearTimeout(delayTimer);
        window.removeEventListener('scroll', onScroll);
        window.removeEventListener('pointerdown', onInteract);
        window.removeEventListener('keydown', onInteract);
      };
      const triggerPopup = () => {
        if (fired) return;
        fired = true;
        cleanup();
        showAd();
      };
      const onScroll = () => {
        if (window.scrollY > 40) triggerPopup();
      };
      const onInteract = () => triggerPopup();
      const delayTimer = window.setTimeout(triggerPopup, 7500);
      window.addEventListener('scroll', onScroll, { passive: true });
      window.addEventListener('pointerdown', onInteract, { passive: true, once: true });
      window.addEventListener('keydown', onInteract, { passive: true, once: true });
      return cleanup;
    }
    showAd();
  }, [ad?.id, ad?.frequency, placement, articleSlug, recheckTick, isPopupMode]);

  useEffect(() => {
    if (!visible || !ad) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        markDismissedByFrequency(ad);
        const mins = parseFrequencyMinutes(ad.frequency);
        if (mins !== null) scheduleRepeatWakeup(mins * 60 * 1000);
        trackAdEvent(ad.id, 'close', placement, articleSlug);
        setVisible(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible, ad, placement, articleSlug]);

  if (!visible || !ad) return null;

  const showBackdrop = isPopupMode && ad.popupBackdrop !== false;

  const startMinuteCooldownIfConfigured = () => {
    const mins = parseFrequencyMinutes(ad.frequency);
    if (mins !== null) {
      scheduleRepeatWakeup(mins * 60 * 1000);
    }
  };

  const safeUrl = safeExternalAdUrl(ad.targetUrl);

  const handleClose = () => {
    markDismissedByFrequency(ad);
    startMinuteCooldownIfConfigured();
    if (ad.openOnClose && safeUrl !== '#') {
      trackAdEvent(ad.id, 'click', placement, articleSlug);
      window.open(safeUrl, '_blank', 'noopener,noreferrer');
    } else {
      trackAdEvent(ad.id, 'close', placement, articleSlug);
    }
    setVisible(false);
  };

  const handleAdClick = () => {
    markDismissedByFrequency(ad);
    startMinuteCooldownIfConfigured();
    trackAdEvent(ad.id, 'click', placement, articleSlug);
    setVisible(false);
  };

  const isAutoHeight = !ad.desktopHeight || ad.desktopHeight === 'auto';
  const useFreePos = isPopupMode ? Boolean(ad.useCustomPosition) : true;
  const cx = Math.min(100, Math.max(0, ad.canvasX ?? 50));
  const cy = Math.min(100, Math.max(0, ad.canvasY ?? 50));

  const desktopStyle = {
    ['--popup-w' as string]: normalizeCssUnit(ad.desktopWidth, '920px'),
    ['--popup-h' as string]: normalizeCssUnit(ad.desktopHeight, 'auto'),
    ...(useFreePos
      ? {
          ['--cx' as string]: `${cx}%`,
          ['--cy' as string]: `${cy}%`,
          ['--tx' as string]: `-${cx}%`,
          ['--ty' as string]: `-${cy}%`,
        }
      : {}),
  } as React.CSSProperties;

  let targetHost = ad.targetUrl;
  try {
    targetHost = new URL(ad.targetUrl).hostname.replace(/^www\./, '');
  } catch {
    // keep raw string
  }

  return (
    <div
      role="dialog"
      aria-modal={showBackdrop}
      aria-label={`Promo ${ad.title}`}
      className={`fixed inset-0 z-[70] p-3 sm:p-6 animate-in fade-in duration-200 ${
        showBackdrop
          ? 'bg-[#101828]/72 backdrop-blur-xs'
          : 'pointer-events-none bg-transparent'
      } ${
        showBackdrop
          ? useFreePos
            ? 'flex items-center justify-center md:block'
            : 'flex items-center justify-center'
          : 'flex items-end justify-center md:block'
      }`}
      onClick={showBackdrop ? handleClose : undefined}
    >
      <div
        style={desktopStyle}
        onClick={(e) => e.stopPropagation()}
        className={`pointer-events-auto relative w-[92vw] max-w-[380px] md:max-w-[94vw] md:w-[var(--popup-w)] ${
          isAutoHeight ? 'h-auto max-h-[86vh]' : 'md:h-[var(--popup-h)] max-h-[88vh]'
        } ${
          useFreePos
            ? 'md:fixed md:left-[var(--cx)] md:top-[var(--cy)] md:[transform:translate(var(--tx),var(--ty))]'
            : ''
        } rounded-2xl overflow-hidden bg-white border border-[#EAECF0] shadow-2xl flex flex-col`}
      >
        {/* Slim Header Bar: Hostname + CTA + X */}
        <div className="px-3.5 sm:px-4 py-2 bg-white border-b border-[#EAECF0] flex items-center justify-between gap-2.5 shrink-0">
          <span className="text-xs font-semibold text-[#344054] truncate min-w-0">
            {targetHost}
          </span>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <a
              href={safeUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleAdClick}
              className="min-h-[32px] inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1 rounded-full bg-[#14083F] hover:bg-[#D2115D] text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <span className="sm:hidden">Buka Web</span>
              <span className="hidden sm:inline">{ad.ctaText || 'Kunjungi Web'}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <button
              type="button"
              onClick={handleClose}
              aria-label="Tutup iklan"
              className="w-8 h-8 rounded-full border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-[#344054] hover:text-[#101828] flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Tightly Fitted Clickable Image (Portrait on Mobile, Desktop Aspect on Desktop) */}
        <a
          href={safeUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={handleAdClick}
          title={`Buka ${safeUrl}`}
          className="group relative flex-1 min-h-0 block overflow-hidden cursor-pointer bg-white"
        >
          <picture className="block w-full h-full">
            {ad.mobileImageUrl && (
              <source media="(max-width: 767px)" srcSet={ad.mobileImageUrl} />
            )}
            <img
              src={ad.imageUrl}
              alt={ad.title}
              width={640}
              height={400}
              loading="lazy"
              decoding="async"
              className={`w-full ${
                isAutoHeight
                  ? `${showBackdrop ? 'max-h-[76vh] md:max-h-[80vh]' : 'max-h-[220px] md:max-h-[80vh]'} h-auto object-cover object-top`
                  : `h-auto md:h-full ${ad.objectFit === 'contain' ? 'md:object-contain object-cover object-top' : 'object-cover object-top'}`
              } block`}
            />
          </picture>
        </a>
      </div>
    </div>
  );
};

interface LandingPopupAdProps {
  ads: AdBanner[];
  onForceClose?: () => void;
  onVisibilityChange?: (visible: boolean) => void;
}

export const LandingPopupAd: React.FC<LandingPopupAdProps> = ({ ads, onVisibilityChange }) => {
  const popupAd =
    pickAdForSlot(ads, 'landing_popup') ||
    ads.find(
      (ad) =>
        ad.isActive &&
        ad.useCustomPosition &&
        ad.placements.some((p) => p === 'landing_below_hero' || p === 'landing_between_grid')
    );

  const placement: AdPlacement =
    popupAd?.placements.find((p) => p === 'landing_popup') ||
    popupAd?.placements.find((p) => p.startsWith('landing_')) ||
    'landing_popup';

  const isStrictPopup = Boolean(popupAd?.placements.includes('landing_popup'));

  return (
    <FloatingAdOverlay
      ad={popupAd}
      placement={placement}
      isPopupMode={isStrictPopup}
      onVisibilityChange={onVisibilityChange}
    />
  );
};

interface ArticleFloatingAdProps {
  ads: AdBanner[];
  category?: string;
  articleSlug?: string;
}

export const ArticleFloatingAd: React.FC<ArticleFloatingAdProps> = ({
  ads,
  category,
  articleSlug = '',
}) => {
  const floatingAd = ads.find((ad) => {
    if (!ad.isActive || !ad.useCustomPosition) return false;
    if (!ad.placements.some((p) => p.startsWith('article_'))) return false;
    return matchesAdArticleTarget(ad, category, articleSlug);
  });

  const placement: AdPlacement =
    floatingAd?.placements.find((p) => p.startsWith('article_')) || 'article_middle';

  return (
    <FloatingAdOverlay
      ad={floatingAd}
      placement={placement}
      articleSlug={articleSlug}
      isPopupMode={false}
    />
  );
};

interface AdBannerSlotProps {
  ads: AdBanner[];
  placement: AdPlacement;
  category?: string;
  articleSlug?: string;
  excludeIds?: string[];
  forcedAd?: AdBanner | null;
  className?: string;
}

export const AdBannerSlot: React.FC<AdBannerSlotProps> = ({
  ads,
  placement,
  category,
  articleSlug = '',
  excludeIds,
  forcedAd,
  className = '',
}) => {
  const excludeKey = excludeIds?.join(',') || '';
  const ad = useMemo(() => {
    if (forcedAd !== undefined) return forcedAd || undefined;
    return pickAdForSlot(ads, placement, category, true, articleSlug, excludeIds);
  }, [forcedAd, ads, placement, category, articleSlug, excludeKey]);
  const sentKeyRef = useRef<string>('');

  useEffect(() => {
    if (!ad) return;
    const key = `${ad.id}|${placement}|${articleSlug}`;
    if (sentKeyRef.current !== key) {
      sentKeyRef.current = key;
      trackAdEvent(ad.id, 'impression', placement, articleSlug);
    }
  }, [ad?.id, placement, articleSlug]);

  if (!ad) return null;

  const alignClass =
    ad.alignment === 'left'
      ? 'md:mr-auto md:ml-0'
      : ad.alignment === 'right'
        ? 'md:ml-auto md:mr-0'
        : 'md:mx-auto';

  const isSidebar =
    placement === 'article_sidebar_top' ||
    placement === 'article_sidebar_middle' ||
    placement === 'article_sidebar_bottom';
  const isSquare = ad.aspectRatio === '1:1';
  const isAutoHeight = ad.desktopHeight === 'auto';
  const parsedDesktopHeight = parseInt(ad.desktopHeight || '0', 10);
  const isLeaderboardBanner =
    ad.sizePreset === 'leaderboard' ||
    ((placement === 'landing_top_leaderboard' ||
      placement === 'landing_below_categories' ||
      placement === 'landing_after_categories') &&
      !isAutoHeight &&
      parsedDesktopHeight > 0 &&
      parsedDesktopHeight <= 160);

  const slotStyle = {
    ['--ad-w' as string]: isSidebar ? '100%' : normalizeCssUnit(ad.desktopWidth, '100%'),
    ['--ad-h' as string]: isAutoHeight ? 'auto' : normalizeCssUnit(ad.desktopHeight, '200px'),
  } as React.CSSProperties;

  if (isLeaderboardBanner) {
    return (
      <div className={`w-full ${className}`}>
        <a
          href={safeExternalAdUrl(ad.targetUrl)}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => trackAdEvent(ad.id, 'click', placement, articleSlug)}
          style={slotStyle}
          aria-label={ad.title || 'Banner Iklan'}
          className={`group relative block w-full max-w-full md:w-[var(--ad-w)] ${alignClass} rounded-xl overflow-hidden border border-[#EAECF0] bg-white shadow-xs hover:shadow-md transition-all cursor-pointer`}
        >
          <span className="absolute top-1.5 right-1.5 z-10 px-1.5 py-0.5 rounded bg-black/55 backdrop-blur-xs text-[9px] font-semibold uppercase tracking-wider text-white">
            Iklan
          </span>
          <div className="w-full h-[76px] sm:h-[100px] md:h-[var(--ad-h)] overflow-hidden bg-[#F9FAFB] flex items-center justify-center">
            <picture className="w-full h-full block">
              {ad.mobileImageUrl && (
                <source media="(max-width: 767px)" srcSet={ad.mobileImageUrl} />
              )}
              <img
                src={ad.imageUrl}
                alt={ad.title}
                width={970}
                height={120}
                loading="lazy"
                decoding="async"
                className={`w-full h-full ${
                  ad.objectFit === 'contain' ? 'object-contain' : 'object-cover'
                } transition-transform duration-300 group-hover:scale-[1.008]`}
              />
            </picture>
          </div>
        </a>
      </div>
    );
  }

  return (
    <div className={`w-full ${className}`}>
      <a
        href={safeExternalAdUrl(ad.targetUrl)}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => trackAdEvent(ad.id, 'click', placement, articleSlug)}
        style={slotStyle}
        className={`group block w-full max-w-full md:w-[var(--ad-w)] ${alignClass} rounded-2xl overflow-hidden border border-[#EAECF0] bg-white shadow-xs hover:shadow-md transition-all cursor-pointer`}
      >
        <div className="px-3.5 py-1.5 bg-[#F9FAFB] border-b border-[#EAECF0] flex items-center justify-between">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#667085]">
            Sponsored
          </span>
          <span className="text-[10px] font-medium text-[#475467] truncate max-w-[60%]">
            {ad.targetUrl.replace(/^https?:\/\//, '').replace(/\/$/, '')}
          </span>
        </div>

        <div
          className={`relative w-full overflow-hidden bg-white flex items-center justify-center ${
            isSquare
              ? 'aspect-square max-h-[360px] md:max-h-none md:aspect-auto md:h-[var(--ad-h)]'
              : isAutoHeight
                ? 'h-[170px] md:h-auto md:max-h-[520px]'
                : 'h-[150px] md:h-[var(--ad-h)]'
          }`}
        >
          <picture className="w-full h-full block">
            {ad.mobileImageUrl && (
              <source media="(max-width: 767px)" srcSet={ad.mobileImageUrl} />
            )}
            <img
              src={ad.imageUrl}
              alt={ad.title}
              width={640}
              height={320}
              loading="lazy"
              decoding="async"
              className={`w-full h-full ${
                ad.objectFit === 'contain' ? 'object-contain' : 'object-cover'
              } transition-transform duration-300 group-hover:scale-[1.008]`}
            />
          </picture>
        </div>

        <div className="px-4 py-2.5 bg-[#F9FAFB] border-t border-[#EAECF0] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-bold text-[#14083F] truncate">
              {ad.title}
            </div>
            {ad.description && (
              <div className="text-[11px] text-[#667085] truncate">{ad.description}</div>
            )}
          </div>
          <span className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full bg-[#14083F] group-hover:bg-[#D2115D] text-white text-xs font-semibold shrink-0 transition-colors">
            <span>{ad.ctaText || 'Buka'}</span>
            <ExternalLink className="w-3 h-3" />
          </span>
        </div>
      </a>
    </div>
  );
};

interface DesktopFloatingAdProps {
  ads: AdBanner[];
}

export const DesktopFloatingAd: React.FC<DesktopFloatingAdProps> = ({ ads }) => {
  const ad = pickAdForSlot(ads, 'desktop_floating_corner');
  const [closed, setClosed] = useState(false);
  const sentRef = useRef<string>('');

  useEffect(() => {
    setClosed(false);
  }, [ad?.id]);

  useEffect(() => {
    if (!ad || closed) return;
    if (sentRef.current !== ad.id) {
      sentRef.current = ad.id;
      trackAdEvent(ad.id, 'impression', 'desktop_floating_corner');
    }
  }, [ad?.id, closed]);

  if (!ad || closed) return null;

  const posClass = ad.alignment === 'left' ? 'left-5' : 'right-5';

  return (
    <div
      className={`hidden md:block fixed bottom-5 ${posClass} z-[60] w-[320px] max-w-[90vw] rounded-2xl overflow-hidden bg-white border border-[#EAECF0] shadow-2xl`}
    >
      <button
        type="button"
        onClick={() => {
          trackAdEvent(ad.id, 'close', 'desktop_floating_corner');
          setClosed(true);
        }}
        aria-label="Tutup iklan pojok"
        className="absolute top-2 right-2 z-10 w-7 h-7 rounded-full bg-[#0C111D]/80 hover:bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white flex items-center justify-center cursor-pointer"
      >
        <X className="w-3.5 h-3.5" />
      </button>

      <a
        href={safeExternalAdUrl(ad.targetUrl)}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => trackAdEvent(ad.id, 'click', 'desktop_floating_corner')}
        className="group block cursor-pointer"
      >
        <div className="relative h-36 bg-[#0B1220] overflow-hidden">
          <img
            src={ad.imageUrl}
            alt={ad.title}
            width={320}
            height={144}
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform"
          />
          <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-[#0C111D]/75 text-[10px] font-semibold text-white">
            Sponsored
          </span>
        </div>
        <div className="p-3 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-bold text-[#101828] truncate">{ad.title}</div>
            <div className="text-[11px] text-[#667085] truncate">{ad.targetUrl}</div>
          </div>
          <ExternalLink className="w-4 h-4 text-[#101828] shrink-0" />
        </div>
      </a>
    </div>
  );
};

interface BottomStickyAdProps {
  ads: AdBanner[];
  category?: string;
  articleSlug?: string;
  onVisibilityChange?: (visible: boolean) => void;
}

export const BottomStickyAd: React.FC<BottomStickyAdProps> = ({
  ads,
  category,
  articleSlug = '',
  onVisibilityChange,
}) => {
  const ad = ads.find((item) => {
    if (!item.isActive || item.useCustomPosition) return false;
    if (!item.placements.includes('bottom_sticky')) return false;
    if (articleSlug) {
      return matchesAdArticleTarget(item, category, articleSlug);
    }
    return true;
  });

  const [visible, setVisible] = useState(false);
  const [recheckTick, setRecheckTick] = useState(0);
  const sentRef = useRef<string>('');
  const timerRef = useRef<number | null>(null);
  const onVisibilityChangeRef = useRef(onVisibilityChange);
  onVisibilityChangeRef.current = onVisibilityChange;

  useEffect(() => {
    onVisibilityChangeRef.current?.(Boolean(ad && visible));
    return () => {
      onVisibilityChangeRef.current?.(false);
    };
  }, [ad, visible]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!ad) {
      setVisible(false);
      return;
    }
    const remMs = getDismissRemainingMs(ad);
    if (remMs > 0) {
      setVisible(false);
      if (Number.isFinite(remMs) && remMs <= 24 * 60 * 60 * 1000) {
        if (timerRef.current !== null) window.clearTimeout(timerRef.current);
        timerRef.current = window.setTimeout(() => {
          sentRef.current = '';
          setRecheckTick((t) => t + 1);
        }, remMs);
      }
      return;
    }
    setVisible(true);
    const key = `${ad.id}|bottom_sticky|${articleSlug}|${recheckTick}`;
    if (sentRef.current !== key) {
      sentRef.current = key;
      trackAdEvent(ad.id, 'impression', 'bottom_sticky', articleSlug);
    }
  }, [ad?.id, ad?.frequency, articleSlug, recheckTick]);

  if (!ad || !visible) return null;

  const scheduleAfterDismiss = () => {
    markDismissedByFrequency(ad);
    const mins = parseFrequencyMinutes(ad.frequency);
    if (mins !== null) {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => {
        sentRef.current = '';
        setRecheckTick((t) => t + 1);
      }, mins * 60 * 1000);
    }
  };

  const handleClose = () => {
    scheduleAfterDismiss();
    const safeUrl = safeExternalAdUrl(ad.targetUrl);
    if (ad.openOnClose && safeUrl !== '#') {
      trackAdEvent(ad.id, 'click', 'bottom_sticky', articleSlug);
      window.open(safeUrl, '_blank', 'noopener,noreferrer');
    } else {
      trackAdEvent(ad.id, 'close', 'bottom_sticky', articleSlug);
    }
    setVisible(false);
  };

  const stickyW = normalizeCssUnit(ad.desktopWidth, '728px');
  const stickyH =
    !ad.desktopHeight || ad.desktopHeight === 'auto'
      ? '90px'
      : normalizeCssUnit(ad.desktopHeight, '90px');

  const style = {
    ['--sticky-w' as string]: stickyW,
    ['--sticky-h' as string]: stickyH,
  } as React.CSSProperties;

  return (
    <div className="fixed bottom-0 inset-x-0 z-[58] pointer-events-none flex justify-center px-2 sm:px-4">
      <div
        style={style}
        className="pointer-events-auto relative w-full max-w-[96vw] md:w-[var(--sticky-w)] h-[64px] md:h-[var(--sticky-h)] bg-white border-t border-x border-[#D0D5DD] rounded-t-xl shadow-[0_-8px_28px_rgba(16,24,40,0.14)] overflow-hidden"
      >
        <span className="absolute top-1 left-1.5 z-10 px-1.5 py-0.5 rounded bg-white/90 border border-[#EAECF0] text-[9px] font-bold uppercase tracking-wider text-[#667085] pointer-events-none">
          Iklan
        </span>

        <button
          type="button"
          onClick={handleClose}
          aria-label="Tutup banner bawah"
          className="absolute top-1 right-1.5 z-10 w-6 h-6 rounded-full bg-white/95 hover:bg-[#F2F4F7] border border-[#D0D5DD] text-[#344054] flex items-center justify-center shadow-xs cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>

        <a
          href={safeExternalAdUrl(ad.targetUrl)}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => {
            scheduleAfterDismiss();
            trackAdEvent(ad.id, 'click', 'bottom_sticky', articleSlug);
          }}
          title={ad.title}
          className="block w-full h-full cursor-pointer"
        >
          <picture className="block w-full h-full">
            {ad.mobileImageUrl && (
              <source media="(max-width: 767px)" srcSet={ad.mobileImageUrl} />
            )}
            <img
              src={ad.imageUrl}
              alt={ad.title}
              width={728}
              height={90}
              loading="lazy"
              decoding="async"
              className={`w-full h-full ${
                ad.objectFit === 'contain' ? 'object-contain' : 'object-cover'
              }`}
            />
          </picture>
        </a>
      </div>
    </div>
  );
};
