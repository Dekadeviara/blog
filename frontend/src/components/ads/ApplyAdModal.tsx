import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  X,
  Check,
  Sparkles,
  Megaphone,
  ArrowRight,
  ArrowLeft,
  ShieldCheck,
  CreditCard,
  Copy,
  BarChart3,
  AlertCircle,
  ExternalLink,
  CheckCircle2,
  Zap,
  Upload,
  Image as ImageIcon,
  RefreshCw,
} from 'lucide-react';
import type { SponsorAd, AdPlacement, SponsorAdPackage } from '../../types';
import { uploadImageAsWebP, formatFileBytes } from '../../utils/imageUpload';
import { saveSponsorHistoryItem } from '../../utils/sponsorHistory';
import { ensureSnapScript } from '../../utils/midtransSnap';
import { fetchLinkPreview, isValidHttpUrl } from '../../utils/linkPreview';

interface ApplyAdModalProps {
  isOpen: boolean;
  authToken?: string;
  onClose: () => void;
  onActivated?: () => void;
  onOpenReport?: (token: string) => void;
}

interface PackageOption {
  id: string;
  name: string;
  tier: string;
  price: number;
  priceLabel: string;
  quotaLabel: string;
  placementLabel: string;
  defaultPlacement: 'all' | AdPlacement;
  weightLabel: string;
  popular?: boolean;
  features: string[];
}

const SPONSOR_AREA_OPTIONS: Array<{
  key: 'article_all' | 'landing_all' | 'popup_all' | 'all';
  label: string;
  desc: string;
}> = [
  {
    key: 'article_all',
    label: 'Di Halaman Artikel',
    desc: 'Rata di atas, tengah, bawah & sidebar artikel',
  },
  {
    key: 'landing_all',
    label: 'Di Halaman Beranda',
    desc: 'Atas halaman, bawah hero & sela daftar artikel',
  },
  {
    key: 'popup_all',
    label: 'Popup / Mengambang',
    desc: 'Popup awal beranda, sticky bawah & pojok desktop',
  },
  {
    key: 'all',
    label: 'Semua Area',
    desc: 'Beranda + seluruh halaman Artikel + Popup/Mengambang',
  },
];

const SPONSOR_PLACEMENT_LABEL_MAP: Record<string, string> = {
  article_all: 'Di Halaman Artikel',
  landing_all: 'Di Halaman Beranda',
  popup_all: 'Popup / Mengambang',
  all: 'Semua Area (Beranda, Artikel & Popup)',
  'in-article': 'Di Halaman Artikel (Tengah Bacaan)',
  sidebar: 'Di Halaman Artikel (Sidebar)',
};

const PACKAGES: PackageOption[] = [
  {
    id: 'area_artikel',
    name: 'Iklan di Halaman Artikel',
    tier: 'Area Artikel',
    price: 1500000,
    priceLabel: 'Rp 1.500.000',
    quotaLabel: '10.000 Views',
    placementLabel: 'Di Halaman Artikel',
    defaultPlacement: 'article_all',
    weightLabel: 'Bobot 1x',
    features: [
      'Tayang merata di halaman artikel (atas, tengah bacaan, bawah, & sidebar)',
      'Harga flat untuk seluruh posisi di artikel',
      'Kuota 10.000 tayangan terukur real-time',
    ],
  },
  {
    id: 'area_beranda',
    name: 'Iklan di Halaman Beranda',
    tier: 'Area Beranda',
    price: 2500000,
    priceLabel: 'Rp 2.500.000',
    quotaLabel: '12.000 Views',
    placementLabel: 'Di Halaman Beranda',
    defaultPlacement: 'landing_all',
    weightLabel: 'Bobot 2x',
    features: [
      'Tampil strategis di Beranda utama (atas, bawah hero, & sela artikel)',
      'Prioritas rotasi 2x lebih sering',
      'Kuota 12.000 tayangan + laporan live',
    ],
  },
  {
    id: 'area_popup',
    name: 'Iklan Popup & Mengambang',
    tier: 'High Impact',
    price: 3500000,
    priceLabel: 'Rp 3.500.000',
    quotaLabel: '15.000 Views',
    placementLabel: 'Popup / Mengambang',
    defaultPlacement: 'popup_all',
    weightLabel: 'Bobot 3x',
    features: [
      'Popup awal beranda, sticky banner bawah, & pojok mengambang',
      'Visibilitas tinggi dengan bobot 3x',
      'Kuota 15.000 tayangan + monitoring CTR live',
    ],
  },
  {
    id: 'area_semua',
    name: 'Paket Semua Area',
    tier: 'Terlengkap',
    price: 5000000,
    priceLabel: 'Rp 5.000.000',
    quotaLabel: '30.000 Views',
    placementLabel: 'Semua Area',
    defaultPlacement: 'all',
    weightLabel: 'Bobot 5x',
    popular: true,
    features: [
      'Dominasi Halaman Beranda, Artikel, hingga Popup/Mengambang',
      'Prioritas rotasi tertinggi 5x lipat',
      'Kuota 30.000 tayangan dengan laporan instan',
    ],
  },
];

