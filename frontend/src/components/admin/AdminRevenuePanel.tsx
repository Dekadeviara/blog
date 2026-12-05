import React, { useEffect, useMemo, useState } from 'react';
import {
  Wallet,
  Clock,
  Users,
  Award,
  Search,
  Download,
  ExternalLink,
  CheckCircle2,
  X,
  UserCheck,
  UserX,
  Crown,
  SlidersHorizontal,
  Plus,
  Trash2,
  Save,
  AlertCircle,
  RotateCcw,
  RefreshCw,
  Percent,
} from 'lucide-react';
import type { SponsorAd, MembershipOrder, MembershipPlan, SponsorAdPackage, User } from '../../types';
import { ROLE_LABELS } from '../../types';
import { AdminRevenueShareSubpanel } from './AdminRevenueShareSubpanel';
import { CustomSelect } from '../ui/CustomSelect';

interface AdminRevenuePanelProps {
  token: string;
  sponsorAds: SponsorAd[];
  membershipOrders?: MembershipOrder[];
  membershipPlans?: MembershipPlan[];
  users: User[];
  onRefresh: () => Promise<void> | void;
  onAdsChanged?: () => void;
  onPlansSaved?: (plans: MembershipPlan[]) => void;
  onToast: (msg: string) => void;
  onOpenReport?: (secretToken: string) => void;
  onNavigateTab?: (tab: 'ads' | 'users') => void;
}

interface UnifiedTxRow {
  uid: string;
  id: string;
  kind: 'sponsor' | 'member';
  createdAt: string;
  orderId: string;
  payerKey: string;
  payerName: string;
  payerSub: string;
  email: string;
  whatsapp: string;
  linkedUser?: User;
  submittedBy?: string;
  packageName: string;
  itemTitle: string;
  itemDetail: string;
  amount: number;
  paymentStatus: 'paid' | 'unpaid' | 'failed';
  adStatus: string;
  secretToken?: string;
}

interface PayerSummary {
  key: string;
  name: string;
  subLabel: string;
  email: string;
  whatsapp: string;
  linkedUser?: User;
  paidAmount: number;
  pendingAmount: number;
  paidCount: number;
  unpaidCount: number;
  totalCount: number;
  lastCreatedAt: string;
}

function formatIDR(amount: number): string {
  return `Rp ${Math.round(amount || 0).toLocaleString('id-ID')}`;
}

const DEFAULT_MEMBERSHIP_PLANS: MembershipPlan[] = [
  {
    id: 'weekly',
    name: 'Pass 7 Hari',
    price: 5000,
    durationDays: 7,
    description: 'Cocok untuk menamatkan series pilihan Anda tanpa iklan selama 7 hari.',
    badge: '',
    popular: false,
    enabled: true,
  },
  {
    id: 'monthly',
    name: 'Member Bulanan',
    price: 15000,
    durationDays: 30,
    description: 'Buka seluruh series berbayar dan baca semua artikel bebas iklan selama 30 hari.',
    badge: 'Paling Populer',
    popular: true,
    enabled: true,
  },
  {
    id: 'yearly',
    name: 'Member Tahunan',
    price: 99000,
    durationDays: 365,
    description: 'Akses penuh seluruh konten eksklusif & bebas iklan sepanjang tahun.',
    badge: 'Hemat 45%',
    popular: false,
    enabled: true,
  },
];

const DEFAULT_AD_PACKAGES: SponsorAdPackage[] = [
  {
    id: 'area_artikel',
    name: 'Iklan di Halaman Artikel',
    badge: 'Area Artikel',
    price: 1500000,
    weight: 1,
    maxImpressions: 10000,
    placementLabel: 'Di Halaman Artikel',
    defaultPlacement: 'article_all',
    features: [
      'Tayang merata di halaman artikel (atas, tengah bacaan, bawah, & sidebar)',
      'Kuota 10.000 Impressions / 30 hari',
      'Harga flat untuk seluruh posisi di artikel',
    ],
    enabled: true,
  },
  {
    id: 'area_beranda',
    name: 'Iklan di Halaman Beranda',
    badge: 'Area Beranda',
    price: 2500000,
    weight: 2,
    maxImpressions: 12000,
    placementLabel: 'Di Halaman Beranda',
    defaultPlacement: 'landing_all',
    features: [
      'Tampil strategis di Beranda utama (atas, bawah hero, & antar-artikel)',
      'Kuota 12.000 Impressions / 30 hari',
      'Prioritas rotasi 2x lebih sering',
    ],
    enabled: true,
  },
  {
    id: 'area_popup',
    name: 'Iklan Popup & Mengambang',
    badge: 'High Impact',
    price: 3500000,
    weight: 3,
    maxImpressions: 15000,
    placementLabel: 'Popup / Mengambang',
    defaultPlacement: 'popup_all',
    features: [
      'Popup awal beranda, sticky banner bawah, & pojok mengambang',
      'Kuota 15.000 Impressions / 30 hari',
      'Visibilitas tinggi dengan bobot 3x',
    ],
    enabled: true,
  },
  {
    id: 'area_semua',
    name: 'Paket Semua Area',
    badge: 'Terlengkap',
    price: 5000000,
    weight: 5,
    maxImpressions: 30000,
    placementLabel: 'Semua Area',
    defaultPlacement: 'all',
    features: [
      'Tayang di Halaman Beranda, seluruh Artikel, & Popup/Mengambang',
      'Prioritas bobot rotasi tertinggi (5x)',
      'Kuota 30.000 Impressions + laporan CTR real-time',
    ],
    recommended: true,
    enabled: true,
  },
];

