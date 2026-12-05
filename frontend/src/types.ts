export interface Author {
  name: string;
  role: string;
  avatar: string;
  coverImage: string;
  bio: string;
  verified?: boolean;
}

export interface PostSEO {
  focusKeyphrase?: string;
  seoTitle?: string;
  metaDescription?: string;
  canonicalUrl?: string;
  noIndex?: boolean;
  schemaType?: 'BlogPosting' | 'Article' | string;
  ogTitle?: string;
  ogDescription?: string;
  ogImage?: string;
  seoStatus?: 'good' | 'ok' | 'problem' | 'unrated';
  readabilityStatus?: 'good' | 'ok' | 'problem' | 'unrated';
  seoIssues?: string[];
  readabilityIssues?: string[];
}

export interface TagItem {
  id: string;
  name: string;
  slug: string;
  description?: string;
  count: number;
}

export interface MediaAsset {
  id: string;
  url: string;
  title: string;
  altText: string;
  caption?: string;
  width?: number;
  height?: number;
  sizeBytes?: number;
  uploadedBy?: string;
  createdAt: string;
}

export interface PostRevision {
  id: string;
  articleId: string;
  version: number;
  title: string;
  summary: string;
  content: string;
  editorName: string;
  createdAt: string;
}

export interface Article {
  id: string;
  title: string;
  slug: string;
  summary: string;
  content: string;
  category: string;
  author: Author;
  coverImage: string;
  coverAlt?: string;
  coverCaption?: string;
  productVideoUrl?: string;
  readTime: string;
  views: number;
  likes?: number;
  likedByMe?: boolean;
  keyPoints?: string[];
  tags: string[];
  featured?: boolean;
  status?: 'published' | 'pending' | 'rejected' | 'draft' | 'scheduled' | 'trash';
  submittedBy?: string;
  reviewNote?: string;
  isLocked?: boolean;
  lockedReason?: string;
  seriesSlug?: string;
  seriesTitle?: string;
  seriesOrder?: number;
  isPaid?: boolean;
  publishedAt: string;
  updatedAt?: string;
  scheduledAt?: string;
  version?: number;
  seo?: PostSEO;
}

export interface SeriesPartSummary {
  id: string;
  title: string;
  slug: string;
  seriesOrder: number;
  isPaid: boolean;
  readTime: string;
  views: number;
  publishedAt: string;
}

export interface AdminSeriesGroup {
  seriesSlug: string;
  seriesTitle: string;
  freeCount: number;
  paidCount: number;
  parts: Article[];
}

export interface PaywallSettings {
  enabled: boolean;
  freeLimit: number;
  videoFolderEnabled?: boolean;
  videoMaxSizeMB?: number;
}

export interface SponsorAd {
  id: string;
  sponsorName: string;
  picName: string;
  email: string;
  whatsapp: string;
  title: string;
  description: string;
  imageUrl: string;
  targetUrl: string;
  placement: 'in-article' | 'sidebar' | 'all' | string;
  packageName: string;
  price: number;
  weight: number;
  maxImpressions: number;
  impressions: number;
  clicks: number;
  status: 'pending' | 'active' | 'completed' | 'rejected';
  paymentStatus: 'unpaid' | 'paid' | 'failed';
  orderId: string;
  snapToken: string;
  secretToken: string;
  submittedBy?: string;
  startDate: string;
  endDate?: string;
  createdAt: string;
}

export interface MidtransSettings {
  midtransMerchantId: string;
  midtransClientKey: string;
  midtransServerKey: string;
  midtransIsProduction: boolean;
  adRotationMode: AdRotationMode;
}

export interface SponsorAdReport {
  ad: SponsorAd;
  ctr: number;
  remainingQuota: number;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  parentId?: string;
  count: number;
}

export const BUILTIN_ROLES = ['super_admin', 'admin', 'penulis', 'pembaca'] as const;

export type UserRole = (typeof BUILTIN_ROLES)[number] | (string & {});

export const ROLE_LABELS: Record<string, string> = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  penulis: 'Penulis',
  pembaca: 'Pembaca',
};