const BANNER_PRESETS = [
  {
    label: 'SaaS Analytics',
    url: 'https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=1200&q=80',
  },
  {
    label: 'Dev Tools',
    url: 'https://images.unsplash.com/photo-1555066931-4365d14bab8c?auto=format&fit=crop&w=1200&q=80',
  },
  {
    label: 'B2B Fintech',
    url: 'https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?auto=format&fit=crop&w=1200&q=80',
  },
];

const INPUT_CLASS =
  'w-full min-h-[44px] sm:min-h-[40px] px-3 py-2 text-base sm:text-sm bg-white border border-[#D0D5DD] rounded-xl focus:border-[#101828] focus:ring-1 focus:ring-[#101828]/15 outline-none text-[#101828] placeholder-[#98A2B3] transition-colors';

function toPackageOption(p: SponsorAdPackage): PackageOption {
  const formattedPrice = `Rp ${new Intl.NumberFormat('id-ID').format(p.price)}`;
  const quotaLabel =
    p.maxImpressions > 0
      ? `${new Intl.NumberFormat('id-ID').format(p.maxImpressions)} Views`
      : 'Unlimited Views';
  return {
    id: p.id,
    name: p.name,
    tier: p.badge || p.id,
    price: p.price,
    priceLabel: formattedPrice,
    quotaLabel,
    placementLabel: p.placementLabel || 'Slot Iklan',
    defaultPlacement: p.defaultPlacement || 'all',
    weightLabel: `Bobot ${p.weight}x`,
    popular: Boolean(p.recommended),
    features: Array.isArray(p.features) ? p.features : [],
  };
}

