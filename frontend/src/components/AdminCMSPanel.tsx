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
import { DEFAULT_SITE_CMS } from '../context/SiteCMSContext';
import { uploadImageAsWebP, formatFileBytes } from '../utils/imageUpload';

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

const inputCls =
  'w-full min-h-[38px] px-3 py-1.5 text-xs sm:text-sm bg-white border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]';
const labelCls = 'block text-xs font-semibold text-[#344054] mb-1';

export const AdminCMSPanel: React.FC<AdminCMSPanelProps> = ({
  token,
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
  const previewIframeRef = useRef<HTMLIFrameElement>(null);
  const fullscreenIframeRef = useRef<HTMLIFrameElement>(null);
  const [containerWidth, setContainerWidth] = useState(720);

  const targetPreviewRoute = useMemo(() => {
    if (activeTab === 'auth') {
      return authPreviewMode === 'login' ? '/login' : '/register';
    }
    if (activeTab === 'infoPages') {
      return `/halaman/${selectedInfoSlug}`;
    }
    return '/';
  }, [activeTab, authPreviewMode, selectedInfoSlug]);

  const sendPreviewPayload = useMemo(
    () => () => {
      const msg = {
        type: 'CMS_PREVIEW_UPDATE',
        cms: draft,
        route: targetPreviewRoute,
      };
      previewIframeRef.current?.contentWindow?.postMessage(msg, window.location.origin);
      fullscreenIframeRef.current?.contentWindow?.postMessage(msg, window.location.origin);
    },
    [draft, targetPreviewRoute]
  );

  useEffect(() => {
    sendPreviewPayload();
  }, [sendPreviewPayload]);

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return;
      if (e.data?.type === 'CMS_PREVIEW_READY') {
        sendPreviewPayload();
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [sendPreviewPayload]);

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
  }, [loading, mobilePane, previewViewport, activeTab]);

  const handleUploadAsset = async (
    field: 'logo' | 'favicon' | 'showcase',
    file: File | undefined
  ) => {
    if (!file) return;
    setUploadingField(field);
    try {
      const options =
        field === 'favicon'
          ? { authToken: token, maxWidth: 512, maxHeight: 512, quality: 0.9 }
          : field === 'logo'
            ? { authToken: token, maxWidth: 1000, maxHeight: 400, quality: 0.9 }
            : { authToken: token, maxWidth: 1440, maxHeight: 1200, quality: 0.84 };

      const uploaded = await uploadImageAsWebP(file, options);
      const url = uploaded.url;
      if (field === 'logo') {
        setDraft((prev) => ({ ...prev, brand: { ...prev.brand, logoUrl: url } }));
      } else if (field === 'favicon') {
        setDraft((prev) => ({ ...prev, brand: { ...prev.brand, faviconUrl: url } }));
      } else {
        setDraft((prev) => ({ ...prev, auth: { ...prev.auth, showcaseImageUrl: url } }));
      }
      onToast(
        `Gambar WebP (${uploaded.width}×${uploaded.height}, ${formatFileBytes(uploaded.webpSize)}) berhasil diunggah ke preview. Klik Simpan CMS untuk menerapkan.`
      );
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

  const desktopVirtualWidth = 1280;
  const desktopScale = Math.min(1, Math.max(0.22, containerWidth / desktopVirtualWidth));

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
      <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm sm:text-base font-bold text-[#101828]">
            CMS Dinamis &amp; Live Preview 1:1
          </h2>
          <p className="text-xs text-[#667085] mt-0.5 truncate">
            Edit brand, favicon, navbar, beranda, auth, footer, dan halaman info secara real-time.
          </p>
        </div>
        <div className="flex flex-wrap xl:flex-nowrap items-center gap-2 shrink-0">
          <div className="inline-flex rounded-xl border border-[#D0D5DD] p-0.5 bg-[#F9FAFB] shrink-0">
            <button
              type="button"
              onClick={() => setPreviewViewport('desktop')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer ${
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
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer ${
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
            className="min-h-[36px] px-3 py-1.5 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#344054] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>Layar Penuh</span>
          </button>
          <button
            type="button"
            disabled={resetting}
            onClick={() => void handleResetSection()}
            className="min-h-[36px] px-3 py-1.5 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#344054] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Tab</span>
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="min-h-[36px] px-4 py-1.5 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Menyimpan...' : 'Simpan CMS'}</span>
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
                  ? 'bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white'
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
              mobilePane === 'editor' ? 'bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white' : 'text-[#475467]'
            }`}
          >
            <PanelLeft className="w-3.5 h-3.5" />
            <span>Editor</span>
          </button>
          <button
            type="button"
            onClick={() => setMobilePane('preview')}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
              mobilePane === 'preview' ? 'bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white' : 'text-[#475467]'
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
                <label className={labelCls}>Gaya Tampilan Logo</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((p) => ({ ...p, brand: { ...p.brand, logoMode: 'icon_text' } }))
                    }
                    className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                      (draft.brand.logoMode || 'icon_text') === 'icon_text'
                        ? 'bg-[#101828] text-white border-[#101828]'
                        : 'bg-[#F9FAFB] text-[#344054] border-[#D0D5DD] hover:bg-white'
                    }`}
                  >
                    Ikon + Teks
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((p) => ({ ...p, brand: { ...p.brand, logoMode: 'wide' } }))
                    }
                    className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                      draft.brand.logoMode === 'wide'
                        ? 'bg-[#101828] text-white border-[#101828]'
                        : 'bg-[#F9FAFB] text-[#344054] border-[#D0D5DD] hover:bg-white'
                    }`}
                  >
                    Logo Lebar (Tanpa Teks)
                  </button>
                </div>
                <p className="mt-1.5 text-[11px] text-[#667085]">
                  Pilih <strong>Logo Lebar</strong> jika logo sudah berisi teks nama brand. Saat sidebar diperkecil, favicon dipakai sebagai ikon mini.
                </p>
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

              <div className="pt-3 border-t border-[#EAECF0] space-y-3">
                <div>
                  <label className={labelCls}>Warna Tombol &amp; Aksen Utama (Semua Role)</label>
                  <p className="text-[11px] text-[#667085]">
                    Mengubah warna tombol utama, tab aktif, dan aksen interaktif di seluruh halaman publik, pembaca, penulis, hingga admin.
                  </p>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: 'Oren DagangRank', accent: '#EA580C', hover: '#C2410C' },
                    { label: 'Hitam Klasik', accent: '#0C111D', hover: '#1D2939' },
                    { label: 'Biru Modern', accent: '#0044FF', hover: '#0036CC' },
                    { label: 'Hijau Emerald', accent: '#059669', hover: '#047857' },
                    { label: 'Merah Crimson', accent: '#DC2626', hover: '#B91C1C' },
                  ].map((preset) => {
                    const active =
                      (draft.brand.accentColor || '#EA580C').toUpperCase() === preset.accent;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() =>
                          setDraft((p) => ({
                            ...p,
                            brand: {
                              ...p.brand,
                              accentColor: preset.accent,
                              accentHoverColor: preset.hover,
                            },
                          }))
                        }
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'border-[#101828] bg-[#F2F4F7] text-[#101828]'
                            : 'border-[#D0D5DD] bg-white text-[#475467] hover:bg-[#F9FAFB]'
                        }`}
                      >
                        <span
                          className="w-3 h-3 rounded-full border border-black/10 shrink-0"
                          style={{ backgroundColor: preset.accent }}
                        />
                        {preset.label}
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#344054] mb-1">
                      Warna Utama
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={
                          /^#[0-9a-fA-F]{6}$/.test(draft.brand.accentColor || '')
                            ? draft.brand.accentColor
                            : '#EA580C'
                        }
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            brand: { ...p.brand, accentColor: e.target.value.toUpperCase() },
                          }))
                        }
                        className="w-9 h-9 rounded-lg border border-[#D0D5DD] bg-white p-0.5 cursor-pointer shrink-0"
                      />
                      <input
                        type="text"
                        value={draft.brand.accentColor ?? '#EA580C'}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            brand: { ...p.brand, accentColor: e.target.value },
                          }))
                        }
                        placeholder="#EA580C"
                        className={inputCls}
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#344054] mb-1">
                      Warna Hover
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={
                          /^#[0-9a-fA-F]{6}$/.test(draft.brand.accentHoverColor || '')
                            ? draft.brand.accentHoverColor
                            : '#C2410C'
                        }
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            brand: {
                              ...p.brand,
                              accentHoverColor: e.target.value.toUpperCase(),
                            },
                          }))
                        }
                        className="w-9 h-9 rounded-lg border border-[#D0D5DD] bg-white p-0.5 cursor-pointer shrink-0"
                      />
                      <input
                        type="text"
                        value={draft.brand.accentHoverColor ?? '#C2410C'}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            brand: { ...p.brand, accentHoverColor: e.target.value },
                          }))
                        }
                        placeholder="#C2410C"
                        className={inputCls}
                      />
                    </div>
                  </div>
                </div>

                <div className="p-3 rounded-xl border border-[#EAECF0] bg-[#F9FAFB] flex items-center justify-between gap-3">
                  <span className="text-[11px] text-[#475467]">Pratinjau tombol aktif:</span>
                  <span
                    className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white shadow-xs"
                    style={{
                      backgroundColor: /^#[0-9a-fA-F]{6}$/.test(draft.brand.accentColor || '')
                        ? draft.brand.accentColor
                        : '#EA580C',
                    }}
                  >
                    Terbitkan Artikel
                  </span>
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
                  src={draft.brand.faviconUrl || '/favicon.png'}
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
              className="w-full bg-[#F2F4F7] overflow-hidden"
            >
              {activeTab === 'brand' && brandPreviewMode === 'sidebar' ? (
                <div className="p-6 flex justify-center">
                  <div className="w-full max-w-xs bg-white rounded-2xl border border-[#EAECF0] shadow-sm overflow-hidden">
                    <div className="h-[68px] px-3 border-b border-[#EAECF0] flex items-center gap-2.5">
                      {draft.brand.logoMode === 'wide' ? (
                        <img
                          src={draft.brand.logoUrl || '/logo.png'}
                          alt={draft.brand.siteName}
                          className="h-14 w-auto max-w-full object-contain object-left shrink-0"
                        />
                      ) : (
                        <>
                          <img
                            src={draft.brand.logoUrl || '/logo.png'}
                            alt={draft.brand.siteName}
                            className="h-8 w-auto max-w-[120px] object-contain shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-[#101828] truncate">
                              {draft.brand.sidebarTitle}
                            </div>
                            <div className="text-[11px] text-[#667085] truncate">
                              Panel Super Admin / Dashboard
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                    <div className="p-3 space-y-1 text-xs font-semibold text-[#475467]">
                      <div className="px-3 py-2 rounded-xl bg-[#101828] text-white">Ringkasan</div>
                      <div className="px-3 py-2 rounded-xl">Pendapatan</div>
                      <div className="px-3 py-2 rounded-xl">Manajemen Artikel</div>
                      <div className="px-3 py-2 rounded-xl">CMS &amp; Tampilan</div>
                    </div>
                  </div>
                </div>
              ) : previewViewport === 'mobile' ? (
                <div className="p-2 sm:p-4 flex justify-center">
                  <div
                    className="w-full max-w-[390px] rounded-2xl sm:rounded-[32px] border border-[#D0D5DD] sm:border-[8px] sm:border-[#101828] bg-white overflow-hidden shadow-xl"
                    style={{ height: 680 }}
                  >
                    <iframe
                      ref={previewIframeRef}
                      src="/?cmsPreview=1"
                      title="Live Preview Mobile 1:1"
                      onLoad={sendPreviewPayload}
                      className="w-full h-full border-0 bg-white"
                    />
                  </div>
                </div>
              ) : (
                <div
                  className="overflow-hidden mx-auto"
                  style={{
                    width: Math.round(desktopVirtualWidth * desktopScale),
                    height: Math.round(760 * desktopScale),
                  }}
                >
                  <iframe
                    ref={previewIframeRef}
                    src="/?cmsPreview=1"
                    title="Live Preview Desktop 1:1"
                    onLoad={sendPreviewPayload}
                    className="border-0 bg-white"
                    style={{
                      width: desktopVirtualWidth,
                      height: 760,
                      transform: `scale(${desktopScale})`,
                      transformOrigin: 'top left',
                    }}
                  />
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
                src={draft.brand.faviconUrl || '/favicon.png'}
                alt="Favicon"
                className="w-4 h-4 object-contain shrink-0"
              />
              <span className="text-xs sm:text-sm font-bold text-[#101828] truncate">
                Preview 1:1 ({previewViewport === 'mobile' ? 'Mobile 390px' : 'Desktop'}) — {previewBrowserMeta.title}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setFullscreenPreview(false)}
              className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
              <span>Tutup</span>
            </button>
          </div>
          <div className="flex-1 overflow-hidden bg-[#E4E7EC] flex justify-center">
            {previewViewport === 'mobile' ? (
              <div className="my-4 w-full max-w-[390px] h-[calc(100%-2rem)] rounded-[32px] border-[8px] border-[#101828] bg-white overflow-hidden shadow-2xl">
                <iframe
                  ref={fullscreenIframeRef}
                  src="/?cmsPreview=1"
                  title="Fullscreen Mobile Preview"
                  onLoad={sendPreviewPayload}
                  className="w-full h-full border-0 bg-white"
                />
              </div>
            ) : (
              <iframe
                ref={fullscreenIframeRef}
                src="/?cmsPreview=1"
                title="Fullscreen Desktop Preview"
                onLoad={sendPreviewPayload}
                className="w-full h-full border-0 bg-white"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
};
