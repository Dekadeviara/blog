import React, { useState, useEffect, useCallback, useMemo } from 'react';
import type {
  Article,
  Category,
  User,
  UserRole,
  Subscriber,
  AdminStats,
  PermissionDefinition,
  RolePermissionsMap,
  AdBanner,
  SponsorAd,
  AdRotationMode,
  HeroBannerSettings,
  PaywallSettings,
  AdminSeriesGroup,
  MembershipOrder,
  MembershipPlan,
  SiteCMSConfig,
  TrafficAnalyticsSummary,
  CreatorPayout,
  TagItem,
  MediaAsset,
} from '../../types';
import {
  BUILTIN_ROLES,
  formatRoleLabel,
  hasAdminPanelAccess,
  isAdminRole,
  hasPermission,
} from '../../types';
import { seoStatusLabel } from '../../utils/seoAnalyzer';
import { useSiteCMS } from '../../context/SiteCMSContext';
import { AdminCMSPanel } from './AdminCMSPanel';
import { AdminGSCPanel } from './AdminGSCPanel';
import { AdminDagangBotPanel } from './AdminDagangBotPanel';
import { ArticleEditor, ARTICLE_CATEGORY_OPTIONS } from '../articles/ArticleEditor';
import { AdManagerPanel } from '../ads/AdManagerPanel';
import { SponsorAdManagerPanel } from '../ads/SponsorAdManagerPanel';
import { AdminRevenuePanel } from './AdminRevenuePanel';
import { AdminTrafficChartCard } from './AdminTrafficChartCard';
import { AdReportModal } from '../ads/AdReportModal';
import { AdminSettingsModal } from './AdminSettingsModal';
import { DeleteConfirmModal } from '../ui/DeleteConfirmModal';
import { NotificationBell } from '../layout/NotificationBell';
import { VerifiedAuthorBadge } from '../profile/VerifiedAuthorBadge';
import { CustomSelect } from '../ui/CustomSelect';
import {
  LayoutDashboard,
  Wallet,
  Users,
  FileText,
  Tag,
  Mail,
  Plus,
  Search,
  Pencil,
  Trash2,
  LogOut,
  RefreshCw,
  Download,
  ExternalLink,
  AlertCircle,
  X,
  Shield,
  ShieldCheck,
  RotateCcw,
  Check,
  CheckCircle2,
  XCircle,
  Menu,
  ChevronLeft,
  ArrowUpRight,
  PenSquare,
  Globe,
  Megaphone,
  ClipboardCheck,
  Eye,
  Heart,
  Clock,
  SlidersHorizontal,
  BookOpen,
  Lock,
  Unlock,
  Bot,
  Crown,
  Palette,
} from 'lucide-react';

interface AdminDashboardProps {
  token: string;
  currentUser: User | null;
  onNavigate: (path: string) => void;
  onLogout: () => void;
  onArticlesChanged: () => void;
  onPermissionsChanged?: () => void;
  onAdsChanged?: () => void;
  onHeroSettingsChanged?: () => void;
  onPaywallSettingsChanged?: () => void;
  onCMSUpdated?: (next?: SiteCMSConfig) => void;
}

type AdminTab = 'overview' | 'revenue' | 'users' | 'articles' | 'series' | 'moderation' | 'categories' | 'write' | 'ads' | 'subscribers' | 'cms' | 'seo' | 'dagangbot' | 'rbac';

const ROLE_STYLES: Record<UserRole, string> = {
  super_admin: 'bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white border-[#0C111D]',
  admin: 'bg-slate-800 text-white border-slate-800',
  penulis: 'bg-slate-100 text-[#101828] border-[#D0D5DD]',
  pembaca: 'bg-white text-[#475467] border-[#EAECF0]',
};

const TAB_META: Record<AdminTab, { title: string; subtitle: string }> = {
  overview: {
    title: 'Ringkasan Panel',
    subtitle: 'Pantau performa publikasi, pendapatan sponsor, akun terdaftar, dan subscriber.',
  },
  revenue: {
    title: 'Pendapatan & Transaksi',
    subtitle: 'Pantau total uang masuk, rincian per pembayar/mitra, tagihan tertunda, dan buku kas sponsor.',
  },
  users: {
    title: 'Manajemen Akun',
    subtitle: 'Kelola hak akses admin, editor, author, serta status akun pengguna.',
  },
  articles: {
    title: 'Manajemen Artikel',
    subtitle: 'Kelola artikel lepas yang tayang, draf tulisan, dan banner slide utama.',
  },
  series: {
    title: 'Manajemen Series',
    subtitle: 'Kelola kumpulan artikel berseries, urutan chapter, dan akses gratis vs Member Premium.',
  },
  moderation: {
    title: 'Konfirmasi Artikel',
    subtitle: 'Tinjau, baca isi, setujui, atau tolak artikel kiriman pembaca sebelum tayang.',
  },
  categories: {
    title: 'Kategori Blog',
    subtitle: 'Tambahkan kategori baru dan pantau jumlah artikel di setiap topik.',
  },
  write: {
    title: 'Editor Artikel',
    subtitle: 'Tulis artikel baru atau perbarui konten artikel langsung di halaman kerja.',
  },
  ads: {
    title: 'Iklan & Promo',
    subtitle: 'Kelola slot banner manual, persetujuan pengajuan sponsor, serta kunci Midtrans & rotasi.',
  },
  subscribers: {
    title: 'Newsletter',
    subtitle: 'Daftar email pelanggan berita dan ekspor data dalam format CSV.',
  },
  cms: {
    title: 'CMS & Tampilan Website',
    subtitle: 'Ubah teks, logo, favicon, sidebar, auth, footer, dan halaman info dengan live preview 1:1.',
  },
  seo: {
    title: 'SEO — Sitemap & Search Console',
    subtitle: 'Pantau indeks sitemap XML, uji koneksi Google Search Console, dan kirim pembaruan sitemap.',
  },
  dagangbot: {
    title: 'DagangRank AI',
    subtitle: 'Studio artikel SEO otomatis: Data Website, Kata Kunci, Susun Funnel, Prompt, Upload JSON, Antrean & Pengaturan API.',
  },
  rbac: {
    title: 'Hak Akses (RBAC)',
    subtitle: 'Atur izin akses tiap role (Super Admin, Admin, Penulis, Pembaca).',
  },
};

const VALID_TABS: AdminTab[] = ['overview', 'revenue', 'users', 'articles', 'series', 'moderation', 'categories', 'write', 'ads', 'subscribers', 'cms', 'seo', 'dagangbot', 'rbac'];

const ADMIN_TAB_SLUGS: Record<AdminTab, string> = {
  overview: '',
  revenue: 'pendapatan',
  users: 'akun',
  articles: 'artikel',
  series: 'series',
  moderation: 'konfirmasi-artikel',
  categories: 'kategori',
  write: 'tulis-artikel',
  ads: 'iklan',
  subscribers: 'newsletter',
  cms: 'cms',
  seo: 'seo',
  dagangbot: 'dagangrank-ai',
  rbac: 'hak-akses',
};

const ADMIN_SLUG_TO_TAB: Record<string, AdminTab> = {
  '': 'overview',
  overview: 'overview',
  ringkasan: 'overview',
  revenue: 'revenue',
  pendapatan: 'revenue',
  users: 'users',
  akun: 'users',
  articles: 'articles',
  artikel: 'articles',
  series: 'series',
  moderation: 'moderation',
  'konfirmasi-artikel': 'moderation',
  categories: 'categories',
  kategori: 'categories',
  write: 'write',
  'tulis-artikel': 'write',
  ads: 'ads',
  iklan: 'ads',
  subscribers: 'subscribers',
  newsletter: 'subscribers',
  cms: 'cms',
  seo: 'seo',
  dagangbot: 'dagangbot',
  'dagang-bot': 'dagangbot',
  'dagangrank-ai': 'dagangbot',
  integrasi: 'dagangbot',
  rbac: 'rbac',
  'hak-akses': 'rbac',
};

const readAdminRouteState = (): { tab: AdminTab; adsSubTab: 'list' | 'settings' } => {
  const pathname = window.location.pathname.replace(/\/+$/, '');
  const parts = pathname.split('/').filter(Boolean);
  // parts[0] is 'super-admin' or 'admin'
  const slug = (parts[1] || '').toLowerCase();
  const subSlug = (parts[2] || '').toLowerCase();
  const search = new URLSearchParams(window.location.search);

  let tab: AdminTab = ADMIN_SLUG_TO_TAB[slug] || 'overview';
  if (!slug) {
    const param = search.get('tab') as AdminTab | null;
    if (param && VALID_TABS.includes(param)) {
      tab = param;
    }
  }

  const subParam = (search.get('sub') || '').toLowerCase();
  const adsSubTab: 'list' | 'settings' =
    subSlug === 'midtrans' || subSlug === 'settings' || subParam === 'midtrans' || subParam === 'settings'
      ? 'settings'
      : 'list';

  return { tab, adsSubTab };
};

