import React, { useEffect, useState } from 'react';
import { Wallet, ArrowUpRight, AlertCircle, Check } from 'lucide-react';
import type { CreatorRevenueSummary } from '../../types';

interface CreatorRevenueCardProps {
  authToken: string;
}

const formatRp = (n: number) => `Rp ${Math.max(0, Math.round(n || 0)).toLocaleString('id-ID')}`;

const ID_MONTHS = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

function getNextPayoutSchedule(startDay = 1, endDay = 5): { label: string; isActiveWindow: boolean } {
  const now = new Date();
  const day = now.getDate();
  const isActiveWindow = day >= startDay && day <= endDay;
  const target = day > endDay ? new Date(now.getFullYear(), now.getMonth() + 1, 1) : now;
  return {
    label: `${startDay}–${endDay} ${ID_MONTHS[target.getMonth()]} ${target.getFullYear()}`,
    isActiveWindow,
  };
}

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

  const withdrawFee = summary.settings.withdrawFee ?? 2500;
  const payoutStartDay = summary.settings.payoutStartDay || 1;
  const payoutEndDay = summary.settings.payoutEndDay || 5;
  const payoutSchedule = getNextPayoutSchedule(payoutStartDay, payoutEndDay);
  const parsedAmount = Number(amount) || 0;
  const estimatedNet = Math.max(0, parsedAmount - withdrawFee);

  const handleWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    const numAmount = Number(amount);
    if (!numAmount || numAmount < summary.settings.minWithdraw) {
      setError(`Minimal penarikan adalah ${formatRp(summary.settings.minWithdraw)}.`);
      return;
    }
    if (numAmount <= withdrawFee) {
      setError(`Nominal penarikan harus lebih besar dari biaya admin (${formatRp(withdrawFee)}).`);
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
          className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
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
              ? `Request kapan saja • Cair tgl ${payoutStartDay}–${payoutEndDay}`
              : `Cair setelah tutup buku • min. ${formatRp(summary.settings.minWithdraw)}`}
          </div>
        </div>
      </div>

      <div className="rounded-xl bg-[#F9FAFB] border border-[#EAECF0] px-3.5 py-2.5 text-[11px] text-[#475467] flex flex-wrap items-center justify-between gap-2">
        <span>
          <strong>Aturan Withdraw:</strong> Ajukan kapan saja • Biaya admin{' '}
          <strong className="text-[#101828]">{formatRp(withdrawFee)}</strong> langsung memotong dana diterima •{' '}
          Pencairan diproses tiap <strong className="text-[#101828]">tgl {payoutStartDay}–{payoutEndDay}</strong> tiap bulan.
        </span>
        <span
          className={`px-2 py-0.5 rounded-full font-semibold ${
            payoutSchedule.isActiveWindow
              ? 'bg-[#ECFDF3] text-[#027A48]'
              : 'bg-white border border-[#EAECF0] text-[#344054]'
          }`}
        >
          {payoutSchedule.isActiveWindow
            ? `Sedang Periode Pencairan (${payoutSchedule.label})`
            : `Jadwal Cair Terdekat: ${payoutSchedule.label}`}
        </span>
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

          <div className="rounded-xl bg-white border border-[#EAECF0] p-3 text-xs space-y-1.5">
            <div className="flex items-center justify-between text-[#475467]">
              <span>Nominal Diajukan (Saldo Terpotong)</span>
              <span className="font-semibold text-[#101828]">{formatRp(parsedAmount)}</span>
            </div>
            <div className="flex items-center justify-between text-[#475467]">
              <span>Potongan Biaya Admin Penarikan</span>
              <span className="font-semibold text-rose-600">− {formatRp(withdrawFee)}</span>
            </div>
            <div className="pt-1.5 border-t border-[#EAECF0] flex items-center justify-between">
              <span className="font-bold text-[#101828]">Dana Bersih Diterima</span>
              <span className="font-bold text-[#027A48]">{formatRp(estimatedNet)}</span>
            </div>
            <div className="text-[11px] text-[#667085] pt-0.5">
              Estimasi jadwal pencairan: <strong>{payoutSchedule.label}</strong>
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
              className="px-4 py-1.5 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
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
            {summary.payouts.slice(0, 5).map((p) => {
              const fee = p.adminFee ?? 0;
              const net = p.netAmount ?? Math.max(0, p.amount - fee);
              return (
                <div key={p.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div>
                      <span className="font-bold text-[#101828]">Terima {formatRp(net)}</span>
                      <span className="text-[#667085] ml-2">
                        ke {p.bankName} ({p.accountNo})
                      </span>
                    </div>
                    <div className="text-[11px] text-[#667085] mt-0.5">
                      Diajukan {formatRp(p.amount)}
                      {fee > 0 ? ` • Potongan admin ${formatRp(fee)}` : ''}
                      {p.scheduledFor ? ` • Jadwal cair: ${p.scheduledFor}` : ''}
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border shrink-0 ${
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
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
