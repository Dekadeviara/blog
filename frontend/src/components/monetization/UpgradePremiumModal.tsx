import React, { useEffect, useState } from 'react';
import {
  X,
  Crown,
  Check,
  CreditCard,
  Zap,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  ArrowLeft,
  LogIn,
} from 'lucide-react';
import type { MembershipOrder, MembershipPlan, User } from '../../types';
import { useSiteCMS } from '../../context/SiteCMSContext';
import { loadPublicMidtransSnap } from '../../utils/midtransSnap';

interface UpgradePremiumModalProps {
  isOpen: boolean;
  authToken?: string;
  currentUser: User | null;
  onClose: () => void;
  onLoginClick?: () => void;
  onUpgraded?: (updatedUser: User) => void;
}

export const UpgradePremiumModal: React.FC<UpgradePremiumModalProps> = ({
  isOpen,
  authToken = '',
  currentUser,
  onClose,
  onLoginClick,
  onUpgraded,
}) => {
  const cms = useSiteCMS();
  const [plans, setPlans] = useState<MembershipPlan[]>([]);
  const [loadingPlans, setLoadingPlans] = useState(false);
  const [selectedPlanId, setSelectedPlanId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [error, setError] = useState('');
  const [midtransWarning, setMidtransWarning] = useState('');
  const [order, setOrder] = useState<MembershipOrder | null>(null);
  const [snapToken, setSnapToken] = useState('');
  const [activatedUser, setActivatedUser] = useState<User | null>(null);
  const [demoSimulationEnabled, setDemoSimulationEnabled] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setMidtransWarning('');
    setOrder(null);
    setSnapToken('');
    setActivatedUser(null);
    void loadPublicMidtransSnap().then((meta) => {
      setDemoSimulationEnabled(Boolean(meta?.demoSimulationEnabled));
    });

    setLoadingPlans(true);
    fetch('/api/membership/plans')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Gagal memuat paket'))))
      .then((json) => {
        const list: MembershipPlan[] = Array.isArray(json.data) ? json.data : [];
        setPlans(list);
        const preferred = list.find((p) => p.popular) || list[0];
        if (preferred) setSelectedPlanId(preferred.id);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Gagal memuat paket membership');
      })
      .finally(() => setLoadingPlans(false));
  }, [isOpen]);

  if (!isOpen) return null;

  const selectedPlan = plans.find((p) => p.id === selectedPlanId) || plans[0] || null;

  const handleCheckout = async () => {
    if (!authToken || !currentUser) {
      onLoginClick?.();
      return;
    }
    if (!selectedPlan) return;
    setSubmitting(true);
    setError('');
    setMidtransWarning('');
    try {
      const res = await fetch('/api/membership/checkout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ planId: selectedPlan.id }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Gagal membuat transaksi upgrade');
      }
      setOrder(json.data);
      setSnapToken(json.snapToken || json.data?.snapToken || '');
      if (json.midtransWarning) {
        setMidtransWarning(json.midtransWarning);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal memproses checkout');
    } finally {
      setSubmitting(false);
    }
  };

  const activateAfterPayment = async (orderIdOrId: string) => {
    const res = await fetch(`/api/membership/simulate-pay/${encodeURIComponent(orderIdOrId)}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const json = await res.json();
    if (!res.ok) {
      throw new Error(json.error || 'Gagal mengaktifkan status Member Premium');
    }
    if (json.data) setOrder(json.data);
    if (json.user) {
      setActivatedUser(json.user);
      onUpgraded?.(json.user);
    }
  };

  const syncMembershipAfterPayment = async (orderCode: string) => {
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
        setOrder(json.data);
        if (json.user) {
          setActivatedUser(json.user);
          onUpgraded?.(json.user);
        } else {
          // Fallback: refresh current user profile from /api/auth/me
          const meRes = await fetch('/api/auth/me', {
            headers: { Authorization: `Bearer ${authToken}` },
          }).catch(() => null);
          const meJson = meRes && meRes.ok ? await meRes.json().catch(() => null) : null;
          if (meJson?.data) {
            setActivatedUser(meJson.data);
            onUpgraded?.(meJson.data);
          }
        }
        return;
      }
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 900));
      }
    }
    throw new Error('Pembayaran sedang dikonfirmasi Midtrans. Status Member Premium akan aktif otomatis sesaat lagi.');
  };

  const handlePayWithMidtrans = () => {
    if (!order) return;
    if (!snapToken || !window.snap) {
      setError(
        demoSimulationEnabled
          ? 'Popup Midtrans Snap belum siap. Gunakan tombol Simulasi Bayar Berhasil untuk demo.'
          : 'Popup Midtrans Snap belum siap. Muat ulang halaman lalu coba kembali.'
      );
      return;
    }
    setError('');
    window.snap.pay(snapToken, {
      onSuccess: async () => {
        try {
          await syncMembershipAfterPayment(order.orderId);
        } catch (err: unknown) {
          setMidtransWarning(err instanceof Error ? err.message : 'Menunggu konfirmasi Midtrans...');
        }
      },
      onPending: () => {
        setMidtransWarning(
          'Pembayaran masih pending di Midtrans. Status akun akan otomatis aktif setelah transaksi selesai.'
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
          body: JSON.stringify({ orderId: order.orderId, clientStatus: 'failed' }),
        }).catch(() => {});
      },
      onClose: () => {
        void fetch('/api/payment/sync-status', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          },
          body: JSON.stringify({ orderId: order.orderId }),
        }).catch(() => {});
      },
    });
  };

  const handleSimulatePay = async () => {
    if (!order) return;
    setSimulating(true);
    setError('');
    try {
      await activateAfterPayment(order.id);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal simulasi pembayaran');
    } finally {
      setSimulating(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Upgrade Member Premium"
      className="fixed inset-0 z-[95] flex items-center justify-center p-3 sm:p-5 bg-[#101828]/65 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl bg-white rounded-3xl border border-[#EAECF0] shadow-2xl overflow-hidden max-h-[92dvh] flex flex-col"
      >
        {/* Header */}
        <div className="px-5 sm:px-7 py-4 bg-white border-b border-[#EAECF0] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#0C111D] text-amber-400 flex items-center justify-center shrink-0">
              <Crown className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-[#101828] truncate">
                Member Premium {cms.brand.siteName}
              </h2>
              <p className="text-xs text-[#667085] truncate">
                Buka seluruh series berbayar &amp; baca artikel tanpa gangguan banner iklan
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal upgrade"
            className="p-2 rounded-xl text-[#667085] hover:text-[#101828] hover:bg-[#F2F4F7] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-7 overflow-y-auto space-y-5">
          {error && (
            <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs sm:text-sm flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {activatedUser ? (
            <div className="py-4 text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-[#ECFDF3] border border-[#ABEFC6] text-[#027A48] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div className="space-y-1">
                <span className="inline-block px-3 py-0.5 rounded-full bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-bold">
                  Member Premium Aktif
                </span>
                <h3 className="text-xl font-bold text-[#101828]">
                  Selamat, Akun Anda Sudah Premium!
                </h3>
                <p className="text-sm text-[#475467] max-w-md mx-auto">
                  Seluruh chapter series berbayar kini terbuka penuh dan banner iklan otomatis disembunyikan saat Anda membaca.
                </p>
                {activatedUser.subscriptionExpiresAt && (
                  <p className="text-xs font-semibold text-[#344054] pt-1">
                    Berlaku s/d{' '}
                    {new Date(activatedUser.subscriptionExpiresAt).toLocaleDateString('id-ID', {
                      day: 'numeric',
                      month: 'long',
                      year: 'numeric',
                    })}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-sm font-semibold cursor-pointer"
              >
                Mulai Membaca Sekarang
              </button>
            </div>
          ) : order ? (
            <div className="max-w-xl mx-auto space-y-5">
              <div className="flex items-center justify-between gap-3 pb-4 border-b border-[#EAECF0]">
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#667085]">
                    Order ID
                  </span>
                  <div className="text-base font-bold font-mono text-[#101828]">{order.orderId}</div>
                </div>
                <div className="text-right">
                  <span className="text-[11px] text-[#667085] block">Total Pembayaran</span>
                  <span className="text-xl font-extrabold text-[#101828]">
                    Rp {order.amount.toLocaleString('id-ID')}
                  </span>
                </div>
              </div>

              <div className="bg-[#F9FAFB] rounded-2xl border border-[#EAECF0] p-4 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#667085]">Paket Dipilih</span>
                  <span className="font-bold text-[#101828]">{order.planName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#667085]">Masa Aktif</span>
                  <span className="font-semibold text-[#101828]">
                    {order.durationDays > 0 ? `${order.durationDays} Hari` : 'Seumur Hidup'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#667085]">Akun Pembaca</span>
                  <span className="font-semibold text-[#101828]">
                    {order.userName} ({order.userEmail})
                  </span>
                </div>
              </div>

              {midtransWarning && (
                <div className="p-3 rounded-xl bg-[#F9FAFB] border border-[#EAECF0] text-xs text-[#475467]">
                  Info Midtrans: {midtransWarning}
                </div>
              )}

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={handlePayWithMidtrans}
                  className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-sm font-bold cursor-pointer"
                >
                  <CreditCard className="w-4 h-4" />
                  <span>Bayar via Midtrans (QRIS / E-Wallet / VA)</span>
                </button>

                {demoSimulationEnabled && (
                  <button
                    type="button"
                    disabled={simulating}
                    onClick={handleSimulatePay}
                    className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-[#101828] text-xs sm:text-sm font-semibold cursor-pointer disabled:opacity-60"
                  >
                    <Zap className="w-4 h-4" />
                    <span>
                      {simulating ? 'Mengaktifkan...' : 'Simulasi Bayar Berhasil (Demo Instan)'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setOrder(null);
                    setSnapToken('');
                    setError('');
                  }}
                  className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-[#667085] hover:text-[#101828] cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Pilih Paket Lain</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Benefits Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-[#F9FAFB] border border-[#EAECF0] rounded-2xl p-3.5 text-xs text-[#344054]">
                <div className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-[#027A48] shrink-0" />
                  <span>Buka semua series berbayar</span>
                </div>
                <div className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-[#027A48] shrink-0" />
                  <span>Baca artikel bebas iklan</span>
                </div>
                <div className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-[#027A48] shrink-0" />
                  <span>Aktif instan setelah bayar</span>
                </div>
              </div>

              {/* Dynamic Plans from DB */}
              {loadingPlans ? (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="h-44 rounded-2xl skeleton" />
                  ))}
                </div>
              ) : plans.length === 0 ? (
                <div className="p-8 text-center rounded-2xl border border-[#EAECF0] text-sm text-[#667085]">
                  Belum ada paket membership yang diaktifkan oleh Admin.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                  {plans.map((plan) => {
                    const selected = selectedPlan?.id === plan.id;
                    return (
                      <button
                        key={plan.id}
                        type="button"
                        onClick={() => setSelectedPlanId(plan.id)}
                        className={`text-left rounded-2xl p-4 sm:p-5 border transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                          selected
                            ? 'border-[#0C111D] ring-2 ring-[#0C111D]/10 bg-white shadow-xs'
                            : 'border-[#EAECF0] hover:border-[#D0D5DD] bg-white'
                        }`}
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-[#101828]">{plan.name}</span>
                            {plan.badge && (
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                  plan.popular
                                    ? 'bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white'
                                    : 'bg-[#F2F4F7] text-[#344054]'
                                }`}
                              >
                                {plan.badge}
                              </span>
                            )}
                          </div>
                          <div>
                            <div className="text-2xl font-extrabold text-[#101828]">
                              Rp {plan.price.toLocaleString('id-ID')}
                            </div>
                            <div className="text-[11px] font-medium text-[#667085]">
                              {plan.durationDays > 0
                                ? `Aktif ${plan.durationDays} hari`
                                : 'Akses seumur hidup'}
                            </div>
                          </div>
                          {plan.description && (
                            <p className="text-xs text-[#475467] leading-relaxed">
                              {plan.description}
                            </p>
                          )}
                        </div>
                        <div className="pt-2 border-t border-[#F2F4F7] flex items-center justify-between text-xs font-semibold">
                          <span className={selected ? 'text-[#101828]' : 'text-[#667085]'}>
                            {selected ? 'Dipilih' : 'Pilih paket'}
                          </span>
                          <span
                            className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                              selected
                                ? 'bg-[#0C111D] border-[#0C111D] text-white'
                                : 'border-[#D0D5DD]'
                            }`}
                          >
                            {selected && <Check className="w-2.5 h-2.5" />}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Footer CTA */}
              <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-[#EAECF0]">
                <div className="flex items-center gap-1.5 text-[11px] text-[#667085]">
                  <ShieldCheck className="w-4 h-4 text-[#344054] shrink-0" />
                  <span>Harga &amp; paket dikelola langsung dari dashboard Admin.</span>
                </div>

                {!currentUser || !authToken ? (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onLoginClick?.();
                    }}
                    className="w-full sm:w-auto min-h-[42px] inline-flex items-center justify-center gap-2 px-5 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs sm:text-sm font-semibold cursor-pointer"
                  >
                    <LogIn className="w-4 h-4" />
                    <span>Masuk untuk Melanjutkan</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={submitting || !selectedPlan}
                    onClick={handleCheckout}
                    className="w-full sm:w-auto min-h-[42px] inline-flex items-center justify-center gap-2 px-5 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs sm:text-sm font-semibold cursor-pointer disabled:opacity-60"
                  >
                    <CreditCard className="w-4 h-4" />
                    <span>
                      {submitting
                        ? 'Membuat Transaksi...'
                        : selectedPlan
                          ? `Lanjut Bayar • Rp ${selectedPlan.price.toLocaleString('id-ID')}`
                          : 'Pilih Paket'}
                    </span>
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
