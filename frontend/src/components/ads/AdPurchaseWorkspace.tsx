import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Plus,
  RefreshCw,
  Upload,
  Download,
  CheckCircle2,
  AlertCircle,
  Clock,
  CreditCard,
  BarChart3,
  ArrowLeft,
  ExternalLink,
  Sparkles,
  X,
  FileSpreadsheet,
} from 'lucide-react';
import type {
  AdCampaign,
  AdCampaignDetail,
  AdCatalogPackage,
  AdCatalogResponse,
  AdCatalogSlot,
  User,
} from '../../types';
import { openMidtransSnap } from '../../utils/midtransSnap';
import { convertImageFileToWebP, formatFileBytes } from '../../utils/imageUpload';
import { CustomSelect } from '../ui/CustomSelect';
import { CustomDatePicker } from '../ui/CustomDatePicker';

interface AdPurchaseWorkspaceProps {
  token: string;
  currentUser: User | null;
  onLegacyApplyClick?: () => void;
}

function formatRp(n: number): string {
  return `Rp ${Math.round(n || 0).toLocaleString('id-ID')}`;
}

function formatDateID(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
}

function computePrice(slot: AdCatalogSlot | undefined, pkg: AdCatalogPackage | undefined): number {
  if (!slot || !pkg) return 0;
  const mult = slot.priceMultiplierPct > 0 ? slot.priceMultiplierPct : 100;
  return Math.round((pkg.basePrice * mult) / 100);
}

function downloadSlotTemplatePNG(slot: AdCatalogSlot) {
  const canvas = document.createElement('canvas');
  canvas.width = slot.width;
  canvas.height = slot.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, 0, slot.width, slot.height);

  ctx.strokeStyle = '#38BDF8';
  ctx.lineWidth = 2;
  ctx.strokeRect(4, 4, slot.width - 8, slot.height - 8);

  ctx.fillStyle = '#F8FAFC';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const mainFont = slot.height <= 120 ? 'bold 16px sans-serif' : 'bold 22px sans-serif';
  ctx.font = mainFont;
  ctx.fillText(`${slot.width} × ${slot.height} px`, slot.width / 2, slot.height / 2 - 10);

  ctx.fillStyle = '#94A3B8';
  ctx.font = '12px sans-serif';
  ctx.fillText(`Template ${slot.name} · Maks 150 KB`, slot.width / 2, slot.height / 2 + 14);

  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `template-${slot.id}-${slot.width}x${slot.height}.png`;
    a.click();
    URL.revokeObjectURL(url);
  }, 'image/png');
}