export const ApplyAdModal: React.FC<ApplyAdModalProps> = ({
  isOpen,
  authToken = '',
  onClose,
  onActivated,
  onOpenReport,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [packages, setPackages] = useState<PackageOption[]>(PACKAGES);
  const [selectedPkg, setSelectedPkg] = useState<PackageOption>(PACKAGES[PACKAGES.length - 1]);

  // Form fields
  const [sponsorName, setSponsorName] = useState('');
  const [picName, setPicName] = useState('');
  const [email, setEmail] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [targetUrl, setTargetUrl] = useState('');
  const [placement, setPlacement] = useState<'all' | AdPlacement>('all');

  // Drag & drop banner upload state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDraggingBanner, setIsDraggingBanner] = useState(false);
  const [bannerUploading, setBannerUploading] = useState(false);
  const [bannerUploadError, setBannerUploadError] = useState('');
  const [bannerMeta, setBannerMeta] = useState('');
  const [bannerLoadError, setBannerLoadError] = useState(false);
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [fetchingLinkPreview, setFetchingLinkPreview] = useState(false);
  const [linkPreviewHint, setLinkPreviewHint] = useState<{
    type: 'info' | 'success' | 'warn';
    text: string;
  } | null>(null);
  const [autoFilledImageUrl, setAutoFilledImageUrl] = useState('');
  const lastPreviewedUrlRef = useRef('');

  // Checkout / Midtrans state
  const [submitting, setSubmitting] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [error, setError] = useState('');
  const [midtransWarning, setMidtransWarning] = useState('');
  const [createdAd, setCreatedAd] = useState<SponsorAd | null>(null);
  const [snapToken, setSnapToken] = useState('');
  const [paidSuccess, setPaidSuccess] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [demoSimulationEnabled, setDemoSimulationEnabled] = useState(false);

  // Sync Midtrans client key & dynamic ad packages from DB when modal opens
  useEffect(() => {
    if (!isOpen) return;
    fetch('/api/settings/public')
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        setDemoSimulationEnabled(Boolean(json?.demoSimulationEnabled));
        if (json?.clientKey) {
          ensureSnapScript(
            json.clientKey,
            json.snapJsUrl || 'https://app.sandbox.midtrans.com/snap/snap.js'
          );
        }
      })
      .catch(() => {});

    fetch('/api/ads/packages')
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        const list: SponsorAdPackage[] = Array.isArray(json?.data) ? json.data : [];
        if (list.length > 0) {
          const mapped = list.map(toPackageOption);
          setPackages(mapped);
          setSelectedPkg((prev) => {
            const next = mapped.find((m) => m.id === prev.id) || mapped[0];
            if (next) setPlacement(next.defaultPlacement);
            return next;
          });
        }
      })
      .catch(() => {});
  }, [isOpen]);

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
          setImageUrl((prev) => {
            const currentImg = prev.trim();
            const isCustomImg =
              Boolean(currentImg) && currentImg !== autoFilledImageUrl;
            if (!force && isCustomImg) {
              return prev;
            }
            applied = true;
            return preview.imageUrl;
          });
          if (applied) {
            setBannerLoadError(false);
            setBannerUploadError('');
            setBannerMeta('Foto pratinjau diambil otomatis dari link tujuan');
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
    if (!isOpen) return;
    const trimmed = targetUrl.trim();
    if (!isValidHttpUrl(trimmed) || lastPreviewedUrlRef.current === trimmed) {
      return;
    }
    const timer = window.setTimeout(() => {
      handleFetchLinkPreview(trimmed, false);
    }, 650);
    return () => window.clearTimeout(timer);
  }, [isOpen, targetUrl, handleFetchLinkPreview]);

  if (!isOpen) return null;

  const resetForm = () => {
    setStep(1);
    const defaultPkg = packages.find((p) => p.popular) || packages[0] || PACKAGES[0];
    setSelectedPkg(defaultPkg);
    setPlacement(defaultPkg.defaultPlacement || 'all');
    setImageUrl('');
    setShowUrlInput(false);
    setAutoFilledImageUrl('');
    setLinkPreviewHint(null);
    lastPreviewedUrlRef.current = '';
    setError('');
    setMidtransWarning('');
    setCreatedAd(null);
    setSnapToken('');
    setPaidSuccess(false);
    setCopiedLink(false);
    setBannerUploadError('');
    setBannerMeta('');
    setBannerLoadError(false);
  };

  const handleClose = () => {
    if (paidSuccess) {
      resetForm();
    }
    onClose();
  };

  const handleChoosePackage = (pkg: PackageOption) => {
    setSelectedPkg(pkg);
    setPlacement(pkg.defaultPlacement);
  };

  const handleChooseArea = (areaKey: 'article_all' | 'landing_all' | 'popup_all' | 'all') => {
    setPlacement(areaKey);
    const matched = packages.find((p) => p.defaultPlacement === areaKey);
    if (matched) {
      setSelectedPkg(matched);
    }
  };

  const handleBannerFile = async (file: File) => {
    setBannerUploading(true);
    setBannerUploadError('');
    setBannerMeta('');
    try {
      const uploaded = await uploadImageAsWebP(file, { authToken: authToken || undefined });
      if (!uploaded.url) {
        throw new Error('URL hasil unggahan tidak ditemukan.');
      }
      setBannerLoadError(false);
      setAutoFilledImageUrl('');
      setLinkPreviewHint(null);
      setImageUrl(uploaded.url);
      setBannerMeta(
        `WebP ${uploaded.width}×${uploaded.height} • ${formatFileBytes(uploaded.webpSize)}`
      );
    } catch (err: unknown) {
      setBannerUploadError(
        err instanceof Error ? err.message : 'Gagal mengunggah gambar banner.'
      );
    } finally {
      setBannerUploading(false);
    }
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!imageUrl.trim()) {
      setError('Silakan unggah atau pilih gambar banner iklan terlebih dahulu.');
      return;
    }
    setSubmitting(true);
    setError('');
    setMidtransWarning('');

    try {
      const res = await fetch('/api/ads/apply', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({
          sponsorName: sponsorName.trim(),
          picName: picName.trim(),
          email: email.trim(),
          whatsapp: whatsapp.trim(),
          title: title.trim(),
          description: description.trim(),
          imageUrl: imageUrl.trim(),
          targetUrl: targetUrl.trim(),
          placement,
          packageName: selectedPkg.name,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Gagal mengajukan iklan sponsor');
      }
      setCreatedAd(json.data);
      saveSponsorHistoryItem(json.data);
      setSnapToken(json.snapToken || json.data?.snapToken || '');
      if (json.midtransWarning) {
        setMidtransWarning(json.midtransWarning);
      }
      setStep(3);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan sistem');
    } finally {
      setSubmitting(false);
    }
  };

  const activateOrderAfterPayment = async (adId: string) => {
    const res = await fetch(`/api/ads/simulate-pay/${encodeURIComponent(adId)}`, {
      method: 'POST',
      headers: authToken ? { Authorization: `Bearer ${authToken}` } : undefined,
    });
    const json = await res.json();
    if (!res.ok) {
      throw new Error(json.error || 'Gagal mengaktifkan iklan setelah pembayaran');
    }
    setCreatedAd(json.data);
    saveSponsorHistoryItem(json.data);
    setPaidSuccess(true);
    onActivated?.();
  };

  const syncOrderAfterPayment = async (orderCode: string) => {
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await fetch('/api/payment/sync-status', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({ orderId: orderCode }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.data?.paymentStatus === 'paid') {
        setCreatedAd(json.data);
        saveSponsorHistoryItem(json.data);
        setPaidSuccess(true);
        onActivated?.();
        return;
      }
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 900));
      }
    }
    throw new Error('Pembayaran sedang dikonfirmasi Midtrans. Iklan akan otomatis aktif setelah verifikasi.');
  };

  const handlePayWithMidtrans = () => {
    if (!createdAd) return;
    if (!snapToken) {
      setError(
        demoSimulationEnabled
          ? 'Snap token Midtrans belum tersedia. Gunakan tombol Simulasi Bayar Berhasil untuk demo.'
          : 'Snap token Midtrans belum tersedia. Silakan coba beberapa saat lagi.'
      );
      return;
    }
    if (!window.snap) {
      setError(
        demoSimulationEnabled
          ? 'Skrip Midtrans Snap belum termuat. Silakan coba lagi atau gunakan tombol Simulasi Bayar Berhasil.'
          : 'Skrip Midtrans Snap belum termuat. Silakan muat ulang halaman.'
      );
      return;
    }
    setError('');
    window.snap.pay(snapToken, {
      onSuccess: async () => {
        try {
          await syncOrderAfterPayment(createdAd.orderId);
        } catch (err: unknown) {
          setMidtransWarning(err instanceof Error ? err.message : 'Menunggu konfirmasi Midtrans...');
        }
      },
      onPending: () => {
        setMidtransWarning(
          'Pembayaran masih pending di Midtrans. Iklan akan otomatis aktif begitu transaksi diselesaikan.'
        );
      },
      onError: () => {
        setError('Pembayaran ditolak atau gagal di Midtrans.');
        void fetch('/api/payment/sync-status', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          },
          body: JSON.stringify({ orderId: createdAd.orderId, clientStatus: 'failed' }),
        }).catch(() => {});
      },
      onClose: () => {
        void fetch('/api/payment/sync-status', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          },
          body: JSON.stringify({ orderId: createdAd.orderId }),
        }).catch(() => {});
      },
    });
  };

  const handleSimulatePay = async () => {
    if (!createdAd) return;
    setSimulating(true);
    setError('');
    try {
      await activateOrderAfterPayment(createdAd.id);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal simulasi pembayaran');
    } finally {
      setSimulating(false);
    }
  };

  const reportUrl =
    createdAd && typeof window !== 'undefined'
      ? `${window.location.origin}/sponsor/report?token=${createdAd.secretToken}`
      : createdAd
        ? `/sponsor/report?token=${createdAd.secretToken}`
        : '';

  const copyReportLink = async () => {
    if (!reportUrl) return;
    try {
      await navigator.clipboard.writeText(reportUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Pasang Iklan Sponsor"
      className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center p-0 sm:p-5 bg-[#101828]/65 backdrop-blur-xs"
      onClick={handleClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl bg-[#FFFFFF] rounded-t-3xl sm:rounded-3xl border border-[#EAECF0] shadow-2xl overflow-hidden max-h-[94dvh] sm:max-h-[92dvh] flex flex-col"
      >
        {/* Header */}
        <div className="px-4 sm:px-7 py-3.5 sm:py-4 bg-white border-b border-[#EAECF0] flex items-center justify-between gap-2.5 sm:gap-3 shrink-0">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white flex items-center justify-center shrink-0">
              <Megaphone className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-sm sm:text-lg font-bold text-[#101828] leading-snug">
                Pasang Iklan Sponsor
              </h2>
              <p className="text-[11px] sm:text-xs text-[#667085] truncate">
                Pembayaran otomatis &amp; laporan live transparan
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {onOpenReport && (
              <button
                type="button"
                onClick={() => {
                  handleClose();
                  onOpenReport('');
                }}
                className="min-h-[36px] inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-[11px] sm:text-xs font-semibold text-[#344054] whitespace-nowrap cursor-pointer transition-colors"
              >
                <BarChart3 className="w-3.5 h-3.5 shrink-0" />
                <span className="sm:hidden">Laporan</span>
                <span className="hidden sm:inline">Cek Laporan</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleClose}
              aria-label="Tutup modal pasang iklan"
              className="w-9 h-9 rounded-xl text-[#667085] hover:text-[#101828] hover:bg-[#F2F4F7] flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Clean Enterprise Stepper Bar */}
        {!paidSuccess && (
          <div className="px-4 sm:px-7 py-2 sm:py-2.5 bg-[#F9FAFB] border-b border-[#EAECF0] grid grid-cols-3 sm:flex sm:items-center sm:justify-between gap-1.5 sm:gap-2 text-[11px] sm:text-xs shrink-0">
            {[
              { n: 1 as const, shortLabel: '1. Paket', label: '1. Pilih Paket' },
              { n: 2 as const, shortLabel: '2. Materi', label: '2. Data & Materi Iklan' },
              { n: 3 as const, shortLabel: '3. Bayar', label: '3. Bayar via Midtrans' },
            ].map((item) => {
              const active = step === item.n;
              const done = step > item.n;
              return (
                <div
                  key={item.n}
                  className={`inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1.5 sm:py-1 rounded-full font-semibold whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white'
                      : done
                        ? 'bg-white text-[#101828] border border-[#D0D5DD]'
                        : 'text-[#667085]'
                  }`}
                >
                  {done && <Check className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#101828] shrink-0" />}
                  <span className="sm:hidden">{item.shortLabel}</span>
                  <span className="hidden sm:inline">{item.label}</span>
                </div>
              );
            })}
          </div>
        )}

        {/* Body */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-3.5 sm:space-y-4">
          {error && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs sm:text-sm flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* STEP 1: PILIH PAKET */}
          {step === 1 && !paidSuccess && (
            <div
              className={`grid grid-cols-1 gap-4 pt-2.5 sm:pt-1 ${
                packages.length >= 4
                  ? 'sm:grid-cols-2 lg:grid-cols-4'
                  : 'md:grid-cols-3'
              }`}
            >
              {packages.map((pkg) => {
                const isSelected = selectedPkg.id === pkg.id;
                return (
                  <div
                    key={pkg.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleChoosePackage(pkg)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleChoosePackage(pkg);
                      }
                    }}
                    className={`relative rounded-2xl p-4 sm:p-5 border text-left transition-all cursor-pointer flex flex-col justify-between gap-3.5 sm:gap-4 ${
                      isSelected
                        ? 'bg-white border-[#0C111D] ring-2 ring-[#0C111D]/10 shadow-sm'
                        : 'bg-white border-[#EAECF0] hover:border-[#D0D5DD]'
                    }`}
                  >
                    {pkg.popular && (
                      <span className="absolute -top-2.5 right-4 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-[10px] font-bold uppercase tracking-wider">
                        <Sparkles className="w-3 h-3" />
                        <span>Populer</span>
                      </span>
                    )}

                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-[#667085]">
                          {pkg.tier}
                        </span>
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#F2F4F7] text-[#344054]">
                          {pkg.weightLabel}
                        </span>
                      </div>
                      <h3 className="text-base font-bold text-[#101828]">{pkg.name}</h3>
                      <div className="text-2xl font-extrabold text-[#101828]">
                        {pkg.priceLabel}
                      </div>
                      <p className="text-xs font-semibold text-[#475467]">
                        {pkg.quotaLabel} • {pkg.placementLabel}
                      </p>

                      <ul className="pt-2.5 space-y-2 border-t border-[#F2F4F7]">
                        {pkg.features.map((feat, i) => (
                          <li key={i} className="flex items-start gap-2 text-xs text-[#475467]">
                            <Check className="w-3.5 h-3.5 text-[#101828] shrink-0 mt-0.5" />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div
                      className={`w-full py-2 rounded-xl text-center text-xs font-bold border transition-colors ${
                        isSelected
                          ? 'bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white border-[#0C111D]'
                          : 'bg-[#F9FAFB] text-[#344054] border-[#EAECF0]'
                      }`}
                    >
                      {isSelected ? 'Paket Dipilih ✓' : 'Pilih Paket Ini'}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* STEP 2: DATA & MATERI (FORM KIRI + DRAG&DROP BANNER & PREVIEW KANAN) */}
          {step === 2 && !paidSuccess && (
            <form
              id="apply-ad-form"
              onSubmit={handleCreateOrder}
              className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start"
            >
              {/* Kolom Kiri: Form Pengiklan & Materi */}
              <div className="lg:col-span-7 bg-white rounded-2xl border border-[#EAECF0] p-4 sm:p-5 space-y-3.5 sm:space-y-4">
                <div>
                  <h3 className="text-sm font-bold text-[#101828]">
                    Informasi Pengiklan &amp; Kampanye
                  </h3>
                  <p className="text-xs text-[#667085] mt-0.5">
                    Lengkapi data perusahaan dan tautan penawaran Anda.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-[#344054] mb-1">
                      Nama Perusahaan / Brand *
                    </label>
                    <input
                      type="text"
                      required
                      value={sponsorName}
                      onChange={(e) => setSponsorName(e.target.value)}
                      placeholder="PT Awan Nusantara"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#344054] mb-1">
                      Nama PIC *
                    </label>
                    <input
                      type="text"
                      required
                      value={picName}
                      onChange={(e) => setPicName(e.target.value)}
                      placeholder="Nama penanggung jawab"
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-[#344054] mb-1">
                      Email Resmi *
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="nama@perusahaan.co.id"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#344054] mb-1">
                      Nomor WhatsApp *
                    </label>
                    <input
                      type="text"
                      required
                      value={whatsapp}
                      onChange={(e) => setWhatsapp(e.target.value)}
                      placeholder="081234567890"
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>

                <div className="pt-2 border-t border-[#F2F4F7] space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-[#344054] mb-1">
                      Judul Promo / Headline Iklan *
                    </label>
                    <input
                      type="text"
                      required
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Otomasi Keuangan Bisnis dengan CloudERP"
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#344054] mb-1">
                      Deskripsi Singkat (Opsional)
                    </label>
                    <textarea
                      rows={2}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Nilai utama atau promo khusus untuk pembaca..."
                      className="w-full px-3 py-2 text-base sm:text-sm bg-white border border-[#D0D5DD] rounded-xl focus:border-[#101828] focus:ring-1 focus:ring-[#101828]/15 outline-none text-[#101828] placeholder-[#98A2B3] resize-none"
                    />
                  </div>

                  <div className="space-y-3.5">
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <label className="block text-xs font-semibold text-[#344054]">
                          Link Tujuan (Target URL) *
                        </label>
                        {isValidHttpUrl(targetUrl) && (
                          <button
                            type="button"
                            disabled={fetchingLinkPreview}
                            onClick={() => handleFetchLinkPreview(targetUrl, true)}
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
                        value={targetUrl}
                        onChange={(e) => setTargetUrl(e.target.value)}
                        onBlur={() => handleFetchLinkPreview(targetUrl, false)}
                        placeholder="https://website.co.id"
                        className={INPUT_CLASS}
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
                    <div>
                      <label className="block text-xs font-semibold text-[#344054] mb-1.5">
                        Pilih Area Tayang Iklan
                      </label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {SPONSOR_AREA_OPTIONS.map((area) => {
                          const active = placement === area.key;
                          const matchedPkg = packages.find((p) => p.defaultPlacement === area.key);
                          return (
                            <button
                              key={area.key}
                              type="button"
                              onClick={() => handleChooseArea(area.key)}
                              className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                                active
                                  ? 'bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white border-[#0C111D]'
                                  : 'bg-[#F9FAFB] text-[#101828] border-[#EAECF0] hover:border-[#D0D5DD]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold">{area.label}</span>
                                {matchedPkg && (
                                  <span
                                    className={`text-[11px] font-semibold ${
                                      active ? 'text-white/90' : 'text-[#475467]'
                                    }`}
                                  >
                                    {matchedPkg.priceLabel}
                                  </span>
                                )}
                              </div>
                              <p
                                className={`text-[10px] mt-0.5 leading-snug ${
                                  active ? 'text-white/75' : 'text-[#667085]'
                                }`}
                              >
                                {area.desc}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Kolom Kanan: Upload Gambar Drag & Drop + Pratinjau + Ringkasan Paket */}
              <div className="lg:col-span-5 space-y-4">
                <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#101828]">
                      Banner &amp; Pratinjau Iklan
                    </span>
                    <div className="flex items-center gap-1.5">
                      {imageUrl.trim() && (
                        <button
                          type="button"
                          disabled={bannerUploading}
                          onClick={() => {
                            setImageUrl('');
                            setBannerMeta('');
                            setBannerUploadError('');
                            setBannerLoadError(false);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#EAECF0] bg-white hover:bg-[#FEF3F2] hover:border-[#FECDCA] text-[11px] font-medium text-[#667085] hover:text-[#B42318] cursor-pointer disabled:opacity-50"
                        >
                          <X className="w-3 h-3" />
                          <span>Hapus</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={bannerUploading}
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-[11px] font-semibold text-[#344054] cursor-pointer disabled:opacity-50"
                      >
                        <Upload className="w-3 h-3" />
                        <span>{bannerUploading ? 'Mengunggah...' : 'Pilih File'}</span>
                      </button>
                    </div>
                  </div>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleBannerFile(f);
                      e.target.value = '';
                    }}
                  />

                  {/* Live Card Preview with Interactive Drag & Drop Cover */}
                  <div className="rounded-xl border border-[#EAECF0] overflow-hidden bg-[#F9FAFB]">
                    <div className="px-3 py-1.5 bg-white border-b border-[#EAECF0] flex items-center justify-between text-[10px] font-semibold text-[#475467]">
                      <span>Rekomendasi Mitra • Sponsored</span>
                      <span className="truncate max-w-[42%]">{sponsorName || 'Brand Anda'}</span>
                    </div>

                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setIsDraggingBanner(true);
                      }}
                      onDragLeave={(e) => {
                        e.preventDefault();
                        setIsDraggingBanner(false);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        setIsDraggingBanner(false);
                        const dropped = e.dataTransfer.files?.[0];
                        if (dropped) handleBannerFile(dropped);
                      }}
                      onClick={() => {
                        if (!bannerUploading) fileInputRef.current?.click();
                      }}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if ((e.key === 'Enter' || e.key === ' ') && !bannerUploading) {
                          e.preventDefault();
                          fileInputRef.current?.click();
                        }
                      }}
                      aria-label="Seret dan lepas gambar banner atau klik untuk unggah"
                      className={`relative aspect-[16/9] overflow-hidden flex items-center justify-center cursor-pointer group border-b transition-colors ${
                        isDraggingBanner
                          ? 'border-[#0C111D] bg-[#F2F4F7]'
                          : 'border-[#EAECF0] bg-[#0C111D]'
                      }`}
                    >
                      {imageUrl.trim() && !bannerLoadError ? (
                        <>
                          <img
                            src={imageUrl}
                            alt="Preview Banner Sponsor"
                            onError={() => setBannerLoadError(true)}
                            className="w-full h-full object-cover"
                          />
                          <div
                            className={`absolute inset-0 flex flex-col items-center justify-center gap-1 px-4 text-center transition-opacity ${
                              isDraggingBanner || bannerUploading
                                ? 'opacity-100 bg-[#0C111D]/75 text-white'
                                : 'opacity-0 group-hover:opacity-100 bg-[#0C111D]/60 text-white'
                            }`}
                          >
                            <Upload className="w-5 h-5" />
                            <span className="text-xs font-semibold">
                              {bannerUploading
                                ? 'Mengonversi ke WebP...'
                                : 'Drop gambar di sini atau klik untuk ganti'}
                            </span>
                            <span className="text-[10px] text-white/80">
                              PNG / JPG / WebP • Rasio 16:9 disarankan
                            </span>
                          </div>
                        </>
                      ) : (
                        <div className="flex flex-col items-center gap-1 text-[#667085] px-4 text-center bg-[#F9FAFB] w-full h-full justify-center">
                          <ImageIcon className="w-6 h-6" />
                          <span className="text-xs font-semibold text-[#344054]">
                            {bannerUploading
                              ? 'Mengonversi ke WebP...'
                              : 'Drag & drop banner di sini'}
                          </span>
                          <span className="text-[11px]">atau klik untuk pilih file gambar</span>
                        </div>
                      )}
                    </div>

                    <div className="p-3 space-y-1 bg-white">
                      <h4 className="text-xs sm:text-sm font-bold text-[#101828] line-clamp-1">
                        {title || 'Judul Penawaran Sponsor Anda'}
                      </h4>
                      <p className="text-[11px] text-[#667085] line-clamp-2">
                        {description ||
                          'Deskripsi singkat promo atau solusi bisnis Anda akan tampil di sini.'}
                      </p>
                      <div className="pt-1 flex items-center justify-between gap-2">
                        <span className="text-[10px] font-mono text-[#98A2B3] truncate">
                          {targetUrl || 'https://website.co.id'}
                        </span>
                        <span className="px-2.5 py-1 rounded-full bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-[10px] font-semibold shrink-0">
                          Kunjungi Mitra
                        </span>
                      </div>
                    </div>
                  </div>

                  {bannerMeta && (
                    <p className="text-[11px] font-medium text-[#344054] bg-[#F2F4F7] rounded-lg px-2.5 py-1">
                      ✓ Terunggah: {bannerMeta}
                    </p>
                  )}
                  {bannerUploadError && (
                    <p className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1">
                      {bannerUploadError}
                    </p>
                  )}

                  {/* Preset Cepat + Toggle Input URL */}
                  <div className="space-y-2 pt-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-[#667085]">Preset:</span>
                      {BANNER_PRESETS.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => {
                            setBannerLoadError(false);
                            setBannerMeta('');
                            setBannerUploadError('');
                            setAutoFilledImageUrl('');
                            setLinkPreviewHint(null);
                            setImageUrl(preset.url);
                          }}
                          className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border cursor-pointer transition-colors ${
                            imageUrl === preset.url
                              ? 'bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white border-[#0C111D]'
                              : 'bg-[#F9FAFB] text-[#344054] border-[#EAECF0] hover:bg-[#F2F4F7]'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setShowUrlInput((p) => !p)}
                        className="text-[11px] font-semibold text-[#475467] hover:text-[#101828] underline ml-auto cursor-pointer"
                      >
                        {showUrlInput ? 'Tutup URL' : 'Tempel URL'}
                      </button>
                    </div>

                    {showUrlInput && (
                      <input
                        type="text"
                        value={imageUrl}
                        onChange={(e) => {
                          setBannerLoadError(false);
                          setBannerMeta('');
                          setBannerUploadError('');
                          setAutoFilledImageUrl('');
                          setLinkPreviewHint(null);
                          setImageUrl(e.target.value);
                        }}
                        placeholder="https://... atau /api/uploads/..."
                        className={INPUT_CLASS}
                      />
                    )}
                  </div>
                </div>

                {/* Ringkasan Paket */}
                <div className="rounded-2xl bg-[#F9FAFB] border border-[#EAECF0] p-4 space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[#475467]">Paket Dipilih</span>
                    <span className="font-bold text-[#101828]">{selectedPkg.name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#475467]">Kuota Tayang</span>
                    <span className="font-semibold text-[#101828]">{selectedPkg.quotaLabel}</span>
                  </div>
                  <div className="flex justify-between pt-2 border-t border-[#EAECF0] text-sm">
                    <span className="font-semibold text-[#101828]">Total Tagihan</span>
                    <span className="font-extrabold text-[#101828]">{selectedPkg.priceLabel}</span>
                  </div>
                </div>
              </div>
            </form>
          )}

          {/* STEP 3: CHECKOUT MIDTRANS & SIMULASI */}
          {step === 3 && createdAd && !paidSuccess && (
            <div className="max-w-2xl mx-auto bg-white rounded-2xl sm:rounded-3xl border border-[#EAECF0] p-4 sm:p-8 space-y-4 sm:space-y-5 shadow-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 pb-3.5 sm:pb-4 border-b border-[#F2F4F7]">
                <div>
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#667085]">
                    Order ID
                  </span>
                  <h3 className="text-sm sm:text-lg font-bold font-mono text-[#101828] break-all">
                    {createdAd.orderId}
                  </h3>
                </div>
                <div className="sm:text-right">
                  <span className="text-xs text-[#667085] block">Total Pembayaran</span>
                  <span className="text-lg sm:text-xl font-extrabold text-[#101828]">
                    Rp {createdAd.price.toLocaleString('id-ID')}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-[#F9FAFB] rounded-2xl p-4 border border-[#EAECF0]">
                <div>
                  <span className="text-[#667085]">Perusahaan / Sponsor</span>
                  <p className="font-bold text-[#101828] mt-0.5">{createdAd.sponsorName}</p>
                </div>
                <div>
                  <span className="text-[#667085]">Paket Dipilih</span>
                  <p className="font-bold text-[#101828] mt-0.5">
                    {createdAd.packageName} ({createdAd.maxImpressions.toLocaleString('id-ID')} views)
                  </p>
                </div>
                <div className="sm:col-span-2">
                  <span className="text-[#667085]">Materi Promo</span>
                  <p className="font-semibold text-[#101828] mt-0.5">{createdAd.title}</p>
                </div>
              </div>

              {midtransWarning && (
                <div className="p-3 rounded-xl bg-[#F9FAFB] border border-[#EAECF0] text-[#344054] text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>Info Midtrans: {midtransWarning}</span>
                </div>
              )}

              <div className="space-y-3 pt-1">
                <button
                  type="button"
                  onClick={handlePayWithMidtrans}
                  className="w-full min-h-[46px] inline-flex items-center justify-center gap-2.5 px-5 py-3 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-sm font-bold cursor-pointer transition-colors shadow-xs"
                >
                  <CreditCard className="w-4 h-4" />
                  <span>Lanjut Bayar via Midtrans (QRIS / Virtual Account)</span>
                </button>

                {demoSimulationEnabled && (
                  <button
                    type="button"
                    disabled={simulating}
                    onClick={handleSimulatePay}
                    className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-[#101828] text-xs sm:text-sm font-semibold cursor-pointer disabled:opacity-60 transition-colors"
                  >
                    <Zap className="w-4 h-4" />
                    <span>
                      {simulating
                        ? 'Mengaktifkan Iklan...'
                        : 'Simulasi Bayar Berhasil (Demo Instan)'}
                    </span>
                  </button>
                )}

                <div className="flex items-center justify-center gap-1.5 text-[11px] text-[#667085] pt-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#344054]" />
                  <span>Transaksi diverifikasi secara otomatis oleh sistem pembayaran Midtrans.</span>
                </div>
              </div>
            </div>
          )}

          {/* SUCCESS SCREEN */}
          {paidSuccess && createdAd && (
            <div className="max-w-2xl mx-auto bg-white rounded-3xl border border-[#EAECF0] p-6 sm:p-8 text-center space-y-5 shadow-xs">
              <div className="w-14 h-14 rounded-2xl bg-[#F2F4F7] border border-[#EAECF0] text-[#101828] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8" />
              </div>

              <div className="space-y-1.5">
                <span className="inline-block px-3 py-0.5 rounded-full bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-bold">
                  Pembayaran Lunas • Iklan Aktif Tayang
                </span>
                <h3 className="text-xl sm:text-2xl font-bold text-[#101828]">
                  Kampanye Sponsor Anda Sudah Tayang!
                </h3>
                <p className="text-sm text-[#475467] max-w-lg mx-auto">
                  Iklan <strong>{createdAd.sponsorName}</strong> langsung masuk ke rotasi{' '}
                  <strong>
                    {SPONSOR_PLACEMENT_LABEL_MAP[createdAd.placement] || createdAd.placement}
                  </strong>{' '}
                  dengan kuota{' '}
                  <strong>{createdAd.maxImpressions.toLocaleString('id-ID')} views</strong>.
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-[#F9FAFB] border border-[#EAECF0] text-left space-y-2">
                <label className="block text-xs font-bold text-[#101828]">
                  Link Laporan Performa Rahasia (Tanpa Perlu Login):
                </label>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={reportUrl}
                    className="flex-1 min-h-[40px] px-3 py-1.5 text-xs font-mono bg-white border border-[#D0D5DD] rounded-xl text-[#101828] outline-none"
                  />
                  <button
                    type="button"
                    onClick={copyReportLink}
                    className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold cursor-pointer shrink-0"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{copiedLink ? 'Tersalin ✓' : 'Salin Link'}</span>
                  </button>
                </div>
                <p className="text-[11px] text-[#667085]">
                  Simpan link ini untuk memantau Views, Clicks, CTR, dan sisa kuota tayang secara real-time.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    const tok = createdAd.secretToken;
                    handleClose();
                    onOpenReport?.(tok);
                  }}
                  className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-sm font-semibold cursor-pointer"
                >
                  <BarChart3 className="w-4 h-4" />
                  <span>Buka Laporan Live Sekarang</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetForm();
                    onClose();
                  }}
                  className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-sm font-semibold text-[#344054] cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Sticky Modal Footer Bar for Step 1 & Step 2 */}
        {!paidSuccess && (step === 1 || step === 2) && (
          <div className="px-4 sm:px-7 py-3 sm:py-3.5 bg-white border-t border-[#EAECF0] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 shrink-0">
            {step === 1 ? (
              <>
                <div className="flex items-center justify-between sm:justify-start gap-2 text-xs text-[#667085]">
                  <span>
                    Terpilih: <strong className="text-[#101828]">{selectedPkg.name}</strong>
                  </span>
                  <strong className="text-[#101828] sm:font-normal sm:text-[#667085]">
                    ({selectedPkg.priceLabel})
                  </strong>
                </div>
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-[42px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer"
                >
                  <span>Lanjut Isi Materi Iklan</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
              </>
            ) : (
              <div className="flex items-center justify-between gap-2.5 w-full">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="min-h-[44px] sm:min-h-[42px] inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3.5 sm:px-4 py-2 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs sm:text-sm font-semibold text-[#344054] whitespace-nowrap cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4 shrink-0" />
                  <span>Ganti Paket</span>
                </button>
                <button
                  type="submit"
                  form="apply-ad-form"
                  disabled={submitting || bannerUploading}
                  className="flex-1 sm:flex-none min-h-[44px] sm:min-h-[42px] inline-flex items-center justify-center gap-1.5 sm:gap-2 px-4 sm:px-5 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  <span className="sm:hidden">
                    {submitting ? 'Memproses...' : 'Lanjut Bayar'}
                  </span>
                  <span className="hidden sm:inline">
                    {submitting ? 'Membuat Transaksi...' : 'Buat Order & Lanjut Pembayaran'}
                  </span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
