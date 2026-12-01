import React, { useEffect, useState } from 'react';
import { Wallet, ArrowUpRight, AlertCircle, Check } from 'lucide-react';
import type { CreatorRevenueSummary } from '../types';

interface CreatorRevenueCardProps {
  authToken: string;
}

const formatRp = (n: number) => `Rp ${Math.max(0, Math.round(n || 0)).toLocaleString('id-ID')}`;

export const CreatorRevenueCard: React.FC<CreatorRevenueCardProps> = ({ authToken }) => {
  const [summary, setSummary] = useState<CreatorRevenueSummary | null>(null);
  const [showWithdraw, setShowWithdraw] = useState(false);
  const [amount, setAmount] = useState('');
  const [bankName, setBankName] = useState('');
  const [accountNo, setAccountNo] = useState('');
  const [accountName, setAccountName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadSummary = async () => {
    if (!authToken) return;
    try {
      const res = await fetch('/api/my/revenue-share', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.data) {
        setSummary(json.data);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadSummary();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authToken]);

  if (!summary || !summary.settings.enabled) return null;

  const handleWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    const numAmount = Number(amount);
    if (!numAmount || numAmount < summary.settings.minWithdraw) {
      setError(`Minimal penarikan adalah ${formatRp(summary.settings.minWithdraw)}.`);
      return;
    }
    if (numAmount > summary.availableBalance) {
      setError('Saldo siap tarik tidak mencukupi.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/my/revenue-share/withdraw', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          amount: numAmount,
          bankName: bankName.trim(),
          accountNo: accountNo.trim(),
          accountName: accountName.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || 'Gagal mengajukan penarikan');
      setNotice('Pengajuan penarikan berhasil dikirim ke Admin.');
      setShowWithdraw(false);
      setAmount('');
      await loadSummary();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal mengajukan penarikan');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm sm:text-base font-bold text-[#101828] flex items-center gap-2">
            <Wallet className="w-4 h-4 text-[#475467]" />
            <span>Pendapatan &amp; Withdraw Penulis (Bagi Hasil {summary.settings.creatorSharePct}%)</span>
          </h3>
          <p className="text-xs text-[#667085] mt-0.5">
            Dihitung dari views valid Member Premium pada artikel berbayar kamu di bulan {summary.currentMonth}.
          </p>
        </div>
        <button
          type="button"
          disabled={summary.availableBalance < summary.settings.minWithdraw}
          onClick={() => {
            setShowWithdraw((v) => !v);
            setError('');
            setNotice('');
            if (!amount) setAmount(String(summary.availableBalance));
          }}
          className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#0C111D] hover:bg-[#1D2939] text-white text-xs font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          title={
            summary.availableBalance < summary.settings.minWithdraw
              ? `Minimal saldo ${formatRp(summary.settings.minWithdraw)} untuk tarik dana`
              : 'Ajukan penarikan saldo'
          }
        >
          <ArrowUpRight className="w-3.5 h-3.5" />
          <span>Withdraw / Tarik Saldo</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-3.5 rounded-xl bg-[#F9FAFB] border border-[#EAECF0]">
          <div className="text-[11px] font-semibold text-[#667085]">Views Valid Bulan Ini</div>
          <div className="text-lg font-bold text-[#101828] mt-0.5">
            {summary.monthValidViews.toLocaleString('id-ID')}
          </div>
          <div className="text-[11px] text-[#667085]">
            Total pool views: {summary.totalMonthViews.toLocaleString('id-ID')}
          </div>
        </div>
        <div className="p-3.5 rounded-xl bg-[#F9FAFB] border border-[#EAECF0]">
          <div className="text-[11px] font-semibold text-[#667085]">Estimasi Bulan Ini</div>
          <div className="text-lg font-bold text-[#101828] mt-0.5">
            {formatRp(summary.estimatedAmount)}
          </div>
          <div className="text-[11px] text-[#667085]">
            Pool aktif: {formatRp(summary.monthPool)}
          </div>
        </div>
        <div className="p-3.5 rounded-xl bg-[#ECFDF3] border border-[#ABEFC6]">
          <div className="text-[11px] font-semibold text-[#027A48]">Saldo Siap Withdraw</div>
          <div className="text-lg font-bold text-[#027A48] mt-0.5">
            {formatRp(summary.availableBalance)}
          </div>
          <div className="text-[11px] text-[#027A48]/80">
            {summary.availableBalance >= summary.settings.minWithdraw
              ? 'Siap ditarik kapan saja'
              : `Cair setelah tutup buku • min. ${formatRp(summary.settings.minWithdraw)}`}
          </div>
        </div>
      </div>

      {notice && (
        <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {showWithdraw && (
        <form onSubmit={handleWithdraw} className="p-4 rounded-xl bg-[#F9FAFB] border border-[#EAECF0] space-y-3">
          {error && (
            <div className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#344054] mb-1">
                Bank / E-Wallet (BCA, Mandiri, GoPay, DANA, dll)
              </label>
              <input
                type="text"
                required
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                placeholder="Contoh: BCA / DANA"
                className="w-full min-h-[38px] px-3 py-1.5 text-xs bg-white border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#344054] mb-1">
                Nomor Rekening / No. HP E-Wallet
              </label>
              <input
                type="text"
                required
                value={accountNo}
                onChange={(e) => setAccountNo(e.target.value)}
                placeholder="081234567890"
                className="w-full min-h-[38px] px-3 py-1.5 text-xs bg-white border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#344054] mb-1">
                Atas Nama Pemilik Rekening
              </label>
              <input
                type="text"
                required
                value={accountName}
                onChange={(e) => setAccountName(e.target.value)}
                placeholder="Nama lengkap sesuai rekening"
                className="w-full min-h-[38px] px-3 py-1.5 text-xs bg-white border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#344054] mb-1">
                Nominal Penarikan (Rp)
              </label>
              <input
                type="number"
                required
                min={summary.settings.minWithdraw}
                max={summary.availableBalance}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full min-h-[38px] px-3 py-1.5 text-xs bg-white border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowWithdraw(false)}
              className="px-3.5 py-1.5 rounded-xl border border-[#D0D5DD] text-xs font-semibold text-[#344054] bg-white cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-1.5 rounded-xl bg-[#0C111D] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Mengirim...' : 'Kirim Pengajuan'}
            </button>
          </div>
        </form>
      )}

      {summary.payouts.length > 0 && (
        <div className="space-y-1.5 pt-1">
          <div className="text-xs font-semibold text-[#344054]">Riwayat Penarikan</div>
          <div className="divide-y divide-[#EAECF0] border border-[#EAECF0] rounded-xl">
            {summary.payouts.slice(0, 5).map((p) => (
              <div key={p.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-semibold text-[#101828]">{formatRp(p.amount)}</span>
                  <span className="text-[#667085] ml-2">
                    ke {p.bankName} ({p.accountNo})
                  </span>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                    p.status === 'paid'
                      ? 'bg-[#ECFDF3] text-[#027A48] border-[#ABEFC6]'
                      : p.status === 'rejected'
                        ? 'bg-[#FEF3F2] text-[#B42318] border-[#FECDCA]'
                        : 'bg-[#FFFAEB] text-[#B54708] border-[#FEDF89]'
                  }`}
                >
                  {p.status === 'paid' ? 'Ditransfer' : p.status === 'rejected' ? 'Ditolak' : 'Menunggu'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
