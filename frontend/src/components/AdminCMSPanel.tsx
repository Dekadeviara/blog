import React, { useEffect, useState } from 'react';
import {
  Save,
  RotateCcw,
  Monitor,
  Smartphone,
  Upload,
  Plus,
  Trash2,
  Eye,
} from 'lucide-react';
import type { CMSInfoPageSection, SiteCMSConfig } from '../types';
import { DEFAULT_SITE_CMS, SiteCMSProvider } from '../context/SiteCMSContext';
import { Navbar } from './Navbar';
import { Footer } from './Footer';
import { LoginPage } from './LoginPage';
import { RegisterPage } from './RegisterPage';
import { InfoPage } from './InfoPage';
import { CategoryFilter } from './CategoryFilter';

interface AdminCMSPanelProps {
  token: string;
  categories: string[];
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
  categories,
  onCMSUpdated,
  onToast,
}) => {
  const [activeTab, setActiveTab] = useState<CMSSectionTab>('brand');
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [authPreviewMode, setAuthPreviewMode] = useState<'login' | 'register'>('login');
  const [selectedInfoSlug, setSelectedInfoSlug] = useState<string>('tentang-kami');
  const [draft, setDraft] = useState<SiteCMSConfig>(DEFAULT_SITE_CMS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [uploadingField, setUploadingField] = useState<string | null>(null);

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
            Edit teks, logo, favicon, sidebar, auth, footer, dan halaman info secara terpisah dengan pratinjau langsung.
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
            disabled={resetting}
            onClick={() => void handleResetSection()}
            className="min-h-[38px] px-3.5 py-2 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#344054] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Tab Ini</span>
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

      {/* Page Tabs */}
      <div className="bg-white rounded-2xl border border-[#EAECF0] p-1.5 flex flex-wrap gap-1">
        {SECTION_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === t.id
                ? 'bg-[#0C111D] text-white'
                : 'text-[#475467] hover:text-[#101828] hover:bg-[#F9FAFB]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Split Screen: Editor Left (5 cols) + 1:1 Live Preview Right (7 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* LEFT: Form Editor */}
        <div className="xl:col-span-5 bg-white rounded-2xl border border-[#EAECF0] p-5 space-y-4">
          {activeTab === 'brand' && (
            <div className="space-y-3.5">
              <h3 className="text-sm font-bold text-[#101828]">Identitas Brand, Sidebar &amp; Favicon</h3>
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
              <h3 className="text-sm font-bold text-[#101828]">Teks Halaman Beranda &amp; Newsletter</h3>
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
                    Preview Login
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
                    Preview Register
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

        {/* RIGHT: 1:1 Live Real-time Preview */}
        <div className="xl:col-span-7 bg-[#F2F4F7] rounded-2xl border border-[#EAECF0] p-4 space-y-3 xl:sticky xl:top-20">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#101828]">
              <Eye className="w-3.5 h-3.5 text-[#027A48]" />
              <span>Live Preview 1:1 ({previewViewport === 'desktop' ? 'Desktop' : 'Mobile 390px'})</span>
            </span>
            <span className="text-[11px] text-[#667085]">
              Menggunakan komponen asli aplikasi secara real-time
            </span>
          </div>

          <div
            className={`mx-auto bg-white rounded-xl border border-[#D0D5DD] shadow-sm overflow-hidden transition-all ${
              previewViewport === 'mobile' ? 'max-w-[390px]' : 'w-full'
            }`}
          >
            <div className="max-h-[75vh] overflow-y-auto pointer-events-none select-none">
              <SiteCMSProvider value={draft}>
                {activeTab === 'brand' && (
                  <div className="p-4 space-y-5">
                    <div className="border border-[#EAECF0] rounded-xl overflow-hidden">
                      <Navbar
                        activeKey="home"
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
                      />
                    </div>
                    <div className="max-w-xs border border-[#EAECF0] rounded-xl p-3 bg-white">
                      <div className="text-[11px] font-semibold text-[#667085] mb-2">
                        Preview Sidebar Brand &amp; Favicon:
                      </div>
                      <div className="flex items-center gap-2.5 p-2 rounded-lg border border-[#EAECF0]">
                        <img
                          src={draft.brand.logoUrl || '/polindra.png'}
                          alt={draft.brand.siteName}
                          className="w-8 h-8 object-contain"
                        />
                        <div>
                          <div className="text-sm font-bold text-[#101828]">
                            {draft.brand.sidebarTitle}
                          </div>
                          <div className="text-[11px] text-[#667085]">Panel Admin / Dashboard</div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {activeTab === 'navbar' && (
                  <Navbar
                    activeKey="home"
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
                  />
                )}

                {activeTab === 'landing' && (
                  <div className="p-5 space-y-6">
                    <CategoryFilter
                      categories={[]}
                      selectedCategory="View all"
                      onSelectCategory={noop}
                      sortBy="latest"
                      onChangeSort={noop}
                    />
                    <div className="py-10 text-center bg-white rounded-2xl border border-[#EAECF0] p-6">
                      <p className="text-base font-semibold text-[#101828]">
                        {draft.landing.emptyTitle}
                      </p>
                      <p className="text-sm text-[#475467] mt-1">{draft.landing.emptySubtitle}</p>
                      <span className="mt-4 inline-block px-5 py-2 text-xs font-semibold text-white bg-[#0C111D] rounded-full">
                        {draft.landing.emptyResetLabel}
                      </span>
                    </div>
                    <div className="p-5 rounded-2xl bg-white border border-[#EAECF0]">
                      <h3 className="text-lg font-bold text-[#101828] mb-1">
                        {draft.landing.newsletterTitle}
                      </h3>
                      <p className="text-xs text-[#475467] mb-3">
                        {draft.landing.newsletterSubtitle}
                      </p>
                      <div className="space-y-2">
                        <div className="px-3 py-2 text-xs border border-[#D0D5DD] rounded-xl text-[#98A2B3]">
                          {draft.landing.newsletterPlaceholder}
                        </div>
                        <div className="py-2 text-center bg-[#0C111D] text-white text-xs font-semibold rounded-xl">
                          {draft.landing.newsletterButton}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {activeTab === 'auth' &&
                  (authPreviewMode === 'login' ? (
                    <LoginPage onNavigate={noop} onLoginSuccess={noop} />
                  ) : (
                    <RegisterPage onNavigate={noop} onRegisterSuccess={noop} />
                  ))}

                {activeTab === 'footer' && (
                  <Footer
                    categories={categories}
                    onNavigate={noop}
                    onGoHome={noop}
                    onSelectCategory={noop}
                    onSelectPopular={noop}
                    onOpenCreate={noop}
                    isLoggedIn={false}
                  />
                )}

                {activeTab === 'infoPages' && (
                  <InfoPage
                    slug={selectedInfoSlug}
                    onBack={noop}
                    onNavigate={noop}
                    onOpenCreate={noop}
                  />
                )}
              </SiteCMSProvider>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
