import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Save,
  RotateCcw,
  Monitor,
  Smartphone,
  Upload,
  Plus,
  Trash2,
  Eye,
  Maximize2,
  X,
  PanelLeft,
} from 'lucide-react';
import type {
  Article,
  Category,
  CMSInfoPageSection,
  HeroBannerSettings,
  SiteCMSConfig,
} from '../types';
import { DEFAULT_SITE_CMS, SiteCMSProvider } from '../context/SiteCMSContext';
import { Navbar } from './Navbar';
import { HeroBannerSlider } from './HeroBannerSlider';
import { CategoryFilter } from './CategoryFilter';
import { ArticleCard } from './ArticleCard';
import { Footer } from './Footer';
import { LoginPage } from './LoginPage';
import { RegisterPage } from './RegisterPage';
import { InfoPage } from './InfoPage';

interface AdminCMSPanelProps {
  token: string;
  categories: string[];
  articles?: Article[];
  categoryObjects?: Category[];
  heroSettings?: HeroBannerSettings;
  onCMSUpdated?: (next: SiteCMSConfig) => void;
  onToast: (msg: string) => void;
}

type CMSSectionTab = 'brand' | 'navbar' | 'landing' | 'auth' | 'footer' | 'infoPages';

const SECTION_TABS: Array<{ id: CMSSectionTab; label: string }> = [
  { id: 'brand', label: '1. Brand & Favicon' },
  { id: 'navbar', label: '2. Navbar' },
  { id: 'landing', label: '3. Beranda' },
  { id: 'auth', label: '4. Auth (Login/Register)' },
  { id: 'footer', label: '5. Footer' },
  { id: 'infoPages', label: '6. Halaman Info' },
];

const INFO_SLUGS = [
  'tentang-kami',
  'redaksi',
  'kontak',
  'panduan-kontributor',
  'pedoman-media-siber',
  'kebijakan-privasi',
  'syarat-ketentuan',
  'disclaimer',
];

const DEFAULT_HERO: HeroBannerSettings = {
  maxSlides: 5,
  sortBy: 'latest',
  selectionMode: 'auto_category',
  selectedSlugs: [],
};

const inputCls =
  'w-full min-h-[38px] px-3 py-1.5 text-xs sm:text-sm bg-white border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]';
const labelCls = 'block text-xs font-semibold text-[#344054] mb-1';