const readTabFromUrl = (): AdminTab => readAdminRouteState().tab;

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  token,
  currentUser,
  onNavigate,
  onLogout,
  onArticlesChanged,
  onPermissionsChanged,
  onAdsChanged,
  onHeroSettingsChanged,
  onPaywallSettingsChanged,
  onCMSUpdated,
}) => {
  const cms = useSiteCMS();
  const [activeTab, setActiveTab] = useState<AdminTab>(readTabFromUrl);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [paywallModalOpen, setPaywallModalOpen] = useState(
    () => new URLSearchParams(window.location.search).get('open') === 'paywall'
  );
  const [paywallSettings, setPaywallSettings] = useState<PaywallSettings>({
    enabled: true,
    freeLimit: 10,
  });

  // Data state
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [articles, setArticles] = useState<Article[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [subscribers, setSubscribers] = useState<Subscriber[]>([]);
  const [ads, setAds] = useState<AdBanner[]>([]);
  const [sponsorAds, setSponsorAds] = useState<SponsorAd[]>([]);
  const [membershipOrders, setMembershipOrders] = useState<MembershipOrder[]>([]);
  const [membershipPlans, setMembershipPlans] = useState<MembershipPlan[]>([]);
  const [adRotationMode, setAdRotationMode] = useState<AdRotationMode>('weighted');
  const [adsSubTab, setAdsSubTab] = useState<'list' | 'settings'>(
    () => readAdminRouteState().adsSubTab
  );
  const [sponsorReportToken, setSponsorReportToken] = useState<string | null>(null);
  const [heroSettings, setHeroSettings] = useState<HeroBannerSettings>({
    maxSlides: 5,
    sortBy: 'latest',
    selectionMode: 'auto_category',
    selectedSlugs: [],
  });
  const [heroSettingsSaving, setHeroSettingsSaving] = useState(false);
  const [heroPanelOpen, setHeroPanelOpen] = useState(false);

  // Series lock management state
  const [seriesGroups, setSeriesGroups] = useState<AdminSeriesGroup[]>([]);
  const [seriesSearch, setSeriesSearch] = useState('');
  const [seriesSavingSlug, setSeriesSavingSlug] = useState<string | null>(null);
  const [seriesFreeUpToMap, setSeriesFreeUpToMap] = useState<Record<string, number>>({});
  const [editorReturnTab, setEditorReturnTab] = useState<'articles' | 'series'>('articles');
  const [draftSeriesTarget, setDraftSeriesTarget] = useState<{
    seriesTitle: string;
    seriesSlug: string;
    seriesOrder: number;
    isPaid: boolean;
  } | null>(null);

  // Category form state
  const [categoryForm, setCategoryForm] = useState({ name: '', description: '' });
  const [categorySubmitting, setCategorySubmitting] = useState(false);
  const [categoryFormError, setCategoryFormError] = useState('');
  const [confirmDeleteCategoryId, setConfirmDeleteCategoryId] = useState<string | null>(null);
  const [deletingCategory, setDeletingCategory] = useState(false);

  // RBAC state
  const [rbacDefinitions, setRbacDefinitions] = useState<PermissionDefinition[]>([]);
  const [rbacMatrix, setRbacMatrix] = useState<RolePermissionsMap | null>(null);
  const [rbacDirty, setRbacDirty] = useState(false);
  const [rbacSaving, setRbacSaving] = useState(false);
  const [showAddRoleForm, setShowAddRoleForm] = useState(false);
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleCloneFrom, setNewRoleCloneFrom] = useState('');
  const [newRoleError, setNewRoleError] = useState('');

  const canManageUsers = hasPermission(currentUser, 'users:manage');
  const canManageArticles = hasPermission(currentUser, 'articles:manage');
  const canCreateArticles = hasPermission(currentUser, 'articles:create');
  const canManageCategories = hasPermission(currentUser, 'categories:manage');
  const canManageSubscribers = hasPermission(currentUser, 'subscribers:manage');
  const canManageAds = hasPermission(currentUser, 'ads:manage');
  const canManageSettings = hasPermission(currentUser, 'settings:manage');
  const canEditRBAC = hasPermission(currentUser, 'rbac:manage');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  // Search & filter state
  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [articleSearch, setArticleSearch] = useState(() => {
    try {
      return new URLSearchParams(window.location.search).get('q') || '';
    } catch {
      return '';
    }
  });
  const [articleCategoryFilter, setArticleCategoryFilter] = useState(() => {
    try {
      return new URLSearchParams(window.location.search).get('category') || 'all';
    } catch {
      return 'all';
    }
  });
  const [articleStatusFilter, setArticleStatusFilter] = useState<
    'all' | 'published' | 'scheduled' | 'draft' | 'trash'
  >(() => {
    try {
      const s = new URLSearchParams(window.location.search).get('status');
      if (s === 'published' || s === 'scheduled' || s === 'draft' || s === 'trash') return s;
    } catch {
      // ignore
    }
    return 'all';
  });
  const [selectedArticleIds, setSelectedArticleIds] = useState<string[]>([]);
  const [bulkActionLoading, setBulkActionLoading] = useState(false);
  const [replacementCategoryId, setReplacementCategoryId] = useState('');
  const [tagsList, setTagsList] = useState<TagItem[]>([]);
  const [newTagName, setNewTagName] = useState('');
  const [tagSubmitting, setTagSubmitting] = useState(false);
  const [mediaLibrary, setMediaLibrary] = useState<MediaAsset[]>([]);
  const [articlePeriodFilter, setArticlePeriodFilter] = useState<
    'all' | 'today' | '7d' | 'this_month' | 'last_month' | '3m'
  >('all');
  const [articleAccessFilter, setArticleAccessFilter] = useState<'all' | 'free' | 'paid'>('all');
  const [articleSortBy, setArticleSortBy] = useState<
    'newest' | 'oldest' | 'most_viewed' | 'most_liked' | 'title_asc'
  >('newest');
  const [moderationStatusFilter, setModerationStatusFilter] = useState<'pending' | 'rejected' | 'all'>('pending');
  const [moderationSearch, setModerationSearch] = useState('');
  const [moderationPeriodFilter, setModerationPeriodFilter] = useState<
    'all' | 'today' | '7d' | 'this_month' | 'last_month' | '3m'
  >('all');
  const [moderationSortBy, setModerationSortBy] = useState<'newest' | 'oldest'>('newest');
  const [previewModerationId, setPreviewModerationId] = useState<string | null>(null);
  const [rejectingArticleId, setRejectingArticleId] = useState<string | null>(null);
  const [rejectNote, setRejectNote] = useState('');
  const [confirmClearRejectedOpen, setConfirmClearRejectedOpen] = useState(false);
  const [clearingRejected, setClearingRejected] = useState(false);
  const [subSearch, setSubSearch] = useState('');

  // Inline delete confirmation IDs
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<string | null>(null);
  const [confirmDeleteArticleId, setConfirmDeleteArticleId] = useState<string | null>(null);
  const [confirmDeleteSeriesGroup, setConfirmDeleteSeriesGroup] = useState<AdminSeriesGroup | null>(null);
  const [confirmDeleteSubId, setConfirmDeleteSubId] = useState<string | null>(null);

  // User modal (Create / Edit)
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [userForm, setUserForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'pembaca' as User['role'],
    status: 'active' as User['status'],
    subscriptionTier: 'free' as 'free' | 'premium',
    verified: false,
  });
  const [userSubmitting, setUserSubmitting] = useState(false);
  const [userFormError, setUserFormError] = useState('');

  // Inline article editor target (null = create new, Article = edit existing)
  const [editingArticle, setEditingArticle] = useState<Article | null>(null);

  // Overview traffic, creator payout snapshot & operational queue tab
  const [trafficDays, setTrafficDays] = useState<7 | 28 | 90>(28);
  const trafficDaysRef = React.useRef<7 | 28 | 90>(28);
  const trafficCacheRef = React.useRef<Partial<Record<7 | 28 | 90, TrafficAnalyticsSummary>>>({});
  const trafficReqIdRef = React.useRef(0);
  const [trafficData, setTrafficData] = useState<TrafficAnalyticsSummary | null>(null);
  const [trafficLoading, setTrafficLoading] = useState(false);
  const [overviewPayouts, setOverviewPayouts] = useState<CreatorPayout[]>([]);
  const [overviewQueueTab, setOverviewQueueTab] = useState<'ads' | 'review' | 'payout'>('ads');

  const saveHeroSettings = async () => {
    setHeroSettingsSaving(true);
    try {
      const res = await fetch('/api/admin/hero-settings', {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify(heroSettings),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan pengaturan banner');
      if (json.data) {
        setHeroSettings(json.data);
      }
      onHeroSettingsChanged?.();
      showToast('Pengaturan banner slide beranda berhasil disimpan.');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan banner');
    } finally {
      setHeroSettingsSaving(false);
    }
  };

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  const authHeaders = useCallback(
    () => ({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    }),
    [token]
  );

  const loadDashboardData = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      const authHeader = { Authorization: `Bearer ${token}` };
      const fetchRetry = async (url: string, init?: RequestInit): Promise<Response> => {
        const res = await fetch(url, init);
        if (res.status === 500 || res.status === 502 || res.status === 503) {
          await new Promise((r) => setTimeout(r, 600));
          return fetch(url, init);
        }
        return res;
      };
      const safeJson = async (res: Response | null) => {
        if (!res) return { data: [] };
        const text = await res.text();
        try {
          return text ? JSON.parse(text) : {};
        } catch {
          return { error: 'Server sedang sibuk memuat data. Silakan klik Coba Lagi.' };
        }
      };
      const [
        statsRes,
        articlesRes,
        categoriesRes,
        rbacRes,
        usersRes,
        subsRes,
        adsRes,
        heroRes,
        paywallRes,
        seriesRes,
        memberOrdersRes,
        memberPlansRes,
        trafficRes,
        revShareRes,
      ] = await Promise.all([
        fetchRetry('/api/stats', { headers: authHeader }),
        canManageArticles
          ? fetchRetry('/api/admin/articles', { headers: authHeader })
          : fetchRetry('/api/articles'),
        fetchRetry('/api/categories'),
        isAdminRole(currentUser?.role) || canEditRBAC || canManageUsers
          ? fetchRetry('/api/admin/rbac', { headers: authHeader, cache: 'no-store' })
          : Promise.resolve(null),
        canManageUsers ? fetchRetry('/api/admin/users', { headers: authHeader, cache: 'no-store' }) : Promise.resolve(null),
        canManageSubscribers
          ? fetchRetry('/api/admin/subscribers', { headers: authHeader })
          : Promise.resolve(null),
        canManageAds
          ? fetchRetry('/api/admin/ads', { headers: authHeader })
          : Promise.resolve(null),
        fetchRetry('/api/hero-settings'),
        fetchRetry('/api/settings/paywall'),
        canManageArticles
          ? fetchRetry('/api/admin/series', { headers: authHeader })
          : Promise.resolve(null),
        canManageAds
          ? fetchRetry('/api/admin/membership/orders', { headers: authHeader })
          : Promise.resolve(null),
        canManageAds || canManageUsers
          ? fetchRetry('/api/admin/membership/plans', { headers: authHeader })
          : Promise.resolve(null),
        fetchRetry(`/api/admin/traffic?days=${trafficDaysRef.current}`, { headers: authHeader }),
        canManageAds
          ? fetchRetry('/api/admin/revenue-share', { headers: authHeader })
          : Promise.resolve(null),
      ]);

      if (rbacRes) {
        if (rbacRes.status === 401 || rbacRes.status === 403) {
          const errBody = await rbacRes.json().catch(() => ({}));
          const reason = typeof errBody?.error === 'string' && errBody.error ? ` (${errBody.error})` : '';
          throw new Error(
            rbacRes.status === 403
              ? `Akses ditolak${reason}. Pastikan login menggunakan akun Admin atau Super Admin.`
              : `Sesi admin tidak valid atau sudah berakhir${reason}. Silakan login ulang.`
          );
        }
        if (!rbacRes.ok) {
          throw new Error('Server sedang sibuk memuat data panel. Silakan klik Coba Lagi.');
        }
      }

      const [
        statsJson,
        articlesJson,
        categoriesJson,
        rbacJson,
        usersJson,
        subsJson,
        adsJson,
        heroJson,
        paywallJson,
        seriesJson,
        memberOrdersJson,
        memberPlansJson,
        trafficJson,
        revShareJson,
      ] = await Promise.all([
        safeJson(statsRes),
        safeJson(articlesRes),
        safeJson(categoriesRes),
        safeJson(rbacRes),
        safeJson(usersRes),
        safeJson(subsRes),
        safeJson(adsRes),
        heroRes.ok ? safeJson(heroRes) : Promise.resolve({ data: null }),
        paywallRes.ok ? safeJson(paywallRes) : Promise.resolve(null),
        seriesRes && seriesRes.ok ? safeJson(seriesRes) : Promise.resolve({ data: [] }),
        memberOrdersRes && memberOrdersRes.ok ? safeJson(memberOrdersRes) : Promise.resolve({ data: [] }),
        memberPlansRes && memberPlansRes.ok ? safeJson(memberPlansRes) : Promise.resolve({ data: [] }),
        trafficRes && trafficRes.ok ? safeJson(trafficRes) : Promise.resolve({ data: null }),
        revShareRes && revShareRes.ok ? safeJson(revShareRes) : Promise.resolve({ data: null }),
      ]);

      setStats(statsJson.data || null);
      setArticles(articlesJson.data || []);
      if (canManageArticles) {
        const groups: AdminSeriesGroup[] = seriesJson?.data || [];
        setSeriesGroups(groups);
        setSeriesFreeUpToMap((prev) => {
          const next = { ...prev };
          for (const g of groups) {
            if (next[g.seriesSlug] === undefined) {
              let freeCountPrefix = 0;
              for (const p of g.parts) {
                if (!p.isPaid) freeCountPrefix++;
                else break;
              }
              next[g.seriesSlug] = freeCountPrefix;
            }
          }
          return next;
        });
      }
      if (heroJson?.data) {
        setHeroSettings(heroJson.data);
      }
      if (paywallJson) {
        setPaywallSettings({
          enabled: Boolean(paywallJson.enabled ?? paywallJson.data?.enabled ?? true),
          freeLimit: Number(paywallJson.freeLimit ?? paywallJson.data?.freeLimit ?? 10),
          videoFolderEnabled: Boolean(
            paywallJson.videoFolderEnabled ?? paywallJson.data?.videoFolderEnabled ?? true
          ),
          videoMaxSizeMB: Number(
            paywallJson.videoMaxSizeMB ?? paywallJson.data?.videoMaxSizeMB ?? 1.3
          ),
        });
      }
      setCategories(
        ((categoriesJson.data || []) as Category[]).filter(
          (c) => c.id !== 'all' && c.name.toLowerCase() !== 'view all'
        )
      );
      if (rbacRes && rbacRes.ok && rbacJson?.data) {
        setRbacDefinitions(rbacJson.data.definitions || []);
        setRbacMatrix(rbacJson.data.matrix || null);
        setRbacDirty(false);
      }
      if (usersRes && usersRes.ok) {
        setUsers(usersJson.data || []);
      } else if (!canManageUsers) {
        setUsers([]);
      }
      if (subsRes && subsRes.ok) {
        setSubscribers(subsJson.data || []);
      } else if (!canManageSubscribers) {
        setSubscribers([]);
      }
      if (adsRes && adsRes.ok) {
        setAds(adsJson.data || []);
        setSponsorAds(adsJson.sponsorAds || []);
        if (adsJson.rotationMode) {
          setAdRotationMode(adsJson.rotationMode as AdRotationMode);
        }
      } else if (!canManageAds) {
        setAds([]);
        setSponsorAds([]);
      }
      if (memberOrdersRes && memberOrdersRes.ok) {
        setMembershipOrders(memberOrdersJson.data || []);
      } else if (!canManageAds) {
        setMembershipOrders([]);
      }
      if (memberPlansRes && memberPlansRes.ok) {
        setMembershipPlans(memberPlansJson.data || []);
      }
      if (trafficRes && trafficRes.ok && trafficJson?.data) {
        trafficCacheRef.current = {
          [trafficDaysRef.current]: trafficJson.data,
        };
        setTrafficData(trafficJson.data);
      }
      if (canManageAds && revShareRes && revShareRes.ok && revShareJson?.data) {
        setOverviewPayouts(revShareJson.data.payouts || []);
      } else if (!canManageAds) {
        setOverviewPayouts([]);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data dashboard');
    } finally {
      setLoading(false);
    }
  }, [token, canManageUsers, canManageSubscribers, canManageArticles, canManageAds]);

  const handleChangeTrafficDays = useCallback(
    async (nextDays: 7 | 28 | 90) => {
      const reqId = ++trafficReqIdRef.current;
      setTrafficDays(nextDays);
      trafficDaysRef.current = nextDays;
      const cached = trafficCacheRef.current[nextDays];
      if (cached) {
        setTrafficData(cached);
      }
      if (!token) return;
      if (!cached) {
        setTrafficLoading(true);
      }
      try {
        const res = await fetch(`/api/admin/traffic?days=${nextDays}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const json = await res.json();
          if (json?.data) {
            trafficCacheRef.current[nextDays] = json.data;
            if (trafficReqIdRef.current === reqId) {
              setTrafficData(json.data);
            }
          }
        }
      } catch {
        // Keep current chart series on transient error
      } finally {
        if (trafficReqIdRef.current === reqId) {
          setTrafficLoading(false);
        }
      }
    },
    [token]
  );

  useEffect(() => {
    if (hasAdminPanelAccess(currentUser) && token) {
      loadDashboardData();
    } else {
      setLoading(false);
    }
  }, [currentUser, token, loadDashboardData]);

  // Close drawer/modals with Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (userModalOpen) {
        setUserModalOpen(false);
      } else if (mobileSidebarOpen) {
        setMobileSidebarOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [userModalOpen, mobileSidebarOpen]);

  const syncAdminUrl = useCallback(
    (tab: AdminTab, subTab: 'list' | 'settings' = 'list', push = true) => {
      const basePrefix = window.location.pathname.startsWith('/super-admin')
        ? '/super-admin'
        : '/admin';
      const slug = ADMIN_TAB_SLUGS[tab];
      const nextPath =
        tab === 'overview'
          ? basePrefix
          : tab === 'ads' && subTab === 'settings'
            ? `${basePrefix}/${slug}/midtrans`
            : `${basePrefix}/${slug}`;
      if (`${window.location.pathname}${window.location.search}` !== nextPath) {
        if (push) {
          window.history.pushState({}, '', nextPath);
        } else {
          window.history.replaceState({}, '', nextPath);
        }
      }
    },
    []
  );

  useEffect(() => {
    const handlePopState = () => {
      const next = readAdminRouteState();
      if (next.tab !== 'write') {
        setEditingArticle(null);
        setDraftSeriesTarget(null);
      }
      setActiveTab(next.tab);
      setAdsSubTab(next.adsSubTab);
      setMobileSidebarOpen(false);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const switchTab = (tab: AdminTab, subTab: 'list' | 'settings' = adsSubTab) => {
    if (tab !== 'write') {
      setEditingArticle(null);
      setDraftSeriesTarget(null);
    }
    setActiveTab(tab);
    setMobileSidebarOpen(false);
    syncAdminUrl(tab, tab === 'ads' ? subTab : 'list', true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const changeAdsSubTab = (subTab: 'list' | 'settings') => {
    setAdsSubTab(subTab);
    syncAdminUrl('ads', subTab, true);
  };

  const openCreateArticleEditor = () => {
    setEditingArticle(null);
    setDraftSeriesTarget(null);
    setEditorReturnTab('articles');
    setActiveTab('write');
    setMobileSidebarOpen(false);
    syncAdminUrl('write', 'list', true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openCreateSeriesPartEditor = (group?: AdminSeriesGroup) => {
    setEditingArticle(null);
    if (group) {
      const maxOrder = group.parts.reduce((m, p) => Math.max(m, p.seriesOrder || 1), 0);
      setDraftSeriesTarget({
        seriesTitle: group.seriesTitle,
        seriesSlug: group.seriesSlug,
        seriesOrder: maxOrder + 1,
        isPaid: group.paidCount > 0,
      });
    } else {
      setDraftSeriesTarget({
        seriesTitle: '',
        seriesSlug: '',
        seriesOrder: 1,
        isPaid: false,
      });
    }
    setEditorReturnTab('series');
    setActiveTab('write');
    setMobileSidebarOpen(false);
    syncAdminUrl('write', 'list', true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openEditArticleEditor = (art: Article, returnTab: 'articles' | 'series' = 'articles') => {
    setEditingArticle(art);
    setDraftSeriesTarget(null);
    setEditorReturnTab(returnTab);
    setActiveTab('write');
    setMobileSidebarOpen(false);
    syncAdminUrl('write', 'list', true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Computed metrics for overview
  const totalUsersCount = stats ? stats.totalUsers : users.length;
  const activeUsersCount = stats ? stats.activeUsers : users.filter((u) => u.status === 'active').length;
  const suspendedUsersCount = users.filter((u) => u.status === 'suspended').length;

  const topArticles = useMemo(
    () => [...articles].sort((a, b) => b.views - a.views).slice(0, 5),
    [articles]
  );

  const recentUsers = useMemo(
    () =>
      [...users]
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, 4),
    [users]
  );

  const rbacRoles = useMemo(() => {
    const builtins = [...BUILTIN_ROLES] as string[];
    if (!rbacMatrix) return builtins;
    const custom = Object.keys(rbacMatrix)
      .filter((r) => !builtins.includes(r))
      .sort();
    return [...builtins, ...custom];
  }, [rbacMatrix]);

  const roleCounts = useMemo(() => {
    const counts: Record<string, number> = {
      super_admin: 0,
      admin: 0,
      penulis: 0,
      pembaca: 0,
    };
    users.forEach((u) => {
      counts[u.role] = (counts[u.role] || 0) + 1;
    });
    return counts;
  }, [users]);

  const categoryNames = useMemo(
    () => (categories.length > 0 ? categories.map((c) => c.name) : ARTICLE_CATEGORY_OPTIONS),
    [categories]
  );

  // Filtered lists
  const filteredUsers = users.filter((u) => {
    const matchSearch =
      !userSearch ||
      u.name.toLowerCase().includes(userSearch.toLowerCase()) ||
      u.email.toLowerCase().includes(userSearch.toLowerCase());
    const matchRole = roleFilter === 'all' || u.role === roleFilter;
    return matchSearch && matchRole;
  });

  const matchesPeriodFilter = (dateStr: string, period: string) => {
    if (period === 'all') return true;
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return true;
    const now = new Date();
    if (period === 'today') {
      return (
        d.getFullYear() === now.getFullYear() &&
        d.getMonth() === now.getMonth() &&
        d.getDate() === now.getDate()
      );
    }
    if (period === '7d') {
      const cutoff = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      return d.getTime() >= cutoff.getTime();
    }
    if (period === 'this_month') {
      return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
    }
    if (period === 'last_month') {
      const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      return d.getFullYear() === prev.getFullYear() && d.getMonth() === prev.getMonth();
    }
    if (period === '3m') {
      const cutoff = new Date(now.getFullYear(), now.getMonth() - 2, 1);
      return d.getTime() >= cutoff.getTime();
    }
    return true;
  };

  const editorialArticles = articles.filter(
    (a) =>
      a.status !== 'pending' &&
      a.status !== 'rejected' &&
      !(a.seriesSlug && a.seriesSlug.trim())
  );
  const filteredArticles = editorialArticles
    .filter((a) => {
      const st = a.status || 'published';
      const matchSearch =
        !articleSearch ||
        a.title.toLowerCase().includes(articleSearch.toLowerCase()) ||
        a.author.name.toLowerCase().includes(articleSearch.toLowerCase());
      const matchCat = articleCategoryFilter === 'all' || a.category === articleCategoryFilter;
      const matchStatus =
        articleStatusFilter === 'all' ? st !== 'trash' : st === articleStatusFilter;
      const matchPeriod = matchesPeriodFilter(a.publishedAt, articlePeriodFilter);
      const matchAccess =
        articleAccessFilter === 'all' ||
        (articleAccessFilter === 'paid' ? Boolean(a.isPaid) : !a.isPaid);
      return matchSearch && matchCat && matchStatus && matchPeriod && matchAccess;
    })
    .sort((a, b) => {
      const ta = new Date(a.publishedAt).getTime() || 0;
      const tb = new Date(b.publishedAt).getTime() || 0;
      switch (articleSortBy) {
        case 'oldest':
          return ta - tb;
        case 'most_viewed':
          return (b.views || 0) - (a.views || 0);
        case 'most_liked':
          return (b.likes || 0) - (a.likes || 0);
        case 'title_asc':
          return a.title.localeCompare(b.title, 'id-ID');
        default:
          return tb - ta;
      }
    });

  const moderationArticles = articles.filter(
    (a) => a.status === 'pending' || a.status === 'rejected'
  );
  const filteredModerationArticles = moderationArticles
    .filter((a) => {
      const st = a.status || 'pending';
      const matchSearch =
        !moderationSearch ||
        a.title.toLowerCase().includes(moderationSearch.toLowerCase()) ||
        a.author.name.toLowerCase().includes(moderationSearch.toLowerCase());
      const matchStatus = moderationStatusFilter === 'all' || st === moderationStatusFilter;
      const matchPeriod = matchesPeriodFilter(a.publishedAt, moderationPeriodFilter);
      return matchSearch && matchStatus && matchPeriod;
    })
    .sort((a, b) => {
      const ta = new Date(a.publishedAt).getTime() || 0;
      const tb = new Date(b.publishedAt).getTime() || 0;
      return moderationSortBy === 'oldest' ? ta - tb : tb - ta;
    });

  const draftArticlesCount = editorialArticles.filter((a) => a.status === 'draft').length;
  const scheduledArticlesCount = editorialArticles.filter((a) => a.status === 'scheduled').length;
  const trashArticlesCount = editorialArticles.filter((a) => a.status === 'trash').length;
  const pendingArticlesCount = articles.filter((a) => a.status === 'pending').length;
  const publishedArticlesCount = editorialArticles.filter((a) => !a.status || a.status === 'published').length;
  const activeEditorialArticlesCount = editorialArticles.filter((a) => a.status !== 'trash').length;
  const rejectedArticlesCount = articles.filter((a) => a.status === 'rejected').length;

  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      if (articleStatusFilter !== 'all') url.searchParams.set('status', articleStatusFilter);
      else url.searchParams.delete('status');
      if (articleCategoryFilter !== 'all') url.searchParams.set('category', articleCategoryFilter);
      else url.searchParams.delete('category');
      if (articleSearch.trim()) url.searchParams.set('q', articleSearch.trim());
      else url.searchParams.delete('q');
      window.history.replaceState({}, '', url.toString());
    } catch {
      // ignore
    }
  }, [articleStatusFilter, articleCategoryFilter, articleSearch]);

  useEffect(() => {
    if (activeTab !== 'categories') return;
    fetch('/api/tags')
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => setTagsList(Array.isArray(d) ? d : []))
      .catch(() => { });
    fetch('/api/media', { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => setMediaLibrary(Array.isArray(d) ? d : []))
      .catch(() => { });
  }, [activeTab, token]);

  const filteredSubs = subscribers.filter(
    (s) => !subSearch || s.email.toLowerCase().includes(subSearch.toLowerCase())
  );

  const pendingSponsorList = useMemo(
    () => sponsorAds.filter((a) => a.status === 'pending'),
    [sponsorAds]
  );
  const pendingSponsorCount = pendingSponsorList.length;
  const activeSponsorCount = useMemo(
    () => sponsorAds.filter((a) => a.status === 'active').length,
    [sponsorAds]
  );

  const pendingReviewList = useMemo(
    () => articles.filter((a) => a.status === 'pending'),
    [articles]
  );

  const paidArticlesCount = useMemo(
    () => editorialArticles.filter((a) => (!a.status || a.status === 'published') && Boolean(a.isPaid)).length,
    [editorialArticles]
  );

  const pendingPayoutsList = useMemo(
    () => overviewPayouts.filter((p) => p.status === 'pending'),
    [overviewPayouts]
  );

  const revenueSummary = useMemo(() => {
    const paidAds = sponsorAds.filter((a) => a.paymentStatus === 'paid' && a.status !== 'rejected');
    const unpaidAds = sponsorAds.filter((a) => a.paymentStatus !== 'paid' && a.status !== 'rejected');
    const paidMembers = membershipOrders.filter((m) => m.paymentStatus === 'paid');
    const unpaidMembers = membershipOrders.filter((m) => m.paymentStatus === 'unpaid');
    const sponsorPaidTotal = paidAds.reduce((sum, a) => sum + (a.price || 0), 0);
    const memberPaidTotal = paidMembers.reduce((sum, m) => sum + (m.amount || 0), 0);
    const paidPayouts = overviewPayouts.filter((p) => p.status === 'paid');
    const payoutNet = (p: CreatorPayout) => p.netAmount ?? Math.max(0, (p.amount || 0) - (p.adminFee || 0));

    return {
      sponsorPaidTotal,
      sponsorPaidCount: paidAds.length,
      memberPaidTotal,
      memberPaidCount: paidMembers.length,
      paidTotal: sponsorPaidTotal + memberPaidTotal,
      pendingTotal:
        unpaidAds.reduce((sum, a) => sum + (a.price || 0), 0) +
        unpaidMembers.reduce((sum, m) => sum + (m.amount || 0), 0),
      paidCount: paidAds.length + paidMembers.length,
      unpaidCount: unpaidAds.length + unpaidMembers.length,
      pendingPayoutCount: pendingPayoutsList.length,
      pendingPayoutNet: pendingPayoutsList.reduce((sum, p) => sum + payoutNet(p), 0),
      paidPayoutCount: paidPayouts.length,
      paidPayoutNet: paidPayouts.reduce((sum, p) => sum + payoutNet(p), 0),
    };
  }, [sponsorAds, membershipOrders, overviewPayouts, pendingPayoutsList]);

  const resolvedQueueTab: 'ads' | 'review' | 'payout' =
    (overviewQueueTab === 'ads' && canManageAds) ||
      (overviewQueueTab === 'review' && canManageArticles) ||
      (overviewQueueTab === 'payout' && canManageAds)
      ? overviewQueueTab
      : canManageAds
        ? 'ads'
        : 'review';

  // Access guard if user lacks admin panel access
  if (!currentUser || !hasAdminPanelAccess(currentUser)) {
    return (
      <div className="min-h-screen bg-[#F9FAFB] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-3xl border border-[#EAECF0] shadow-lg p-6 sm:p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[#F2F4F7] text-[#101828] flex items-center justify-center mx-auto">
            <Shield className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-[#101828]">Akses Khusus Admin</h1>
          <p className="text-sm text-[#475467] leading-relaxed">
            Halaman ini hanya dapat diakses oleh akun Administrator. Silakan masuk terlebih dahulu.
          </p>
          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="min-h-[44px] flex-1 px-4 py-2.5 rounded-full border border-[#D0D5DD] text-sm font-semibold text-[#344054] hover:bg-gray-50 cursor-pointer"
            >
              Kembali ke Blog
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/login')}
              className="min-h-[44px] flex-1 px-4 py-2.5 rounded-full bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-sm font-semibold hover:bg-[#1D2939] cursor-pointer"
            >
              Login Admin
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Open User Modal
  const openCreateUserModal = () => {
    setEditingUser(null);
    setUserForm({
      name: '',
      email: '',
      password: '',
      role: 'pembaca',
      status: 'active',
      subscriptionTier: 'free',
      verified: false,
    });
    setUserFormError('');
    setUserModalOpen(true);
  };

  const openEditUserModal = (u: User) => {
    setEditingUser(u);
    setUserForm({
      name: u.name,
      email: u.email,
      password: '',
      role: u.role,
      status: u.status,
      subscriptionTier: u.subscriptionTier === 'premium' ? 'premium' : 'free',
      verified: Boolean(u.verified),
    });
    setUserFormError('');
    setUserModalOpen(true);
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserSubmitting(true);
    setUserFormError('');

    try {
      if (editingUser) {
        const body: Record<string, string | boolean> = {
          name: userForm.name,
          email: userForm.email,
          role: userForm.role,
          status: userForm.status,
          subscriptionTier: userForm.subscriptionTier,
          verified: userForm.verified,
        };
        if (userForm.password.trim()) {
          body.password = userForm.password;
        }
        const res = await fetch(`/api/admin/users/${editingUser.id}`, {
          method: 'PUT',
          headers: authHeaders(),
          body: JSON.stringify(body),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Gagal memperbarui akun');
        if (json.data) {
          setUsers((prev) => prev.map((u) => (u.id === editingUser.id ? json.data : u)));
        }
        showToast(`Akun ${userForm.name} berhasil diperbarui.`);
      } else {
        const res = await fetch('/api/admin/users', {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify(userForm),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Gagal membuat akun baru');
        if (json.data) {
          setUsers((prev) => [json.data, ...prev.filter((u) => u.id !== json.data.id)]);
        }
        showToast(`Akun ${userForm.name} berhasil ditambahkan.`);
      }
      setUserModalOpen(false);
      await loadDashboardData();
    } catch (err: unknown) {
      setUserFormError(err instanceof Error ? err.message : 'Terjadi kesalahan');
    } finally {
      setUserSubmitting(false);
    }
  };

  const handleToggleUserTier = async (u: User) => {
    const nextTier: 'free' | 'premium' =
      u.subscriptionTier === 'premium' ? 'free' : 'premium';
    try {
      const res = await fetch(`/api/admin/users/${u.id}`, {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify({ subscriptionTier: nextTier }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal mengubah paket langganan');
      showToast(
        `Akun ${u.name} diubah ke paket ${nextTier === 'premium' ? '✨ Premium' : 'Free'}.`
      );
      await loadDashboardData();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Gagal mengubah paket langganan');
    }
  };

  const handleSeriesBulkFreeUpTo = async (group: AdminSeriesGroup, freeUpToPart: number) => {
    setSeriesSavingSlug(group.seriesSlug);
    try {
      const safeCutoff = Math.max(0, Math.floor(freeUpToPart));
      const res = await fetch('/api/admin/series/bulk-lock', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          seriesSlug: group.seriesSlug,
          seriesTitle: group.seriesTitle,
          freeUpToPart: safeCutoff,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memperbarui kunci series');
      showToast(
        `Aturan Series "${group.seriesTitle}" diperbarui: Gratis s/d Part ${safeCutoff}.`
      );
      await loadDashboardData();
      onArticlesChanged();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan aturan series');
    } finally {
      setSeriesSavingSlug(null);
    }
  };

  const handleToggleSeriesPartPaid = async (
    group: AdminSeriesGroup,
    partId: string,
    nextIsPaid: boolean
  ) => {
    setSeriesSavingSlug(group.seriesSlug);
    try {
      const res = await fetch('/api/admin/series/bulk-lock', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          seriesSlug: group.seriesSlug,
          seriesTitle: group.seriesTitle,
          parts: group.parts.map((p) => ({
            id: p.id,
            seriesOrder: p.seriesOrder || 1,
            isPaid: p.id === partId ? nextIsPaid : Boolean(p.isPaid),
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal mengubah akses part');
      showToast(
        `Status chapter berhasil diubah ke ${nextIsPaid ? 'Berbayar' : 'Gratis'}.`
      );
      await loadDashboardData();
      onArticlesChanged();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Gagal memperbarui status part');
    } finally {
      setSeriesSavingSlug(null);
    }
  };

  const handleToggleUserStatus = async (u: User) => {
    const nextStatus = u.status === 'active' ? 'suspended' : 'active';
    try {
      const res = await fetch(`/api/admin/users/${u.id}`, {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify({ status: nextStatus }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal mengubah status akun');
      showToast(`Status ${u.name} diubah menjadi ${nextStatus}.`);
      await loadDashboardData();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Gagal memperbarui status');
    }
  };

  const handleDeleteUser = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/users/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal menghapus akun');
      setConfirmDeleteUserId(null);
      showToast('Akun berhasil dihapus.');
      await loadDashboardData();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus akun');
    }
  };

  // Article Actions
  const handleArticleSaved = async (savedArticle: Article, isEdit: boolean) => {
    setEditingArticle(null);
    setDraftSeriesTarget(null);
    const nextTab = savedArticle.seriesSlug?.trim() ? 'series' : editorReturnTab;
    switchTab(nextTab);
    showToast(
      savedArticle.status === 'draft'
        ? 'Artikel disimpan ke Draf.'
        : isEdit
          ? 'Artikel berhasil diperbarui.'
          : 'Artikel baru berhasil diterbitkan.'
    );
    await loadDashboardData();
    onArticlesChanged();
  };

  const handleDeleteArticle = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/articles/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal menghapus artikel');
      setConfirmDeleteArticleId(null);
      showToast('Artikel berhasil dihapus.');
      await loadDashboardData();
      onArticlesChanged();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus artikel');
    }
  };

  const handleDeleteSeries = async (group: AdminSeriesGroup) => {
    try {
      for (const part of group.parts) {
        const res = await fetch(`/api/admin/articles/${part.id}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) {
          const json = await res.json().catch(() => ({}));
          throw new Error(json.error || `Gagal menghapus part "${part.title}"`);
        }
      }
      setConfirmDeleteSeriesGroup(null);
      showToast(`Series "${group.seriesTitle}" beserta ${group.parts.length} part berhasil dihapus.`);
      await loadDashboardData();
      onArticlesChanged();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus series');
    }
  };

  const REJECT_REASON_PRESETS = [
    'Perlu perbaikan tata bahasa & typo',
    'Materi kurang mendalam / perlu sumber',
    'Topik duplikat / sudah ada',
    'Tidak sesuai pedoman konten',
  ];

  const handleReviewArticle = async (
    id: string,
    status: 'published' | 'rejected',
    reviewNote = ''
  ) => {
    const trimmedNote = reviewNote.trim();
    if (status === 'rejected' && !trimmedNote) {
      showToast('Alasan penolakan wajib diisi sebelum menolak artikel.');
      return;
    }
    try {
      const res = await fetch(`/api/admin/articles/${id}/review`, {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify({ status, reviewNote: trimmedNote }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memproses moderasi artikel');
      setRejectingArticleId(null);
      setRejectNote('');
      showToast(
        status === 'published'
          ? 'Artikel disetujui & ditayangkan ke publik.'
          : 'Artikel ditolak dan tidak ditayangkan.'
      );
      await loadDashboardData();
      onArticlesChanged();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Gagal memproses moderasi');
    }
  };

  const handleClearRejectedArticles = async () => {
    const rejectedList = articles.filter((a) => a.status === 'rejected');
    if (rejectedList.length === 0) {
      setConfirmClearRejectedOpen(false);
      return;
    }
    setClearingRejected(true);
    try {
      const results = await Promise.all(
        rejectedList.map((a) =>
          fetch(`/api/admin/articles/${a.id}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${token}` },
          })
        )
      );
      const okCount = results.filter((r) => r.ok).length;
      setConfirmClearRejectedOpen(false);
      showToast(`${okCount} artikel ditolak berhasil dibersihkan.`);
      await loadDashboardData();
      onArticlesChanged();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Gagal membersihkan artikel ditolak');
    } finally {
      setClearingRejected(false);
    }
  };

  // Category Actions
  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setCategorySubmitting(true);
    setCategoryFormError('');
    try {
      const res = await fetch('/api/admin/categories', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(categoryForm),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal menambahkan kategori');
      showToast(`Kategori "${json.data?.name || categoryForm.name}" ditambahkan.`);
      setCategoryForm({ name: '', description: '' });
      await loadDashboardData();
      onArticlesChanged();
    } catch (err: unknown) {
      setCategoryFormError(err instanceof Error ? err.message : 'Gagal menambahkan kategori');
    } finally {
      setCategorySubmitting(false);
    }
  };

  const handleDeleteCategory = async (id: string) => {
    setDeletingCategory(true);
    try {
      const qs = replacementCategoryId ? `?replacementId=${encodeURIComponent(replacementCategoryId)}` : '';
      const res = await fetch(`/api/admin/categories/${id}${qs}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal menghapus kategori');
      setConfirmDeleteCategoryId(null);
      setReplacementCategoryId('');
      showToast('Kategori berhasil dihapus.');
      await loadDashboardData();
      onArticlesChanged();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus kategori');
    } finally {
      setDeletingCategory(false);
    }
  };

  const handleBulkArticleAction = async (
    action: 'publish' | 'draft' | 'trash' | 'restore' | 'delete_permanent'
  ) => {
    if (selectedArticleIds.length === 0) return;
    setBulkActionLoading(true);
    try {
      const res = await fetch('/api/admin/articles/bulk', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ ids: selectedArticleIds, action }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Aksi massal gagal');
      setSelectedArticleIds([]);
      showToast(`Aksi massal berhasil diterapkan (${json.updated || selectedArticleIds.length} artikel).`);
      await loadDashboardData();
      onArticlesChanged();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Aksi massal gagal');
    } finally {
      setBulkActionLoading(false);
    }
  };

  const handleCreateTag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTagName.trim()) return;
    setTagSubmitting(true);
    try {
      const res = await fetch('/api/admin/tags', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ name: newTagName.trim(), description: '' }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Gagal membuat tag');
      setNewTagName('');
      const refreshed = await fetch('/api/tags').then((r) => (r.ok ? r.json() : []));
      setTagsList(Array.isArray(refreshed) ? refreshed : []);
      showToast('Tag berhasil disimpan.');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Gagal membuat tag');
    } finally {
      setTagSubmitting(false);
    }
  };

  const handleDeleteTag = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/tags/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Gagal menghapus tag');
      setTagsList((prev) => prev.filter((t) => t.id !== id));
      showToast('Tag dihapus.');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus tag');
    }
  };

  // RBAC Actions
  const handleToggleRBACPermission = (role: UserRole, permKey: string) => {
    if (!canEditRBAC || role === 'super_admin' || !rbacMatrix) return;
    setRbacMatrix((prev) => {
      if (!prev) return prev;
      const currentList = prev[role] || [];
      const exists = currentList.includes(permKey);
      const nextList = exists
        ? currentList.filter((p) => p !== permKey)
        : [...currentList, permKey];
      return { ...prev, [role]: nextList };
    });
    setRbacDirty(true);
  };

  const saveRBACMatrix = async (
    nextMatrix: RolePermissionsMap | null,
    resetDefault = false,
    successMessage?: string
  ) => {
    if (!canEditRBAC) return false;
    setRbacSaving(true);
    try {
      const res = await fetch('/api/admin/rbac', {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify(resetDefault ? { resetDefault: true } : { matrix: nextMatrix }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan aturan RBAC');
      setRbacDefinitions(json.data.definitions || []);
      setRbacMatrix(json.data.matrix || null);
      setRbacDirty(false);
      showToast(
        successMessage ||
          (resetDefault ? 'Hak akses RBAC dikembalikan ke default.' : 'Matriks RBAC berhasil disimpan.')
      );
      onPermissionsChanged?.();
      return true;
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan RBAC');
      return false;
    } finally {
      setRbacSaving(false);
    }
  };

  const handleSaveRBAC = async (resetDefault = false) => {
    await saveRBACMatrix(rbacMatrix, resetDefault);
  };

  const handleAddCustomRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditRBAC || !rbacMatrix) return;
    const slug = newRoleName
      .trim()
      .toLowerCase()
      .replace(/[\s-]+/g, '_')
      .replace(/[^a-z0-9_]/g, '');
    if (!/^[a-z][a-z0-9_]{1,31}$/.test(slug)) {
      setNewRoleError('Nama role minimal 2 karakter, diawali huruf (contoh: editor_berita).');
      return;
    }
    if (
      ['super_admin', 'superadmin', 'admin', 'penulis', 'author', 'pembaca', 'member'].includes(slug) ||
      rbacMatrix[slug]
    ) {
      setNewRoleError(`Role "${slug}" sudah ada atau termasuk role sistem.`);
      return;
    }
    setNewRoleError('');
    const clonedPerms = newRoleCloneFrom && rbacMatrix[newRoleCloneFrom]
      ? [...rbacMatrix[newRoleCloneFrom]]
      : [];
    const nextMatrix: RolePermissionsMap = {
      ...rbacMatrix,
      [slug]: clonedPerms,
    };
    const ok = await saveRBACMatrix(
      nextMatrix,
      false,
      `Role "${formatRoleLabel(slug)}" berhasil ditambahkan.`
    );
    if (ok) {
      setNewRoleName('');
      setNewRoleCloneFrom('');
      setShowAddRoleForm(false);
    }
  };

  const handleDeleteCustomRole = async (roleKey: string) => {
    if (!canEditRBAC || !rbacMatrix) return;
    if ((BUILTIN_ROLES as readonly string[]).includes(roleKey)) return;
    const nextMatrix: RolePermissionsMap = { ...rbacMatrix };
    delete nextMatrix[roleKey];
    await saveRBACMatrix(nextMatrix, false, `Role "${formatRoleLabel(roleKey)}" berhasil dihapus.`);
  };

  // Subscriber Actions
  const handleDeleteSubscriber = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/subscribers/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Gagal menghapus subscriber');
      setConfirmDeleteSubId(null);
      showToast('Subscriber dihapus.');
      await loadDashboardData();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus');
    }
  };

  const handleExportSubscribersCSV = () => {
    const header = 'Email,Source,SubscribedAt\n';
    const rows = subscribers
      .map((s) => `"${s.email}","${s.source}","${s.createdAt}"`)
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'polindra-newsletter-subscribers.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  type NavItemEntry = {
    id: AdminTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
    highlightBadge?: boolean;
  };

  const rawNavGroups: Array<{ title: string; items: NavItemEntry[] }> = [
    {
      title: 'Ikhtisar',
      items: [
        { id: 'overview' as const, label: 'Ringkasan', icon: LayoutDashboard },
        ...(canManageAds ? [{ id: 'revenue' as const, label: 'Pendapatan', icon: Wallet }] : []),
      ],
    },
    {
      title: 'Konten & Monetisasi',
      items: [
        ...(canManageArticles ? [{ id: 'articles' as const, label: 'Manajemen Artikel', icon: FileText }] : []),
        ...(canManageArticles
          ? [
            {
              id: 'moderation' as const,
              label: 'Konfirmasi Artikel',
              icon: ClipboardCheck,
              badge: pendingArticlesCount > 0 ? pendingArticlesCount : undefined,
              highlightBadge: pendingArticlesCount > 0,
            },
          ]
          : []),
        ...(canManageArticles ? [{ id: 'series' as const, label: 'Manajemen Series', icon: BookOpen }] : []),
        ...(canManageCategories ? [{ id: 'categories' as const, label: 'Kategori', icon: Tag }] : []),
        ...(canCreateArticles ? [{ id: 'write' as const, label: 'Tulis Artikel', icon: PenSquare }] : []),
        ...(canManageAds
          ? [
            {
              id: 'ads' as const,
              label: 'Iklan & Promo',
              icon: Megaphone,
              badge: pendingSponsorCount > 0 ? pendingSponsorCount : undefined,
              highlightBadge: pendingSponsorCount > 0,
            },
          ]
          : []),
      ],
    },
    {
      title: 'Pengelolaan',
      items: [
        ...(canManageUsers ? [{ id: 'users' as const, label: 'Manajemen Akun', icon: Users }] : []),
        ...(canManageSubscribers ? [{ id: 'subscribers' as const, label: 'Newsletter', icon: Mail }] : []),
        ...(canManageSettings ? [{ id: 'cms' as const, label: 'CMS & Tampilan', icon: Palette }] : []),
        ...(canManageSettings ? [{ id: 'seo' as const, label: 'SEO & Sitemap GSC', icon: Search }] : []),
        ...(canManageArticles ? [{ id: 'dagangbot' as const, label: 'DagangRank AI', icon: Bot }] : []),
        ...(canEditRBAC || isAdminRole(currentUser.role)
          ? [{ id: 'rbac' as const, label: 'Hak Akses (RBAC)', icon: ShieldCheck }]
          : []),
      ],
    },
  ];
  const navGroups = rawNavGroups.filter((group) => group.items.length > 0);

  const renderSidebarContent = (isMobileDrawer: boolean, isCollapsed = false) => (
    <div className="flex flex-col h-full">
      {/* Brand Header */}
      <div
        className={`h-[68px] border-b border-[#EAECF0] flex items-center justify-between gap-2 shrink-0 ${
          !isCollapsed && cms.brand.logoMode === 'wide' ? 'px-2.5' : 'px-3'
        }`}
      >
        <button
          type="button"
          onClick={() => switchTab('overview')}
          title={isCollapsed ? `${cms.brand.sidebarTitle} — Ringkasan` : undefined}
          className={`flex items-center min-w-0 cursor-pointer text-left ${
            isCollapsed
              ? 'flex-1 justify-center px-0'
              : cms.brand.logoMode === 'wide'
                ? 'flex-1 px-1'
                : 'px-2'
          }`}
        >
          <span
            className={`flex items-center shrink-0 ${isCollapsed
              ? 'w-9 h-9 justify-center'
              : cms.brand.logoMode === 'wide'
                ? 'h-14 w-full justify-start'
                : 'h-10 min-w-[36px] justify-center'
              }`}
          >
            <img
              src={isCollapsed ? cms.brand.faviconUrl || '/favicon.png' : cms.brand.logoUrl || '/logo.png'}
              alt={cms.brand.siteName}
              className={
                isCollapsed
                  ? 'w-9 h-9 object-contain'
                  : cms.brand.logoMode === 'wide'
                    ? 'h-14 w-auto max-w-full object-contain object-left'
                    : 'h-9 w-auto max-w-[120px] object-contain'
              }
            />
          </span>
          {cms.brand.logoMode !== 'wide' && (
            <div
              className={`min-w-0 overflow-hidden whitespace-nowrap transition-all duration-200 ease-out ${isCollapsed
                ? 'opacity-0 max-w-0 ml-0 pointer-events-none'
                : 'opacity-100 max-w-[165px] ml-2.5'
                }`}
            >
              <div className="text-sm font-bold text-[#101828] leading-tight truncate">
                {cms.brand.sidebarTitle}
              </div>
              <div className="text-[11px] text-[#667085] truncate">
                Panel {formatRoleLabel(currentUser.role)}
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

      {/* Navigation Links */}
      <nav aria-label="Navigasi Admin" className="flex-1 overflow-y-auto scrollbar-none px-3 py-3 space-y-3">
        {navGroups.map((group, groupIdx) => (
          <div
            key={group.title}
            className={
              groupIdx > 0
                ? isCollapsed
                  ? 'pt-2 border-t border-[#EAECF0]'
                  : 'pt-1.5'
                : undefined
            }
          >
            <div
              className={`px-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#667085] overflow-hidden whitespace-nowrap transition-all duration-200 ${isCollapsed ? 'h-0 opacity-0 mb-0' : 'h-4 opacity-100 mb-2'
                }`}
            >
              {group.title}
            </div>
            <ul className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => switchTab(item.id)}
                      aria-current={isActive ? 'page' : undefined}
                      title={
                        isCollapsed
                          ? typeof item.badge === 'number'
                            ? `${item.label} (${item.badge})`
                            : item.label
                          : undefined
                      }
                      className={`w-full min-h-[42px] flex items-center justify-between px-2.5 py-2 rounded-xl text-sm font-semibold transition-colors duration-200 cursor-pointer ${isActive
                        ? 'bg-[var(--brand-accent)] text-white shadow-xs'
                        : 'text-[#475467] hover:text-[#101828] hover:bg-[#F2F4F7]'
                        }`}
                    >
                      <span className="flex items-center min-w-0">
                        <span className="w-7 h-7 flex items-center justify-center shrink-0">
                          <Icon className="w-[18px] h-[18px]" />
                        </span>
                        <span
                          className={`truncate whitespace-nowrap overflow-hidden transition-all duration-200 ease-out ${isCollapsed
                            ? 'opacity-0 max-w-0 ml-0'
                            : 'opacity-100 max-w-[140px] ml-2'
                            }`}
                        >
                          {item.label}
                        </span>
                      </span>
                      {typeof item.badge === 'number' && item.badge > 0 && (
                        <span
                          className={`text-xs font-semibold rounded-full shrink-0 overflow-hidden transition-all duration-200 ${isCollapsed
                            ? 'opacity-0 max-w-0 px-0 py-0'
                            : 'opacity-100 max-w-[40px] px-2 py-0.5'
                            } ${isActive
                              ? 'bg-white/15 text-white'
                              : item.highlightBadge
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-[#F2F4F7] text-[#344054]'
                            }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}

        <div className={isCollapsed ? 'pt-2 border-t border-[#EAECF0]' : 'pt-1.5'}>
          <div
            className={`px-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#667085] overflow-hidden whitespace-nowrap transition-all duration-200 ${isCollapsed ? 'h-0 opacity-0 mb-0' : 'h-4 opacity-100 mb-2'
              }`}
          >
            Pintasan
          </div>
          <ul className="space-y-1">
            {canManageSettings && (
              <li>
                <button
                  type="button"
                  onClick={() => {
                    setMobileSidebarOpen(false);
                    setPaywallModalOpen(true);
                  }}
                  title={isCollapsed ? 'Pengaturan Sistem' : undefined}
                  className="w-full min-h-[44px] flex items-center px-2.5 py-2 rounded-xl text-sm font-medium text-[#344054] hover:text-[#101828] hover:bg-[#F2F4F7] transition-colors cursor-pointer"
                >
                  <span className="w-7 h-7 flex items-center justify-center shrink-0">
                    <SlidersHorizontal className="w-[18px] h-[18px] text-[#475467]" />
                  </span>
                  <span
                    className={`whitespace-nowrap overflow-hidden transition-all duration-200 ease-out ${isCollapsed
                      ? 'opacity-0 max-w-0 ml-0'
                      : 'opacity-100 max-w-[140px] ml-2'
                      }`}
                  >
                    Pengaturan Sistem
                  </span>
                </button>
              </li>
            )}
            <li>
              <button
                type="button"
                onClick={() => {
                  setMobileSidebarOpen(false);
                  onNavigate('/');
                }}
                title={isCollapsed ? 'Lihat Blog Publik' : undefined}
                className="w-full min-h-[44px] flex items-center justify-between px-2.5 py-2 rounded-xl text-sm font-medium text-[#344054] hover:text-[#101828] hover:bg-[#F2F4F7] transition-colors cursor-pointer"
              >
                <span className="flex items-center min-w-0">
                  <span className="w-7 h-7 flex items-center justify-center shrink-0">
                    <Globe className="w-[18px] h-[18px] text-[#475467]" />
                  </span>
                  <span
                    className={`whitespace-nowrap overflow-hidden transition-all duration-200 ease-out ${isCollapsed
                      ? 'opacity-0 max-w-0 ml-0'
                      : 'opacity-100 max-w-[140px] ml-2'
                      }`}
                  >
                    Lihat Blog Publik
                  </span>
                </span>
                <ArrowUpRight
                  className={`w-3.5 h-3.5 text-[#667085] shrink-0 transition-opacity duration-200 ${isCollapsed ? 'opacity-0 w-0 overflow-hidden' : 'opacity-100'
                    }`}
                />
              </button>
            </li>
          </ul>
        </div>
      </nav>

      {/* Bottom User Card + Logout */}
      <div className="p-3 border-t border-[#EAECF0] bg-[#F9FAFB]/60 space-y-2 shrink-0">
        <button
          type="button"
          onClick={() => {
            setMobileSidebarOpen(false);
            onNavigate('/profile');
          }}
          className="w-full flex items-center px-2 py-1.5 rounded-xl hover:bg-white transition-colors text-left cursor-pointer"
          title={isCollapsed ? `Profil: ${currentUser.name}` : 'Buka Profil Saya'}
        >
          <img
            src={
              currentUser.avatar ||
              'https://images.unsplash.com/photo-1560250097-0b93528c311a?q=80&w=200&auto=format&fit=crop'
            }
            alt={currentUser.name}
            className="w-8 h-8 rounded-full object-cover ring-1 ring-black/5 shrink-0"
          />
          <div
            className={`min-w-0 leading-tight overflow-hidden whitespace-nowrap transition-all duration-200 ease-out ${isCollapsed
              ? 'opacity-0 max-w-0 ml-0'
              : 'opacity-100 max-w-[160px] ml-2.5 flex-1'
              }`}
          >
            <div className="text-xs font-semibold text-[#101828] flex items-center gap-0.5 min-w-0">
              <span className="truncate">{currentUser.name}</span>
              <VerifiedAuthorBadge verified={currentUser.verified} size="sm" tooltipAlign="left" />
            </div>
            <div className="text-[11px] text-[#667085] truncate">Profil Saya • {currentUser.email}</div>
          </div>
        </button>

        <button
          type="button"
          onClick={onLogout}
          title={isCollapsed ? 'Keluar dari Admin' : undefined}
          className="w-full min-h-[42px] flex items-center px-2.5 py-2 rounded-xl border border-[#EAECF0] bg-white hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 text-xs font-semibold text-[#344054] transition-colors cursor-pointer"
        >
          <span className="w-7 h-7 flex items-center justify-center shrink-0">
            <LogOut className="w-4 h-4" />
          </span>
          <span
            className={`whitespace-nowrap overflow-hidden transition-all duration-200 ease-out ${isCollapsed
              ? 'opacity-0 max-w-0 ml-0'
              : 'opacity-100 max-w-[140px] ml-2'
              }`}
          >
            Keluar dari Admin
          </span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F9FAFB] text-[#101828] flex">
      {/* Desktop Collapsible Left Sidebar (Full <-> Icon Rail) */}
      <aside
        className={`hidden lg:flex lg:flex-col lg:shrink-0 bg-white border-r border-[#EAECF0] sticky top-0 h-screen overflow-hidden transition-[width] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${desktopSidebarOpen ? 'lg:w-64' : 'lg:w-[72px]'
          }`}
      >
        {renderSidebarContent(false, !desktopSidebarOpen)}
      </aside>

      {/* Mobile Slide-Over Sidebar Drawer */}
      {mobileSidebarOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-900/45 backdrop-blur-xs"
            onClick={() => setMobileSidebarOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-white border-r border-[#EAECF0] h-full shadow-2xl">
            {renderSidebarContent(true, false)}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-[68px] bg-white/95 backdrop-blur-xs border-b border-[#EAECF0] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {/* Mobile drawer toggle */}
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              className="lg:hidden min-w-[44px] min-h-[44px] -ml-2 flex items-center justify-center rounded-xl text-[#344054] hover:bg-[#F2F4F7] cursor-pointer shrink-0"
              aria-label="Buka menu navigasi"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Desktop collapse/expand toggle (< / >) */}
            <button
              type="button"
              onClick={() => setDesktopSidebarOpen((prev) => !prev)}
              className="hidden lg:flex min-w-[38px] min-h-[38px] -ml-1 items-center justify-center rounded-xl border border-[#EAECF0] bg-white text-[#344054] hover:text-[#101828] hover:bg-[#F9FAFB] transition-colors cursor-pointer shrink-0"
              aria-label={desktopSidebarOpen ? 'Perkecil sidebar' : 'Perbesar sidebar'}
              title={desktopSidebarOpen ? 'Perkecil sidebar' : 'Perbesar sidebar'}
            >
              <ChevronLeft
                className={`w-4 h-4 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${desktopSidebarOpen ? 'rotate-0' : 'rotate-180'
                  }`}
              />
            </button>

            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold tracking-tight text-[#101828] truncate">
                {TAB_META[activeTab].title}
              </h1>
              <p className="hidden sm:block text-xs text-[#667085] truncate">
                {TAB_META[activeTab].subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {canManageSettings && (
              <button
                type="button"
                onClick={() => setPaywallModalOpen(true)}
                className="min-h-[40px] hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#EAECF0] bg-white text-[#344054] hover:text-[#101828] hover:bg-[#F9FAFB] text-xs font-semibold transition-colors cursor-pointer"
                title="Pengaturan Sistem (Paywall, Google Login, Upload Video)"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Pengaturan</span>
              </button>
            )}
            {activeTab === 'users' && canManageUsers && (
              <button
                type="button"
                onClick={openCreateUserModal}
                className="min-h-[40px] hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah Akun</span>
              </button>
            )}

            {(activeTab === 'overview' || activeTab === 'articles') && canCreateArticles && (
              <button
                type="button"
                onClick={openCreateArticleEditor}
                className="min-h-[40px] hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Tulis Artikel</span>
              </button>
            )}

            {activeTab === 'series' && canCreateArticles && (
              <button
                type="button"
                onClick={() => openCreateSeriesPartEditor()}
                className="min-h-[40px] hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Buat Chapter Series</span>
              </button>
            )}

            <NotificationBell
              authToken={token}
              onNavigate={(path) => {
                if (path.startsWith('/admin/moderasi')) {
                  switchTab('moderation');
                  return;
                }
                if (path.startsWith('/admin/keuangan')) {
                  switchTab('revenue');
                  return;
                }
                if (path.startsWith('/admin/iklan')) {
                  switchTab('ads');
                  return;
                }
                onNavigate(path);
              }}
              buttonClassName="relative min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl border border-[#EAECF0] bg-white text-[#475467] hover:text-[#101828] hover:bg-[#F9FAFB] transition-colors cursor-pointer"
            />

            <button
              type="button"
              onClick={loadDashboardData}
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl border border-[#EAECF0] bg-white text-[#475467] hover:text-[#101828] hover:bg-[#F9FAFB] transition-colors cursor-pointer"
              title="Refresh Data"
              aria-label="Refresh Data"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('/profile')}
              className="min-h-[40px] inline-flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-xl border border-[#EAECF0] bg-white hover:bg-[#F9FAFB] text-left transition-colors cursor-pointer shrink-0"
              title={`Profil Saya: ${currentUser.name}`}
              aria-label="Buka Profil Saya"
            >
              {currentUser.avatar ? (
                <img
                  src={currentUser.avatar}
                  alt={currentUser.name}
                  className="w-7 h-7 rounded-full object-cover ring-1 ring-black/5 shrink-0"
                />
              ) : (
                <span className="w-7 h-7 rounded-full bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-bold flex items-center justify-center shrink-0">
                  {currentUser.name.charAt(0).toUpperCase()}
                </span>
              )}
              <span className="hidden md:inline-flex items-center gap-0.5 text-xs font-semibold text-[#101828] max-w-[165px]">
                <span className="truncate">{currentUser.name}</span>
                <VerifiedAuthorBadge verified={currentUser.verified} size="sm" />
              </span>
            </button>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
          {/* Toast Feedback (Top-Right below sticky top bar) */}
          {toast && (
            <div
              role="status"
              aria-live="polite"
              className="fixed top-24 right-4 sm:right-6 z-[95] max-w-sm bg-white border border-[#EAECF0] text-[#101828] text-xs sm:text-sm font-medium pl-3.5 pr-2.5 py-2.5 rounded-xl shadow-[0_10px_28px_rgba(16,24,40,0.12)] flex items-center gap-2.5 animate-in fade-in slide-in-from-top-2 duration-200"
            >
              <span className="w-5 h-5 rounded-full bg-[#12B76A] text-white flex items-center justify-center shrink-0">
                <Check className="w-3 h-3" />
              </span>
              <span className="leading-snug flex-1">{toast}</span>
              <button
                type="button"
                onClick={() => setToast('')}
                aria-label="Tutup notifikasi"
                className="p-1 rounded-lg text-[#667085] hover:text-[#101828] hover:bg-[#F2F4F7] cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Error State */}
          {error && (
            <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-rose-700 text-sm">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
              <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    onLogout();
                    onNavigate('/login');
                  }}
                  className="min-h-[38px] px-4 py-1.5 rounded-full bg-rose-600 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer"
                >
                  Login Ulang
                </button>
                <button
                  type="button"
                  onClick={loadDashboardData}
                  className="min-h-[38px] px-4 py-1.5 rounded-full bg-white border border-rose-200 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
                >
                  Coba Lagi
                </button>
              </div>
            </div>
          )}

          {/* Loading State (Context-Aware Skeletons) */}
          {loading && activeTab !== 'write' ? (
            <div aria-busy="true" aria-label="Memuat data panel admin" className="space-y-6">
              {activeTab === 'overview' ? (
                <>
                  <section className="grid grid-cols-1 md:grid-cols-12 gap-4">
                    <div className="md:col-span-6 bg-[#101828] rounded-2xl p-5 sm:p-6 space-y-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-2.5 flex-1">
                          <div className="h-3.5 w-36 rounded skeleton-dark" />
                          <div className="h-9 w-28 rounded-lg skeleton-dark" />
                          <div className="h-3.5 w-60 max-w-full rounded skeleton-dark" />
                        </div>
                        <div className="h-9 w-20 rounded-xl skeleton-dark shrink-0" />
                      </div>
                    </div>

                    {[0, 1].map((idx) => (
                      <div
                        key={idx}
                        className="md:col-span-3 bg-white rounded-2xl border border-[#EAECF0] p-5 space-y-4"
                      >
                        <div className="flex items-center justify-between">
                          <div className="h-3.5 w-24 rounded skeleton" />
                          <div className="h-3.5 w-10 rounded skeleton" />
                        </div>
                        <div className="space-y-2">
                          <div className="h-8 w-16 rounded-lg skeleton" />
                          <div className="h-3.5 w-28 rounded skeleton" />
                        </div>
                      </div>
                    ))}
                  </section>

                  <section className="grid grid-cols-1 xl:grid-cols-12 gap-5">
                    <div className="xl:col-span-7 bg-white rounded-2xl border border-[#EAECF0] overflow-hidden">
                      <div className="px-5 py-4 border-b border-[#EAECF0] flex items-center justify-between">
                        <div className="space-y-1.5">
                          <div className="h-4 w-44 rounded skeleton" />
                          <div className="h-3 w-56 rounded skeleton" />
                        </div>
                        <div className="h-3.5 w-24 rounded skeleton" />
                      </div>
                      <div className="divide-y divide-[#EAECF0]">
                        {[0, 1, 2, 3, 4].map((row) => (
                          <div key={row} className="px-5 py-3.5 flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 flex-1 min-w-0">
                              <div className="w-12 h-9 rounded-lg skeleton shrink-0" />
                              <div className="space-y-1.5 flex-1 min-w-0">
                                <div className="h-4 w-3/4 rounded skeleton" />
                                <div className="h-3 w-1/3 rounded skeleton" />
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <div className="w-9 h-9 rounded-lg skeleton" />
                              <div className="w-9 h-9 rounded-lg skeleton" />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="xl:col-span-5 space-y-5">
                      <div className="bg-white rounded-2xl border border-[#EAECF0] overflow-hidden">
                        <div className="px-5 py-4 border-b border-[#EAECF0] flex items-center justify-between">
                          <div className="space-y-1.5">
                            <div className="h-4 w-32 rounded skeleton" />
                            <div className="h-3 w-44 rounded skeleton" />
                          </div>
                          <div className="h-3.5 w-14 rounded skeleton" />
                        </div>
                        <div className="p-4 border-b border-[#EAECF0] grid grid-cols-2 gap-2">
                          {[0, 1, 2, 3].map((pill) => (
                            <div key={pill} className="h-9 rounded-xl skeleton" />
                          ))}
                        </div>
                        <div className="divide-y divide-[#EAECF0]">
                          {[0, 1, 2].map((uRow) => (
                            <div key={uRow} className="px-5 py-3 flex items-center justify-between gap-3">
                              <div className="flex items-center gap-2.5 flex-1">
                                <div className="w-8 h-8 rounded-full skeleton shrink-0" />
                                <div className="space-y-1.5 flex-1">
                                  <div className="h-3.5 w-28 rounded skeleton" />
                                  <div className="h-3 w-36 rounded skeleton" />
                                </div>
                              </div>
                              <div className="h-5 w-14 rounded-full skeleton shrink-0" />
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 sm:p-5 space-y-3">
                        <div className="h-4 w-24 rounded skeleton" />
                        <div className="grid grid-cols-2 gap-2">
                          <div className="h-10 rounded-xl skeleton" />
                          <div className="h-10 rounded-xl skeleton" />
                          <div className="col-span-2 h-10 rounded-xl skeleton" />
                        </div>
                      </div>
                    </div>
                  </section>
                </>
              ) : (
                <div className="bg-white rounded-2xl border border-[#EAECF0] overflow-hidden">
                  <div className="p-4 sm:p-5 border-b border-[#EAECF0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex flex-col sm:flex-row gap-2.5 flex-1">
                      <div className="h-[42px] w-full sm:max-w-sm rounded-xl skeleton" />
                      {activeTab !== 'subscribers' && (
                        <div className="h-[42px] w-full sm:w-36 rounded-xl skeleton" />
                      )}
                    </div>
                    <div className="h-[42px] w-full sm:w-32 rounded-xl skeleton shrink-0" />
                  </div>

                  <div className="divide-y divide-[#EAECF0]">
                    {[0, 1, 2, 3, 4].map((row) => (
                      <div key={row} className="p-4 sm:px-5 flex items-center justify-between gap-4">
                        <div className="flex items-center gap-3.5 flex-1 min-w-0">
                          {activeTab === 'users' && (
                            <div className="w-9 h-9 rounded-full skeleton shrink-0" />
                          )}
                          {activeTab === 'articles' && (
                            <div className="w-16 h-12 rounded-xl skeleton shrink-0" />
                          )}
                          <div className="space-y-2 flex-1 min-w-0">
                            <div className="h-4 w-48 max-w-full rounded skeleton" />
                            <div className="h-3 w-36 max-w-full rounded skeleton" />
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {activeTab === 'users' && (
                            <>
                              <div className="hidden sm:block h-6 w-16 rounded-full skeleton" />
                              <div className="h-6 w-16 rounded-full skeleton" />
                            </>
                          )}
                          <div className="w-9 h-9 rounded-lg skeleton" />
                          <div className="w-9 h-9 rounded-lg skeleton" />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <>
              {/* TAB 0: RINGKASAN (OVERVIEW) */}
              {activeTab === 'overview' && (
                <div className="space-y-6">
                  {canManageArticles && pendingArticlesCount > 0 && (
                    <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-start sm:items-center gap-2.5 text-amber-900 text-xs sm:text-sm">
                        <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5 sm:mt-0" />
                        <span>
                          <strong>{pendingArticlesCount} artikel kiriman Pembaca</strong> menunggu konfirmasi Admin sebelum tayang ke publik.
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setModerationStatusFilter('pending');
                          switchTab('moderation');
                        }}
                        className="min-h-[38px] px-4 py-1.5 rounded-xl bg-amber-900 hover:bg-amber-950 text-white text-xs font-semibold cursor-pointer self-start sm:self-auto shrink-0"
                      >
                        Periksa Antrean →
                      </button>
                    </div>
                  )}

                  {/* Period Filter Toolbar */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-medium text-[#667085]">
                        Menampilkan metrik trafik &amp; operasional{' '}
                        <span className="font-semibold text-[#101828]">{trafficDays} hari terakhir</span>
                      </p>
                    </div>
                    <div
                      className="inline-flex items-center p-1 rounded-xl bg-white border border-[#EAECF0] shadow-xs"
                      role="group"
                      aria-label="Rentang waktu grafik trafik"
                    >
                      {([7, 28, 90] as const).map((d) => {
                        const active = trafficDays === d;
                        return (
                          <button
                            key={d}
                            type="button"
                            onClick={() => handleChangeTrafficDays(d)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${active
                              ? 'bg-[#101828] text-white'
                              : 'text-[#475467] hover:text-[#101828] hover:bg-[#F9FAFB]'
                              }`}
                          >
                            {d} Hari
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Row 1: 4 Primary KPI Cards */}
                  <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                    {/* KPI 1: Hero Dark Pembaca Portal */}
                    <div className="bg-[#101828] text-white rounded-2xl p-5 flex flex-col justify-between gap-3">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-medium text-slate-300">
                          Pembaca Portal ({trafficDays} hr)
                        </span>
                        <button
                          type="button"
                          onClick={() => switchTab('articles')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-white transition-colors cursor-pointer shrink-0"
                        >
                          <span>Artikel</span>
                          <ArrowUpRight className="w-3 h-3" />
                        </button>
                      </div>
                      <div>
                        <div className="flex items-baseline gap-2.5 flex-wrap">
                          <span className="text-2xl sm:text-3xl font-bold tracking-tight">
                            {(trafficData ? trafficData.views : (stats?.totalViews ?? 0)).toLocaleString('id-ID')}
                          </span>
                          {trafficData && (trafficData.views > 0 || trafficData.prevViews > 0) && (() => {
                            const delta =
                              trafficData.prevViews <= 0
                                ? 100
                                : Math.round(((trafficData.views - trafficData.prevViews) / trafficData.prevViews) * 100);
                            const up = delta >= 0;
                            return (
                              <span
                                className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${up ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                                  }`}
                              >
                                {up ? `+${delta}%` : `${delta}%`}
                              </span>
                            );
                          })()}
                        </div>
                        <div className="mt-1.5 text-xs text-slate-300">
                          Total {(trafficData?.totalViewsAll ?? stats?.totalViews ?? 0).toLocaleString('id-ID')} views di{' '}
                          {publishedArticlesCount} artikel tayang
                        </div>
                      </div>
                    </div>

                    {/* KPI 2: Pendapatan Lunas / Publikasi */}
                    {canManageAds ? (
                      <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 flex flex-col justify-between gap-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-[#667085]">Pendapatan Lunas</span>
                          <button
                            type="button"
                            onClick={() => switchTab('revenue')}
                            className="text-xs font-semibold text-[#101828] hover:underline cursor-pointer"
                          >
                            Rincian →
                          </button>
                        </div>
                        <div>
                          <div className="text-2xl font-bold tracking-tight text-[#101828]">
                            Rp {revenueSummary.paidTotal.toLocaleString('id-ID')}
                          </div>
                          <div className="mt-1.5 text-xs text-[#475467]">
                            <span className="font-semibold text-[#027A48]">
                              {revenueSummary.paidCount} lunas
                            </span>
                            {revenueSummary.unpaidCount > 0 ? (
                              <span className="text-[#B54708]">
                                {' '}
                                • {revenueSummary.unpaidCount} pending (Rp{' '}
                                {revenueSummary.pendingTotal.toLocaleString('id-ID')})
                              </span>
                            ) : (
                              <span> • Tidak ada tagihan tertunda</span>
                            )}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 flex flex-col justify-between gap-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-[#667085]">Status Publikasi</span>
                          <button
                            type="button"
                            onClick={() => switchTab('articles')}
                            className="text-xs font-semibold text-[#101828] hover:underline cursor-pointer"
                          >
                            Kelola →
                          </button>
                        </div>
                        <div>
                          <div className="text-2xl font-bold tracking-tight text-[#101828]">
                            {publishedArticlesCount}
                          </div>
                          <div className="mt-1.5 text-xs text-[#475467]">
                            {draftArticlesCount} draft • {rejectedArticlesCount} ditolak
                          </div>
                        </div>
                      </div>
                    )}

                    {/* KPI 3: Pencairan Kreator / Seri & Kategori */}
                    {canManageAds ? (
                      <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 flex flex-col justify-between gap-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-[#667085]">Pencairan Kreator</span>
                          <button
                            type="button"
                            onClick={() => switchTab('revenue')}
                            className="text-xs font-semibold text-[#101828] hover:underline cursor-pointer"
                          >
                            Bagi Hasil →
                          </button>
                        </div>
                        <div>
                          <div className="text-2xl font-bold tracking-tight text-[#101828]">
                            Rp {revenueSummary.pendingPayoutNet.toLocaleString('id-ID')}
                          </div>
                          <div className="mt-1.5 text-xs text-[#475467]">
                            {revenueSummary.pendingPayoutCount > 0 ? (
                              <span className="text-[#B54708] font-medium">
                                {revenueSummary.pendingPayoutCount} menunggu pencairan (tgl 1–5)
                              </span>
                            ) : (
                              <span>
                                {revenueSummary.paidPayoutCount > 0
                                  ? `${revenueSummary.paidPayoutCount} pengajuan sudah cair`
                                  : 'Belum ada pengajuan tertunda'}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 flex flex-col justify-between gap-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-[#667085]">Kategori &amp; Seri</span>
                          <button
                            type="button"
                            onClick={() => switchTab('categories')}
                            className="text-xs font-semibold text-[#101828] hover:underline cursor-pointer"
                          >
                            Atur →
                          </button>
                        </div>
                        <div>
                          <div className="text-2xl font-bold tracking-tight text-[#101828]">
                            {categories.length}
                          </div>
                          <div className="mt-1.5 text-xs text-[#475467]">
                            kategori aktif • {seriesGroups.length} seri artikel
                          </div>
                        </div>
                      </div>
                    )}

                    {/* KPI 4: Antrean Review & Iklan */}
                    <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 flex flex-col justify-between gap-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-[#667085]">Perlu Tindakan</span>
                        <button
                          type="button"
                          onClick={() => {
                            if (canManageAds && pendingSponsorCount > 0) {
                              switchTab('ads', 'list');
                            } else if (canManageArticles && pendingArticlesCount > 0) {
                              setModerationStatusFilter('pending');
                              switchTab('moderation');
                            } else if (canManageAds) {
                              switchTab('revenue');
                            } else {
                              switchTab('moderation');
                            }
                          }}
                          className="text-xs font-semibold text-[#101828] hover:underline cursor-pointer"
                        >
                          Buka →
                        </button>
                      </div>
                      <div>
                        <div className="text-2xl font-bold tracking-tight text-[#101828]">
                          {(canManageArticles ? pendingArticlesCount : 0) +
                            (canManageAds ? pendingSponsorCount + revenueSummary.pendingPayoutCount : 0)}
                        </div>
                        <div className="mt-1.5 text-xs text-[#475467]">
                          {canManageAds && `${pendingSponsorCount} iklan`}
                          {canManageAds && canManageArticles && ' • '}
                          {canManageArticles && `${pendingArticlesCount} artikel`}
                          {canManageAds && ` • ${revenueSummary.pendingPayoutCount} withdraw`}
                        </div>
                      </div>
                    </div>
                  </section>

                  {/* Row 2: Traffic Chart & Financial Summary */}
                  <section className="grid grid-cols-1 xl:grid-cols-12 gap-5">
                    <div className={canManageAds ? 'xl:col-span-8' : 'xl:col-span-12'}>
                      <AdminTrafficChartCard
                        traffic={trafficData}
                        days={trafficDays}
                        loading={trafficLoading || (loading && !trafficData)}
                      />
                    </div>

                    {canManageAds && (
                      <div className="xl:col-span-4 bg-white rounded-2xl border border-[#EAECF0] p-6 flex flex-col justify-between gap-5">
                        <div>
                          <div className="flex items-center justify-between gap-2 mb-4">
                            <div>
                              <h2 className="text-sm font-bold text-[#101828]">Ringkasan Keuangan</h2>
                              <p className="text-xs text-[#667085]">
                                Komposisi pemasukan &amp; kewajiban pencairan
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => switchTab('revenue')}
                              className="text-xs font-semibold text-[#344054] hover:text-[#101828] cursor-pointer shrink-0"
                            >
                              Buka Kas →
                            </button>
                          </div>

                          <div className="text-xs text-[#667085]">Total Pemasukan Lunas</div>
                          <div className="text-2xl font-bold tracking-tight text-[#101828] mt-1">
                            Rp {revenueSummary.paidTotal.toLocaleString('id-ID')}
                          </div>

                          {/* Split bar: Membership vs Sponsor */}
                          {(() => {
                            const memberPct =
                              revenueSummary.paidTotal > 0
                                ? Math.round((revenueSummary.memberPaidTotal / revenueSummary.paidTotal) * 100)
                                : 0;
                            const sponsorPct =
                              revenueSummary.paidTotal > 0 ? Math.max(0, 100 - memberPct) : 0;
                            return (
                              <div className="mt-3">
                                <div className="h-2.5 w-full rounded-full bg-[#F2F4F7] overflow-hidden flex">
                                  {revenueSummary.paidTotal > 0 && (
                                    <>
                                      <div
                                        className="h-full bg-[#101828] transition-all"
                                        style={{ width: `${memberPct}%` }}
                                        title={`Membership: ${memberPct}%`}
                                      />
                                      <div
                                        className="h-full bg-[#059669] transition-all"
                                        style={{ width: `${sponsorPct}%` }}
                                        title={`Sponsor Iklan: ${sponsorPct}%`}
                                      />
                                    </>
                                  )}
                                </div>
                                <div className="flex items-center justify-between text-[11px] text-[#667085] mt-1.5">
                                  <span className="inline-flex items-center gap-1.5">
                                    <span className="w-2 h-2 rounded-full bg-[#101828]" />
                                    Membership ({memberPct}%)
                                  </span>
                                  <span className="inline-flex items-center gap-1.5">
                                    <span className="w-2 h-2 rounded-full bg-[#059669]" />
                                    Sponsor ({sponsorPct}%)
                                  </span>
                                </div>
                              </div>
                            );
                          })()}
                        </div>

                        <div className="divide-y divide-[#EAECF0] text-xs border-t border-[#EAECF0] pt-1">
                          <div className="py-2.5 flex items-center justify-between gap-2">
                            <span className="text-[#475467]">
                              Membership ({revenueSummary.memberPaidCount} order)
                            </span>
                            <span className="font-semibold text-[#101828]">
                              Rp {revenueSummary.memberPaidTotal.toLocaleString('id-ID')}
                            </span>
                          </div>
                          <div className="py-2.5 flex items-center justify-between gap-2">
                            <span className="text-[#475467]">
                              Sponsor Iklan ({revenueSummary.sponsorPaidCount} slot)
                            </span>
                            <span className="font-semibold text-[#027A48]">
                              Rp {revenueSummary.sponsorPaidTotal.toLocaleString('id-ID')}
                            </span>
                          </div>
                          <div className="py-2.5 flex items-center justify-between gap-2">
                            <span className="text-[#475467]">
                              Tagihan Tertunda ({revenueSummary.unpaidCount})
                            </span>
                            <span className="font-semibold text-[#B54708]">
                              Rp {revenueSummary.pendingTotal.toLocaleString('id-ID')}
                            </span>
                          </div>
                          <div className="py-2.5 flex items-center justify-between gap-2">
                            <span className="text-[#475467]">
                              Withdraw Menunggu ({revenueSummary.pendingPayoutCount})
                            </span>
                            <span className="font-semibold text-[#101828]">
                              Rp {revenueSummary.pendingPayoutNet.toLocaleString('id-ID')}
                            </span>
                          </div>
                          <div className="py-2.5 flex items-center justify-between gap-2">
                            <span className="text-[#475467]">
                              Sudah Dicairkan ({revenueSummary.paidPayoutCount})
                            </span>
                            <span className="font-semibold text-[#475467]">
                              Rp {revenueSummary.paidPayoutNet.toLocaleString('id-ID')}
                            </span>
                          </div>
                        </div>
                      </div>
                    )}
                  </section>

                  {/* Row 3: Action Queue & Top Articles */}
                  <section className="grid grid-cols-1 xl:grid-cols-12 gap-5">
                    {/* Left: Perlu Tindakan */}
                    <div className="xl:col-span-5 bg-white rounded-2xl border border-[#EAECF0] overflow-hidden flex flex-col">
                      <div className="px-5 py-4 border-b border-[#EAECF0]">
                        <div className="flex items-center justify-between gap-2 mb-3">
                          <div>
                            <h2 className="text-sm font-bold text-[#101828]">Antrean Perlu Tindakan</h2>
                            <p className="text-xs text-[#667085]">
                              Item yang menunggu persetujuan atau proses Admin
                            </p>
                          </div>
                          <Clock className="w-4 h-4 text-[#667085] shrink-0" />
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap">
                          {canManageAds && (
                            <button
                              type="button"
                              onClick={() => setOverviewQueueTab('ads')}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${resolvedQueueTab === 'ads'
                                ? 'bg-[#101828] text-white'
                                : 'bg-[#F9FAFB] text-[#475467] hover:text-[#101828]'
                                }`}
                            >
                              <span>Iklan Masuk</span>
                              <span
                                className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${resolvedQueueTab === 'ads'
                                  ? 'bg-white/20 text-white'
                                  : 'bg-[#EAECF0] text-[#101828]'
                                  }`}
                              >
                                {pendingSponsorCount}
                              </span>
                            </button>
                          )}
                          {canManageArticles && (
                            <button
                              type="button"
                              onClick={() => setOverviewQueueTab('review')}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${resolvedQueueTab === 'review'
                                ? 'bg-[#101828] text-white'
                                : 'bg-[#F9FAFB] text-[#475467] hover:text-[#101828]'
                                }`}
                            >
                              <span>Review Artikel</span>
                              <span
                                className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${resolvedQueueTab === 'review'
                                  ? 'bg-white/20 text-white'
                                  : 'bg-[#EAECF0] text-[#101828]'
                                  }`}
                              >
                                {pendingArticlesCount}
                              </span>
                            </button>
                          )}
                          {canManageAds && (
                            <button
                              type="button"
                              onClick={() => setOverviewQueueTab('payout')}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${resolvedQueueTab === 'payout'
                                ? 'bg-[#101828] text-white'
                                : 'bg-[#F9FAFB] text-[#475467] hover:text-[#101828]'
                                }`}
                            >
                              <span>Pencairan</span>
                              <span
                                className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${resolvedQueueTab === 'payout'
                                  ? 'bg-white/20 text-white'
                                  : 'bg-[#EAECF0] text-[#101828]'
                                  }`}
                              >
                                {revenueSummary.pendingPayoutCount}
                              </span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex-1 divide-y divide-[#EAECF0]">
                        {resolvedQueueTab === 'ads' && canManageAds && (
                          pendingSponsorList.length === 0 ? (
                            <div className="p-8 text-center text-xs text-[#667085]">
                              Tidak ada pengajuan iklan sponsor yang menunggu persetujuan.
                            </div>
                          ) : (
                            pendingSponsorList.slice(0, 4).map((ad) => (
                              <div
                                key={ad.id}
                                className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-[#F9FAFB]/70"
                              >
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold text-[#101828] truncate">
                                    {ad.sponsorName || ad.title}
                                  </div>
                                  <div className="text-[11px] text-[#667085] mt-0.5 truncate">
                                    {ad.packageName || ad.placement} • Rp {(ad.price || 0).toLocaleString('id-ID')} •{' '}
                                    {ad.paymentStatus === 'paid' ? 'Sudah bayar' : 'Belum bayar'}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => switchTab('ads', 'list')}
                                  className="px-3 py-1.5 rounded-lg border border-[#EAECF0] hover:border-[#101828] text-[11px] font-semibold text-[#101828] cursor-pointer shrink-0"
                                >
                                  Tinjau →
                                </button>
                              </div>
                            ))
                          )
                        )}

                        {resolvedQueueTab === 'review' && canManageArticles && (
                          pendingReviewList.length === 0 ? (
                            <div className="p-8 text-center text-xs text-[#667085]">
                              Semua artikel kiriman kreator/pembaca sudah ditinjau.
                            </div>
                          ) : (
                            pendingReviewList.slice(0, 4).map((art) => (
                              <div
                                key={art.id}
                                className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-[#F9FAFB]/70"
                              >
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold text-[#101828] truncate">
                                    {art.title}
                                  </div>
                                  <div className="text-[11px] text-[#667085] mt-0.5 truncate">
                                    {art.author.name} • {art.category}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setModerationStatusFilter('pending');
                                    switchTab('moderation');
                                  }}
                                  className="px-3 py-1.5 rounded-lg border border-[#EAECF0] hover:border-[#101828] text-[11px] font-semibold text-[#101828] cursor-pointer shrink-0"
                                >
                                  Review →
                                </button>
                              </div>
                            ))
                          )
                        )}

                        {resolvedQueueTab === 'payout' && canManageAds && (
                          pendingPayoutsList.length === 0 ? (
                            <div className="p-8 text-center text-xs text-[#667085]">
                              Belum ada pengajuan pencairan kreator yang tertunda.
                            </div>
                          ) : (
                            pendingPayoutsList.slice(0, 4).map((p) => {
                              const net = p.netAmount ?? Math.max(0, (p.amount || 0) - (p.adminFee || 0));
                              return (
                                <div
                                  key={p.id}
                                  className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-[#F9FAFB]/70"
                                >
                                  <div className="min-w-0">
                                    <div className="text-xs font-semibold text-[#101828] truncate">
                                      {p.userName} ({p.bankName})
                                    </div>
                                    <div className="text-[11px] text-[#667085] mt-0.5 truncate">
                                      Neto Rp {net.toLocaleString('id-ID')} • {p.scheduledFor ? `Jadwal ${p.scheduledFor}` : p.accountNo}
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => switchTab('revenue')}
                                    className="px-3 py-1.5 rounded-lg border border-[#EAECF0] hover:border-[#101828] text-[11px] font-semibold text-[#101828] cursor-pointer shrink-0"
                                  >
                                    Proses →
                                  </button>
                                </div>
                              );
                            })
                          )
                        )}
                      </div>
                    </div>

                    {/* Right: Top Articles Table */}
                    <div className="xl:col-span-7 bg-white rounded-2xl border border-[#EAECF0] overflow-hidden flex flex-col">
                      <div className="px-5 py-4 border-b border-[#EAECF0] flex items-center justify-between gap-3">
                        <div>
                          <h2 className="text-sm font-bold text-[#101828]">
                            Artikel Terpopuler
                          </h2>
                          <p className="text-xs text-[#667085]">
                            Berdasarkan jumlah pembaca dan interaksi suka
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => switchTab('articles')}
                          className="text-xs font-semibold text-[#344054] hover:text-[#101828] cursor-pointer shrink-0"
                        >
                          Semua Artikel →
                        </button>
                      </div>

                      {topArticles.length === 0 ? (
                        <div className="p-10 text-center text-sm text-[#667085]">
                          Belum ada artikel yang diterbitkan.
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left border-collapse">
                            <thead>
                              <tr className="border-b border-[#EAECF0] bg-[#F9FAFB] text-[11px] font-semibold uppercase tracking-wider text-[#667085]">
                                <th className="py-2.5 pl-5 pr-3">Artikel</th>
                                <th className="py-2.5 px-3 text-right">Views</th>
                                <th className="py-2.5 px-3 text-right hidden sm:table-cell">Suka</th>
                                <th className="py-2.5 px-3 text-center hidden md:table-cell">Akses</th>
                                <th className="py-2.5 pl-2 pr-5 text-right">Aksi</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#EAECF0]">
                              {topArticles.map((art) => (
                                <tr
                                  key={art.id}
                                  className="hover:bg-[#F9FAFB]/70 transition-colors"
                                >
                                  <td className="py-3 pl-5 pr-3 max-w-[280px]">
                                    <div className="flex items-center gap-3 min-w-0">
                                      <img
                                        src={art.coverImage}
                                        alt={art.title}
                                        className="w-11 h-8 rounded-lg object-cover bg-gray-100 shrink-0"
                                      />
                                      <div className="min-w-0">
                                        <div className="text-xs sm:text-sm font-semibold text-[#101828] truncate">
                                          {art.title}
                                        </div>
                                        <div className="text-[11px] text-[#667085] truncate mt-0.5">
                                          {art.category} • {art.author.name}
                                        </div>
                                      </div>
                                    </div>
                                  </td>
                                  <td className="py-3 px-3 text-right text-xs font-semibold text-[#101828] whitespace-nowrap">
                                    {art.views.toLocaleString('id-ID')}
                                  </td>
                                  <td className="py-3 px-3 text-right text-xs text-[#475467] whitespace-nowrap hidden sm:table-cell">
                                    <span className="inline-flex items-center justify-end gap-1">
                                      <Heart className="w-3 h-3 text-rose-500" />
                                      {(art.likes ?? 0).toLocaleString('id-ID')}
                                    </span>
                                  </td>
                                  <td className="py-3 px-3 text-center hidden md:table-cell">
                                    <span
                                      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${art.isPaid
                                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                        }`}
                                    >
                                      {art.isPaid ? 'Premium' : 'Gratis'}
                                    </span>
                                  </td>
                                  <td className="py-3 pl-2 pr-5 text-right">
                                    <button
                                      type="button"
                                      onClick={() => openEditArticleEditor(art)}
                                      className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-[#EAECF0] text-[#475467] hover:text-[#101828] hover:bg-[#F9FAFB] cursor-pointer"
                                      title="Edit Artikel"
                                      aria-label="Edit Artikel"
                                    >
                                      <Pencil className="w-3.5 h-3.5" />
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </section>

                  {/* Row 4: 4-Tile Status Portal Strip */}
                  <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="bg-white rounded-2xl border border-[#EAECF0] px-4 py-3.5 flex items-center justify-between gap-3">
                      <div>
                        <div className="text-[11px] font-medium text-[#667085]">Artikel Tayang</div>
                        <div className="text-lg font-bold text-[#101828] mt-0.5">{publishedArticlesCount}</div>
                        <div className="text-[11px] text-[#667085]">{draftArticlesCount} draft tersimpan</div>
                      </div>
                      <FileText className="w-4 h-4 text-[#98A2B3] shrink-0" />
                    </div>

                    <div className="bg-white rounded-2xl border border-[#EAECF0] px-4 py-3.5 flex items-center justify-between gap-3">
                      <div>
                        <div className="text-[11px] font-medium text-[#667085]">Artikel Premium</div>
                        <div className="text-lg font-bold text-[#101828] mt-0.5">{paidArticlesCount}</div>
                        <div className="text-[11px] text-[#667085]">{seriesGroups.length} grup seri</div>
                      </div>
                      <Crown className="w-4 h-4 text-amber-500 shrink-0" />
                    </div>

                    {canManageAds ? (
                      <div className="bg-white rounded-2xl border border-[#EAECF0] px-4 py-3.5 flex items-center justify-between gap-3">
                        <div>
                          <div className="text-[11px] font-medium text-[#667085]">Iklan Sponsor Aktif</div>
                          <div className="text-lg font-bold text-[#101828] mt-0.5">{activeSponsorCount}</div>
                          <div className="text-[11px] text-[#667085]">{ads.length} banner internal CMS</div>
                        </div>
                        <Megaphone className="w-4 h-4 text-[#98A2B3] shrink-0" />
                      </div>
                    ) : (
                      <div className="bg-white rounded-2xl border border-[#EAECF0] px-4 py-3.5 flex items-center justify-between gap-3">
                        <div>
                          <div className="text-[11px] font-medium text-[#667085]">Kategori Topik</div>
                          <div className="text-lg font-bold text-[#101828] mt-0.5">{categories.length}</div>
                          <div className="text-[11px] text-[#667085]">topik terklasifikasi</div>
                        </div>
                        <Tag className="w-4 h-4 text-[#98A2B3] shrink-0" />
                      </div>
                    )}

                    <div className="bg-white rounded-2xl border border-[#EAECF0] px-4 py-3.5 flex items-center justify-between gap-3">
                      <div>
                        <div className="text-[11px] font-medium text-[#667085]">Akun &amp; Newsletter</div>
                        <div className="text-lg font-bold text-[#101828] mt-0.5">{totalUsersCount}</div>
                        <div className="text-[11px] text-[#667085]">
                          {stats ? stats.totalSubscribers : subscribers.length} subscriber aktif
                        </div>
                      </div>
                      <Mail className="w-4 h-4 text-[#98A2B3] shrink-0" />
                    </div>
                  </section>

                  {/* Row 5: Account Summary & Quick Actions */}
                  <section className="grid grid-cols-1 xl:grid-cols-12 gap-5">
                    <div className="xl:col-span-7 bg-white rounded-2xl border border-[#EAECF0] overflow-hidden">
                      <div className="px-5 py-4 border-b border-[#EAECF0] flex items-center justify-between gap-2">
                        <div>
                          <h2 className="text-sm font-bold text-[#101828]">Distribusi &amp; Akun</h2>
                          <p className="text-xs text-[#667085]">
                            {activeUsersCount} aktif
                            {suspendedUsersCount > 0 ? ` • ${suspendedUsersCount} suspended` : ''} — klik role untuk menyaring
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setRoleFilter('all');
                            switchTab('users');
                          }}
                          className="text-xs font-semibold text-[#344054] hover:text-[#101828] cursor-pointer"
                        >
                          Kelola →
                        </button>
                      </div>

                      <div className="p-4 border-b border-[#EAECF0] grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {rbacRoles.map((role) => (
                          <button
                            key={role}
                            type="button"
                            onClick={() => {
                              setRoleFilter(role);
                              switchTab('users');
                            }}
                            className="flex items-center justify-between px-3 py-2 rounded-xl border border-[#EAECF0] hover:border-[#101828] bg-[#F9FAFB] text-left transition-colors cursor-pointer"
                          >
                            <span className="text-xs font-medium text-[#475467] truncate">
                              {formatRoleLabel(role)}
                            </span>
                            <span className="text-xs font-bold text-[#101828]">
                              {roleCounts[role] || 0}
                            </span>
                          </button>
                        ))}
                      </div>

                      <div className="divide-y divide-[#EAECF0]">
                        {recentUsers.map((u) => (
                          <div
                            key={u.id}
                            className="px-5 py-3 flex items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <img
                                src={
                                  u.avatar ||
                                  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=200&auto=format&fit=crop'
                                }
                                alt={u.name}
                                className="w-8 h-8 rounded-full object-cover shrink-0"
                              />
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-[#101828] flex items-center gap-0.5 min-w-0">
                                  <span className="truncate">{u.name}</span>
                                  <VerifiedAuthorBadge verified={u.verified} size="sm" tooltipAlign="left" />
                                </div>
                                <div className="text-[11px] text-[#667085] truncate">
                                  {u.email}
                                </div>
                              </div>
                            </div>
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border shrink-0 ${ROLE_STYLES[u.role] || ROLE_STYLES.pembaca
                                }`}
                            >
                              {formatRoleLabel(u.role)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="xl:col-span-5 bg-white rounded-2xl border border-[#EAECF0] p-5 space-y-3 flex flex-col justify-between">
                      <div className="space-y-3">
                        <div>
                          <h2 className="text-sm font-bold text-[#101828]">Aksi Cepat</h2>
                          <p className="text-xs text-[#667085]">Pintasan pengelolaan konten &amp; pelanggan</p>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <button
                            type="button"
                            onClick={openCreateUserModal}
                            className="min-h-[42px] inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-[#D0D5DD] hover:bg-[#F9FAFB] text-xs font-semibold text-[#101828] cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Tambah Akun</span>
                          </button>
                          <button
                            type="button"
                            onClick={openCreateArticleEditor}
                            className="min-h-[42px] inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold cursor-pointer"
                          >
                            <PenSquare className="w-3.5 h-3.5" />
                            <span>Tulis Artikel</span>
                          </button>
                          <button
                            type="button"
                            disabled={subscribers.length === 0}
                            onClick={handleExportSubscribersCSV}
                            className="min-h-[42px] sm:col-span-2 inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-[#EAECF0] hover:bg-[#F9FAFB] text-xs font-semibold text-[#344054] cursor-pointer disabled:opacity-50"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Unduh Daftar Subscriber (.csv)</span>
                          </button>
                        </div>
                      </div>

                      {canManageAds && (
                        <div className="pt-3 border-t border-[#EAECF0] flex items-center justify-between text-xs">
                          <span className="text-[#667085]">Perlu kelola slot &amp; paket sponsor?</span>
                          <button
                            type="button"
                            onClick={() => switchTab('ads', 'list')}
                            className="font-semibold text-[#101828] hover:underline cursor-pointer"
                          >
                            Buka Iklan →
                          </button>
                        </div>
                      )}
                    </div>
                  </section>
                </div>
              )}

              {/* TAB 1: MANAJEMEN AKUN */}
              {activeTab === 'users' && (
                <div className="bg-white rounded-2xl border border-[#EAECF0] overflow-hidden">
                  {/* Toolbar */}
                  <div className="p-4 sm:p-5 border-b border-[#EAECF0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1">
                      <div className="relative flex-1 max-w-sm">
                        <Search className="w-4 h-4 text-[#667085] absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          placeholder="Cari nama atau email..."
                          value={userSearch}
                          onChange={(e) => setUserSearch(e.target.value)}
                          className="w-full min-h-[42px] pl-9 pr-3 py-2 text-base sm:text-sm bg-[#F9FAFB] border border-[#EAECF0] focus:border-[#101828] focus:bg-white rounded-xl outline-none"
                        />
                      </div>
                      <CustomSelect
                        value={roleFilter}
                        onChange={setRoleFilter}
                        ariaLabel="Filter role akun"
                        className="min-h-[42px] px-3 py-2 text-base sm:text-sm bg-[#F9FAFB] border border-[#EAECF0] rounded-xl outline-none"
                        options={[
                          { value: 'all', label: 'Semua Role' },
                          ...rbacRoles.map((role) => ({
                            value: role,
                            label: formatRoleLabel(role),
                          })),
                        ]}
                      />
                    </div>

                    <button
                      type="button"
                      onClick={openCreateUserModal}
                      className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-sm font-semibold transition-colors cursor-pointer shrink-0"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Tambah Akun</span>
                    </button>
                  </div>

                  {filteredUsers.length === 0 ? (
                    <div className="p-12 text-center space-y-2">
                      <p className="text-sm font-semibold text-[#101828]">
                        Tidak ada akun yang cocok
                      </p>
                      <p className="text-xs text-[#667085]">
                        Ubah kata kunci pencarian, reset filter, atau tambah akun baru.
                      </p>
                      {(userSearch || roleFilter !== 'all') && (
                        <button
                          type="button"
                          onClick={() => {
                            setUserSearch('');
                            setRoleFilter('all');
                          }}
                          className="mt-2 inline-flex items-center px-3.5 py-1.5 rounded-lg border border-[#D0D5DD] text-xs font-semibold text-[#344054] hover:bg-[#F9FAFB] cursor-pointer"
                        >
                          Reset Filter
                        </button>
                      )}
                    </div>
                  ) : (
                    <>
                      {/* Desktop Table */}
                      <div className="hidden md:block overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="border-b border-[#EAECF0] bg-[#F9FAFB] text-[11px] font-semibold text-[#667085] uppercase tracking-wider">
                              <th className="py-3 px-5">Pengguna</th>
                              <th className="py-3 px-4">Role</th>
                              <th className="py-3 px-4">Langganan</th>
                              <th className="py-3 px-4">Status</th>
                              <th className="py-3 px-4">Terdaftar</th>
                              <th className="py-3 px-5 text-right">Aksi</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#EAECF0] text-sm">
                            {filteredUsers.map((u) => {
                              const isSelf = u.id === currentUser.id;
                              const canEditTarget =
                                currentUser.role === 'super_admin' || !isAdminRole(u.role) || isSelf;
                              const canDeleteTarget =
                                !isSelf && (currentUser.role === 'super_admin' || !isAdminRole(u.role));
                              return (
                                <tr key={u.id} className="hover:bg-[#F9FAFB]/70 transition-colors">
                                  <td className="py-3.5 px-5">
                                    <div className="flex items-center gap-3">
                                      <img
                                        src={
                                          u.avatar ||
                                          'https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=200&auto=format&fit=crop'
                                        }
                                        alt={u.name}
                                        className="w-9 h-9 rounded-full object-cover ring-1 ring-black/5 shrink-0"
                                      />
                                      <div>
                                        <div className="font-semibold text-[#101828] flex items-center gap-0.5">
                                          <span>{u.name}</span>
                                          <VerifiedAuthorBadge verified={u.verified} size="sm" tooltipAlign="left" />
                                          {isSelf && (
                                            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#F2F4F7] text-[#475467]">
                                              Anda
                                            </span>
                                          )}
                                        </div>
                                        <div className="text-xs text-[#667085]">{u.email}</div>
                                      </div>
                                    </div>
                                  </td>
                                  <td className="py-3.5 px-4">
                                    <span
                                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${ROLE_STYLES[u.role] || ROLE_STYLES.pembaca
                                        }`}
                                    >
                                      {formatRoleLabel(u.role)}
                                    </span>
                                  </td>
                                  <td className="py-3.5 px-4">
                                    <button
                                      type="button"
                                      disabled={!canEditTarget}
                                      onClick={() => handleToggleUserTier(u)}
                                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors ${u.subscriptionTier === 'premium'
                                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                                        : 'bg-[#F2F4F7] text-[#475467] border-[#EAECF0]'
                                        } ${!canEditTarget
                                          ? 'opacity-70 cursor-not-allowed'
                                          : 'cursor-pointer hover:opacity-85'
                                        }`}
                                      title="Klik untuk ubah paket Free ↔ Premium"
                                    >
                                      {u.subscriptionTier === 'premium' && (
                                        <Crown className="w-3 h-3 text-amber-600" />
                                      )}
                                      <span>{u.subscriptionTier === 'premium' ? 'Premium' : 'Free'}</span>
                                    </button>
                                  </td>
                                  <td className="py-3.5 px-4">
                                    <button
                                      type="button"
                                      disabled={isSelf || !canEditTarget}
                                      onClick={() => handleToggleUserStatus(u)}
                                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${u.status === 'active'
                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                        : 'bg-rose-50 text-rose-700 border-rose-200'
                                        } ${isSelf || !canEditTarget
                                          ? 'opacity-70 cursor-not-allowed'
                                          : 'cursor-pointer hover:opacity-85'
                                        }`}
                                      title={
                                        isSelf
                                          ? 'Akun Anda sendiri'
                                          : !canEditTarget
                                            ? 'Hanya Super Admin yang dapat mengubah akun ini'
                                            : 'Klik untuk ubah status'
                                      }
                                    >
                                      <span
                                        className={`w-1.5 h-1.5 rounded-full ${u.status === 'active' ? 'bg-emerald-500' : 'bg-rose-500'
                                          }`}
                                      />
                                      <span className="capitalize">{u.status}</span>
                                    </button>
                                  </td>
                                  <td className="py-3.5 px-4 text-xs text-[#667085]">
                                    {new Date(u.createdAt).toLocaleDateString('id-ID', {
                                      day: 'numeric',
                                      month: 'short',
                                      year: 'numeric',
                                    })}
                                  </td>
                                  <td className="py-3.5 px-5 text-right">
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onNavigate(`/u/${encodeURIComponent(u.username || u.id)}`)
                                        }
                                        className="p-2 rounded-lg text-[#475467] hover:text-[var(--brand-accent)] hover:bg-[#F2F4F7] cursor-pointer"
                                        title="Lihat Profil Publik akun ini"
                                        aria-label={`Lihat profil publik ${u.name}`}
                                      >
                                        <ExternalLink className="w-4 h-4" />
                                      </button>
                                      {canEditTarget && (
                                        <button
                                          type="button"
                                          onClick={() => openEditUserModal(u)}
                                          className="p-2 rounded-lg text-[#475467] hover:text-[#101828] hover:bg-[#F2F4F7] cursor-pointer"
                                          title="Edit akun"
                                          aria-label={`Edit akun ${u.name}`}
                                        >
                                          <Pencil className="w-4 h-4" />
                                        </button>
                                      )}
                                      {canDeleteTarget && (
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeleteUserId(u.id)}
                                          className="p-2 rounded-lg text-[#475467] hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                          title="Hapus akun"
                                          aria-label={`Hapus akun ${u.name}`}
                                        >
                                          <Trash2 className="w-4 h-4" />
                                        </button>
                                      )}
                                      {!canEditTarget && !canDeleteTarget && (
                                        <span className="text-[11px] text-[#667085] px-2">
                                          Dilindungi
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      {/* Mobile Cards (< md) */}
                      <div className="md:hidden divide-y divide-[#EAECF0]">
                        {filteredUsers.map((u) => {
                          const isSelf = u.id === currentUser.id;
                          const canEditTarget =
                            currentUser.role === 'super_admin' || !isAdminRole(u.role) || isSelf;
                          return (
                            <div key={u.id} className="p-4 space-y-3">
                              <div className="flex items-start justify-between gap-3">
                                <div className="flex items-center gap-3 min-w-0">
                                  <img
                                    src={
                                      u.avatar ||
                                      'https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=200&auto=format&fit=crop'
                                    }
                                    alt={u.name}
                                    className="w-10 h-10 rounded-full object-cover shrink-0"
                                  />
                                  <div className="min-w-0">
                                    <div className="font-semibold text-sm text-[#101828] flex items-center gap-0.5 min-w-0">
                                      <span className="truncate">{u.name} {isSelf ? '(Anda)' : ''}</span>
                                      <VerifiedAuthorBadge verified={u.verified} size="sm" tooltipAlign="left" />
                                    </div>
                                    <div className="text-xs text-[#667085] truncate">{u.email}</div>
                                  </div>
                                </div>
                                <span
                                  className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border shrink-0 ${ROLE_STYLES[u.role] || ROLE_STYLES.pembaca
                                    }`}
                                >
                                  {formatRoleLabel(u.role)}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <button
                                    type="button"
                                    disabled={isSelf}
                                    onClick={() => handleToggleUserStatus(u)}
                                    className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border ${u.status === 'active'
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                      : 'bg-rose-50 text-rose-700 border-rose-200'
                                      }`}
                                  >
                                    <span
                                      className={`w-1.5 h-1.5 rounded-full ${u.status === 'active' ? 'bg-emerald-500' : 'bg-rose-500'
                                        }`}
                                    />
                                    <span className="capitalize">{u.status}</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={!canEditTarget}
                                    onClick={() => handleToggleUserTier(u)}
                                    className={`min-h-[38px] inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border ${u.subscriptionTier === 'premium'
                                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                                      : 'bg-[#F2F4F7] text-[#475467] border-[#EAECF0]'
                                      }`}
                                  >
                                    {u.subscriptionTier === 'premium' ? '✨ Premium' : 'Free'}
                                  </button>
                                </div>

                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => openEditUserModal(u)}
                                    className="min-h-[40px] px-3 py-1.5 rounded-lg border border-[#EAECF0] text-xs font-semibold text-[#344054] hover:bg-[#F9FAFB] cursor-pointer"
                                  >
                                    Edit
                                  </button>
                                  {!isSelf && (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteUserId(u.id)}
                                      className="min-h-[40px] px-3 py-1.5 rounded-lg border border-rose-200 text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
                                    >
                                      Hapus
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* TAB 2: MANAJEMEN ARTIKEL */}
              {activeTab === 'articles' && (
                <div className="space-y-4">
                  {/* Dynamic Hero Banner Slider Settings (Full Width) */}
                  <div className="bg-white rounded-2xl border border-[#EAECF0] overflow-hidden">
                    <div className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-bold text-[#101828]">
                            Pengaturan Banner Slide Utama (Beranda)
                          </h3>
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#F2F4F7] text-[#344054] whitespace-nowrap">
                            {heroSettings.maxSlides} slide •{' '}
                            {heroSettings.selectionMode === 'manual'
                              ? `Pilih Manual (${heroSettings.selectedSlugs.length} dicentang)`
                              : heroSettings.sortBy === 'most_viewed'
                                ? 'Terbanyak Dibaca'
                                : 'Terbaru'}
                          </span>
                        </div>
                        <p className="text-xs text-[#667085] mt-0.5">
                          Atur jumlah slide yang tampil di beranda: otomatis dari Terbaru / Terbanyak Dibaca, atau centang manual di daftar artikel.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setHeroPanelOpen((prev) => !prev)}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-[#D0D5DD] bg-[#F9FAFB] hover:bg-[#F2F4F7] text-xs font-semibold text-[#101828] cursor-pointer shrink-0 self-start sm:self-center whitespace-nowrap"
                      >
                        {heroPanelOpen ? 'Tutup Pengaturan' : 'Atur Banner Slide'}
                      </button>
                    </div>

                    {heroPanelOpen && (
                      <div className="border-t border-[#EAECF0] p-4 sm:p-5 space-y-3.5 bg-[#FCFCFD]">
                        <div className="flex flex-wrap items-end justify-between gap-3">
                          {/* 1. Jumlah Slide */}
                          <div className="space-y-1.5">
                            <label className="block text-xs font-semibold text-[#344054]">
                              Jumlah Slide yang Tampil
                            </label>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {[3, 5, 7, 10].map((n) => (
                                <button
                                  key={n}
                                  type="button"
                                  onClick={() => setHeroSettings((p) => ({ ...p, maxSlides: n }))}
                                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${heroSettings.maxSlides === n
                                    ? 'bg-[#101828] text-white border-[#101828]'
                                    : 'bg-white text-[#344054] border-[#D0D5DD] hover:bg-[#F9FAFB]'
                                    }`}
                                >
                                  {n}
                                </button>
                              ))}
                              <input
                                type="number"
                                min={1}
                                max={15}
                                value={heroSettings.maxSlides}
                                onChange={(e) =>
                                  setHeroSettings((p) => ({
                                    ...p,
                                    maxSlides: Math.min(15, Math.max(1, Number(e.target.value) || 1)),
                                  }))
                                }
                                aria-label="Jumlah slide banner"
                                className="w-16 min-h-[34px] px-2 py-1 text-xs font-mono text-center bg-white border border-[#D0D5DD] rounded-lg outline-none focus:border-[#101828]"
                              />
                            </div>
                          </div>

                          {/* 2. Urutan / Mode Slide */}
                          <div className="space-y-1.5">
                            <label className="block text-xs font-semibold text-[#344054]">
                              Yang Ditampilkan di Slide
                            </label>
                            <div className="inline-flex flex-wrap sm:flex-nowrap rounded-xl border border-[#D0D5DD] bg-white p-0.5 gap-0.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setHeroSettings((p) => ({
                                    ...p,
                                    sortBy: 'latest',
                                    selectionMode: 'auto_category',
                                  }))
                                }
                                className={`py-1.5 px-3 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${heroSettings.selectionMode !== 'manual' && heroSettings.sortBy === 'latest'
                                  ? 'bg-[#101828] text-white'
                                  : 'text-[#475467] hover:text-[#101828]'
                                  }`}
                              >
                                Terbaru
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setHeroSettings((p) => ({
                                    ...p,
                                    sortBy: 'most_viewed',
                                    selectionMode: 'auto_all',
                                  }))
                                }
                                className={`py-1.5 px-3 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${heroSettings.selectionMode !== 'manual' && heroSettings.sortBy === 'most_viewed'
                                  ? 'bg-[#101828] text-white'
                                  : 'text-[#475467] hover:text-[#101828]'
                                  }`}
                              >
                                Terbanyak Dibaca
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setHeroSettings((p) => ({
                                    ...p,
                                    selectionMode: 'manual',
                                  }))
                                }
                                className={`py-1.5 px-3 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${heroSettings.selectionMode === 'manual'
                                  ? 'bg-[#101828] text-white'
                                  : 'text-[#475467] hover:text-[#101828]'
                                  }`}
                              >
                                Pilih Manual
                              </button>
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={heroSettingsSaving}
                            onClick={saveHeroSettings}
                            className="min-h-[40px] px-5 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold cursor-pointer disabled:opacity-60 shrink-0"
                          >
                            {heroSettingsSaving ? 'Menyimpan...' : 'Simpan Pengaturan Banner'}
                          </button>
                        </div>

                        {heroSettings.selectionMode === 'manual' && (
                          <div className="rounded-xl bg-amber-50/70 border border-amber-200 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
                            <span>
                              Centang langsung artikel yang ingin ditampilkan pada daftar artikel di bawah ini (<strong>{heroSettings.selectedSlugs.length}</strong> dipilih, tampil maksimal <strong>{heroSettings.maxSlides}</strong> slide).
                            </span>
                            {heroSettings.selectedSlugs.length > 0 && (
                              <button
                                type="button"
                                onClick={() => setHeroSettings((p) => ({ ...p, selectedSlugs: [] }))}
                                className="font-semibold text-rose-700 hover:underline cursor-pointer"
                              >
                                Reset Pilihan
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="bg-white rounded-2xl border border-[#EAECF0] overflow-hidden">
                    {/* Status Filter Strip + Compact Batas Baca Gratis Trigger */}
                    <div className="px-4 sm:px-5 pt-3 border-b border-[#EAECF0] flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-4 overflow-x-auto scrollbar-none">
                        {(
                          [
                            { id: 'all', label: 'Semua', count: activeEditorialArticlesCount },
                            { id: 'published', label: 'Tayang', count: publishedArticlesCount },
                            { id: 'scheduled', label: 'Terjadwal', count: scheduledArticlesCount },
                            { id: 'draft', label: 'Draf', count: draftArticlesCount },
                            { id: 'trash', label: 'Sampah', count: trashArticlesCount },
                          ] as const
                        ).map((st) => {
                          const active = articleStatusFilter === st.id;
                          return (
                            <button
                              key={st.id}
                              type="button"
                              onClick={() => setArticleStatusFilter(st.id)}
                              className={`min-h-[40px] inline-flex items-center gap-2 pb-2.5 text-xs sm:text-sm font-semibold border-b-2 whitespace-nowrap cursor-pointer shrink-0 transition-colors ${active
                                ? 'border-[#101828] text-[#101828]'
                                : 'border-transparent text-[#667085] hover:text-[#101828]'
                                }`}
                            >
                              <span>{st.label}</span>
                              <span
                                className={`text-[11px] px-2 py-0.5 rounded-full ${active
                                  ? 'bg-[#101828] text-white'
                                  : 'bg-[#F2F4F7] text-[#344054]'
                                  }`}
                              >
                                {st.count}
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      <button
                        type="button"
                        onClick={() => setPaywallModalOpen(true)}
                        title="Atur kuota artikel gratis sebelum pengunjung diminta login"
                        className="mb-2.5 min-h-[34px] inline-flex items-center gap-2 px-3 py-1 rounded-xl border border-[#EAECF0] bg-[#F9FAFB] hover:bg-[#F2F4F7] text-xs font-semibold text-[#344054] cursor-pointer shrink-0 transition-colors"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5 text-[#475467]" />
                        <span>Batas Baca Gratis:</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${paywallSettings.enabled
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-200 text-slate-700'
                            }`}
                        >
                          {paywallSettings.enabled ? `${paywallSettings.freeLimit} artikel` : 'Bebas'}
                        </span>
                      </button>
                    </div>

                    <div className="p-4 sm:p-5 border-b border-[#EAECF0] space-y-3">
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                        <div className="flex flex-wrap items-center gap-2.5 flex-1">
                          <div className="relative flex-1 min-w-[200px] max-w-sm">
                            <Search className="w-4 h-4 text-[#667085] absolute left-3 top-1/2 -translate-y-1/2" />
                            <input
                              type="text"
                              placeholder="Cari judul atau penulis..."
                              value={articleSearch}
                              onChange={(e) => setArticleSearch(e.target.value)}
                              className="w-full min-h-[40px] pl-9 pr-3 py-2 text-base sm:text-sm bg-[#F9FAFB] border border-[#EAECF0] focus:border-[#101828] focus:bg-white rounded-xl outline-none"
                            />
                          </div>
                          <CustomSelect
                            value={articleCategoryFilter}
                            onChange={setArticleCategoryFilter}
                            ariaLabel="Filter kategori artikel"
                            className="min-h-[40px] px-3 py-2 text-xs sm:text-sm bg-[#F9FAFB] border border-[#EAECF0] rounded-xl outline-none"
                            options={[
                              { value: 'all', label: 'Semua Kategori' },
                              ...categoryNames.map((c) => ({ value: c, label: c })),
                            ]}
                          />
                          <CustomSelect
                            value={articlePeriodFilter}
                            onChange={(val) =>
                              setArticlePeriodFilter(
                                val as 'all' | 'today' | '7d' | 'this_month' | 'last_month' | '3m'
                              )
                            }
                            ariaLabel="Filter periode tanggal artikel"
                            className="min-h-[40px] px-3 py-2 text-xs sm:text-sm bg-[#F9FAFB] border border-[#EAECF0] rounded-xl outline-none"
                            options={[
                              { value: 'all', label: 'Semua Waktu' },
                              { value: 'today', label: 'Hari Ini' },
                              { value: '7d', label: '7 Hari Terakhir' },
                              { value: 'this_month', label: 'Bulan Ini' },
                              { value: 'last_month', label: 'Bulan Kemarin' },
                              { value: '3m', label: '3 Bulan Terakhir' },
                            ]}
                          />
                          <CustomSelect
                            value={articleAccessFilter}
                            onChange={(val) =>
                              setArticleAccessFilter(val as 'all' | 'free' | 'paid')
                            }
                            ariaLabel="Filter tipe akses artikel"
                            className="min-h-[40px] px-3 py-2 text-xs sm:text-sm bg-[#F9FAFB] border border-[#EAECF0] rounded-xl outline-none"
                            options={[
                              { value: 'all', label: 'Semua Akses' },
                              { value: 'free', label: 'Gratis' },
                              { value: 'paid', label: 'Berbayar' },
                            ]}
                          />
                          <CustomSelect
                            value={articleSortBy}
                            onChange={(val) =>
                              setArticleSortBy(
                                val as 'newest' | 'oldest' | 'most_viewed' | 'most_liked' | 'title_asc'
                              )
                            }
                            ariaLabel="Urutkan artikel"
                            className="min-h-[40px] px-3 py-2 text-xs sm:text-sm bg-[#F9FAFB] border border-[#EAECF0] rounded-xl outline-none"
                            options={[
                              { value: 'newest', label: 'Terbaru' },
                              { value: 'oldest', label: 'Terlama' },
                              { value: 'most_viewed', label: 'Views Terbanyak' },
                              { value: 'most_liked', label: 'Likes Terbanyak' },
                              { value: 'title_asc', label: 'Judul A–Z' },
                            ]}
                          />
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {(articleSearch ||
                            articleCategoryFilter !== 'all' ||
                            articlePeriodFilter !== 'all' ||
                            articleAccessFilter !== 'all' ||
                            articleSortBy !== 'newest') && (
                              <button
                                type="button"
                                onClick={() => {
                                  setArticleSearch('');
                                  setArticleCategoryFilter('all');
                                  setArticlePeriodFilter('all');
                                  setArticleAccessFilter('all');
                                  setArticleSortBy('newest');
                                }}
                                className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#344054] cursor-pointer"
                              >
                                Reset
                              </button>
                            )}
                          <button
                            type="button"
                            onClick={openCreateArticleEditor}
                            className="sm:hidden min-h-[40px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-sm font-semibold transition-colors cursor-pointer shrink-0"
                          >
                            <Plus className="w-4 h-4" />
                            <span>Tulis Artikel</span>
                          </button>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#667085]">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <span>
                            Menampilkan <strong className="text-[#101828]">{filteredArticles.length}</strong> artikel
                          </span>
                          {(articleSearch ||
                            articleCategoryFilter !== 'all' ||
                            articlePeriodFilter !== 'all' ||
                            articleAccessFilter !== 'all') && (
                            <span className="text-[var(--brand-accent)] font-medium">
                              (filter aktif
                              {articleCategoryFilter !== 'all' ? ` • Kategori: ${articleCategoryFilter}` : ''}
                              {articlePeriodFilter !== 'all' ? ` • Periode` : ''}
                              {articleAccessFilter !== 'all' ? ` • Akses: ${articleAccessFilter}` : ''}
                              {articleSearch ? ` • Cari: "${articleSearch}"` : ''})
                            </span>
                          )}
                        </span>
                        {filteredArticles.length > 0 && (
                          <label className="inline-flex items-center gap-2 cursor-pointer select-none text-xs font-medium text-[#344054]">
                            <input
                              type="checkbox"
                              checked={
                                filteredArticles.length > 0 &&
                                filteredArticles.every((a) => selectedArticleIds.includes(a.id))
                              }
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedArticleIds(filteredArticles.map((a) => a.id));
                                } else {
                                  setSelectedArticleIds([]);
                                }
                              }}
                              className="w-4 h-4 rounded accent-[#101828]"
                            />
                            Pilih Semua
                          </label>
                        )}
                      </div>
                      {selectedArticleIds.length > 0 && (
                        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-slate-900 text-white text-xs">
                          <span className="font-semibold">
                            {selectedArticleIds.length} artikel dipilih
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {articleStatusFilter !== 'trash' ? (
                              <>
                                <button
                                  type="button"
                                  disabled={bulkActionLoading}
                                  onClick={() => void handleBulkArticleAction('publish')}
                                  className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 font-semibold cursor-pointer disabled:opacity-50"
                                >
                                  Terbitkan
                                </button>
                                <button
                                  type="button"
                                  disabled={bulkActionLoading}
                                  onClick={() => void handleBulkArticleAction('draft')}
                                  className="px-2.5 py-1 rounded-lg bg-slate-700 hover:bg-slate-600 font-semibold cursor-pointer disabled:opacity-50"
                                >
                                  Jadikan Draf
                                </button>
                                <button
                                  type="button"
                                  disabled={bulkActionLoading}
                                  onClick={() => void handleBulkArticleAction('trash')}
                                  className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 font-semibold cursor-pointer disabled:opacity-50"
                                >
                                  Pindah ke Sampah
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  disabled={bulkActionLoading}
                                  onClick={() => void handleBulkArticleAction('restore')}
                                  className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 font-semibold cursor-pointer disabled:opacity-50"
                                >
                                  Pulihkan ke Draf
                                </button>
                                <button
                                  type="button"
                                  disabled={bulkActionLoading}
                                  onClick={() => void handleBulkArticleAction('delete_permanent')}
                                  className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 font-semibold cursor-pointer disabled:opacity-50"
                                >
                                  Hapus Permanen
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => setSelectedArticleIds([])}
                              className="px-2 py-1 text-slate-300 hover:text-white cursor-pointer"
                            >
                              Batal
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {filteredArticles.length === 0 ? (
                      <div className="p-12 text-center space-y-2">
                        <p className="text-sm font-semibold text-[#101828]">
                          Tidak ada artikel ditemukan
                        </p>
                        <p className="text-xs text-[#667085]">
                          Coba ubah filter pencarian, kategori, atau periode waktu.
                        </p>
                        {(articleSearch ||
                          articleCategoryFilter !== 'all' ||
                          articlePeriodFilter !== 'all' ||
                          articleAccessFilter !== 'all') && (
                            <button
                              type="button"
                              onClick={() => {
                                setArticleSearch('');
                                setArticleCategoryFilter('all');
                                setArticlePeriodFilter('all');
                                setArticleAccessFilter('all');
                                setArticleSortBy('newest');
                              }}
                              className="mt-2 inline-flex items-center px-3.5 py-1.5 rounded-lg border border-[#D0D5DD] text-xs font-semibold text-[#344054] hover:bg-[#F9FAFB] cursor-pointer"
                            >
                              Reset Filter
                            </button>
                          )}
                      </div>
                    ) : (
                      <div className="divide-y divide-[#EAECF0]">
                        {filteredArticles.map((art) => {
                          const slideOrderIdx = heroSettings.selectedSlugs.indexOf(art.slug);
                          const isSlideChecked = slideOrderIdx !== -1;
                          const isManualMode = heroSettings.selectionMode === 'manual';
                          const canCheckSlide = !art.status || art.status === 'published';

                          return (
                            <div
                              key={art.id}
                              className={`p-4 sm:px-5 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors ${isManualMode && isSlideChecked
                                ? 'bg-indigo-50/40 hover:bg-indigo-50/60'
                                : 'hover:bg-[#F9FAFB]/60'
                                }`}
                            >
                              <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
                                <input
                                  type="checkbox"
                                  checked={selectedArticleIds.includes(art.id)}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setSelectedArticleIds((prev) => [...prev, art.id]);
                                    } else {
                                      setSelectedArticleIds((prev) => prev.filter((id) => id !== art.id));
                                    }
                                  }}
                                  aria-label={`Pilih artikel ${art.title}`}
                                  className="w-4 h-4 rounded accent-[#101828] shrink-0 mt-1 sm:mt-0 cursor-pointer"
                                />
                                {isManualMode && canCheckSlide && (
                                  <label
                                    className="flex flex-col items-center gap-1 shrink-0 cursor-pointer select-none pt-1 sm:pt-0"
                                    title="Centang untuk ditampilkan di Banner Slide Beranda"
                                  >
                                    <input
                                      type="checkbox"
                                      checked={isSlideChecked}
                                      onChange={() =>
                                        setHeroSettings((p) => {
                                          const exists = p.selectedSlugs.includes(art.slug);
                                          return {
                                            ...p,
                                            selectedSlugs: exists
                                              ? p.selectedSlugs.filter((s) => s !== art.slug)
                                              : [...p.selectedSlugs, art.slug],
                                          };
                                        })
                                      }
                                      className="w-4 h-4 rounded accent-[#101828]"
                                    />
                                    {isSlideChecked && (
                                      <span className="text-[10px] font-bold text-[#14083F]">
                                        #{slideOrderIdx + 1}
                                      </span>
                                    )}
                                  </label>
                                )}
                                <img
                                  src={art.coverImage}
                                  alt={art.title}
                                  className="w-16 h-12 rounded-xl object-cover shrink-0 bg-gray-100"
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span
                                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${art.status === 'draft'
                                        ? 'bg-slate-100 text-slate-700 border-slate-200'
                                        : art.status === 'scheduled'
                                          ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                          : art.status === 'trash'
                                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                                            : art.status === 'pending'
                                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                                              : art.status === 'rejected'
                                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                        }`}
                                    >
                                      {art.status === 'draft'
                                        ? 'Draf'
                                        : art.status === 'scheduled'
                                          ? 'Terjadwal'
                                          : art.status === 'trash'
                                            ? 'Sampah'
                                            : art.status === 'pending'
                                              ? 'Menunggu Konfirmasi'
                                              : art.status === 'rejected'
                                                ? 'Ditolak'
                                                : 'Tayang'}
                                    </span>
                                    <span
                                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${art.seo?.seoStatus === 'good'
                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                        : art.seo?.seoStatus === 'ok'
                                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                                          : art.seo?.seoStatus === 'problem'
                                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                                            : 'bg-slate-50 text-slate-500 border-slate-200'
                                        }`}
                                      title="Status SEO Artikel"
                                    >
                                      SEO: {seoStatusLabel(art.seo?.seoStatus)}
                                    </span>
                                    <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-[#F2F4F7] text-[#344054]">
                                      {art.category}
                                    </span>
                                    {art.seriesSlug && (
                                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                                        <BookOpen className="w-3 h-3" />
                                        <span>Series Part {art.seriesOrder || 1}</span>
                                      </span>
                                    )}
                                    {art.isPaid && (
                                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                                        <Lock className="w-3 h-3" />
                                        <span>Berbayar</span>
                                      </span>
                                    )}
                                    <span className="text-xs text-[#667085]">
                                      {art.views.toLocaleString()} views
                                    </span>
                                  </div>
                                  <h3 className="text-sm sm:text-base font-bold text-[#101828] truncate mt-1">
                                    {art.title}
                                  </h3>
                                  <p className="text-xs text-[#667085] truncate">
                                    Oleh {art.author.name} • {art.readTime}
                                    {art.reviewNote && (
                                      <span className="text-rose-600 ml-2">
                                        • Catatan: {art.reviewNote}
                                      </span>
                                    )}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5 self-end sm:self-center shrink-0 flex-wrap justify-end">
                                {art.status && art.status !== 'published' && art.status !== 'rejected' && (
                                  <button
                                    type="button"
                                    onClick={() => handleReviewArticle(art.id, 'published', '')}
                                    className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer"
                                    title={art.status === 'draft' ? 'Terbitkan ke blog' : 'Setujui & Tayangkan'}
                                    aria-label={art.status === 'draft' ? 'Terbitkan ke blog' : 'Setujui & Tayangkan'}
                                  >
                                    <CheckCircle2 className="w-4 h-4" />
                                  </button>
                                )}

                                {art.status === 'pending' && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setRejectingArticleId(art.id);
                                      setRejectNote('');
                                    }}
                                    className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 transition-colors cursor-pointer"
                                    title="Tolak artikel"
                                    aria-label="Tolak artikel"
                                  >
                                    <XCircle className="w-4 h-4" />
                                  </button>
                                )}

                                {(!art.status || art.status === 'published') && (
                                  <button
                                    type="button"
                                    onClick={() => onNavigate(`/${art.slug}/`)}
                                    className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg border border-[#EAECF0] text-[#475467] hover:text-[#101828] hover:bg-[#F9FAFB] cursor-pointer"
                                    title="Lihat Artikel"
                                    aria-label={`Lihat artikel ${art.title}`}
                                  >
                                    <ExternalLink className="w-4 h-4" />
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={() => openEditArticleEditor(art)}
                                  className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg border border-[#EAECF0] text-[#475467] hover:text-[#101828] hover:bg-[#F9FAFB] cursor-pointer"
                                  title="Edit Artikel"
                                  aria-label={`Edit artikel ${art.title}`}
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteArticleId(art.id)}
                                  className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg border border-[#EAECF0] text-[#475467] hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                  title="Hapus Artikel"
                                  aria-label={`Hapus artikel ${art.title}`}
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Manajemen Tag */}
                  <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 sm:p-6 space-y-4">
                    <div>
                      <h2 className="text-sm sm:text-base font-bold text-[#101828]">
                        Manajemen Tag ({tagsList.length})
                      </h2>
                      <p className="text-xs text-[#667085] mt-0.5">
                        Tambahkan atau bersihkan tag artikel untuk membantu pengelompokan topik.
                      </p>
                    </div>
                    <form onSubmit={handleCreateTag} className="flex flex-wrap items-center gap-2.5">
                      <input
                        type="text"
                        value={newTagName}
                        onChange={(e) => setNewTagName(e.target.value)}
                        placeholder="Nama tag baru, mis. SEO Teknis"
                        className="flex-1 min-w-[200px] min-h-[40px] px-3.5 py-2 text-sm bg-[#F9FAFB] border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828] focus:bg-white"
                      />
                      <button
                        type="submit"
                        disabled={tagSubmitting || !newTagName.trim()}
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {tagSubmitting ? 'Menambah...' : 'Tambah Tag'}
                      </button>
                    </form>
                    {tagsList.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {tagsList.map((tag) => (
                          <span
                            key={tag.id}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#F2F4F7] text-xs font-medium text-[#344054]"
                          >
                            <span>#{tag.name}</span>
                            <span className="text-[10px] text-[#667085]">({tag.count})</span>
                            <button
                              type="button"
                              onClick={() => void handleDeleteTag(tag.id)}
                              className="ml-0.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                              title={`Hapus tag ${tag.name}`}
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Pustaka Media */}
                  <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 sm:p-6 space-y-4">
                    <div>
                      <h2 className="text-sm sm:text-base font-bold text-[#101828]">
                        Pustaka Media ({mediaLibrary.length})
                      </h2>
                      <p className="text-xs text-[#667085] mt-0.5">
                        Aset gambar yang pernah diunggah melalui editor artikel beserta alt text-nya.
                      </p>
                    </div>
                    {mediaLibrary.length === 0 ? (
                      <p className="text-xs text-[#667085]">
                        Belum ada aset media tercatat. Unggah gambar lewat editor artikel untuk mengisinya.
                      </p>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
                        {mediaLibrary.slice(0, 24).map((m) => (
                          <div
                            key={m.id}
                            className="rounded-xl border border-[#EAECF0] overflow-hidden bg-[#F9FAFB]"
                          >
                            <div className="aspect-video bg-slate-100 overflow-hidden">
                              <img
                                src={m.url}
                                alt={m.altText || m.title}
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <div className="p-2">
                              <div className="text-[11px] font-semibold text-[#101828] truncate">
                                {m.title || 'Media'}
                              </div>
                              <div className="text-[10px] text-[#667085] truncate">
                                Alt: {m.altText || '-'}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB: AJUAN & MODERASI ARTIKEL PEMBACA */}
              {activeTab === 'moderation' && (
                <div className="bg-white rounded-2xl border border-[#EAECF0] overflow-hidden">
                  <div className="px-4 sm:px-5 pt-3 border-b border-[#EAECF0] flex items-center gap-4 overflow-x-auto scrollbar-none">
                    {(
                      [
                        { id: 'pending', label: 'Menunggu Konfirmasi', count: pendingArticlesCount },
                        { id: 'rejected', label: 'Ditolak', count: rejectedArticlesCount },
                        { id: 'all', label: 'Semua Kiriman', count: moderationArticles.length },
                      ] as const
                    ).map((st) => {
                      const active = moderationStatusFilter === st.id;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => setModerationStatusFilter(st.id)}
                          className={`min-h-[40px] inline-flex items-center gap-2 pb-2.5 text-xs sm:text-sm font-semibold border-b-2 whitespace-nowrap cursor-pointer shrink-0 transition-colors ${active
                            ? 'border-[#101828] text-[#101828]'
                            : 'border-transparent text-[#667085] hover:text-[#101828]'
                            }`}
                        >
                          <span>{st.label}</span>
                          <span
                            className={`text-[11px] px-2 py-0.5 rounded-full ${active
                              ? 'bg-[#101828] text-white'
                              : 'bg-[#F2F4F7] text-[#344054]'
                              }`}
                          >
                            {st.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="p-4 sm:p-5 border-b border-[#EAECF0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
                      <div className="relative flex-1 min-w-[220px] sm:max-w-md">
                        <Search className="w-4 h-4 text-[#667085] absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          placeholder="Cari judul atau nama pembaca..."
                          value={moderationSearch}
                          onChange={(e) => setModerationSearch(e.target.value)}
                          className="w-full min-h-[40px] pl-9 pr-3 py-2 text-base sm:text-sm bg-[#F9FAFB] border border-[#EAECF0] focus:border-[#101828] focus:bg-white rounded-xl outline-none"
                        />
                      </div>
                      <CustomSelect
                        value={moderationPeriodFilter}
                        onChange={(val) =>
                          setModerationPeriodFilter(
                            val as 'all' | 'today' | '7d' | 'this_month' | 'last_month' | '3m'
                          )
                        }
                        ariaLabel="Filter periode kiriman"
                        className="min-h-[40px] px-3 py-2 text-xs sm:text-sm bg-[#F9FAFB] border border-[#EAECF0] rounded-xl outline-none shrink-0"
                        options={[
                          { value: 'all', label: 'Semua Waktu' },
                          { value: 'today', label: 'Hari Ini' },
                          { value: '7d', label: '7 Hari Terakhir' },
                          { value: 'this_month', label: 'Bulan Ini' },
                          { value: 'last_month', label: 'Bulan Kemarin' },
                          { value: '3m', label: '3 Bulan Terakhir' },
                        ]}
                      />
                      <CustomSelect
                        value={moderationSortBy}
                        onChange={(val) => setModerationSortBy(val as 'newest' | 'oldest')}
                        ariaLabel="Urutkan kiriman"
                        className="min-h-[40px] px-3 py-2 text-xs sm:text-sm bg-[#F9FAFB] border border-[#EAECF0] rounded-xl outline-none shrink-0"
                        options={[
                          { value: 'newest', label: 'Terbaru' },
                          { value: 'oldest', label: 'Terlama' },
                        ]}
                      />
                    </div>
                    {rejectedArticlesCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setConfirmClearRejectedOpen(true)}
                        className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold transition-colors cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Bersihkan Ditolak ({rejectedArticlesCount})</span>
                      </button>
                    )}
                  </div>

                  {filteredModerationArticles.length === 0 ? (
                    <div className="p-12 text-center space-y-2">
                      <p className="text-sm font-semibold text-[#101828]">
                        {moderationStatusFilter === 'pending'
                          ? 'Belum ada artikel yang menunggu konfirmasi'
                          : 'Tidak ada kiriman di kategori status ini'}
                      </p>
                      <p className="text-xs text-[#667085]">
                        Setiap artikel yang diajukan oleh akun Pembaca akan langsung muncul di sini untuk diperiksa Admin.
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-[#EAECF0]">
                      {filteredModerationArticles.map((art) => {
                        const isPreviewing = previewModerationId === art.id;
                        return (
                          <div key={art.id} className="p-4 sm:px-5 sm:py-4 space-y-3 hover:bg-[#F9FAFB]/50 transition-colors">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                              <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
                                <img
                                  src={art.coverImage}
                                  alt={art.title}
                                  className="w-16 h-12 rounded-xl object-cover shrink-0 bg-gray-100"
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span
                                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${art.status === 'rejected'
                                        ? 'bg-rose-50 text-rose-700 border-rose-200'
                                        : 'bg-amber-50 text-amber-800 border-amber-200'
                                        }`}
                                    >
                                      {art.status === 'rejected' ? 'Ditolak' : 'Menunggu Konfirmasi'}
                                    </span>
                                    <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-[#F2F4F7] text-[#344054]">
                                      {art.category}
                                    </span>
                                    <span className="text-xs text-[#667085]">
                                      {new Date(art.publishedAt).toLocaleDateString('id-ID', {
                                        day: 'numeric',
                                        month: 'short',
                                        year: 'numeric',
                                      })}
                                    </span>
                                  </div>
                                  <h3 className="text-sm sm:text-base font-bold text-[#101828] truncate mt-1">
                                    {art.title}
                                  </h3>
                                  <p className="text-xs text-[#667085] truncate">
                                    Pengaju: {art.author.name} • {art.readTime}
                                    {art.reviewNote && (
                                      <span className="text-rose-600 ml-2">
                                        • Catatan: {art.reviewNote}
                                      </span>
                                    )}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5 self-end sm:self-center shrink-0 flex-wrap justify-end">
                                <button
                                  type="button"
                                  onClick={() => setPreviewModerationId(isPreviewing ? null : art.id)}
                                  className={`min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                                    isPreviewing
                                      ? 'border-[#101828] bg-[#101828] text-white'
                                      : 'border-[#EAECF0] bg-white hover:bg-[#F9FAFB] text-[#475467] hover:text-[#101828]'
                                  }`}
                                  title={isPreviewing ? 'Tutup isi artikel' : 'Baca isi artikel'}
                                  aria-label={isPreviewing ? `Tutup isi ${art.title}` : `Baca isi ${art.title}`}
                                >
                                  <Eye className="w-4 h-4" />
                                </button>

                                {art.status === 'pending' && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleReviewArticle(art.id, 'published', '')}
                                      className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer"
                                      title="Setujui & Tayangkan ke blog"
                                      aria-label={`Setujui dan tayangkan ${art.title}`}
                                    >
                                      <CheckCircle2 className="w-4 h-4" />
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => {
                                        setRejectingArticleId(art.id);
                                        setRejectNote('');
                                      }}
                                      className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 transition-colors cursor-pointer"
                                      title="Tolak artikel (isi alasan)"
                                      aria-label={`Tolak artikel ${art.title}`}
                                    >
                                      <XCircle className="w-4 h-4" />
                                    </button>
                                  </>
                                )}

                                <button
                                  type="button"
                                  onClick={() => openEditArticleEditor(art)}
                                  className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg border border-[#EAECF0] text-[#475467] hover:text-[#101828] hover:bg-[#F9FAFB] cursor-pointer"
                                  title="Edit Artikel"
                                  aria-label={`Edit artikel ${art.title}`}
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteArticleId(art.id)}
                                  className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg border border-[#EAECF0] text-[#475467] hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                  title="Hapus Artikel"
                                  aria-label={`Hapus artikel ${art.title}`}
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>

                            {isPreviewing && (
                              <div className="rounded-xl border border-[#EAECF0] bg-[#F9FAFB] p-4 space-y-2 text-xs text-[#344054]">
                                {art.summary && (
                                  <p className="font-medium text-[#101828]">
                                    Ringkasan: {art.summary}
                                  </p>
                                )}
                                <div className="whitespace-pre-line leading-relaxed max-h-64 overflow-y-auto border-t border-[#EAECF0] pt-2 text-[#475467]">
                                  {art.content}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* TAB: KATEGORI BLOG */}
              {activeTab === 'categories' && (
                <div className="space-y-6">
                  {/* Inline Form Tambah Kategori */}
                  <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 sm:p-6">
                    <div className="mb-4">
                      <h2 className="text-sm sm:text-base font-bold text-[#101828]">
                        Tambah Kategori Baru
                      </h2>
                      <p className="text-xs text-[#667085] mt-0.5">
                        Kategori baru akan langsung muncul di filter halaman utama dan pilihan editor artikel.
                      </p>
                    </div>

                    {categoryFormError && (
                      <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span>{categoryFormError}</span>
                      </div>
                    )}

                    <form
                      onSubmit={handleCreateCategory}
                      className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
                    >
                      <div className="md:col-span-4">
                        <label className="block text-xs font-semibold text-[#344054] mb-1.5">
                          Nama Kategori
                        </label>
                        <input
                          type="text"
                          required
                          value={categoryForm.name}
                          onChange={(e) =>
                            setCategoryForm((prev) => ({ ...prev, name: e.target.value }))
                          }
                          placeholder="Contoh: AI & Automation"
                          className="w-full min-h-[42px] px-3.5 py-2 text-base sm:text-sm bg-[#F9FAFB] border border-[#D0D5DD] focus:border-[#101828] focus:bg-white rounded-xl outline-none"
                        />
                      </div>

                      <div className="md:col-span-6">
                        <label className="block text-xs font-semibold text-[#344054] mb-1.5">
                          Deskripsi Singkat (opsional)
                        </label>
                        <input
                          type="text"
                          value={categoryForm.description}
                          onChange={(e) =>
                            setCategoryForm((prev) => ({ ...prev, description: e.target.value }))
                          }
                          placeholder="Topik seputar kecerdasan buatan dan otomasi..."
                          className="w-full min-h-[42px] px-3.5 py-2 text-base sm:text-sm bg-[#F9FAFB] border border-[#D0D5DD] focus:border-[#101828] focus:bg-white rounded-xl outline-none"
                        />
                      </div>

                      <div className="md:col-span-2">
                        <button
                          type="submit"
                          disabled={categorySubmitting}
                          className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
                        >
                          <Plus className="w-4 h-4" />
                          <span>{categorySubmitting ? 'Menambah...' : 'Tambah'}</span>
                        </button>
                      </div>
                    </form>
                  </div>

                  {/* Daftar Kategori */}
                  <div className="bg-white rounded-2xl border border-[#EAECF0] overflow-hidden">
                    <div className="px-4 sm:px-5 py-4 border-b border-[#EAECF0] flex items-center justify-between gap-3">
                      <h2 className="text-sm font-bold text-[#101828]">
                        Daftar Kategori ({categories.length})
                      </h2>
                    </div>

                    {categories.length === 0 ? (
                      <div className="p-12 text-center">
                        <p className="text-sm font-semibold text-[#101828]">Belum ada kategori</p>
                        <p className="text-xs text-[#667085] mt-1">
                          Tambahkan kategori pertama melalui formulir di atas.
                        </p>
                      </div>
                    ) : (
                      <div className="divide-y divide-[#EAECF0]">
                        {categories.map((cat) => (
                          <div
                            key={cat.id}
                            className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F9FAFB]/60 transition-colors"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-sm font-bold text-[#101828]">
                                  {cat.name}
                                </span>
                                <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-[#F2F4F7] text-[#475467]">
                                  /{cat.slug}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setArticleCategoryFilter(cat.name);
                                    switchTab('articles');
                                  }}
                                  className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-white border border-[#EAECF0] text-[#344054] hover:border-[#101828] cursor-pointer"
                                  title="Lihat artikel di kategori ini"
                                >
                                  {cat.count} artikel
                                </button>
                              </div>
                              {cat.description && (
                                <p className="text-xs text-[#667085] mt-1 truncate">
                                  {cat.description}
                                </p>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5 self-end sm:self-center shrink-0">
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteCategoryId(cat.id)}
                                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg border border-[#EAECF0] text-[#475467] hover:text-rose-600 hover:bg-rose-50 cursor-pointer transition-colors"
                                title="Hapus kategori"
                                aria-label={`Hapus kategori ${cat.name}`}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Manajemen Tag */}
                  <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 sm:p-6 space-y-4">
                    <div>
                      <h2 className="text-sm sm:text-base font-bold text-[#101828]">
                        Manajemen Tag ({tagsList.length})
                      </h2>
                      <p className="text-xs text-[#667085] mt-0.5">
                        Tambahkan atau bersihkan tag artikel untuk membantu pengelompokan topik.
                      </p>
                    </div>
                    <form onSubmit={handleCreateTag} className="flex flex-wrap items-center gap-2.5">
                      <input
                        type="text"
                        value={newTagName}
                        onChange={(e) => setNewTagName(e.target.value)}
                        placeholder="Nama tag baru, mis. SEO Teknis"
                        className="flex-1 min-w-[200px] min-h-[40px] px-3.5 py-2 text-sm bg-[#F9FAFB] border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828] focus:bg-white"
                      />
                      <button
                        type="submit"
                        disabled={tagSubmitting || !newTagName.trim()}
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {tagSubmitting ? 'Menambah...' : 'Tambah Tag'}
                      </button>
                    </form>
                    {tagsList.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {tagsList.map((tag) => (
                          <span
                            key={tag.id}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#F2F4F7] text-xs font-medium text-[#344054]"
                          >
                            <span>#{tag.name}</span>
                            <span className="text-[10px] text-[#667085]">({tag.count})</span>
                            <button
                              type="button"
                              onClick={() => void handleDeleteTag(tag.id)}
                              className="ml-0.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                              title={`Hapus tag ${tag.name}`}
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Pustaka Media */}
                  <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 sm:p-6 space-y-4">
                    <div>
                      <h2 className="text-sm sm:text-base font-bold text-[#101828]">
                        Pustaka Media ({mediaLibrary.length})
                      </h2>
                      <p className="text-xs text-[#667085] mt-0.5">
                        Aset gambar yang pernah diunggah melalui editor artikel beserta alt text-nya.
                      </p>
                    </div>
                    {mediaLibrary.length === 0 ? (
                      <p className="text-xs text-[#667085]">
                        Belum ada aset media tercatat. Unggah gambar lewat editor artikel untuk mengisinya.
                      </p>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
                        {mediaLibrary.slice(0, 24).map((m) => (
                          <div
                            key={m.id}
                            className="rounded-xl border border-[#EAECF0] overflow-hidden bg-[#F9FAFB]"
                          >
                            <div className="aspect-video bg-slate-100 overflow-hidden">
                              <img
                                src={m.url}
                                alt={m.altText || m.title}
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <div className="p-2">
                              <div className="text-[11px] font-semibold text-[#101828] truncate">
                                {m.title || 'Media'}
                              </div>
                              <div className="text-[10px] text-[#667085] truncate">
                                Alt: {m.altText || '-'}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 2B: MANAJEMEN SERIES */}
              {activeTab === 'series' && (
                <div className="space-y-4">
                  {/* Top Summary & Filter */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="bg-white rounded-2xl border border-[#EAECF0] p-4">
                      <span className="text-xs font-medium text-[#667085]">Total Series</span>
                      <div className="text-2xl font-bold text-[#101828] mt-1">
                        {seriesGroups.length}
                      </div>
                    </div>
                    <div className="bg-white rounded-2xl border border-[#EAECF0] p-4">
                      <span className="text-xs font-medium text-[#667085]">Total Chapter</span>
                      <div className="text-2xl font-bold text-[#101828] mt-1">
                        {seriesGroups.reduce((acc, g) => acc + g.parts.length, 0)}
                      </div>
                    </div>
                    <div className="bg-white rounded-2xl border border-[#EAECF0] p-4">
                      <span className="text-xs font-medium text-[#667085]">Chapter Gratis</span>
                      <div className="text-2xl font-bold text-[#101828] mt-1">
                        {seriesGroups.reduce((acc, g) => acc + g.freeCount, 0)}
                      </div>
                    </div>
                    <div className="bg-white rounded-2xl border border-[#EAECF0] p-4">
                      <span className="text-xs font-medium text-[#667085]">Chapter Berbayar</span>
                      <div className="text-2xl font-bold text-[#101828] mt-1">
                        {seriesGroups.reduce((acc, g) => acc + g.paidCount, 0)}
                      </div>
                    </div>
                  </div>

                  <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="relative flex-1 max-w-md">
                      <Search className="w-4 h-4 text-[#667085] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        placeholder="Cari judul series atau chapter..."
                        value={seriesSearch}
                        onChange={(e) => setSeriesSearch(e.target.value)}
                        className="w-full min-h-[42px] pl-9 pr-3 py-2 text-sm bg-[#F9FAFB] border border-[#EAECF0] focus:border-[#101828] focus:bg-white rounded-xl outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => openCreateSeriesPartEditor()}
                      className="sm:hidden min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-sm font-semibold cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Buat Chapter Series</span>
                    </button>
                  </div>

                  {seriesGroups.length === 0 ? (
                    <div className="bg-white rounded-2xl border border-[#EAECF0] p-12 text-center space-y-3">
                      <div className="w-12 h-12 rounded-2xl bg-[#F2F4F7] text-[#101828] flex items-center justify-center mx-auto">
                        <BookOpen className="w-6 h-6" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-[#101828]">Belum ada Series Artikel</p>
                        <p className="text-xs text-[#667085] mt-1 max-w-md mx-auto">
                          Buat series panduan bertahap (Part 1, Part 2, dst.) dan tentukan batas part gratis maupun chapter berbayar khusus Member Premium.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => openCreateSeriesPartEditor()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Buat Series Pertama</span>
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {seriesGroups
                        .filter((g) => {
                          const q = seriesSearch.trim().toLowerCase();
                          if (!q) return true;
                          return (
                            g.seriesTitle.toLowerCase().includes(q) ||
                            g.seriesSlug.toLowerCase().includes(q) ||
                            g.parts.some((p) => p.title.toLowerCase().includes(q))
                          );
                        })
                        .map((group) => {
                          const freeLimitVal =
                            seriesFreeUpToMap[group.seriesSlug] ?? group.freeCount;
                          const isSaving = seriesSavingSlug === group.seriesSlug;
                          return (
                            <div
                              key={group.seriesSlug}
                              className="bg-white rounded-2xl border border-[#EAECF0] overflow-hidden"
                            >
                              <div className="p-4 sm:p-5 border-b border-[#EAECF0] bg-[#FCFCFD] space-y-3">
                                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                                  <div className="flex items-start gap-3 min-w-0 flex-1">
                                    <span className="w-8 h-8 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white flex items-center justify-center shrink-0 mt-0.5">
                                      <BookOpen className="w-4 h-4" />
                                    </span>
                                    <div className="min-w-0 space-y-1">
                                      <h3 className="text-base font-bold text-[#101828] leading-snug">
                                        {group.seriesTitle}
                                      </h3>
                                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#667085]">
                                        <span className="text-[11px] font-mono text-[#475467]">
                                          /{group.seriesSlug}
                                        </span>
                                        <span>•</span>
                                        <span className="font-semibold text-[#101828]">
                                          {group.parts.length} Part
                                        </span>
                                        <span>•</span>
                                        <span className="text-[#027A48] font-medium">
                                          {group.freeCount} Gratis
                                        </span>
                                        <span>•</span>
                                        <span className="font-semibold text-[#101828]">
                                          {group.paidCount} Berbayar
                                        </span>
                                      </div>
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-2 shrink-0 self-start">
                                    <button
                                      type="button"
                                      onClick={() => openCreateSeriesPartEditor(group)}
                                      className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#101828] cursor-pointer"
                                    >
                                      <Plus className="w-3.5 h-3.5" />
                                      <span>Tambah Part</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteSeriesGroup(group)}
                                      className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-xs font-semibold text-rose-700 cursor-pointer"
                                      title="Hapus seluruh series ini"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                      <span>Hapus Series</span>
                                    </button>
                                  </div>
                                </div>

                                <div className="pt-3 border-t border-[#EAECF0] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                                  <span className="text-xs text-[#667085]">
                                    Atur batas chapter gratis otomatis mulai dari Part 1:
                                  </span>
                                  <div className="inline-flex items-center gap-2 bg-white border border-[#D0D5DD] rounded-xl px-3 py-1.5 self-start sm:self-auto">
                                    <label className="text-xs font-semibold text-[#344054] whitespace-nowrap">
                                      Gratis s/d Part
                                    </label>
                                    <input
                                      type="number"
                                      min={0}
                                      max={group.parts.length}
                                      value={freeLimitVal}
                                      onChange={(e) =>
                                        setSeriesFreeUpToMap((prev) => ({
                                          ...prev,
                                          [group.seriesSlug]: Math.max(
                                            0,
                                            Math.min(group.parts.length, Number(e.target.value) || 0)
                                          ),
                                        }))
                                      }
                                      aria-label={`Gratis sampai part untuk ${group.seriesTitle}`}
                                      className="w-14 min-h-[30px] px-1.5 py-0.5 text-xs font-bold text-center border border-[#D0D5DD] rounded-lg outline-none focus:border-[#101828]"
                                    />
                                    <button
                                      type="button"
                                      disabled={isSaving}
                                      onClick={() => handleSeriesBulkFreeUpTo(group, freeLimitVal)}
                                      className="min-h-[30px] px-3 py-1 rounded-lg bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                                    >
                                      {isSaving ? 'Menyimpan...' : 'Terapkan'}
                                    </button>
                                  </div>
                                </div>
                              </div>

                              <div className="divide-y divide-[#F2F4F7]">
                                {group.parts.map((part) => (
                                  <div
                                    key={part.id}
                                    className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F9FAFB]/70 transition-colors"
                                  >
                                    <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                                      <span className="w-7 h-7 rounded-lg bg-[#F2F4F7] border border-[#EAECF0] text-[#101828] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 sm:mt-0">
                                        {part.seriesOrder || 1}
                                      </span>
                                      <div className="min-w-0 flex-1 space-y-1">
                                        <p className="text-sm font-semibold text-[#101828] truncate">
                                          {part.title}
                                        </p>
                                        <div className="flex items-center gap-2 flex-wrap text-xs text-[#667085]">
                                          <span
                                            className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold ${part.status === 'draft'
                                              ? 'bg-[#F2F4F7] text-[#475467]'
                                              : part.status === 'pending'
                                                ? 'bg-[#FFFAEB] text-[#B54708]'
                                                : 'bg-[#ECFDF3] text-[#027A48]'
                                              }`}
                                          >
                                            {part.status === 'draft'
                                              ? 'Draf'
                                              : part.status === 'pending'
                                                ? 'Pending'
                                                : 'Tayang'}
                                          </span>
                                          <span>
                                            {(part.views || 0).toLocaleString('id-ID')} views
                                          </span>
                                          <span>•</span>
                                          <span>{part.readTime}</span>
                                        </div>
                                      </div>
                                    </div>

                                    <div className="flex items-center gap-1.5 shrink-0 pl-10 sm:pl-0">
                                      <button
                                        type="button"
                                        disabled={isSaving}
                                        onClick={() =>
                                          handleToggleSeriesPartPaid(group, part.id, !part.isPaid)
                                        }
                                        className={`min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${part.isPaid
                                          ? 'bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white border-[#0C111D] hover:bg-[#1D2939]'
                                          : 'bg-white text-[#344054] border-[#D0D5DD] hover:text-[#101828] hover:bg-[#F9FAFB]'
                                          }`}
                                        title={
                                          part.isPaid
                                            ? 'Berbayar (klik untuk ubah ke Gratis)'
                                            : 'Gratis (klik untuk kunci sebagai Berbayar)'
                                        }
                                      >
                                        {part.isPaid ? (
                                          <Lock className="w-3.5 h-3.5" />
                                        ) : (
                                          <Unlock className="w-3.5 h-3.5" />
                                        )}
                                        <span>{part.isPaid ? 'Berbayar' : 'Gratis'}</span>
                                      </button>

                                      <button
                                        type="button"
                                        onClick={() => openEditArticleEditor(part, 'series')}
                                        className="min-h-[34px] w-[34px] flex items-center justify-center rounded-lg border border-[#EAECF0] text-[#475467] hover:text-[#101828] hover:bg-[#F2F4F7] cursor-pointer"
                                        title="Edit chapter"
                                        aria-label={`Edit ${part.title}`}
                                      >
                                        <Pencil className="w-3.5 h-3.5" />
                                      </button>

                                      <a
                                        href={`/${part.slug}/`}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="min-h-[34px] w-[34px] flex items-center justify-center rounded-lg border border-[#EAECF0] text-[#475467] hover:text-[#101828] hover:bg-[#F2F4F7]"
                                        title="Lihat chapter di situs"
                                        aria-label={`Lihat ${part.title}`}
                                      >
                                        <ExternalLink className="w-3.5 h-3.5" />
                                      </a>

                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteArticleId(part.id)}
                                        className="min-h-[34px] w-[34px] flex items-center justify-center rounded-lg border border-[#EAECF0] text-[#475467] hover:text-rose-600 hover:bg-rose-50 hover:border-rose-200 cursor-pointer"
                                        title="Hapus chapter"
                                        aria-label={`Hapus ${part.title}`}
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  )}
                </div>
              )}

              {/* TAB: TULIS / EDIT ARTIKEL (NON-POPUP INLINE EDITOR) */}
              {activeTab === 'write' && (
                <ArticleEditor
                  embedded
                  initialArticle={editingArticle}
                  defaultSeries={draftSeriesTarget}
                  currentUser={currentUser}
                  authToken={token}
                  categories={categoryNames}
                  backLabel={
                    editorReturnTab === 'series' ? 'Kembali ke Series' : 'Kembali ke Artikel'
                  }
                  onCancel={() => {
                    setEditingArticle(null);
                    setDraftSeriesTarget(null);
                    switchTab(editorReturnTab);
                  }}
                  onSaved={handleArticleSaved}
                />
              )}

              {/* TAB 3: NEWSLETTER SUBSCRIBERS */}
              {activeTab === 'subscribers' && (
                <div className="bg-white rounded-2xl border border-[#EAECF0] overflow-hidden">
                  <div className="p-4 sm:p-5 border-b border-[#EAECF0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="relative flex-1 max-w-sm">
                      <Search className="w-4 h-4 text-[#667085] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        placeholder="Cari email subscriber..."
                        value={subSearch}
                        onChange={(e) => setSubSearch(e.target.value)}
                        className="w-full min-h-[42px] pl-9 pr-3 py-2 text-base sm:text-sm bg-[#F9FAFB] border border-[#EAECF0] focus:border-[#101828] focus:bg-white rounded-xl outline-none"
                      />
                    </div>

                    <button
                      type="button"
                      disabled={subscribers.length === 0}
                      onClick={handleExportSubscribersCSV}
                      className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-[#344054] text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Download className="w-4 h-4" />
                      <span>Export CSV</span>
                    </button>
                  </div>

                  {filteredSubs.length === 0 ? (
                    <div className="p-12 text-center space-y-2">
                      <p className="text-sm font-semibold text-[#101828]">
                        {subSearch
                          ? 'Subscriber tidak ditemukan'
                          : 'Belum ada subscriber newsletter'}
                      </p>
                      <p className="text-xs text-[#667085]">
                        {subSearch
                          ? 'Coba kata kunci email lain.'
                          : 'Email yang mendaftar dari form Subscribe di beranda atau footer akan muncul di sini.'}
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-[#EAECF0]">
                      {filteredSubs.map((sub) => (
                        <div
                          key={sub.id}
                          className="p-4 sm:px-5 flex items-center justify-between gap-3 hover:bg-[#F9FAFB]/60"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-[#101828] truncate">
                              {sub.email}
                            </div>
                            <div className="text-xs text-[#667085] mt-0.5">
                              Sumber: <span className="font-medium capitalize">{sub.source}</span>{' '}
                              •{' '}
                              {new Date(sub.createdAt).toLocaleDateString('id-ID', {
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric',
                              })}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => setConfirmDeleteSubId(sub.id)}
                            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-[#475467] hover:text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                            title="Hapus subscriber"
                            aria-label={`Hapus subscriber ${sub.email}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {/* TAB: PENDAPATAN & TRANSAKSI */}
              {activeTab === 'revenue' && canManageAds && (
                <AdminRevenuePanel
                  token={token}
                  sponsorAds={sponsorAds}
                  membershipOrders={membershipOrders}
                  membershipPlans={membershipPlans}
                  users={users}
                  onRefresh={loadDashboardData}
                  onAdsChanged={onAdsChanged}
                  onPlansSaved={(plans) => setMembershipPlans(plans)}
                  onToast={showToast}
                  onOpenReport={(secretToken) => setSponsorReportToken(secretToken)}
                  onNavigateTab={(tab) => switchTab(tab)}
                />
              )}

              {/* TAB: IKLAN & PROMO */}
              {activeTab === 'ads' && canManageAds && (
                <div className="space-y-5">
                  <div className="bg-white rounded-2xl border border-[#EAECF0] p-1.5 inline-flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      onClick={() => changeAdsSubTab('list')}
                      className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer inline-flex items-center gap-2 ${adsSubTab === 'list'
                        ? 'bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white'
                        : 'text-[#475467] hover:text-[#101828] hover:bg-[#F9FAFB]'
                        }`}
                    >
                      <span>Semua Iklan ({ads.length + sponsorAds.length})</span>
                      {sponsorAds.filter((a) => a.status === 'pending').length > 0 && (
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${adsSubTab === 'list'
                            ? 'bg-white/20 text-white'
                            : 'bg-[#FFFAEB] text-[#B54708] border border-[#FEDF89]'
                            }`}
                        >
                          {sponsorAds.filter((a) => a.status === 'pending').length} Pending
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => changeAdsSubTab('settings')}
                      className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${adsSubTab === 'settings'
                        ? 'bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white'
                        : 'text-[#475467] hover:text-[#101828] hover:bg-[#F9FAFB]'
                        }`}
                    >
                      Midtrans &amp; Mode Rotasi
                    </button>
                  </div>

                  {adsSubTab === 'list' && (
                    <AdManagerPanel
                      token={token}
                      ads={ads}
                      sponsorAds={sponsorAds}
                      users={users}
                      categories={categoryNames}
                      articles={articles}
                      activeRotationMode={adRotationMode}
                      onRefresh={loadDashboardData}
                      onAdsChanged={onAdsChanged}
                      onToast={showToast}
                      onOpenReport={(secretToken) => setSponsorReportToken(secretToken)}
                      onOpenMidtransSettings={() => changeAdsSubTab('settings')}
                    />
                  )}

                  {adsSubTab === 'settings' && (
                    <SponsorAdManagerPanel
                      token={token}
                      activeSubTab="settings"
                      hideTabBar
                      onChanged={() => {
                        loadDashboardData();
                        onAdsChanged?.();
                      }}
                      onToast={showToast}
                    />
                  )}
                </div>
              )}

              {/* TAB: HAK AKSES (RBAC) */}
              {activeTab === 'cms' && (
                <AdminCMSPanel
                  token={token}
                  categories={categoryNames}
                  articles={articles}
                  categoryObjects={categories}
                  heroSettings={heroSettings}
                  onCMSUpdated={onCMSUpdated}
                  onToast={showToast}
                />
              )}

              {activeTab === 'seo' && <AdminGSCPanel token={token} />}

              {activeTab === 'dagangbot' && (
                <AdminDagangBotPanel token={token} onNotify={showToast} />
              )}

              {activeTab === 'rbac' && (
                <div className="space-y-5">
                  <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <h2 className="text-sm sm:text-base font-bold text-[#101828]">
                          Matriks Izin Role (RBAC)
                        </h2>
                        {!canEditRBAC && (
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#F2F4F7] text-[#475467]">
                            Mode Lihat
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#667085]">
                        {canEditRBAC
                          ? 'Atur izin akses tiap role secara langsung. Perubahan berlaku seketika di API dan panel admin.'
                          : 'Hanya Super Admin yang dapat mengubah matriks hak akses.'}
                      </p>
                    </div>

                    {canEditRBAC && (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={rbacSaving}
                          onClick={() => {
                            setShowAddRoleForm((v) => !v);
                            setNewRoleError('');
                          }}
                          className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#101828] transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Tambah Role</span>
                        </button>
                        <button
                          type="button"
                          disabled={rbacSaving}
                          onClick={() => handleSaveRBAC(true)}
                          className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#344054] transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Reset Default</span>
                        </button>
                        <button
                          type="button"
                          disabled={rbacSaving || !rbacDirty}
                          onClick={() => handleSaveRBAC(false)}
                          className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>{rbacSaving ? 'Menyimpan...' : 'Simpan Matriks'}</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {canEditRBAC && showAddRoleForm && (
                    <form
                      onSubmit={handleAddCustomRole}
                      className="bg-white rounded-2xl border border-[#EAECF0] p-4 sm:p-5 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-bold text-[#101828]">Tambah Role Custom</h3>
                          <p className="text-xs text-[#667085]">
                            Role baru langsung muncul di matriks dan bisa dipilih pada Manajemen Akun.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowAddRoleForm(false)}
                          className="p-1.5 rounded-lg text-[#667085] hover:text-[#101828] hover:bg-[#F2F4F7] cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      {newRoleError && (
                        <div className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
                          {newRoleError}
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                        <div>
                          <label className="block text-xs font-semibold text-[#344054] mb-1">
                            Nama Role
                          </label>
                          <input
                            type="text"
                            required
                            value={newRoleName}
                            onChange={(e) => setNewRoleName(e.target.value)}
                            placeholder="Contoh: Editor Berita"
                            className="w-full min-h-[40px] px-3 py-2 text-sm border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-[#344054] mb-1">
                            Salin Izin Awal Dari (Opsional)
                          </label>
                          <CustomSelect
                            value={newRoleCloneFrom}
                            onChange={setNewRoleCloneFrom}
                            ariaLabel="Salin Izin Awal Dari"
                            className="w-full min-h-[40px] px-3 py-2 text-sm border border-[#D0D5DD] rounded-xl bg-white outline-none focus:border-[#101828]"
                            options={[
                              { value: '', label: 'Kosong (0 izin)' },
                              ...rbacRoles
                                .filter((r) => r !== 'super_admin')
                                .map((r) => ({
                                  value: r,
                                  label: `${formatRoleLabel(r)} (${(rbacMatrix?.[r] || []).length} izin)`,
                                })),
                            ]}
                          />
                        </div>
                        <div>
                          <button
                            type="submit"
                            disabled={rbacSaving}
                            className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs sm:text-sm font-semibold cursor-pointer disabled:opacity-50"
                          >
                            <Plus className="w-4 h-4" />
                            <span>{rbacSaving ? 'Menyimpan...' : 'Buat & Simpan Role'}</span>
                          </button>
                        </div>
                      </div>
                    </form>
                  )}

                  {rbacMatrix && (
                    <>
                      {/* Desktop Matrix Table */}
                      <div className="hidden md:block bg-white rounded-2xl border border-[#EAECF0] overflow-hidden">
                        <div className="overflow-x-auto">
                          <table className="w-full text-left border-collapse">
                            <thead>
                              <tr className="border-b border-[#EAECF0] bg-[#F9FAFB] text-xs font-semibold text-[#344054]">
                                <th className="py-3.5 px-5 min-w-[260px]">Izin Akses</th>
                                {rbacRoles.map((role) => {
                                  const isCustom = !(BUILTIN_ROLES as readonly string[]).includes(role);
                                  return (
                                    <th key={role} className="py-3.5 px-4 text-center min-w-[116px]">
                                      <div className="inline-flex flex-col items-center gap-1">
                                        <div className="inline-flex items-center gap-1">
                                          <span>{formatRoleLabel(role)}</span>
                                          {isCustom && canEditRBAC && (
                                            <button
                                              type="button"
                                              disabled={rbacSaving}
                                              onClick={() => void handleDeleteCustomRole(role)}
                                              title={`Hapus role ${formatRoleLabel(role)}`}
                                              className="p-0.5 rounded text-[#98A2B3] hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                            >
                                              <Trash2 className="w-3.5 h-3.5" />
                                            </button>
                                          )}
                                        </div>
                                        <span className="text-[10px] font-medium text-[#667085]">
                                          {(rbacMatrix[role] || []).length}/{rbacDefinitions.length} izin
                                        </span>
                                      </div>
                                    </th>
                                  );
                                })}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#EAECF0] text-sm">
                              {rbacDefinitions.map((def) => (
                                <tr key={def.key} className="hover:bg-[#F9FAFB]/60 transition-colors">
                                  <td className="py-4 px-5">
                                    <div className="font-semibold text-[#101828]">{def.label}</div>
                                    <div className="text-xs text-[#667085] mt-0.5">
                                      {def.description}
                                    </div>
                                    <code className="inline-block mt-1 text-[11px] font-mono text-[#475467] bg-[#F2F4F7] px-1.5 py-0.5 rounded">
                                      {def.key}
                                    </code>
                                  </td>
                                  {rbacRoles.map((role) => {
                                    const enabled =
                                      role === 'super_admin' ||
                                      (rbacMatrix[role] || []).includes(def.key);
                                    const locked = role === 'super_admin' || !canEditRBAC;
                                    return (
                                      <td key={role} className="py-4 px-4 text-center">
                                        <button
                                          type="button"
                                          role="switch"
                                          aria-checked={enabled}
                                          aria-label={`${formatRoleLabel(role)}: ${def.label}`}
                                          disabled={locked}
                                          onClick={() =>
                                            handleToggleRBACPermission(role, def.key)
                                          }
                                          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${enabled ? 'bg-[#101828]' : 'bg-[#D0D5DD]'
                                            } ${locked
                                              ? 'opacity-65 cursor-not-allowed'
                                              : 'cursor-pointer'
                                            }`}
                                        >
                                          <span
                                            className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${enabled ? 'translate-x-6' : 'translate-x-1'
                                              }`}
                                          />
                                        </button>
                                      </td>
                                    );
                                  })}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>

                      {/* Mobile Cards */}
                      <div className="md:hidden space-y-4">
                        {rbacRoles.map((role) => {
                          const isCustom = !(BUILTIN_ROLES as readonly string[]).includes(role);
                          return (
                            <div
                              key={role}
                              className="bg-white rounded-2xl border border-[#EAECF0] overflow-hidden"
                            >
                              <div className="px-4 py-3.5 border-b border-[#EAECF0] bg-[#F9FAFB] flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="text-sm font-bold text-[#101828] truncate">
                                    {formatRoleLabel(role)}
                                  </span>
                                  {isCustom && canEditRBAC && (
                                    <button
                                      type="button"
                                      disabled={rbacSaving}
                                      onClick={() => void handleDeleteCustomRole(role)}
                                      title={`Hapus role ${formatRoleLabel(role)}`}
                                      className="p-1 rounded-lg text-[#98A2B3] hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                                <span className="text-xs font-semibold text-[#475467] shrink-0">
                                  {(rbacMatrix[role] || []).length}/{rbacDefinitions.length} aktif
                                </span>
                              </div>
                              <div className="divide-y divide-[#EAECF0]">
                                {rbacDefinitions.map((def) => {
                                  const enabled =
                                    role === 'super_admin' ||
                                    (rbacMatrix[role] || []).includes(def.key);
                                  const locked = role === 'super_admin' || !canEditRBAC;
                                  return (
                                    <div
                                      key={def.key}
                                      className="px-4 py-3 flex items-center justify-between gap-3"
                                    >
                                      <div className="min-w-0">
                                        <div className="text-xs font-semibold text-[#101828]">
                                          {def.label}
                                        </div>
                                        <div className="text-[11px] text-[#667085] mt-0.5">
                                          {def.description}
                                        </div>
                                      </div>
                                      <button
                                        type="button"
                                        role="switch"
                                        aria-checked={enabled}
                                        aria-label={`${formatRoleLabel(role)}: ${def.label}`}
                                        disabled={locked}
                                        onClick={() => handleToggleRBACPermission(role, def.key)}
                                        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${enabled ? 'bg-[#101828]' : 'bg-[#D0D5DD]'
                                          } ${locked ? 'opacity-65 cursor-not-allowed' : 'cursor-pointer'
                                          }`}
                                      >
                                        <span
                                          className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${enabled ? 'translate-x-6' : 'translate-x-1'
                                            }`}
                                        />
                                      </button>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* MODAL: TAMBAH / EDIT AKUN */}
      {userModalOpen && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-4 bg-slate-900/50 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-md w-full p-5 sm:p-7 shadow-2xl border border-[#EAECF0] my-4 sm:my-8">
            <div className="flex items-center justify-between pb-3.5 border-b border-[#EAECF0] mb-4">
              <h3 className="text-lg font-bold text-[#101828]">
                {editingUser ? 'Edit Akun Pengguna' : 'Tambah Akun Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setUserModalOpen(false)}
                className="p-2 rounded-lg text-[#667085] hover:text-[#101828] hover:bg-[#F9FAFB] cursor-pointer"
                aria-label="Tutup modal akun"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {userFormError && (
              <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{userFormError}</span>
              </div>
            )}

            {editingUser && (
              <div className="mb-4 p-3.5 rounded-xl border border-[#EAECF0] bg-[#F9FAFB] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={
                        editingUser.avatar ||
                        'https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=200&auto=format&fit=crop'
                      }
                      alt={editingUser.name}
                      className="w-9 h-9 rounded-full object-cover ring-1 ring-black/5 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#101828] flex items-center gap-1 min-w-0">
                        <span className="truncate">{editingUser.name}</span>
                        <VerifiedAuthorBadge verified={editingUser.verified} size="sm" tooltipAlign="left" />
                      </div>
                      <div className="text-[11px] text-[#667085] truncate">
                        @{editingUser.username || editingUser.id}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setUserModalOpen(false);
                      onNavigate(`/u/${encodeURIComponent(editingUser.username || editingUser.id)}`);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#D0D5DD] bg-white hover:bg-[#F2F4F7] text-[11px] font-semibold text-[#101828] shrink-0 cursor-pointer"
                  >
                    <ExternalLink className="w-3 h-3 text-[var(--brand-accent)]" />
                    <span>Profil Publik</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 pt-2 border-t border-[#EAECF0] text-[11px]">
                  <div>
                    <span className="text-[#667085]">Domisili:</span>{' '}
                    <span className="font-medium text-[#101828]">
                      {editingUser.location || '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#667085]">Login:</span>{' '}
                    <span className="font-medium text-[#101828]">
                      {editingUser.hasPassword === false ? 'Google / SSO' : 'Password'}
                    </span>
                  </div>
                  <div className="truncate">
                    <span className="text-[#667085]">Website:</span>{' '}
                    {editingUser.website ? (
                      <a
                        href={editingUser.website}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-medium text-[var(--brand-accent)] hover:underline"
                      >
                        {editingUser.website.replace(/^https?:\/\//, '')}
                      </a>
                    ) : (
                      <span className="font-medium text-[#101828]">—</span>
                    )}
                  </div>
                  <div>
                    <span className="text-[#667085]">Login terakhir:</span>{' '}
                    <span className="font-medium text-[#101828]">
                      {editingUser.lastLoginAt
                        ? new Date(editingUser.lastLoginAt).toLocaleDateString('id-ID', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })
                        : '—'}
                    </span>
                  </div>
                </div>

                {editingUser.bio && (
                  <p className="text-[11px] text-[#475467] pt-1.5 border-t border-[#EAECF0] line-clamp-2">
                    {editingUser.bio}
                  </p>
                )}
              </div>
            )}

            <form onSubmit={handleSaveUser} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#344054] mb-1">
                  Nama Lengkap
                </label>
                <input
                  type="text"
                  required
                  value={userForm.name}
                  onChange={(e) => setUserForm((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder="Nama pengguna"
                  className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#344054] mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={userForm.email}
                  onChange={(e) => setUserForm((prev) => ({ ...prev, email: e.target.value }))}
                  placeholder="nama@domain.com"
                  className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#344054] mb-1">Role</label>
                  <CustomSelect
                    value={userForm.role}
                    disabled={editingUser?.id === currentUser.id}
                    onChange={(val) =>
                      setUserForm((prev) => ({ ...prev, role: val as User['role'] }))
                    }
                    ariaLabel="Role"
                    className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm border border-[#D0D5DD] rounded-xl outline-none bg-white disabled:opacity-60"
                    options={rbacRoles.map((r) => {
                      const hasRbacPerm = (rbacMatrix?.[r] || []).includes('rbac:manage');
                      const isRestricted =
                        currentUser.role !== 'super_admin' &&
                        (r === 'super_admin' ||
                          (r === 'admin' && editingUser?.id !== currentUser.id) ||
                          hasRbacPerm);
                      return {
                        value: r,
                        label: formatRoleLabel(r),
                        disabled: isRestricted,
                      };
                    })}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#344054] mb-1">Status</label>
                  <CustomSelect
                    value={userForm.status}
                    disabled={editingUser?.id === currentUser.id}
                    onChange={(val) =>
                      setUserForm((prev) => ({
                        ...prev,
                        status: val as User['status'],
                      }))
                    }
                    ariaLabel="Status"
                    className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm border border-[#D0D5DD] rounded-xl outline-none bg-white disabled:opacity-60"
                    options={[
                      { value: 'active', label: 'Active' },
                      { value: 'suspended', label: 'Suspended' },
                    ]}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#344054] mb-1">
                  Paket Langganan (Akses Series Berbayar)
                </label>
                <CustomSelect
                  value={userForm.subscriptionTier}
                  onChange={(val) =>
                    setUserForm((prev) => ({
                      ...prev,
                      subscriptionTier: val as 'free' | 'premium',
                    }))
                  }
                  ariaLabel="Paket Langganan"
                  className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm border border-[#D0D5DD] rounded-xl outline-none bg-white"
                  options={[
                    { value: 'free', label: 'Free (Hanya Part Gratis)' },
                    { value: 'premium', label: '✨ Premium (Buka Semua Part Berbayar)' },
                  ]}
                />
              </div>

              {editingUser && (
                <div className="flex items-center justify-between gap-3 p-3 rounded-xl border border-[#EAECF0] bg-[#F9FAFB]">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#101828] flex items-center gap-1.5">
                      <span>Centang Biru (Penulis Terpercaya)</span>
                      <VerifiedAuthorBadge verified={userForm.verified} size="sm" />
                    </div>
                    <p className="text-[11px] text-[#667085] mt-0.5">
                      Tampilkan lencana centang biru di belakang nama akun ini.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={userForm.verified}
                    onClick={() =>
                      setUserForm((prev) => ({ ...prev, verified: !prev.verified }))
                    }
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                      userForm.verified ? 'bg-sky-500' : 'bg-[#D0D5DD]'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                        userForm.verified ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#344054] mb-1">
                  {editingUser ? 'Password Baru (kosongkan jika tidak diubah)' : 'Password'}
                </label>
                <input
                  type="password"
                  required={!editingUser}
                  minLength={editingUser ? 0 : 6}
                  value={userForm.password}
                  onChange={(e) => setUserForm((prev) => ({ ...prev, password: e.target.value }))}
                  placeholder={editingUser ? '••••••••' : 'Minimal 6 karakter'}
                  className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
                />
              </div>

              <div className="pt-3 flex flex-col-reverse sm:flex-row justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setUserModalOpen(false)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-[#D0D5DD] text-sm font-semibold text-[#344054] hover:bg-gray-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={userSubmitting}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                >
                  {userSubmitting ? 'Menyimpan...' : editingUser ? 'Simpan Perubahan' : 'Buat Akun'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Hapus (Kategori / Artikel / Akun / Subscriber) */}
      {(() => {
        if (confirmDeleteCategoryId) {
          const target = categories.find((c) => c.id === confirmDeleteCategoryId);
          if (!target) return null;
          const otherCats = categories.filter((c) => c.id !== target.id);
          return (
            <DeleteConfirmModal
              isOpen
              title={`Hapus Kategori "${target.name}"?`}
              description={
                <div className="space-y-3">
                  <p>
                    Kategori <span className="font-mono text-[#101828]">/{target.slug}</span> ({target.count} artikel) akan dihapus.
                  </p>
                  {target.count > 0 && otherCats.length > 0 && (
                    <div>
                      <label className="block text-xs font-semibold text-[#344054] mb-1">
                        Pindahkan artikel ke kategori pengganti:
                      </label>
                      <CustomSelect
                        value={replacementCategoryId}
                        onChange={setReplacementCategoryId}
                        ariaLabel="Kategori pengganti"
                        className="w-full px-3 py-2 text-xs border border-[#D0D5DD] rounded-lg bg-white"
                        options={[
                          { value: '', label: '-- Jangan pindahkan --' },
                          ...otherCats.map((c) => ({ value: c.id, label: c.name })),
                        ]}
                      />
                    </div>
                  )}
                </div>
              }
              loading={deletingCategory}
              onCancel={() => {
                setConfirmDeleteCategoryId(null);
                setReplacementCategoryId('');
              }}
              onConfirm={() => handleDeleteCategory(target.id)}
            />
          );
        }
        if (confirmDeleteSeriesGroup) {
          return (
            <DeleteConfirmModal
              isOpen
              title={`Hapus Series "${confirmDeleteSeriesGroup.seriesTitle}"?`}
              description={
                <>
                  Seluruh <strong className="text-[#101828]">{confirmDeleteSeriesGroup.parts.length} chapter</strong> dalam series ini akan dihapus permanen dan tidak bisa dikembalikan.
                </>
              }
              onCancel={() => setConfirmDeleteSeriesGroup(null)}
              onConfirm={() => handleDeleteSeries(confirmDeleteSeriesGroup)}
            />
          );
        }
        if (confirmClearRejectedOpen) {
          return (
            <DeleteConfirmModal
              isOpen
              title={`Bersihkan ${rejectedArticlesCount} Artikel Ditolak?`}
              description={
                <>
                  Seluruh artikel berstatus <strong className="text-rose-700">Ditolak</strong> ({rejectedArticlesCount} artikel) akan dihapus permanen agar daftar moderasi kembali bersih.
                </>
              }
              loading={clearingRejected}
              onCancel={() => setConfirmClearRejectedOpen(false)}
              onConfirm={handleClearRejectedArticles}
            />
          );
        }
        if (confirmDeleteArticleId) {
          const target = articles.find((a) => a.id === confirmDeleteArticleId);
          if (!target) return null;
          return (
            <DeleteConfirmModal
              isOpen
              title="Hapus Artikel Ini?"
              description={
                <>
                  Artikel <strong className="text-[#101828]">"{target.title}"</strong> akan dihapus permanen dan tidak bisa dikembalikan.
                </>
              }
              onCancel={() => setConfirmDeleteArticleId(null)}
              onConfirm={() => handleDeleteArticle(target.id)}
            />
          );
        }
        if (confirmDeleteUserId) {
          const target = users.find((u) => u.id === confirmDeleteUserId);
          if (!target) return null;
          return (
            <DeleteConfirmModal
              isOpen
              title={`Hapus Akun "${target.name}"?`}
              description={
                <>
                  Akun <span className="font-mono text-[#101828]">{target.email}</span> akan dihapus permanen dari sistem.
                </>
              }
              onCancel={() => setConfirmDeleteUserId(null)}
              onConfirm={() => handleDeleteUser(target.id)}
            />
          );
        }
        if (confirmDeleteSubId) {
          const target = subscribers.find((s) => s.id === confirmDeleteSubId);
          if (!target) return null;
          return (
            <DeleteConfirmModal
              isOpen
              title="Hapus Subscriber?"
              description={
                <>
                  Email <span className="font-mono text-[#101828]">{target.email}</span> akan dihapus dari daftar newsletter.
                </>
              }
              onCancel={() => setConfirmDeleteSubId(null)}
              onConfirm={() => handleDeleteSubscriber(target.id)}
            />
          );
        }
        return null;
      })()}

      <AdminSettingsModal
        isOpen={paywallModalOpen}
        token={token}
        initialSettings={paywallSettings}
        onClose={() => setPaywallModalOpen(false)}
        onSaved={(saved) => {
          setPaywallSettings(saved);
          showToast('Pengaturan batas baca gratis (Paywall) berhasil disimpan.');
          setPaywallModalOpen(false);
          onPaywallSettingsChanged?.();
        }}
      />

      <AdReportModal
        isOpen={sponsorReportToken !== null}
        initialToken={sponsorReportToken ?? undefined}
        onClose={() => setSponsorReportToken(null)}
      />

      {rejectingArticleId && (() => {
        const target = articles.find((a) => a.id === rejectingArticleId);
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#101828]/50 backdrop-blur-2xs">
            <div className="w-full max-w-md rounded-2xl bg-white border border-[#EAECF0] shadow-xl p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-[#101828]">Alasan Penolakan Artikel</h3>
                  {target && (
                    <p className="text-xs text-[#667085] mt-0.5 truncate">
                      {target.title}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setRejectingArticleId(null);
                    setRejectNote('');
                  }}
                  className="p-1.5 rounded-lg text-[#667085] hover:text-[#101828] hover:bg-[#F9FAFB] cursor-pointer"
                  aria-label="Tutup modal penolakan"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2">
                <p className="text-[11px] font-semibold text-[#344054]">Pilih alasan cepat:</p>
                <div className="flex flex-wrap gap-1.5">
                  {REJECT_REASON_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setRejectNote(preset)}
                      className={`px-2.5 py-1 rounded-full border text-[11px] font-medium cursor-pointer transition-colors ${
                        rejectNote === preset
                          ? 'bg-rose-600 text-white border-rose-600'
                          : 'bg-rose-50/60 border-rose-200 hover:border-rose-400 text-rose-800'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#344054] mb-1">
                  Catatan untuk Penulis (Wajib)
                </label>
                <textarea
                  rows={3}
                  value={rejectNote}
                  onChange={(e) => setRejectNote(e.target.value)}
                  placeholder="Tulis alasan penolakan agar penulis tahu bagian yang perlu diperbaiki..."
                  className="w-full px-3 py-2 text-xs bg-white border border-[#D0D5DD] rounded-xl outline-none focus:border-rose-500 resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#EAECF0]">
                <button
                  type="button"
                  onClick={() => {
                    setRejectingArticleId(null);
                    setRejectNote('');
                  }}
                  className="min-h-[40px] px-4 py-2 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#344054] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={!rejectNote.trim()}
                  onClick={() => handleReviewArticle(rejectingArticleId, 'rejected', rejectNote)}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                >
                  Konfirmasi Tolak
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
