import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Plus,
  Pencil,
  Trash2,
  Power,
  CheckCircle2,
  AlertCircle,
  Upload,
  Shuffle,
  Award,
  Gauge,
  Save,
} from 'lucide-react';
import type { AdBanner, AdPlacement, AdRotationMode } from '../../types';
import { uploadImageAsWebP } from '../../utils/imageUpload';
import { CustomSelect } from '../ui/CustomSelect';
import { CustomDatePicker } from '../ui/CustomDatePicker';

interface AdManagerModalProps {
  isOpen: boolean;
  token: string;
  onClose: () => void;
  onChanged?: () => void;
}

interface SponsorFormState {
  id?: string;
  sponsorName: string;
  title: string;
  description: string;
  imageUrl: string;
  targetUrl: string;
  ctaText: string;
  placement: AdPlacement;
  weight: number;
  maxImpressions: number;
  startDate: string;
  endDate: string;
  isActive: boolean;
}

const EMPTY_FORM: SponsorFormState = {
  sponsorName: '',
  title: '',
  description: '',
  imageUrl: '',
  targetUrl: '',
  ctaText: 'Kunjungi Penawaran',
  placement: 'article_middle',
  weight: 3,
  maxImpressions: 0,
  startDate: '',
  endDate: '',
  isActive: true,
};

function toLocalDateInput(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

function tierBadge(weight = 1) {
  if (weight >= 5) {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-800 border border-indigo-200">
        Platinum ({weight}x)
      </span>
    );
  }
  if (weight >= 3) {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
        Gold ({weight}x)
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
      Silver ({weight}x)
    </span>
  );
}

