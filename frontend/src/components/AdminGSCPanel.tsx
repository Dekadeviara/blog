import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Send,
  Globe,
  ExternalLink,
  PlugZap,
  FileCode2,
} from 'lucide-react';

interface GSCStatusData {
  configured: boolean;
  siteUrl: string;
  clientEmail?: string;
  sitemapUrl: string;
  lastRegeneratedAt?: string;
  regenerationStatus: string;
  regenerationError?: string;
  totalIndexedPosts: number;
  connectionStatus: string;
  lastCheckedAt?: string;
  permissionLevel?: string;
  submittedState?: string;
  lastSubmittedAt?: string;
  googleStatus?: {
    path: string;
    lastSubmitted?: string;
    lastDownloaded?: string;
    isPending?: boolean;
    errors?: string;
    warnings?: string;
  };
  lastError?: string;
}

interface AdminGSCPanelProps {
  token: string;
}

export const AdminGSCPanel: React.FC<AdminGSCPanelProps> = ({ token }) => {
  const [data, setData] = useState<GSCStatusData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/seo/gsc/status', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Gagal memuat status SEO & GSC');
      setData(json);
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memuat status GSC',
      });
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const runAction = async (
    actionKey: 'test' | 'regenerate' | 'submit' | 'refresh',
    endpoint: string,
    successMessage: string
  ) => {
    setBusyAction(actionKey);
    setFeedback(null);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Operasi gagal dijalankan');
      setFeedback({ type: 'ok', text: successMessage });
      await loadStatus();
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Operasi gagal',
      });
      await loadStatus();
    } finally {
      setBusyAction(null);
    }
  };

  const fmtTime = (iso?: string) => {
    if (!iso) return 'Belum pernah';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
  };

  if (loading && !data) {
    return (
      <div className="bg-white rounded-2xl border border-[#EAECF0] p-8 text-center text-sm text-[#667085]">
        Memuat status Sitemap &amp; Google Search Console...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {feedback && (
        <div
          className={`flex items-start gap-2.5 px-4 py-3 rounded-xl border text-xs font-medium ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {!data?.configured && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 sm:p-5 space-y-2 text-xs text-amber-950">
          <div className="font-bold text-sm">Kredensial Service Account GSC Belum Terpasang di Server</div>
          <p>
            Sitemap XML sudah aktif otomatis, namun tombol koneksi Google Search Console membutuhkan environment variable{' '}
            <code className="px-1.5 py-0.5 rounded bg-amber-100 font-mono">GSC_SERVICE_ACCOUNT_JSON</code> dan{' '}
            <code className="px-1.5 py-0.5 rounded bg-amber-100 font-mono">GSC_SITE_URL</code> (mis.{' '}
            <code className="px-1.5 py-0.5 rounded bg-amber-100 font-mono">{data?.siteUrl || 'sc-domain:sardeka.my.id'}</code>) di backend/Vercel.
          </p>
        </div>
      )}

      {/* 1. Properti dan Koneksi */}
      <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-[var(--brand-accent)] flex items-center justify-center">
              <PlugZap className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[#101828]">Properti &amp; Koneksi GSC</h2>
              <p className="text-xs text-[#667085]">Verifikasi akses Service Account ke properti Search Console.</p>
            </div>
          </div>

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() =>
              void runAction('test', '/api/admin/seo/gsc/test', 'Koneksi Google Search Console berhasil diverifikasi.')
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busyAction === 'test' ? 'animate-spin' : ''}`} />
            {busyAction === 'test' ? 'Menguji...' : 'Uji Koneksi'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="p-3.5 rounded-xl bg-[#F9FAFB] border border-[#EAECF0]">
            <div className="text-[#667085]">Properti Aktif</div>
            <div className="font-mono font-bold text-[#101828] mt-1 truncate">{data?.siteUrl || '-'}</div>
          </div>
          <div className="p-3.5 rounded-xl bg-[#F9FAFB] border border-[#EAECF0]">
            <div className="text-[#667085]">Status Koneksi</div>
            <div className="mt-1 flex items-center gap-1.5 font-bold">
              <span
                className={`w-2 h-2 rounded-full ${
                  data?.connectionStatus === 'connected'
                    ? 'bg-emerald-500'
                    : data?.connectionStatus === 'error'
                      ? 'bg-rose-500'
                      : 'bg-slate-300'
                }`}
              />
              <span className="text-[#101828]">
                {data?.connectionStatus === 'connected'
                  ? `Terhubung (${data.permissionLevel || 'OK'})`
                  : data?.connectionStatus === 'error'
                    ? 'Gagal Terhubung'
                    : 'Belum Diuji'}
              </span>
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-[#F9FAFB] border border-[#EAECF0]">
            <div className="text-[#667085]">Pengecekan Terakhir</div>
            <div className="font-semibold text-[#101828] mt-1">{fmtTime(data?.lastCheckedAt)}</div>
          </div>
        </div>

        {data?.clientEmail && (
          <p className="text-[11px] text-[#667085]">
            Identitas Service Account: <span className="font-mono text-[#101828]">{data.clientEmail}</span>
          </p>
        )}
        {data?.lastError && (
          <div className="px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
            {data.lastError}
          </div>
        )}
      </div>

      {/* 2. Sitemap Website */}
      <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <FileCode2 className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[#101828]">Sitemap Website</h2>
              <p className="text-xs text-[#667085]">
                Indeks XML otomatis ter-update saat artikel terbit, diedit, atau dijadwalkan.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() =>
              void runAction(
                'regenerate',
                '/api/admin/seo/sitemap/regenerate',
                'Sitemap XML berhasil diregenerasi dan divalidasi.'
              )
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-[#101828] text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busyAction === 'regenerate' ? 'animate-spin' : ''}`} />
            {busyAction === 'regenerate' ? 'Meregenerasi...' : 'Regenerasi Sitemap'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="p-3.5 rounded-xl bg-[#F9FAFB] border border-[#EAECF0]">
            <div className="text-[#667085]">URL Sitemap Index</div>
            <a
              href="/sitemap.xml"
              target="_blank"
              rel="noreferrer"
              className="mt-1 inline-flex items-center gap-1 font-mono font-bold text-[var(--brand-accent)] hover:underline truncate max-w-full"
            >
              /sitemap.xml
              <ExternalLink className="w-3 h-3 shrink-0" />
            </a>
          </div>
          <div className="p-3.5 rounded-xl bg-[#F9FAFB] border border-[#EAECF0]">
            <div className="text-[#667085]">Artikel di Sitemap</div>
            <div className="font-bold text-[#101828] mt-1">{data?.totalIndexedPosts ?? 0} URL artikel</div>
          </div>
          <div className="p-3.5 rounded-xl bg-[#F9FAFB] border border-[#EAECF0]">
            <div className="text-[#667085]">Regenerasi Terakhir</div>
            <div className="font-semibold text-[#101828] mt-1">
              {fmtTime(data?.lastRegeneratedAt)} ({data?.regenerationStatus || 'idle'})
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-[#667085]">File terkait:</span>
          {[
            { label: '/sitemap-pages.xml', href: '/sitemap-pages.xml' },
            { label: '/sitemap-posts-1.xml', href: '/sitemap-posts-1.xml' },
            { label: '/sitemap-authors.xml', href: '/sitemap-authors.xml' },
            { label: '/sitemap-legal.xml', href: '/sitemap-legal.xml' },
            { label: '/robots.txt', href: '/robots.txt' },
            { label: '/peta-situs', href: '/peta-situs' },
          ].map((item) => (
            <a
              key={item.href}
              href={item.href}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F2F4F7] hover:bg-[#EAECF0] font-mono text-[#344054]"
            >
              {item.label}
              <ExternalLink className="w-3 h-3" />
            </a>
          ))}
        </div>
      </div>

      {/* 3. Status di Google */}
      <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <Globe className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[#101828]">Status di Google</h2>
              <p className="text-xs text-[#667085]">
                Kirim URL sitemap index saat setup awal atau pantau pembacaan oleh Googlebot.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() =>
                void runAction('refresh', '/api/admin/seo/gsc/refresh', 'Status pemrosesan Google berhasil diperbarui.')
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-[#101828] text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busyAction === 'refresh' ? 'animate-spin' : ''}`} />
              Refresh Status
            </button>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() =>
                void runAction('submit', '/api/admin/seo/gsc/submit', 'Sitemap berhasil dikirim ke Google Search Console.')
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              {busyAction === 'submit' ? 'Mengirim...' : 'Kirim ke Google'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
          <div className="p-3.5 rounded-xl bg-[#F9FAFB] border border-[#EAECF0]">
            <div className="text-[#667085]">Status Kirim</div>
            <div className="font-bold text-[#101828] mt-1">{data?.submittedState || 'Belum dikirim'}</div>
          </div>
          <div className="p-3.5 rounded-xl bg-[#F9FAFB] border border-[#EAECF0]">
            <div className="text-[#667085]">Waktu Submit</div>
            <div className="font-semibold text-[#101828] mt-1">
              {fmtTime(data?.googleStatus?.lastSubmitted || data?.lastSubmittedAt)}
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-[#F9FAFB] border border-[#EAECF0]">
            <div className="text-[#667085]">Terakhir Dibaca Google</div>
            <div className="font-semibold text-[#101828] mt-1">
              {fmtTime(data?.googleStatus?.lastDownloaded)}
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-[#F9FAFB] border border-[#EAECF0]">
            <div className="text-[#667085]">Error / Peringatan</div>
            <div className="font-semibold text-[#101828] mt-1">
              {data?.googleStatus
                ? `${data.googleStatus.errors || '0'} error • ${data.googleStatus.warnings || '0'} warning${
                    data.googleStatus.isPending ? ' • Dalam antrean Google' : ''
                  }`
                : '-'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
