import React, { useState, useRef, useMemo, useEffect, useCallback } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  ExternalLink,
  Eye,
  MousePointerClick,
  BarChart3,
  RotateCcw,
  Upload,
  X,
  AlertCircle,
  ArrowLeft,
  Power,
  Search,
  CheckCircle2,
  XCircle,
  Clock,
  RefreshCw,
  Image as ImageIcon,
} from 'lucide-react';
import type {
  AdBanner,
  SponsorAd,
  AdPlacement,
  AdAlignment,
  AdFrequency,
  AdRotationMode,
  Article,
  User,
} from '../../types';
import { AD_PLACEMENT_OPTIONS, parseFrequencyMinutes } from '../../types';
import { DesktopAdPositioner, type AspectRatioOption } from './DesktopAdPositioner';
import { DeleteConfirmModal } from '../ui/DeleteConfirmModal';
import { uploadImageAsWebP, formatFileBytes } from '../../utils/imageUpload';
import { fetchLinkPreview, isValidHttpUrl } from '../../utils/linkPreview';
import { AdminAdCampaignsSection } from '../admin/AdminAdCampaignsSection';
import { CustomSelect } from '../ui/CustomSelect';
import { CustomDatePicker } from '../ui/CustomDatePicker';

interface AdManagerPanelProps {
  token: string;
  ads: AdBanner[];
  sponsorAds?: SponsorAd[];
  users?: User[];
  categories: string[];
  articles?: Article[];
  activeRotationMode?: AdRotationMode;
  onRefresh: () => Promise<void> | void;
  onAdsChanged?: () => void;
  onToast: (msg: string) => void;
  onOpenReport?: (secretToken: string) => void;
  onOpenMidtransSettings?: () => void;
}

interface AdFormState {
  sponsorName: string;
  title: string;
  description: string;
  imageUrl: string;
  mobileImageUrl: string;
  targetUrl: string;
  openNewTab: boolean;
  openOnClose: boolean;
  ctaText: string;
  placements: AdPlacement[];
  sizePreset: string;
  desktopWidth: string;
  desktopHeight: string;
  useCustomPosition: boolean;
  canvasX: number;
  canvasY: number;
  aspectRatio: AspectRatioOption;
  popupBackdrop: boolean;
  alignment: AdAlignment;
  objectFit: 'cover' | 'contain';
  frequency: AdFrequency;
  middleAfterParagraph: number;
  targetCategory: string;
  targetArticleSlugs: string[];
  priority: number;
  weight: number;
  maxImpressions: number;
  startDate: string;
  endDate: string;
  isActive: boolean;
}

const DEFAULT_AD_FORM: AdFormState = {
  sponsorName: '',
  title: '',
  description: '',
  imageUrl: '',
  mobileImageUrl: '',
  targetUrl: '',
  openNewTab: true,
  openOnClose: true,
  ctaText: 'Kunjungi Link',
  placements: ['landing_popup'],
  sizePreset: 'compact_landing',
  desktopWidth: '920px',
  desktopHeight: 'auto',
  useCustomPosition: true,
  canvasX: 50,
  canvasY: 50,
  aspectRatio: '16:9',
  popupBackdrop: true,
  alignment: 'center',
  objectFit: 'cover',
  frequency: 'once_per_session',
  middleAfterParagraph: 2,
  targetCategory: '',
  targetArticleSlugs: [],
  priority: 100,
  weight: 3,
  maxImpressions: 0,
  startDate: '',
  endDate: '',
  isActive: true,
};

const PLACEMENT_LABEL_MAP: Record<string, string> = {
  article_all: 'Di Halaman Artikel',
  landing_all: 'Di Halaman Beranda',
  popup_all: 'Popup / Mengambang',
  all: 'Semua Area (Beranda, Artikel & Popup)',
  ...Object.fromEntries(AD_PLACEMENT_OPTIONS.map((opt) => [opt.key, opt.label])),
};

function formatCTR(clicks: number, impressions: number): string {
  if (!impressions) return '0.0%';
  return `${((clicks / impressions) * 100).toFixed(1)}%`;
}