export const AdminRevenuePanel: React.FC<AdminRevenuePanelProps> = ({
  token,
  sponsorAds,
  membershipOrders = [],
  membershipPlans = [],
  users,
  onRefresh,
  onAdsChanged,
  onPlansSaved,
  onToast,
  onOpenReport,
  onNavigateTab,
}) => {
  const [subTab, setSubTab] = useState<'ledger' | 'plans' | 'ad_packages' | 'revenue_share'>('ledger');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'sponsor' | 'member'>('all');
  const [paymentFilter, setPaymentFilter] = useState<'all' | 'paid' | 'unpaid' | 'rejected'>('all');
  const [selectedPayerKey, setSelectedPayerKey] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [updatingKey, setUpdatingKey] = useState<string | null>(null);
  const [syncingMidtrans, setSyncingMidtrans] = useState(false);

  const handleSyncMidtrans = async (silent = false) => {
    if (!token || syncingMidtrans) return;
    setSyncingMidtrans(true);
    try {
      const res = await fetch('/api/admin/payments/sync', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || 'Gagal menyinkronkan status Midtrans');
      if ((json?.updatedCount || 0) > 0) {
        onRefresh();
        if (!silent) {
          onToast(`${json.updatedCount} transaksi diperbarui otomatis dari Midtrans.`);
        }
      } else if (!silent) {
        onToast('Semua transaksi sudah sinkron dengan Midtrans.');
      }
    } catch (err: unknown) {
      if (!silent) {
        onToast(err instanceof Error ? err.message : 'Gagal sinkronisasi Midtrans');
      }
    } finally {
      setSyncingMidtrans(false);
    }
  };

  useEffect(() => {
    const hasUnpaid =
      sponsorAds.some((a) => a.paymentStatus === 'unpaid' && a.status !== 'rejected') ||
      membershipOrders.some((m) => m.paymentStatus === 'unpaid');
    if (token && hasUnpaid) {
      void handleSyncMidtrans(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  // Membership plans editor state (editable dynamically from DB, zero hardcoding)
  const [planDrafts, setPlanDrafts] = useState<MembershipPlan[]>(membershipPlans);
  const [savingPlans, setSavingPlans] = useState(false);
  const [plansError, setPlansError] = useState('');

  // Sponsor ad packages editor state (editable dynamically from DB)
  const [adPkgDrafts, setAdPkgDrafts] = useState<SponsorAdPackage[]>(DEFAULT_AD_PACKAGES);
  const [savingAdPkgs, setSavingAdPkgs] = useState(false);
  const [adPkgsError, setAdPkgsError] = useState('');

  useEffect(() => {
    setPlanDrafts(membershipPlans);
  }, [membershipPlans]);

  useEffect(() => {
    if (!token) return;
    fetch('/api/admin/ads/packages', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (Array.isArray(json?.data)) {
          setAdPkgDrafts(json.data);
        }
      })
      .catch(() => {});
  }, [token]);

  const userById = useMemo(() => {
    const map = new Map<string, User>();
    users.forEach((u) => map.set(u.id, u));
    return map;
  }, [users]);

  const allTransactions = useMemo<UnifiedTxRow[]>(() => {
    const sponsorRows: UnifiedTxRow[] = sponsorAds.map((sp) => {
      const linked = sp.submittedBy ? userById.get(sp.submittedBy) : undefined;
      const payerKey = sp.submittedBy?.trim()
        ? `user:${sp.submittedBy.trim()}`
        : `email:${(sp.email || sp.sponsorName || sp.id).trim().toLowerCase()}`;
      return {
        uid: `sponsor-${sp.id}`,
        id: sp.id,
        kind: 'sponsor',
        createdAt: sp.createdAt,
        orderId: sp.orderId,
        payerKey,
        payerName: sp.sponsorName,
        payerSub: `PIC: ${sp.picName}`,
        email: sp.email,
        whatsapp: sp.whatsapp,
        linkedUser: linked,
        submittedBy: sp.submittedBy,
        packageName: sp.packageName,
        itemTitle: sp.title,
        itemDetail: `Kuota ${sp.maxImpressions.toLocaleString('id-ID')} tayangan`,
        amount: sp.price || 0,
        paymentStatus:
          sp.paymentStatus === 'paid'
            ? 'paid'
            : sp.paymentStatus === 'failed'
              ? 'failed'
              : 'unpaid',
        adStatus: sp.status,
        secretToken: sp.secretToken,
      };
    });

    const memberRows: UnifiedTxRow[] = membershipOrders.map((mo) => {
      const linked = mo.userId ? userById.get(mo.userId) : undefined;
      const payerKey = mo.userId
        ? `user:${mo.userId}`
        : `email:${(mo.userEmail || mo.id).trim().toLowerCase()}`;
      return {
        uid: `member-${mo.id}`,
        id: mo.id,
        kind: 'member',
        createdAt: mo.createdAt,
        orderId: mo.orderId,
        payerKey,
        payerName: linked?.name || mo.userName || 'Member',
        payerSub: 'Upgrade Member Premium',
        email: linked?.email || mo.userEmail,
        whatsapp: '',
        linkedUser: linked,
        submittedBy: mo.userId,
        packageName: mo.planName,
        itemTitle: mo.durationDays > 0 ? `Aktif ${mo.durationDays} Hari` : 'Akses Seumur Hidup',
        itemDetail: mo.expiresAt
          ? `s/d ${new Date(mo.expiresAt).toLocaleDateString('id-ID')}`
          : 'Langganan Member',
        amount: mo.amount || 0,
        paymentStatus:
          mo.paymentStatus === 'paid'
            ? 'paid'
            : mo.paymentStatus === 'failed'
              ? 'failed'
              : 'unpaid',
        adStatus: mo.paymentStatus === 'paid' ? 'active' : mo.paymentStatus,
      };
    });

    return [...sponsorRows, ...memberRows].sort(
      (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
    );
  }, [sponsorAds, membershipOrders, userById]);

  const metrics = useMemo(() => {
    const paidRows = allTransactions.filter(
      (t) => t.paymentStatus === 'paid' && t.adStatus !== 'rejected'
    );
    const unpaidRows = allTransactions.filter(
      (t) => t.paymentStatus === 'unpaid' && t.adStatus !== 'rejected'
    );
    const rejectedRows = allTransactions.filter(
      (t) => t.adStatus === 'rejected' || t.paymentStatus === 'failed'
    );

    const sponsorPaidTotal = paidRows
      .filter((t) => t.kind === 'sponsor')
      .reduce((s, t) => s + t.amount, 0);
    const memberPaidTotal = paidRows
      .filter((t) => t.kind === 'member')
      .reduce((s, t) => s + t.amount, 0);
    const totalPaidRevenue = sponsorPaidTotal + memberPaidTotal;
    const totalPendingRevenue = unpaidRows.reduce((s, t) => s + t.amount, 0);
    const avgPaidTicket =
      paidRows.length > 0 ? Math.round(totalPaidRevenue / paidRows.length) : 0;
    const premiumUsersCount = users.filter((u) => u.subscriptionTier === 'premium').length;

    return {
      paidRows,
      unpaidRows,
      rejectedRows,
      sponsorPaidTotal,
      memberPaidTotal,
      totalPaidRevenue,
      totalPendingRevenue,
      avgPaidTicket,
      premiumUsersCount,
    };
  }, [allTransactions, users]);

  const payerSummaries = useMemo(() => {
    const map = new Map<string, PayerSummary>();

    allTransactions.forEach((tx) => {
      const existing = map.get(tx.payerKey) || {
        key: tx.payerKey,
        name: tx.payerName,
        subLabel: tx.payerSub,
        email: tx.email,
        whatsapp: tx.whatsapp,
        linkedUser: tx.linkedUser,
        paidAmount: 0,
        pendingAmount: 0,
        paidCount: 0,
        unpaidCount: 0,
        totalCount: 0,
        lastCreatedAt: tx.createdAt,
      };

      existing.totalCount += 1;
      if (!existing.linkedUser && tx.linkedUser) {
        existing.linkedUser = tx.linkedUser;
      }
      if (!existing.whatsapp && tx.whatsapp) {
        existing.whatsapp = tx.whatsapp;
      }
      if (tx.adStatus !== 'rejected' && tx.paymentStatus !== 'failed') {
        if (tx.paymentStatus === 'paid') {
          existing.paidAmount += tx.amount;
          existing.paidCount += 1;
        } else {
          existing.pendingAmount += tx.amount;
          existing.unpaidCount += 1;
        }
      }

      map.set(tx.payerKey, existing);
    });

    return Array.from(map.values()).sort((a, b) => {
      if (b.paidAmount !== a.paidAmount) return b.paidAmount - a.paidAmount;
      if (b.pendingAmount !== a.pendingAmount) return b.pendingAmount - a.pendingAmount;
      return b.totalCount - a.totalCount;
    });
  }, [allTransactions]);

  const topPayer = payerSummaries.find((p) => p.paidAmount > 0) || null;

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allTransactions.filter((tx) => {
      if (sourceFilter !== 'all' && tx.kind !== sourceFilter) return false;
      if (selectedPayerKey && tx.payerKey !== selectedPayerKey) return false;
      if (paymentFilter === 'paid' && (tx.paymentStatus !== 'paid' || tx.adStatus === 'rejected')) {
        return false;
      }
      if (
        paymentFilter === 'unpaid' &&
        (tx.paymentStatus !== 'unpaid' || tx.adStatus === 'rejected')
      ) {
        return false;
      }
      if (
        paymentFilter === 'rejected' &&
        tx.adStatus !== 'rejected' &&
        tx.paymentStatus !== 'failed'
      ) {
        return false;
      }
      if (q) {
        const hay = [
          tx.orderId,
          tx.payerName,
          tx.payerSub,
          tx.email,
          tx.whatsapp,
          tx.packageName,
          tx.itemTitle,
          tx.linkedUser?.name || '',
          tx.linkedUser?.email || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allTransactions, sourceFilter, selectedPayerKey, paymentFilter, searchQuery]);

  const handleConfirmPaid = async (tx: UnifiedTxRow) => {
    setUpdatingKey(tx.uid);
    try {
      const endpoint =
        tx.kind === 'sponsor'
          ? `/api/admin/ads/${encodeURIComponent(tx.id)}/status`
          : `/api/admin/membership/orders/${encodeURIComponent(tx.id)}/confirm`;
      const res = await fetch(endpoint, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body:
          tx.kind === 'sponsor'
            ? JSON.stringify({ paymentStatus: 'paid', status: 'active' })
            : undefined,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal mengonfirmasi pembayaran');
      onToast(
        tx.kind === 'sponsor'
          ? `Pembayaran sponsor ${tx.orderId} lunas & iklan diaktifkan.`
          : `Pembayaran membership ${tx.orderId} lunas & Member Premium aktif.`
      );
      await onRefresh();
      if (tx.kind === 'sponsor') onAdsChanged?.();
    } catch (err: unknown) {
      onToast(err instanceof Error ? err.message : 'Gagal memperbarui pembayaran');
    } finally {
      setUpdatingKey(null);
    }
  };

  const handleSavePlans = async (e: React.FormEvent) => {
    e.preventDefault();
    if (planDrafts.length === 0) {
      setPlansError('Minimal harus ada 1 paket membership.');
      return;
    }
    setSavingPlans(true);
    setPlansError('');
    try {
      const res = await fetch('/api/admin/membership/plans', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ plans: planDrafts }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan paket membership');
      const saved: MembershipPlan[] = Array.isArray(json.data) ? json.data : planDrafts;
      setPlanDrafts(saved);
      onPlansSaved?.(saved);
      onToast('Harga & paket Member Premium berhasil disimpan ke database.');
    } catch (err: unknown) {
      setPlansError(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan paket');
    } finally {
      setSavingPlans(false);
    }
  };

  const handleAddPlan = () => {
    setPlanDrafts((prev) => [
      ...prev,
      {
        id: `plan-${Date.now().toString(36)}`,
        name: 'Paket Baru',
        price: 25000,
        durationDays: 30,
        description: 'Akses penuh seluruh series berbayar & bebas iklan.',
        badge: '',
        popular: false,
        enabled: true,
      },
    ]);
  };

  const handleSaveAdPackages = async (e: React.FormEvent) => {
    e.preventDefault();
    if (adPkgDrafts.length === 0) {
      setAdPkgsError('Minimal harus ada 1 paket iklan.');
      return;
    }
    setSavingAdPkgs(true);
    setAdPkgsError('');
    try {
      const res = await fetch('/api/admin/ads/packages', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ packages: adPkgDrafts }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan paket iklan');
      const saved: SponsorAdPackage[] = Array.isArray(json.data) ? json.data : adPkgDrafts;
      setAdPkgDrafts(saved);
      onToast('Harga & paket iklan sponsor berhasil disimpan ke database.');
    } catch (err: unknown) {
      setAdPkgsError(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan paket iklan');
    } finally {
      setSavingAdPkgs(false);
    }
  };

  const handleAddAdPackage = () => {
    setAdPkgDrafts((prev) => [
      ...prev,
      {
        id: `pkg-${Date.now().toString(36)}`,
        name: 'Paket Iklan Baru',
        badge: 'Custom',
        price: 2000000,
        weight: 2,
        maxImpressions: 10000,
        placementLabel: 'In-Article + Sidebar',
        defaultPlacement: 'all',
        features: ['Tayang di slot artikel & sidebar', 'Laporan klik & CTR real-time'],
        recommended: false,
        enabled: true,
      },
    ]);
  };

  const handleExportCSV = () => {
    const header = [
      'Tanggal',
      'Order ID',
      'Sumber',
      'Pembayar / Mitra',
      'Detail / PIC',
      'Email',
      'WhatsApp',
      'Akun Portal',
      'Paket',
      'Keterangan Item',
      'Nominal (IDR)',
      'Status Bayar',
    ].join(',');

    const escapeCsv = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`;

    const rows = filteredTransactions.map((tx) => {
      const accountLabel = tx.linkedUser
        ? `${tx.linkedUser.name} (${tx.linkedUser.email})`
        : tx.submittedBy
          ? tx.submittedBy
          : 'Tamu (Tanpa Login)';
      return [
        escapeCsv(tx.createdAt ? new Date(tx.createdAt).toLocaleString('id-ID') : ''),
        escapeCsv(tx.orderId),
        escapeCsv(tx.kind === 'sponsor' ? 'Iklan Sponsor' : 'Member Premium'),
        escapeCsv(tx.payerName),
        escapeCsv(tx.payerSub),
        escapeCsv(tx.email),
        escapeCsv(tx.whatsapp || '-'),
        escapeCsv(accountLabel),
        escapeCsv(tx.packageName),
        escapeCsv(tx.itemTitle),
        tx.amount,
        escapeCsv(
          tx.paymentStatus === 'paid'
            ? 'Lunas'
            : tx.paymentStatus === 'failed' || tx.adStatus === 'rejected'
              ? 'Ditolak / Gagal'
              : 'Belum Lunas'
        ),
      ].join(',');
    });

    const csv = '\uFEFF' + [header, ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'polindra-laporan-pendapatan.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const selectedPayerObj = selectedPayerKey
    ? payerSummaries.find((p) => p.key === selectedPayerKey) || null
    : null;

  return (
    <div className="space-y-6">
      {/* Sub-navigation: Ledger vs Paket Member Settings */}
      <div className="bg-white rounded-2xl border border-[#EAECF0] p-1.5 inline-flex flex-wrap items-center gap-1">
        <button
          type="button"
          onClick={() => setSubTab('ledger')}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer inline-flex items-center gap-2 ${
            subTab === 'ledger'
              ? 'bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white'
              : 'text-[#475467] hover:text-[#101828] hover:bg-[#F9FAFB]'
          }`}
        >
          <Wallet className="w-4 h-4" />
          <span>Buku Kas &amp; Pembayar ({allTransactions.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('plans')}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer inline-flex items-center gap-2 ${
            subTab === 'plans'
              ? 'bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white'
              : 'text-[#475467] hover:text-[#101828] hover:bg-[#F9FAFB]'
          }`}
        >
          <SlidersHorizontal className="w-4 h-4" />
          <span>Atur Harga &amp; Paket Member ({planDrafts.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('ad_packages')}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer inline-flex items-center gap-2 ${
            subTab === 'ad_packages'
              ? 'bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white'
              : 'text-[#475467] hover:text-[#101828] hover:bg-[#F9FAFB]'
          }`}
        >
          <Award className="w-4 h-4" />
          <span>Atur Harga &amp; Paket Iklan ({adPkgDrafts.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('revenue_share')}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer inline-flex items-center gap-2 ${
            subTab === 'revenue_share'
              ? 'bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white'
              : 'text-[#475467] hover:text-[#101828] hover:bg-[#F9FAFB]'
          }`}
        >
          <Percent className="w-4 h-4" />
          <span>Bagi Hasil Penulis</span>
        </button>
      </div>

      {subTab === 'revenue_share' ? (
        <AdminRevenueShareSubpanel token={token} onToast={onToast} />
      ) : subTab === 'ad_packages' ? (
        <form onSubmit={handleSaveAdPackages} className="space-y-4">
          <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[#101828]">
                Pengaturan Paket &amp; Harga Iklan Sponsor
              </h2>
              <p className="text-xs text-[#667085] mt-0.5">
                Semua harga, kuota tayangan, dan bobot rotasi disimpan di database. Perubahan langsung berlaku di modal Pasang Iklan &amp; tagihan Midtrans.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setAdPkgDrafts(DEFAULT_AD_PACKAGES);
                  onToast('Draft paket iklan dikembalikan ke default. Klik Simpan Perubahan untuk menerapkan.');
                }}
                className="min-h-[38px] px-3.5 py-2 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#344054] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Default</span>
              </button>
              <button
                type="button"
                onClick={handleAddAdPackage}
                className="min-h-[38px] px-3.5 py-2 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#344054] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Paket</span>
              </button>
              <button
                type="submit"
                disabled={savingAdPkgs}
                className="min-h-[38px] px-4 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingAdPkgs ? 'Menyimpan...' : 'Simpan Perubahan'}</span>
              </button>
            </div>
          </div>

          {adPkgsError && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs text-rose-700 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{adPkgsError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {adPkgDrafts.map((pkg, idx) => (
              <div
                key={pkg.id}
                className={`bg-white rounded-2xl border p-4 space-y-3 ${
                  pkg.enabled ? 'border-[#EAECF0]' : 'border-dashed border-[#D0D5DD] opacity-75'
                }`}
              >
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#F2F4F7]">
                  <span className="text-[11px] font-mono text-[#667085]">ID: {pkg.id}</span>
                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#344054] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(pkg.recommended)}
                        onChange={(e) =>
                          setAdPkgDrafts((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, recommended: e.target.checked } : item
                            )
                          )
                        }
                        className="rounded border-[#D0D5DD]"
                      />
                      <span>Populer</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#344054] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={pkg.enabled}
                        onChange={(e) =>
                          setAdPkgDrafts((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, enabled: e.target.checked } : item
                            )
                          )
                        }
                        className="rounded border-[#D0D5DD]"
                      />
                      <span>Aktif</span>
                    </label>
                    {adPkgDrafts.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setAdPkgDrafts((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                        aria-label={`Hapus paket ${pkg.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#475467] mb-1">
                    Nama Paket
                  </label>
                  <input
                    type="text"
                    value={pkg.name}
                    onChange={(e) =>
                      setAdPkgDrafts((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item))
                      )
                    }
                    className="w-full px-3 py-2 text-sm border border-[#D0D5DD] rounded-xl focus:border-[#101828] outline-none"
                    required
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#475467] mb-1">
                      Harga (Rp)
                    </label>
                    <input
                      type="number"
                      min={1000}
                      step={50000}
                      value={pkg.price}
                      onChange={(e) =>
                        setAdPkgDrafts((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, price: Number(e.target.value) || 0 } : item
                          )
                        )
                      }
                      className="w-full px-3 py-2 text-sm border border-[#D0D5DD] rounded-xl focus:border-[#101828] outline-none"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#475467] mb-1">
                      Kuota Tayang
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={1000}
                      value={pkg.maxImpressions}
                      onChange={(e) =>
                        setAdPkgDrafts((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, maxImpressions: Number(e.target.value) || 0 }
                              : item
                          )
                        )
                      }
                      className="w-full px-3 py-2 text-sm border border-[#D0D5DD] rounded-xl focus:border-[#101828] outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#475467] mb-1">
                      Bobot Rotasi (x)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={pkg.weight}
                      onChange={(e) =>
                        setAdPkgDrafts((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, weight: Number(e.target.value) || 1 } : item
                          )
                        )
                      }
                      className="w-full px-3 py-2 text-sm border border-[#D0D5DD] rounded-xl focus:border-[#101828] outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#475467] mb-1">
                      Badge / Tier
                    </label>
                    <input
                      type="text"
                      value={pkg.badge}
                      onChange={(e) =>
                        setAdPkgDrafts((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, badge: e.target.value } : item
                          )
                        )
                      }
                      placeholder="cth: Gold / Populer"
                      className="w-full px-3 py-2 text-sm border border-[#D0D5DD] rounded-xl focus:border-[#101828] outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#475467] mb-1">
                      Area Tayang Halaman
                    </label>
                    <CustomSelect
                      value={pkg.defaultPlacement}
                      onChange={(valRaw) => {
                        const val = valRaw as SponsorAdPackage['defaultPlacement'];
                        const areaLabelMap: Record<string, string> = {
                          article_all: 'Di Halaman Artikel',
                          landing_all: 'Di Halaman Beranda',
                          popup_all: 'Popup / Mengambang',
                          all: 'Semua Area',
                        };
                        setAdPkgDrafts((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? {
                                  ...item,
                                  defaultPlacement: val,
                                  placementLabel: areaLabelMap[val] || item.placementLabel,
                                }
                              : item
                          )
                        );
                      }}
                      ariaLabel="Area Tayang Halaman"
                      className="w-full px-3 py-2 text-sm border border-[#D0D5DD] rounded-xl bg-white focus:border-[#101828] outline-none"
                      options={[
                        { value: 'article_all', label: 'Di Halaman Artikel' },
                        { value: 'landing_all', label: 'Di Halaman Beranda' },
                        { value: 'popup_all', label: 'Popup / Mengambang' },
                        { value: 'all', label: 'Semua Area' },
                      ]}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#475467] mb-1">
                      Label Penempatan
                    </label>
                    <input
                      type="text"
                      value={pkg.placementLabel}
                      onChange={(e) =>
                        setAdPkgDrafts((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, placementLabel: e.target.value } : item
                          )
                        )
                      }
                      placeholder="cth: Di Halaman Beranda"
                      className="w-full px-3 py-2 text-sm border border-[#D0D5DD] rounded-xl focus:border-[#101828] outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#475467] mb-1">
                    Fitur Paket (1 baris per poin)
                  </label>
                  <textarea
                    rows={3}
                    value={(pkg.features || []).join('\n')}
                    onChange={(e) =>
                      setAdPkgDrafts((prev) =>
                        prev.map((item, i) =>
                          i === idx
                            ? { ...item, features: e.target.value.split('\n') }
                            : item
                        )
                      )
                    }
                    className="w-full px-3 py-2 text-xs border border-[#D0D5DD] rounded-xl focus:border-[#101828] outline-none resize-none"
                  />
                </div>
              </div>
            ))}
          </div>
        </form>
      ) : subTab === 'plans' ? (
        <form onSubmit={handleSavePlans} className="space-y-4">
          <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[#101828]">
                Pengaturan Paket &amp; Harga Member Premium
              </h2>
              <p className="text-xs text-[#667085] mt-0.5">
                Semua harga dan durasi di bawah disimpan di database PostgreSQL (tidak hardcoded). Perubahan langsung berlaku di modal Upgrade Pembaca &amp; checkout Midtrans.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setPlanDrafts(DEFAULT_MEMBERSHIP_PLANS);
                  onToast('Draft paket member dikembalikan ke default (weekly, monthly, yearly). Klik Simpan Perubahan untuk menerapkan.');
                }}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#344054] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Default</span>
              </button>
              <button
                type="button"
                onClick={handleAddPlan}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#101828] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Paket</span>
              </button>
              <button
                type="submit"
                disabled={savingPlans}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingPlans ? 'Menyimpan...' : 'Simpan Perubahan'}</span>
              </button>
            </div>
          </div>

          {plansError && (
            <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs sm:text-sm flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{plansError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {planDrafts.map((plan, idx) => (
              <div
                key={plan.id}
                className={`bg-white rounded-2xl border p-5 space-y-3.5 ${
                  plan.enabled ? 'border-[#EAECF0]' : 'border-dashed border-[#D0D5DD] opacity-75'
                }`}
              >
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#F2F4F7]">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#F2F4F7] text-[#475467]">
                      {plan.id}
                    </span>
                    <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#344054] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={plan.enabled}
                        onChange={(e) =>
                          setPlanDrafts((prev) =>
                            prev.map((p, i) =>
                              i === idx ? { ...p, enabled: e.target.checked } : p
                            )
                          )
                        }
                        className="rounded border-[#D0D5DD]"
                      />
                      <span>Aktif</span>
                    </label>
                  </div>
                  {planDrafts.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setPlanDrafts((prev) => prev.filter((_, i) => i !== idx))
                      }
                      aria-label={`Hapus paket ${plan.name}`}
                      className="p-1.5 rounded-lg text-[#98A2B3] hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#344054] mb-1">
                    Nama Paket
                  </label>
                  <input
                    type="text"
                    required
                    value={plan.name}
                    onChange={(e) =>
                      setPlanDrafts((prev) =>
                        prev.map((p, i) => (i === idx ? { ...p, name: e.target.value } : p))
                      )
                    }
                    className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#344054] mb-1">
                      Harga (Rp)
                    </label>
                    <input
                      type="number"
                      min={1000}
                      step={500}
                      required
                      value={plan.price}
                      onChange={(e) =>
                        setPlanDrafts((prev) =>
                          prev.map((p, i) =>
                            i === idx ? { ...p, price: Number(e.target.value) || 0 } : p
                          )
                        )
                      }
                      className="w-full min-h-[38px] px-3 py-1.5 text-sm font-bold border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#344054] mb-1">
                      Durasi (Hari, 0=Lifetime)
                    </label>
                    <input
                      type="number"
                      min={0}
                      required
                      value={plan.durationDays}
                      onChange={(e) =>
                        setPlanDrafts((prev) =>
                          prev.map((p, i) =>
                            i === idx
                              ? { ...p, durationDays: Math.max(0, Number(e.target.value) || 0) }
                              : p
                          )
                        )
                      }
                      className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 items-end">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#344054] mb-1">
                      Badge Promo (Opsional)
                    </label>
                    <input
                      type="text"
                      value={plan.badge || ''}
                      placeholder="Mis. Paling Populer"
                      onChange={(e) =>
                        setPlanDrafts((prev) =>
                          prev.map((p, i) => (i === idx ? { ...p, badge: e.target.value } : p))
                        )
                      }
                      className="w-full min-h-[38px] px-3 py-1.5 text-xs border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
                    />
                  </div>
                  <label className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#EAECF0] bg-[#F9FAFB] inline-flex items-center gap-2 text-xs font-semibold text-[#344054] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(plan.popular)}
                      onChange={(e) =>
                        setPlanDrafts((prev) =>
                          prev.map((p, i) =>
                            i === idx ? { ...p, popular: e.target.checked } : p
                          )
                        )
                      }
                      className="rounded border-[#D0D5DD]"
                    />
                    <span>Sorot Populer</span>
                  </label>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#344054] mb-1">
                    Deskripsi Singkat
                  </label>
                  <textarea
                    rows={2}
                    value={plan.description}
                    onChange={(e) =>
                      setPlanDrafts((prev) =>
                        prev.map((p, i) =>
                          i === idx ? { ...p, description: e.target.value } : p
                        )
                      )
                    }
                    className="w-full px-3 py-2 text-xs border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
                  />
                </div>
              </div>
            ))}
          </div>
        </form>
      ) : (
        <>
          {/* Top 4 KPI Cards */}
          <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="bg-[#101828] text-white rounded-2xl p-5 flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between text-xs font-medium text-slate-300">
                <span>Total Pendapatan Lunas</span>
                <Wallet className="w-4 h-4 text-emerald-400" />
              </div>
              <div>
                <div className="text-2xl sm:text-3xl font-bold tracking-tight">
                  {formatIDR(metrics.totalPaidRevenue)}
                </div>
                <div className="mt-1 text-xs text-slate-300">
                  Sponsor {formatIDR(metrics.sponsorPaidTotal)} • Member {formatIDR(metrics.memberPaidTotal)}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setPaymentFilter(metrics.unpaidRows.length > 0 ? 'unpaid' : 'all')}
              className="text-left bg-white rounded-2xl border border-[#EAECF0] hover:border-[#D0D5DD] p-5 flex flex-col justify-between gap-3 cursor-pointer transition-colors"
            >
              <div className="flex items-center justify-between text-xs font-medium text-[#667085]">
                <span>Tagihan Tertunda (Pending)</span>
                <Clock className="w-4 h-4 text-[#B54708]" />
              </div>
              <div>
                <div className="text-2xl font-bold tracking-tight text-[#101828]">
                  {formatIDR(metrics.totalPendingRevenue)}
                </div>
                <div className="mt-1 text-xs text-[#667085]">
                  {metrics.unpaidRows.length} order menunggu pembayaran
                </div>
              </div>
            </button>

            <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between text-xs font-medium text-[#667085]">
                <span>Pembayar Terbesar</span>
                <Award className="w-4 h-4 text-[#101828]" />
              </div>
              <div>
                <div className="text-lg font-bold tracking-tight text-[#101828] truncate">
                  {topPayer ? topPayer.name : 'Belum ada transaksi lunas'}
                </div>
                <div className="mt-1 text-xs text-[#475467]">
                  {topPayer
                    ? `${formatIDR(topPayer.paidAmount)} (${topPayer.paidCount}× order) • Rata² ${formatIDR(metrics.avgPaidTicket)}`
                    : 'Pembayaran sponsor maupun member yang lunas akan muncul di sini'}
                </div>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between text-xs font-medium text-[#667085]">
                <span>Pembayar &amp; Member Aktif</span>
                <Users className="w-4 h-4 text-[#101828]" />
              </div>
              <div>
                <div className="text-2xl font-bold tracking-tight text-[#101828]">
                  {payerSummaries.length}{' '}
                  <span className="text-sm font-medium text-[#667085]">pembayar unik</span>
                </div>
                <div className="mt-1 text-xs text-[#475467] flex items-center gap-1.5 flex-wrap">
                  <Crown className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span>{metrics.premiumUsersCount} Member Premium</span>
                  {onNavigateTab && (
                    <button
                      type="button"
                      onClick={() => onNavigateTab('users')}
                      className="font-semibold text-[#101828] underline hover:no-underline cursor-pointer"
                    >
                      Lihat Akun
                    </button>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* Payer Breakdown ("Uangnya Dari Siapa Saja") */}
          <section className="bg-white rounded-2xl border border-[#EAECF0] overflow-hidden">
            <div className="px-5 py-4 border-b border-[#EAECF0] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-[#101828]">
                  Rincian Sumber Dana per Pembayar
                </h2>
                <p className="text-xs text-[#667085]">
                  Menampilkan total uang masuk dari tiap pengiklan maupun pembaca yang upgrade Member Premium. Klik baris untuk menyaring buku kas.
                </p>
              </div>
              {selectedPayerKey && (
                <button
                  type="button"
                  onClick={() => setSelectedPayerKey(null)}
                  className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D0D5DD] bg-[#F9FAFB] hover:bg-[#F2F4F7] text-xs font-semibold text-[#101828] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Reset Filter Pembayar</span>
                </button>
              )}
            </div>

            {payerSummaries.length === 0 ? (
              <div className="p-8 text-center text-xs sm:text-sm text-[#667085]">
                Belum ada transaksi pengiklan maupun upgrade Member Premium.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#EAECF0] bg-[#F9FAFB] text-[11px] font-semibold uppercase tracking-wider text-[#667085]">
                      <th className="py-3 px-5">Pembayar</th>
                      <th className="py-3 px-4">Kontak</th>
                      <th className="py-3 px-4">Akun Portal</th>
                      <th className="py-3 px-4 text-center">Transaksi</th>
                      <th className="py-3 px-5 text-right">Uang Masuk (Lunas)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EAECF0] text-xs sm:text-sm">
                    {payerSummaries.map((payer) => {
                      const isSelected = selectedPayerKey === payer.key;
                      return (
                        <tr
                          key={payer.key}
                          onClick={() =>
                            setSelectedPayerKey((prev) => (prev === payer.key ? null : payer.key))
                          }
                          className={`cursor-pointer transition-colors ${
                            isSelected ? 'bg-[#F2F4F7]' : 'hover:bg-[#F9FAFB]'
                          }`}
                        >
                          <td className="py-3.5 px-5">
                            <div className="font-bold text-[#101828]">{payer.name}</div>
                            <div className="text-[11px] text-[#667085]">{payer.subLabel}</div>
                          </td>
                          <td className="py-3.5 px-4 text-xs text-[#475467]">
                            <div>{payer.email}</div>
                            {payer.whatsapp && (
                              <div className="font-mono text-[11px] text-[#667085]">
                                {payer.whatsapp}
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4">
                            {payer.linkedUser ? (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#ECFDF3] text-[#027A48] border border-[#ABEFC6]">
                                <UserCheck className="w-3 h-3" />
                                <span>
                                  {payer.linkedUser.name} ({ROLE_LABELS[payer.linkedUser.role]})
                                </span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#F2F4F7] text-[#475467] border border-[#EAECF0]">
                                <UserX className="w-3 h-3" />
                                <span>Pengiklan Tamu</span>
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-center text-xs">
                            <span className="font-semibold text-[#027A48]">
                              {payer.paidCount} lunas
                            </span>
                            {payer.unpaidCount > 0 && (
                              <span className="text-[#B54708] font-semibold">
                                {' '}
                                • {payer.unpaidCount} pending
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-5 text-right">
                            <div className="font-bold text-[#101828]">
                              {formatIDR(payer.paidAmount)}
                            </div>
                            {payer.pendingAmount > 0 && (
                              <div className="text-[11px] text-[#B54708]">
                                +{formatIDR(payer.pendingAmount)} tertunda
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Transaction Ledger */}
          <section className="bg-white rounded-2xl border border-[#EAECF0] overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-[#EAECF0] space-y-3.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-[#101828]">
                    Buku Kas Transaksi Masuk
                    {selectedPayerObj ? ` — ${selectedPayerObj.name}` : ''}
                  </h2>
                  <p className="text-xs text-[#667085]">
                    Gabungan transaksi Iklan Sponsor dan Upgrade Member Premium lengkap dengan Order ID, identitas pembayar, nominal, dan status.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={syncingMidtrans}
                    onClick={() => void handleSyncMidtrans(false)}
                    className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#344054] cursor-pointer disabled:opacity-60 transition-colors"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${syncingMidtrans ? 'animate-spin' : ''}`} />
                    <span>{syncingMidtrans ? 'Menyinkronkan...' : 'Sinkronkan Midtrans'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={filteredTransactions.length === 0}
                    onClick={handleExportCSV}
                    className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#101828] cursor-pointer disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export CSV ({filteredTransactions.length})</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pt-3 border-t border-[#F2F4F7]">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#F2F4F7]">
                    {(
                      [
                        { id: 'all', label: 'Semua Sumber' },
                        { id: 'sponsor', label: 'Iklan Sponsor' },
                        { id: 'member', label: 'Member Premium' },
                      ] as const
                    ).map((src) => (
                      <button
                        key={src.id}
                        type="button"
                        onClick={() => setSourceFilter(src.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                          sourceFilter === src.id
                            ? 'bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white shadow-2xs'
                            : 'text-[#475467] hover:text-[#101828]'
                        }`}
                      >
                        {src.label}
                      </button>
                    ))}
                  </div>

                  <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#F9FAFB] border border-[#EAECF0]">
                    {(
                      [
                        { id: 'all', label: `Semua (${allTransactions.length})` },
                        { id: 'paid', label: `Lunas (${metrics.paidRows.length})` },
                        { id: 'unpaid', label: `Belum Lunas (${metrics.unpaidRows.length})` },
                        { id: 'rejected', label: `Ditolak/Gagal (${metrics.rejectedRows.length})` },
                      ] as const
                    ).map((chip) => (
                      <button
                        key={chip.id}
                        type="button"
                        onClick={() => setPaymentFilter(chip.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                          paymentFilter === chip.id
                            ? 'bg-[#344054] text-white shadow-2xs'
                            : 'text-[#475467] hover:text-[#101828] hover:bg-white'
                        }`}
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="relative w-full xl:w-72 shrink-0">
                  <Search className="w-4 h-4 text-[#667085] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari Order ID, pembayar, email..."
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

            {filteredTransactions.length === 0 ? (
              <div className="p-10 text-center text-xs sm:text-sm text-[#667085]">
                Tidak ada transaksi yang cocok dengan filter saat ini.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#EAECF0] bg-[#F9FAFB] text-[11px] font-semibold uppercase tracking-wider text-[#667085]">
                      <th className="py-3 px-5">Tanggal &amp; Order ID</th>
                      <th className="py-3 px-4">Dari Siapa (Pembayar)</th>
                      <th className="py-3 px-4">Sumber &amp; Paket</th>
                      <th className="py-3 px-4 text-right">Nominal</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EAECF0] text-xs sm:text-sm">
                    {filteredTransactions.map((tx) => {
                      const busy = updatingKey === tx.uid;
                      return (
                        <tr key={tx.uid} className="hover:bg-[#F9FAFB]/70">
                          <td className="py-3.5 px-5 align-top whitespace-nowrap">
                            <div className="text-xs font-semibold text-[#101828]">
                              {tx.createdAt
                                ? new Date(tx.createdAt).toLocaleDateString('id-ID', {
                                    day: 'numeric',
                                    month: 'short',
                                    year: 'numeric',
                                  })
                                : '-'}
                            </div>
                            <div className="text-[11px] text-[#667085]">
                              {tx.createdAt
                                ? new Date(tx.createdAt).toLocaleTimeString('id-ID', {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })
                                : ''}
                            </div>
                            <div className="text-[11px] font-mono text-[#475467] mt-1">
                              {tx.orderId}
                            </div>
                          </td>

                          <td className="py-3.5 px-4 align-top">
                            <div className="font-bold text-[#101828]">{tx.payerName}</div>
                            <div className="text-[11px] text-[#475467]">
                              {tx.payerSub}
                              {tx.whatsapp ? ` • ${tx.whatsapp}` : ''}
                            </div>
                            <div className="text-[11px] text-[#667085]">{tx.email}</div>
                            <div className="mt-1">
                              {tx.linkedUser ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#ECFDF3] text-[#027A48] border border-[#ABEFC6]">
                                  Akun: {tx.linkedUser.name}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#F2F4F7] text-[#475467] border border-[#EAECF0]">
                                  Tamu (Tanpa Login)
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="py-3.5 px-4 align-top max-w-[260px]">
                            <div className="flex items-center gap-1.5 mb-0.5">
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                                  tx.kind === 'member'
                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                    : 'bg-[#EFF8FF] text-[#175CD3] border-[#B2DDFF]'
                                }`}
                              >
                                {tx.kind === 'member' ? 'MEMBER PREMIUM' : 'IKLAN SPONSOR'}
                              </span>
                            </div>
                            <div className="text-xs font-bold text-[#101828] truncate">
                              {tx.packageName}
                            </div>
                            <div className="text-xs text-[#475467] truncate">{tx.itemTitle}</div>
                            <div className="text-[11px] text-[#667085] mt-0.5">{tx.itemDetail}</div>
                          </td>

                          <td className="py-3.5 px-4 align-top text-right whitespace-nowrap">
                            <div className="text-sm font-extrabold text-[#101828]">
                              {formatIDR(tx.amount)}
                            </div>
                          </td>

                          <td className="py-3.5 px-4 align-top whitespace-nowrap space-y-1">
                            <div>
                              <span
                                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                                  tx.paymentStatus === 'paid'
                                    ? 'bg-[#ECFDF3] text-[#027A48] border-[#ABEFC6]'
                                    : tx.paymentStatus === 'failed'
                                      ? 'bg-rose-50 text-rose-700 border-rose-200'
                                      : 'bg-[#FFFAEB] text-[#B54708] border-[#FEDF89]'
                                }`}
                              >
                                {tx.paymentStatus === 'paid'
                                  ? 'Lunas (Midtrans)'
                                  : tx.paymentStatus === 'failed'
                                    ? 'Gagal / Expired'
                                    : 'Belum Lunas'}
                              </span>
                            </div>
                            {tx.kind === 'sponsor' && (
                              <div className="text-[11px] text-[#667085]">
                                Iklan:{' '}
                                <span className="font-semibold uppercase text-[#344054]">
                                  {tx.adStatus}
                                </span>
                              </div>
                            )}
                          </td>

                          <td className="py-3.5 px-5 align-top text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {tx.paymentStatus === 'unpaid' && tx.adStatus !== 'rejected' && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleConfirmPaid(tx)}
                                  className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>{busy ? '...' : 'Konfirmasi Lunas'}</span>
                                </button>
                              )}
                              {tx.kind === 'sponsor' && tx.secretToken && onOpenReport && (
                                <button
                                  type="button"
                                  onClick={() => onOpenReport(tx.secretToken!)}
                                  className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#344054] cursor-pointer"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                  <span>Laporan</span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
};
