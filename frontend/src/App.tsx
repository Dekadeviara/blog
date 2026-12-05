import React, { Suspense, lazy, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Article, Category, User, AdBanner, HeroBannerSettings, SeriesPartSummary, Reel } from './types';
import { hasPermission } from './types';
import type { SiteCMSConfig } from './types';
import {
  DEFAULT_SITE_CMS,
  SiteCMSProvider,
  isDefaultBrandFaviconURL,
  resolveBrandFaviconURL,
} from './context/SiteCMSContext';
import { Navbar } from './components/layout/Navbar';
import { CategoryFilter, type ArticleSortOption } from './components/landing/CategoryFilter';
import { ArticleCard } from './components/articles/ArticleCard';
import { HeroBannerSlider } from './components/landing/HeroBannerSlider';
import { LandingCategoryShowcase } from './components/landing/LandingCategoryShowcase';
import { LandingLatestNewsGrid } from './components/landing/LandingLatestNewsGrid';
import { LandingReelsShelf } from './components/landing/LandingReelsShelf';
import {
  LandingPopupAd,
  ArticleFloatingAd,
  AdBannerSlot,
  DesktopFloatingAd,
  BottomStickyAd,
  pickAdForSlot,
} from './components/ads/AdSlots';
import { CampaignAdSlot } from './components/ads/CampaignAdSlot';
import { Footer } from './components/layout/Footer';
import { INFO_PAGES } from './data/infoPages';
import { ReadingQuotaBadge } from './components/monetization/ReadingQuotaBadge';
import { syncInterestsFromServer } from './utils/interestTracker';
import {
  ShortcutPromptBanner,
  shouldSuppressShortcutPrompt,
} from './components/layout/ShortcutPromptBanner';
import { useReadingQuota } from './hooks/useReadingQuota';
import { getOrCreateVisitorId } from './utils/visitorId';
import { COOKIE_SESSION_MARKER } from './utils/authSession';
import {
  consumeBootstrapPrefetch,
  getSyncBootstrapData,
  type PublicBootstrapPayload,
} from './utils/bootstrap';

const ArticleDetail = lazy(() => import('./components/articles/ArticleDetail').then((m) => ({ default: m.ArticleDetail })));
const LoginPage = lazy(() => import('./components/auth/LoginPage').then((m) => ({ default: m.LoginPage })));
const RegisterPage = lazy(() => import('./components/auth/RegisterPage').then((m) => ({ default: m.RegisterPage })));
const AdminDashboard = lazy(() => import('./components/admin/AdminDashboard').then((m) => ({ default: m.AdminDashboard })));
const ReaderDashboard = lazy(() => import('./components/profile/ReaderDashboard').then((m) => ({ default: m.ReaderDashboard })));
const ArticleEditor = lazy(() => import('./components/articles/ArticleEditor').then((m) => ({ default: m.ArticleEditor })));
const InfoPage = lazy(() => import('./components/layout/InfoPage').then((m) => ({ default: m.InfoPage })));
const ProfilePage = lazy(() => import('./components/profile/ProfilePage').then((m) => ({ default: m.ProfilePage })));
const PublicProfilePage = lazy(() => import('./components/profile/PublicProfilePage').then((m) => ({ default: m.PublicProfilePage })));
const ReelsPage = lazy(() => import('./components/reels/ReelsPage').then((m) => ({ default: m.ReelsPage })));
const InteractiveSitemapPage = lazy(() => import('./components/layout/InteractiveSitemapPage').then((m) => ({ default: m.InteractiveSitemapPage })));
const AdminSettingsModal = lazy(() => import('./components/admin/AdminSettingsModal').then((m) => ({ default: m.AdminSettingsModal })));
const ApplyAdModal = lazy(() => import('./components/ads/ApplyAdModal').then((m) => ({ default: m.ApplyAdModal })));
const AdReportModal = lazy(() => import('./components/ads/AdReportModal').then((m) => ({ default: m.AdReportModal })));
const AdminAdManagerModal = lazy(() => import('./components/admin/AdminAdManagerModal').then((m) => ({ default: m.AdminAdManagerModal })));
const SetPasswordModal = lazy(() => import('./components/auth/SetPasswordModal').then((m) => ({ default: m.SetPasswordModal })));
const UpgradePremiumModal = lazy(() => import('./components/monetization/UpgradePremiumModal').then((m) => ({ default: m.UpgradePremiumModal })));

const RouteFallback: React.FC = () => (
  <div className="min-h-[45vh] flex items-center justify-center text-sm font-medium text-[#475467]">
    Memuat halaman...
  </div>
);

const LEGACY_TOKEN_STORAGE_KEY = 'polindra_auth_token';
const USER_STORAGE_KEY = 'polindra_auth_user';
const CMS_CACHE_KEY = 'adt_site_cms_v1';
const ARTICLES_PER_PAGE = 6;

function readInitialSiteCMS(): SiteCMSConfig {
  try {
    const raw = localStorage.getItem(CMS_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SiteCMSConfig;
      if (parsed && parsed.brand) return parsed;
    }
  } catch {
    // ignore cache read error
  }
  return {
    ...DEFAULT_SITE_CMS,
    brand: {
      ...DEFAULT_SITE_CMS.brand,
      logoUrl: '',
      faviconUrl: '',
    },
  };
}

export default function App() {
  const [initialSyncBoot] = useState<PublicBootstrapPayload | null>(() => {
    if (typeof window !== 'undefined') {
      const p = window.location.pathname;
      if (p.startsWith('/admin') || p.startsWith('/super-admin')) {
        return null;
      }
    }
    return getSyncBootstrapData();
  });
  const [siteCMS, setSiteCMS] = useState<SiteCMSConfig>(
    () => initialSyncBoot?.cms || readInitialSiteCMS()
  );
  const [bootstrapData, setBootstrapData] = useState<PublicBootstrapPayload | false | null>(() => {
    if (typeof window !== 'undefined') {
      const p = window.location.pathname;
      if (p.startsWith('/admin') || p.startsWith('/super-admin')) {
        return false;
      }
    }
    return initialSyncBoot;
  });
  const [previewRoute, setPreviewRoute] = useState<string | null>(null);
  const isCmsPreview =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('cmsPreview') === '1';

  const saveAndSetCMS = useCallback((next: SiteCMSConfig) => {
    setSiteCMS(next);
    try {
      localStorage.setItem(CMS_CACHE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }, []);

  const fetchSiteCMS = useCallback(async () => {
    try {
      const res = await fetch('/api/cms');
      if (res.ok) {
        const json = await res.json();
        if (json?.data) {
          saveAndSetCMS(json.data);
          return;
        }
      }
      setSiteCMS((prev) => (prev.brand.logoUrl ? prev : DEFAULT_SITE_CMS));
    } catch {
      setSiteCMS((prev) => (prev.brand.logoUrl ? prev : DEFAULT_SITE_CMS));
    }
  }, [saveAndSetCMS]);

  useEffect(() => {
    if (initialSyncBoot) {
      if (initialSyncBoot.cms) saveAndSetCMS(initialSyncBoot.cms);
      return;
    }
    let active = true;
    void (async () => {
      const boot = await consumeBootstrapPrefetch();
      if (!active) return;
      if (boot) {
        if (boot.cms) saveAndSetCMS(boot.cms);
        else setSiteCMS((prev) => (prev.brand.logoUrl ? prev : DEFAULT_SITE_CMS));
        setBootstrapData(boot);
        return;
      }
      setBootstrapData(false);
      void fetchSiteCMS();
    })();
    return () => {
      active = false;
    };
  }, [fetchSiteCMS, initialSyncBoot, saveAndSetCMS]);

  useEffect(() => {
    if (!isCmsPreview) return;
    const handleMsg = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return;
      if (e.data?.type === 'CMS_PREVIEW_UPDATE') {
        if (e.data.cms) setSiteCMS(e.data.cms);
        if (typeof e.data.route === 'string') setPreviewRoute(e.data.route);
      }
    };
    window.addEventListener('message', handleMsg);
    window.parent?.postMessage({ type: 'CMS_PREVIEW_READY' }, window.location.origin);
    return () => window.removeEventListener('message', handleMsg);
  }, [isCmsPreview]);

  // Dynamic Accent & Button Colors synced with CMS across all roles & pages
  useEffect(() => {
    const isHex = (v?: string) => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v.trim());
    const accent = isHex(siteCMS.brand.accentColor)
      ? siteCMS.brand.accentColor!.trim()
      : '#EA580C';
    const accentHover = isHex(siteCMS.brand.accentHoverColor)
      ? siteCMS.brand.accentHoverColor!.trim()
      : '#C2410C';
    document.documentElement.style.setProperty('--brand-accent', accent);
    document.documentElement.style.setProperty('--brand-accent-hover', accentHover);
  }, [siteCMS.brand.accentColor, siteCMS.brand.accentHoverColor]);

  // Dynamic Favicon synced with CMS (keeps stable HTTP URLs for search crawlers)
  useEffect(() => {
    const rawIcon = (siteCMS.brand.faviconUrl || '').trim();
    if (isDefaultBrandFaviconURL(rawIcon)) return;
    const targetHref = isCmsPreview && rawIcon.startsWith('data:')
      ? rawIcon
      : resolveBrandFaviconURL(rawIcon);
    const iconLinks = document.querySelectorAll<HTMLLinkElement>(
      'link[rel="icon"]:not([href*=".ico"]), link[rel="apple-touch-icon"]'
    );
    if (iconLinks.length === 0) {
      const link = document.createElement('link');
      link.rel = 'icon';
      link.href = targetHref;
      document.head.appendChild(link);
      return;
    }
    iconLinks.forEach((link) => {
      if (link.getAttribute('href') !== targetHref) {
        link.setAttribute('href', targetHref);
      }
    });
  }, [siteCMS.brand.faviconUrl, isCmsPreview]);

  return (
    <SiteCMSProvider value={siteCMS}>
      <AppContent
        siteCMS={siteCMS}
        bootstrapData={bootstrapData}
        previewRoute={previewRoute}
        isCmsPreview={isCmsPreview}
        onCMSUpdated={(next) => {
          if (next) saveAndSetCMS(next);
          else void fetchSiteCMS();
        }}
      />
    </SiteCMSProvider>
  );
}