export function formatRoleLabel(role?: string | null): string {
  const key = (role || '').trim();
  if (!key) return 'Pembaca';
  if (ROLE_LABELS[key]) return ROLE_LABELS[key];
  return key
    .split(/[_\-\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function isAdminRole(role?: string | null): boolean {
  return role === 'admin' || role === 'super_admin';
}

const ADMIN_PANEL_PERMISSIONS = [
  'articles:manage',
  'categories:manage',
  'subscribers:manage',
  'users:manage',
  'ads:manage',
  'settings:manage',
  'rbac:manage',
] as const;

export function hasAdminPanelAccess(user: User | null | undefined): boolean {
  if (!user) return false;
  if (isAdminRole(user.role)) return true;
  if (!Array.isArray(user.permissions)) return false;
  return ADMIN_PANEL_PERMISSIONS.some((perm) => user.permissions!.includes(perm));
}

export function getRoleHomePath(role?: string | null): string {
  switch (role) {
    case 'super_admin':
      return '/super-admin';
    case 'admin':
      return '/admin';
    case 'penulis':
    case 'pembaca':
      return '/dashboard';
    default:
      return '/';
  }
}

export function getUserHomePath(user: User | null | undefined): string {
  if (!user) return '/';
  if (user.role === 'super_admin') return '/super-admin';
  if (hasAdminPanelAccess(user)) return '/admin';
  return '/dashboard';
}

export function hasPermission(user: User | null | undefined, permission: string): boolean {
  if (!user) return false;
  if (user.role === 'super_admin') return true;
  if (Array.isArray(user.permissions)) {
    return user.permissions.includes(permission);
  }
  return false;
}

export interface PermissionDefinition {
  key: string;
  label: string;
  description: string;
}

export type RolePermissionsMap = Record<UserRole, string[]>;

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  status: 'active' | 'suspended';
  subscriptionTier?: 'free' | 'premium';
  subscriptionExpiresAt?: string;
  avatar: string;
  coverImage?: string;
  username?: string;
  bio?: string;
  location?: string;
  website?: string;
  verified?: boolean;
  hasPassword?: boolean;
  createdAt: string;
  lastLoginAt?: string;
  permissions?: string[];
}

export interface PublicProfileData {
  id: string;
  name: string;
  username: string;
  role: UserRole | string;
  avatar: string;
  coverImage: string;
  bio: string;
  location: string;
  website: string;
  verified?: boolean;
  createdAt: string;
  followersCount: number;
  followingCount: number;
  totalArticles: number;
  totalLikes: number;
  totalViews: number;
  isFollowing: boolean;
  isSelf: boolean;
  followable: boolean;
}

export interface FollowUserSummary {
  id: string;
  name: string;
  username: string;
  role: UserRole | string;
  avatar: string;
  coverImage: string;
  bio: string;
  location: string;
  isFollowing: boolean;
}

export interface MembershipPlan {
  id: string;
  name: string;
  price: number;
  durationDays: number; // 0 = lifetime
  description: string;
  badge?: string;
  popular?: boolean;
  enabled: boolean;
}

export interface MembershipOrder {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  planId: string;
  planName: string;
  durationDays: number;
  amount: number;
  paymentStatus: 'unpaid' | 'paid' | 'failed';
  orderId: string;
  snapToken: string;
  paidAt?: string;
  expiresAt?: string;
  createdAt: string;
}

export interface Subscriber {
  id: string;
  email: string;
  source: string;
  createdAt: string;
}

export interface AdminStats {
  totalArticles: number;
  pendingArticles?: number;
  totalViews: number;
  categories: number;
  totalUsers: number;
  activeUsers: number;
  totalSubscribers: number;
}

export type AdPlacement =
  | 'article_all'
  | 'landing_all'
  | 'popup_all'
  | 'landing_popup'
  | 'landing_top_leaderboard'
  | 'landing_below_hero'
  | 'landing_below_categories'
  | 'landing_between_grid'
  | 'landing_after_categories'
  | 'article_top'
  | 'article_middle'
  | 'article_bottom'
  | 'article_sidebar_top'
  | 'article_sidebar_middle'
  | 'article_sidebar_bottom'
  | 'bottom_sticky'
  | 'desktop_floating_corner'
  | 'in-article'
  | 'sidebar';

export type AdRotationMode = 'random' | 'weighted' | 'capped' | 'smart_interest';

export type AdAlignment = 'left' | 'center' | 'right';
export type AdFrequency =
  | 'once_per_session'
  | 'once_per_day'
  | 'always'
  | `every_${number}_minutes`;

export function parseFrequencyMinutes(freq?: string): number | null {
  if (!freq) return null;
  const match = /^every_(\d+)_minutes$/.exec(freq);
  if (!match) return null;
  const mins = Number(match[1]);
  if (!Number.isFinite(mins) || mins < 1) return null;
  return Math.min(1440, Math.round(mins));
}

export interface AdPlacementStat {
  impressions: number;
  clicks: number;
  closes: number;
}

export interface AdBanner {
  id: string;
  sponsorName?: string;
  title: string;
  description: string;
  imageUrl: string;
  mobileImageUrl?: string;
  targetUrl: string;
  openNewTab: boolean;
  openOnClose?: boolean;
  ctaText: string;
  placements: AdPlacement[];
  sizePreset: string;
  desktopWidth: string;
  desktopHeight: string;
  useCustomPosition?: boolean;
  canvasX?: number;
  canvasY?: number;
  aspectRatio?: 'free' | '1:1' | '16:9' | '4:3' | '9:16';
  popupBackdrop?: boolean;
  alignment: AdAlignment;
  objectFit: 'cover' | 'contain';
  frequency: AdFrequency;
  middleAfterParagraph: number;
  targetCategory: string;
  targetArticleSlugs?: string[];
  priority: number;
  weight?: number;
  maxImpressions?: number;
  isActive: boolean;
  impressions: number;
  clicks: number;
  closes: number;
  placementStats?: Record<string, AdPlacementStat>;
  startDate?: string;
  endDate?: string;
  createdAt: string;
  updatedAt: string;
}

export const AD_PLACEMENT_OPTIONS: Array<{
  key: AdPlacement;
  label: string;
  area: 'Landing' | 'Artikel' | 'Global Desktop';
  hint: string;
}> = [
  {
    key: 'landing_popup',
    label: 'Popup Awal Masuk Web (Hampir Full Layar)',
    area: 'Landing',
    hint: 'Menutupi sebagian besar layar saat pengunjung baru masuk web.',
  },
  {
    key: 'landing_top_leaderboard',
    label: 'Landing: Atas Halaman (Leaderboard)',
    area: 'Landing',
    hint: 'Banner lebar tepat di atas slider utama halaman depan (ala portal berita).',
  },
  {
    key: 'landing_below_hero',
    label: 'Landing: Di Bawah Banner Utama',
    area: 'Landing',
    hint: 'Muncul tepat di antara banner berita & navigasi kategori.',
  },
  {
    key: 'landing_below_categories',
    label: 'Landing: Di Bawah Navigasi Kategori',
    area: 'Landing',
    hint: 'Banner lebar tepat di bawah tab kategori & di atas kategori pertama.',
  },
  {
    key: 'landing_between_grid',
    label: 'Landing: Di Tengah Daftar Kategori / Grid',
    area: 'Landing',
    hint: 'Diselipkan di antara blok kategori atau tengah daftar artikel.',
  },
  {
    key: 'landing_after_categories',
    label: 'Landing: Setelah Kategori Terakhir',
    area: 'Landing',
    hint: 'Banner lebar tepat setelah blok kategori terakhir di halaman depan.',
  },
  {
    key: 'article_top',
    label: 'Artikel: Atas (Sebelum Paragraf 1)',
    area: 'Artikel',
    hint: 'Tampil di kolom artikel tepat di bawah gambar cover.',
  },
  {
    key: 'article_middle',
    label: 'Artikel: Tengah Isi Artikel',
    area: 'Artikel',
    hint: 'Disisipkan di tengah paragraf isi artikel.',
  },
  {
    key: 'article_bottom',
    label: 'Artikel: Bawah Isi Artikel',
    area: 'Artikel',
    hint: 'Tampil tepat setelah paragraf terakhir artikel selesai dibaca.',
  },
  {
    key: 'article_sidebar_top',
    label: 'Artikel: Sidebar Kanan Atas (Desktop)',
    area: 'Artikel',
    hint: 'Tampil di kolom kanan atas di atas tombol Share.',
  },
  {
    key: 'article_sidebar_middle',
    label: 'Artikel: Sidebar Kanan Tengah (Desktop)',
    area: 'Artikel',
    hint: 'Tampil di kolom kanan tengah di atas kartu Newsletter.',
  },
  {
    key: 'article_sidebar_bottom',
    label: 'Artikel: Sidebar Kanan Bawah Sticky (Desktop)',
    area: 'Artikel',
    hint: 'Tampil di bawah kartu Newsletter di kolom kanan desktop.',
  },
  {
    key: 'bottom_sticky',
    label: 'Sticky Bawah Layar (Ala Kompas)',
    area: 'Global Desktop',
    hint: 'Banner tipis horizontal yang menempel di tepi bawah layar saat membaca.',
  },
  {
    key: 'desktop_floating_corner',
    label: 'Pojok Kanan Bawah Melayang (Desktop)',
    area: 'Global Desktop',
    hint: 'Kartu promo mengambang di pojok kanan bawah layar desktop.',
  },
];

export const AD_SIZE_PRESETS: Array<{
  key: string;
  label: string;
  width: string;
  height: string;
  forPopup?: boolean;
}> = [
  { key: 'compact_landing', label: 'Pas Landing (920px × Auto)', width: '920px', height: 'auto', forPopup: true },
  { key: 'fullscreen_94', label: 'Hampir Penuh (94% × 88vh)', width: '94vw', height: '88vh', forPopup: true },
  { key: 'large_85', label: 'Popup Besar (88% × 82vh)', width: '88vw', height: '82vh', forPopup: true },
  { key: 'medium_70', label: 'Popup Sedang (72% × 70vh)', width: '72vw', height: '70vh', forPopup: true },
  { key: 'wide_banner', label: 'Banner Lebar (100% × 200px)', width: '100%', height: '200px' },
  { key: 'leaderboard', label: 'Leaderboard Lebar (100% × 120px)', width: '100%', height: '120px' },
  { key: 'large_card', label: 'Banner Tinggi (100% × 300px)', width: '100%', height: '300px' },
  { key: 'medium_box', label: 'Kotak Medium (340 × 260px)', width: '340px', height: '260px' },
  { key: 'sidebar_tall', label: 'Sidebar Vertikal (320 × 440px)', width: '320px', height: '440px' },
  { key: 'custom', label: 'Ukuran Custom (Atur Sendiri)', width: '100%', height: '220px' },
];

export interface HeroBannerSettings {
  maxSlides: number;
  sortBy: 'latest' | 'most_viewed';
  selectionMode: 'auto_category' | 'auto_all' | 'manual';
  selectedSlugs: string[];
}

export interface SponsorAdPackage {
  id: string;
  name: string;
  badge: string;
  price: number;
  weight: number;
  maxImpressions: number;
  placementLabel: string;
  defaultPlacement: 'all' | AdPlacement;
  features: string[];
  recommended?: boolean;
  enabled: boolean;
}

export interface RevenueShareSettings {
  enabled: boolean;
  creatorSharePct: number;
  minWithdraw: number;
  withdrawFee?: number;
  payoutStartDay?: number;
  payoutEndDay?: number;
  excludeAdminFromPool?: boolean;
}

export interface AuthorShareEntry {
  userId: string;
  userName: string;
  userEmail: string;
  validViews: number;
  sharePct: number;
  amount: number;
}

export interface MonthlySettlement {
  month: string;
  totalRevenue: number;
  creatorSharePct: number;
  creatorPool: number;
  platformShare: number;
  totalValidViews: number;
  entries: AuthorShareEntry[];
  finalizedAt: string;
  finalizedBy: string;
}

export interface CreatorPayout {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  amount: number;
  adminFee?: number;
  netAmount?: number;
  scheduledFor?: string;
  bankName: string;
  accountNo: string;
  accountName: string;
  status: 'pending' | 'paid' | 'rejected';
  note?: string;
  createdAt: string;
  processedAt?: string;
}

export interface RevenueShareMonthPreview {
  month: string;
  totalRevenue: number;
  creatorSharePct: number;
  creatorPool: number;
  platformShare: number;
  totalValidViews: number;
  isFinalized: boolean;
  entries: AuthorShareEntry[];
}

export interface CreatorRevenueSummary {
  settings: RevenueShareSettings;
  currentMonth: string;
  monthValidViews: number;
  monthPool: number;
  totalMonthViews: number;
  estimatedAmount: number;
  totalFinalized: number;
  totalWithdrawn: number;
  pendingWithdraw: number;
  availableBalance: number;
  payouts: CreatorPayout[];
}

export interface SiteCMSBrand {
  siteName: string;
  siteTagline: string;
  logoUrl: string;
  logoMode?: 'icon_text' | 'wide';
  faviconUrl: string;
  sidebarTitle: string;
  titleSuffix: string;
  copyrightText: string;
  accentColor?: string;
  accentHoverColor?: string;
}

export interface SiteCMSNavbar {
  homeLabel: string;
  categoryLabel: string;
  popularLabel: string;
  companyLabel: string;
  dashboardLabel: string;
  writeLabel: string;
  loginLabel: string;
  registerLabel: string;
}

export interface SiteCMSLanding {
  viewAllLabel: string;
  emptyTitle: string;
  emptySubtitle: string;
  emptyResetLabel: string;
  newsletterTitle: string;
  newsletterSubtitle: string;
  newsletterPlaceholder: string;
  newsletterButton: string;
}

export interface SiteCMSAuth {
  showcaseImageUrl: string;
  loginTitle: string;
  loginSubtitle: string;
  loginEmailPlaceholder: string;
  loginPasswordPlaceholder: string;
  registerTitle: string;
  registerSubtitle: string;
  registerNamePlaceholder: string;
  registerEmailPlaceholder: string;
  registerPasswordPlaceholder: string;
  termsNotice: string;
  privacyNotice: string;
  footerCopyright: string;
}

export interface SiteCMSFooter {
  description: string;
  ctaLabel: string;
  col1Title: string;
  col2Title: string;
  col3Title: string;
  col4Title: string;
  copyrightText: string;
  twitterUrl: string;
  githubUrl: string;
  linkedinUrl: string;
}

export interface CMSInfoPageSection {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
}

export interface CMSInfoPageData {
  slug: string;
  title: string;
  subtitle: string;
  categoryLabel: 'Perusahaan' | 'Kebijakan';
  sections: CMSInfoPageSection[];
}

export interface SiteCMSConfig {
  brand: SiteCMSBrand;
  navbar: SiteCMSNavbar;
  landing: SiteCMSLanding;
  auth: SiteCMSAuth;
  footer: SiteCMSFooter;
  infoPages: Record<string, CMSInfoPageData>;
}

export interface ArticleComment {
  id: string;
  articleId: string;
  slug: string;
  parentId?: string;
  userId: string;
  userName: string;
  userAvatar?: string;
  userRole?: string;
  isAuthor?: boolean;
  content: string;
  createdAt: string;
}

export interface Reel {
  id: string;
  title: string;
  caption: string;
  videoUrl: string;
  thumbnailUrl?: string;
  category: string;
  hashtags?: string[];
  tags?: string[];
  articleSlug?: string;
  authorId: string;
  authorName: string;
  authorUsername?: string;
  authorAvatar: string;
  authorVerified?: boolean;
  isFollowing?: boolean;
  status: 'published' | 'pending' | 'rejected';
  reviewNote?: string;
  views: number;
  likes: number;
  likedByMe?: boolean;
  savedByMe?: boolean;
  commentsCount: number;
  createdAt: string;
}

export interface ReelComment {
  id: string;
  reelId: string;
  parentId?: string;
  userId: string;
  userName: string;
  userAvatar: string;
  userVerified?: boolean;
  content: string;
  likes?: number;
  likedByMe?: boolean;
  createdAt: string;
}

export interface UserNotification {
  id: string;
  userId: string;
  type: string;
  title: string;
  message: string;
  link?: string;
  isRead: boolean;
  createdAt: string;
}

export interface TrafficDayPoint {
  date: string;
  views: number;
  adImpressions: number;
  adClicks: number;
}

export interface TrafficAnalyticsSummary {
  days: number;
  totalViewsAll: number;
  views: number;
  prevViews: number;
  adImpressions: number;
  prevImpressions: number;
  adClicks: number;
  prevClicks: number;
  series: TrafficDayPoint[];
  prevSeries: TrafficDayPoint[];
}

export type AdMaterialStatus = 'draft' | 'pending_review' | 'needs_revision' | 'approved' | 'rejected';
export type AdPaymentStatus = 'unpaid' | 'pending' | 'paid' | 'failed' | 'expired';
export type AdCampaignStatus = 'draft' | 'scheduled' | 'active' | 'paused' | 'completed' | 'under_delivered';

export interface AdCatalogSlot {
  id: string;
  name: string;
  placementKey: string;
  locationDesc: string;
  deviceScope: 'desktop_mobile' | 'mobile' | 'desktop' | string;
  width: number;
  height: number;
  priceMultiplierPct: number;
  maxActiveCampaigns: number;
  specVersion: number;
  enabled: boolean;
  sortOrder: number;
}

export interface AdCatalogPackage {
  id: string;
  name: string;
  targetImpressions: number;
  basePrice: number;
  durationDays: number;
  enabled: boolean;
  sortOrder: number;
}

export interface AdCatalogResponse {
  slots: AdCatalogSlot[];
  packages: AdCatalogPackage[];
  maxFileBytes: number;
  allowedTypes: string[];
}

export interface AdMaterialVersion {
  id: string;
  campaignId: string;
  version: number;
  imageUrl: string;
  contentType: string;
  width: number;
  height: number;
  sizeBytes: number;
  targetUrl: string;
  status: string;
  reviewNote: string;
  reviewedBy?: string;
  reviewedByName?: string;
  reviewedAt?: string;
  createdAt: string;
}

export interface AdCampaign {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  campaignName: string;
  slotId: string;
  slotName: string;
  placementKey: string;
  slotWidth: number;
  slotHeight: number;
  specVersion: number;
  packageId: string;
  packageName: string;
  targetImpressions: number;
  durationDays: number;
  lockedPrice: number;
  targetUrl: string;
  activeMaterialId: string;
  activeImageUrl: string;
  materialVersion: number;
  materialStatus: AdMaterialStatus;
  paymentStatus: AdPaymentStatus;
  campaignStatus: AdCampaignStatus;
  reviewNote: string;
  reviewedBy?: string;
  reviewedAt?: string;
  orderId?: string;
  snapToken?: string;
  paidAt?: string;
  paymentExpiresAt?: string;
  scheduleStart?: string;
  scheduleEnd?: string;
  extendedOnce: boolean;
  validImpressions: number;
  validClicks: number;
  pauseReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdAuditLog {
  id: string;
  campaignId: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  action: string;
  note: string;
  createdAt: string;
}

export interface AdReservation {
  id: string;
  campaignId: string;
  slotId: string;
  orderId: string;
  status: 'held' | 'confirmed' | 'released' | 'expired' | string;
  startAt: string;
  endAt: string;
  expiresAt?: string;
  createdAt: string;
}

export interface AdCampaignDetail {
  campaign: AdCampaign;
  materials: AdMaterialVersion[];
  auditLogs?: AdAuditLog[];
}

export interface AdServedCampaign {
  campaignId: string;
  campaignName: string;
  slotId: string;
  placementKey: string;
  width: number;
  height: number;
  imageUrl: string;
  targetUrl: string;
  impressionToken: string;
}
