import React, { useState, useEffect, useCallback, useMemo } from 'react';
import type { Article, Category, User, SponsorAd } from '../types';
import { ROLE_LABELS, isAdminRole, hasPermission, getRoleHomePath, AD_PLACEMENT_OPTIONS } from '../types';
import { ArticleEditor, ARTICLE_CATEGORY_OPTIONS } from './ArticleEditor';
import { ApplyAdModal } from './ApplyAdModal';
import { AdReportModal } from './AdReportModal';
import { CreatorRevenueCard } from './CreatorRevenueCard';
import { NotificationBell } from './NotificationBell';
import { useSiteCMS } from '../context/SiteCMSContext';
import {
  LayoutDashboard,
  FileText,
  PenSquare,
  Megaphone,
  Eye,
  Clock,
  CheckCircle2,
  XCircle,
  Search,
  Pencil,
  Trash2,
  ExternalLink,
  LogOut,
  RefreshCw,
  Menu,
  X,
  ChevronLeft,
  Globe,
  User as UserIcon,
  Plus,
  TrendingUp,
  AlertCircle,
  Crown,
  BarChart3,
  Copy,
  Check,
} from 'lucide-react';

interface ReaderDashboardProps {
  token: string;
  currentUser: User | null;
  categories: Category[];
  onNavigate: (path: string) => void;
  onLogout: () => void;
  onOpenUpgrade?: () => void;
  onArticlesChanged: () => void;
  onAdsChanged?: () => void;
}

type ReaderTab = 'overview' | 'articles' | 'write' | 'ads';
type StatusFilter = 'all' | 'published' | 'pending' | 'draft' | 'rejected';

const VALID_TABS: ReaderTab[] = ['overview', 'articles', 'write', 'ads'];

const READER_TAB_SLUGS: Record<ReaderTab, string> = {
  overview: '',
  articles: 'artikel',
  write: 'tulis',
  ads: 'iklan',
};

const READER_SLUG_TO_TAB: Record<string, ReaderTab> = {
  '': 'overview',
  overview: 'overview',
  ringkasan: 'overview',
  articles: 'articles',
  artikel: 'articles',
  write: 'write',
  tulis: 'write',
  ads: 'ads',
  iklan: 'ads',
};

const readTabFromUrl = (): ReaderTab => {
  const pathname = window.location.pathname.replace(/\/+$/, '');
  const parts = pathname.split('/').filter(Boolean);
  const slug = (parts[1] || '').toLowerCase();
  if (slug && READER_SLUG_TO_TAB[slug]) {
    return READER_SLUG_TO_TAB[slug];
  }
  const param = new URLSearchParams(window.location.search).get('tab') as ReaderTab | null;
  return param && VALID_TABS.includes(param) ? param : 'overview';
};

const TAB_META: Record<ReaderTab, { title: string; subtitle: string }> = {
  overview: {
    title: 'Dashboard',
    subtitle: 'Pantau performa artikel, jumlah pembaca, dan status konfirmasi tulisan Anda.',
  },
  articles: {
    title: 'Artikel Saya',
    subtitle: 'Lihat jumlah pembaca tiap artikel, lanjutkan draf, atau revisi tulisan yang ditolak.',
  },
  write: {
    title: 'Tulis Artikel',
    subtitle: 'Buat tulisan baru atau simpan sebagai draf sebelum dikirim ke redaksi.',
  },
  ads: {
    title: 'Iklan Saya',
    subtitle: 'Ajukan iklan sponsor, pantau status persetujuan, views, klik, dan sisa kuota tayang.',
  },
};

const READER_PLACEMENT_LABELS: Record<string, string> = {
  all: 'Semua Area (Beranda, Artikel & Popup)',
  article_all: 'Di Halaman Artikel',
  landing_all: 'Di Halaman Beranda',
  popup_all: 'Popup / Mengambang',
  'in-article': 'In-Article Banner',
  sidebar: 'Sidebar Artikel',
  ...Object.fromEntries(AD_PLACEMENT_OPTIONS.map((o) => [o.key, o.label])),
};

