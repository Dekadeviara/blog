import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  CheckCircle2,
  XCircle,
  RefreshCw,
  KeyRound,
  Shuffle,
  Award,
  Gauge,
  Sparkles,
  AlertCircle,
  Eye,
  EyeOff,
  ExternalLink,
  Save,
  Clock,
} from 'lucide-react';
import type { SponsorAd, MidtransSettings, AdRotationMode } from '../../types';
import { CustomSelect } from '../ui/CustomSelect';

export interface SponsorAdManagerPanelProps {
  token: string;
  activeSubTab?: 'ads' | 'settings';
  hideTabBar?: boolean;
  onChanged?: () => void;
  onOpenReport?: (secretToken: string) => void;
  onToast?: (msg: string) => void;
}

const STATUS_BADGE_CLASS: Record<string, string> = {
  active: 'bg-[#ECFDF3] text-[#027A48] border-[#ABEFC6]',
  pending: 'bg-[#FFFAEB] text-[#B54708] border-[#FEDF89]',
  rejected: 'bg-[#FEF3F2] text-[#B42318] border-[#FECDCA]',
  completed: 'bg-[#F2F4F7] text-[#344054] border-[#EAECF0]',
};

const PAYMENT_BADGE_CLASS: Record<string, string> = {
  paid: 'bg-[#F0F9FF] text-[#026AA2] border-[#B9E6FE]',
  unpaid: 'bg-[#F9FAFB] text-[#475467] border-[#EAECF0]',
  pending: 'bg-[#F9FAFB] text-[#475467] border-[#EAECF0]',
};

