import React, { useState, useEffect, useCallback } from 'react';
import {
  X,
  Eye,
  MousePointerClick,
  TrendingUp,
  Gauge,
  Copy,
  RefreshCw,
  CheckCircle2,
  ExternalLink,
  AlertCircle,
  Search,
  KeyRound,
  History,
  Trash2,
} from 'lucide-react';
import type { SponsorAd, SponsorAdReport } from '../../types';
import {
  readSponsorHistory,
  saveSponsorHistoryItem,
  removeSponsorHistoryItem,
  type SavedSponsorAdItem,
} from '../../utils/sponsorHistory';

interface AdReportModalProps {
  isOpen: boolean;
  initialToken?: string;
  onClose: () => void;
}

export const AdReportModal: React.FC<AdReportModalProps> = ({
  isOpen,
  initialToken = '',
  onClose,
}) => {
  const [tokenInput, setTokenInput] = useState(initialToken);
  const [report, setReport] = useState<SponsorAdReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const [savedHistory, setSavedHistory] = useState<SavedSponsorAdItem[]>([]);
  const [showRecovery, setShowRecovery] = useState(false);
  const [recoverEmail, setRecoverEmail] = useState('');
  const [recoverWA, setRecoverWA] = useState('');
  const [recoverLoading, setRecoverLoading] = useState(false);
  const [recoverError, setRecoverError] = useState('');
  const [recoveredAds, setRecoveredAds] = useState<SponsorAd[]>([]);

  const loadReport = useCallback(async (tok: string) => {
    const clean = tok.trim();
    if (!clean) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/ads/report/${encodeURIComponent(clean)}`);
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Laporan iklan tidak ditemukan');
      }
      setReport(json.data);
      if (json.data?.ad) {
        setSavedHistory(saveSponsorHistoryItem(json.data.ad));
      }
    } catch (err: unknown) {
      setReport(null);
      setError(err instanceof Error ? err.message : 'Gagal memuat laporan iklan');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setSavedHistory(readSponsorHistory());
    setShowRecovery(false);
    setRecoverError('');
    setRecoveredAds([]);
    if (initialToken) {
      setTokenInput(initialToken);
      loadReport(initialToken);
    } else {
      setTokenInput('');
      setReport(null);
      setError('');
    }
  }, [isOpen, initialToken, loadReport]);

  const handleRecoverSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecoverLoading(true);
    setRecoverError('');
    setRecoveredAds([]);
    try {
      const res = await fetch('/api/ads/recover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: recoverEmail.trim(),
          whatsapp: recoverWA.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Gagal mencari data iklan sponsor');
      }
      const list: SponsorAd[] = Array.isArray(json.data) ? json.data : [];
      setRecoveredAds(list);
      let nextHistory = readSponsorHistory();
      list.forEach((item) => {
        nextHistory = saveSponsorHistoryItem(item);
      });
      setSavedHistory(nextHistory);
    } catch (err: unknown) {
      setRecoverError(err instanceof Error ? err.message : 'Gagal memverifikasi data');
    } finally {
      setRecoverLoading(false);
    }
  };

  if (!isOpen) return null;

  const ad = report?.ad;
  const shareUrl =
    ad && typeof window !== 'undefined'
      ? `${window.location.origin}/sponsor/report?token=${ad.secretToken}`
      : '';

  const progressPct =
    ad && ad.maxImpressions > 0
      ? Math.min(100, Math.round((ad.impressions / ad.maxImpressions) * 100))
      : 0;

  const handleCopy = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Laporan Performa Iklan Sponsor"
      className="fixed inset-0 z-[95] flex items-end sm:items-center justify-center p-0 sm:p-5 bg-[#101828]/65 backdrop-blur-xs overflow-y-auto"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl bg-[#FFFFFF] rounded-t-3xl sm:rounded-3xl border border-[#EAECF0] shadow-2xl overflow-hidden sm:my-auto max-h-[94dvh] sm:max-h-[92dvh] flex flex-col"
      >
        <div className="px-4 sm:px-7 py-3.5 sm:py-4 bg-white border-b border-[#EAECF0] flex items-start sm:items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-[#101828] leading-snug">
              Laporan Performa Sponsor
            </h2>
            <p className="text-[11px] sm:text-xs text-[#667085] mt-0.5 leading-snug">
              Pantau tayangan, klik, CTR, dan sisa kuota iklan secara live
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup laporan iklan"
            className="w-9 h-9 rounded-xl text-[#667085] hover:text-[#101828] hover:bg-[#F2F4F7] flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 pb-6 sm:p-7 overflow-y-auto space-y-4 sm:space-y-5">
          {/* Token Search Bar */}
          <div className="space-y-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                loadReport(tokenInput);
              }}
              className="flex flex-col sm:flex-row gap-2"
            >
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#667085] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  placeholder="Token (rpt_...) atau Order ID"
                  className="w-full min-h-[44px] sm:min-h-[42px] pl-10 pr-3 py-2 text-base sm:text-sm font-mono placeholder:font-sans placeholder:text-xs sm:placeholder:text-sm bg-white border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="min-h-[44px] sm:min-h-[42px] px-4 py-2 rounded-xl bg-[#101828] hover:bg-[#1D2939] text-white text-xs sm:text-sm font-semibold cursor-pointer disabled:opacity-60 shrink-0"
              >
                {loading ? 'Memuat...' : 'Cek Laporan'}
              </button>
            </form>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] sm:text-xs text-[#667085]">
              <span>
                Cek pakai Secret Token (<code className="font-mono text-[#344054]">rpt_...</code>) atau Order ID (<code className="font-mono text-[#344054]">SPONSOR-...</code>).
              </span>
              <button
                type="button"
                onClick={() => {
                  setShowRecovery((prev) => !prev);
                  setRecoverError('');
                }}
                className="w-full sm:w-auto min-h-[38px] sm:min-h-0 inline-flex items-center justify-center sm:justify-start gap-1.5 px-3 sm:px-0 py-1.5 sm:py-0 rounded-xl sm:rounded-none border border-[#EAECF0] sm:border-0 bg-[#F9FAFB] sm:bg-transparent font-semibold text-[#101828] hover:bg-[#F2F4F7] sm:hover:bg-transparent sm:hover:underline cursor-pointer shrink-0"
              >
                <KeyRound className="w-3.5 h-3.5 shrink-0" />
                <span>{showRecovery ? 'Tutup Pemulihan Kode' : 'Lupa Token / Order ID?'}</span>
              </button>
            </div>
          </div>

          {/* Email + WhatsApp Recovery Form */}
          {showRecovery && (
            <form
              onSubmit={handleRecoverSubmit}
              className="p-3.5 sm:p-5 rounded-2xl bg-[#F9FAFB] border border-[#EAECF0] space-y-3"
            >
              <div>
                <h3 className="text-xs sm:text-sm font-bold text-[#101828]">
                  Pulihkan Kode Laporan Sponsor
                </h3>
                <p className="text-[11px] sm:text-xs text-[#667085] mt-0.5 leading-relaxed">
                  Masukkan <strong>Email</strong> dan <strong>Nomor WhatsApp</strong> saat pengajuan untuk verifikasi keamanan.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="email"
                  required
                  value={recoverEmail}
                  onChange={(e) => setRecoverEmail(e.target.value)}
                  placeholder="Email pengiklan (nama@brand.id)"
                  className="w-full min-h-[44px] sm:min-h-[40px] px-3 py-2 text-base sm:text-sm placeholder:text-xs sm:placeholder:text-sm bg-white border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
                />
                <input
                  type="tel"
                  required
                  value={recoverWA}
                  onChange={(e) => setRecoverWA(e.target.value)}
                  placeholder="No. WhatsApp (08123456789)"
                  className="w-full min-h-[44px] sm:min-h-[40px] px-3 py-2 text-base sm:text-sm placeholder:text-xs sm:placeholder:text-sm bg-white border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="submit"
                  disabled={recoverLoading}
                  className="w-full sm:w-auto min-h-[42px] sm:min-h-[38px] px-4 py-1.5 rounded-xl bg-[#101828] hover:bg-[#1D2939] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {recoverLoading ? 'Mencari Data...' : 'Cari Iklan Saya'}
                </button>
              </div>

              {recoverError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{recoverError}</span>
                </div>
              )}

              {recoveredAds.length > 0 && (
                <div className="space-y-2 pt-1">
                  <p className="text-[11px] font-semibold text-[#344054]">
                    Ditemukan {recoveredAds.length} iklan yang cocok:
                  </p>
                  <div className="space-y-2">
                    {recoveredAds.map((item) => (
                      <div
                        key={item.id}
                        className="p-3 rounded-xl bg-white border border-[#EAECF0] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#101828] truncate">
                            {item.title}
                          </div>
                          <div className="text-[11px] text-[#667085] truncate">
                            {item.sponsorName} • <span className="font-mono">{item.orderId}</span> •{' '}
                            <span className="uppercase font-semibold">{item.status}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const key = item.secretToken || item.orderId;
                            setTokenInput(key);
                            setShowRecovery(false);
                            loadReport(key);
                          }}
                          className="w-full sm:w-auto min-h-[38px] sm:min-h-[34px] px-3 py-1.5 rounded-lg bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold cursor-pointer shrink-0"
                        >
                          Buka Laporan
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </form>
          )}

          {/* Browser Local History Quick-Select */}
          {savedHistory.length > 0 && !showRecovery && (
            <div className="pt-3 border-t border-[#EAECF0] space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-0.5 sm:gap-2 text-xs text-[#667085]">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#344054]">
                  <History className="w-3.5 h-3.5 shrink-0" />
                  <span>Riwayat Pengajuan di Browser Ini</span>
                </span>
                <span className="text-[11px]">Ketuk kartu untuk cek analitik</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {savedHistory.slice(0, 6).map((item) => {
                  const itemKey = item.secretToken || item.orderId;
                  const isSelected = ad && (ad.secretToken === item.secretToken || ad.orderId === item.orderId);
                  return (
                    <div
                      key={itemKey}
                      className={`group rounded-xl border transition-colors flex items-center justify-between gap-1 ${
                        isSelected
                          ? 'bg-[#F2F4F7] border-[#101828]'
                          : 'bg-white border-[#EAECF0] hover:border-[#D0D5DD] hover:bg-[#F9FAFB]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setTokenInput(itemKey);
                          loadReport(itemKey);
                        }}
                        className="flex-1 min-w-0 p-3 text-left cursor-pointer"
                      >
                        <div className="text-xs font-bold text-[#101828] truncate">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-[#667085] truncate mt-0.5">
                          {item.sponsorName} • <span className="font-mono">{item.orderId}</span>
                        </div>
                      </button>
                      <button
                        type="button"
                        aria-label={`Hapus ${item.title} dari riwayat browser`}
                        onClick={() => setSavedHistory(removeSponsorHistoryItem(itemKey))}
                        className="mr-1.5 w-9 h-9 rounded-lg text-[#98A2B3] hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {error && (
            <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs sm:text-sm flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {report && ad && (
            <div className="space-y-4 sm:space-y-5">
              {/* Banner & Status Header */}
              <div className="bg-white rounded-2xl border border-[#EAECF0] p-3.5 sm:p-5 flex flex-col sm:flex-row gap-3.5 sm:gap-4 justify-between">
                <div className="flex flex-col sm:flex-row sm:items-start gap-3 sm:gap-3.5 min-w-0 flex-1">
                  <img
                    src={ad.imageUrl}
                    alt={ad.title}
                    className="w-full h-32 sm:w-24 sm:h-16 rounded-xl object-cover bg-gray-100 border border-[#EAECF0] shrink-0"
                  />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                          ad.status === 'active'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : ad.status === 'completed'
                              ? 'bg-slate-100 text-slate-700 border-slate-200'
                              : ad.status === 'rejected'
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        <span className="uppercase">{ad.status}</span>
                      </span>
                      <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#F2F4F7] text-[#101828]">
                        {ad.packageName}
                      </span>
                      <span className="text-[11px] font-mono text-[#667085] break-all">
                        {ad.orderId}
                      </span>
                    </div>
                    <h3 className="text-sm sm:text-base font-bold text-[#101828] leading-snug line-clamp-2 sm:truncate">
                      {ad.title}
                    </h3>
                    <p className="text-[11px] sm:text-xs text-[#667085] leading-relaxed">
                      Sponsor: <strong>{ad.sponsorName}</strong> • Periode{' '}
                      {new Date(ad.startDate).toLocaleDateString('id-ID', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                      {ad.endDate
                        ? ` s/d ${new Date(ad.endDate).toLocaleDateString('id-ID', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })}`
                        : ''}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto shrink-0 self-start">
                  <button
                    type="button"
                    onClick={() => loadReport(ad.secretToken)}
                    className="min-h-[40px] sm:min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#344054] cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>
                  <a
                    href={ad.targetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[40px] sm:min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#101828] text-white text-xs font-semibold"
                  >
                    <span>Link Tujuan</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>

              {/* 4 Metric Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3.5">
                <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 space-y-1">
                  <div className="flex items-center justify-between text-xs text-[#667085]">
                    <span>Total Dilihat</span>
                    <Eye className="w-4 h-4 text-[#14083F]" />
                  </div>
                  <div className="text-2xl font-extrabold text-[#101828]">
                    {ad.impressions.toLocaleString('id-ID')}
                  </div>
                  <div className="text-[11px] text-[#667085]">Impressions</div>
                </div>

                <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 space-y-1">
                  <div className="flex items-center justify-between text-xs text-[#667085]">
                    <span>Total Diklik</span>
                    <MousePointerClick className="w-4 h-4 text-emerald-600" />
                  </div>
                  <div className="text-2xl font-extrabold text-[#101828]">
                    {ad.clicks.toLocaleString('id-ID')}
                  </div>
                  <div className="text-[11px] text-[#667085]">Clicks</div>
                </div>

                <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 space-y-1">
                  <div className="flex items-center justify-between text-xs text-[#667085]">
                    <span>Rasio CTR</span>
                    <TrendingUp className="w-4 h-4 text-indigo-600" />
                  </div>
                  <div className="text-2xl font-extrabold text-[#101828]">
                    {report.ctr.toFixed(2)}%
                  </div>
                  <div className="text-[11px] text-[#667085]">Efektivitas Iklan</div>
                </div>

                <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 space-y-1">
                  <div className="flex items-center justify-between text-xs text-[#667085]">
                    <span>Sisa Kuota</span>
                    <Gauge className="w-4 h-4 text-amber-600" />
                  </div>
                  <div className="text-2xl font-extrabold text-[#101828]">
                    {report.remainingQuota.toLocaleString('id-ID')}
                  </div>
                  <div className="text-[11px] text-[#667085]">
                    Dari {ad.maxImpressions.toLocaleString('id-ID')} views
                  </div>
                </div>
              </div>

              {/* Quota Progress Bar */}
              <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 sm:p-5 space-y-2.5">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span className="text-[#344054]">Progres Realisasi Kuota Tayang</span>
                  <span className="text-[#101828]">{progressPct}% terpakai</span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-[#F2F4F7] overflow-hidden">
                  <div
                    className="h-full bg-[#14083F] transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              {/* Copy Link */}
              <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <span className="text-xs font-bold text-[#101828] block">
                    Tautan Laporan Klien
                  </span>
                  <span className="text-xs font-mono text-[#667085] truncate block">
                    {shareUrl}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#14083F] hover:bg-[#1E0F5C] text-white text-xs font-semibold cursor-pointer shrink-0"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{copied ? 'Tautan Tersalin ✓' : 'Salin Tautan Laporan'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