export const AdManagerPanel: React.FC<AdManagerPanelProps> = ({
  token,
  ads,
  sponsorAds = [],
  users = [],
  categories,
  articles = [],
  activeRotationMode = 'weighted',
  onRefresh,
  onAdsChanged,
  onToast,
  onOpenReport,
  onOpenMidtransSettings,
}) => {
  const [mode, setMode] = useState<'list' | 'form'>('list');
  const [panelView, setPanelView] = useState<'campaigns' | 'legacy'>('campaigns');
  const [editingAd, setEditingAd] = useState<AdBanner | null>(null);
  const [form, setForm] = useState<AdFormState>(DEFAULT_AD_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [formError, setFormError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmResetId, setConfirmResetId] = useState<string | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [isDraggingBanner, setIsDraggingBanner] = useState(false);
  const [showImageUrlInput, setShowImageUrlInput] = useState(false);
  const [sourceFilter, setSourceFilter] = useState<'all' | 'pending' | 'active' | 'manual' | 'sponsor'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [updatingSponsorId, setUpdatingSponsorId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [fetchingLinkPreview, setFetchingLinkPreview] = useState(false);
  const [linkPreviewHint, setLinkPreviewHint] = useState<{
    type: 'info' | 'success' | 'warn';
    text: string;
  } | null>(null);
  const [autoFilledImageUrl, setAutoFilledImageUrl] = useState('');
  const lastPreviewedUrlRef = useRef('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFetchLinkPreview = useCallback(
    async (rawTarget: string, force = false) => {
      const trimmed = rawTarget.trim();
      if (!isValidHttpUrl(trimmed)) return;
      if (!force && lastPreviewedUrlRef.current === trimmed) return;

      lastPreviewedUrlRef.current = trimmed;
      setFetchingLinkPreview(true);
      setLinkPreviewHint({
        type: 'info',
        text: 'Mengambil foto pratinjau dari link tujuan...',
      });
      try {
        const preview = await fetchLinkPreview(trimmed);
        if (preview.imageUrl) {
          let applied = false;
          setForm((prev) => {
            const currentImg = prev.imageUrl.trim();
            const isCustomImg =
              Boolean(currentImg) && currentImg !== autoFilledImageUrl;
            if (!force && isCustomImg) {
              return prev;
            }
            applied = true;
            return { ...prev, imageUrl: preview.imageUrl };
          });
          if (applied) {
            setAutoFilledImageUrl(preview.imageUrl);
            setLinkPreviewHint({
              type: 'success',
              text: 'Screenshot landing page diisi otomatis dari link tujuan. Anda tetap bisa menggantinya dengan gambar lain.',
            });
          } else {
            setLinkPreviewHint({
              type: 'info',
              text: 'Gambar kustom Anda tetap dipertahankan. Klik "Ambil Foto" jika ingin memakai foto dari link.',
            });
          }
        } else {
          setLinkPreviewHint({
            type: 'warn',
            text: 'Link tidak memiliki foto pratinjau (og:image). Silakan unggah gambar secara manual.',
          });
        }
      } catch (err: unknown) {
        setLinkPreviewHint({
          type: 'warn',
          text:
            err instanceof Error
              ? err.message
              : 'Gagal mengambil foto dari link tujuan.',
        });
      } finally {
        setFetchingLinkPreview(false);
      }
    },
    [autoFilledImageUrl]
  );

  useEffect(() => {
    if (mode !== 'form') return;
    const trimmed = form.targetUrl.trim();
    if (!isValidHttpUrl(trimmed) || lastPreviewedUrlRef.current === trimmed) {
      return;
    }
    const timer = window.setTimeout(() => {
      handleFetchLinkPreview(trimmed, false);
    }, 650);
    return () => window.clearTimeout(timer);
  }, [mode, form.targetUrl, handleFetchLinkPreview]);

  const activeManualCount = ads.filter((a) => a.isActive).length;
  const activeSponsorCount = sponsorAds.filter((a) => a.status === 'active').length;
  const pendingSponsorCount = sponsorAds.filter((a) => a.status === 'pending').length;
  const totalAdsCount = ads.length + sponsorAds.length;
  const totalActiveCount = activeManualCount + activeSponsorCount;
  const totalImpressions =
    ads.reduce((sum, a) => sum + (a.impressions || 0), 0) +
    sponsorAds.reduce((sum, a) => sum + (a.impressions || 0), 0);
  const totalClicks =
    ads.reduce((sum, a) => sum + (a.clicks || 0), 0) +
    sponsorAds.reduce((sum, a) => sum + (a.clicks || 0), 0);
  const totalCloses = ads.reduce((sum, a) => sum + (a.closes || 0), 0);

  const rotationLabel =
    activeRotationMode === 'random'
      ? 'Acak Berimbang'
      : activeRotationMode === 'capped'
        ? 'Batas Kuota Tayang'
        : 'Bobot Paket (Weighted)';

  const handleManualRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const handleUpdateSponsorAd = async (
    id: string,
    payload: {
      status?: string;
      paymentStatus?: string;
      weight?: number;
      maxImpressions?: number;
    }
  ) => {
    setUpdatingSponsorId(id);
    try {
      const res = await fetch(`/api/admin/ads/${encodeURIComponent(id)}/status`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memperbarui iklan sponsor');
      onToast('Status & bobot iklan sponsor berhasil diperbarui.');
      await onRefresh();
      onAdsChanged?.();
    } catch (err: unknown) {
      onToast(err instanceof Error ? err.message : 'Gagal memperbarui iklan sponsor');
    } finally {
      setUpdatingSponsorId(null);
    }
  };

  type UnifiedAdItem =
    | { kind: 'manual'; sortRank: number; createdAtMs: number; ad: AdBanner }
    | { kind: 'sponsor'; sortRank: number; createdAtMs: number; sp: SponsorAd };

  const unifiedAds = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list: UnifiedAdItem[] = [];

    for (const ad of ads) {
      if (q) {
        const hay = `${ad.title} ${ad.sponsorName} ${ad.targetUrl} ${ad.targetCategory}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      if (sourceFilter === 'sponsor' || sourceFilter === 'pending') continue;
      if (sourceFilter === 'active' && !ad.isActive) continue;
      list.push({
        kind: 'manual',
        sortRank: ad.isActive ? 1 : 2,
        createdAtMs: ad.createdAt ? new Date(ad.createdAt).getTime() : 0,
        ad,
      });
    }

    for (const sp of sponsorAds) {
      if (q) {
        const hay = `${sp.title} ${sp.sponsorName} ${sp.picName} ${sp.orderId} ${sp.targetUrl}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      if (sourceFilter === 'manual') continue;
      if (sourceFilter === 'pending' && sp.status !== 'pending') continue;
      if (sourceFilter === 'active' && sp.status !== 'active') continue;
      const rank = sp.status === 'pending' ? 0 : sp.status === 'active' ? 1 : 2;
      list.push({
        kind: 'sponsor',
        sortRank: rank,
        createdAtMs: sp.createdAt ? new Date(sp.createdAt).getTime() : 0,
        sp,
      });
    }

    return list.sort((a, b) => {
      if (a.sortRank !== b.sortRank) return a.sortRank - b.sortRank;
      return b.createdAtMs - a.createdAtMs;
    });
  }, [ads, sponsorAds, sourceFilter, searchQuery]);

  const openCreateForm = () => {
    setEditingAd(null);
    setForm(DEFAULT_AD_FORM);
    setFormError('');
    setAutoFilledImageUrl('');
    setLinkPreviewHint(null);
    lastPreviewedUrlRef.current = '';
    setMode('form');
  };

  const openEditForm = (ad: AdBanner) => {
    setEditingAd(ad);
    setForm({
      sponsorName: ad.sponsorName || '',
      title: ad.title,
      description: ad.description || '',
      imageUrl: ad.imageUrl,
      mobileImageUrl: ad.mobileImageUrl || '',
      targetUrl: ad.targetUrl,
      openNewTab: ad.openNewTab,
      openOnClose: Boolean(ad.openOnClose),
      ctaText: ad.ctaText || 'Kunjungi Link',
      placements: ad.placements?.length ? ad.placements : ['landing_popup'],
      sizePreset: ad.sizePreset || 'custom',
      desktopWidth: ad.desktopWidth || '100%',
      desktopHeight: ad.desktopHeight || '200px',
      useCustomPosition: Boolean(ad.useCustomPosition),
      canvasX: ad.canvasX ?? 50,
      canvasY: ad.canvasY ?? 50,
      aspectRatio: (ad.aspectRatio as AspectRatioOption) || 'free',
      popupBackdrop: ad.popupBackdrop !== false,
      alignment: ad.alignment || 'center',
      objectFit: ad.objectFit || 'cover',
      frequency: ad.frequency || 'once_per_session',
      middleAfterParagraph: ad.middleAfterParagraph || 2,
      targetCategory: ad.targetCategory || '',
      targetArticleSlugs: ad.targetArticleSlugs || [],
      priority: ad.priority ?? 50,
      weight: ad.weight || 1,
      maxImpressions: ad.maxImpressions || 0,
      startDate: ad.startDate ? new Date(ad.startDate).toISOString().slice(0, 10) : '',
      endDate: ad.endDate ? new Date(ad.endDate).toISOString().slice(0, 10) : '',
      isActive: ad.isActive,
    });
    setFormError('');
    setAutoFilledImageUrl('');
    setLinkPreviewHint(null);
    lastPreviewedUrlRef.current = (ad.targetUrl || '').trim();
    setMode('form');
  };

  const handleBannerFile = async (file: File) => {
    setUploadingImage(true);
    setFormError('');
    try {
      const uploaded = await uploadImageAsWebP(file, { authToken: token });
      if (uploaded.url) {
        setAutoFilledImageUrl('');
        setLinkPreviewHint(null);
        setForm((prev) => ({ ...prev, imageUrl: uploaded.url }));
        onToast(
          `Gambar iklan dikonversi ke WebP (${formatFileBytes(uploaded.webpSize)}) & diunggah.`
        );
      }
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Gagal mengunggah gambar');
    } finally {
      setUploadingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleImageFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await handleBannerFile(file);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.imageUrl.trim()) {
      setFormError('Silakan unggah atau masukkan gambar banner iklan terlebih dahulu.');
      return;
    }
    setSubmitting(true);
    setFormError('');
    try {
      const url = editingAd ? `/api/admin/ads/${editingAd.id}` : '/api/admin/ads';
      const method = editingAd ? 'PUT' : 'POST';
      const payload = {
        ...form,
        weight: Math.max(1, Number(form.weight) || 1),
        maxImpressions: Math.max(0, Number(form.maxImpressions) || 0),
        startDate: form.startDate ? new Date(`${form.startDate}T00:00:00Z`).toISOString() : null,
        endDate: form.endDate ? new Date(`${form.endDate}T23:59:59Z`).toISOString() : null,
        priority:
          editingAd && editingAd.id.startsWith('ad-dagang-')
            ? form.priority
            : Math.max(form.priority || 100, 100),
      };
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan iklan');

      onToast(editingAd ? 'Pengaturan iklan diperbarui.' : 'Iklan baru berhasil dibuat.');
      setMode('list');
      setEditingAd(null);
      await onRefresh();
      onAdsChanged?.();
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Terjadi kesalahan saat menyimpan');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (ad: AdBanner) => {
    try {
      const res = await fetch(`/api/admin/ads/${ad.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ ...ad, isActive: !ad.isActive }),
      });
      if (!res.ok) throw new Error('Gagal mengubah status iklan');
      onToast(ad.isActive ? 'Iklan dinonaktifkan.' : 'Iklan diaktifkan.');
      await onRefresh();
      onAdsChanged?.();
    } catch (err: unknown) {
      onToast(err instanceof Error ? err.message : 'Gagal memperbarui status');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/ads/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Gagal menghapus iklan');
      setConfirmDeleteId(null);
      onToast('Iklan berhasil dihapus.');
      await onRefresh();
      onAdsChanged?.();
    } catch (err: unknown) {
      onToast(err instanceof Error ? err.message : 'Gagal menghapus iklan');
    }
  };

  const handleResetStats = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/ads/${id}/reset-stats`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Gagal mereset statistik');
      setConfirmResetId(null);
      onToast('Statistik tayang & klik direset ke 0.');
      await onRefresh();
    } catch (err: unknown) {
      onToast(err instanceof Error ? err.message : 'Gagal mereset statistik');
    }
  };

  if (mode === 'form') {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setMode('list')}
            className="min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#EAECF0] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#344054] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Kembali ke Daftar Iklan</span>
          </button>
          <span className="text-xs font-semibold text-[#667085]">
            {editingAd ? `Mengedit: ${editingAd.title}` : 'Buat Slot Iklan Baru'}
          </span>
        </div>

        {formError && (
          <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs sm:text-sm flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{formError}</span>
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-5">
            {/* Section 1: Konten & Link */}
            <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-[#EAECF0] pb-3">
                <div>
                  <h3 className="text-sm font-bold text-[#101828]">1. Informasi Iklan & Link Tujuan</h3>
                  <p className="text-xs text-[#667085]">
                    Tentukan gambar promo, teks ajakan, dan URL tujuan saat iklan diklik.
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#101828] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={form.isActive}
                    onChange={(e) => setForm((p) => ({ ...p, isActive: e.target.checked }))}
                    className="w-4 h-4 rounded border-[#D0D5DD] accent-[#101828]"
                  />
                  <span>Aktif Tayang</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#344054] mb-1">
                    Judul Promo / Iklan
                  </label>
                  <input
                    type="text"
                    required
                    value={form.title}
                    onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder="Contoh: Aplikasi Dagang — Solusi Kasir & Pembukuan UMKM"
                    className="w-full min-h-[42px] px-3.5 py-2 text-sm border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-xs font-semibold text-[#344054]">
                      Link Tujuan (Target URL)
                    </label>
                    {isValidHttpUrl(form.targetUrl) && (
                      <button
                        type="button"
                        disabled={fetchingLinkPreview}
                        onClick={() => handleFetchLinkPreview(form.targetUrl, true)}
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg border border-[#EAECF0] bg-[#F9FAFB] hover:bg-[#F2F4F7] text-[11px] font-semibold text-[#344054] cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`w-3 h-3 ${fetchingLinkPreview ? 'animate-spin' : ''}`}
                        />
                        <span>{fetchingLinkPreview ? 'Mengambil...' : 'Ambil Foto dari Link'}</span>
                      </button>
                    )}
                  </div>
                  <input
                    type="url"
                    required
                    value={form.targetUrl}
                    onChange={(e) => setForm((p) => ({ ...p, targetUrl: e.target.value }))}
                    onBlur={() => handleFetchLinkPreview(form.targetUrl, false)}
                    placeholder="https://aplikasidagang.co.id/"
                    className="w-full min-h-[42px] px-3.5 py-2 text-sm border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828] font-mono text-xs sm:text-sm"
                  />
                  {linkPreviewHint && (
                    <p
                      className={`mt-1.5 text-[11px] leading-snug ${
                        linkPreviewHint.type === 'success'
                          ? 'text-[#027A48]'
                          : linkPreviewHint.type === 'warn'
                          ? 'text-[#B54708]'
                          : 'text-[#475467]'
                      }`}
                    >
                      {linkPreviewHint.text}
                    </p>
                  )}
                </div>

                <div className="sm:col-span-2 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-xs font-semibold text-[#344054]">
                      Gambar Banner Iklan *
                    </label>
                    <div className="flex items-center gap-1.5">
                      {form.imageUrl.trim() && (
                        <button
                          type="button"
                          disabled={uploadingImage}
                          onClick={() => {
                            setAutoFilledImageUrl('');
                            setLinkPreviewHint(null);
                            setForm((p) => ({ ...p, imageUrl: '' }));
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#EAECF0] bg-white hover:bg-[#FEF3F2] hover:border-[#FECDCA] text-xs font-medium text-[#667085] hover:text-[#B42318] cursor-pointer disabled:opacity-50"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Hapus</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={uploadingImage}
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#344054] cursor-pointer disabled:opacity-60"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>{uploadingImage ? 'Mengunggah...' : 'Pilih Gambar'}</span>
                      </button>
                    </div>
                  </div>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleImageFileChange}
                    className="hidden"
                  />

                  <div
                    onDragEnter={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setIsDraggingBanner(true);
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setIsDraggingBanner(true);
                    }}
                    onDragLeave={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setIsDraggingBanner(false);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setIsDraggingBanner(false);
                      const dropped = e.dataTransfer.files?.[0];
                      if (dropped) handleBannerFile(dropped);
                    }}
                    onClick={() => {
                      if (!uploadingImage) fileInputRef.current?.click();
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if ((e.key === 'Enter' || e.key === ' ') && !uploadingImage) {
                        e.preventDefault();
                        fileInputRef.current?.click();
                      }
                    }}
                    className={`relative aspect-[16/9] max-h-56 w-full rounded-xl overflow-hidden border-2 border-dashed transition-colors flex items-center justify-center cursor-pointer group ${
                      isDraggingBanner
                        ? 'border-[#0C111D] bg-[#F2F4F7]'
                        : 'border-[#D0D5DD] hover:border-[#98A2B3] bg-[#F9FAFB]'
                    }`}
                  >
                    {form.imageUrl.trim() ? (
                      <>
                        <img
                          src={form.imageUrl}
                          alt="Preview banner iklan"
                          className="w-full h-full object-cover"
                        />
                        <div
                          className={`absolute inset-0 flex flex-col items-center justify-center gap-1.5 px-4 text-center transition-opacity ${
                            isDraggingBanner || uploadingImage
                              ? 'opacity-100 bg-[#0C111D]/70 text-white'
                              : 'opacity-0 group-hover:opacity-100 bg-[#0C111D]/55 text-white'
                          }`}
                        >
                          <Upload className="w-5 h-5" />
                          <span className="text-xs font-semibold">
                            {uploadingImage
                              ? 'Mengonversi ke WebP & mengunggah...'
                              : 'Drop gambar di sini atau klik untuk ganti'}
                          </span>
                        </div>
                      </>
                    ) : (
                      <div className="flex flex-col items-center gap-1.5 text-[#667085] px-4 text-center">
                        <ImageIcon className="w-6 h-6" />
                        <span className="text-xs font-semibold text-[#344054]">
                          {uploadingImage
                            ? 'Mengonversi ke WebP & mengunggah...'
                            : 'Drag & drop gambar banner atau klik untuk pilih file'}
                        </span>
                        <span className="text-[11px] text-[#667085]">
                          Otomatis dikonversi ke WebP agar ringan
                        </span>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowImageUrlInput((prev) => !prev)}
                    className="text-xs font-medium text-[#475467] hover:text-[#101828] underline cursor-pointer"
                  >
                    {showImageUrlInput ? 'Sembunyikan input URL' : 'atau tempel link URL gambar'}
                  </button>

                  {showImageUrlInput && (
                    <input
                      type="text"
                      value={form.imageUrl}
                      onChange={(e) => {
                        setAutoFilledImageUrl('');
                        setLinkPreviewHint(null);
                        setForm((p) => ({ ...p, imageUrl: e.target.value }));
                      }}
                      placeholder="https://contoh.com/banner.webp"
                      className="w-full min-h-[42px] px-3.5 py-2 text-sm border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
                    />
                  )}
                </div>

                <div className="sm:col-span-2">
                  <button
                    type="button"
                    onClick={() => setShowAdvanced((prev) => !prev)}
                    className="text-xs font-semibold text-[#475467] hover:text-[#101828] underline cursor-pointer"
                  >
                    {showAdvanced
                      ? 'Sembunyikan opsi tambahan'
                      : 'Atur opsi tambahan (deskripsi, teks tombol, gambar HP)'}
                  </button>
                </div>

                {showAdvanced && (
                  <>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-[#344054] mb-1">
                        Deskripsi Singkat (Opsional)
                      </label>
                      <input
                        type="text"
                        value={form.description}
                        onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                        placeholder="Ringkasan singkat promo..."
                        className="w-full min-h-[42px] px-3.5 py-2 text-sm border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#344054] mb-1">
                        Teks Tombol CTA
                      </label>
                      <input
                        type="text"
                        value={form.ctaText}
                        onChange={(e) => setForm((p) => ({ ...p, ctaText: e.target.value }))}
                        placeholder="Kunjungi Website"
                        className="w-full min-h-[42px] px-3.5 py-2 text-sm border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#344054] mb-1">
                        URL Gambar Versi HP (Opsional)
                      </label>
                      <input
                        type="text"
                        value={form.mobileImageUrl}
                        onChange={(e) => setForm((p) => ({ ...p, mobileImageUrl: e.target.value }))}
                        placeholder="Kosongkan jika sama dengan desktop"
                        className="w-full min-h-[42px] px-3.5 py-2 text-sm border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
                      />
                    </div>
                  </>
                )}

                {/* Paket Sponsor, Bobot Rotasi & Kuota (Selalu Terlihat) */}
                <div className="sm:col-span-2 pt-3 mt-1 border-t border-[#EAECF0] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-[#344054] mb-1">
                      Nama Klien / Sponsor
                    </label>
                    <input
                      type="text"
                      value={form.sponsorName}
                      onChange={(e) => setForm((p) => ({ ...p, sponsorName: e.target.value }))}
                      placeholder="PT Aplikasi Dagang"
                      className="w-full min-h-[42px] px-3.5 py-2 text-sm border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#344054] mb-1">
                      Paket Bobot (Mode B)
                    </label>
                    <CustomSelect
                      value={form.weight}
                      onChange={(val) => setForm((p) => ({ ...p, weight: Number(val) }))}
                      ariaLabel="Paket Bobot"
                      className="w-full min-h-[42px] px-3 py-2 text-xs sm:text-sm border border-[#D0D5DD] rounded-xl bg-white"
                      options={[
                        { value: '1', label: 'Silver — 1x' },
                        { value: '3', label: 'Gold — 3x' },
                        { value: '5', label: 'Platinum — 5x' },
                      ]}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#344054] mb-1">
                      Kuota Tayang (Mode C)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={form.maxImpressions}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          maxImpressions: Math.max(0, Number(e.target.value) || 0),
                        }))
                      }
                      placeholder="0 = Unlimited"
                      className="w-full min-h-[42px] px-3.5 py-2 text-sm border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-semibold text-[#344054] mb-1">
                        Mulai
                      </label>
                      <CustomDatePicker
                        mode="date"
                        value={form.startDate}
                        onChange={(val) => setForm((p) => ({ ...p, startDate: val }))}
                        ariaLabel="Tanggal Mulai"
                        className="w-full min-h-[42px] px-2.5 py-2 text-xs border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#344054] mb-1">
                        Berakhir
                      </label>
                      <CustomDatePicker
                        mode="date"
                        value={form.endDate}
                        onChange={(val) => setForm((p) => ({ ...p, endDate: val }))}
                        ariaLabel="Tanggal Berakhir"
                        className="w-full min-h-[42px] px-2.5 py-2 text-xs border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Section 2: Interactive Laptop POV Drag & Resize Canvas */}
            <DesktopAdPositioner
              categories={categories}
              articles={articles}
              value={{
                imageUrl: form.imageUrl,
                mobileImageUrl: form.mobileImageUrl,
                title: form.title,
                targetUrl: form.targetUrl,
                ctaText: form.ctaText,
                openNewTab: form.openNewTab,
                openOnClose: form.openOnClose,
                placements: form.placements,
                desktopWidth: form.desktopWidth,
                desktopHeight: form.desktopHeight,
                useCustomPosition: form.useCustomPosition,
                canvasX: form.canvasX,
                canvasY: form.canvasY,
                aspectRatio: form.aspectRatio,
                popupBackdrop: form.popupBackdrop,
                alignment: form.alignment,
                objectFit: form.objectFit,
                frequency: form.frequency,
                middleAfterParagraph: form.middleAfterParagraph,
                targetCategory: form.targetCategory,
                targetArticleSlugs: form.targetArticleSlugs,
              }}
              onChange={(patch) =>
                setForm((prev) => ({
                  ...prev,
                  ...patch,
                  ...(patch.desktopWidth || patch.desktopHeight ? { sizePreset: 'custom' } : {}),
                }))
              }
            />

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setMode('list')}
                className="min-h-[44px] px-5 py-2 rounded-xl border border-[#D0D5DD] bg-white text-xs sm:text-sm font-semibold text-[#344054] hover:bg-[#F9FAFB] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[44px] px-6 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs sm:text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {submitting
                  ? 'Menyimpan...'
                  : editingAd
                    ? 'Simpan Perubahan Iklan'
                    : 'Terbitkan Iklan'}
              </button>
            </div>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="inline-flex flex-wrap gap-1.5 rounded-2xl border border-[#EAECF0] bg-white p-1.5">
        <button
          type="button"
          onClick={() => setPanelView('campaigns')}
          className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
            panelView === 'campaigns'
              ? 'bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white'
              : 'text-[#475467] hover:bg-[#F9FAFB]'
          }`}
        >
          Antrean Review &amp; Kampanye Iklan
        </button>
        <button
          type="button"
          onClick={() => setPanelView('legacy')}
          className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
            panelView === 'legacy'
              ? 'bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white'
              : 'text-[#475467] hover:bg-[#F9FAFB]'
          }`}
        >
          Banner Manual &amp; Sponsor Lama ({totalAdsCount})
        </button>
      </div>

      {panelView === 'campaigns' ? (
        <AdminAdCampaignsSection
          token={token}
          onToast={onToast}
          onAdsChanged={onAdsChanged}
        />
      ) : (
        <>
      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[#667085]">
            <span>Iklan Aktif</span>
            <BarChart3 className="w-4 h-4 text-[#101828]" />
          </div>
          <div className="text-2xl font-bold text-[#101828] mt-2">
            {totalActiveCount}{' '}
            <span className="text-sm font-medium text-[#667085]">/ {totalAdsCount}</span>
          </div>
          <div className="text-[11px] text-[#667085] mt-1">
            {activeManualCount} manual • {activeSponsorCount} sponsor aktif
          </div>
        </div>

        <button
          type="button"
          onClick={() => setSourceFilter(pendingSponsorCount > 0 ? 'pending' : 'sponsor')}
          className={`text-left rounded-2xl border p-4 sm:p-5 transition-colors cursor-pointer ${
            pendingSponsorCount > 0
              ? 'bg-[#FFFAEB]/50 border-[#FEDF89] hover:border-[#F79009]'
              : 'bg-white border-[#EAECF0] hover:border-[#D0D5DD]'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-medium text-[#667085]">
            <span>Menunggu Review</span>
            <Clock
              className={`w-4 h-4 ${pendingSponsorCount > 0 ? 'text-[#B54708]' : 'text-[#667085]'}`}
            />
          </div>
          <div
            className={`text-2xl font-bold mt-2 ${
              pendingSponsorCount > 0 ? 'text-[#B54708]' : 'text-[#101828]'
            }`}
          >
            {pendingSponsorCount}
          </div>
          <div className="text-[11px] text-[#667085] mt-1">
            {pendingSponsorCount > 0
              ? 'Klik untuk review sponsor baru'
              : 'Tidak ada pengajuan pending'}
          </div>
        </button>

        <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[#667085]">
            <span>Total Tayang &amp; Klik</span>
            <Eye className="w-4 h-4 text-[#101828]" />
          </div>
          <div className="text-2xl font-bold text-[#101828] mt-2">
            {totalImpressions.toLocaleString('id-ID')}
          </div>
          <div className="text-[11px] text-[#027A48] font-medium mt-1">
            {totalClicks.toLocaleString('id-ID')} klik link • {totalCloses.toLocaleString('id-ID')}×
            tutup
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[#667085]">
            <span>Rata-Rata CTR</span>
            <MousePointerClick className="w-4 h-4 text-[#101828]" />
          </div>
          <div className="text-2xl font-bold text-[#101828] mt-2">
            {formatCTR(totalClicks, totalImpressions)}
          </div>
          <div className="text-[11px] text-[#667085] mt-1 flex items-center justify-between gap-2">
            <span className="truncate">Rotasi: {rotationLabel}</span>
            {onOpenMidtransSettings && (
              <button
                type="button"
                onClick={onOpenMidtransSettings}
                className="font-semibold text-[#101828] underline hover:no-underline shrink-0 cursor-pointer"
              >
                Ubah
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Unified Toolbar + Filter + Search */}
      <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[#101828]">
              Daftar Semua Iklan (Manual &amp; Sponsor)
            </h2>
            <p className="text-xs text-[#667085]">
              Seluruh iklan manual dan pengajuan sponsor berbayar ditampilkan dalam satu tempat yang sama.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleManualRefresh}
              className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-[#344054] text-xs font-semibold transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={openCreateForm}
              className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Iklan Manual</span>
            </button>
          </div>
        </div>

        <div className="pt-3 border-t border-[#F2F4F7] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: `Semua (${totalAdsCount})` },
                { id: 'pending', label: `Menunggu Review (${pendingSponsorCount})` },
                { id: 'active', label: `Aktif (${totalActiveCount})` },
                { id: 'manual', label: `Manual (${ads.length})` },
                { id: 'sponsor', label: `Sponsor Midtrans (${sponsorAds.length})` },
              ] as const
            ).map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setSourceFilter(chip.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  sourceFilter === chip.id
                    ? 'bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white border-[#0C111D]'
                    : 'bg-white text-[#475467] border-[#D0D5DD] hover:bg-[#F9FAFB]'
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>

          <div className="relative w-full lg:w-72">
            <Search className="w-4 h-4 text-[#667085] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari judul, pengiklan, order ID..."
              className="w-full min-h-[38px] pl-9 pr-8 py-1.5 text-xs rounded-xl border border-[#D0D5DD] bg-[#F9FAFB] focus:bg-white focus:border-[#0C111D] outline-none text-[#101828]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Hapus pencarian"
                className="p-1 text-[#667085] hover:text-[#101828] absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Unified Ads List */}
      {unifiedAds.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#EAECF0] p-10 text-center space-y-3">
          <p className="text-sm font-semibold text-[#101828]">
            {totalAdsCount === 0
              ? 'Belum ada iklan manual maupun sponsor terdaftar'
              : 'Tidak ada iklan yang cocok dengan filter atau pencarian'}
          </p>
          <p className="text-xs text-[#667085]">
            {totalAdsCount === 0
              ? 'Buat iklan manual atau tunggu pengiklan mengirim pengajuan dari tombol "Pasang Iklan".'
              : 'Coba ubah filter status atau bersihkan kata kunci pencarian.'}
          </p>
          <div className="flex items-center justify-center gap-2">
            {sourceFilter !== 'all' || searchQuery ? (
              <button
                type="button"
                onClick={() => {
                  setSourceFilter('all');
                  setSearchQuery('');
                }}
                className="min-h-[38px] px-4 py-2 rounded-xl border border-[#D0D5DD] bg-white text-[#344054] text-xs font-semibold cursor-pointer"
              >
                Tampilkan Semua Iklan
              </button>
            ) : (
              <button
                type="button"
                onClick={openCreateForm}
                className="min-h-[38px] px-4 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold cursor-pointer"
              >
                + Buat Iklan Pertama
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {unifiedAds.map((item) => {
            if (item.kind === 'sponsor') {
              const sp = item.sp;
              const ctr = formatCTR(sp.clicks || 0, sp.impressions || 0);
              const busy = updatingSponsorId === sp.id;
              const remainingQuota =
                sp.maxImpressions > 0
                  ? Math.max(0, sp.maxImpressions - (sp.impressions || 0))
                  : null;
              const statusBadge =
                sp.status === 'active'
                  ? { label: 'Aktif', cls: 'bg-[#ECFDF3] text-[#027A48] border-[#ABEFC6]' }
                  : sp.status === 'rejected'
                    ? { label: 'Ditolak', cls: 'bg-[#FEF3F2] text-[#B42318] border-[#FECDCA]' }
                    : sp.status === 'completed'
                      ? { label: 'Selesai', cls: 'bg-[#F2F4F7] text-[#344054] border-[#EAECF0]' }
                      : { label: 'Menunggu Review', cls: 'bg-[#FFFAEB] text-[#B54708] border-[#FEDF89]' };

              return (
                <div
                  key={`sp-${sp.id}`}
                  className={`bg-white rounded-2xl border p-4 sm:p-5 space-y-3 transition-colors ${
                    sp.status === 'pending'
                      ? 'border-[#FEDF89] hover:border-[#F79009]'
                      : 'border-[#EAECF0] hover:border-[#D0D5DD]'
                  }`}
                >
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                    <div className="flex flex-col sm:flex-row gap-4 min-w-0 flex-1">
                      <div className="w-full sm:w-44 h-28 rounded-xl overflow-hidden border border-[#EAECF0] bg-[#F2F4F7] shrink-0">
                        <img
                          src={sp.imageUrl}
                          alt={sp.title}
                          className="w-full h-full object-cover"
                        />
                      </div>

                      <div className="min-w-0 space-y-2 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#EFF8FF] text-[#175CD3] border border-[#B2DDFF]">
                            SPONSOR • {sp.packageName}
                          </span>
                          <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#F9FAFB] text-[#101828] border border-[#D0D5DD]">
                            Rp {(sp.price || 0).toLocaleString('id-ID')}
                          </span>
                          <span
                            className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border inline-flex items-center gap-1 ${statusBadge.cls}`}
                          >
                            {sp.status === 'pending' && <Clock className="w-3 h-3" />}
                            {statusBadge.label}
                          </span>
                          <span
                            className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                              sp.paymentStatus === 'paid'
                                ? 'bg-[#ECFDF3] text-[#027A48] border-[#ABEFC6]'
                                : sp.paymentStatus === 'failed' || sp.status === 'rejected'
                                  ? 'bg-[#FEF3F2] text-[#B42318] border-[#FECDCA]'
                                  : 'bg-[#F9FAFB] text-[#475467] border-[#EAECF0]'
                            }`}
                          >
                            {sp.paymentStatus === 'paid'
                              ? 'Lunas (Midtrans)'
                              : sp.paymentStatus === 'failed' || sp.status === 'rejected'
                                ? 'Pembayaran Ditolak'
                                : 'Belum Lunas'}
                          </span>
                          <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-[#F2F4F7] text-[#475467]">
                            {sp.orderId}
                          </span>
                        </div>

                        <h3 className="text-sm sm:text-base font-bold text-[#101828] truncate">
                          {sp.title}
                        </h3>

                        <p className="text-xs text-[#475467]">
                          Mitra: <strong>{sp.sponsorName}</strong> (PIC: {sp.picName} • {sp.email} • {sp.whatsapp})
                          {(() => {
                            const linked = sp.submittedBy
                              ? users.find((u) => u.id === sp.submittedBy)
                              : undefined;
                            return linked
                              ? ` • Akun: ${linked.name}`
                              : sp.submittedBy
                                ? ''
                                : ' • Tamu';
                          })()}
                        </p>

                        <div className="flex flex-wrap items-center gap-2">
                          <a
                            href={sp.targetUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#344054] hover:text-[#101828] hover:underline break-all"
                          >
                            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                            <span>{sp.targetUrl}</span>
                          </a>
                          <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-lg bg-[#F9FAFB] border border-[#EAECF0] text-[#344054]">
                            {sp.placement === 'all'
                              ? 'Semua Slot Artikel (In-Article + Sidebar)'
                              : PLACEMENT_LABEL_MAP[sp.placement] || sp.placement}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end justify-between gap-3 shrink-0">
                      <div className="grid grid-cols-4 gap-2 text-center bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2">
                        <div>
                          <div className="text-[10px] font-medium text-[#667085]">Tayang</div>
                          <div className="text-sm font-bold text-[#101828]">
                            {(sp.impressions || 0).toLocaleString('id-ID')}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] font-medium text-[#667085]">Klik</div>
                          <div className="text-sm font-bold text-[#027A48]">
                            {(sp.clicks || 0).toLocaleString('id-ID')}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] font-medium text-[#667085]">CTR</div>
                          <div className="text-sm font-bold text-[#101828]">{ctr}</div>
                        </div>
                        <div>
                          <div className="text-[10px] font-medium text-[#667085]">Sisa</div>
                          <div className="text-sm font-bold text-[#475467]">
                            {remainingQuota !== null
                              ? remainingQuota.toLocaleString('id-ID')
                              : '∞'}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <CustomSelect
                          ariaLabel="Bobot prioritas"
                          disabled={busy}
                          value={sp.weight}
                          onChange={(val) =>
                            handleUpdateSponsorAd(sp.id, { weight: Number(val) })
                          }
                          className="min-h-[36px] px-2.5 py-1 text-xs font-semibold border border-[#D0D5DD] rounded-lg bg-white text-[#344054]"
                          options={[
                            { value: '1', label: 'Bobot 1x' },
                            { value: '3', label: 'Bobot 3x' },
                            { value: '5', label: 'Bobot 5x' },
                            { value: '10', label: 'Bobot 10x' },
                          ]}
                        />

                        {sp.status !== 'active' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              handleUpdateSponsorAd(sp.id, {
                                status: 'active',
                                paymentStatus: 'paid',
                              })
                            }
                            className="min-h-[36px] inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Setujui &amp; Aktifkan</span>
                          </button>
                        )}

                        {sp.status !== 'rejected' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleUpdateSponsorAd(sp.id, { status: 'rejected' })}
                            className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#FECDCA] text-[#B42318] hover:bg-[#FEF3F2] text-xs font-semibold cursor-pointer disabled:opacity-50"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Tolak</span>
                          </button>
                        )}

                        {onOpenReport && (
                          <button
                            type="button"
                            onClick={() => onOpenReport(sp.secretToken)}
                            className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#D0D5DD] bg-[#F9FAFB] hover:bg-[#F2F4F7] text-xs font-semibold text-[#344054] cursor-pointer"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>Laporan</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            }

            const ad = item.ad;
            const statEntries = Object.entries(ad.placementStats || {});
            return (
              <div
                key={`ad-${ad.id}`}
                className="bg-white rounded-2xl border border-[#EAECF0] p-4 sm:p-5 space-y-4 hover:border-[#D0D5DD] transition-colors"
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="flex flex-col sm:flex-row gap-4 min-w-0 flex-1">
                    <div className="w-full sm:w-44 h-28 rounded-xl overflow-hidden border border-[#EAECF0] bg-[#0B1220] shrink-0">
                      <img
                        src={ad.imageUrl}
                        alt={ad.title}
                        className="w-full h-full object-cover"
                      />
                    </div>

                    <div className="min-w-0 space-y-2 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#F2F4F7] text-[#344054] border border-[#EAECF0]">
                          MANUAL
                        </span>
                        <span
                          className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                            ad.isActive
                              ? 'bg-[#ECFDF3] text-[#027A48] border-[#ABEFC6]'
                              : 'bg-[#F2F4F7] text-[#475467] border-[#EAECF0]'
                          }`}
                        >
                          {ad.isActive ? 'Aktif' : 'Nonaktif'}
                        </span>
                        <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-[#F9FAFB] border border-[#EAECF0] text-[#344054]">
                          {ad.desktopWidth} × {ad.desktopHeight} (
                          {ad.useCustomPosition ? 'Melayang' : ad.alignment})
                        </span>
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-[#F9FAFB] border border-[#EAECF0] text-[#344054]">
                          Bobot {ad.weight || 1}x
                        </span>
                        {ad.maxImpressions && ad.maxImpressions > 0 ? (
                          <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-[#FFFAEB] text-[#B54708] border border-[#FEDF89]">
                            Kuota: {Math.max(0, ad.maxImpressions - (ad.impressions || 0)).toLocaleString('id-ID')} / {ad.maxImpressions.toLocaleString('id-ID')}
                          </span>
                        ) : null}
                        {(() => {
                          const mins = parseFrequencyMinutes(ad.frequency);
                          if (mins !== null) {
                            return (
                              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-[#F9FAFB] text-[#475467] border border-[#EAECF0]">
                                Ulang tiap {mins} menit
                              </span>
                            );
                          }
                          return null;
                        })()}
                        {ad.targetCategory && (
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-[#F9FAFB] text-[#344054] border border-[#EAECF0]">
                            Kategori: {ad.targetCategory}
                            {ad.targetArticleSlugs && ad.targetArticleSlugs.length > 0
                              ? ` (${ad.targetArticleSlugs.length} artikel)`
                              : ''}
                          </span>
                        )}
                      </div>

                      <h3 className="text-sm sm:text-base font-bold text-[#101828] truncate">
                        {ad.title}
                      </h3>

                      <a
                        href={ad.targetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#344054] hover:text-[#101828] hover:underline break-all"
                      >
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                        <span>{ad.targetUrl}</span>
                      </a>

                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {ad.placements.map((pl) => (
                          <span
                            key={pl}
                            className="text-[11px] font-medium px-2.5 py-0.5 rounded-lg bg-[#F9FAFB] border border-[#EAECF0] text-[#344054]"
                          >
                            {PLACEMENT_LABEL_MAP[pl] || pl}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end justify-between gap-3 shrink-0">
                    <div className="grid grid-cols-4 gap-2 text-center bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2">
                      <div>
                        <div className="text-[10px] font-medium text-[#667085]">Tayang</div>
                        <div className="text-sm font-bold text-[#101828]">
                          {ad.impressions.toLocaleString('id-ID')}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] font-medium text-[#667085]">Klik</div>
                        <div className="text-sm font-bold text-[#027A48]">
                          {ad.clicks.toLocaleString('id-ID')}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] font-medium text-[#667085]">CTR</div>
                        <div className="text-sm font-bold text-[#101828]">
                          {formatCTR(ad.clicks, ad.impressions)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] font-medium text-[#667085]">Tutup</div>
                        <div className="text-sm font-bold text-[#475467]">
                          {ad.closes.toLocaleString('id-ID')}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleToggleActive(ad)}
                        title={ad.isActive ? 'Nonaktifkan iklan' : 'Aktifkan iklan'}
                        className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#D0D5DD] text-xs font-semibold text-[#344054] hover:bg-[#F9FAFB] cursor-pointer"
                      >
                        <Power className="w-3.5 h-3.5" />
                        <span>{ad.isActive ? 'Matikan' : 'Aktifkan'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => openEditForm(ad)}
                        className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#D0D5DD] text-xs font-semibold text-[#344054] hover:bg-[#F9FAFB] cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Atur</span>
                      </button>

                      {confirmResetId === ad.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleResetStats(ad.id)}
                            className="min-h-[36px] px-2.5 py-1 rounded-lg bg-[#101828] text-white text-xs font-semibold cursor-pointer"
                          >
                            Reset 0
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmResetId(null)}
                            className="min-h-[36px] p-1.5 rounded-lg border border-[#D0D5DD] text-[#475467] cursor-pointer"
                            aria-label="Batal reset"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmResetId(ad.id)}
                          title="Reset hitungan tayang & klik ke 0"
                          className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#D0D5DD] text-xs font-semibold text-[#475467] hover:bg-[#F9FAFB] cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(ad.id)}
                        title="Hapus iklan"
                        className="min-h-[36px] inline-flex items-center justify-center px-2.5 py-1.5 rounded-lg border border-[#EAECF0] text-xs font-semibold text-[#475467] hover:text-[#B42318] hover:bg-[#FEF3F2] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>

                {statEntries.length > 0 && (
                  <div className="pt-3 border-t border-[#EAECF0] flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-semibold text-[#667085]">
                      Rincian per Posisi:
                    </span>
                    {statEntries.map(([plKey, st]) => (
                      <span
                        key={plKey}
                        className="text-[11px] px-2.5 py-1 rounded-lg bg-[#F9FAFB] border border-[#EAECF0] text-[#344054]"
                      >
                        <strong>{PLACEMENT_LABEL_MAP[plKey] || plKey}</strong>: {st.impressions}{' '}
                        tayang •{' '}
                        <span className="text-[#027A48] font-semibold">{st.clicks} klik</span> (
                        {formatCTR(st.clicks, st.impressions)})
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {confirmDeleteId && (() => {
        const targetAd = ads.find((a) => a.id === confirmDeleteId);
        if (!targetAd) return null;
        return (
          <DeleteConfirmModal
            isOpen
            title={`Hapus Iklan "${targetAd.title}"?`}
            description="Iklan ini akan dihapus permanen beserta statistik tayang dan kliknya."
            onCancel={() => setConfirmDeleteId(null)}
            onConfirm={() => handleDelete(targetAd.id)}
          />
        );
      })()}
        </>
      )}
    </div>
  );
};