function getStatusBadge(c: AdCampaign): { label: string; cls: string } {
  if (c.campaignStatus === 'active') {
    return { label: 'Sedang Tayang', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
  }
  if (c.campaignStatus === 'scheduled') {
    return { label: 'Terjadwal', cls: 'bg-sky-50 text-sky-700 border-sky-200' };
  }
  if (c.campaignStatus === 'paused') {
    return { label: 'Dijeda Admin', cls: 'bg-amber-50 text-amber-700 border-amber-200' };
  }
  if (c.campaignStatus === 'under_delivered') {
    return { label: 'Kurang Tayang', cls: 'bg-orange-50 text-orange-700 border-orange-200' };
  }
  if (c.campaignStatus === 'completed') {
    return { label: 'Selesai', cls: 'bg-[#F2F4F7] text-[#344054] border-[#EAECF0]' };
  }
  if (c.materialStatus === 'approved' && c.paymentStatus !== 'paid') {
    return { label: 'Disetujui · Siap Bayar', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
  }
  if (c.materialStatus === 'pending_review') {
    return { label: 'Menunggu Review', cls: 'bg-blue-50 text-blue-700 border-blue-200' };
  }
  if (c.materialStatus === 'needs_revision') {
    return { label: 'Perlu Revisi', cls: 'bg-amber-50 text-amber-800 border-amber-200' };
  }
  if (c.materialStatus === 'rejected') {
    return { label: 'Ditolak', cls: 'bg-rose-50 text-rose-700 border-rose-200' };
  }
  return { label: 'Draf', cls: 'bg-[#F9FAFB] text-[#475467] border-[#EAECF0]' };
}

export const AdPurchaseWorkspace: React.FC<AdPurchaseWorkspaceProps> = ({
  token,
  currentUser,
}) => {
  const [catalog, setCatalog] = useState<AdCatalogResponse | null>(null);
  const [campaigns, setCampaigns] = useState<AdCampaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // Wizard state: null = list view, 'wizard' = create/edit draft + upload creative
  const [viewMode, setViewMode] = useState<'list' | 'wizard'>('list');
  const [wizardStep, setWizardStep] = useState<1 | 2>(1);
  const [draftId, setDraftId] = useState<string>('');
  const [selectedSlotId, setSelectedSlotId] = useState<string>('');
  const [selectedPkgId, setSelectedPkgId] = useState<string>('');
  const [campaignName, setCampaignName] = useState('');
  const [targetUrl, setTargetUrl] = useState('');

  // Creative upload & server validation state
  const [uploadingCreative, setUploadingCreative] = useState(false);
  const [creativeValid, setCreativeValid] = useState(false);
  const [creativePreviewUrl, setCreativePreviewUrl] = useState('');
  const [creativeError, setCreativeError] = useState('');
  const [creativeMeta, setCreativeMeta] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [wizardNotice, setWizardNotice] = useState('');

  // Checkout modal
  const [checkoutTarget, setCheckoutTarget] = useState<AdCampaign | null>(null);
  const [scheduleStart, setScheduleStart] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');
  const [suggestedDates, setSuggestedDates] = useState<string[]>([]);

  // Detail & Report modal
  const [reportDetail, setReportDetail] = useState<AdCampaignDetail | null>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [extendingId, setExtendingId] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [catRes, campRes] = await Promise.all([
        fetch('/api/ads/catalog'),
        fetch('/api/my/ads', { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      const catJson = await catRes.json().catch(() => null);
      const campJson = await campRes.json().catch(() => null);
      if (catRes.ok && catJson?.data) {
        setCatalog(catJson.data);
        if (!selectedSlotId && catJson.data.slots?.length > 0) {
          setSelectedSlotId(catJson.data.slots[0].id);
        }
        if (!selectedPkgId && catJson.data.packages?.length > 0) {
          setSelectedPkgId(catJson.data.packages[0].id);
        }
      }
      if (campRes.ok && Array.isArray(campJson?.data)) {
        setCampaigns(campJson.data);
      }
    } finally {
      setLoading(false);
    }
  }, [token, selectedSlotId, selectedPkgId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const activeSlot = useMemo(
    () => catalog?.slots.find((s) => s.id === selectedSlotId) || catalog?.slots[0],
    [catalog, selectedSlotId]
  );
  const activePkg = useMemo(
    () => catalog?.packages.find((p) => p.id === selectedPkgId) || catalog?.packages[0],
    [catalog, selectedPkgId]
  );

  const summary = useMemo(() => {
    let activeCount = 0;
    let revisionCount = 0;
    let awaitingPayAmount = 0;
    for (const c of campaigns) {
      if (c.campaignStatus === 'active') activeCount++;
      if (c.materialStatus === 'needs_revision') revisionCount++;
      if (c.materialStatus === 'approved' && c.paymentStatus !== 'paid') {
        awaitingPayAmount += c.lockedPrice;
      }
    }
    return { activeCount, revisionCount, awaitingPayAmount };
  }, [campaigns]);

  const filteredCampaigns = useMemo(() => {
    return campaigns.filter((c) => {
      if (statusFilter === 'all') return true;
      if (statusFilter === 'revision') return c.materialStatus === 'needs_revision' || c.materialStatus === 'draft';
      if (statusFilter === 'review') return c.materialStatus === 'pending_review';
      if (statusFilter === 'ready_pay') return c.materialStatus === 'approved' && c.paymentStatus !== 'paid';
      if (statusFilter === 'active') return c.campaignStatus === 'active' || c.campaignStatus === 'scheduled';
      if (statusFilter === 'done') return c.campaignStatus === 'completed' || c.campaignStatus === 'under_delivered';
      return true;
    });
  }, [campaigns, statusFilter]);

  const startNewWizard = () => {
    setDraftId('');
    setCampaignName('');
    setTargetUrl('');
    setCreativeValid(false);
    setCreativePreviewUrl('');
    setCreativeError('');
    setCreativeMeta('');
    setWizardNotice('');
    if (catalog?.slots?.[0]) setSelectedSlotId(catalog.slots[0].id);
    if (catalog?.packages?.[0]) setSelectedPkgId(catalog.packages[0].id);
    setWizardStep(1);
    setViewMode('wizard');
  };

  const resumeDraftWizard = (c: AdCampaign) => {
    setDraftId(c.id);
    setSelectedSlotId(c.slotId);
    setSelectedPkgId(c.packageId);
    setCampaignName(c.campaignName);
    setTargetUrl(c.targetUrl || '');
    setCreativePreviewUrl(c.activeImageUrl || '');
    setCreativeValid(Boolean(c.activeMaterialId) && c.materialStatus !== 'needs_revision');
    setCreativeError('');
    setCreativeMeta(
      c.materialStatus === 'needs_revision' && c.reviewNote
        ? `Catatan Admin: ${c.reviewNote}`
        : ''
    );
    setWizardNotice('');
    setWizardStep(2);
    setViewMode('wizard');
  };

  const ensureDraftSaved = async (): Promise<string | null> => {
    if (!activeSlot || !activePkg) return null;
    const cleanName = campaignName.trim() || `Promo ${currentUser?.name || 'Iklan'} (${activeSlot.name})`;
    const res = await fetch('/api/my/ads/drafts', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        id: draftId || undefined,
        campaignName: cleanName,
        slotId: activeSlot.id,
        packageId: activePkg.id,
        targetUrl: targetUrl.trim(),
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json?.data?.id) {
      setCreativeError(json?.error || 'Gagal menyimpan draf kampanye');
      return null;
    }
    setDraftId(json.data.id);
    if (!campaignName.trim()) setCampaignName(cleanName);
    if (json.slotChanged) {
      setCreativeValid(false);
      setCreativePreviewUrl('');
      setCreativeMeta('');
    }
    return json.data.id as string;
  };

  const handleContinueToUpload = async () => {
    setCreativeError('');
    if (!activeSlot || !activePkg) return;
    setWizardStep(2);
  };

  const handleSlotChangeInUpload = async (nextSlotId: string) => {
    setSelectedSlotId(nextSlotId);
    setCreativeValid(false);
    setCreativePreviewUrl('');
    setCreativeMeta('');
    setCreativeError('');
    if (draftId && activePkg) {
      await fetch('/api/my/ads/drafts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          id: draftId,
          campaignName: campaignName.trim() || 'Kampanye Iklan',
          slotId: nextSlotId,
          packageId: activePkg.id,
          targetUrl: targetUrl.trim(),
        }),
      }).catch(() => {});
    }
  };

  const handleCreativeFileSelected = async (file: File | undefined) => {
    if (!file || !activeSlot) return;
    setCreativeError('');
    setCreativeMeta('');
    setCreativeValid(false);

    if (
      !file.type.startsWith('image/') &&
      !/\.(png|jpe?g|webp|gif|bmp|avif|svg)$/i.test(file.name)
    ) {
      setCreativeError('Gunakan file gambar (JPG, PNG, atau WebP).');
      return;
    }
    if (!targetUrl.trim() || !/^https?:\/\//i.test(targetUrl.trim())) {
      setCreativeError('Isi URL tujuan banner terlebih dahulu (diawali http:// atau https://).');
      return;
    }

    setUploadingCreative(true);
    let previewUrl: string | null = null;
    try {
      const converted = await convertImageFileToWebP(file, {
        exactWidth: activeSlot.width,
        exactHeight: activeSlot.height,
        requireExactSourceDimensions: true,
        quality: 0.88,
        targetMaxBytes: 150 * 1024,
        enforceTargetMaxBytes: true,
      });

      const ensuredId = await ensureDraftSaved();
      if (!ensuredId) return;

      const baseName = file.name.replace(/\.[^.]+$/, '') || 'banner';
      const fd = new FormData();
      fd.append('file', converted.blob, `${baseName}.webp`);
      fd.append('targetUrl', targetUrl.trim());
      const res = await fetch(`/api/my/ads/${encodeURIComponent(ensuredId)}/creative`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: fd,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCreativeValid(false);
        setCreativeError(json?.error || 'Validasi banner gagal di server.');
        return;
      }

      previewUrl = URL.createObjectURL(converted.blob);
      setCreativePreviewUrl(previewUrl);
      previewUrl = null;
      setCreativeValid(true);
      const savedPct =
        converted.originalSize > 0
          ? Math.max(0, Math.round((1 - converted.webpSize / converted.originalSize) * 100))
          : 0;
      const pctText = savedPct > 0 ? ` · hemat ${savedPct}%` : '';
      setCreativeMeta(
        `Banner WebP valid · ${converted.width} × ${converted.height} px · ${formatFileBytes(converted.webpSize)}${pctText}`
      );
      void loadData();
    } catch (err: unknown) {
      setCreativeError(err instanceof Error ? err.message : 'Gagal memproses banner ke WebP.');
    } finally {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setUploadingCreative(false);
    }
  };

  const handleSubmitForReview = async () => {
    if (!draftId || !creativeValid) return;
    setSubmittingReview(true);
    setCreativeError('');
    try {
      await ensureDraftSaved();
      const res = await fetch(`/api/my/ads/${encodeURIComponent(draftId)}/submit`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCreativeError(json?.error || 'Gagal mengirim pengajuan ke antrean review.');
        return;
      }
      setWizardNotice('Pengajuan berhasil dikirim ke antrean Review Admin.');
      await loadData();
      setViewMode('list');
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleStartCheckout = async () => {
    if (!checkoutTarget) return;
    setCheckoutBusy(true);
    setCheckoutError('');
    setSuggestedDates([]);
    try {
      const res = await fetch(`/api/my/ads/${encodeURIComponent(checkoutTarget.id)}/checkout`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ scheduleStart }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.status === 409) {
        setCheckoutError(json?.error || 'Kapasitas slot penuh pada jadwal tersebut.');
        if (Array.isArray(json?.suggestedDates)) {
          setSuggestedDates(json.suggestedDates);
        }
        return;
      }
      if (!res.ok || !json?.snapToken) {
        setCheckoutError(json?.error || 'Gagal memproses checkout Midtrans.');
        return;
      }

      const orderId = json.orderId as string;
      const snapRes = await openMidtransSnap(json.snapToken);
      const clientStatus = snapRes === 'error' ? 'failed' : undefined;
      await fetch('/api/payment/sync-status', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ orderId, clientStatus }),
      });
      setCheckoutTarget(null);
      await loadData();
    } catch (err: unknown) {
      setCheckoutError(err instanceof Error ? err.message : 'Checkout gagal.');
    } finally {
      setCheckoutBusy(false);
    }
  };

  const openReportModal = async (c: AdCampaign) => {
    setReportLoading(true);
    setReportDetail({ campaign: c, materials: [], auditLogs: [] });
    try {
      const res = await fetch(`/api/my/ads/${encodeURIComponent(c.id)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.data) {
        setReportDetail(json.data);
      }
    } finally {
      setReportLoading(false);
    }
  };

  const handleExtendCampaign = async (id: string) => {
    setExtendingId(id);
    try {
      const res = await fetch(`/api/my/ads/${encodeURIComponent(id)}/extend`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        await loadData();
        if (reportDetail?.campaign.id === id) {
          const json = await res.json().catch(() => null);
          if (json?.data) {
            setReportDetail((prev) => (prev ? { ...prev, campaign: json.data } : prev));
          }
        }
      }
    } finally {
      setExtendingId('');
    }
  };

  const handleDownloadCSV = async (c: AdCampaign) => {
    const res = await fetch(`/api/my/ads/${encodeURIComponent(c.id)}/report?format=csv`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `laporan-iklan-${c.id}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (viewMode === 'wizard') {
    const currentPrice = computePrice(activeSlot, activePkg);
    return (
      <div className="space-y-5">
        {/* Stepper Header */}
        <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className="p-2 rounded-xl border border-[#EAECF0] text-[#475467] hover:text-[#101828] hover:bg-[#F9FAFB] cursor-pointer"
              aria-label="Kembali ke Iklan Saya"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[#101828]">
                {wizardStep === 1 ? 'Pilih Penempatan & Paket Iklan' : 'Unggah Materi Banner & Pratinjau'}
              </h2>
              <p className="text-xs text-[#667085]">
                1 Pilih slot &amp; paket → 2 Unggah materi → 3 Review Admin → 4 Pembayaran
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 text-xs font-semibold">
            <span
              className={`px-2.5 py-1 rounded-full ${
                wizardStep === 1 ? 'bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white' : 'bg-[#F2F4F7] text-[#344054]'
              }`}
            >
              1. Slot &amp; Paket
            </span>
            <span
              className={`px-2.5 py-1 rounded-full ${
                wizardStep === 2 ? 'bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white' : 'bg-[#F2F4F7] text-[#344054]'
              }`}
            >
              2. Unggah Materi
            </span>
          </div>
        </div>

        {wizardStep === 1 ? (
          <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(catalog?.slots || []).map((slot) => {
                const isSelected = activeSlot?.id === slot.id;
                return (
                  <div
                    key={slot.id}
                    onClick={() => setSelectedSlotId(slot.id)}
                    className={`rounded-2xl border p-4 cursor-pointer transition-all space-y-3 ${
                      isSelected
                        ? 'border-[#0C111D] bg-[#F9FAFB] ring-1 ring-[#0C111D]'
                        : 'border-[#EAECF0] hover:border-[#D0D5DD]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-[#101828]">
                          {slot.name} • {slot.width} × {slot.height} px
                        </h3>
                        <p className="text-xs text-[#667085] mt-0.5">{slot.locationDesc}</p>
                      </div>
                      {isSelected && (
                        <span className="px-2 py-0.5 rounded-full bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-[10px] font-bold">
                          Dipilih
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      {(catalog?.packages || []).map((pkg) => {
                        const pkgPrice = computePrice(slot, pkg);
                        const pkgActive = isSelected && activePkg?.id === pkg.id;
                        return (
                          <button
                            key={pkg.id}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedSlotId(slot.id);
                              setSelectedPkgId(pkg.id);
                            }}
                            className={`px-3 py-2 rounded-xl border text-left transition-colors cursor-pointer ${
                              pkgActive
                                ? 'bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white border-[#0C111D]'
                                : 'bg-white text-[#344054] border-[#EAECF0] hover:border-[#D0D5DD]'
                            }`}
                          >
                            <div className="text-[11px] font-bold">{pkg.name}</div>
                            <div className="text-xs font-semibold tabular-nums mt-0.5">
                              {formatRp(pkgPrice)}
                            </div>
                            <div className={`text-[10px] ${pkgActive ? 'text-white/75' : 'text-[#667085]'}`}>
                              {pkg.targetImpressions.toLocaleString('id-ID')} impresi
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="pt-3 border-t border-[#EAECF0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs sm:text-sm text-[#344054]">
                Dipilih:{' '}
                <strong className="text-[#101828]">
                  {activeSlot?.name} · {activePkg?.name} ·{' '}
                  {activePkg?.targetImpressions.toLocaleString('id-ID')} impresi valid ({formatRp(currentPrice)})
                </strong>
              </div>
              <button
                type="button"
                disabled={!activeSlot || !activePkg}
                onClick={() => void handleContinueToUpload()}
                className="min-h-[42px] px-5 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs sm:text-sm font-semibold cursor-pointer disabled:opacity-50"
              >
                Lanjut ke Unggah
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Form Upload Left */}
            <div className="lg:col-span-7 bg-white rounded-2xl border border-[#EAECF0] p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#344054] mb-1">
                    Nama Kampanye
                  </label>
                  <input
                    type="text"
                    value={campaignName}
                    onChange={(e) => setCampaignName(e.target.value)}
                    placeholder="Mis. Promo Website Bisnis"
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#344054] mb-1">
                    Slot yang Dipilih
                  </label>
                  <CustomSelect
                    value={selectedSlotId}
                    onChange={(val) => void handleSlotChangeInUpload(val)}
                    ariaLabel="Slot yang Dipilih"
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-[#D0D5DD] rounded-xl bg-white outline-none focus:border-[#101828]"
                    options={(catalog?.slots || []).map((s) => ({
                      value: s.id,
                      label: `${s.name} · ${s.width} × ${s.height} px`,
                    }))}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#344054] mb-1">
                  URL Tujuan Banner
                </label>
                <input
                  type="url"
                  value={targetUrl}
                  onChange={(e) => setTargetUrl(e.target.value)}
                  placeholder="https://websiteanda.com/promo"
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
                />
              </div>

              {activeSlot && (
                <div className="rounded-2xl border border-[#EAECF0] bg-[#F9FAFB] p-4 space-y-3">
                  <div>
                    <h4 className="text-xs sm:text-sm font-bold text-[#101828]">
                      Unggah Banner {activeSlot.width} × {activeSlot.height} px
                    </h4>
                    <p className="text-xs text-[#667085] mt-0.5">
                      JPG, PNG, atau WebP · otomatis dikompres ke WebP (maks. 150 KB) · ukuran piksel harus tepat.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="min-h-[38px] inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{uploadingCreative ? 'Mengompres WebP...' : 'Pilih File Banner'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          void handleCreativeFileSelected(f);
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => downloadSlotTemplatePNG(activeSlot)}
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#344054] cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Unduh Template {activeSlot.width} × {activeSlot.height}</span>
                    </button>
                  </div>

                  {creativeError && (
                    <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-medium text-rose-700 flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{creativeError}</span>
                    </div>
                  )}

                  {creativeMeta && !creativeError && (
                    <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-medium text-emerald-700 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{creativeMeta}</span>
                    </div>
                  )}
                </div>
              )}

              <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setWizardStep(1)}
                  className="min-h-[40px] px-4 py-2 rounded-xl border border-[#D0D5DD] bg-white text-xs font-semibold text-[#344054] cursor-pointer"
                >
                  Kembali ke Pilihan Slot
                </button>
                <button
                  type="button"
                  disabled={!creativeValid || submittingReview || uploadingCreative}
                  onClick={() => void handleSubmitForReview()}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs sm:text-sm font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  {submittingReview ? 'Mengirim...' : 'Kirim untuk Review'}
                </button>
              </div>
            </div>

            {/* Live Preview Right */}
            <div className="lg:col-span-5 bg-white rounded-2xl border border-[#EAECF0] p-5 space-y-3">
              <div className="text-xs font-bold uppercase tracking-wider text-[#667085]">
                Pratinjau di Halaman {activeSlot?.id === 'mobile_feed' ? 'Daftar Mobile' : 'Artikel'}
              </div>
              <div className="rounded-2xl border border-[#EAECF0] bg-[#F9FAFB] p-4 space-y-3">
                <div className="space-y-1.5">
                  <div className="h-3.5 w-3/4 rounded bg-[#E4E7EC]" />
                  <div className="h-2.5 w-full rounded bg-[#EAECF0]" />
                  <div className="h-2.5 w-5/6 rounded bg-[#EAECF0]" />
                </div>

                <div className="py-2 flex flex-col items-center">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#667085] mb-1.5">
                    Iklan · {activeSlot?.width} × {activeSlot?.height} px
                  </span>
                  {creativePreviewUrl ? (
                    <img
                      src={creativePreviewUrl}
                      alt="Pratinjau Banner"
                      style={{
                        width: activeSlot?.width || 300,
                        height: activeSlot?.height || 250,
                      }}
                      className="max-w-full object-contain rounded-xl border border-[#D0D5DD] bg-white shadow-xs"
                    />
                  ) : (
                    <div
                      style={{
                        width: Math.min(activeSlot?.width || 300, 320),
                        height: activeSlot?.height || 200,
                      }}
                      className="max-w-full rounded-xl border border-dashed border-[#D0D5DD] bg-white flex flex-col items-center justify-center text-center p-4 text-xs text-[#667085]"
                    >
                      <Sparkles className="w-5 h-5 text-[#98A2B3] mb-1" />
                      <span>Unggah banner untuk melihat pratinjau ukuran asli</span>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="h-2.5 w-full rounded bg-[#EAECF0]" />
                  <div className="h-2.5 w-2/3 rounded bg-[#EAECF0]" />
                </div>
              </div>
              <div className="text-xs text-[#667085]">
                Total Paket: <strong className="text-[#101828]">{formatRp(currentPrice)}</strong> ·{' '}
                {activePkg?.targetImpressions.toLocaleString('id-ID')} impresi valid · masa tayang{' '}
                {activePkg?.durationDays || 30} hari.
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm sm:text-base font-bold text-[#101828]">
            Iklan Saya ({campaigns.length})
          </h2>
          <p className="text-xs text-[#667085]">
            Pilih slot, unggah materi banner sesuai ukuran, tunggu persetujuan Admin, lalu bayar &amp; pantau laporan impresi valid.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadData()}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#344054] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={startNewWizard}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Beli Iklan</span>
          </button>
        </div>
      </div>

      {wizardNotice && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-semibold text-emerald-700 flex items-center justify-between">
          <span>{wizardNotice}</span>
          <button type="button" onClick={() => setWizardNotice('')} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 3 Summary Cards (Page 12) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="bg-white rounded-2xl border border-[#EAECF0] p-4">
          <div className="text-xs font-semibold text-[#667085]">Sedang tayang</div>
          <div className="text-xl font-bold text-[#101828] mt-1">{summary.activeCount} kampanye</div>
        </div>
        <div className="bg-white rounded-2xl border border-[#EAECF0] p-4">
          <div className="text-xs font-semibold text-[#667085]">Perlu revisi</div>
          <div className="text-xl font-bold text-amber-700 mt-1">{summary.revisionCount} kampanye</div>
        </div>
        <div className="bg-white rounded-2xl border border-[#EAECF0] p-4">
          <div className="text-xs font-semibold text-[#667085]">Menunggu bayar</div>
          <div className="text-xl font-bold text-emerald-700 mt-1 tabular-nums">
            {formatRp(summary.awaitingPayAmount)}
          </div>
        </div>
      </div>

      {/* Filter Pills */}
      <div className="flex flex-wrap gap-1.5">
        {[
          { key: 'all', label: 'Semua' },
          { key: 'revision', label: 'Draf / Revisi' },
          { key: 'review', label: 'Menunggu Review' },
          { key: 'ready_pay', label: 'Siap Bayar' },
          { key: 'active', label: 'Tayang / Terjadwal' },
          { key: 'done', label: 'Selesai / Kurang Tayang' },
        ].map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setStatusFilter(f.key)}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer ${
              statusFilter === f.key
                ? 'bg-[#101828] text-white border-[#101828]'
                : 'bg-white text-[#475467] border-[#EAECF0] hover:bg-[#F9FAFB]'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Campaign List */}
      {loading && campaigns.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#EAECF0] p-8 text-center text-xs text-[#667085]">
          Memuat daftar kampanye iklan Anda...
        </div>
      ) : filteredCampaigns.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#EAECF0] p-8 text-center space-y-3">
          <p className="text-sm font-bold text-[#101828]">Belum ada kampanye iklan di kategori ini</p>
          <p className="text-xs text-[#667085] max-w-md mx-auto">
            Pilih slot yang tersedia, unggah banner sesuai ukuran piksel, lalu kirim untuk review sebelum membayar.
          </p>
          <button
            type="button"
            onClick={startNewWizard}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Buat Kampanye Iklan</span>
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredCampaigns.map((c) => {
            const badge = getStatusBadge(c);
            const pct =
              c.targetImpressions > 0
                ? Math.min(100, Math.round((c.validImpressions / c.targetImpressions) * 100))
                : 0;
            const ctr =
              c.validImpressions > 0
                ? ((c.validClicks / c.validImpressions) * 100).toFixed(2)
                : '0.00';

            return (
              <div
                key={c.id}
                className="bg-white rounded-2xl border border-[#EAECF0] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  {c.activeImageUrl ? (
                    <img
                      src={c.activeImageUrl}
                      alt={c.campaignName}
                      className="w-16 h-12 rounded-lg border border-[#EAECF0] object-cover bg-[#F9FAFB] shrink-0"
                    />
                  ) : (
                    <div className="w-16 h-12 rounded-lg border border-dashed border-[#D0D5DD] bg-[#F9FAFB] flex items-center justify-center text-[10px] text-[#98A2B3] shrink-0">
                      {c.slotWidth}×{c.slotHeight}
                    </div>
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-[#101828] truncate">
                        {c.campaignName}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${badge.cls}`}
                      >
                        {badge.label}
                      </span>
                    </div>
                    <div className="text-xs text-[#667085] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span>{c.slotName} ({c.slotWidth}×{c.slotHeight})</span>
                      <span>·</span>
                      <span>{c.packageName} · {formatRp(c.lockedPrice)}</span>
                      {c.paymentStatus === 'paid' && (
                        <>
                          <span>·</span>
                          <span>
                            {c.validImpressions.toLocaleString('id-ID')} /{' '}
                            {c.targetImpressions.toLocaleString('id-ID')} impresi · {c.validClicks} klik ({ctr}% CTR)
                          </span>
                        </>
                      )}
                    </div>
                    {c.materialStatus === 'needs_revision' && c.reviewNote && (
                      <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 mt-1">
                        Catatan Admin: <strong>{c.reviewNote}</strong>
                      </div>
                    )}
                    {c.paymentStatus === 'paid' && (
                      <div className="w-full max-w-xs h-1.5 rounded-full bg-[#F2F4F7] overflow-hidden mt-1.5">
                        <div className="h-full bg-[#0C111D]" style={{ width: `${pct}%` }} />
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {(c.materialStatus === 'draft' || c.materialStatus === 'needs_revision') && (
                    <button
                      type="button"
                      onClick={() => resumeDraftWizard(c)}
                      className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold cursor-pointer"
                    >
                      {c.materialStatus === 'needs_revision' ? 'Unggah Ulang' : 'Lanjutkan'}
                    </button>
                  )}

                  {c.materialStatus === 'approved' && c.paymentStatus !== 'paid' && (
                    <button
                      type="button"
                      onClick={() => {
                        setCheckoutTarget(c);
                        setCheckoutError('');
                        setSuggestedDates([]);
                        setScheduleStart(new Date().toISOString().slice(0, 10));
                      }}
                      className="min-h-[36px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold cursor-pointer"
                    >
                      <CreditCard className="w-3.5 h-3.5" />
                      <span>Bayar Sekarang</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void openReportModal(c)}
                    className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#344054] cursor-pointer"
                  >
                    <BarChart3 className="w-3.5 h-3.5" />
                    <span>{c.paymentStatus === 'paid' ? 'Lihat Laporan' : 'Detail'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Checkout Modal with Slot Capacity Reservation & Schedule Picker */}
      {checkoutTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#EAECF0] max-w-md w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-[#101828]">Konfirmasi &amp; Pembayaran</h3>
                <p className="text-xs text-[#667085] mt-0.5">{checkoutTarget.campaignName}</p>
              </div>
              <button
                type="button"
                onClick={() => setCheckoutTarget(null)}
                className="p-1 text-[#667085] hover:text-[#101828] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-[#F9FAFB] border border-[#EAECF0] p-3.5 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-[#667085]">Slot &amp; Ukuran</span>
                <span className="font-semibold text-[#101828]">
                  {checkoutTarget.slotName} ({checkoutTarget.slotWidth}×{checkoutTarget.slotHeight})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#667085]">Paket Kuota</span>
                <span className="font-semibold text-[#101828]">
                  {checkoutTarget.packageName} · {checkoutTarget.targetImpressions.toLocaleString('id-ID')} impresi
                </span>
              </div>
              <div className="flex justify-between pt-1.5 border-t border-[#EAECF0]">
                <span className="font-semibold text-[#101828]">Total Tagihan</span>
                <span className="text-sm font-bold text-[#101828] tabular-nums">
                  {formatRp(checkoutTarget.lockedPrice)}
                </span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#344054] mb-1">
                Tanggal Mulai Tayang (Masa Tayang {checkoutTarget.durationDays} Hari)
              </label>
              <CustomDatePicker
                mode="date"
                min={new Date().toISOString().slice(0, 10)}
                value={scheduleStart}
                onChange={setScheduleStart}
                ariaLabel="Tanggal Mulai Tayang"
                clearable={false}
                className="w-full min-h-[38px] px-3 py-1.5 text-xs border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
              />
            </div>

            {checkoutError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 space-y-2 text-xs text-rose-700">
                <div className="font-semibold">{checkoutError}</div>
                {suggestedDates.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {suggestedDates.map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setScheduleStart(d)}
                        className="px-2.5 py-1 rounded-lg bg-white border border-rose-200 text-[#101828] font-semibold cursor-pointer"
                      >
                        Coba {d}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setCheckoutTarget(null)}
                className="min-h-[38px] px-4 py-1.5 rounded-xl border border-[#D0D5DD] text-xs font-semibold text-[#344054] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={checkoutBusy}
                onClick={() => void handleStartCheckout()}
                className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {checkoutBusy ? 'Memproses...' : 'Lanjut Bayar Midtrans'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Campaign Detail & Report Modal (Page 10) */}
      {reportDetail && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#EAECF0] max-w-lg w-full max-h-[90vh] overflow-y-auto p-5 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-[#101828]">
                  {reportDetail.campaign.campaignName}
                </h3>
                <p className="text-xs text-[#667085] mt-0.5">
                  {reportDetail.campaign.slotName} · {reportDetail.campaign.packageName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReportDetail(null)}
                className="p-1 text-[#667085] hover:text-[#101828] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {reportLoading ? (
              <div className="py-6 text-center text-xs text-[#667085]">Memuat detail...</div>
            ) : (
              <>
                <div className="rounded-xl bg-[#F9FAFB] border border-[#EAECF0] p-4 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#344054]">Progres Impresi Valid</span>
                    <span className="font-bold text-[#101828] tabular-nums">
                      {reportDetail.campaign.validImpressions.toLocaleString('id-ID')} /{' '}
                      {reportDetail.campaign.targetImpressions.toLocaleString('id-ID')}
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-[#E4E7EC] overflow-hidden">
                    <div
                      className="h-full bg-[#0C111D]"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.round(
                            (reportDetail.campaign.validImpressions /
                              Math.max(1, reportDetail.campaign.targetImpressions)) *
                              100
                          )
                        )}%`,
                      }}
                    />
                  </div>
                  <div className="flex flex-wrap gap-3 text-xs text-[#475467]">
                    <span>
                      <strong>{reportDetail.campaign.validClicks}</strong> klik
                    </span>
                    <span>·</span>
                    <span>
                      CTR{' '}
                      <strong>
                        {reportDetail.campaign.validImpressions > 0
                          ? (
                              (reportDetail.campaign.validClicks /
                                reportDetail.campaign.validImpressions) *
                              100
                            ).toFixed(2)
                          : '0.00'}
                        %
                      </strong>
                    </span>
                    <span>·</span>
                    <span>
                      Sisa{' '}
                      <strong>
                        {Math.max(
                          0,
                          reportDetail.campaign.targetImpressions -
                            reportDetail.campaign.validImpressions
                        ).toLocaleString('id-ID')}
                      </strong>
                    </span>
                  </div>
                  {reportDetail.campaign.scheduleStart && (
                    <div className="text-[11px] text-[#667085] flex items-center gap-1.5 pt-1">
                      <Clock className="w-3.5 h-3.5" />
                      <span>
                        Jadwal: {formatDateID(reportDetail.campaign.scheduleStart)} –{' '}
                        {formatDateID(reportDetail.campaign.scheduleEnd)}
                      </span>
                    </div>
                  )}
                </div>

                {reportDetail.campaign.targetUrl && (
                  <a
                    href={reportDetail.campaign.targetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#101828] hover:underline"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{reportDetail.campaign.targetUrl}</span>
                  </a>
                )}

                {reportDetail.materials.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-bold text-[#344054]">Riwayat Versi Materi</div>
                    <div className="space-y-1.5">
                      {reportDetail.materials.map((m) => (
                        <div
                          key={m.id}
                          className="rounded-xl border border-[#EAECF0] px-3 py-2 text-xs flex items-center justify-between gap-2"
                        >
                          <div>
                            <span className="font-semibold text-[#101828]">Versi {m.version}</span> ·{' '}
                            {m.width}×{m.height} · {Math.round(m.sizeBytes / 1024)} KB
                            {m.reviewNote && (
                              <div className="text-[11px] text-[#667085] mt-0.5">
                                Catatan: {m.reviewNote}
                              </div>
                            )}
                          </div>
                          <span className="text-[11px] font-semibold text-[#475467] capitalize">
                            {m.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#EAECF0]">
                  <button
                    type="button"
                    onClick={() => void handleDownloadCSV(reportDetail.campaign)}
                    className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#344054] cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>Unduh Laporan CSV</span>
                  </button>

                  {reportDetail.campaign.campaignStatus === 'under_delivered' &&
                    !reportDetail.campaign.extendedOnce &&
                    reportDetail.campaign.validImpressions <
                      reportDetail.campaign.targetImpressions && (
                      <button
                        type="button"
                        disabled={extendingId === reportDetail.campaign.id}
                        onClick={() => void handleExtendCampaign(reportDetail.campaign.id)}
                        className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {extendingId === reportDetail.campaign.id
                          ? 'Memperpanjang...'
                          : 'Perpanjang 14 Hari (1x)'}
                      </button>
                    )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
