import React, { useState, useEffect, useCallback } from 'react';
import {
  Bot,
  KeyRound,
  Eye,
  EyeOff,
  Copy,
  Check,
  RefreshCw,
  Trash2,
  Save,
  ShieldCheck,
  Terminal,
  Clock,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';

interface DagangBotConfig {
  blogApiToken: string;
  blogTokenCreatedAt?: string;
  blogTokenLastUsedAt?: string;
  dagangBotApiKey: string;
  dagangBotEndpointUrl?: string;
  defaultAuthorName: string;
  defaultStatus: 'draft' | 'published';
  autoPublishAllowed: boolean;
  updatedAt?: string;
}

interface DagangBotRequestLog {
  id: string;
  timestamp: string;
  source: string;
  statusCode: number;
  success: boolean;
  articleId?: string;
  articleTitle?: string;
  articleStatus?: string;
  message: string;
}

interface AdminDagangBotPanelProps {
  token: string;
  onNotify?: (msg: string) => void;
}

const DEFAULT_CONFIG: DagangBotConfig = {
  blogApiToken: '',
  dagangBotApiKey: '',
  dagangBotEndpointUrl: '',
  defaultAuthorName: 'Dagang Bot',
  defaultStatus: 'draft',
  autoPublishAllowed: false,
};

export const AdminDagangBotPanel: React.FC<AdminDagangBotPanelProps> = ({ token, onNotify }) => {
  const [config, setConfig] = useState<DagangBotConfig>(DEFAULT_CONFIG);
  const [logs, setLogs] = useState<DagangBotRequestLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [error, setError] = useState('');

  const [showDagangKey, setShowDagangKey] = useState(false);
  const [showBlogToken, setShowBlogToken] = useState(false);
  const [copiedField, setCopiedField] = useState<'dagang' | 'blog' | 'curl' | null>(null);

  const loadIntegration = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/admin/integrations/dagangbot', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || 'Gagal memuat konfigurasi Dagang Bot');
      }
      setConfig({ ...DEFAULT_CONFIG, ...(json.data?.config || {}) });
      setLogs(Array.isArray(json.data?.logs) ? json.data.logs : []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data Dagang Bot');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadIntegration();
  }, [loadIntegration]);

  const handleCopy = async (value: string, field: 'dagang' | 'blog' | 'curl') => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 2000);
      onNotify?.('Disalin ke clipboard.');
    } catch {
      onNotify?.('Gagal menyalin ke clipboard.');
    }
  };

  const handleSaveConfig = async (e?: React.FormEvent, override?: Partial<DagangBotConfig>) => {
    e?.preventDefault();
    setSaving(true);
    setError('');
    const next = { ...config, ...(override || {}) };
    try {
      const res = await fetch('/api/admin/integrations/dagangbot', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          dagangBotApiKey: next.dagangBotApiKey,
          dagangBotEndpointUrl: next.dagangBotEndpointUrl || '',
          defaultAuthorName: next.defaultAuthorName,
          defaultStatus: next.defaultStatus,
          autoPublishAllowed: next.autoPublishAllowed,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan konfigurasi');
      setConfig({ ...DEFAULT_CONFIG, ...json.data });
      onNotify?.('Konfigurasi Dagang Bot berhasil disimpan.');
      void loadIntegration();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan konfigurasi');
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateToken = async () => {
    if (
      config.blogApiToken &&
      !window.confirm('Generate token baru akan menonaktifkan token lama. Lanjutkan?')
    ) {
      return;
    }
    setGenerating(true);
    setError('');
    try {
      const res = await fetch('/api/admin/integrations/dagangbot/token/generate', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Gagal membuat token baru');
      setConfig({ ...DEFAULT_CONFIG, ...json.data });
      setShowBlogToken(true);
      onNotify?.('Token API Blog berhasil dibuat.');
      void loadIntegration();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal membuat token baru');
    } finally {
      setGenerating(false);
    }
  };

  const handleRevokeToken = async () => {
    if (!config.blogApiToken) return;
    if (!window.confirm('Cabut (revoke) Token API Blog ini? Dagang Bot tidak akan bisa kirim artikel sebelum dibuat token baru.')) {
      return;
    }
    setRevoking(true);
    setError('');
    try {
      const res = await fetch('/api/admin/integrations/dagangbot/token', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Gagal mencabut token');
      setConfig({ ...DEFAULT_CONFIG, ...json.data });
      onNotify?.('Token API Blog berhasil dicabut.');
      void loadIntegration();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal mencabut token');
    } finally {
      setRevoking(false);
    }
  };

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://www.sardeka.my.id';
  const curlSnippet = `curl -X POST "${origin}/api/integrations/dagangbot/articles" \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer ${config.blogApiToken || 'TOKEN_BLOG_ANDA'}" \\
  -d '{
    "title": "Judul Artikel Otomatis",
    "summary": "Ringkasan singkat artikel.",
    "content": "<p>Isi artikel lengkap dalam HTML atau teks.</p>",
    "category": "Business Growth",
    "tags": ["DagangBot", "Otomasi"],
    "status": "${config.autoPublishAllowed ? config.defaultStatus : 'draft'}"
  }'`;

  const formatDate = (iso?: string) => {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  if (loading && !config.updatedAt && !config.blogApiToken && !config.dagangBotApiKey) {
    return (
      <div className="bg-white rounded-2xl border border-[#EAECF0] p-8 text-center text-sm text-[#667085]">
        Memuat pengaturan integrasi Dagang Bot...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Card 1: API Key Akun Dagang Bot */}
      <form
        onSubmit={(e) => void handleSaveConfig(e)}
        className="bg-white rounded-2xl border border-[#EAECF0] p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#0044ff] flex items-center justify-center shrink-0">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#101828]">API Key Akun Dagang Bot</h2>
              <p className="text-xs text-[#667085] mt-0.5">
                Simpan dan pantau API Key dari dashboard Dagang Bot agar tim admin mudah melihat, menyalin, atau memperbarui token untuk generasi artikel.
              </p>
            </div>
          </div>
          <span
            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
              config.dagangBotApiKey
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-slate-50 text-slate-600 border-slate-200'
            }`}
          >
            {config.dagangBotApiKey ? 'Tersimpan' : 'Belum Diisi'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[#344054]">
              API Key / Token Dagang Bot
            </label>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <input
                  type={showDagangKey ? 'text' : 'password'}
                  value={config.dagangBotApiKey}
                  onChange={(e) => setConfig((prev) => ({ ...prev, dagangBotApiKey: e.target.value }))}
                  placeholder="Tempel API Key dari dashboard Dagang Bot..."
                  className="w-full min-h-[42px] pl-3.5 pr-10 py-2 text-sm font-mono bg-[#F9FAFB] border border-[#EAECF0] focus:border-[#0044ff] focus:bg-white rounded-xl outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowDagangKey((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#667085] hover:text-[#101828] cursor-pointer"
                  title={showDagangKey ? 'Sembunyikan' : 'Tampilkan'}
                >
                  {showDagangKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <button
                type="button"
                disabled={!config.dagangBotApiKey}
                onClick={() => void handleCopy(config.dagangBotApiKey, 'dagang')}
                className="min-h-[42px] px-3 rounded-xl border border-[#EAECF0] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#344054] inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
              >
                {copiedField === 'dagang' ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                <span className="hidden sm:inline">Copy</span>
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[#344054]">
              URL Endpoint API Dagang Bot (Opsional)
            </label>
            <input
              type="url"
              value={config.dagangBotEndpointUrl || ''}
              onChange={(e) =>
                setConfig((prev) => ({ ...prev, dagangBotEndpointUrl: e.target.value }))
              }
              placeholder="https://api.dagangbot.com/..."
              className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-[#F9FAFB] border border-[#EAECF0] focus:border-[#0044ff] focus:bg-white rounded-xl outline-none"
            />
          </div>
        </div>

        {/* Default Inbound Article Settings */}
        <div className="pt-4 border-t border-[#EAECF0] grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[#344054]">
              Nama Penulis Default (Artikel Bot)
            </label>
            <input
              type="text"
              value={config.defaultAuthorName}
              onChange={(e) =>
                setConfig((prev) => ({ ...prev, defaultAuthorName: e.target.value }))
              }
              placeholder="Dagang Bot"
              className="w-full min-h-[40px] px-3 py-2 text-sm bg-[#F9FAFB] border border-[#EAECF0] focus:border-[#0044ff] focus:bg-white rounded-xl outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[#344054]">
              Status Default Artikel Masuk
            </label>
            <select
              value={config.autoPublishAllowed ? config.defaultStatus : 'draft'}
              disabled={!config.autoPublishAllowed}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  defaultStatus: e.target.value === 'published' ? 'published' : 'draft',
                }))
              }
              className="w-full min-h-[40px] px-3 py-2 text-sm bg-[#F9FAFB] border border-[#EAECF0] rounded-xl outline-none disabled:opacity-60"
            >
              <option value="draft">Draf (Review dulu)</option>
              <option value="published">Langsung Terbit (Published)</option>
            </select>
          </div>

          <label className="flex items-center gap-2.5 min-h-[40px] px-3 py-2 rounded-xl border border-[#EAECF0] bg-[#F9FAFB] cursor-pointer text-xs font-semibold text-[#344054]">
            <input
              type="checkbox"
              checked={config.autoPublishAllowed}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  autoPublishAllowed: e.target.checked,
                  defaultStatus: e.target.checked ? prev.defaultStatus : 'draft',
                }))
              }
              className="rounded border-slate-300 text-[#0044ff]"
            />
            <span>Izinkan Auto-Publish</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <div className="text-[11px] text-[#667085]">
            Terakhir diperbarui: <span className="font-medium text-[#344054]">{formatDate(config.updatedAt)}</span>
          </div>
          <div className="flex items-center gap-2">
            {config.dagangBotApiKey && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveConfig(undefined, { dagangBotApiKey: '' })}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-xs font-semibold text-rose-700 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Hapus API Key
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0C111D] hover:bg-[#1D2939] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
            </button>
          </div>
        </div>
      </form>

      {/* Card 2: Token API Blog untuk Dagang Bot (Inbound) */}
      <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#101828]">
                Token API Artikel Otomatis (Untuk Dagang Bot)
              </h2>
              <p className="text-xs text-[#667085] mt-0.5">
                Token rahasia blog ini agar Dagang Bot dapat mengirim dan menerbitkan artikel otomatis ke endpoint{' '}
                <code className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 font-mono">
                  POST /api/integrations/dagangbot/articles
                </code>
                .
              </p>
            </div>
          </div>
          <span
            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
              config.blogApiToken
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-amber-50 text-amber-700 border-amber-200'
            }`}
          >
            {config.blogApiToken ? 'Token Aktif' : 'Belum Ada Token'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[240px]">
            <input
              type={showBlogToken ? 'text' : 'password'}
              readOnly
              value={config.blogApiToken}
              placeholder="Klik 'Generate Token Baru' untuk membuat token akses..."
              className="w-full min-h-[42px] pl-3.5 pr-10 py-2 text-sm font-mono bg-[#F9FAFB] border border-[#EAECF0] rounded-xl text-[#101828] outline-none"
            />
            {config.blogApiToken && (
              <button
                type="button"
                onClick={() => setShowBlogToken((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#667085] hover:text-[#101828] cursor-pointer"
                title={showBlogToken ? 'Sembunyikan Token' : 'Lihat Token'}
              >
                {showBlogToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            )}
          </div>

          <button
            type="button"
            disabled={!config.blogApiToken}
            onClick={() => void handleCopy(config.blogApiToken, 'blog')}
            className="min-h-[42px] px-3.5 rounded-xl border border-[#EAECF0] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#344054] inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
          >
            {copiedField === 'blog' ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
            Copy
          </button>

          <button
            type="button"
            disabled={generating}
            onClick={() => void handleGenerateToken()}
            className="min-h-[42px] px-4 rounded-xl bg-[#0044ff] hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${generating ? 'animate-spin' : ''}`} />
            {config.blogApiToken ? 'Regenerate Token' : 'Generate Token Baru'}
          </button>

          {config.blogApiToken && (
            <button
              type="button"
              disabled={revoking}
              onClick={() => void handleRevokeToken()}
              className="min-h-[42px] px-3.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-xs font-semibold text-rose-700 inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              Revoke
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-6 text-xs text-[#667085]">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-slate-400" />
            Dibuat: <strong className="text-[#101828]">{formatDate(config.blogTokenCreatedAt)}</strong>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-slate-400" />
            Terakhir dipakai: <strong className="text-[#101828]">{formatDate(config.blogTokenLastUsedAt)}</strong>
          </span>
        </div>

        {/* Contoh cURL / Payload */}
        <div className="rounded-xl border border-[#EAECF0] bg-[#0C111D] text-slate-100 p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300">
              <Terminal className="w-4 h-4 text-emerald-400" />
              Contoh Request API untuk Dagang Bot
            </span>
            <button
              type="button"
              onClick={() => void handleCopy(curlSnippet, 'curl')}
              className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
            >
              {copiedField === 'curl' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              Copy Snippet
            </button>
          </div>
          <pre className="text-[11px] font-mono text-slate-300 overflow-x-auto leading-relaxed">
            {curlSnippet}
          </pre>
        </div>
      </div>

      {/* Card 3: Log Request Ringkas */}
      <div className="bg-white rounded-2xl border border-[#EAECF0] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#EAECF0] flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#101828]">Log Request & Aktivitas Integrasi</h3>
            <p className="text-xs text-[#667085]">30 aktivitas terakhir dari token dan API artikel otomatis.</p>
          </div>
          <button
            type="button"
            onClick={() => void loadIntegration()}
            className="min-h-[36px] px-3 py-1.5 rounded-xl border border-[#EAECF0] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#344054] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh Log
          </button>
        </div>

        {logs.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#667085]">
            Belum ada aktivitas integrasi Dagang Bot yang tercatat.
          </div>
        ) : (
          <div className="divide-y divide-[#EAECF0]">
            {logs.map((log) => (
              <div
                key={log.id}
                className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  {log.success ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <p className="font-semibold text-[#101828] break-words">{log.message}</p>
                    <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[11px] text-[#667085]">
                      <span className="font-mono">HTTP {log.statusCode}</span>
                      <span>•</span>
                      <span>{log.source}</span>
                      {log.articleStatus && (
                        <>
                          <span>•</span>
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                            {log.articleStatus}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
                <span className="text-[11px] text-[#667085] shrink-0">{formatDate(log.timestamp)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