export const SponsorAdManagerPanel: React.FC<SponsorAdManagerPanelProps> = ({
  token,
  activeSubTab,
  hideTabBar = false,
  onChanged,
  onOpenReport,
  onToast,
}) => {
  const [internalTab, setInternalTab] = useState<'ads' | 'settings'>(activeSubTab ?? 'ads');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'active' | 'other'>('all');
  const [sponsorAds, setSponsorAds] = useState<SponsorAd[]>([]);
  const [settings, setSettings] = useState<MidtransSettings>({
    midtransMerchantId: '',
    midtransClientKey: '',
    midtransServerKey: '',
    midtransIsProduction: false,
    adRotationMode: 'weighted',
  });
  const [showServerKey, setShowServerKey] = useState(false);
  const [loading, setLoading] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  const currentTab = activeSubTab ?? internalTab;

  const loadData = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      const headers = { Authorization: `Bearer ${token}` };
      const [adsRes, setRes] = await Promise.all([
        fetch('/api/admin/sponsor-ads', { headers }),
        fetch('/api/admin/settings', { headers }),
      ]);
      const [adsJson, setJson] = await Promise.all([adsRes.json(), setRes.json()]);
      if (!adsRes.ok) throw new Error(adsJson.error || 'Gagal memuat daftar iklan sponsor');
      if (!setRes.ok) throw new Error(setJson.error || 'Gagal memuat pengaturan Midtrans');
      setSponsorAds(adsJson.data || []);
      if (setJson.data) {
        setSettings(setJson.data);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan saat memuat data');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const showSuccess = (msg: string) => {
    if (onToast) {
      onToast(msg);
    } else {
      setToast(msg);
      setTimeout(() => setToast(''), 3500);
    }
  };

  const handleUpdateAd = async (
    id: string,
    payload: {
      status?: string;
      paymentStatus?: string;
      weight?: number;
      maxImpressions?: number;
    }
  ) => {
    setUpdatingId(id);
    setError('');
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
      if (!res.ok) throw new Error(json.error || 'Gagal memperbarui status iklan');
      showSuccess('Status & bobot iklan berhasil diperbarui.');
      await loadData();
      onChanged?.();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui iklan');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setError('');
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(settings),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan konfigurasi ke PostgreSQL');
      if (json.data) {
        setSettings(json.data);
      }
      showSuccess('Kunci Midtrans & Mode Rotasi tersimpan di database PostgreSQL.');
      onChanged?.();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan');
    } finally {
      setSavingSettings(false);
    }
  };

  const pendingCount = useMemo(
    () => sponsorAds.filter((a) => a.status === 'pending').length,
    [sponsorAds]
  );

  const filteredSponsorAds = useMemo(() => {
    const rank = (status: string) =>
      status === 'pending' ? 0 : status === 'active' ? 1 : status === 'completed' ? 2 : 3;
    const sorted = [...sponsorAds].sort((a, b) => rank(a.status) - rank(b.status));
    if (statusFilter === 'pending') return sorted.filter((a) => a.status === 'pending');
    if (statusFilter === 'active') return sorted.filter((a) => a.status === 'active');
    if (statusFilter === 'other') {
      return sorted.filter((a) => a.status !== 'pending' && a.status !== 'active');
    }
    return sorted;
  }, [sponsorAds, statusFilter]);

  return (
    <div className="space-y-4">
      {!hideTabBar && (
        <div className="border-b border-[#EAECF0] flex items-center gap-5">
          <button
            type="button"
            onClick={() => setInternalTab('ads')}
            className={`pb-3 text-xs sm:text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
              currentTab === 'ads'
                ? 'border-[#0C111D] text-[#0C111D]'
                : 'border-transparent text-[#667085] hover:text-[#101828]'
            }`}
          >
            Pengajuan Sponsor ({sponsorAds.length})
          </button>
          <button
            type="button"
            onClick={() => setInternalTab('settings')}
            className={`pb-3 text-xs sm:text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
              currentTab === 'settings'
                ? 'border-[#0C111D] text-[#0C111D]'
                : 'border-transparent text-[#667085] hover:text-[#101828]'
            }`}
          >
            Kunci Midtrans &amp; Rotasi
          </button>
        </div>
      )}

      {toast && (
        <div className="p-3 rounded-xl bg-[#ECFDF3] border border-[#ABEFC6] text-[#027A48] text-xs sm:text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}
      {error && (
        <div className="p-3 rounded-xl bg-[#FEF3F2] border border-[#FECDCA] text-[#B42318] text-xs sm:text-sm flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* TAB 1: DAFTAR PENGAJUAN SPONSOR */}
      {currentTab === 'ads' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: `Semua (${sponsorAds.length})` },
                  { id: 'pending', label: `Menunggu Review (${pendingCount})` },
                  {
                    id: 'active',
                    label: `Aktif (${sponsorAds.filter((a) => a.status === 'active').length})`,
                  },
                  {
                    id: 'other',
                    label: `Ditolak / Selesai (${sponsorAds.filter((a) => a.status !== 'pending' && a.status !== 'active').length})`,
                  },
                ] as const
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setStatusFilter(chip.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                    statusFilter === chip.id
                      ? 'bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white border-[#0C111D]'
                      : 'bg-white text-[#475467] border-[#D0D5DD] hover:bg-[#F9FAFB]'
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={loadData}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#344054] cursor-pointer shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>

          {filteredSponsorAds.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#EAECF0] p-10 text-center space-y-1">
              <p className="text-sm font-bold text-[#101828]">
                {sponsorAds.length === 0
                  ? 'Belum ada pengajuan iklan sponsor'
                  : 'Tidak ada iklan pada filter status ini'}
              </p>
              <p className="text-xs text-[#667085]">
                Pengajuan baru dari tombol &quot;Pasang Iklan&quot; di navbar akan langsung muncul di sini.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredSponsorAds.map((ad) => {
                const ctr =
                  ad.impressions > 0 ? ((ad.clicks / ad.impressions) * 100).toFixed(2) : '0.00';
                const busy = updatingId === ad.id;
                const statusBadge =
                  STATUS_BADGE_CLASS[ad.status] ||
                  'bg-[#F9FAFB] text-[#344054] border-[#EAECF0]';
                const paymentBadge =
                  PAYMENT_BADGE_CLASS[ad.paymentStatus] ||
                  'bg-[#F9FAFB] text-[#475467] border-[#EAECF0]';

                return (
                  <div
                    key={ad.id}
                    className="bg-white rounded-2xl border border-[#EAECF0] p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:border-[#D0D5DD] transition-colors"
                  >
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <img
                        src={ad.imageUrl}
                        alt={ad.title}
                        className="w-24 h-16 rounded-xl object-cover bg-[#F2F4F7] border border-[#EAECF0] shrink-0"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`text-[11px] font-bold px-2 py-0.5 rounded-full border uppercase inline-flex items-center gap-1 ${statusBadge}`}
                          >
                            {ad.status === 'pending' && <Clock className="w-3 h-3" />}
                            {ad.status}
                          </span>
                          <span
                            className={`text-[11px] font-bold px-2 py-0.5 rounded-full border uppercase ${paymentBadge}`}
                          >
                            {ad.paymentStatus}
                          </span>
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#F2F4F7] text-[#101828]">
                            {ad.packageName}
                          </span>
                          <span className="text-[11px] font-mono text-[#667085]">{ad.orderId}</span>
                        </div>

                        <h4 className="text-sm font-bold text-[#101828] truncate">{ad.title}</h4>
                        <p className="text-xs text-[#667085]">
                          <strong>{ad.sponsorName}</strong> (PIC: {ad.picName} • {ad.whatsapp})
                        </p>
                        <p className="text-xs text-[#475467]">
                          Views: <strong>{ad.impressions.toLocaleString('id-ID')}</strong> /{' '}
                          {ad.maxImpressions.toLocaleString('id-ID')} • Clicks:{' '}
                          <strong>{ad.clicks.toLocaleString('id-ID')}</strong> ({ctr}% CTR) •
                          Bobot: <strong>{ad.weight}x</strong>
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <CustomSelect
                        ariaLabel="Bobot prioritas"
                        disabled={busy}
                        value={ad.weight}
                        onChange={(val) =>
                          handleUpdateAd(ad.id, { weight: Number(val) })
                        }
                        className="min-h-[36px] px-2.5 py-1 text-xs font-semibold border border-[#D0D5DD] rounded-xl bg-white text-[#101828]"
                        options={[
                          { value: '1', label: 'Bobot 1x' },
                          { value: '3', label: 'Bobot 3x' },
                          { value: '5', label: 'Bobot 5x' },
                          { value: '10', label: 'Bobot 10x' },
                        ]}
                      />

                      {ad.status !== 'active' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            handleUpdateAd(ad.id, { status: 'active', paymentStatus: 'paid' })
                          }
                          className="min-h-[36px] inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Setujui &amp; Aktifkan</span>
                        </button>
                      )}

                      {ad.status !== 'rejected' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleUpdateAd(ad.id, { status: 'rejected' })}
                          className="min-h-[36px] inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[#FECDCA] text-[#B42318] hover:bg-[#FEF3F2] text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Tolak</span>
                        </button>
                      )}

                      {onOpenReport && (
                        <button
                          type="button"
                          onClick={() => onOpenReport(ad.secretToken)}
                          className="min-h-[36px] inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[#D0D5DD] bg-[#F9FAFB] hover:bg-[#F2F4F7] text-xs font-semibold text-[#101828] cursor-pointer"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Laporan</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: MIDTRANS & ROTASI */}
      {currentTab === 'settings' && (
        <form onSubmit={handleSaveSettings} className="space-y-5">
          <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 space-y-4">
            <div className="flex items-center gap-2.5 border-b border-[#F2F4F7] pb-3">
              <KeyRound className="w-4 h-4 text-[#0C111D]" />
              <div>
                <h3 className="text-sm font-bold text-[#101828]">
                  Konfigurasi Midtrans (Tersimpan di PostgreSQL `settings`)
                </h3>
                <p className="text-xs text-[#667085]">
                  Kredensial dibaca langsung dari database — bukan dari file `.env`.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#344054] mb-1">
                  Merchant ID
                </label>
                <input
                  type="text"
                  required
                  value={settings.midtransMerchantId}
                  onChange={(e) =>
                    setSettings((p) => ({ ...p, midtransMerchantId: e.target.value }))
                  }
                  className="w-full min-h-[40px] px-3 py-2 text-sm font-mono border border-[#D0D5DD] rounded-xl outline-none focus:border-[#0C111D]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#344054] mb-1">
                  Environment Midtrans
                </label>
                <CustomSelect
                  value={settings.midtransIsProduction ? 'production' : 'sandbox'}
                  onChange={(val) =>
                    setSettings((p) => ({
                      ...p,
                      midtransIsProduction: val === 'production',
                    }))
                  }
                  ariaLabel="Environment Midtrans"
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-[#D0D5DD] rounded-xl bg-white outline-none focus:border-[#0C111D]"
                  options={[
                    { value: 'sandbox', label: 'Sandbox (Testing & Simulasi)' },
                    { value: 'production', label: 'Production (Live Payment)' },
                  ]}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#344054] mb-1">
                  Client Key
                </label>
                <input
                  type="text"
                  required
                  value={settings.midtransClientKey}
                  onChange={(e) =>
                    setSettings((p) => ({ ...p, midtransClientKey: e.target.value }))
                  }
                  className="w-full min-h-[40px] px-3 py-2 text-sm font-mono border border-[#D0D5DD] rounded-xl outline-none focus:border-[#0C111D]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#344054] mb-1">
                  Server Key
                </label>
                <div className="relative">
                  <input
                    type={showServerKey ? 'text' : 'password'}
                    required
                    value={settings.midtransServerKey}
                    onChange={(e) =>
                      setSettings((p) => ({ ...p, midtransServerKey: e.target.value }))
                    }
                    className="w-full min-h-[40px] pl-3 pr-10 py-2 text-sm font-mono border border-[#D0D5DD] rounded-xl outline-none focus:border-[#0C111D]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowServerKey((p) => !p)}
                    className="p-2 text-[#667085] hover:text-[#101828] absolute right-1 top-1/2 -translate-y-1/2 cursor-pointer"
                    aria-label="Lihat atau sembunyikan Server Key"
                  >
                    {showServerKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#101828]">
              Engine Mode Rotasi Iklan (`/api/ads/serve`)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {[
                {
                  mode: 'random' as AdRotationMode,
                  title: 'Mode A: Random',
                  desc: 'Memilih iklan aktif secara acak merata.',
                  icon: Shuffle,
                },
                {
                  mode: 'weighted' as AdRotationMode,
                  title: 'Mode B: Weighted',
                  desc: 'Prioritas berdasarkan bobot paket (1x / 3x / 5x).',
                  icon: Award,
                },
                {
                  mode: 'capped' as AdRotationMode,
                  title: 'Mode C: Impression-Capped',
                  desc: 'Prioritas ke iklan yang sisa kuota views-nya masih tinggi.',
                  icon: Gauge,
                },
                {
                  mode: 'smart_interest' as AdRotationMode,
                  title: 'Mode D: Smart Interest',
                  desc: 'Prioritas iklan sesuai minat kategori pembaca; fallback otomatis saat iklan sedikit.',
                  icon: Sparkles,
                },
              ].map((opt) => {
                const Icon = opt.icon;
                const active = settings.adRotationMode === opt.mode;
                return (
                  <button
                    key={opt.mode}
                    type="button"
                    onClick={() =>
                      setSettings((p) => ({ ...p, adRotationMode: opt.mode }))
                    }
                    className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
                      active
                        ? 'border-[#0C111D] bg-[#F9FAFB] ring-1 ring-[#0C111D]/15'
                        : 'border-[#EAECF0] bg-white hover:bg-[#F9FAFB]'
                    }`}
                  >
                    <Icon className="w-4 h-4 text-[#0C111D] mb-2" />
                    <div className="text-xs font-bold text-[#101828]">{opt.title}</div>
                    <p className="text-[11px] text-[#667085] mt-1">{opt.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingSettings}
              className="min-h-[44px] inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              <span>
                {savingSettings ? 'Menyimpan...' : 'Simpan Pengaturan ke PostgreSQL'}
              </span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
