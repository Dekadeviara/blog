import React, { useEffect, useState } from 'react';
import { Check, Lock, Percent, Save, X } from 'lucide-react';
import type {
  CreatorPayout,
  MonthlySettlement,
  RevenueShareMonthPreview,
  RevenueShareSettings,
} from '../../types';
import { CustomDatePicker } from '../ui/CustomDatePicker';

interface AdminRevenueShareSubpanelProps {
  token: string;
  onToast: (msg: string) => void;
}

const formatRp = (n: number) => `Rp ${Math.max(0, Math.round(n || 0)).toLocaleString('id-ID')}`;

export const AdminRevenueShareSubpanel: React.FC<AdminRevenueShareSubpanelProps> = ({
  token,
  onToast,
}) => {
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [loading, setLoading] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [finalizing, setFinalizing] = useState(false);
  const [processingPayoutId, setProcessingPayoutId] = useState<string | null>(null);

  const [settings, setSettings] = useState<RevenueShareSettings>({
    enabled: true,
    creatorSharePct: 60,
    minWithdraw: 50000,
    withdrawFee: 2500,
    payoutStartDay: 1,
    payoutEndDay: 5,
    excludeAdminFromPool: true,
  });
  const [preview, setPreview] = useState<RevenueShareMonthPreview | null>(null);
  const [settlements, setSettlements] = useState<MonthlySettlement[]>([]);
  const [payouts, setPayouts] = useState<CreatorPayout[]>([]);

  const loadData = async (targetMonth = month) => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch(
        `/api/admin/revenue-share?month=${encodeURIComponent(targetMonth)}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || 'Gagal memuat data bagi hasil');
      if (json?.data?.settings) setSettings(json.data.settings);
      if (json?.data?.preview) setPreview(json.data.preview);
      setSettlements(json?.data?.settlements || []);
      setPayouts(json?.data?.payouts || []);
    } catch (err: unknown) {
      onToast(err instanceof Error ? err.message : 'Gagal memuat bagi hasil');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData(month);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, month]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await fetch('/api/admin/revenue-share/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(settings),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || 'Gagal menyimpan pengaturan bagi hasil');
      if (json?.data) setSettings(json.data);
      onToast('Pengaturan pembagian hasil berhasil disimpan.');
      await loadData(month);
    } catch (err: unknown) {
      onToast(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleFinalizeMonth = async () => {
    if (!preview || preview.isFinalized) return;
    setFinalizing(true);
    try {
      const res = await fetch('/api/admin/revenue-share/finalize', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ month }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || 'Gagal menutup buku bulan ini');
      onToast(`Bulan ${month} berhasil ditutup buku dan saldo penulis diperbarui.`);
      await loadData(month);
    } catch (err: unknown) {
      onToast(err instanceof Error ? err.message : 'Gagal tutup buku');
    } finally {
      setFinalizing(false);
    }
  };

  const handleProcessPayout = async (id: string, status: 'paid' | 'rejected') => {
    setProcessingPayoutId(id);
    try {
      const res = await fetch(`/api/admin/revenue-share/payouts/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          status,
          note: status === 'paid' ? 'Ditransfer oleh Admin' : 'Ditolak oleh Admin',
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || 'Gagal memproses penarikan');
      onToast(
        status === 'paid'
          ? 'Penarikan ditandai sudah ditransfer.'
          : 'Pengajuan penarikan ditolak & saldo dikembalikan.'
      );
      await loadData(month);
    } catch (err: unknown) {
      onToast(err instanceof Error ? err.message : 'Gagal memproses penarikan');
    } finally {
      setProcessingPayoutId(null);
    }
  };

  const platformPct = Math.max(0, 100 - (settings.creatorSharePct || 0));

  return (
    <div className="space-y-5">
      {/* 1. Pengaturan Persentase Bagi Hasil */}
      <form
        onSubmit={handleSaveSettings}
        className="bg-white rounded-2xl border border-[#EAECF0] p-5 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[#101828] flex items-center gap-2">
              <Percent className="w-4 h-4 text-[#475467]" />
              <span>Aturan Bagi Hasil Penulis</span>
            </h2>
            <p className="text-xs text-[#667085] mt-0.5">
              Tentukan berapa persen pendapatan Member Premium yang dibagikan ke penulis artikel berbayar.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#344054] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={settings.enabled}
                onChange={(e) => setSettings((s) => ({ ...s, enabled: e.target.checked }))}
                className="w-4 h-4 rounded border-[#D0D5DD]"
              />
              <span>Aktifkan Bagi Hasil</span>
            </label>
            <label
              className="inline-flex items-center gap-2 text-xs font-semibold text-[#344054] cursor-pointer select-none"
              title="Jika aktif, Admin & Super Admin tidak ikut mengambil jatah dari Pool Penulis"
            >
              <input
                type="checkbox"
                checked={Boolean(settings.excludeAdminFromPool)}
                onChange={(e) =>
                  setSettings((s) => ({ ...s, excludeAdminFromPool: e.target.checked }))
                }
                className="w-4 h-4 rounded border-[#D0D5DD]"
              />
              <span>Kecualikan Admin dari Pool Penulis</span>
            </label>
          </div>
        </div>

        {/* Visual Split Bar */}
        <div className="p-3.5 rounded-xl bg-[#F9FAFB] border border-[#EAECF0] space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="text-[#027A48]">Bagian Penulis: {settings.creatorSharePct}%</span>
            <span className="text-[#344054]">Bagian Platform: {platformPct}%</span>
          </div>
          <div className="w-full h-2.5 rounded-full bg-[#E4E7EC] overflow-hidden flex">
            <div
              className="h-full bg-[#027A48] transition-all"
              style={{ width: `${Math.min(100, Math.max(0, settings.creatorSharePct))}%` }}
            />
          </div>
          <p className="text-[11px] text-[#667085]">
            Simulasi: jika pendapatan Member bulan ini <strong>Rp 1.000.000</strong>, maka{' '}
            <strong className="text-[#027A48]">{formatRp((1000000 * settings.creatorSharePct) / 100)}</strong>{' '}
            dibagi ke penulis sesuai jumlah baca valid, dan{' '}
            <strong className="text-[#101828]">{formatRp((1000000 * platformPct) / 100)}</strong> masuk kas platform.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-[minmax(280px,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_auto] gap-4 items-end">
          <div>
            <label className="block text-xs font-semibold text-[#344054] mb-1">
              Bagian untuk Penulis (%)
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="number"
                min={0}
                max={95}
                value={settings.creatorSharePct}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    creatorSharePct: Math.min(95, Math.max(0, Number(e.target.value) || 0)),
                  }))
                }
                className="flex-1 min-w-[88px] max-w-[140px] min-h-[40px] px-3 py-2 text-sm font-medium text-[#101828] tabular-nums border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
              />
              <div className="flex flex-wrap gap-1 shrink-0">
                {[40, 50, 60, 70].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => setSettings((s) => ({ ...s, creatorSharePct: pct }))}
                    className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                      settings.creatorSharePct === pct
                        ? 'bg-[#101828] text-white border-[#101828]'
                        : 'bg-[#F9FAFB] text-[#475467] border-[#EAECF0] hover:bg-white'
                    }`}
                  >
                    {pct}%
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#344054] mb-1">
              Minimal Withdraw Penulis ({formatRp(settings.minWithdraw)})
            </label>
            <input
              type="number"
              min={10000}
              step={5000}
              value={settings.minWithdraw}
              onChange={(e) =>
                setSettings((s) => ({
                  ...s,
                  minWithdraw: Math.max(10000, Number(e.target.value) || 10000),
                }))
              }
              className="w-full min-h-[40px] px-3 py-2 text-sm border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#344054] mb-1">
              Biaya Admin Penarikan ({formatRp(settings.withdrawFee ?? 2500)})
            </label>
            <input
              type="number"
              min={0}
              step={500}
              value={settings.withdrawFee ?? 2500}
              onChange={(e) =>
                setSettings((s) => ({
                  ...s,
                  withdrawFee: Math.max(0, Number(e.target.value) || 0),
                }))
              }
              className="w-full min-h-[40px] px-3 py-2 text-sm border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingSettings}
              className="w-full sm:w-auto min-h-[40px] inline-flex items-center justify-center gap-2 px-5 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs sm:text-sm font-semibold cursor-pointer disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              <span>{savingSettings ? 'Menyimpan...' : 'Simpan Pengaturan'}</span>
            </button>
          </div>
        </div>
        <p className="text-[11px] text-[#667085]">
          Jadwal pencairan rutin: setiap tanggal <strong>{settings.payoutStartDay || 1}–{settings.payoutEndDay || 5}</strong> setiap bulan. Biaya admin langsung memotong dana bersih yang diterima penulis.
        </p>
      </form>

      {/* 2. Ringkasan Pool Bulanan */}
      <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-[#101828]">
              Rekap Pendapatan &amp; Tutup Buku Bulanan
            </h3>
            <p className="text-xs text-[#667085] mt-0.5">
              1. Member baca artikel berbayar → 2. Klik <strong>Tutup Buku</strong> di akhir bulan → 3. Saldo masuk ke penulis &amp; siap di-withdraw.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <CustomDatePicker
              mode="month"
              value={month}
              onChange={setMonth}
              ariaLabel="Pilih bulan rekap"
              clearable={false}
              className="min-h-[38px] px-3 py-1.5 text-xs font-semibold border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
            />
            {preview && !preview.isFinalized ? (
              <button
                type="button"
                disabled={finalizing || loading}
                onClick={() => void handleFinalizeMonth()}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>{finalizing ? 'Memproses...' : 'Tutup Buku Bulan Ini'}</span>
              </button>
            ) : preview?.isFinalized ? (
              <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#ECFDF3] text-[#027A48] border border-[#ABEFC6] text-xs font-semibold">
                <Check className="w-3.5 h-3.5" />
                Sudah Tutup Buku
              </span>
            ) : null}
          </div>
        </div>

        {loading && !preview ? (
          <div className="h-24 rounded-xl bg-[#F9FAFB] animate-pulse" />
        ) : preview ? (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-3.5 rounded-xl bg-[#F9FAFB] border border-[#EAECF0]">
                <div className="text-[11px] font-semibold text-[#667085]">Pendapatan Member</div>
                <div className="text-base sm:text-lg font-bold text-[#101828] mt-0.5">
                  {formatRp(preview.totalRevenue)}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-[#F9FAFB] border border-[#EAECF0]">
                <div className="text-[11px] font-semibold text-[#667085]">
                  Pool Penulis ({preview.creatorSharePct}%)
                </div>
                <div className="text-base sm:text-lg font-bold text-[#027A48] mt-0.5">
                  {formatRp(preview.creatorPool)}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-[#F9FAFB] border border-[#EAECF0]">
                <div className="text-[11px] font-semibold text-[#667085]">
                  Porsi Platform ({100 - preview.creatorSharePct}%)
                </div>
                <div className="text-base sm:text-lg font-bold text-[#101828] mt-0.5">
                  {formatRp(preview.platformShare)}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-[#F9FAFB] border border-[#EAECF0]">
                <div className="text-[11px] font-semibold text-[#667085]">Total Views Valid</div>
                <div className="text-base sm:text-lg font-bold text-[#101828] mt-0.5">
                  {preview.totalValidViews.toLocaleString('id-ID')}
                </div>
              </div>
            </div>

            {preview.entries.length === 0 ? (
              <p className="text-xs text-[#667085] py-3">
                Belum ada views valid pada artikel berbayar untuk bulan {preview.month}.
              </p>
            ) : (
              <div className="overflow-x-auto border border-[#EAECF0] rounded-xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F9FAFB] text-[#475467] font-semibold border-b border-[#EAECF0]">
                    <tr>
                      <th className="px-4 py-2.5">Penulis</th>
                      <th className="px-4 py-2.5 text-right">Views Valid</th>
                      <th className="px-4 py-2.5 text-right">Porsi</th>
                      <th className="px-4 py-2.5 text-right">Jatah Pool</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EAECF0]">
                    {preview.entries.map((entry) => (
                      <tr key={entry.userId}>
                        <td className="px-4 py-2.5">
                          <div className="font-semibold text-[#101828]">{entry.userName}</div>
                          <div className="text-[11px] text-[#667085]">{entry.userEmail}</div>
                        </td>
                        <td className="px-4 py-2.5 text-right font-medium text-[#101828]">
                          {entry.validViews.toLocaleString('id-ID')}
                        </td>
                        <td className="px-4 py-2.5 text-right text-[#475467]">
                          {entry.sharePct.toFixed(2)}%
                        </td>
                        <td className="px-4 py-2.5 text-right font-bold text-[#027A48]">
                          {formatRp(entry.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        ) : null}
      </div>

      {/* 3. Pengajuan Penarikan Penulis */}
      <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm sm:text-base font-bold text-[#101828]">
            Pengajuan Penarikan Dana Penulis ({payouts.length})
          </h3>
          {(() => {
            const d = new Date().getDate();
            const start = settings.payoutStartDay || 1;
            const end = settings.payoutEndDay || 5;
            const inWindow = d >= start && d <= end;
            return (
              <span
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                  inWindow
                    ? 'bg-[#ECFDF3] text-[#027A48] border-[#ABEFC6]'
                    : 'bg-[#F9FAFB] text-[#475467] border-[#EAECF0]'
                }`}
              >
                {inWindow
                  ? `Hari ini masuk periode pencairan (Tgl ${start}–${end})`
                  : `Jadwal pencairan rutin: Tgl ${start}–${end} setiap bulan`}
              </span>
            );
          })()}
        </div>
        {payouts.length === 0 ? (
          <p className="text-xs text-[#667085]">Belum ada pengajuan penarikan dana dari penulis.</p>
        ) : (
          <div className="overflow-x-auto border border-[#EAECF0] rounded-xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F9FAFB] text-[#475467] font-semibold border-b border-[#EAECF0]">
                <tr>
                  <th className="px-4 py-2.5">Penulis</th>
                  <th className="px-4 py-2.5">Rekening / E-Wallet</th>
                  <th className="px-4 py-2.5 text-right">Net Ditransfer</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAECF0]">
                {payouts.map((p) => {
                  const busy = processingPayoutId === p.id;
                  const fee = p.adminFee ?? 0;
                  const net = p.netAmount ?? Math.max(0, p.amount - fee);
                  return (
                    <tr key={p.id}>
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-[#101828]">{p.userName}</div>
                        <div className="text-[11px] text-[#667085]">{p.userEmail}</div>
                        {p.scheduledFor && (
                          <div className="text-[11px] text-[#475467] mt-0.5">
                            Jadwal cair: <strong>{p.scheduledFor}</strong>
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-[#344054]">
                        <div className="font-semibold">{p.bankName}</div>
                        <div className="text-[11px] text-[#667085]">
                          {p.accountNo} • a.n. {p.accountName}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="font-bold text-[#027A48]">{formatRp(net)}</div>
                        <div className="text-[11px] text-[#667085]">
                          Ajuan {formatRp(p.amount)}
                          {fee > 0 ? ` − Adm ${formatRp(fee)}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                            p.status === 'paid'
                              ? 'bg-[#ECFDF3] text-[#027A48] border-[#ABEFC6]'
                              : p.status === 'rejected'
                                ? 'bg-[#FEF3F2] text-[#B42318] border-[#FECDCA]'
                                : 'bg-[#FFFAEB] text-[#B54708] border-[#FEDF89]'
                          }`}
                        >
                          {p.status === 'paid'
                            ? 'Sudah Ditransfer'
                            : p.status === 'rejected'
                              ? 'Ditolak'
                              : 'Menunggu'}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {p.status === 'pending' && (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleProcessPayout(p.id, 'paid')}
                              className="px-2.5 py-1 rounded-lg bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-[11px] font-semibold cursor-pointer disabled:opacity-60 inline-flex items-center gap-1"
                            >
                              <Check className="w-3 h-3" />
                              <span>Tandai Transfer</span>
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleProcessPayout(p.id, 'rejected')}
                              className="px-2.5 py-1 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 text-[11px] font-semibold cursor-pointer disabled:opacity-60 inline-flex items-center gap-1"
                            >
                              <X className="w-3 h-3" />
                              <span>Tolak</span>
                            </button>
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
      </div>

      {/* 4. Riwayat Tutup Buku */}
      {settlements.length > 0 && (
        <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#101828]">Riwayat Tutup Buku Bulanan</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {settlements.map((s) => (
              <div key={s.month} className="p-3.5 rounded-xl border border-[#EAECF0] bg-[#F9FAFB] space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#101828]">{s.month}</span>
                  <span className="text-[11px] font-semibold text-[#027A48]">
                    {s.creatorSharePct}% Penulis
                  </span>
                </div>
                <div className="text-xs text-[#475467]">
                  Pool: <strong>{formatRp(s.creatorPool)}</strong> • {s.totalValidViews} views
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