export const ReaderDashboard: React.FC<ReaderDashboardProps> = ({
  token,
  currentUser,
  categories,
  onNavigate,
  onLogout,
  onOpenUpgrade,
  onArticlesChanged,
  onAdsChanged,
}) => {
  const cms = useSiteCMS();
  const [activeTab, setActiveTab] = useState<ReaderTab>(readTabFromUrl);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const [articles, setArticles] = useState<Article[]>([]);
  const [sponsorAds, setSponsorAds] = useState<SponsorAd[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingAds, setLoadingAds] = useState(false);
  const [applyAdOpen, setApplyAdOpen] = useState(false);
  const [reportToken, setReportToken] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'latest' | 'views'>('latest');
  const [editingArticle, setEditingArticle] = useState<Article | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const categoryNames = useMemo(() => {
    const names = categories
      .filter((c) => c.id !== 'all' && c.name.toLowerCase() !== 'view all' && c.name.toLowerCase() !== 'semua')
      .map((c) => c.name);
    return names.length > 0 ? names : ARTICLE_CATEGORY_OPTIONS;
  }, [categories]);

  const fetchMyArticles = useCallback(async () => {
    if (!token) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/my/articles', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Gagal memuat daftar artikel Anda');
      }
      setArticles(json.data || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data artikel');
    } finally {
      setLoading(false);
    }
  }, [token]);

  const fetchMySponsorAds = useCallback(async () => {
    if (!token) return;
    setLoadingAds(true);
    try {
      const res = await fetch('/api/my/sponsor-ads', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const json = await res.json();
        setSponsorAds(json.data || []);
      }
    } catch {
      // ignore optional sponsor list error
    } finally {
      setLoadingAds(false);
    }
  }, [token]);

  useEffect(() => {
    fetchMyArticles();
    fetchMySponsorAds();
  }, [fetchMyArticles, fetchMySponsorAds]);

  useEffect(() => {
    const handlePopState = () => {
      const nextTab = readTabFromUrl();
      if (nextTab !== 'write') {
        setEditingArticle(null);
      }
      setActiveTab(nextTab);
      setMobileSidebarOpen(false);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const selectTab = (tab: ReaderTab, keepEditing = false) => {
    if (tab !== 'write' && !keepEditing) {
      setEditingArticle(null);
    }
    setActiveTab(tab);
    setMobileSidebarOpen(false);
    const basePrefix = window.location.pathname.startsWith('/reader') ? '/reader' : '/dashboard';
    const slug = READER_TAB_SLUGS[tab];
    const nextPath = slug ? `${basePrefix}/${slug}` : basePrefix;
    if (`${window.location.pathname}${window.location.search}` !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Metrics & counts
  const metrics = useMemo(() => {
    let totalViews = 0;
    let published = 0;
    let pending = 0;
    let draft = 0;
    let rejected = 0;

    for (const art of articles) {
      totalViews += art.views || 0;
      const st = art.status || 'published';
      if (st === 'published') published++;
      else if (st === 'pending') pending++;
      else if (st === 'draft') draft++;
      else if (st === 'rejected') rejected++;
    }

    const avgViews = published > 0 ? Math.round(totalViews / published) : 0;
    const topArticles = [...articles]
      .filter((a) => (a.status || 'published') === 'published' || (a.views || 0) > 0)
      .sort((a, b) => (b.views || 0) - (a.views || 0))
      .slice(0, 5);
    const maxViews = topArticles.length > 0 ? Math.max(1, topArticles[0].views || 0) : 1;

    return { totalViews, published, pending, draft, rejected, avgViews, topArticles, maxViews };
  }, [articles]);

  const filteredArticles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = articles.filter((art) => {
      const st = art.status || 'published';
      if (statusFilter !== 'all' && st !== statusFilter) return false;
      if (q) {
        const matchTitle = art.title.toLowerCase().includes(q);
        const matchCat = art.category.toLowerCase().includes(q);
        if (!matchTitle && !matchCat) return false;
      }
      return true;
    });

    if (sortBy === 'views') {
      return [...list].sort((a, b) => (b.views || 0) - (a.views || 0));
    }
    return [...list].sort(
      (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()
    );
  }, [articles, statusFilter, searchQuery, sortBy]);

  const handleStartWrite = () => {
    setEditingArticle(null);
    selectTab('write', true);
  };

  const handleEditArticle = (art: Article) => {
    setEditingArticle(art);
    selectTab('write', true);
  };

  const handleDeleteArticle = async (id: string) => {
    setDeletingId(id);
    setError('');
    try {
      const res = await fetch(`/api/my/articles/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Gagal menghapus artikel');
      }
      setArticles((prev) => prev.filter((a) => a.id !== id));
      setConfirmDeleteId(null);
      setNotice('Artikel berhasil dihapus.');
      onArticlesChanged();
      setTimeout(() => setNotice(''), 3500);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus artikel');
    } finally {
      setDeletingId(null);
    }
  };

  const handleArticleSaved = (saved: Article, isEdit: boolean) => {
    setArticles((prev) => {
      const exists = prev.some((a) => a.id === saved.id);
      if (exists) {
        return prev.map((a) => (a.id === saved.id ? saved : a));
      }
      return [saved, ...prev];
    });
    setEditingArticle(null);
    selectTab('articles');
    if (saved.status === 'draft') {
      setNotice(`Draf "${saved.title}" berhasil disimpan.`);
    } else if (saved.status === 'pending') {
      setNotice(
        isEdit
          ? `Revisi "${saved.title}" dikirim dan menunggu konfirmasi Admin.`
          : `Artikel "${saved.title}" terkirim dan menunggu konfirmasi Admin.`
      );
    } else {
      setNotice(`Artikel "${saved.title}" berhasil dipublikasikan.`);
      onArticlesChanged();
    }
    setTimeout(() => setNotice(''), 5000);
  };

  const renderStatusBadge = (status?: Article['status']) => {
    const st = status || 'published';
    if (st === 'published') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
          <CheckCircle2 className="w-3 h-3" /> Tayang
        </span>
      );
    }
    if (st === 'pending') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
          <Clock className="w-3 h-3" /> Menunggu Konfirmasi
        </span>
      );
    }
    if (st === 'rejected') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
          <XCircle className="w-3 h-3" /> Ditolak
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
        Draf
      </span>
    );
  };

  if (!currentUser || !token) {
    return (
      <div className="min-h-screen bg-[#F9FAFB] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-3xl border border-[#EAECF0] shadow-sm p-6 sm:p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[#101828] text-white flex items-center justify-center mx-auto">
            <LayoutDashboard className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-[#101828]">Masuk ke Dashboard</h1>
          <p className="text-sm text-[#475467] leading-relaxed">
            Login terlebih dahulu untuk menulis artikel, menyimpan draf, dan melihat berapa kali tulisan Anda dibaca.
          </p>
          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => onNavigate('/login')}
              className="min-h-[44px] flex-1 px-5 py-2.5 rounded-full bg-[#0C111D] hover:bg-[#1D2939] text-white text-sm font-semibold cursor-pointer"
            >
              Masuk
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/register')}
              className="min-h-[44px] flex-1 px-5 py-2.5 rounded-full border border-[#D0D5DD] hover:bg-[#F9FAFB] text-sm font-semibold text-[#344054] cursor-pointer"
            >
              Daftar Akun
            </button>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="text-xs font-semibold text-[#667085] hover:text-[#101828] cursor-pointer pt-1"
          >
            ← Kembali ke Beranda Blog
          </button>
        </div>
      </div>
    );
  }

  const navItems: Array<{
    key: ReaderTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: string | number;
    soon?: boolean;
  }> = [
    { key: 'overview', label: 'Ringkasan', icon: LayoutDashboard },
    { key: 'articles', label: 'Artikel Saya', icon: FileText, badge: articles.length },
    { key: 'write', label: 'Tulis Artikel', icon: PenSquare },
    { key: 'ads', label: 'Iklan Saya', icon: Megaphone, badge: sponsorAds.length },
  ];

  const meta = TAB_META[activeTab];
  const canWrite = hasPermission(currentUser, 'articles:create');

  const renderSidebarContent = (isMobileDrawer: boolean, isCollapsed = false) => (
    <div className="flex flex-col h-full">
      {/* Brand */}
      <div className="h-[68px] px-3 border-b border-[#EAECF0] flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={() => onNavigate('/')}
          title={isCollapsed ? `${cms.brand.sidebarTitle} — Kembali ke Beranda` : 'Kembali ke Beranda Blog'}
          className="flex items-center px-2 min-w-0 text-left cursor-pointer group"
        >
          <span
            className={`flex items-center justify-center shrink-0 ${
              isCollapsed
                ? 'w-8 h-8'
                : cms.brand.logoMode === 'wide'
                  ? 'h-11 min-w-[32px]'
                  : 'h-9 min-w-[32px]'
            }`}
          >
            {(isCollapsed ? cms.brand.faviconUrl || cms.brand.logoUrl : cms.brand.logoUrl) ? (
              <img
                src={isCollapsed ? cms.brand.faviconUrl || cms.brand.logoUrl : cms.brand.logoUrl}
                alt={cms.brand.siteName}
                className={
                  isCollapsed
                    ? 'w-8 h-8 object-contain'
                    : cms.brand.logoMode === 'wide'
                      ? 'h-11 w-auto max-w-[196px] object-contain'
                      : 'h-8 w-auto max-w-[120px] object-contain'
                }
              />
            ) : (
              <span className="w-7 h-7 rounded-lg bg-[#F2F4F7]" />
            )}
          </span>
          {cms.brand.logoMode !== 'wide' && (
            <div
              className={`min-w-0 overflow-hidden whitespace-nowrap transition-all duration-200 ease-out ${
                isCollapsed ? 'opacity-0 max-w-0 ml-0 pointer-events-none' : 'opacity-100 max-w-[165px] ml-2.5'
              }`}
            >
              <div className="text-sm font-bold text-[#101828] leading-tight truncate">{cms.brand.sidebarTitle}</div>
              <div className="text-[11px] text-[#667085] truncate">
                Portal {ROLE_LABELS[currentUser.role] || currentUser.role}
              </div>
            </div>
          )}
        </button>
        {isMobileDrawer && (
          <button
            type="button"
            onClick={() => setMobileSidebarOpen(false)}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-[#475467] hover:text-[#101828] hover:bg-[#F2F4F7] cursor-pointer"
            aria-label="Tutup menu"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Primary Write CTA */}
      <div className="px-3 pt-4 pb-2">
        <button
          type="button"
          onClick={handleStartWrite}
          title={isCollapsed ? 'Tulis Artikel Baru' : undefined}
          className="w-full min-h-[44px] flex items-center px-2.5 py-2 rounded-xl bg-[#0C111D] hover:bg-[#1D2939] text-white text-xs sm:text-sm font-semibold shadow-xs transition-colors duration-200 cursor-pointer active:scale-[0.99]"
        >
          <span className="w-7 h-7 flex items-center justify-center shrink-0">
            <Plus className="w-[18px] h-[18px]" />
          </span>
          <span
            className={`whitespace-nowrap overflow-hidden transition-all duration-200 ease-out ${
              isCollapsed ? 'opacity-0 max-w-0 ml-0' : 'opacity-100 max-w-[155px] ml-2'
            }`}
          >
            Tulis Artikel Baru
          </span>
        </button>
      </div>

      {/* Nav Menu */}
      <nav className="flex-1 px-3 py-2 space-y-1 overflow-y-auto scrollbar-none">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => selectTab(item.key)}
              aria-current={active ? 'page' : undefined}
              title={
                isCollapsed
                  ? item.badge !== undefined
                    ? `${item.label} (${item.badge})`
                    : item.soon
                      ? `${item.label} (Next)`
                      : item.label
                  : undefined
              }
              className={`w-full min-h-[44px] flex items-center justify-between px-2.5 py-2 rounded-xl text-sm font-medium transition-colors duration-200 cursor-pointer ${
                active
                  ? 'bg-[#101828] text-white font-semibold shadow-xs'
                  : 'text-[#475467] hover:bg-[#F2F4F7] hover:text-[#101828]'
              }`}
            >
              <span className="flex items-center min-w-0">
                <span className="w-7 h-7 flex items-center justify-center shrink-0">
                  <Icon className={`w-[18px] h-[18px] ${active ? 'text-white' : 'text-[#667085]'}`} />
                </span>
                <span
                  className={`truncate whitespace-nowrap overflow-hidden transition-all duration-200 ease-out ${
                    isCollapsed ? 'opacity-0 max-w-0 ml-0' : 'opacity-100 max-w-[140px] ml-2'
                  }`}
                >
                  {item.label}
                </span>
              </span>
              {item.badge !== undefined && (
                <span
                  className={`text-[11px] font-semibold rounded-full shrink-0 overflow-hidden transition-all duration-200 ${
                    isCollapsed ? 'opacity-0 max-w-0 px-0 py-0' : 'opacity-100 max-w-[40px] px-2 py-0.5'
                  } ${active ? 'bg-white/20 text-white' : 'bg-[#F2F4F7] text-[#344054]'}`}
                >
                  {item.badge}
                </span>
              )}
              {item.soon && (
                <span
                  className={`text-[10px] font-semibold rounded-full shrink-0 overflow-hidden transition-all duration-200 ${
                    isCollapsed ? 'opacity-0 max-w-0 px-0 py-0' : 'opacity-100 max-w-[48px] px-2 py-0.5'
                  } ${
                    active
                      ? 'bg-white/20 text-white'
                      : 'bg-[#F2F4F7] text-[#344054] border border-[#EAECF0]'
                  }`}
                >
                  Next
                </span>
              )}
            </button>
          );
        })}

        {isAdminRole(currentUser.role) && (
          <div className="pt-3 mt-3 border-t border-[#EAECF0]">
            <button
              type="button"
              onClick={() => onNavigate(getRoleHomePath(currentUser.role))}
              title={
                isCollapsed
                  ? currentUser.role === 'super_admin'
                    ? 'Ke Panel Super Admin'
                    : 'Ke Panel Admin'
                  : undefined
              }
              className="w-full min-h-[42px] flex items-center px-2.5 py-2 rounded-xl text-xs font-semibold text-[#344054] bg-[#F9FAFB] hover:bg-[#F2F4F7] border border-[#EAECF0] transition-colors duration-200 cursor-pointer"
            >
              <span className="w-7 h-7 flex items-center justify-center shrink-0">
                <LayoutDashboard className="w-4 h-4 text-[#667085]" />
              </span>
              <span
                className={`whitespace-nowrap overflow-hidden transition-all duration-200 ease-out ${
                  isCollapsed ? 'opacity-0 max-w-0 ml-0' : 'opacity-100 max-w-[155px] ml-2'
                }`}
              >
                {currentUser.role === 'super_admin' ? 'Ke Panel Super Admin' : 'Ke Panel Admin'}
              </span>
            </button>
          </div>
        )}
      </nav>

      {/* Bottom User & Quick Actions */}
      <div className="p-3 border-t border-[#EAECF0] bg-[#F9FAFB]/60 space-y-1.5 shrink-0">
        <button
          type="button"
          onClick={() => onNavigate('/profile')}
          title={isCollapsed ? `Profil: ${currentUser.name}` : 'Buka Profil Saya'}
          className="w-full flex items-center px-2 py-1.5 rounded-xl hover:bg-white text-left cursor-pointer transition-colors"
        >
          <div className="relative shrink-0">
            <div
              className={`w-8 h-8 rounded-full bg-[#101828] text-white flex items-center justify-center text-xs font-bold overflow-hidden ${
                currentUser.subscriptionTier === 'premium'
                  ? 'ring-2 ring-amber-400'
                  : 'ring-1 ring-black/5'
              }`}
            >
              {currentUser.avatar ? (
                <img src={currentUser.avatar} alt={currentUser.name} className="w-full h-full object-cover" />
              ) : (
                currentUser.name.charAt(0).toUpperCase()
              )}
            </div>
            {currentUser.subscriptionTier === 'premium' && (
              <span
                aria-hidden="true"
                className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-white border border-amber-300 shadow-xs flex items-center justify-center"
              >
                <Crown className="w-2.5 h-2.5 text-amber-500 fill-amber-400" />
              </span>
            )}
          </div>
          <div
            className={`min-w-0 leading-tight overflow-hidden whitespace-nowrap transition-all duration-200 ease-out flex items-center gap-2 ${
              isCollapsed ? 'opacity-0 max-w-0 ml-0' : 'opacity-100 max-w-[170px] ml-2.5 flex-1'
            }`}
          >
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-[#101828] truncate">{currentUser.name}</div>
              <div className="text-[11px] text-[#667085] truncate">{currentUser.email}</div>
            </div>
            <UserIcon className="w-3.5 h-3.5 text-[#98A2B3] shrink-0" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('/')}
          title={isCollapsed ? 'Lihat Blog Publik' : undefined}
          className="w-full min-h-[40px] flex items-center px-2.5 py-1.5 rounded-xl border border-[#EAECF0] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#344054] transition-colors duration-200 cursor-pointer"
        >
          <span className="w-7 h-7 flex items-center justify-center shrink-0">
            <Globe className="w-4 h-4" />
          </span>
          <span
            className={`whitespace-nowrap overflow-hidden transition-all duration-200 ease-out ${
              isCollapsed ? 'opacity-0 max-w-0 ml-0' : 'opacity-100 max-w-[140px] ml-2'
            }`}
          >
            Lihat Blog Publik
          </span>
        </button>

        <button
          type="button"
          onClick={onLogout}
          title={isCollapsed ? 'Keluar Akun' : undefined}
          className="w-full min-h-[40px] flex items-center px-2.5 py-1.5 rounded-xl border border-[#EAECF0] bg-white hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 text-xs font-semibold text-[#344054] transition-colors duration-200 cursor-pointer"
        >
          <span className="w-7 h-7 flex items-center justify-center shrink-0">
            <LogOut className="w-4 h-4" />
          </span>
          <span
            className={`whitespace-nowrap overflow-hidden transition-all duration-200 ease-out ${
              isCollapsed ? 'opacity-0 max-w-0 ml-0' : 'opacity-100 max-w-[140px] ml-2'
            }`}
          >
            Keluar Akun
          </span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F9FAFB] flex text-[#101828]">
      {/* Desktop Collapsible Left Sidebar (Full <-> Icon Rail) */}
      <aside
        className={`hidden lg:flex lg:flex-col lg:shrink-0 bg-white border-r border-[#EAECF0] sticky top-0 h-screen overflow-hidden transition-[width] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          desktopSidebarOpen ? 'lg:w-64' : 'lg:w-[72px]'
        }`}
      >
        {renderSidebarContent(false, !desktopSidebarOpen)}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileSidebarOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-[#101828]/40 backdrop-blur-2xs"
            onClick={() => setMobileSidebarOpen(false)}
          />
          <aside className="relative w-[75vw] max-w-[290px] bg-white h-full shadow-2xl z-10 rounded-r-3xl overflow-hidden">
            {renderSidebarContent(true, false)}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-[#EAECF0] px-4 sm:px-6 lg:px-8 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              className="lg:hidden p-2 rounded-xl border border-[#EAECF0] hover:bg-[#F9FAFB] text-[#344054] cursor-pointer"
              aria-label="Buka menu navigasi"
            >
              <Menu className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setDesktopSidebarOpen((prev) => !prev)}
              className="hidden lg:flex min-w-[38px] min-h-[38px] -ml-1 items-center justify-center rounded-xl border border-[#EAECF0] bg-white text-[#344054] hover:text-[#101828] hover:bg-[#F9FAFB] transition-colors cursor-pointer shrink-0"
              aria-label={desktopSidebarOpen ? 'Perkecil sidebar' : 'Perbesar sidebar'}
              title={desktopSidebarOpen ? 'Perkecil sidebar' : 'Perbesar sidebar'}
            >
              <ChevronLeft
                className={`w-4 h-4 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                  desktopSidebarOpen ? 'rotate-0' : 'rotate-180'
                }`}
              />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-[#101828] truncate">{meta.title}</h1>
              <p className="text-xs text-[#667085] truncate hidden sm:block">{meta.subtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <NotificationBell
              authToken={token}
              onNavigate={(path) => {
                if (path.startsWith('/dashboard/artikel')) {
                  selectTab('articles');
                  return;
                }
                if (path.startsWith('/dashboard/iklan')) {
                  selectTab('ads');
                  return;
                }
                onNavigate(path);
              }}
              buttonClassName="relative min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl border border-[#D0D5DD] bg-white text-[#344054] hover:text-[#101828] hover:bg-[#F9FAFB] transition-colors cursor-pointer"
            />
            <button
              type="button"
              onClick={fetchMyArticles}
              disabled={loading}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#344054] cursor-pointer disabled:opacity-60"
              title="Muat ulang data terbaru"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            {activeTab !== 'write' && (
              <button
                type="button"
                onClick={handleStartWrite}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#0C111D] hover:bg-[#1D2939] text-white text-xs font-semibold cursor-pointer"
              >
                <PenSquare className="w-3.5 h-3.5" />
                <span>Tulis Artikel</span>
              </button>
            )}
          </div>
        </header>

        {/* Body */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto space-y-6">
          {error && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs sm:text-sm flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {notice && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs sm:text-sm flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{notice}</span>
              </div>
              <button
                type="button"
                onClick={() => setNotice('')}
                className="text-emerald-700 hover:text-emerald-950 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {activeTab === 'overview' && (
            <div className="space-y-6">
              {/* Greeting Banner */}
              <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                      Akun {ROLE_LABELS[currentUser.role] || currentUser.role}
                    </div>
                    <div
                      className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-0.5 rounded-full border ${
                        currentUser.subscriptionTier === 'premium'
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-[#F2F4F7] text-[#475467] border-[#EAECF0]'
                      }`}
                    >
                      {currentUser.subscriptionTier === 'premium' ? 'Member Premium' : 'Member Free'}
                    </div>
                    {currentUser.subscriptionTier === 'premium' && currentUser.subscriptionExpiresAt && (
                      <span className="text-[11px] font-medium text-[#667085]">
                        s/d{' '}
                        {new Date(currentUser.subscriptionExpiresAt).toLocaleDateString('id-ID', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </span>
                    )}
                  </div>
                  <h2 className="text-lg sm:text-xl font-bold text-[#101828]">
                    Halo, {currentUser.name}
                  </h2>
                  <p className="text-xs sm:text-sm text-[#667085]">
                    {currentUser.role === 'pembaca'
                      ? 'Tulis artikel baru, pantau persetujuan Admin, dan lihat seberapa banyak pembaca artikelmu.'
                      : 'Kelola tulisanmu dan pantau total pembaca tiap artikel.'}
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto shrink-0">
                  {currentUser.subscriptionTier !== 'premium' &&
                    !isAdminRole(currentUser.role) &&
                    currentUser.role !== 'penulis' &&
                    onOpenUpgrade && (
                      <button
                        type="button"
                        onClick={onOpenUpgrade}
                        className="w-full sm:w-auto min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs sm:text-sm font-semibold cursor-pointer"
                      >
                        <Crown className="w-4 h-4 text-amber-600" />
                        <span>Upgrade Premium</span>
                      </button>
                    )}
                  <button
                    type="button"
                    onClick={() => selectTab('articles')}
                    className="w-full sm:w-auto min-h-[42px] px-4 py-2 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs sm:text-sm font-semibold text-[#344054] text-center cursor-pointer"
                  >
                    Lihat Semua Artikel ({articles.length})
                  </button>
                  <button
                    type="button"
                    onClick={handleStartWrite}
                    className="w-full sm:w-auto min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#0C111D] hover:bg-[#1D2939] text-white text-xs sm:text-sm font-semibold cursor-pointer"
                  >
                    <PenSquare className="w-4 h-4" />
                    <span>Mulai Menulis</span>
                  </button>
                </div>
              </div>

              {/* 4 KPI Summary Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 sm:p-5 space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold text-[#667085]">
                    <span>Total Pembaca Artikel</span>
                    <Eye className="w-4 h-4 text-[#101828]" />
                  </div>
                  <div className="text-2xl sm:text-3xl font-bold text-[#101828]">
                    {metrics.totalViews.toLocaleString('id-ID')}
                  </div>
                  <div className="text-[11px] text-[#667085]">
                    Rata-rata {metrics.avgViews.toLocaleString('id-ID')} views / artikel tayang
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 sm:p-5 space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold text-[#667085]">
                    <span>Artikel Tayang</span>
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  </div>
                  <div className="text-2xl sm:text-3xl font-bold text-emerald-700">
                    {metrics.published}
                  </div>
                  <div className="text-[11px] text-[#667085]">Sudah terbit di halaman publik</div>
                </div>

                <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 sm:p-5 space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold text-[#667085]">
                    <span>Menunggu Konfirmasi</span>
                    <Clock className="w-4 h-4 text-amber-600" />
                  </div>
                  <div className="text-2xl sm:text-3xl font-bold text-amber-700">
                    {metrics.pending}
                  </div>
                  <div className="text-[11px] text-[#667085]">Sedang ditinjau tim Admin</div>
                </div>

                <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 sm:p-5 space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold text-[#667085]">
                    <span>Draf &amp; Ditolak</span>
                    <FileText className="w-4 h-4 text-slate-600" />
                  </div>
                  <div className="text-2xl sm:text-3xl font-bold text-[#101828]">
                    {metrics.draft + metrics.rejected}
                  </div>
                  <div className="text-[11px] text-[#667085]">
                    {metrics.draft} draf • {metrics.rejected} perlu revisi
                  </div>
                </div>
              </div>

              {/* Pendapatan & Bagi Hasil Penulis */}
              <CreatorRevenueCard authToken={token} />

              {/* Performa Artikel + Coming Soon Ads */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                <div className="lg:col-span-8 bg-white rounded-2xl border border-[#EAECF0] overflow-hidden">
                  <div className="px-5 py-4 border-b border-[#EAECF0] flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <TrendingUp className="w-4 h-4 text-[#101828]" />
                      <h3 className="text-sm font-bold text-[#101828]">
                        Jumlah Pembaca per Artikel
                      </h3>
                    </div>
                    {articles.length > 0 && (
                      <button
                        type="button"
                        onClick={() => selectTab('articles')}
                        className="text-xs font-semibold text-[#101828] hover:underline cursor-pointer"
                      >
                        Lihat semua →
                      </button>
                    )}
                  </div>

                  {loading ? (
                    <div className="p-6 space-y-3">
                      {[0, 1, 2].map((i) => (
                        <div key={i} className="h-14 rounded-xl skeleton" />
                      ))}
                    </div>
                  ) : metrics.topArticles.length === 0 ? (
                    <div className="p-8 text-center space-y-3">
                      <p className="text-sm font-semibold text-[#101828]">
                        Belum ada statistik pembaca artikel
                      </p>
                      <p className="text-xs text-[#667085] max-w-sm mx-auto">
                        Begitu artikel kamu disetujui Admin dan tayang di blog, jumlah orang yang membaca artikel tersebut akan otomatis tercatat di sini.
                      </p>
                      <button
                        type="button"
                        onClick={handleStartWrite}
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0C111D] text-white text-xs font-semibold cursor-pointer"
                      >
                        + Tulis Artikel Pertamamu
                      </button>
                    </div>
                  ) : (
                    <div className="divide-y divide-[#EAECF0]">
                      {metrics.topArticles.map((art) => {
                        const views = art.views || 0;
                        const pct = Math.max(4, Math.round((views / metrics.maxViews) * 100));
                        return (
                          <div key={art.id} className="px-5 py-3.5 space-y-2 hover:bg-[#F9FAFB]/70">
                            <div className="flex items-center justify-between gap-3">
                              <div className="flex items-center gap-3 min-w-0">
                                {art.coverImage && (
                                  <img
                                    src={art.coverImage}
                                    alt={art.title}
                                    className="w-11 h-9 rounded-lg object-cover border border-[#EAECF0] shrink-0"
                                  />
                                )}
                                <div className="min-w-0">
                                  <div className="text-sm font-semibold text-[#101828] truncate">
                                    {art.title}
                                  </div>
                                  <div className="text-xs text-[#667085] flex items-center gap-2 mt-0.5">
                                    <span>{art.category}</span>
                                    <span>•</span>
                                    <span>
                                      {new Date(art.publishedAt).toLocaleDateString('id-ID', {
                                        day: 'numeric',
                                        month: 'short',
                                        year: 'numeric',
                                      })}
                                    </span>
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-2.5 shrink-0">
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#F2F4F7] text-[#101828] text-xs font-bold">
                                  <Eye className="w-3.5 h-3.5 text-[#475467]" />
                                  {views.toLocaleString('id-ID')}
                                </span>
                                {(!art.status || art.status === 'published') && (
                                  <button
                                    type="button"
                                    onClick={() => onNavigate(`/${art.slug}/`)}
                                    className="p-1.5 rounded-lg border border-[#EAECF0] bg-white hover:bg-[#F9FAFB] text-[#344054] cursor-pointer"
                                    title="Buka artikel"
                                  >
                                    <ExternalLink className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-[#F2F4F7] overflow-hidden">
                              <div
                                className="h-full rounded-full bg-[#101828]"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Summary Card: Iklan Saya */}
                <div className="lg:col-span-4 bg-white rounded-2xl border border-[#EAECF0] p-5 space-y-3 flex flex-col justify-between">
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <Megaphone className="w-4 h-4 text-[#101828]" />
                      <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#F2F4F7] text-[#344054] border border-[#EAECF0]">
                        {sponsorAds.filter((a) => a.status === 'active').length} Aktif
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-[#101828]">
                      Iklan &amp; Tayangan Sponsor Saya
                    </h3>
                    {sponsorAds.length > 0 ? (
                      <p className="text-xs text-[#667085] leading-relaxed">
                        Anda memiliki <strong>{sponsorAds.length}</strong> kampanye iklan dengan total{' '}
                        <strong>
                          {sponsorAds
                            .reduce((s, a) => s + (a.impressions || 0), 0)
                            .toLocaleString('id-ID')}
                        </strong>{' '}
                        tayangan &amp;{' '}
                        <strong>
                          {sponsorAds
                            .reduce((s, a) => s + (a.clicks || 0), 0)
                            .toLocaleString('id-ID')}
                        </strong>{' '}
                        klik.
                      </p>
                    ) : (
                      <p className="text-xs text-[#667085] leading-relaxed">
                        Ajukan iklan sponsor langsung dari akun Anda dan pantau tayangan, klik, serta sisa kuotanya kapan saja.
                      </p>
                    )}
                  </div>
                  <div className="space-y-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => selectTab('ads')}
                      className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-[#0C111D] hover:bg-[#1D2939] text-white text-xs font-semibold cursor-pointer"
                    >
                      Kelola Iklan Saya ({sponsorAds.length}) →
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'articles' && (
            <div className="space-y-4">
              {/* Filter Tabs + Search + Sort */}
              <div className="bg-white rounded-2xl border border-[#EAECF0] p-3.5 sm:p-4 space-y-3">
                <div className="flex sm:flex-wrap items-center gap-1.5 border-b border-[#EAECF0] pb-3 overflow-x-auto scrollbar-none -mx-0.5 px-0.5">
                  {(
                    [
                      { key: 'all', label: 'Semua', count: articles.length },
                      { key: 'published', label: 'Tayang', count: metrics.published },
                      { key: 'pending', label: 'Menunggu Konfirmasi', count: metrics.pending },
                      { key: 'draft', label: 'Draf', count: metrics.draft },
                      { key: 'rejected', label: 'Ditolak', count: metrics.rejected },
                    ] as const
                  ).map((t) => {
                    const active = statusFilter === t.key;
                    return (
                      <button
                        key={t.key}
                        type="button"
                        onClick={() => setStatusFilter(t.key)}
                        className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#101828] text-white'
                            : 'bg-[#F9FAFB] text-[#475467] hover:bg-[#F2F4F7]'
                        }`}
                      >
                        <span>{t.label}</span>
                        <span
                          className={`px-1.5 py-0.2 rounded-full text-[11px] ${
                            active ? 'bg-white/20 text-white' : 'bg-white text-[#667085] border border-[#EAECF0]'
                          }`}
                        >
                          {t.count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between">
                  <div className="relative flex-1 sm:max-w-md">
                    <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#98A2B3] pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Cari judul atau kategori..."
                      className="w-full min-h-[44px] sm:min-h-[40px] pl-9 pr-3 py-1.5 text-base sm:text-sm border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as 'latest' | 'views')}
                      className="flex-1 sm:flex-none min-w-0 min-h-[44px] sm:min-h-[40px] px-3 py-1.5 text-xs sm:text-xs font-semibold border border-[#D0D5DD] rounded-xl bg-white text-[#344054]"
                    >
                      <option value="latest">Urutkan: Terbaru</option>
                      <option value="views">Urutkan: Terbanyak Dibaca</option>
                    </select>
                    <button
                      type="button"
                      onClick={handleStartWrite}
                      className="min-h-[44px] sm:min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#0C111D] hover:bg-[#1D2939] text-white text-xs font-semibold whitespace-nowrap cursor-pointer shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Tulis Baru</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Articles List */}
              {loading ? (
                <div className="space-y-3">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="h-24 rounded-2xl skeleton" />
                  ))}
                </div>
              ) : filteredArticles.length === 0 ? (
                <div className="bg-white rounded-2xl border border-[#EAECF0] p-8 sm:p-10 text-center space-y-3">
                  <FileText className="w-8 h-8 text-[#98A2B3] mx-auto" />
                  <p className="text-sm font-semibold text-[#101828]">
                    {articles.length === 0
                      ? 'Kamu belum membuat artikel apa pun'
                      : 'Tidak ada artikel yang cocok dengan filter ini'}
                  </p>
                  <p className="text-xs text-[#667085]">
                    {articles.length === 0
                      ? 'Yuk tulis artikel pertamamu atau simpan sebagai draf terlebih dahulu.'
                      : 'Coba ubah tab status atau hapus kata kunci pencarian.'}
                  </p>
                  {articles.length === 0 && (
                    <button
                      type="button"
                      onClick={handleStartWrite}
                      className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0C111D] text-white text-xs font-semibold cursor-pointer"
                    >
                      + Tulis Artikel Sekarang
                    </button>
                  )}
                </div>
              ) : (
                <div className="bg-white rounded-2xl border border-[#EAECF0] divide-y divide-[#EAECF0] overflow-hidden">
                  {filteredArticles.map((item) => {
                    const st = item.status || 'published';
                    const isDeleting = deletingId === item.id;
                    const confirming = confirmDeleteId === item.id;
                    return (
                      <div key={item.id} className="p-4 sm:p-5 space-y-3 hover:bg-[#F9FAFB]/50">
                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3.5">
                          <div className="flex items-start gap-3 sm:gap-3.5 min-w-0">
                            {item.coverImage && (
                              <img
                                src={item.coverImage}
                                alt={item.title}
                                className="w-16 h-14 sm:h-12 rounded-xl object-cover border border-[#EAECF0] shrink-0"
                              />
                            )}
                            <div className="min-w-0 flex-1 space-y-1.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                {renderStatusBadge(item.status)}
                                <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-[#F2F4F7] text-[#344054]">
                                  {item.category}
                                </span>
                                <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-[#101828]">
                                  <Eye className="w-3 h-3 text-[#475467]" />
                                  {(item.views || 0).toLocaleString('id-ID')} dibaca
                                </span>
                              </div>
                              <h3 className="text-sm sm:text-base font-bold text-[#101828] leading-snug line-clamp-2 sm:truncate">
                                {item.title}
                              </h3>
                              <div className="text-[11px] sm:text-xs text-[#667085]">
                                {new Date(item.publishedAt).toLocaleDateString('id-ID', {
                                  day: 'numeric',
                                  month: 'short',
                                  year: 'numeric',
                                })}{' '}
                                • {item.readTime || '1 min read'}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 w-full md:w-auto shrink-0 pt-1 md:pt-0">
                            {st === 'published' && (
                              <button
                                type="button"
                                onClick={() => onNavigate(`/${item.slug}/`)}
                                className="flex-1 md:flex-none min-h-[40px] sm:min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#344054] cursor-pointer"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span>Lihat</span>
                              </button>
                            )}
                            {canWrite && (
                              <button
                                type="button"
                                onClick={() => handleEditArticle(item)}
                                className="flex-1 md:flex-none min-h-[40px] sm:min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#101828] whitespace-nowrap cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                <span>
                                  {st === 'draft' ? 'Lanjutkan Draf' : st === 'rejected' ? 'Revisi' : 'Edit'}
                                </span>
                              </button>
                            )}
                            {confirming ? (
                              <div className="inline-flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  disabled={isDeleting}
                                  onClick={() => handleDeleteArticle(item.id)}
                                  className="min-h-[40px] sm:min-h-[36px] px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                                >
                                  {isDeleting ? 'Menghapus...' : 'Ya, Hapus'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="min-h-[40px] sm:min-h-[36px] px-2.5 py-1.5 rounded-xl border border-[#D0D5DD] bg-white text-xs font-semibold text-[#475467] cursor-pointer"
                                >
                                  Batal
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(item.id)}
                                className="w-10 md:w-auto min-h-[40px] sm:min-h-[36px] inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-xs font-semibold text-rose-700 cursor-pointer shrink-0"
                                title="Hapus artikel"
                                aria-label={`Hapus ${item.title}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        {item.reviewNote && (
                          <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-800">
                            <span className="font-bold">Catatan Admin:</span> {item.reviewNote}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeTab === 'write' && (
            <div className="space-y-4">
              {!canWrite ? (
                <div className="bg-white rounded-2xl border border-[#EAECF0] p-8 text-center space-y-3">
                  <h2 className="text-base font-bold text-[#101828]">Akses Menulis Dinonaktifkan</h2>
                  <p className="text-sm text-[#667085]">
                    Role akun kamu saat ini tidak memiliki izin <code>articles:create</code> di RBAC admin.
                  </p>
                </div>
              ) : (
                <>
                  {editingArticle && (
                    <div className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-900 text-xs sm:text-sm flex items-center justify-between gap-3">
                      <span>
                        Sedang mengedit:{' '}
                        <strong>&ldquo;{editingArticle.title}&rdquo;</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => setEditingArticle(null)}
                        className="text-xs font-semibold underline cursor-pointer shrink-0"
                      >
                        Batal Edit (Tulis Baru)
                      </button>
                    </div>
                  )}
                  <ArticleEditor
                    initialArticle={editingArticle}
                    currentUser={currentUser}
                    authToken={token}
                    categories={categoryNames}
                    backLabel="Kembali ke Artikel Saya"
                    onCancel={() => selectTab('articles')}
                    onSaved={handleArticleSaved}
                    onOpenTerms={() => onNavigate('/halaman/syarat-ketentuan')}
                  />
                </>
              )}
            </div>
          )}

          {activeTab === 'ads' && (
            <div className="space-y-5">
              <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-[#101828]">
                    Kampanye Iklan Sponsor Saya ({sponsorAds.length})
                  </h2>
                  <p className="text-xs text-[#667085]">
                    Semua pengajuan iklan yang dibuat saat akun Anda login otomatis tersimpan dan terpantau di sini.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto shrink-0">
                  <div className="grid grid-cols-2 sm:flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setReportToken('')}
                      className="min-h-[40px] sm:min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#344054] whitespace-nowrap cursor-pointer"
                    >
                      <Search className="w-3.5 h-3.5 shrink-0" />
                      <span>Lacak Token</span>
                    </button>
                    <button
                      type="button"
                      onClick={fetchMySponsorAds}
                      className="min-h-[40px] sm:min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#344054] cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${loadingAds ? 'animate-spin' : ''}`} />
                      <span>Refresh</span>
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setApplyAdOpen(true)}
                    className="w-full sm:w-auto min-h-[42px] sm:min-h-[38px] inline-flex items-center justify-center gap-1.5 px-4 py-1.5 rounded-xl bg-[#0C111D] hover:bg-[#1D2939] text-white text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Pasang Iklan Sponsor</span>
                  </button>
                </div>
              </div>

              {sponsorAds.length === 0 ? (
                <div className="bg-white rounded-2xl border border-[#EAECF0] p-8 sm:p-10 text-center space-y-3">
                  <p className="text-sm font-bold text-[#101828]">
                    Belum ada pengajuan iklan atas akun Anda
                  </p>
                  <p className="text-xs text-[#667085] max-w-md mx-auto">
                    Klik tombol di bawah untuk membuat iklan sponsor baru, atau gunakan &ldquo;Lacak Token / Order ID&rdquo; bila sebelumnya Anda mengajukan tanpa login.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setApplyAdOpen(true)}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0C111D] hover:bg-[#1D2939] text-white text-xs font-semibold cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Ajukan Iklan Pertama</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setReportToken('')}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#344054] cursor-pointer"
                    >
                      <BarChart3 className="w-4 h-4" />
                      <span>Cek Pakai Token / Order ID</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3.5">
                  {sponsorAds.map((sp) => {
                    const ctr =
                      sp.impressions > 0 ? ((sp.clicks / sp.impressions) * 100).toFixed(2) : '0.00';
                    const remaining =
                      sp.maxImpressions > 0
                        ? Math.max(0, sp.maxImpressions - (sp.impressions || 0))
                        : null;
                    const statusBadge =
                      sp.status === 'active'
                        ? { label: 'Aktif Tayang', cls: 'bg-[#ECFDF3] text-[#027A48] border-[#ABEFC6]' }
                        : sp.status === 'rejected'
                          ? { label: 'Ditolak', cls: 'bg-[#FEF3F2] text-[#B42318] border-[#FECDCA]' }
                          : sp.status === 'completed'
                            ? { label: 'Selesai', cls: 'bg-[#F2F4F7] text-[#344054] border-[#EAECF0]' }
                            : { label: 'Menunggu Review', cls: 'bg-[#FFFAEB] text-[#B54708] border-[#FEDF89]' };

                    return (
                      <div
                        key={sp.id}
                        className="bg-white rounded-2xl border border-[#EAECF0] p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                      >
                        <div className="flex flex-col sm:flex-row items-start gap-4 min-w-0 flex-1">
                          <img
                            src={sp.imageUrl}
                            alt={sp.title}
                            className="w-full sm:w-36 h-24 rounded-xl object-cover bg-[#F2F4F7] border border-[#EAECF0] shrink-0"
                          />
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${statusBadge.cls}`}
                              >
                                {statusBadge.label}
                              </span>
                              <span
                                className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                                  sp.paymentStatus === 'paid'
                                    ? 'bg-[#F0F9FF] text-[#026AA2] border-[#B9E6FE]'
                                    : 'bg-[#F9FAFB] text-[#475467] border-[#EAECF0]'
                                }`}
                              >
                                {sp.paymentStatus === 'paid' ? 'Lunas' : 'Belum Bayar'}
                              </span>
                              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#F2F4F7] text-[#101828]">
                                {sp.packageName}
                              </span>
                              <span className="text-[11px] font-mono text-[#667085]">{sp.orderId}</span>
                            </div>

                            <h3 className="text-sm font-bold text-[#101828] truncate">{sp.title}</h3>
                            <p className="text-xs text-[#667085]">
                              Posisi:{' '}
                              <strong>
                                {READER_PLACEMENT_LABELS[sp.placement] || sp.placement}
                              </strong>
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-2.5 shrink-0">
                          <div className="grid grid-cols-4 gap-2 text-center bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2">
                            <div>
                              <div className="text-[10px] font-medium text-[#667085]">Tayang</div>
                              <div className="text-xs sm:text-sm font-bold text-[#101828]">
                                {(sp.impressions || 0).toLocaleString('id-ID')}
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] font-medium text-[#667085]">Klik</div>
                              <div className="text-xs sm:text-sm font-bold text-[#027A48]">
                                {(sp.clicks || 0).toLocaleString('id-ID')}
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] font-medium text-[#667085]">CTR</div>
                              <div className="text-xs sm:text-sm font-bold text-[#101828]">{ctr}%</div>
                            </div>
                            <div>
                              <div className="text-[10px] font-medium text-[#667085]">Sisa</div>
                              <div className="text-xs sm:text-sm font-bold text-[#475467]">
                                {remaining !== null ? remaining.toLocaleString('id-ID') : '∞'}
                              </div>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(sp.secretToken);
                                setCopiedId(sp.id);
                                setTimeout(() => setCopiedId(null), 2000);
                              }}
                              className="min-h-[38px] sm:min-h-[34px] inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded-xl sm:rounded-lg border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#344054] cursor-pointer"
                            >
                              {copiedId === sp.id ? (
                                <Check className="w-3.5 h-3.5 text-[#027A48]" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              <span>{copiedId === sp.id ? 'Token Tersalin' : 'Salin Token'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => setReportToken(sp.secretToken)}
                              className="min-h-[38px] sm:min-h-[34px] inline-flex items-center justify-center gap-1 px-3 py-1 rounded-xl sm:rounded-lg bg-[#0C111D] hover:bg-[#1D2939] text-white text-xs font-semibold cursor-pointer"
                            >
                              <BarChart3 className="w-3.5 h-3.5" />
                              <span>Buka Laporan</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      <ApplyAdModal
        isOpen={applyAdOpen}
        authToken={token}
        onClose={() => setApplyAdOpen(false)}
        onActivated={() => {
          fetchMySponsorAds();
          onAdsChanged?.();
        }}
        onOpenReport={(tok) => setReportToken(tok)}
      />

      <AdReportModal
        isOpen={reportToken !== null}
        initialToken={reportToken ?? ''}
        onClose={() => setReportToken(null)}
      />
    </div>
  );
};