function AppContent({
  siteCMS,
  bootstrapData,
  previewRoute,
  isCmsPreview = false,
  onCMSUpdated,
}: {
  siteCMS: SiteCMSConfig;
  bootstrapData: PublicBootstrapPayload | false | null;
  previewRoute?: string | null;
  isCmsPreview?: boolean;
  onCMSUpdated: (next?: SiteCMSConfig) => void;
}) {
  const [currentRoute, setCurrentRoute] = useState<string>(() => window.location.pathname);
  const [authReturnTo, setAuthReturnTo] = useState<string>('');

  useEffect(() => {
    if (previewRoute) {
      setCurrentRoute(previewRoute);
      setSelectedArticleSlug(null);
      setDirectArticle(null);
    }
  }, [previewRoute]);
  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    try {
      const raw = localStorage.getItem(USER_STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [authToken, setAuthToken] = useState<string>(() => {
    try {
      localStorage.removeItem(LEGACY_TOKEN_STORAGE_KEY);
      const raw = localStorage.getItem(USER_STORAGE_KEY);
      return raw ? COOKIE_SESSION_MARKER : '';
    } catch {
      return '';
    }
  });
  const syncBoot = bootstrapData && typeof bootstrapData === 'object' ? bootstrapData : null;
  const wasSyncBootRef = useRef(Boolean(syncBoot));
  const [articles, setArticles] = useState<Article[]>(() =>
    Array.isArray(syncBoot?.articles) ? syncBoot.articles : []
  );
  const [bannerArticles, setBannerArticles] = useState<Article[]>(() =>
    Array.isArray(syncBoot?.articles) ? syncBoot.articles : []
  );
  const [categories, setCategories] = useState<Category[]>(() =>
    Array.isArray(syncBoot?.categories) ? syncBoot.categories : []
  );
  const [selectedCategory, setSelectedCategory] = useState<string>('View all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [, setSelectedArticleSlug] = useState<string | null>(null);
  const [directArticle, setDirectArticle] = useState<Article | null>(null);
  const [seriesParts, setSeriesParts] = useState<SeriesPartSummary[]>([]);
  const [articleLoading, setArticleLoading] = useState<boolean>(
    () =>
      typeof window !== 'undefined' &&
      (window.location.pathname.startsWith('/article/') ||
        window.location.pathname.startsWith('/blog/') ||
        window.location.pathname.startsWith('/articles/'))
  );
  const [articleFetchError, setArticleFetchError] = useState<string | null>(null);
  const [articleRetryNonce, setArticleRetryNonce] = useState(0);
  const articleCacheRef = useRef<
    Map<string, { article: Article; seriesParts: SeriesPartSummary[]; cachedAt: number }>
  >(new Map());
  const lastArticleRetryNonceRef = useRef(0);
  const [popularActive, setPopularActive] = useState(false);
  const [articleSortBy, setArticleSortBy] = useState<ArticleSortOption>('latest');
  const [currentPage, setCurrentPage] = useState(1);
  const [loading, setLoading] = useState(() => !syncBoot);
  const [writeTab, setWriteTab] = useState<'compose' | 'history'>('compose');
  const [pendingSubmittedArticle, setPendingSubmittedArticle] = useState<Article | null>(null);
  const [myArticles, setMyArticles] = useState<Article[]>([]);
  const [activeAds, setActiveAds] = useState<AdBanner[]>(() =>
    Array.isArray(syncBoot?.ads) ? syncBoot.ads : []
  );
  const [paywallModalOpen, setPaywallModalOpen] = useState(false);
  const [applyAdOpen, setApplyAdOpen] = useState(false);
  const [adminAdManagerOpen, setAdminAdManagerOpen] = useState(false);
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);
  const [landingPopupVisible, setLandingPopupVisible] = useState(false);
  const [bottomStickyAdVisible, setBottomStickyAdVisible] = useState(false);
  const [shortcutTurnDone, setShortcutTurnDone] = useState(false);
  const [adReportOpen, setAdReportOpen] = useState(
    () => typeof window !== 'undefined' && window.location.pathname.startsWith('/sponsor/report')
  );
  const [adReportToken, setAdReportToken] = useState(
    () =>
      typeof window !== 'undefined' && window.location.pathname.startsWith('/sponsor/report')
        ? new URLSearchParams(window.location.search).get('token') || ''
        : ''
  );
  const {
    readSlugs,
    usedCount,
    freeLimit,
    remainingQuota,
    paywallEnabled,
    paywallSettings,
    settingsLoaded,
    setPaywallSettings,
    applyPaywallSettings,
    refreshPaywallSettings,
    isQuotaExceededForSlug,
    recordArticleRead,
  } = useReadingQuota(Boolean(currentUser), bootstrapData !== false);
  const [bootstrapReels, setBootstrapReels] = useState<Reel[] | null>(() =>
    Array.isArray(syncBoot?.reels) ? syncBoot.reels : null
  );
  const [bootstrapHasActiveCampaigns, setBootstrapHasActiveCampaigns] = useState<boolean | null>(() =>
    typeof syncBoot?.hasActiveCampaigns === 'boolean' ? syncBoot.hasActiveCampaigns : null
  );
  const [heroSettings, setHeroSettings] = useState<HeroBannerSettings>(
    () =>
      syncBoot?.heroSettings || {
        maxSlides: 5,
        sortBy: 'latest',
        selectionMode: 'auto_category',
        selectedSlugs: [],
      }
  );

  const fetchHeroSettings = useCallback(async () => {
    try {
      const res = await fetch('/api/hero-settings');
      if (res.ok) {
        const json = await res.json();
        if (json.data) {
          setHeroSettings(json.data);
        }
      }
    } catch {
      // ignore fallback to default hero settings
    }
  }, []);

  const lastAdsFetchAtRef = useRef(0);
  const fetchActiveAds = useCallback(async (force = false) => {
    if (!force && lastAdsFetchAtRef.current > 0 && Date.now() - lastAdsFetchAtRef.current < 2 * 60 * 1000) {
      return;
    }
    try {
      const res = await fetch('/api/ads/active');
      if (res.ok) {
        const json = await res.json();
        setActiveAds(json.data || []);
        lastAdsFetchAtRef.current = Date.now();
      }
    } catch {
      // ignore ad load failures on public UI
    }
  }, []);

  // Helper to extract article slug from pathname
  const extractArticleSlug = (pathname: string): string | null => {
    if (pathname.startsWith('/article/')) {
      return pathname.replace('/article/', '').split('/')[0] || null;
    }
    if (pathname.startsWith('/blog/')) {
      return pathname.replace('/blog/', '').split('/')[0] || null;
    }
    if (pathname.startsWith('/articles/')) {
      return pathname.replace('/articles/', '').split('/')[0] || null;
    }
    if (
      pathname !== '/' &&
      !pathname.startsWith('/login') &&
      !pathname.startsWith('/register') &&
      !pathname.startsWith('/admin') &&
      !pathname.startsWith('/super-admin') &&
      !pathname.startsWith('/dashboard') &&
      !pathname.startsWith('/reader') &&
      !pathname.startsWith('/write') &&
      !pathname.startsWith('/profile') &&
      !pathname.startsWith('/u/') &&
      pathname !== '/u' &&
      !pathname.startsWith('/peta-situs') &&
      !pathname.startsWith('/reels') &&
      !pathname.startsWith('/halaman') &&
      !pathname.startsWith('/sponsor') &&
      !pathname.startsWith('/api')
    ) {
      const segment = pathname.replace(/^\//, '').split('/')[0];
      if (segment && !segment.includes('.')) {
        return segment;
      }
    }
    return null;
  };

  // Sync with browser back/forward buttons
  useEffect(() => {
    const handlePopState = () => {
      const nextPath = window.location.pathname;
      if (extractArticleSlug(nextPath)) {
        setArticleLoading(true);
        setDirectArticle(null);
        setArticleFetchError(null);
      }
      setCurrentRoute(nextPath);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigate = (path: string) => {
    const goingToAuth = path === '/login' || path.startsWith('/login') || path === '/register' || path.startsWith('/register');
    const currentlyInAuth =
      currentRoute === '/login' ||
      currentRoute.startsWith('/login') ||
      currentRoute === '/register' ||
      currentRoute.startsWith('/register');
    if (goingToAuth && !currentlyInAuth) {
      setAuthReturnTo(currentRoute || '/');
    } else if (!goingToAuth) {
      setAuthReturnTo('');
    }
    if (extractArticleSlug(path)) {
      setArticleLoading(true);
      setDirectArticle(null);
      setArticleFetchError(null);
    }
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setCurrentRoute(path);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Extract slug from current route and synchronize article selection + metered paywall check
  useEffect(() => {
    const slug = extractArticleSlug(currentRoute);
    if (!slug) {
      setSelectedArticleSlug(null);
      setDirectArticle(null);
      setSeriesParts([]);
      return;
    }

    setSelectedArticleSlug(slug);
    setArticleFetchError(null);
    if (!settingsLoaded && !authToken) {
      setArticleLoading(true);
      return;
    }

    const forcedByRelated = forcedQuotaLockSlugRef.current === slug;
    const lockedByQuota =
      !authToken && (forcedByRelated || isQuotaExceededForSlug(slug));
    const previewToken = new URLSearchParams(window.location.search).get('previewToken') || '';
    const cacheKey = `${slug}|${authToken ? currentUser?.subscriptionTier || 'auth' : 'guest'}|${lockedByQuota ? 'locked' : 'open'}`;
    const retryRequested = articleRetryNonce !== lastArticleRetryNonceRef.current;
    lastArticleRetryNonceRef.current = articleRetryNonce;

    if (!previewToken && !retryRequested) {
      const cached = articleCacheRef.current.get(cacheKey);
      if (cached && Date.now() - cached.cachedAt < 5 * 60 * 1000) {
        setDirectArticle(cached.article);
        setSeriesParts(cached.seriesParts);
        setArticleFetchError(null);
        setArticleLoading(false);
        if (!cached.article.isLocked && !authToken) {
          recordArticleRead(slug);
        }
        return;
      }
    }

    const controller = new AbortController();
    const qsParams = new URLSearchParams();
    if (lockedByQuota) qsParams.set('quotaExceeded', '1');
    if (previewToken) qsParams.set('previewToken', previewToken);
    const qsString = qsParams.toString();
    const url = qsString
      ? `/api/articles/${encodeURIComponent(slug)}?${qsString}`
      : `/api/articles/${encodeURIComponent(slug)}`;

    const headers: Record<string, string> = {};
    const visitorId = getOrCreateVisitorId();
    if (visitorId) {
      headers['X-Visitor-Id'] = visitorId;
    }
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    } else if (readSlugs.length > 0) {
      headers['X-Read-Slugs'] = readSlugs.join(',');
    }

    setArticleLoading(true);
    const loadArticle = async (attempt = 0): Promise<void> => {
      try {
        const res = await fetch(url, { headers, signal: controller.signal });
        if (res.status === 404) {
          // Check for 301 slug redirect before showing 404
          try {
            const seoRes = await fetch(`/api/seo/resolve?slug=${encodeURIComponent(slug)}`, {
              signal: controller.signal,
            });
            if (seoRes.ok) {
              const seoData = await seoRes.json();
              if (seoData?.status === 301 && seoData?.redirectTo) {
                window.history.replaceState({}, '', seoData.redirectTo);
                window.dispatchEvent(new PopStateEvent('popstate'));
                return;
              }
            }
          } catch {
            // ignore redirect probe errors
          }
          setDirectArticle(null);
          setSeriesParts([]);
          setArticleFetchError(null);
          return;
        }
        if (!res.ok) {
          if (res.status >= 500 && attempt < 1) {
            await new Promise((r) => setTimeout(r, 600));
            if (!controller.signal.aborted) {
              return loadArticle(attempt + 1);
            }
          }
          throw new Error(`Server merespons (${res.status})`);
        }
        const data = await res.json();
        if (data?.data) {
          const nextParts = Array.isArray(data.seriesParts) ? data.seriesParts : [];
          if (!previewToken) {
            articleCacheRef.current.set(cacheKey, {
              article: data.data,
              seriesParts: nextParts,
              cachedAt: Date.now(),
            });
          }
          setDirectArticle(data.data);
          setSeriesParts(nextParts);
          setArticleFetchError(null);
          if (!data.data.isLocked && !authToken) {
            recordArticleRead(slug);
          }
        } else {
          setDirectArticle(null);
          setSeriesParts([]);
          setArticleFetchError(null);
        }
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (attempt < 1) {
          await new Promise((r) => setTimeout(r, 600));
          if (!controller.signal.aborted) {
            return loadArticle(attempt + 1);
          }
        }
        setDirectArticle(null);
        setSeriesParts([]);
        setArticleFetchError(
          err instanceof Error ? err.message : 'Gagal memuat artikel dari server'
        );
      } finally {
        if (!controller.signal.aborted) {
          setArticleLoading(false);
        }
      }
    };

    void loadArticle(0);

    return () => controller.abort();
  }, [
    currentRoute,
    authToken,
    currentUser?.subscriptionTier,
    settingsLoaded,
    paywallSettings.enabled,
    paywallSettings.freeLimit,
    articleRetryNonce,
  ]);

  // Fetch articles from Go Backend API (with 2-minute in-memory cache per query+category+user)
  const articlesListCacheRef = useRef<Map<string, { items: Article[]; cachedAt: number }>>(new Map());
  const fetchArticles = async (query = '', cat = '', force = false) => {
    const normCat = cat && cat.toLowerCase() !== 'semua' && cat.toLowerCase() !== 'view all' ? cat : '';
    const listKey = `${query.trim().toLowerCase()}|${normCat.toLowerCase()}|${authToken ? currentUser?.id || 'auth' : 'guest'}`;
    if (force) {
      articlesListCacheRef.current.clear();
      articleCacheRef.current.clear();
    } else {
      const cached = articlesListCacheRef.current.get(listKey);
      if (cached && Date.now() - cached.cachedAt < 2 * 60 * 1000) {
        setArticles(cached.items);
        if (!query && !normCat) {
          setBannerArticles(cached.items);
        }
        setLoading(false);
        return;
      }
    }
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('slim', '1');
      if (authToken) params.set('auth', '1');
      if (query) params.append('q', query);
      if (normCat) {
        params.append('category', normCat);
      }

      const headers: Record<string, string> = {};
      const visitorId = getOrCreateVisitorId();
      if (visitorId) headers['X-Visitor-Id'] = visitorId;
      if (authToken) headers.Authorization = `Bearer ${authToken}`;

      const res = await fetch(`/api/articles?${params.toString()}`, { headers });
      if (!res.ok) throw new Error('Gagal mengambil data artikel');
      const data = await res.json();
      const list: Article[] = data.data || [];
      articlesListCacheRef.current.set(listKey, { items: list, cachedAt: Date.now() });
      setArticles(list);
      if (!query && !normCat) {
        setBannerArticles(list);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const fetchBannerArticles = async () => {
    try {
      const res = await fetch('/api/articles?slim=1');
      if (!res.ok) return;
      const data = await res.json();
      setBannerArticles(data.data || []);
    } catch {
      // ignore background refresh errors
    }
  };

  // Fetch categories from Go Backend API
  const fetchCategories = async () => {
    try {
      const res = await fetch('/api/categories');
      if (!res.ok) throw new Error('Gagal mengambil kategori');
      const data = await res.json();
      setCategories(data.data || []);
    } catch (err) {
      console.error(err);
    }
  };

  const bootstrapConsumedRef = useRef(false);
  useEffect(() => {
    if (bootstrapData === null) return;
    if (bootstrapData === false) {
      if (!bootstrapConsumedRef.current) {
        bootstrapConsumedRef.current = true;
        void fetchCategories();
        void fetchActiveAds();
        void fetchHeroSettings();
        void refreshPaywallSettings();
        void fetchArticles(searchQuery, selectedCategory);
      }
      return;
    }
    if (bootstrapConsumedRef.current) return;
    bootstrapConsumedRef.current = true;
    const bootList = Array.isArray(bootstrapData.articles) ? bootstrapData.articles : [];
    const baseKey = `||${authToken ? currentUser?.id || 'auth' : 'guest'}`;
    articlesListCacheRef.current.set(baseKey, { items: bootList, cachedAt: Date.now() });
    if (Array.isArray(bootstrapData.ads)) {
      lastAdsFetchAtRef.current = Date.now();
    }
    applyPaywallSettings(bootstrapData.paywall ?? null);
    if (wasSyncBootRef.current) {
      wasSyncBootRef.current = false;
      return;
    }
    setArticles(bootList);
    setBannerArticles(bootList);
    setCategories(Array.isArray(bootstrapData.categories) ? bootstrapData.categories : []);
    if (bootstrapData.heroSettings) {
      setHeroSettings(bootstrapData.heroSettings);
    }
    if (Array.isArray(bootstrapData.ads)) {
      setActiveAds(bootstrapData.ads);
    }
    setBootstrapHasActiveCampaigns(
      typeof bootstrapData.hasActiveCampaigns === 'boolean' ? bootstrapData.hasActiveCampaigns : null
    );
    setBootstrapReels(Array.isArray(bootstrapData.reels) ? bootstrapData.reels : []);
    setLoading(false);
  }, [bootstrapData, applyPaywallSettings, fetchActiveAds, fetchHeroSettings, refreshPaywallSettings]);

  useEffect(() => {
    if (!currentRoute.startsWith('/admin') && !currentRoute.startsWith('/super-admin') && bootstrapConsumedRef.current) {
      fetchActiveAds();
    }
  }, [currentRoute, fetchActiveAds]);

  const initialArticlesFetchedRef = useRef(false);
  useEffect(() => {
    if (!initialArticlesFetchedRef.current) {
      initialArticlesFetchedRef.current = true;
      return;
    }
    const timer = setTimeout(() => {
      void fetchArticles(searchQuery, selectedCategory);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery, selectedCategory]);

  const forcedQuotaLockSlugRef = useRef<string | null>(null);

  const handleSelectArticle = (slug: string, options?: { fromRelated?: boolean }) => {
    setPopularActive(false);
    setSelectedArticleSlug(slug);
    setArticleFetchError(null);
    if (
      options?.fromRelated &&
      !authToken &&
      isQuotaExceededForSlug(slug, undefined, undefined, { ignoreAlreadyRead: true })
    ) {
      forcedQuotaLockSlugRef.current = slug;
    } else {
      forcedQuotaLockSlugRef.current = null;
    }
    navigate(`/${slug}/`);
  };

  const handleGoHome = () => {
    setPopularActive(false);
    setArticleSortBy('latest');
    setSelectedArticleSlug(null);
    setDirectArticle(null);
    setSelectedCategory('View all');
    setSearchQuery('');
    navigate('/');
  };

  const handleArticleCreated = (newArt: Article) => {
    setPopularActive(false);
    fetchCategories();
    if (newArt.status === 'draft') {
      setPendingSubmittedArticle(null);
      setMyArticles((prev) => [newArt, ...prev]);
      setWriteTab('history');
      return;
    }
    if (newArt.status === 'pending') {
      setPendingSubmittedArticle(newArt);
      setMyArticles((prev) => [newArt, ...prev]);
      return;
    }
    setPendingSubmittedArticle(null);
    setArticles((prev) => [newArt, ...prev]);
    setBannerArticles((prev) => [newArt, ...prev]);
    setSelectedArticleSlug(newArt.slug);
    setDirectArticle(newArt);
    navigate(`/${newArt.slug}/`);
  };

  const [setPasswordModalOpen, setSetPasswordModalOpen] = useState(false);

  const handleAuthSuccess = (_token: string, user: User, _remember = true, isNewGoogleUser = false) => {
    setAuthToken(COOKIE_SESSION_MARKER);
    setCurrentUser(user);
    try {
      localStorage.removeItem(LEGACY_TOKEN_STORAGE_KEY);
      localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
    } catch {
      // ignore storage quota errors
    }
    void syncInterestsFromServer(COOKIE_SESSION_MARKER);
    if (isNewGoogleUser && user.hasPassword === false) {
      setSetPasswordModalOpen(true);
    }
  };

  const handleLogout = () => {
    void fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'same-origin',
    }).catch(() => {});
    setAuthToken('');
    setCurrentUser(null);
    localStorage.removeItem(LEGACY_TOKEN_STORAGE_KEY);
    localStorage.removeItem(USER_STORAGE_KEY);
    try {
      window.google?.accounts?.id?.disableAutoSelect?.();
    } catch {
      // ignore
    }
    if (
      currentRoute.startsWith('/admin') ||
      currentRoute.startsWith('/super-admin') ||
      currentRoute.startsWith('/dashboard') ||
      currentRoute.startsWith('/reader') ||
      currentRoute.startsWith('/write') ||
      currentRoute.startsWith('/profile')
    ) {
      navigate('/');
    }
  };

  useEffect(() => {
    if (!authToken || (!currentRoute.startsWith('/write') && !currentRoute.startsWith('/profile'))) return;
    fetch('/api/my/articles', {
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((json) => setMyArticles(json.data || []))
      .catch(() => { });
  }, [authToken, currentRoute]);

  const refreshCurrentUser = () => {
    fetch('/api/auth/me?optional=1', {
      credentials: 'same-origin',
    })
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((json) => {
        if (json?.authenticated && json.data) {
          setAuthToken(COOKIE_SESSION_MARKER);
          setCurrentUser(json.data);
          localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(json.data));
        } else {
          setAuthToken('');
          setCurrentUser(null);
          localStorage.removeItem(LEGACY_TOKEN_STORAGE_KEY);
          localStorage.removeItem(USER_STORAGE_KEY);
        }
      })
      .catch(() => {
        setAuthToken('');
        setCurrentUser(null);
        localStorage.removeItem(LEGACY_TOKEN_STORAGE_KEY);
        localStorage.removeItem(USER_STORAGE_KEY);
      });
  };

  useEffect(() => {
    refreshCurrentUser();
  }, []);

  const activeArticleSlug = extractArticleSlug(currentRoute);
  const activeProfileIdentifier = currentRoute.startsWith('/u/')
    ? decodeURIComponent(currentRoute.slice(3).split('/')[0] || '')
    : '';
  const handleSelectAuthor = useCallback(
    (identifier: string) => {
      const clean = identifier.trim();
      if (!clean) return;
      setSelectedArticleSlug(null);
      setDirectArticle(null);
      navigate(`/u/${encodeURIComponent(clean)}`);
    },
    [navigate]
  );
  const activeArticle = directArticle;

  useEffect(() => {
    const suffix = siteCMS.brand.titleSuffix || `— ${siteCMS.brand.siteName}`;
    const defaultTitle = `${siteCMS.brand.siteName} — ${siteCMS.brand.siteTagline}`;
    const defaultDesc =
      siteCMS.footer.description ||
      'Kanal berita, riset teknologi, produk digital, dan tulisan kurasi redaksi serta kontributor di ADT Blog (sardeka.my.id).';
    const siteOrigin = 'https://www.sardeka.my.id';
    const siteJsonLdId = 'site-seo-jsonld';

    const upsertMeta = (attr: 'name' | 'property', key: string, content: string) => {
      let el = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.setAttribute('content', content);
    };

    if (activeArticle) {
      document.title = activeArticle.seo?.seoTitle || `${activeArticle.title} ${suffix}`;
      document.getElementById(siteJsonLdId)?.remove();
      return;
    }

    let pageTitle = defaultTitle;
    let pageDesc = defaultDesc;
    let shouldNoIndex = false;
    let canonicalUrl = `${siteOrigin}/`;

    if (currentRoute.startsWith('/login')) {
      pageTitle = `Log In ${suffix}`;
      shouldNoIndex = true;
    } else if (currentRoute.startsWith('/register')) {
      pageTitle = `Register ${suffix}`;
      shouldNoIndex = true;
    } else if (currentRoute.startsWith('/super-admin')) {
      pageTitle = `Super Admin Panel ${suffix}`;
      shouldNoIndex = true;
    } else if (currentRoute.startsWith('/admin')) {
      pageTitle = `Admin Panel ${suffix}`;
      shouldNoIndex = true;
    } else if (currentRoute.startsWith('/dashboard') || currentRoute.startsWith('/reader')) {
      pageTitle = `${siteCMS.navbar.dashboardLabel || 'Dashboard'} ${suffix}`;
      shouldNoIndex = true;
    } else if (currentRoute.startsWith('/write')) {
      pageTitle = `${siteCMS.navbar.writeLabel || 'Tulis Artikel'} ${suffix}`;
      shouldNoIndex = true;
    } else if (currentRoute.startsWith('/profile')) {
      pageTitle = `Profil Saya ${suffix}`;
      shouldNoIndex = true;
    } else if (currentRoute.startsWith('/peta-situs')) {
      pageTitle = `Peta Situs ${suffix}`;
      pageDesc = `Direktori halaman dan indeks artikel publik ${siteCMS.brand.siteName}.`;
      canonicalUrl = `${siteOrigin}/peta-situs`;
    } else if (currentRoute.startsWith('/u/')) {
      const cleanRoute = currentRoute.split('?')[0];
      pageTitle = `Profil Penulis ${suffix}`;
      canonicalUrl = `${siteOrigin}${cleanRoute}`;
    } else if (currentRoute.startsWith('/halaman/')) {
      const slug = currentRoute.replace('/halaman/', '').split('/')[0];
      const page = siteCMS.infoPages?.[slug] || INFO_PAGES[slug];
      pageTitle = `${page ? page.title : 'Halaman'} ${suffix}`;
      pageDesc = page?.subtitle || defaultDesc;
      canonicalUrl = `${siteOrigin}/halaman/${slug}`;
    } else {
      pageTitle = defaultTitle;
      canonicalUrl = `${siteOrigin}/`;
    }

    document.title = pageTitle;
    upsertMeta('name', 'description', pageDesc);
    upsertMeta('name', 'robots', shouldNoIndex ? 'noindex, nofollow' : 'index, follow');
    upsertMeta('property', 'og:site_name', siteCMS.brand.siteName);
    upsertMeta('property', 'og:type', 'website');
    upsertMeta('property', 'og:title', pageTitle);
    upsertMeta('property', 'og:description', pageDesc);
    upsertMeta('property', 'og:url', canonicalUrl);
    const ogSocialImage = resolveBrandFaviconURL(siteCMS.brand.faviconUrl, siteOrigin);
    upsertMeta('property', 'og:image', ogSocialImage);
    upsertMeta('name', 'twitter:image', ogSocialImage);

    let canonicalEl = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (shouldNoIndex) {
      canonicalEl?.remove();
    } else {
      if (!canonicalEl) {
        canonicalEl = document.createElement('link');
        canonicalEl.setAttribute('rel', 'canonical');
        document.head.appendChild(canonicalEl);
      }
      canonicalEl.setAttribute('href', canonicalUrl);
    }

    const isHomepage =
      canonicalUrl === `${siteOrigin}/` && !shouldNoIndex && !currentRoute.startsWith('/halaman/') && !currentRoute.startsWith('/peta-situs') && !currentRoute.startsWith('/u/');
    if (isHomepage) {
      let ldEl = document.getElementById(siteJsonLdId) as HTMLScriptElement | null;
      if (!ldEl) {
        ldEl = document.createElement('script');
        ldEl.id = siteJsonLdId;
        ldEl.type = 'application/ld+json';
        document.head.appendChild(ldEl);
      }
      ldEl.textContent = JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        name: siteCMS.brand.siteName,
        alternateName: 'sardeka.my.id',
        description: pageDesc,
        url: `${siteOrigin}/`,
        publisher: {
          '@type': 'Organization',
          name: siteCMS.brand.siteName,
          url: `${siteOrigin}/`,
          logo: {
            '@type': 'ImageObject',
            url: ogSocialImage,
          },
        },
      });
    } else {
      document.getElementById(siteJsonLdId)?.remove();
    }
  }, [currentRoute, activeArticle, siteCMS]);

  const seriesCountMap = useMemo(() => {
    const counts = new Map<string, number>();
    for (const art of articles) {
      const s = art.seriesSlug?.trim().toLowerCase();
      if (!s) continue;
      counts.set(s, (counts.get(s) || 0) + 1);
    }
    return counts;
  }, [articles]);

  const displayArticles = useMemo(() => {
    const parseReadMins = (rt?: string) => {
      const m = /\d+/.exec(rt || '');
      return m ? Number(m[0]) : 99;
    };
    let base = [...articles];
    if (!searchQuery.trim()) {
      // Collapse multi-part series into their earliest chapter on Beranda so 7 parts don't flood the grid
      const grouped = new Map<string, Article>();
      for (const art of base) {
        const s = art.seriesSlug?.trim().toLowerCase();
        if (!s) continue;
        const existing = grouped.get(s);
        if (!existing || (art.seriesOrder || 999) < (existing.seriesOrder || 999)) {
          grouped.set(s, art);
        }
      }
      const seenSeries = new Set<string>();
      base = base.filter((art) => {
        const s = art.seriesSlug?.trim().toLowerCase();
        if (!s) return true;
        if (seenSeries.has(s)) return false;
        seenSeries.add(s);
        return true;
      }).map((art) => {
        const s = art.seriesSlug?.trim().toLowerCase();
        if (!s) return art;
        return grouped.get(s) || art;
      });
    }
    switch (articleSortBy) {
      case 'most_liked':
        return base.sort((a, b) => {
          const diff = (b.likes || 0) - (a.likes || 0);
          return diff !== 0 ? diff : (b.views || 0) - (a.views || 0);
        });
      case 'most_viewed':
        return base.sort((a, b) => (b.views || 0) - (a.views || 0));
      case 'oldest':
        return base.sort(
          (a, b) => new Date(a.publishedAt).getTime() - new Date(b.publishedAt).getTime()
        );
      case 'shortest':
        return base.sort((a, b) => parseReadMins(a.readTime) - parseReadMins(b.readTime));
      case 'title_asc':
        return base.sort((a, b) => a.title.localeCompare(b.title, 'id-ID'));
      default:
        return base.sort(
          (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()
        );
    }
  }, [articles, articleSortBy, searchQuery]);

  useEffect(() => {
    setCurrentPage(1);
  }, [selectedCategory, searchQuery, articleSortBy]);

  const totalPages = Math.max(1, Math.ceil(displayArticles.length / ARTICLES_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);

  const paginatedArticles = useMemo(() => {
    const start = (safePage - 1) * ARTICLES_PER_PAGE;
    return displayArticles.slice(start, start + ARTICLES_PER_PAGE);
  }, [displayArticles, safePage]);

  const paginationItems = useMemo(() => {
    const items: Array<number | 'ellipsis'> = [];
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) items.push(i);
      return items;
    }
    items.push(1);
    if (safePage > 3) items.push('ellipsis');
    const start = Math.max(2, safePage - 1);
    const end = Math.min(totalPages - 1, safePage + 1);
    for (let i = start; i <= end; i++) items.push(i);
    if (safePage < totalPages - 2) items.push('ellipsis');
    items.push(totalPages);
    return items;
  }, [totalPages, safePage]);

  const handleUserUpgraded = useCallback(
    (updatedUser: User) => {
      setCurrentUser(updatedUser);
      localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(updatedUser));
      fetchArticles(searchQuery, selectedCategory, true);
      fetchBannerArticles();
    },
    [searchQuery, selectedCategory]
  );

  const visibleAds = useMemo(
    () => (currentUser?.subscriptionTier === 'premium' ? [] : activeAds),
    [activeAds, currentUser?.subscriptionTier]
  );

  const isDefaultCategoryLanding =
    !searchQuery.trim() &&
    articleSortBy === 'latest' &&
    (selectedCategory.toLowerCase() === 'view all' || selectedCategory.toLowerCase() === 'semua');

  const shouldSkipEmptyCampaigns = bootstrapData === null || bootstrapHasActiveCampaigns === false;

  const renderLandingLeaderboardSlot = (
    placement: 'landing_below_categories' | 'landing_after_categories',
    className: string
  ) => (
    <>
      <AdBannerSlot ads={visibleAds} placement={placement} className={className} />
      {currentUser?.subscriptionTier !== 'premium' && (
        <CampaignAdSlot
          placementKey={placement}
          skipIfEmpty={shouldSkipEmptyCampaigns}
          className={className}
        />
      )}
    </>
  );

  // Dedicated routes for /login, /register, and /admin
  const handleAuthExit = () => {
    const target =
      authReturnTo && !authReturnTo.startsWith('/login') && !authReturnTo.startsWith('/register')
        ? authReturnTo
        : '/';
    setAuthReturnTo('');
    navigate(target);
  };

  if (currentRoute === '/login' || currentRoute.startsWith('/login')) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <LoginPage
          onNavigate={navigate}
          onLoginSuccess={handleAuthSuccess}
          onBack={handleAuthExit}
          returnTo={authReturnTo}
        />
      </Suspense>
    );
  }

  if (currentRoute === '/register' || currentRoute.startsWith('/register')) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <RegisterPage
          onNavigate={navigate}
          onRegisterSuccess={handleAuthSuccess}
          onBack={handleAuthExit}
          returnTo={authReturnTo}
        />
      </Suspense>
    );
  }

  if (
    currentRoute === '/admin' ||
    currentRoute.startsWith('/admin') ||
    currentRoute === '/super-admin' ||
    currentRoute.startsWith('/super-admin')
  ) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <AdminDashboard
          token={authToken}
          currentUser={currentUser}
          onNavigate={navigate}
          onLogout={handleLogout}
          onPermissionsChanged={refreshCurrentUser}
          onAdsChanged={() => fetchActiveAds(true)}
          onHeroSettingsChanged={fetchHeroSettings}
          onCMSUpdated={onCMSUpdated}
          onPaywallSettingsChanged={() => {
            refreshPaywallSettings();
          }}
          onArticlesChanged={() => {
            fetchArticles(searchQuery, selectedCategory, true);
            fetchBannerArticles();
            fetchCategories();
          }}
        />
      </Suspense>
    );
  }

  if (currentRoute === '/reels' || currentRoute.startsWith('/reels/')) {
    const initialReelId = currentRoute.startsWith('/reels/')
      ? currentRoute.replace('/reels/', '').split('/')[0] || null
      : null;
    return (
      <Suspense fallback={<RouteFallback />}>
        <ReelsPage
          initialReelId={initialReelId}
          currentUser={currentUser}
          authToken={authToken}
          categories={categories}
          articles={articles}
          brand={siteCMS.brand}
          onBack={handleGoHome}
          onNavigate={navigate}
          onRequireLogin={() => navigate('/login')}
        />
      </Suspense>
    );
  }

  if (
    currentRoute === '/dashboard' ||
    currentRoute.startsWith('/dashboard') ||
    currentRoute === '/reader' ||
    currentRoute.startsWith('/reader')
  ) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <ReaderDashboard
          token={authToken}
          currentUser={currentUser}
          categories={categories}
          onNavigate={navigate}
          onLogout={handleLogout}
          onOpenUpgrade={() => setUpgradeModalOpen(true)}
          onAdsChanged={() => fetchActiveAds(true)}
          onArticlesChanged={() => {
            fetchArticles(searchQuery, selectedCategory, true);
            fetchBannerArticles();
            fetchCategories();
          }}
        />
        {upgradeModalOpen && (
          <UpgradePremiumModal
            isOpen={upgradeModalOpen}
            authToken={authToken}
            currentUser={currentUser}
            onClose={() => setUpgradeModalOpen(false)}
            onLoginClick={() => navigate('/login')}
            onUpgraded={handleUserUpgraded}
          />
        )}
      </Suspense>
    );
  }

  const navCategories = categories
    .filter((c) => c.id !== 'all' && c.name.toLowerCase() !== 'view all' && c.name.toLowerCase() !== 'semua')
    .map((c) => c.name);

  const activeKey = currentRoute.startsWith('/profile')
    ? 'profile'
    : currentRoute.startsWith('/write')
      ? 'write'
      : currentRoute.startsWith('/halaman')
        ? 'page'
        : activeArticleSlug
          ? 'article'
          : popularActive
            ? 'popular'
            : selectedCategory !== 'View all'
              ? selectedCategory
              : 'home';

  const scrollToArticleList = () => {
    window.setTimeout(() => {
      document.getElementById('daftar-artikel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 120);
  };

  const handleNavCategory = (cat: string) => {
    setPopularActive(false);
    setSelectedCategory(cat);
    setSearchQuery('');
    setSelectedArticleSlug(null);
    setDirectArticle(null);
    navigate('/');
    if (cat !== 'View all') scrollToArticleList();
  };

  const handleSelectPopular = () => {
    setPopularActive(true);
    setArticleSortBy('most_viewed');
    setSelectedCategory('View all');
    setSearchQuery('');
    setSelectedArticleSlug(null);
    setDirectArticle(null);
    navigate('/');
    scrollToArticleList();
  };

  const handleOpenCreate = () => {
    setPopularActive(false);
    navigate('/write');
  };

  const infoPageSlug = currentRoute.startsWith('/halaman/')
    ? currentRoute.replace('/halaman/', '').split('/')[0]
    : null;

  return (
    <div className="min-h-screen flex flex-col bg-[#FFFFFF] text-[#101828]">

      {/* Top Navbar */}
      <Navbar
        activeKey={activeKey}
        categories={navCategories}
        currentUser={currentUser}
        authToken={authToken}
        onLogout={handleLogout}
        onSearch={(q) => {
          setPopularActive(false);
          setSearchQuery(q);
          if (q.trim() !== '' && currentRoute !== '/') navigate('/');
        }}
        searchQuery={searchQuery}
        onOpenCreate={handleOpenCreate}
        onSelectCategory={handleNavCategory}
        onSelectPopular={handleSelectPopular}
        onGoHome={handleGoHome}
        onNavigate={navigate}
        onOpenPaywallSettings={() => setPaywallModalOpen(true)}
        onOpenApplyAd={() => navigate(!currentUser || !authToken ? '/login' : '/dashboard/iklan')}
        onOpenAdminAdManager={() => setAdminAdManagerOpen(true)}
      />

      {/* Main Body with top padding for floating navbar */}
      <main className="flex-1 pt-20 sm:pt-28">
        {currentRoute === '/profile' || currentRoute.startsWith('/profile') ? (
          <Suspense fallback={<RouteFallback />}>
            <ProfilePage
              currentUser={currentUser}
              authToken={authToken}
              myArticles={myArticles}
              onUserUpdated={(updatedUser) => {
                setCurrentUser(updatedUser);
                localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(updatedUser));
                fetchArticles(searchQuery, selectedCategory, true);
                fetchBannerArticles();
              }}
              onOpenUpgrade={() => setUpgradeModalOpen(true)}
              onNavigate={navigate}
              onSelectArticle={handleSelectArticle}
              onLogout={handleLogout}
            />
          </Suspense>
        ) : activeProfileIdentifier ? (
          <Suspense fallback={<RouteFallback />}>
            <PublicProfilePage
              identifier={activeProfileIdentifier}
              currentUser={currentUser}
              authToken={authToken}
              onBack={handleGoHome}
              onSelectArticle={handleSelectArticle}
              onSelectReel={(reelId) => navigate(`/reels/${reelId}`)}
              onSelectProfile={handleSelectAuthor}
              onRequireLogin={() => navigate('/login')}
              onProfileUpdated={(updatedUser) => {
                setCurrentUser(updatedUser);
                localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(updatedUser));
                fetchArticles(searchQuery, selectedCategory, true);
                fetchBannerArticles();
              }}
            />
          </Suspense>
        ) : currentRoute === '/peta-situs' || currentRoute.startsWith('/peta-situs') ? (
          <Suspense fallback={<RouteFallback />}>
            <InteractiveSitemapPage
              articles={articles}
              categories={categories}
              onBack={handleGoHome}
              onSelectArticle={handleSelectArticle}
              onSelectCategory={(cat) => {
                setSelectedCategory(cat);
                navigate('/');
              }}
              onSelectAuthor={handleSelectAuthor}
              onNavigate={navigate}
            />
          </Suspense>
        ) : infoPageSlug !== null ? (
          <Suspense fallback={<RouteFallback />}>
            <InfoPage
              slug={infoPageSlug}
              onBack={handleGoHome}
              onNavigate={navigate}
              onOpenCreate={handleOpenCreate}
            />
          </Suspense>
        ) : currentRoute === '/write' || currentRoute.startsWith('/write') ? (
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-10 space-y-5 sm:space-y-8">
            {!currentUser ? (
              <div className="max-w-lg mx-auto bg-white rounded-3xl border border-[#EAECF0] shadow-sm p-6 sm:p-8 text-center space-y-4 my-6">
                <h1 className="text-xl sm:text-2xl font-bold text-[#101828]">
                  Masuk untuk Mulai Menulis
                </h1>
                <p className="text-sm text-[#475467] leading-relaxed">
                  Daftar sebagai <strong>Pembaca</strong> atau masuk dengan akunmu. Artikel kiriman Pembaca akan melewati konfirmasi Admin sebelum tayang ke publik.
                </p>
                <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => navigate('/login')}
                    className="min-h-[44px] flex-1 px-5 py-2.5 rounded-full bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-sm font-semibold cursor-pointer"
                  >
                    Log In
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/register')}
                    className="min-h-[44px] flex-1 px-5 py-2.5 rounded-full border border-[#D0D5DD] hover:bg-[#F9FAFB] text-sm font-semibold text-[#344054] cursor-pointer"
                  >
                    Daftar Pembaca
                  </button>
                </div>
              </div>
            ) : !hasPermission(currentUser, 'articles:create') ? (
              <div className="max-w-lg mx-auto bg-white rounded-3xl border border-[#EAECF0] shadow-sm p-6 sm:p-8 text-center space-y-4 my-6">
                <h1 className="text-xl font-bold text-[#101828]">Akses Menulis Dinonaktifkan</h1>
                <p className="text-sm text-[#475467] leading-relaxed">
                  Role kamu saat ini belum memiliki izin <code>articles:create</code> berdasarkan pengaturan RBAC admin.
                </p>
                <button
                  type="button"
                  onClick={handleGoHome}
                  className="min-h-[44px] px-5 py-2.5 rounded-full bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-sm font-semibold cursor-pointer"
                >
                  Kembali ke Blog
                </button>
              </div>
            ) : pendingSubmittedArticle ? (
              <div className="max-w-xl mx-auto bg-white rounded-3xl border border-[#EAECF0] shadow-sm p-6 sm:p-8 space-y-4 my-4">
                <span className="inline-flex items-center px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-800">
                  Menunggu Konfirmasi Admin
                </span>
                <h1 className="text-xl sm:text-2xl font-bold text-[#101828]">
                  Artikel Terkirim untuk Moderasi
                </h1>
                <p className="text-sm text-[#475467] leading-relaxed">
                  Artikel berjudul <strong>&ldquo;{pendingSubmittedArticle.title}&rdquo;</strong> sudah kami terima. Admin akan meninjau kontennya terlebih dahulu sebelum tampil di halaman utama blog.
                </p>
                <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setPendingSubmittedArticle(null)}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-sm font-semibold cursor-pointer"
                  >
                    Tulis Artikel Lain
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPendingSubmittedArticle(null);
                      handleGoHome();
                    }}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl border border-[#D0D5DD] text-sm font-semibold text-[#344054] hover:bg-[#F9FAFB] cursor-pointer"
                  >
                    Kembali ke Blog
                  </button>
                </div>
              </div>
            ) : (
              <>
                {myArticles.length > 0 && (
                  <div className="inline-flex p-1 rounded-xl bg-[#F2F4F7] border border-[#EAECF0]">
                    <button
                      type="button"
                      onClick={() => setWriteTab('compose')}
                      className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${writeTab === 'compose'
                          ? 'bg-white text-[#101828] shadow-xs'
                          : 'text-[#667085] hover:text-[#101828]'
                        }`}
                    >
                      Tulis Artikel Baru
                    </button>
                    <button
                      type="button"
                      onClick={() => setWriteTab('history')}
                      className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${writeTab === 'history'
                          ? 'bg-white text-[#101828] shadow-xs'
                          : 'text-[#667085] hover:text-[#101828]'
                        }`}
                    >
                      Artikel Saya ({myArticles.length})
                    </button>
                  </div>
                )}

                {writeTab === 'compose' || myArticles.length === 0 ? (
                  <Suspense fallback={<RouteFallback />}>
                    <ArticleEditor
                      currentUser={currentUser}
                      authToken={authToken}
                      categories={navCategories}
                      backLabel="Kembali ke Beranda"
                      onCancel={handleGoHome}
                      onSaved={(newArt) => handleArticleCreated(newArt)}
                      onOpenTerms={() => navigate('/halaman/syarat-ketentuan')}
                    />
                  </Suspense>
                ) : (
                  <div className="bg-white rounded-2xl border border-[#EAECF0] overflow-hidden">
                    <div className="px-5 py-4 border-b border-[#EAECF0] flex flex-wrap items-center justify-between gap-3">
                      <h2 className="text-sm font-bold text-[#101828]">
                        Riwayat Kiriman Artikel Anda ({myArticles.length})
                      </h2>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => navigate('/dashboard/artikel')}
                          className="text-xs font-semibold text-[#475467] hover:text-[#101828] cursor-pointer"
                        >
                          Buka Dashboard &amp; Views →
                        </button>
                        <button
                          type="button"
                          onClick={() => setWriteTab('compose')}
                          className="text-xs font-semibold text-[#101828] hover:underline cursor-pointer"
                        >
                          + Tulis Artikel Baru
                        </button>
                      </div>
                    </div>
                    <div className="divide-y divide-[#EAECF0]">
                      {myArticles.map((item) => (
                        <div
                          key={item.id}
                          className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-[#101828] truncate">
                              {item.title}
                            </div>
                            <div className="text-xs text-[#667085] mt-0.5">
                              {item.category} •{' '}
                              {new Date(item.publishedAt).toLocaleDateString('id-ID', {
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric',
                              })}{' '}
                              • {(item.views || 0).toLocaleString('id-ID')} dibaca
                              {item.reviewNote && (
                                <span className="text-rose-600 ml-2">
                                  • Catatan admin: {item.reviewNote}
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span
                              className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${item.status === 'draft'
                                  ? 'bg-slate-100 text-slate-700 border-slate-200'
                                  : item.status === 'pending'
                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                    : item.status === 'rejected'
                                      ? 'bg-rose-50 text-rose-700 border-rose-200'
                                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                }`}
                            >
                              {item.status === 'draft'
                                ? 'Draf'
                                : item.status === 'pending'
                                  ? 'Menunggu Konfirmasi'
                                  : item.status === 'rejected'
                                    ? 'Ditolak'
                                    : 'Tayang'}
                            </span>
                            {item.status === 'published' && (
                              <button
                                type="button"
                                onClick={() => handleSelectArticle(item.slug)}
                                className="text-xs font-semibold text-[#101828] hover:underline cursor-pointer"
                              >
                                Lihat →
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        ) : activeArticleSlug ? (
          activeArticle ? (
            <Suspense fallback={<RouteFallback />}>
              <ArticleDetail
                article={activeArticle}
                onBack={handleGoHome}
                onSelectArticle={handleSelectArticle}
                onSelectAuthor={handleSelectAuthor}
                onSelectTag={(tag) => {
                  setSearchQuery(tag);
                  setSelectedCategory('View all');
                  setSelectedArticleSlug(null);
                  setDirectArticle(null);
                  navigate('/');
                }}
                allArticles={
                  articles.length >= 4
                    ? articles
                    : bannerArticles.length > 0
                      ? bannerArticles
                      : articles
                }
                readSlugs={readSlugs}
                activeAds={visibleAds}
                paywallLimit={freeLimit}
                seriesParts={seriesParts}
                currentUser={currentUser}
                authToken={authToken}
                onLoginClick={() => navigate('/login')}
                onRegisterClick={() => navigate('/register')}
                onUpgradeClick={() => setUpgradeModalOpen(true)}
                onArticleLiked={(articleId, likes, likedByMe) => {
                  setDirectArticle((prev) =>
                    prev && prev.id === articleId ? { ...prev, likes, likedByMe } : prev
                  );
                  setArticles((prev) =>
                    prev.map((a) => (a.id === articleId ? { ...a, likes, likedByMe } : a))
                  );
                  setBannerArticles((prev) =>
                    prev.map((a) => (a.id === articleId ? { ...a, likes, likedByMe } : a))
                  );
                }}
              />
            </Suspense>
          ) : articleLoading ? (
            <div
              aria-busy="true"
              aria-label="Memuat detail artikel"
              className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-6"
            >
              <div className="h-9 w-32 rounded-full skeleton" />
              <div className="flex items-center gap-3">
                <div className="h-6 w-24 rounded-full skeleton" />
                <div className="h-5 w-28 rounded-full skeleton" />
              </div>
              <div className="space-y-3">
                <div className="h-9 sm:h-11 w-full rounded-xl skeleton" />
                <div className="h-9 sm:h-11 w-3/4 rounded-xl skeleton" />
              </div>
              <div className="aspect-[16/9] rounded-2xl sm:rounded-3xl skeleton" />
              <div className="space-y-3 pt-2">
                <div className="h-4 w-full rounded-md skeleton" />
                <div className="h-4 w-11/12 rounded-md skeleton" />
                <div className="h-4 w-5/6 rounded-md skeleton" />
                <div className="h-4 w-full rounded-md skeleton" />
                <div className="h-4 w-2/3 rounded-md skeleton" />
              </div>
            </div>
          ) : articleFetchError ? (
            <div className="py-20 sm:py-24 text-center max-w-lg mx-auto px-4">
              <p className="text-4xl mb-3">⚠️</p>
              <h3 className="text-xl sm:text-2xl font-bold text-[#101828]">Gagal Memuat Artikel</h3>
              <p className="text-sm text-[#475467] mt-2 leading-relaxed">
                {articleFetchError}. Silakan coba muat ulang.
              </p>
              <div className="mt-6 flex items-center justify-center gap-3">
                <button
                  onClick={() => setArticleRetryNonce((n) => n + 1)}
                  className="min-h-[44px] px-6 py-2.5 bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-sm font-semibold rounded-full hover:bg-[#1D2939] transition-all cursor-pointer shadow-xs active:scale-95"
                >
                  Coba Lagi
                </button>
                <button
                  onClick={handleGoHome}
                  className="min-h-[44px] px-6 py-2.5 bg-white border border-[#D0D5DD] text-[#344054] text-sm font-semibold rounded-full hover:bg-[#F9FAFB] transition-all cursor-pointer"
                >
                  Kembali ke Beranda
                </button>
              </div>
            </div>
          ) : (
            <div className="py-20 sm:py-24 text-center max-w-lg mx-auto px-4">
              <p className="text-4xl mb-3">📄</p>
              <h3 className="text-xl sm:text-2xl font-bold text-[#101828]">Artikel Tidak Ditemukan</h3>
              <p className="text-sm text-[#475467] mt-2 leading-relaxed">
                Artikel dengan slug <code className="bg-gray-100 text-pink-600 px-2 py-0.5 rounded font-mono text-xs break-all">{activeArticleSlug}</code> tidak ditemukan atau telah dipindahkan.
              </p>
              <button
                onClick={handleGoHome}
                className="mt-6 min-h-[44px] px-6 py-2.5 bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-sm font-semibold rounded-full hover:bg-[#1D2939] transition-all cursor-pointer shadow-xs active:scale-95"
              >
                Kembali ke Beranda Blog
              </button>
            </div>
          )
        ) : (
          <>
            <h1 className="sr-only">
              {siteCMS.brand.siteName} — {siteCMS.brand.siteTagline}
            </h1>
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-3 sm:pt-4">

            <AdBannerSlot
              ads={visibleAds}
              placement="landing_top_leaderboard"
              className="mb-5 sm:mb-6"
            />

            {/* 5-Category Latest Article Banner Slider */}
            <HeroBannerSlider
              articles={bannerArticles.length > 0 ? bannerArticles : articles}
              categories={categories}
              settings={heroSettings}
              loading={loading && bannerArticles.length === 0}
              onSelectArticle={handleSelectArticle}
              onSelectCategory={(cat) => {
                setSelectedCategory(cat);
                setSelectedArticleSlug(null);
                scrollToArticleList();
              }}
            />

            <AdBannerSlot
              ads={visibleAds}
              placement="landing_below_hero"
              className="mb-6 sm:mb-8"
            />

            {/* Category Filter Tabs + Compact Sort Select */}
            <div id="daftar-artikel" className="scroll-mt-24 sm:scroll-mt-28">
              <CategoryFilter
                categories={categories}
                selectedCategory={selectedCategory}
                onSelectCategory={(cat) => {
                  setSelectedCategory(cat);
                  setSelectedArticleSlug(null);
                }}
                sortBy={articleSortBy}
                onChangeSort={(nextSort) => {
                  setArticleSortBy(nextSort);
                  setPopularActive(nextSort === 'most_viewed');
                }}
              />
            </div>

            {/* Posisi Iklan 1: Tepat di bawah navigasi kategori & di atas kategori pertama */}
            {renderLandingLeaderboardSlot('landing_below_categories', 'mb-6 sm:mb-8')}

            {/* If searching, show search query title */}
            {searchQuery && (
              <div className="mb-5 sm:mb-6 flex items-center justify-between gap-3">
                <h2 className="text-lg sm:text-xl font-bold text-[#101828] truncate">
                  Hasil pencarian "{searchQuery}"
                </h2>
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-xs font-semibold text-[#475467] hover:text-[#101828] shrink-0 cursor-pointer"
                >
                  Hapus
                </button>
              </div>
            )}

            {/* Article Cards 2-Column Grid (matching Untitled UI design) */}
            {loading ? (
              <div
                aria-busy="true"
                aria-label="Memuat daftar artikel"
                className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-10 sm:gap-y-14 mb-12 sm:mb-20"
              >
                {[0, 1, 2, 3].map((idx) => (
                  <div key={idx} className="flex flex-col">
                    <div className="relative aspect-[16/10] overflow-hidden rounded-2xl skeleton mb-4 sm:mb-5">
                      <div className="absolute inset-x-0 bottom-0 px-4 py-3 sm:px-6 sm:py-4 flex items-center justify-between gap-3 border-t border-white/40 bg-white/30">
                        <div className="space-y-1.5">
                          <div className="h-3.5 w-28 rounded bg-white/70" />
                          <div className="h-3 w-20 rounded bg-white/55" />
                        </div>
                        <div className="h-4 w-20 rounded bg-white/65" />
                      </div>
                    </div>
                    <div className="space-y-2.5">
                      <div className="h-6 sm:h-7 w-11/12 rounded-lg skeleton" />
                      <div className="h-6 sm:h-7 w-2/3 rounded-lg skeleton" />
                      <div className="h-4 w-full rounded-md skeleton mt-3" />
                      <div className="h-4 w-4/5 rounded-md skeleton" />
                      <div className="h-4 w-24 rounded-md skeleton mt-4" />
                    </div>
                  </div>
                ))}
              </div>
            ) : displayArticles.length === 0 ? (
              <div className="py-12 sm:py-16 text-center bg-white rounded-2xl border border-[#EAECF0] p-6 sm:p-8 my-6">
                <p className="text-base font-semibold text-[#101828]">{siteCMS.landing.emptyTitle}</p>
                <p className="text-sm text-[#475467] mt-1">{siteCMS.landing.emptySubtitle}</p>
                <button
                  onClick={handleGoHome}
                  className="mt-4 min-h-[44px] px-5 py-2 text-xs font-semibold text-white bg-[#0C111D] rounded-full hover:bg-[#1D2939] transition-colors cursor-pointer"
                >
                  {siteCMS.landing.emptyResetLabel}
                </button>
              </div>
            ) : isDefaultCategoryLanding ? (
              <>
                {currentUser?.subscriptionTier !== 'premium' && (
                  <CampaignAdSlot
                    placementKey="landing_below_hero"
                    skipIfEmpty={shouldSkipEmptyCampaigns}
                    className="hidden md:flex mb-8"
                  />
                )}
                <LandingCategoryShowcase
                  articles={articles}
                  categories={categories}
                  seriesCountMap={seriesCountMap}
                  onSelectArticle={handleSelectArticle}
                  onSelectCategory={(catName) => {
                    setSelectedCategory(catName);
                    setSelectedArticleSlug(null);
                    scrollToArticleList();
                  }}
                  onSelectAuthor={handleSelectAuthor}
                  betweenFirstAndSecond={
                    <>
                      <AdBannerSlot
                        ads={visibleAds}
                        placement="landing_between_grid"
                        className="my-2"
                      />
                      {currentUser?.subscriptionTier !== 'premium' && (
                        <CampaignAdSlot
                          placementKey="landing_mobile_feed"
                          skipIfEmpty={shouldSkipEmptyCampaigns}
                          className="md:hidden my-2"
                        />
                      )}
                    </>
                  }
                  afterLastCategory={renderLandingLeaderboardSlot(
                    'landing_after_categories',
                    'mt-8 sm:mt-10'
                  )}
                />
              </>
            ) : pickAdForSlot(visibleAds, 'landing_between_grid', undefined, true) ? (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-10 sm:gap-y-14 mb-8 sm:mb-12">
                  {paginatedArticles.slice(0, 2).map((art) => (
                    <ArticleCard
                      key={art.id}
                      article={art}
                      onSelectArticle={handleSelectArticle}
                    />
                  ))}
                </div>
                <AdBannerSlot
                  ads={visibleAds}
                  placement="landing_between_grid"
                  className="mb-10 sm:mb-14"
                />
                {paginatedArticles.length > 2 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-10 sm:gap-y-14 mb-10 sm:mb-12">
                    {paginatedArticles.slice(2).map((art) => (
                      <ArticleCard
                        key={art.id}
                        article={art}
                        onSelectArticle={handleSelectArticle}
                      />
                    ))}
                  </div>
                )}
              </>
            ) : (
              <>
                {currentUser?.subscriptionTier !== 'premium' && (
                  <CampaignAdSlot
                    placementKey="landing_below_hero"
                    skipIfEmpty={shouldSkipEmptyCampaigns}
                    className="hidden md:flex mb-8"
                  />
                )}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-10 sm:gap-y-14 mb-8 sm:mb-12">
                  {paginatedArticles.slice(0, 2).map((art) => (
                    <ArticleCard
                      key={art.id}
                      article={art}
                      seriesCount={
                        !searchQuery.trim() && art.seriesSlug
                          ? seriesCountMap.get(art.seriesSlug.toLowerCase())
                          : undefined
                      }
                      onSelectArticle={handleSelectArticle}
                      onSelectAuthor={handleSelectAuthor}
                    />
                  ))}
                </div>
                {currentUser?.subscriptionTier !== 'premium' && paginatedArticles.length > 2 && (
                  <CampaignAdSlot
                    placementKey="landing_mobile_feed"
                    skipIfEmpty={shouldSkipEmptyCampaigns}
                    className="md:hidden mb-8"
                  />
                )}
                {paginatedArticles.length > 2 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-10 sm:gap-y-14 mb-10 sm:mb-12">
                    {paginatedArticles.slice(2).map((art) => (
                      <ArticleCard
                        key={art.id}
                        article={art}
                        seriesCount={
                          !searchQuery.trim() && art.seriesSlug
                            ? seriesCountMap.get(art.seriesSlug.toLowerCase())
                            : undefined
                        }
                        onSelectArticle={handleSelectArticle}
                        onSelectAuthor={handleSelectAuthor}
                      />
                    ))}
                  </div>
                )}
              </>
            )}

            {/* Beranda Pagination 1 2 3 */}
            {!loading && !isDefaultCategoryLanding && displayArticles.length > 0 && totalPages > 1 && (
              <nav
                aria-label="Navigasi halaman artikel"
                className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-6 border-t border-[#E7E2D8] mb-12 sm:mb-20"
              >
                <span className="text-xs sm:text-sm text-[#667085] font-medium">
                  Halaman <strong className="text-[#101828]">{safePage}</strong> dari{' '}
                  <strong className="text-[#101828]">{totalPages}</strong> • Total{' '}
                  <strong className="text-[#101828]">{displayArticles.length}</strong> artikel
                </span>

                <div className="flex items-center gap-1.5 flex-wrap justify-center">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => {
                      setCurrentPage((p) => Math.max(1, p - 1));
                      scrollToArticleList();
                    }}
                    className="min-h-[40px] inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs sm:text-sm font-semibold text-[#344054] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span className="hidden sm:inline">Sebelumnya</span>
                  </button>

                  {paginationItems.map((item, idx) =>
                    item === 'ellipsis' ? (
                      <span
                        key={`dots-${idx}`}
                        className="px-2 text-sm text-[#667085] select-none"
                      >
                        …
                      </span>
                    ) : (
                      <button
                        key={item}
                        type="button"
                        onClick={() => {
                          setCurrentPage(item);
                          scrollToArticleList();
                        }}
                        aria-current={safePage === item ? 'page' : undefined}
                        className={`min-w-[40px] min-h-[40px] px-3 py-1.5 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer ${safePage === item
                            ? 'bg-[#101828] text-white shadow-xs'
                            : 'bg-white border border-[#D0D5DD] text-[#344054] hover:bg-[#F9FAFB]'
                          }`}
                      >
                        {item}
                      </button>
                    )
                  )}

                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => {
                      setCurrentPage((p) => Math.min(totalPages, p + 1));
                      scrollToArticleList();
                    }}
                    className="min-h-[40px] inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs sm:text-sm font-semibold text-[#344054] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                  >
                    <span className="hidden sm:inline">Berikutnya</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </nav>
            )}

            {/* Posisi Iklan 2 saat mode grid / kategori terfilter */}
            {!loading &&
              !isDefaultCategoryLanding &&
              renderLandingLeaderboardSlot('landing_after_categories', 'mb-8 sm:mb-10')}

            </div>

            <LandingReelsShelf
              authToken={authToken}
              initialReels={bootstrapData === false ? undefined : bootstrapReels}
              onSelectReel={(reelId) => navigate(`/reels/${reelId}`)}
              onOpenAllReels={() => navigate('/reels')}
            />

            {!loading && isDefaultCategoryLanding && (
              <LandingLatestNewsGrid
                articles={articles}
                seriesCountMap={seriesCountMap}
                onSelectArticle={handleSelectArticle}
              />
            )}
          </>
        )}
      </main>

      {!(currentRoute === '/write' || currentRoute.startsWith('/write')) &&
        (() => {
          const isHomeFeedView =
            currentRoute === '/' && !activeArticleSlug && infoPageSlug === null && !isCmsPreview;
          const shortcutEligibleOnHome =
            isHomeFeedView && !shortcutTurnDone && !shouldSuppressShortcutPrompt();
          const hasBlockingModalOnPublic =
            landingPopupVisible ||
            paywallModalOpen ||
            applyAdOpen ||
            upgradeModalOpen ||
            adReportOpen;
          const showReadingQuotaBadge =
            !currentUser &&
            paywallEnabled &&
            settingsLoaded &&
            !hasBlockingModalOnPublic &&
            !shortcutEligibleOnHome &&
            (activeArticleSlug ? Boolean(activeArticle && !activeArticle.isLocked) : usedCount > 0);

          return (
            <>
              {!activeArticleSlug && infoPageSlug === null && (
                <LandingPopupAd ads={visibleAds} onVisibilityChange={setLandingPopupVisible} />
              )}
              {activeArticleSlug && activeArticle && (
                <ArticleFloatingAd
                  ads={visibleAds}
                  category={activeArticle.category}
                  articleSlug={activeArticle.slug}
                />
              )}
              <DesktopFloatingAd ads={visibleAds} />
              <BottomStickyAd
                ads={visibleAds}
                category={activeArticle?.category}
                articleSlug={activeArticle?.slug}
                onVisibilityChange={setBottomStickyAdVisible}
              />
              {showReadingQuotaBadge && (
                <ReadingQuotaBadge
                  key={activeArticleSlug || 'home'}
                  usedCount={usedCount}
                  remaining={remainingQuota}
                  freeLimit={freeLimit}
                  liftForBottomBar={bottomStickyAdVisible}
                  onRegister={() => navigate('/register')}
                  onLogin={() => navigate('/login')}
                />
              )}
              <ShortcutPromptBanner
                visibleOnRoute={isHomeFeedView}
                blockedByModal={hasBlockingModalOnPublic}
                liftForBottomBar={bottomStickyAdVisible}
                onTurnFinished={() => setShortcutTurnDone(true)}
              />
            </>
          );
        })()}

      <Suspense fallback={null}>
        {paywallModalOpen && (
          <AdminSettingsModal
            isOpen={paywallModalOpen}
            token={authToken}
            initialSettings={paywallSettings}
            onClose={() => setPaywallModalOpen(false)}
            onSaved={(next) => {
              setPaywallSettings(next);
            }}
          />
        )}

        {applyAdOpen && (
          <ApplyAdModal
            isOpen={applyAdOpen}
            authToken={authToken}
            onClose={() => setApplyAdOpen(false)}
            onActivated={() => {
              fetchActiveAds();
            }}
            onOpenReport={(secretToken) => {
              setAdReportToken(secretToken);
              setAdReportOpen(true);
            }}
          />
        )}

        {adReportOpen && (
          <AdReportModal
            isOpen={adReportOpen}
            initialToken={adReportToken}
            onClose={() => {
              setAdReportOpen(false);
              if (currentRoute.startsWith('/sponsor/report')) {
                navigate('/');
              }
            }}
          />
        )}

        {upgradeModalOpen && (
          <UpgradePremiumModal
            isOpen={upgradeModalOpen}
            authToken={authToken}
            currentUser={currentUser}
            onClose={() => setUpgradeModalOpen(false)}
            onLoginClick={() => navigate('/login')}
            onUpgraded={handleUserUpgraded}
          />
        )}

        {adminAdManagerOpen && (
          <AdminAdManagerModal
            isOpen={adminAdManagerOpen}
            token={authToken}
            onClose={() => setAdminAdManagerOpen(false)}
            onChanged={() => {
              fetchActiveAds();
            }}
            onOpenReport={(secretToken) => {
              setAdReportToken(secretToken);
              setAdReportOpen(true);
            }}
          />
        )}

        {currentUser && setPasswordModalOpen && (
          <SetPasswordModal
            isOpen={setPasswordModalOpen}
            authToken={authToken}
            user={currentUser}
            onComplete={(updatedUser) => {
              setCurrentUser(updatedUser);
              localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(updatedUser));
              setSetPasswordModalOpen(false);
            }}
            onSkip={() => setSetPasswordModalOpen(false)}
          />
        )}
      </Suspense>
      {/* Footer */}
      <Footer
        categories={navCategories}
        onNavigate={navigate}
        onGoHome={handleGoHome}
        onSelectCategory={handleNavCategory}
        onSelectPopular={handleSelectPopular}
        onOpenCreate={handleOpenCreate}
        onOpenApplyAd={() => navigate(!currentUser || !authToken ? '/login' : '/dashboard/iklan')}
        onOpenAdReport={() => {
          setAdReportToken('');
          setAdReportOpen(true);
        }}
        isLoggedIn={!!currentUser}
      />
    </div>
  );
}