export const AdminCMSPanel: React.FC<AdminCMSPanelProps> = ({
  token,
  categories,
  articles = [],
  categoryObjects = [],
  heroSettings = DEFAULT_HERO,
  onCMSUpdated,
  onToast,
}) => {
  const [activeTab, setActiveTab] = useState<CMSSectionTab>('brand');
  const [mobilePane, setMobilePane] = useState<'editor' | 'preview'>('editor');
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [fullscreenPreview, setFullscreenPreview] = useState(false);
  const [brandPreviewMode, setBrandPreviewMode] = useState<'home' | 'sidebar'>('home');
  const [authPreviewMode, setAuthPreviewMode] = useState<'login' | 'register'>('login');
  const [landingPreviewMode, setLandingPreviewMode] = useState<'full' | 'empty' | 'newsletter'>('full');
  const [selectedInfoSlug, setSelectedInfoSlug] = useState<string>('tentang-kami');
  const [draft, setDraft] = useState<SiteCMSConfig>(DEFAULT_SITE_CMS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [uploadingField, setUploadingField] = useState<string | null>(null);

  const previewWrapperRef = useRef<HTMLDivElement>(null);
  const previewInnerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(720);
  const [contentHeight, setContentHeight] = useState(900);

  useEffect(() => {
    if (!token) return;
    setLoading(true);
    fetch('/api/admin/cms', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((json) => {
        if (json?.data) setDraft(json.data);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [token]);

  // Measure preview wrapper width for true 1:1 desktop scaling
  useEffect(() => {
    const el = previewWrapperRef.current;
    if (!el) return;
    const update = () => {
      if (el.clientWidth > 0) setContainerWidth(el.clientWidth);
    };
    const raf = window.requestAnimationFrame(update);
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => {
      window.cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [mobilePane, previewViewport, activeTab]);

  // Measure scaled inner content height so wrapper doesn't clip or leave huge gaps
  useEffect(() => {
    const inner = previewInnerRef.current;
    if (!inner) return;
    const updateHeight = () => {
      if (inner.scrollHeight > 0) setContentHeight(inner.scrollHeight);
    };
    const raf = window.requestAnimationFrame(updateHeight);
    const ro = new ResizeObserver(updateHeight);
    ro.observe(inner);
    return () => {
      window.cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [activeTab, mobilePane, previewViewport, brandPreviewMode, authPreviewMode, landingPreviewMode, selectedInfoSlug, draft]);

  const publishedArticles = useMemo(
    () => articles.filter((a) => !a.status || a.status === 'published').slice(0, 4),
    [articles]
  );

  const handleUploadAsset = async (
    field: 'logo' | 'favicon' | 'showcase',
    file: File | undefined
  ) => {
    if (!file) return;
    setUploadingField(field);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/uploads/image', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.data?.url) {
        throw new Error(json?.error || 'Gagal mengunggah gambar');
      }
      const url = json.data.url as string;
      if (field === 'logo') {
        setDraft((prev) => ({ ...prev, brand: { ...prev.brand, logoUrl: url } }));
      } else if (field === 'favicon') {
        setDraft((prev) => ({ ...prev, brand: { ...prev.brand, faviconUrl: url } }));
      } else {
        setDraft((prev) => ({ ...prev, auth: { ...prev.auth, showcaseImageUrl: url } }));
      }
      onToast('Gambar berhasil diunggah ke preview. Klik Simpan ke Database untuk menerapkan.');
    } catch (err: unknown) {
      onToast(err instanceof Error ? err.message : 'Gagal upload gambar');
    } finally {
      setUploadingField(null);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/admin/cms', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(draft),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.data) {
        throw new Error(json?.error || 'Gagal menyimpan CMS');
      }
      setDraft(json.data);
      onCMSUpdated?.(json.data);
      onToast('Pengaturan CMS berhasil disimpan ke database dan langsung aktif 1:1!');
    } catch (err: unknown) {
      onToast(err instanceof Error ? err.message : 'Gagal menyimpan CMS');
    } finally {
      setSaving(false);
    }
  };

  const handleResetSection = async () => {
    setResetting(true);
    try {
      const res = await fetch('/api/admin/cms/reset', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ section: activeTab }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.data) {
        throw new Error(json?.error || 'Gagal mereset tab CMS');
      }
      setDraft(json.data);
      onCMSUpdated?.(json.data);
      onToast('Bagian ini dikembalikan ke pengaturan default.');
    } catch (err: unknown) {
      onToast(err instanceof Error ? err.message : 'Gagal reset CMS');
    } finally {
      setResetting(false);
    }
  };

  const activeInfoPage =
    draft.infoPages?.[selectedInfoSlug] || DEFAULT_SITE_CMS.infoPages[selectedInfoSlug];

  const updateActiveInfoPage = (
    updater: (cur: typeof activeInfoPage) => typeof activeInfoPage
  ) => {
    setDraft((prev) => ({
      ...prev,
      infoPages: {
        ...prev.infoPages,
        [selectedInfoSlug]: updater(
          prev.infoPages?.[selectedInfoSlug] || DEFAULT_SITE_CMS.infoPages[selectedInfoSlug]
        ),
      },
    }));
  };

  const noop = () => {};

  const desktopVirtualWidth = 1280;
  const desktopScale = Math.min(1, Math.max(0.22, (containerWidth - 18) / desktopVirtualWidth));

  const previewBrowserMeta = (() => {
    const suffix = draft.brand.titleSuffix || `— ${draft.brand.siteName}`;
    if (activeTab === 'auth') {
      return {
        title: `${authPreviewMode === 'login' ? 'Log In' : 'Register'} ${suffix}`,
        path: authPreviewMode === 'login' ? '/login' : '/register',
      };
    }
    if (activeTab === 'infoPages') {
      return {
        title: `${activeInfoPage?.title || 'Halaman'} ${suffix}`,
        path: `/halaman/${selectedInfoSlug}`,
      };
    }
    return {
      title: `${draft.brand.siteName} — ${draft.brand.siteTagline}`,
      path: '/',
    };
  })();

  const renderRealPagePreview = () => (
    <SiteCMSProvider value={draft}>
      <div className="bg-[#FDFBF7] text-[#101828] min-h-[600px] flex flex-col">
        {activeTab === 'auth' ? (
          authPreviewMode === 'login' ? (
            <LoginPage onNavigate={noop} onLoginSuccess={noop} isPreview />
          ) : (
            <RegisterPage onNavigate={noop} onRegisterSuccess={noop} isPreview />
          )
        ) : (
          <>
            <Navbar
              activeKey={activeTab === 'infoPages' ? 'page' : 'home'}
              categories={categories}
              currentUser={null}
              onLogout={noop}
              onSearch={noop}
              onOpenCreate={noop}
              onSelectCategory={noop}
              onSelectPopular={noop}
              onGoHome={noop}
              searchQuery=""
              onNavigate={noop}
              isPreview
            />

            {activeTab === 'brand' && brandPreviewMode === 'sidebar' && (
              <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 flex-1">
                <div className="max-w-xs bg-white rounded-2xl border border-[#EAECF0] shadow-sm overflow-hidden">
                  <div className="h-[68px] px-4 border-b border-[#EAECF0] flex items-center gap-2.5">
                    <img
                      src={draft.brand.logoUrl || '/polindra.png'}
                      alt={draft.brand.siteName}
                      className="w-8 h-8 object-contain shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#101828] truncate">
                        {draft.brand.sidebarTitle}
                      </div>
                      <div className="text-[11px] text-[#667085] truncate">
                        Panel Super Admin / Dashboard
                      </div>
                    </div>
                  </div>
                  <div className="p-3 space-y-1 text-xs font-semibold text-[#475467]">
                    <div className="px-3 py-2 rounded-xl bg-[#101828] text-white">Ringkasan</div>
                    <div className="px-3 py-2 rounded-xl">Pendapatan</div>
                    <div className="px-3 py-2 rounded-xl">Manajemen Artikel</div>
                    <div className="px-3 py-2 rounded-xl">CMS &amp; Tampilan</div>
                  </div>
                </div>
              </div>
            )}

            {((activeTab === 'brand' && brandPreviewMode === 'home') ||
              activeTab === 'navbar' ||
              activeTab === 'landing' ||
              activeTab === 'footer') && (
              <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-6 flex-1">
                {activeTab !== 'footer' && (
                  <HeroBannerSlider
                    articles={publishedArticles}
                    categories={categoryObjects}
                    settings={heroSettings}
                    loading={false}
                    onSelectArticle={noop}
                    onSelectCategory={noop}
                  />
                )}

                <CategoryFilter
                  categories={categoryObjects}
                  selectedCategory="View all"
                  onSelectCategory={noop}
                  sortBy="latest"
                  onChangeSort={noop}
                />

                {activeTab === 'landing' && landingPreviewMode === 'empty' ? (
                  <div className="py-14 text-center bg-white rounded-2xl border border-[#EAECF0] p-6 my-4">
                    <p className="text-base font-semibold text-[#101828]">
                      {draft.landing.emptyTitle}
                    </p>
                    <p className="text-sm text-[#475467] mt-1">{draft.landing.emptySubtitle}</p>
                    <span className="mt-4 inline-block px-5 py-2 text-xs font-semibold text-white bg-[#0C111D] rounded-full">
                      {draft.landing.emptyResetLabel}
                    </span>
                  </div>
                ) : activeTab === 'landing' && landingPreviewMode === 'newsletter' ? (
                  <div className="max-w-md mx-auto my-6 p-6 rounded-2xl bg-white border border-[#EAECF0] shadow-xs">
                    <h3 className="text-xl font-bold text-[#101828] tracking-tight mb-2">
                      {draft.landing.newsletterTitle}
                    </h3>
                    <p className="text-sm text-[#475467] leading-relaxed mb-4">
                      {draft.landing.newsletterSubtitle}
                    </p>
                    <div className="space-y-3">
                      <div className="px-3.5 py-2.5 text-sm border border-[#D0D5DD] rounded-xl text-[#98A2B3] bg-white">
                        {draft.landing.newsletterPlaceholder}
                      </div>
                      <div className="py-2.5 text-center bg-[#0C111D] text-white text-sm font-semibold rounded-xl">
                        {draft.landing.newsletterButton}
                      </div>
                    </div>
                  </div>
                ) : publishedArticles.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-10 mb-6">
                    {publishedArticles.slice(0, activeTab === 'footer' ? 2 : 4).map((art) => (
                      <ArticleCard key={art.id} article={art} onSelectArticle={noop} />
                    ))}
                  </div>
                ) : (
                  <div className="py-12 text-center bg-white rounded-2xl border border-[#EAECF0] p-6 my-4">
                    <p className="text-base font-semibold text-[#101828]">
                      {draft.landing.emptyTitle}
                    </p>
                    <p className="text-sm text-[#475467] mt-1">{draft.landing.emptySubtitle}</p>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'infoPages' && (
              <div className="flex-1">
                <InfoPage
                  slug={selectedInfoSlug}
                  onBack={noop}
                  onNavigate={noop}
                  onOpenCreate={noop}
                />
              </div>
            )}

            <Footer
              categories={categories}
              onNavigate={noop}
              onGoHome={noop}
              onSelectCategory={noop}
              onSelectPopular={noop}
              onOpenCreate={noop}
              isLoggedIn={false}
            />
          </>
        )}
      </div>
    </SiteCMSProvider>
  );

  if (loading) {
    return (
      <div className="bg-white rounded-2xl border border-[#EAECF0] p-8 text-center text-sm text-[#667085]">
        Memuat konfigurasi CMS dari database...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Top Action Bar */}
      <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm sm:text-base font-bold text-[#101828]">
            CMS Dinamis &amp; Live Preview 1:1
          </h2>
          <p className="text-xs text-[#667085]">
            Edit teks, logo, favicon, sidebar, beranda, auth, footer, dan halaman info dengan tampilan halaman asli real-time.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-[#D0D5DD] p-0.5 bg-[#F9FAFB]">
            <button
              type="button"
              onClick={() => setPreviewViewport('desktop')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                previewViewport === 'desktop'
                  ? 'bg-white text-[#101828] shadow-2xs'
                  : 'text-[#667085]'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
              <span>Desktop</span>
            </button>
            <button
              type="button"
              onClick={() => setPreviewViewport('mobile')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                previewViewport === 'mobile'
                  ? 'bg-white text-[#101828] shadow-2xs'
                  : 'text-[#667085]'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Mobile</span>
            </button>
          </div>
          <button
            type="button"
            onClick={() => setFullscreenPreview(true)}
            className="min-h-[38px] px-3 py-2 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#344054] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>Layar Penuh</span>
          </button>
          <button
            type="button"
            disabled={resetting}
            onClick={() => void handleResetSection()}
            className="min-h-[38px] px-3 py-2 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#344054] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Tab</span>
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="min-h-[38px] px-4 py-2 rounded-xl bg-[#0C111D] hover:bg-[#1D2939] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Menyimpan...' : 'Simpan ke Database'}</span>
          </button>
        </div>
      </div>

      {/* Page Tabs + Mobile Editor/Preview Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="bg-white rounded-2xl border border-[#EAECF0] p-1.5 flex overflow-x-auto scrollbar-none sm:flex-wrap gap-1 flex-1">
          {SECTION_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeTab === t.id
                  ? 'bg-[#0C111D] text-white'
                  : 'text-[#475467] hover:text-[#101828] hover:bg-[#F9FAFB]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="xl:hidden bg-white rounded-2xl border border-[#EAECF0] p-1 inline-flex self-start">
          <button
            type="button"
            onClick={() => setMobilePane('editor')}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
              mobilePane === 'editor' ? 'bg-[#0C111D] text-white' : 'text-[#475467]'
            }`}
          >
            <PanelLeft className="w-3.5 h-3.5" />
            <span>Editor</span>
          </button>
          <button
            type="button"
            onClick={() => setMobilePane('preview')}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
              mobilePane === 'preview' ? 'bg-[#0C111D] text-white' : 'text-[#475467]'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Live Preview 1:1</span>
          </button>
        </div>
      </div>

      {/* Split Screen: Editor Left (5 cols) + 1:1 Browser Frame Preview Right (7 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* LEFT: Form Editor */}
        <div
          className={`xl:col-span-5 bg-white rounded-2xl border border-[#EAECF0] p-5 space-y-4 ${
            mobilePane === 'preview' ? 'hidden xl:block' : 'block'
          }`}
        >
          {activeTab === 'brand' && (
            <div className="space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#101828]">Identitas Brand, Sidebar &amp; Favicon</h3>
                <div className="inline-flex rounded-lg border border-[#D0D5DD] p-0.5 bg-[#F9FAFB]">
                  <button
                    type="button"
                    onClick={() => setBrandPreviewMode('home')}
                    className={`px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                      brandPreviewMode === 'home' ? 'bg-[#101828] text-white' : 'text-[#475467]'
                    }`}
                  >
                    Beranda
                  </button>
                  <button
                    type="button"
                    onClick={() => setBrandPreviewMode('sidebar')}
                    className={`px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                      brandPreviewMode === 'sidebar' ? 'bg-[#101828] text-white' : 'text-[#475467]'
                    }`}
                  >
                    Sidebar
                  </button>
                </div>
              </div>
              <div>
                <label className={labelCls}>Nama Website / Brand</label>
                <input
                  type="text"
                  value={draft.brand.siteName}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, brand: { ...p.brand, siteName: e.target.value } }))
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Tagline Website</label>
                <input
                  type="text"
                  value={draft.brand.siteTagline}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, brand: { ...p.brand, siteTagline: e.target.value } }))
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Nama di Sidebar Dashboard (Admin &amp; User)</label>
                <input
                  type="text"
                  value={draft.brand.sidebarTitle}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      brand: { ...p.brand, sidebarTitle: e.target.value },
                    }))
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Suffix Judul Tab Browser</label>
                <input
                  type="text"
                  value={draft.brand.titleSuffix}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, brand: { ...p.brand, titleSuffix: e.target.value } }))
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Logo Utama (URL atau Upload)</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={draft.brand.logoUrl}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, brand: { ...p.brand, logoUrl: e.target.value } }))
                    }
                    className={inputCls}
                  />
                  <label className="min-h-[38px] px-3 rounded-xl border border-[#D0D5DD] bg-[#F9FAFB] hover:bg-white text-xs font-semibold text-[#344054] inline-flex items-center gap-1.5 cursor-pointer shrink-0">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingField === 'logo' ? '...' : 'Upload'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => void handleUploadAsset('logo', e.target.files?.[0])}
                    />
                  </label>
                </div>
              </div>
              <div>
                <label className={labelCls}>Favicon Tab Browser (URL atau Upload)</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={draft.brand.faviconUrl}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        brand: { ...p.brand, faviconUrl: e.target.value },
                      }))
                    }
                    className={inputCls}
                  />
                  <label className="min-h-[38px] px-3 rounded-xl border border-[#D0D5DD] bg-[#F9FAFB] hover:bg-white text-xs font-semibold text-[#344054] inline-flex items-center gap-1.5 cursor-pointer shrink-0">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingField === 'favicon' ? '...' : 'Upload'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => void handleUploadAsset('favicon', e.target.files?.[0])}
                    />
                  </label>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'navbar' && (
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-[#101828]">Label Menu Navbar</h3>
              {(
                [
                  ['homeLabel', 'Menu Beranda'],
                  ['categoryLabel', 'Menu Kategori'],
                  ['popularLabel', 'Menu Terpopuler'],
                  ['companyLabel', 'Menu Perusahaan'],
                  ['dashboardLabel', 'Tombol Dashboard'],
                  ['writeLabel', 'Tombol Tulis Artikel'],
                  ['loginLabel', 'Tombol Masuk'],
                  ['registerLabel', 'Tombol Daftar'],
                ] as const
              ).map(([key, label]) => (
                <div key={key}>
                  <label className={labelCls}>{label}</label>
                  <input
                    type="text"
                    value={draft.navbar[key]}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, navbar: { ...p.navbar, [key]: e.target.value } }))
                    }
                    className={inputCls}
                  />
                </div>
              ))}
            </div>
          )}

          {activeTab === 'landing' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#101828]">Teks Halaman Beranda &amp; Newsletter</h3>
                <div className="inline-flex rounded-lg border border-[#D0D5DD] p-0.5 bg-[#F9FAFB]">
                  {(
                    [
                      ['full', 'Beranda'],
                      ['empty', 'Kosong'],
                      ['newsletter', 'Newsletter'],
                    ] as const
                  ).map(([m, lbl]) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setLandingPreviewMode(m)}
                      className={`px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                        landingPreviewMode === m ? 'bg-[#101828] text-white' : 'text-[#475467]'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
              {(
                [
                  ['viewAllLabel', 'Label Tab Semua Kategori'],
                  ['emptyTitle', 'Judul Saat Artikel Kosong'],
                  ['emptySubtitle', 'Subjudul Saat Artikel Kosong'],
                  ['emptyResetLabel', 'Tombol Reset Filter'],
                  ['newsletterTitle', 'Judul Card Newsletter'],
                  ['newsletterPlaceholder', 'Placeholder Input Email'],
                  ['newsletterButton', 'Teks Tombol Subscribe'],
                ] as const
              ).map(([key, label]) => (
                <div key={key}>
                  <label className={labelCls}>{label}</label>
                  <input
                    type="text"
                    value={draft.landing[key]}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        landing: { ...p.landing, [key]: e.target.value },
                      }))
                    }
                    className={inputCls}
                  />
                </div>
              ))}
              <div>
                <label className={labelCls}>Deskripsi Card Newsletter</label>
                <textarea
                  rows={3}
                  value={draft.landing.newsletterSubtitle}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      landing: { ...p.landing, newsletterSubtitle: e.target.value },
                    }))
                  }
                  className={inputCls}
                />
              </div>
            </div>
          )}

          {activeTab === 'auth' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#101828]">Halaman Login &amp; Register</h3>
                <div className="inline-flex rounded-lg border border-[#D0D5DD] p-0.5 bg-[#F9FAFB]">
                  <button
                    type="button"
                    onClick={() => setAuthPreviewMode('login')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                      authPreviewMode === 'login' ? 'bg-[#101828] text-white' : 'text-[#475467]'
                    }`}
                  >
                    Login
                  </button>
                  <button
                    type="button"
                    onClick={() => setAuthPreviewMode('register')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                      authPreviewMode === 'register'
                        ? 'bg-[#101828] text-white'
                        : 'text-[#475467]'
                    }`}
                  >
                    Register
                  </button>
                </div>
              </div>
              <div>
                <label className={labelCls}>Gambar Showcase Kiri (URL atau Upload)</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={draft.auth.showcaseImageUrl}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        auth: { ...p.auth, showcaseImageUrl: e.target.value },
                      }))
                    }
                    className={inputCls}
                  />
                  <label className="min-h-[38px] px-3 rounded-xl border border-[#D0D5DD] bg-[#F9FAFB] hover:bg-white text-xs font-semibold text-[#344054] inline-flex items-center gap-1.5 cursor-pointer shrink-0">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingField === 'showcase' ? '...' : 'Upload'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => void handleUploadAsset('showcase', e.target.files?.[0])}
                    />
                  </label>
                </div>
              </div>
              {(
                [
                  ['loginTitle', 'Judul Login'],
                  ['loginSubtitle', 'Subjudul Login'],
                  ['loginEmailPlaceholder', 'Placeholder Email Login'],
                  ['loginPasswordPlaceholder', 'Placeholder Password Login'],
                  ['registerTitle', 'Judul Register'],
                  ['registerSubtitle', 'Subjudul Register'],
                  ['registerNamePlaceholder', 'Placeholder Nama Register'],
                  ['registerEmailPlaceholder', 'Placeholder Email Register'],
                  ['registerPasswordPlaceholder', 'Placeholder Password Register'],
                  ['termsNotice', 'Pesan Terms of Service'],
                  ['privacyNotice', 'Pesan Privacy Policy'],
                  ['footerCopyright', 'Copyright Bawah Form Auth'],
                ] as const
              ).map(([key, label]) => (
                <div key={key}>
                  <label className={labelCls}>{label}</label>
                  <input
                    type="text"
                    value={draft.auth[key]}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, auth: { ...p.auth, [key]: e.target.value } }))
                    }
                    className={inputCls}
                  />
                </div>
              ))}
            </div>
          )}

          {activeTab === 'footer' && (
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-[#101828]">Footer &amp; Sosial Media</h3>
              <div>
                <label className={labelCls}>Deskripsi Brand di Footer</label>
                <textarea
                  rows={3}
                  value={draft.footer.description}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      footer: { ...p.footer, description: e.target.value },
                    }))
                  }
                  className={inputCls}
                />
              </div>
              {(
                [
                  ['ctaLabel', 'Tombol CTA Footer'],
                  ['col1Title', 'Judul Kolom 1'],
                  ['col2Title', 'Judul Kolom 2'],
                  ['col3Title', 'Judul Kolom 3'],
                  ['col4Title', 'Judul Kolom 4'],
                  ['copyrightText', 'Teks Hak Cipta'],
                  ['twitterUrl', 'Link Twitter / X'],
                  ['githubUrl', 'Link GitHub'],
                  ['linkedinUrl', 'Link LinkedIn'],
                ] as const
              ).map(([key, label]) => (
                <div key={key}>
                  <label className={labelCls}>{label}</label>
                  <input
                    type="text"
                    value={draft.footer[key]}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, footer: { ...p.footer, [key]: e.target.value } }))
                    }
                    className={inputCls}
                  />
                </div>
              ))}
            </div>
          )}

          {activeTab === 'infoPages' && activeInfoPage && (
            <div className="space-y-4">
              <div>
                <label className={labelCls}>Pilih Halaman Info</label>
                <select
                  value={selectedInfoSlug}
                  onChange={(e) => setSelectedInfoSlug(e.target.value)}
                  className={inputCls}
                >
                  {INFO_SLUGS.map((slug) => (
                    <option key={slug} value={slug}>
                      {draft.infoPages?.[slug]?.title || slug} (/halaman/{slug})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Judul Halaman</label>
                <input
                  type="text"
                  value={activeInfoPage.title}
                  onChange={(e) =>
                    updateActiveInfoPage((cur) => ({ ...cur, title: e.target.value }))
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Subjudul Halaman</label>
                <textarea
                  rows={2}
                  value={activeInfoPage.subtitle}
                  onChange={(e) =>
                    updateActiveInfoPage((cur) => ({ ...cur, subtitle: e.target.value }))
                  }
                  className={inputCls}
                />
              </div>

              <div className="space-y-3 pt-2 border-t border-[#EAECF0]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#101828]">
                    Bagian Konten ({activeInfoPage.sections.length})
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      updateActiveInfoPage((cur) => ({
                        ...cur,
                        sections: [
                          ...cur.sections,
                          { heading: 'Bagian Baru', paragraphs: ['Isi paragraf baru...'] },
                        ],
                      }))
                    }
                    className="px-2.5 py-1 rounded-lg border border-[#D0D5DD] text-[11px] font-semibold text-[#344054] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Tambah Bagian</span>
                  </button>
                </div>

                {activeInfoPage.sections.map((sec: CMSInfoPageSection, idx: number) => (
                  <div
                    key={idx}
                    className="p-3 rounded-xl border border-[#EAECF0] bg-[#F9FAFB] space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-[#667085]">
                        Bagian #{idx + 1}
                      </span>
                      {activeInfoPage.sections.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            updateActiveInfoPage((cur) => ({
                              ...cur,
                              sections: cur.sections.filter((_, i) => i !== idx),
                            }))
                          }
                          className="text-rose-600 hover:text-rose-800 cursor-pointer p-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      value={sec.heading}
                      onChange={(e) =>
                        updateActiveInfoPage((cur) => ({
                          ...cur,
                          sections: cur.sections.map((s, i) =>
                            i === idx ? { ...s, heading: e.target.value } : s
                          ),
                        }))
                      }
                      placeholder="Judul bagian"
                      className={inputCls}
                    />
                    <textarea
                      rows={3}
                      value={(sec.paragraphs || []).join('\n\n')}
                      onChange={(e) =>
                        updateActiveInfoPage((cur) => ({
                          ...cur,
                          sections: cur.sections.map((s, i) =>
                            i === idx
                              ? {
                                  ...s,
                                  paragraphs: e.target.value
                                    .split(/\n{2,}/)
                                    .map((p) => p.trim())
                                    .filter(Boolean),
                                }
                              : s
                          ),
                        }))
                      }
                      placeholder="Paragraf (pisahkan antar paragraf dengan baris kosong)"
                      className={inputCls}
                    />
                    <textarea
                      rows={2}
                      value={(sec.bullets || []).join('\n')}
                      onChange={(e) =>
                        updateActiveInfoPage((cur) => ({
                          ...cur,
                          sections: cur.sections.map((s, i) =>
                            i === idx
                              ? {
                                  ...s,
                                  bullets: e.target.value
                                    .split('\n')
                                    .map((b) => b.trim())
                                    .filter(Boolean),
                                }
                              : s
                          ),
                        }))
                      }
                      placeholder="Poin bullet opsional (1 baris = 1 poin)"
                      className={inputCls}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* RIGHT: Scaled 1:1 Real-time Browser Preview */}
        <div
          className={`xl:col-span-7 bg-[#F2F4F7] rounded-2xl border border-[#EAECF0] p-3 sm:p-4 space-y-3 xl:sticky xl:top-20 ${
            mobilePane === 'editor' ? 'hidden xl:block' : 'block'
          }`}
        >
          {/* Browser Chrome Bar + Live Favicon & Title */}
          <div className="bg-white rounded-xl border border-[#D0D5DD] overflow-hidden shadow-xs">
            <div className="px-3 py-2 bg-[#F9FAFB] border-b border-[#EAECF0] flex items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-400" />
                <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
              </div>

              {/* Live Browser Tab Pill */}
              <div className="flex items-center gap-2 px-3 py-1 rounded-lg bg-white border border-[#EAECF0] max-w-[260px] min-w-0 shadow-2xs">
                <img
                  src={draft.brand.faviconUrl || '/polindra.png'}
                  alt="Favicon"
                  className="w-3.5 h-3.5 object-contain shrink-0"
                />
                <span className="text-[11px] font-semibold text-[#101828] truncate">
                  {previewBrowserMeta.title}
                </span>
              </div>

              <div className="hidden sm:block text-[11px] font-mono text-[#667085] truncate max-w-[160px]">
                {previewBrowserMeta.path}
              </div>
            </div>

            <div
              ref={previewWrapperRef}
              className="w-full max-h-[76vh] overflow-y-auto overflow-x-hidden bg-[#F2F4F7]"
            >
              {previewViewport === 'mobile' ? (
                <div className="p-2 sm:p-4 flex justify-center">
                  <div className="w-full max-w-[390px] rounded-2xl sm:rounded-[28px] border border-[#D0D5DD] sm:border-[6px] sm:border-[#101828] bg-[#FDFBF7] overflow-hidden shadow-lg pointer-events-none select-none">
                    {renderRealPagePreview()}
                  </div>
                </div>
              ) : (
                <div
                  style={{
                    width: Math.round(desktopVirtualWidth * desktopScale),
                    height: Math.round(contentHeight * desktopScale),
                  }}
                >
                  <div
                    ref={previewInnerRef}
                    className="pointer-events-none select-none"
                    style={{
                      width: desktopVirtualWidth,
                      transform: `scale(${desktopScale})`,
                      transformOrigin: 'top left',
                    }}
                  >
                    {renderRealPagePreview()}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Fullscreen 1:1 Preview Modal */}
      {fullscreenPreview && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex flex-col">
          <div className="h-14 px-4 sm:px-6 bg-white border-b border-[#EAECF0] flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src={draft.brand.faviconUrl || '/polindra.png'}
                alt="Favicon"
                className="w-4 h-4 object-contain shrink-0"
              />
              <span className="text-xs sm:text-sm font-bold text-[#101828] truncate">
                Preview 1:1 ({previewViewport === 'mobile' ? 'Mobile' : 'Desktop'}) — {previewBrowserMeta.title}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setFullscreenPreview(false)}
              className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-[#0C111D] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
              <span>Tutup</span>
            </button>
          </div>
          <div className="flex-1 overflow-y-auto bg-[#E4E7EC]">
            {previewViewport === 'mobile' ? (
              <div className="py-4 px-2 flex justify-center">
                <div className="w-full max-w-[390px] rounded-[28px] border-[6px] border-[#101828] bg-[#FDFBF7] overflow-hidden shadow-2xl pointer-events-none select-none">
                  {renderRealPagePreview()}
                </div>
              </div>
            ) : (
              <div className="pointer-events-none select-none">{renderRealPagePreview()}</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
