import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  PauseCircle,
  PlayCircle,
  ExternalLink,
  Calendar,
  ShieldCheck,
  Sliders,
  History,
  X,
} from 'lucide-react';
import type {
  AdAuditLog,
  AdCampaign,
  AdCatalogPackage,
  AdCatalogSlot,
  AdReservation,
} from '../../types';

interface AdminAdCampaignsSectionProps {
  token: string;
  onToast: (msg: string) => void;
  onAdsChanged?: () => void;
}

interface AdminAdOverviewPayload {
  summary: {
    needReviewCount: number;
    awaitingPaymentAmount: number;
    paidThisMonthAmount: number;
    activeCount: number;
    underDeliveredCount: number;
  };
  campaigns: AdCampaign[];
  auditLogs: AdAuditLog[];
  reservations: AdReservation[];
  catalog: {
    slots: AdCatalogSlot[];
    packages: AdCatalogPackage[];
  };
}

function formatRp(n: number): string {
  return `Rp ${Math.round(n || 0).toLocaleString('id-ID')}`;
}

function formatDateID(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export const AdminAdCampaignsSection: React.FC<AdminAdCampaignsSectionProps> = ({
  token,
  onToast,
  onAdsChanged,
}) => {
  const [data, setData] = useState<AdminAdOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [subTab, setSubTab] = useState<'queue' | 'catalog' | 'audit'>('queue');
  const [queueFilter, setQueueFilter] = useState<string>('all');

  // Review modal state
  const [reviewTarget, setReviewTarget] = useState<AdCampaign | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);

  // Catalog edit state
  const [slotDrafts, setSlotDrafts] = useState<AdCatalogSlot[]>([]);
  const [pkgDrafts, setPkgDrafts] = useState<AdCatalogPackage[]>([]);
  const [savingCatalog, setSavingCatalog] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/ads/overview', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.data) {
        setData(json.data);
        setSlotDrafts(json.data.catalog?.slots || []);
        setPkgDrafts(json.data.catalog?.packages || []);
      }
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const filteredCampaigns = useMemo(() => {
    const list = data?.campaigns || [];
    return list.filter((c) => {
      if (queueFilter === 'all') return true;
      if (queueFilter === 'need_review') return c.materialStatus === 'pending_review';
      if (queueFilter === 'awaiting_pay')
        return c.materialStatus === 'approved' && c.paymentStatus !== 'paid';
      if (queueFilter === 'active') return c.campaignStatus === 'active';
      if (queueFilter === 'under_delivered') return c.campaignStatus === 'under_delivered';
      return true;
    });
  }, [data, queueFilter]);

  const handleReview = async (decision: 'approve' | 'revision' | 'reject') => {
    if (!reviewTarget) return;
    if ((decision === 'revision' || decision === 'reject') && !reviewNote.trim()) {
      onToast('Catatan review wajib diisi jika meminta revisi atau menolak.');
      return;
    }
    setReviewBusy(true);
    try {
      const res = await fetch(`/api/admin/ads/${encodeURIComponent(reviewTarget.id)}/review`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ decision, note: reviewNote.trim() }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        onToast(json?.error || 'Gagal menyimpan hasil review');
        return;
      }
      onToast(
        decision === 'approve'
          ? 'Materi iklan disetujui. User kini dapat melakukan pembayaran.'
          : 'Permintaan revisi dikirim ke pengiklan.'
      );
      setReviewTarget(null);
      setReviewNote('');
      await loadOverview();
      onAdsChanged?.();
    } finally {
      setReviewBusy(false);
    }
  };

  const handleCampaignAction = async (
    c: AdCampaign,
    action: 'pause' | 'resume' | 'extend' | 'mark_under_delivered'
  ) => {
    const reason =
      action === 'pause'
        ? 'Dijeda sementara oleh Admin'
        : action === 'extend'
          ? 'Diperpanjang 14 hari oleh Admin'
          : action === 'mark_under_delivered'
            ? 'Ditandai kurang tayang oleh Admin'
            : 'Diaktifkan kembali oleh Admin';
    const res = await fetch(`/api/admin/ads/${encodeURIComponent(c.id)}/campaign`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ action, reason }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      onToast(json?.error || 'Gagal memperbarui status kampanye');
      return;
    }
    onToast('Status kampanye diperbarui.');
    await loadOverview();
    onAdsChanged?.();
  };

  const handleSaveCatalog = async () => {
    setSavingCatalog(true);
    try {
      const res = await fetch('/api/admin/ads/catalog', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ slots: slotDrafts, packages: pkgDrafts }),
      });
      if (!res.ok) {
        onToast('Gagal menyimpan katalog slot & paket.');
        return;
      }
      onToast('Katalog slot & tarif iklan berhasil diperbarui.');
      await loadOverview();
    } finally {
      setSavingCatalog(false);
    }
  };

  const summary = data?.summary;

  return (
    <div className="space-y-5">
      {/* 4 Summary Cards (Page 13) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white rounded-2xl border border-[#EAECF0] p-4">
          <div className="text-xs font-semibold text-[#667085]">Perlu review</div>
          <div className="text-2xl font-bold text-amber-700 mt-1">
            {summary?.needReviewCount ?? 0}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-[#EAECF0] p-4">
          <div className="text-xs font-semibold text-[#667085]">Menunggu bayar</div>
          <div className="text-xl sm:text-2xl font-bold text-[#101828] mt-1 tabular-nums">
            {formatRp(summary?.awaitingPaymentAmount ?? 0)}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-[#EAECF0] p-4">
          <div className="text-xs font-semibold text-[#667085]">Lunas bulan ini</div>
          <div className="text-xl sm:text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
            {formatRp(summary?.paidThisMonthAmount ?? 0)}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-[#EAECF0] p-4">
          <div className="text-xs font-semibold text-[#667085]">Iklan aktif</div>
          <div className="text-2xl font-bold text-[#101828] mt-1">
            {summary?.activeCount ?? 0}
          </div>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="bg-white rounded-2xl border border-[#EAECF0] p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSubTab('queue')}
            className={`min-h-[36px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
              subTab === 'queue'
                ? 'bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white'
                : 'text-[#475467] hover:bg-[#F9FAFB]'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Permintaan &amp; Kampanye ({data?.campaigns.length || 0})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('catalog')}
            className={`min-h-[36px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
              subTab === 'catalog'
                ? 'bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white'
                : 'text-[#475467] hover:bg-[#F9FAFB]'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Slot &amp; Tarif Paket</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('audit')}
            className={`min-h-[36px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
              subTab === 'audit'
                ? 'bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white'
                : 'text-[#475467] hover:bg-[#F9FAFB]'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Reservasi &amp; Audit Log</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => void loadOverview()}
          className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#D0D5DD] text-xs font-semibold text-[#344054] cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {subTab === 'queue' && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'all', label: 'Semua' },
              { id: 'need_review', label: `Perlu Review (${summary?.needReviewCount ?? 0})` },
              { id: 'awaiting_pay', label: 'Menunggu Bayar' },
              { id: 'active', label: `Aktif (${summary?.activeCount ?? 0})` },
              { id: 'under_delivered', label: `Kurang Tayang (${summary?.underDeliveredCount ?? 0})` },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setQueueFilter(f.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer ${
                  queueFilter === f.id
                    ? 'bg-[#101828] text-white border-[#101828]'
                    : 'bg-white text-[#475467] border-[#EAECF0]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {filteredCampaigns.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#EAECF0] p-8 text-center text-xs text-[#667085]">
              Tidak ada kampanye iklan di antrean ini.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredCampaigns.map((c) => (
                <div
                  key={c.id}
                  className="bg-white rounded-2xl border border-[#EAECF0] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    {c.activeImageUrl ? (
                      <img
                        src={c.activeImageUrl}
                        alt={c.campaignName}
                        className="w-20 h-14 rounded-xl border border-[#EAECF0] object-cover bg-[#F9FAFB] shrink-0"
                      />
                    ) : (
                      <div className="w-20 h-14 rounded-xl border border-dashed border-[#D0D5DD] bg-[#F9FAFB] flex items-center justify-center text-[10px] text-[#98A2B3] shrink-0">
                        {c.slotWidth}×{c.slotHeight}
                      </div>
                    )}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-[#101828]">
                          {c.campaignName}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-[#F2F4F7] text-[#344054] text-[11px] font-semibold">
                          Materi: {c.materialStatus}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-[#F2F4F7] text-[#344054] text-[11px] font-semibold">
                          Bayar: {c.paymentStatus}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-[#F2F4F7] text-[#344054] text-[11px] font-semibold">
                          Kampanye: {c.campaignStatus}
                        </span>
                      </div>
                      <div className="text-xs text-[#667085]">
                        Pemohon: <strong className="text-[#101828]">{c.userName}</strong> ({c.userEmail}) ·{' '}
                        {c.slotName} ({c.slotWidth}×{c.slotHeight}) · {c.packageName} ({formatRp(c.lockedPrice)})
                      </div>
                      <div className="text-xs text-[#667085] flex flex-wrap items-center gap-x-2">
                        <span>
                          Impresi: {c.validImpressions.toLocaleString('id-ID')} /{' '}
                          {c.targetImpressions.toLocaleString('id-ID')}
                        </span>
                        <span>·</span>
                        <span>Klik: {c.validClicks}</span>
                        {c.targetUrl && (
                          <>
                            <span>·</span>
                            <a
                              href={c.targetUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[#101828] font-semibold hover:underline"
                            >
                              <span>URL Tujuan</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {c.materialStatus === 'pending_review' && (
                      <button
                        type="button"
                        onClick={() => {
                          setReviewTarget(c);
                          setReviewNote('');
                        }}
                        className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold cursor-pointer"
                      >
                        Review Materi
                      </button>
                    )}
                    {c.campaignStatus === 'active' && (
                      <button
                        type="button"
                        onClick={() => void handleCampaignAction(c, 'pause')}
                        className="min-h-[36px] inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[#D0D5DD] text-xs font-semibold text-[#344054] cursor-pointer"
                      >
                        <PauseCircle className="w-3.5 h-3.5" />
                        <span>Jeda</span>
                      </button>
                    )}
                    {c.campaignStatus === 'paused' && (
                      <button
                        type="button"
                        onClick={() => void handleCampaignAction(c, 'resume')}
                        className="min-h-[36px] inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
                      >
                        <PlayCircle className="w-3.5 h-3.5" />
                        <span>Lanjutkan</span>
                      </button>
                    )}
                    {c.campaignStatus === 'under_delivered' && (
                      <button
                        type="button"
                        onClick={() => void handleCampaignAction(c, 'extend')}
                        className="min-h-[36px] inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold cursor-pointer"
                      >
                        <Calendar className="w-3.5 h-3.5" />
                        <span>Perpanjang 14 Hari</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === 'catalog' && (
        <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#101828]">
                Kelola Slot Penempatan &amp; Paket Tarif
              </h3>
              <p className="text-xs text-[#667085]">
                Aktifkan slot MVP (Tengah Artikel &amp; Banner Mobile) atau buka slot tambahan kapan saja.
              </p>
            </div>
            <button
              type="button"
              disabled={savingCatalog}
              onClick={() => void handleSaveCatalog()}
              className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {savingCatalog ? 'Menyimpan...' : 'Simpan Katalog'}
            </button>
          </div>

          <div className="space-y-2.5">
            <div className="text-xs font-bold uppercase tracking-wider text-[#667085]">
              Slot Iklan ({slotDrafts.length})
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {slotDrafts.map((s, idx) => (
                <div
                  key={s.id}
                  className="rounded-xl border border-[#EAECF0] p-3.5 space-y-2.5 bg-[#F9FAFB]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-[#101828]">
                        {s.name} ({s.width}×{s.height} px)
                      </div>
                      <div className="text-[11px] text-[#667085]">{s.locationDesc}</div>
                    </div>
                    <label className="inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={s.enabled}
                        onChange={(e) =>
                          setSlotDrafts((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, enabled: e.target.checked } : item
                            )
                          )
                        }
                        className="rounded border-[#D0D5DD]"
                      />
                      <span>Aktif</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-semibold text-[#667085] mb-0.5">
                        Pengali Tarif (%)
                      </label>
                      <input
                        type="number"
                        min={50}
                        step={10}
                        value={s.priceMultiplierPct}
                        onChange={(e) =>
                          setSlotDrafts((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, priceMultiplierPct: Number(e.target.value) || 100 }
                                : item
                            )
                          )
                        }
                        className="w-full px-2.5 py-1.5 text-xs border border-[#D0D5DD] rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-[#667085] mb-0.5">
                        Maks Kampanye Bersamaan
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={s.maxActiveCampaigns}
                        onChange={(e) =>
                          setSlotDrafts((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, maxActiveCampaigns: Math.max(1, Number(e.target.value) || 1) }
                                : item
                            )
                          )
                        }
                        className="w-full px-2.5 py-1.5 text-xs border border-[#D0D5DD] rounded-lg bg-white"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="text-xs font-bold uppercase tracking-wider text-[#667085]">
              Paket Impresi ({pkgDrafts.length})
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {pkgDrafts.map((p, idx) => (
                <div
                  key={p.id}
                  className="rounded-xl border border-[#EAECF0] p-3.5 space-y-2 bg-[#F9FAFB]"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#101828]">
                      {p.name} ({p.targetImpressions.toLocaleString('id-ID')} imp)
                    </span>
                    <label className="inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={p.enabled}
                        onChange={(e) =>
                          setPkgDrafts((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, enabled: e.target.checked } : item
                            )
                          )
                        }
                      />
                      <span>Aktif</span>
                    </label>
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-[#667085] mb-0.5">
                      Harga Dasar (Rp)
                    </label>
                    <input
                      type="number"
                      min={10000}
                      step={5000}
                      value={p.basePrice}
                      onChange={(e) =>
                        setPkgDrafts((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, basePrice: Number(e.target.value) || 0 } : item
                          )
                        )
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-[#D0D5DD] rounded-lg bg-white"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {subTab === 'audit' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#667085]">
              Reservasi Kapasitas Slot ({data?.reservations.length || 0})
            </h3>
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {(data?.reservations || []).map((r) => (
                <div
                  key={r.id}
                  className="rounded-xl border border-[#EAECF0] px-3 py-2 text-xs flex items-center justify-between gap-2"
                >
                  <div>
                    <div className="font-semibold text-[#101828]">
                      Slot {r.slotId} · {r.orderId || r.campaignId}
                    </div>
                    <div className="text-[11px] text-[#667085]">
                      {formatDateID(r.startAt)} – {formatDateID(r.endAt)}
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-[#F2F4F7] text-[#344054] text-[11px] font-semibold">
                    {r.status}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#667085]">
              Audit Log Tindakan ({data?.auditLogs.length || 0})
            </h3>
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {(data?.auditLogs || []).map((l) => (
                <div
                  key={l.id}
                  className="rounded-xl border border-[#EAECF0] px-3 py-2 text-xs space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#101828]">{l.action}</span>
                    <span className="text-[10px] text-[#667085]">{formatDateID(l.createdAt)}</span>
                  </div>
                  <div className="text-[11px] text-[#475467]">
                    Oleh {l.actorName || l.actorId} ({l.actorRole}) · {l.campaignId}
                  </div>
                  {l.note && <div className="text-[11px] text-[#667085]">{l.note}</div>}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Review Modal (Page 7) */}
      {reviewTarget && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#EAECF0] max-w-lg w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-[#101828]">{reviewTarget.campaignName}</h3>
                <p className="text-xs text-[#667085]">
                  {reviewTarget.slotName} · {reviewTarget.packageName} · {reviewTarget.slotWidth}×
                  {reviewTarget.slotHeight} px
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReviewTarget(null)}
                className="p-1 text-[#667085] hover:text-[#101828] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {reviewTarget.activeImageUrl && (
              <div className="rounded-xl border border-[#EAECF0] bg-[#F9FAFB] p-3 flex justify-center">
                <img
                  src={reviewTarget.activeImageUrl}
                  alt={reviewTarget.campaignName}
                  className="max-h-64 object-contain rounded-lg border border-[#D0D5DD]"
                />
              </div>
            )}

            <div className="text-xs text-[#344054] space-y-1">
              <div>
                Pemohon: <strong>{reviewTarget.userName}</strong> ({reviewTarget.userEmail})
              </div>
              {reviewTarget.targetUrl && (
                <div>
                  URL tujuan:{' '}
                  <a
                    href={reviewTarget.targetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-[#101828] underline"
                  >
                    {reviewTarget.targetUrl}
                  </a>
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#344054] mb-1">
                Catatan Review (Wajib diisi jika meminta revisi atau menolak)
              </label>
              <textarea
                rows={3}
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                placeholder="Tuliskan alasan revisi atau catatan persetujuan..."
                className="w-full px-3 py-2 text-xs border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
              />
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={reviewBusy}
                onClick={() => void handleReview('revision')}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <AlertCircle className="w-3.5 h-3.5" />
                <span>Minta Revisi</span>
              </button>
              <button
                type="button"
                disabled={reviewBusy}
                onClick={() => void handleReview('approve')}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Setujui Materi</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