export const AdManagerModal: React.FC<AdManagerModalProps> = ({
  isOpen,
  token,
  onClose,
  onChanged,
}) => {
  const [ads, setAds] = useState<AdBanner[]>([]);
  const [rotationMode, setRotationMode] = useState<AdRotationMode>('weighted');
  const [loading, setLoading] = useState(false);
  const [savingMode, setSavingMode] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<SponsorFormState>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const loadData = async () => {
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      const [adsRes, setRes] = await Promise.all([
        fetch('/api/admin/ads', { headers: { Authorization: `Bearer ${token}` } }),
        fetch('/api/admin/ads/settings', { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      const adsJson = await adsRes.json();
      const setJson = await setRes.json();
      if (!adsRes.ok) throw new Error(adsJson.error || 'Gagal memuat daftar iklan');
      setAds(adsJson.data || []);
      const modeVal = setJson.rotationMode || adsJson.rotationMode || 'weighted';
      setRotationMode(modeVal);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data iklan');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      setShowForm(false);
      setNotice('');
      loadData();
    }
  }, [isOpen, token]);

  if (!isOpen) return null;

  const handleModeChange = async (nextMode: AdRotationMode) => {
    setRotationMode(nextMode);
    setSavingMode(true);
    setError('');
    try {
      const res = await fetch('/api/admin/ads/settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ rotationMode: nextMode }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memperbarui mode rotasi');
      setNotice(
        `Mode rotasi diubah ke ${
          nextMode === 'random'
            ? 'Opsi A: Acak Berimbang'
            : nextMode === 'weighted'
              ? 'Opsi B: Bobot Paket (Tier)'
              : 'Opsi C: Batas Kuota Tayangan'
        }.`
      );
      onChanged?.();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan mode rotasi');
    } finally {
      setSavingMode(false);
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const uploaded = await uploadImageAsWebP(file, { authToken: token });
      if (uploaded.url) {
        setForm((p) => ({ ...p, imageUrl: uploaded.url }));
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal upload banner');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setShowForm(true);
    setError('');
  };

  const openEdit = (ad: AdBanner) => {
    const primaryPlacement =
      ad.placements?.[0] || 'article_middle';
    setForm({
      id: ad.id,
      sponsorName: ad.sponsorName || '',
      title: ad.title,
      description: ad.description || '',
      imageUrl: ad.imageUrl,
      targetUrl: ad.targetUrl,
      ctaText: ad.ctaText || 'Kunjungi Penawaran',
      placement: primaryPlacement,
      weight: ad.weight || 1,
      maxImpressions: ad.maxImpressions || 0,
      startDate: toLocalDateInput(ad.startDate),
      endDate: toLocalDateInput(ad.endDate),
      isActive: ad.isActive,
    });
    setShowForm(true);
    setError('');
  };

  const handleSaveSponsor = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const isEdit = Boolean(form.id);
      const existing = ads.find((a) => a.id === form.id);
      const url = isEdit ? `/api/admin/ads/${form.id}` : '/api/admin/ads';
      const method = isEdit ? 'PUT' : 'POST';

      const payload: Record<string, unknown> = {
        ...(existing || {}),
        sponsorName: form.sponsorName.trim(),
        title: form.title.trim(),
        description: form.description.trim(),
        imageUrl: form.imageUrl.trim(),
        targetUrl: form.targetUrl.trim(),
        ctaText: form.ctaText.trim() || 'Kunjungi Penawaran',
        placements: [form.placement],
        openNewTab: true,
        desktopWidth: existing?.desktopWidth || '100%',
        desktopHeight: existing?.desktopHeight || 'auto',
        useCustomPosition: false,
        weight: Math.max(1, Number(form.weight) || 1),
        maxImpressions: Math.max(0, Number(form.maxImpressions) || 0),
        isActive: form.isActive,
        startDate: form.startDate ? new Date(`${form.startDate}T00:00:00Z`).toISOString() : null,
        endDate: form.endDate ? new Date(`${form.endDate}T23:59:59Z`).toISOString() : null,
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
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan iklan sponsor');

      setShowForm(false);
      setNotice(isEdit ? 'Iklan sponsor diperbarui.' : 'Iklan sponsor baru ditambahkan.');
      await loadData();
      onChanged?.();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan sponsor');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggle = async (ad: AdBanner) => {
    try {
      const res = await fetch(`/api/admin/ads/${ad.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ ...ad, isActive: !ad.isActive }),
      });
      if (!res.ok) throw new Error('Gagal mengubah status');
      await loadData();
      onChanged?.();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah status');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/ads/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Gagal menghapus iklan');
      setNotice('Iklan sponsor dihapus.');
      await loadData();
      onChanged?.();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus iklan');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Manajemen & Rotasi Iklan Sponsor"
      className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-5 bg-[#101828]/60 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl max-h-[90vh] bg-white rounded-3xl border border-[#EAECF0] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#EAECF0] flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-[#101828]">
              Ad Rotation Server &amp; Manajemen Sponsor
            </h2>
            <p className="text-xs text-[#667085]">
              Pilih mode rotasi global (A/B/C), pantau CTR, dan atur paket atau kuota tayang sponsor.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-[#667085] hover:text-[#101828] hover:bg-[#F2F4F7] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {notice && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          {/* Top Section: Global Rotation Mode Radio Selector */}
          <div className="bg-[#F9FAFB] rounded-2xl border border-[#EAECF0] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[#344054]">
                Mode Rotasi Iklan Global {savingMode ? '(Menyimpan...)' : ''}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              {[
                {
                  key: 'random' as const,
                  title: 'Opsi A: Acak Berimbang (Equal)',
                  desc: 'Seluruh iklan aktif diundi acak dengan peluang tayang sama rata.',
                  icon: Shuffle,
                },
                {
                  key: 'weighted' as const,
                  title: 'Opsi B: Bobot Paket / Tier',
                  desc: 'Platinum (5x), Gold (3x), Silver (1x) mendapat porsi tampil sesuai paket.',
                  icon: Award,
                },
                {
                  key: 'capped' as const,
                  title: 'Opsi C: Batas Kuota Tayangan',
                  desc: 'Prioritas rasio kuota terendah; berhenti otomatis saat kuota terpenuhi.',
                  icon: Gauge,
                },
              ].map((opt) => {
                const Icon = opt.icon;
                const active = rotationMode === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    disabled={savingMode}
                    onClick={() => handleModeChange(opt.key)}
                    className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-2.5 ${
                      active
                        ? 'bg-[#101828] border-[#101828] text-white shadow-xs'
                        : 'bg-white border-[#EAECF0] text-[#344054] hover:border-[#D0D5DD]'
                    }`}
                  >
                    <Icon className="w-4 h-4 mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold">{opt.title}</div>
                      <div className={`text-[11px] mt-0.5 leading-relaxed ${active ? 'text-slate-300' : 'text-[#667085]'}`}>
                        {opt.desc}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {showForm ? (
            <form onSubmit={handleSaveSponsor} className="bg-white rounded-2xl border border-[#EAECF0] p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-[#EAECF0] pb-3">
                <h3 className="text-sm font-bold text-[#101828]">
                  {form.id ? 'Edit Iklan Sponsor' : 'Tambah Iklan Sponsor Baru'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="text-xs font-semibold text-[#667085] hover:text-[#101828] cursor-pointer"
                >
                  Batal
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#344054] mb-1">
                    Nama Klien / Sponsor
                  </label>
                  <input
                    type="text"
                    required
                    value={form.sponsorName}
                    onChange={(e) => setForm((p) => ({ ...p, sponsorName: e.target.value }))}
                    placeholder="Contoh: PT Aplikasi Dagang"
                    className="w-full min-h-[40px] px-3 py-1.5 text-sm border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#344054] mb-1">
                    Judul Iklan
                  </label>
                  <input
                    type="text"
                    required
                    value={form.title}
                    onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder="Judul penawaran..."
                    className="w-full min-h-[40px] px-3 py-1.5 text-sm border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#344054] mb-1">
                    Deskripsi Singkat (1-2 baris)
                  </label>
                  <input
                    type="text"
                    value={form.description}
                    onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                    placeholder="Ringkasan penawaran mitra..."
                    className="w-full min-h-[40px] px-3 py-1.5 text-sm border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#344054] mb-1">
                    Banner Image URL / Upload
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      required
                      value={form.imageUrl}
                      onChange={(e) => setForm((p) => ({ ...p, imageUrl: e.target.value }))}
                      className="flex-1 min-h-[40px] px-3 py-1.5 text-xs sm:text-sm border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
                    />
                    <input
                      ref={fileRef}
                      type="file"
                      accept="image/*"
                      onChange={handleUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => fileRef.current?.click()}
                      className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#D0D5DD] bg-[#F9FAFB] text-xs font-semibold text-[#344054] cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#344054] mb-1">
                    Target Redirect URL
                  </label>
                  <input
                    type="url"
                    required
                    value={form.targetUrl}
                    onChange={(e) => setForm((p) => ({ ...p, targetUrl: e.target.value }))}
                    className="w-full min-h-[40px] px-3 py-1.5 text-xs sm:text-sm border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#344054] mb-1">
                    Posisi Tayang
                  </label>
                  <CustomSelect
                    value={form.placement}
                    onChange={(val) => setForm((p) => ({ ...p, placement: val as AdPlacement }))}
                    ariaLabel="Posisi Tayang"
                    className="w-full min-h-[40px] px-3 py-1.5 text-xs sm:text-sm border border-[#D0D5DD] rounded-xl bg-white"
                    options={[
                      { value: 'article_middle', label: 'In-Article (Tengah Artikel)' },
                      { value: 'article_sidebar_middle', label: 'Sidebar Artikel (Kanan)' },
                      { value: 'article_top', label: 'Atas Artikel' },
                      { value: 'article_bottom', label: 'Bawah Artikel' },
                      { value: 'landing_top_leaderboard', label: 'Beranda Atas (Leaderboard)' },
                      { value: 'landing_below_hero', label: 'Beranda Bawah Hero' },
                      { value: 'landing_below_categories', label: 'Beranda Bawah Navigasi Kategori' },
                      { value: 'landing_between_grid', label: 'Beranda Tengah Daftar Kategori' },
                      { value: 'landing_after_categories', label: 'Beranda Setelah Kategori Terakhir' },
                      { value: 'bottom_sticky', label: 'Sticky Bawah Layar (Ala Kompas)' },
                    ]}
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
                    className="w-full min-h-[40px] px-3 py-1.5 text-xs sm:text-sm border border-[#D0D5DD] rounded-xl bg-white"
                    options={[
                      { value: '1', label: 'Silver — Bobot 1x' },
                      { value: '3', label: 'Gold — Bobot 3x' },
                      { value: '5', label: 'Platinum — Bobot 5x' },
                    ]}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#344054] mb-1">
                    Batas Kuota Tayang (Mode C, 0 = Unlimited)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={form.maxImpressions}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, maxImpressions: Math.max(0, Number(e.target.value) || 0) }))
                    }
                    className="w-full min-h-[40px] px-3 py-1.5 text-sm border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-semibold text-[#344054] mb-1">
                      Mulai Tayang
                    </label>
                    <CustomDatePicker
                      mode="date"
                      value={form.startDate}
                      onChange={(val) => setForm((p) => ({ ...p, startDate: val }))}
                      ariaLabel="Tanggal Mulai Tayang"
                      className="w-full min-h-[40px] px-2.5 py-1.5 text-xs border border-[#D0D5DD] rounded-xl"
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
                      className="w-full min-h-[40px] px-2.5 py-1.5 text-xs border border-[#D0D5DD] rounded-xl"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-[#EAECF0]">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#101828] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.isActive}
                    onChange={(e) => setForm((p) => ({ ...p, isActive: e.target.checked }))}
                    className="w-4 h-4 rounded accent-[#101828]"
                  />
                  <span>Iklan Aktif Tayang</span>
                </label>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[40px] inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{submitting ? 'Menyimpan...' : 'Simpan Iklan Sponsor'}</span>
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-bold text-[#101828]">
                  Tabel Analitik Pengiklan ({ads.length})
                </h3>
                <button
                  type="button"
                  onClick={openCreate}
                  className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Sponsor</span>
                </button>
              </div>

              <div className="overflow-x-auto rounded-2xl border border-[#EAECF0]">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#F9FAFB] border-b border-[#EAECF0] text-[11px] font-semibold text-[#667085] uppercase tracking-wider">
                      <th className="py-3 px-3.5">Sponsor &amp; Judul</th>
                      <th className="py-3 px-3">Posisi</th>
                      <th className="py-3 px-3">Paket</th>
                      <th className="py-3 px-3">Sisa Kuota</th>
                      <th className="py-3 px-3 text-right">Views</th>
                      <th className="py-3 px-3 text-right">Clicks</th>
                      <th className="py-3 px-3 text-right">CTR</th>
                      <th className="py-3 px-3">Status</th>
                      <th className="py-3 px-3.5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EAECF0] bg-white">
                    {loading ? (
                      <tr>
                        <td colSpan={9} className="py-8 text-center text-[#667085]">
                          Memuat data iklan...
                        </td>
                      </tr>
                    ) : ads.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="py-8 text-center text-[#667085]">
                          Belum ada pengiklan terdaftar.
                        </td>
                      </tr>
                    ) : (
                      ads.map((ad) => {
                        const ctr = ad.impressions
                          ? `${((ad.clicks / ad.impressions) * 100).toFixed(1)}%`
                          : '0.0%';
                        const maxImp = ad.maxImpressions || 0;
                        const remaining = Math.max(0, maxImp - (ad.impressions || 0));
                        return (
                          <tr key={ad.id} className="hover:bg-[#F9FAFB]/60">
                            <td className="py-3 px-3.5 max-w-[220px]">
                              <div className="font-bold text-[#101828] truncate">
                                {ad.sponsorName || ad.title}
                              </div>
                              <div className="text-[11px] text-[#667085] truncate">{ad.title}</div>
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap">
                              <span className="px-2 py-0.5 rounded-md bg-[#F2F4F7] text-[#344054] font-medium">
                                {ad.placements?.[0] || 'in-article'}
                              </span>
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap">{tierBadge(ad.weight)}</td>
                            <td className="py-3 px-3 whitespace-nowrap font-mono text-[11px]">
                              {maxImp <= 0
                                ? 'Unlimited'
                                : `${remaining.toLocaleString('id-ID')} / ${maxImp.toLocaleString('id-ID')}`}
                            </td>
                            <td className="py-3 px-3 text-right font-semibold">
                              {(ad.impressions || 0).toLocaleString('id-ID')}
                            </td>
                            <td className="py-3 px-3 text-right font-semibold text-emerald-700">
                              {(ad.clicks || 0).toLocaleString('id-ID')}
                            </td>
                            <td className="py-3 px-3 text-right font-bold text-[#101828]">{ctr}</td>
                            <td className="py-3 px-3 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => handleToggle(ad)}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer ${
                                  ad.isActive
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : 'bg-slate-100 text-slate-600 border-slate-200'
                                }`}
                              >
                                <Power className="w-3 h-3" />
                                <span>{ad.isActive ? 'Aktif' : 'Mati'}</span>
                              </button>
                            </td>
                            <td className="py-3 px-3.5 text-right whitespace-nowrap space-x-1">
                              <button
                                type="button"
                                onClick={() => openEdit(ad)}
                                className="p-1.5 rounded-lg border border-[#D0D5DD] hover:bg-[#F9FAFB] text-[#344054] cursor-pointer"
                                title="Edit sponsor"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(ad.id)}
                                className="p-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                                title="Hapus sponsor"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
