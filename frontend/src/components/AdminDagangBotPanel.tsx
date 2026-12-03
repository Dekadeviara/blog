import React, { useState, useEffect, useCallback, useMemo } from 'react';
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
  Globe,
  ListChecks,
  Sparkles,
  Upload,
  CalendarClock,
  History,
  Settings,
  Plus,
  ArrowRight,
} from 'lucide-react';

type StudioTab =
  | 'site'
  | 'keywords'
  | 'prompt'
  | 'upload'
  | 'queue'
  | 'history'
  | 'settings';

interface DagangBotSiteProfile {
  siteName: string;
  siteUrl: string;
  niche: string;
  targetAudience: string;
  toneOfVoice: string;
  language: string;
  callToAction: string;
}

interface DagangBotKeywordItem {
  id: string;
  keyword: string;
  title?: string;
  category?: string;
  status: 'pending' | 'queued' | 'done';
}

interface DagangBotConfig {
  blogApiToken: string;
  blogTokenCreatedAt?: string;
  blogTokenLastUsedAt?: string;
  dagangBotApiKey: string;
  dagangBotEndpointUrl?: string;
  defaultAuthorName: string;
  defaultStatus: 'draft' | 'published';
  autoPublishAllowed: boolean;
  siteProfile: DagangBotSiteProfile;
  keywords: DagangBotKeywordItem[];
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

interface ParsedImportArticle {
  title: string;
  slug?: string;
  summary?: string;
  content: string;
  category?: string;
  tags?: string[];
  coverImage?: string;
  focusKeyphrase?: string;
  metaTitle?: string;
  metaDescription?: string;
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
  siteProfile: {
    siteName: 'Sardeka',
    siteUrl: 'https://www.sardeka.my.id',
    niche: 'Bisnis, Teknologi, dan Otomasi UMKM',
    targetAudience: 'Pemilik usaha, kreator, dan tim digital',
    toneOfVoice: 'Profesional, informatif, dan mudah dipahami',
    language: 'Bahasa Indonesia',
    callToAction: '',
  },
  keywords: [],
};

const TABS: { id: StudioTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'site', label: '1. Data Website', icon: Globe },
  { id: 'keywords', label: '2. Kata Kunci', icon: ListChecks },
  { id: 'prompt', label: '3. Prompt Artikel', icon: Sparkles },
  { id: 'upload', label: '4. Upload JSON', icon: Upload },
  { id: 'queue', label: '5. Antrean Otomatis', icon: CalendarClock },
  { id: 'history', label: '6. Riwayat Import', icon: History },
  { id: 'settings', label: '7. Pengaturan', icon: Settings },
];

export const AdminDagangBotPanel: React.FC<AdminDagangBotPanelProps> = ({ token, onNotify }) => {
  const [activeTab, setActiveTab] = useState<StudioTab>('site');
  const [config, setConfig] = useState<DagangBotConfig>(DEFAULT_CONFIG);
  const [logs, setLogs] = useState<DagangBotRequestLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');

  const [showDagangKey, setShowDagangKey] = useState(false);
  const [showBlogToken, setShowBlogToken] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  // Tab 2: Keyword input
  const [bulkKeywordsInput, setBulkKeywordsInput] = useState('');
  const [keywordCategory, setKeywordCategory] = useState('Business Growth');

  // Tab 4 & 5: JSON Upload + Queue
  const [rawJsonInput, setRawJsonInput] = useState('');
  const [importMode, setImportMode] = useState<'draft' | 'published' | 'scheduled'>('draft');
  const [queueStartAt, setQueueStartAt] = useState(() => {
    const d = new Date(Date.now() + 2 * 60 * 60 * 1000 + 7 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 16);
  });
  const [queueIntervalHours, setQueueIntervalHours] = useState(24);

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
      const incoming = json.data?.config || {};
      setConfig({
        ...DEFAULT_CONFIG,
        ...incoming,
        siteProfile: { ...DEFAULT_CONFIG.siteProfile, ...(incoming.siteProfile || {}) },
        keywords: Array.isArray(incoming.keywords) ? incoming.keywords : [],
      });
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

  const handleCopy = async (value: string, field: string) => {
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

  const persistConfig = async (patch: Partial<DagangBotConfig>, successMsg = 'Tersimpan.') => {
    setSaving(true);
    setError('');
    const next = { ...config, ...patch };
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
          siteProfile: next.siteProfile,
          keywords: next.keywords,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan konfigurasi');
      setConfig({
        ...DEFAULT_CONFIG,
        ...json.data,
        siteProfile: { ...DEFAULT_CONFIG.siteProfile, ...(json.data?.siteProfile || {}) },
        keywords: Array.isArray(json.data?.keywords) ? json.data.keywords : [],
      });
      onNotify?.(successMsg);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan konfigurasi');
    } finally {
      setSaving(false);
    }
  };

  const handleAddKeywords = () => {
    const lines = bulkKeywordsInput
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const existingSet = new Set(config.keywords.map((k) => k.keyword.toLowerCase()));
    const newItems: DagangBotKeywordItem[] = lines
      .filter((kw) => !existingSet.has(kw.toLowerCase()))
      .map((kw, idx) => ({
        id: `kw_${Date.now()}_${idx}`,
        keyword: kw,
        title: '',
        category: keywordCategory.trim() || 'Business Growth',
        status: 'pending',
      }));

    if (newItems.length === 0) {
      onNotify?.('Semua kata kunci tersebut sudah ada di daftar.');
      return;
    }

    const updated = [...config.keywords, ...newItems];
    setBulkKeywordsInput('');
    void persistConfig({ keywords: updated }, `${newItems.length} kata kunci ditambahkan.`);
  };

  const handleRemoveKeyword = (id: string) => {
    const updated = config.keywords.filter((k) => k.id !== id);
    void persistConfig({ keywords: updated }, 'Kata kunci dihapus.');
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
      setConfig((prev) => ({ ...prev, ...json.data }));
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
    if (
      !window.confirm(
        'Cabut (revoke) Token API Blog ini? Dagang Bot tidak akan bisa kirim artikel sebelum dibuat token baru.'
      )
    ) {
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
      setConfig((prev) => ({ ...prev, ...json.data }));
      onNotify?.('Token API Blog berhasil dicabut.');
      void loadIntegration();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal mencabut token');
    } finally {
      setRevoking(false);
    }
  };

  const generatedPrompt = useMemo(() => {
    const p = config.siteProfile;
    const activeKws = config.keywords.filter((k) => k.status !== 'done').slice(0, 15);
    const kwLines =
      activeKws.length > 0
        ? activeKws
            .map(
              (k, i) =>
                `${i + 1}. Keyword: "${k.keyword}" | Kategori: "${k.category || 'Business Growth'}"${
                  k.title ? ` | Saran Judul: "${k.title}"` : ''
                }`
            )
            .join('\n')
        : '1. Keyword: "contoh kata kunci seo" | Kategori: "Business Growth"';

    return `Buatkan artikel SEO berbahasa ${p.language || 'Bahasa Indonesia'} untuk website "${
      p.siteName || 'Sardeka'
    }" (${p.siteUrl || 'https://www.sardeka.my.id'}).
- Niche/Topik: ${p.niche || 'Bisnis & Teknologi'}
- Target Audiens: ${p.targetAudience || 'Pembaca umum & pelaku usaha'}
- Gaya Bahasa: ${p.toneOfVoice || 'Profesional & mudah dipahami'}
${p.callToAction ? `- CTA Penutup: ${p.callToAction}\n` : ''}
Daftar Kata Kunci Target:
${kwLines}

Kembalikan HANYA JSON Array yang valid (tanpa teks pembuka/penutup) dengan format persis seperti ini agar bisa langsung di-upload ke menu "4. Upload JSON":
[
  {
    "title": "Judul artikel SEO yang menarik",
    "summary": "Ringkasan 1-2 kalimat untuk preview beranda",
    "content": "<h2>Subjudul</h2><p>Isi artikel lengkap terstruktur dengan H2, H3, dan paragraf rapi...</p>",
    "category": "Business Growth",
    "tags": ["Tag1", "Tag2", "Tag3"],
    "focusKeyphrase": "kata kunci utama",
    "metaTitle": "Meta Title SEO (maks 60 karakter)",
    "metaDescription": "Meta Description SEO (maks 155 karakter)"
  }
]`;
  }, [config.siteProfile, config.keywords]);

  const parsedJsonPreview = useMemo<{ items: ParsedImportArticle[]; parseError: string }>(() => {
    const trimmed = rawJsonInput.trim();
    if (!trimmed) return { items: [], parseError: '' };
    try {
      const cleaned = trimmed
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/```$/i, '')
        .trim();
      const parsed = JSON.parse(cleaned);
      const arr = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.articles)
          ? parsed.articles
          : [parsed];
      const valid = arr.filter(
        (item: unknown): item is ParsedImportArticle =>
          Boolean(item && typeof item === 'object' && 'title' in item && 'content' in item)
      );
      if (valid.length === 0) {
        return {
          items: [],
          parseError: 'JSON terbaca, tapi tidak ada item yang memiliki field "title" dan "content".',
        };
      }
      return { items: valid, parseError: '' };
    } catch (e: unknown) {
      return {
        items: [],
        parseError: e instanceof Error ? `Format JSON belum valid: ${e.message}` : 'JSON tidak valid',
      };
    }
  }, [rawJsonInput]);

  const handleImportSubmit = async (modeOverride?: 'draft' | 'published' | 'scheduled') => {
    if (parsedJsonPreview.items.length === 0) return;
    const chosenMode = modeOverride || importMode;
    setImporting(true);
    setError('');
    try {
      let startISO = '';
      if (chosenMode === 'scheduled' && queueStartAt) {
        const parsed = new Date(`${queueStartAt}:00+07:00`);
        if (!Number.isNaN(parsed.getTime())) {
          startISO = parsed.toISOString();
        }
      }
      const res = await fetch('/api/admin/integrations/dagangbot/import', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          articles: parsedJsonPreview.items,
          mode: chosenMode,
          startAt: startISO,
          intervalHours: queueIntervalHours,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Gagal mengimpor artikel');
      setRawJsonInput('');
      onNotify?.(`${json.count || parsedJsonPreview.items.length} artikel berhasil diimpor (${chosenMode}).`);
      setActiveTab('history');
      void loadIntegration();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal mengimpor artikel');
    } finally {
      setImporting(false);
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
        Memuat Dagang Bot Studio...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Pill Navigation Bar (clean & compact) */}
      <div className="flex flex-wrap items-center gap-2 pb-1">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                active
                  ? 'bg-[#0044ff] text-white border-[#0044ff] shadow-xs'
                  : 'bg-white text-[#344054] border-[#EAECF0] hover:bg-[#F9FAFB]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
              {t.id === 'keywords' && config.keywords.length > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                    active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {config.keywords.length}
                </span>
              )}
              {t.id === 'upload' && parsedJsonPreview.items.length > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                    active ? 'bg-white/20 text-white' : 'bg-blue-50 text-[#0044ff]'
                  }`}
                >
                  {parsedJsonPreview.items.length}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {error && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* TAB 1: DATA WEBSITE */}
      {activeTab === 'site' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void persistConfig(
              { siteProfile: config.siteProfile },
              'Data Website berhasil disimpan.'
            );
          }}
          className="bg-white rounded-2xl border border-[#EAECF0] p-5 sm:p-6 space-y-4"
        >
          <div>
            <h2 className="text-base font-bold text-[#101828]">1. Data Website</h2>
            <p className="text-xs text-[#667085] mt-0.5">
              Konteks dasar website ini akan otomatis dimasukkan saat menyusun Prompt Artikel di langkah 3.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#344054]">Nama Website / Brand</label>
              <input
                type="text"
                value={config.siteProfile.siteName}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    siteProfile: { ...prev.siteProfile, siteName: e.target.value },
                  }))
                }
                className="w-full min-h-[40px] px-3.5 py-2 text-sm bg-[#F9FAFB] border border-[#EAECF0] focus:border-[#0044ff] focus:bg-white rounded-xl outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#344054]">URL Website</label>
              <input
                type="url"
                value={config.siteProfile.siteUrl}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    siteProfile: { ...prev.siteProfile, siteUrl: e.target.value },
                  }))
                }
                className="w-full min-h-[40px] px-3.5 py-2 text-sm bg-[#F9FAFB] border border-[#EAECF0] focus:border-[#0044ff] focus:bg-white rounded-xl outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#344054]">Niche / Topik Utama</label>
              <input
                type="text"
                value={config.siteProfile.niche}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    siteProfile: { ...prev.siteProfile, niche: e.target.value },
                  }))
                }
                placeholder="Mis. Bisnis, SaaS, Digital Marketing"
                className="w-full min-h-[40px] px-3.5 py-2 text-sm bg-[#F9FAFB] border border-[#EAECF0] focus:border-[#0044ff] focus:bg-white rounded-xl outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#344054]">Target Pembaca</label>
              <input
                type="text"
                value={config.siteProfile.targetAudience}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    siteProfile: { ...prev.siteProfile, targetAudience: e.target.value },
                  }))
                }
                placeholder="Mis. Pemilik UMKM, developer, marketer"
                className="w-full min-h-[40px] px-3.5 py-2 text-sm bg-[#F9FAFB] border border-[#EAECF0] focus:border-[#0044ff] focus:bg-white rounded-xl outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#344054]">Gaya Bahasa</label>
              <input
                type="text"
                value={config.siteProfile.toneOfVoice}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    siteProfile: { ...prev.siteProfile, toneOfVoice: e.target.value },
                  }))
                }
                className="w-full min-h-[40px] px-3.5 py-2 text-sm bg-[#F9FAFB] border border-[#EAECF0] focus:border-[#0044ff] focus:bg-white rounded-xl outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#344054]">Bahasa</label>
              <input
                type="text"
                value={config.siteProfile.language}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    siteProfile: { ...prev.siteProfile, language: e.target.value },
                  }))
                }
                className="w-full min-h-[40px] px-3.5 py-2 text-sm bg-[#F9FAFB] border border-[#EAECF0] focus:border-[#0044ff] focus:bg-white rounded-xl outline-none"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[#344054]">
              Catatan / Call-to-Action Penutup (Opsional)
            </label>
            <input
              type="text"
              value={config.siteProfile.callToAction}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  siteProfile: { ...prev.siteProfile, callToAction: e.target.value },
                }))
              }
              placeholder="Mis. Ajak pembaca mencoba Dagang Bot di akhir artikel..."
              className="w-full min-h-[40px] px-3.5 py-2 text-sm bg-[#F9FAFB] border border-[#EAECF0] focus:border-[#0044ff] focus:bg-white rounded-xl outline-none"
            />
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={() => setActiveTab('keywords')}
              className="text-xs font-semibold text-[#0044ff] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              Lanjut ke 2. Kata Kunci <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0C111D] hover:bg-[#1D2939] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Menyimpan...' : 'Simpan Data Website'}
            </button>
          </div>
        </form>
      )}

      {/* TAB 2: KATA KUNCI */}
      {activeTab === 'keywords' && (
        <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 sm:p-6 space-y-5">
          <div>
            <h2 className="text-base font-bold text-[#101828]">2. Kata Kunci Target</h2>
            <p className="text-xs text-[#667085] mt-0.5">
              Masukkan daftar kata kunci SEO (1 kata kunci per baris). Daftar ini langsung dipakai di Prompt Artikel.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_220px] gap-4 items-start">
            <textarea
              rows={4}
              value={bulkKeywordsInput}
              onChange={(e) => setBulkKeywordsInput(e.target.value)}
              placeholder={"cara jualan otomatis di whatsapp\ntips optimasi seo blog 2026\nstrategi konten umkm"}
              className="w-full p-3.5 text-sm bg-[#F9FAFB] border border-[#EAECF0] focus:border-[#0044ff] focus:bg-white rounded-xl outline-none"
            />
            <div className="space-y-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#344054]">Kategori Default</label>
                <input
                  type="text"
                  value={keywordCategory}
                  onChange={(e) => setKeywordCategory(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 text-sm bg-[#F9FAFB] border border-[#EAECF0] focus:border-[#0044ff] focus:bg-white rounded-xl outline-none"
                />
              </div>
              <button
                type="button"
                disabled={saving || !bulkKeywordsInput.trim()}
                onClick={handleAddKeywords}
                className="w-full min-h-[40px] px-4 py-2 rounded-xl bg-[#0044ff] hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Tambah Kata Kunci
              </button>
            </div>
          </div>

          <div className="border-t border-[#EAECF0] pt-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#101828]">
                Daftar Kata Kunci ({config.keywords.length})
              </span>
              {config.keywords.length > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveTab('prompt')}
                  className="text-xs font-semibold text-[#0044ff] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  Susun Prompt Artikel <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            {config.keywords.length === 0 ? (
              <p className="text-xs text-[#667085] py-4 text-center">
                Belum ada kata kunci tersimpan.
              </p>
            ) : (
              <div className="divide-y divide-[#EAECF0] border border-[#EAECF0] rounded-xl overflow-hidden">
                {config.keywords.map((kw) => (
                  <div
                    key={kw.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs bg-white"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-[#101828]">{kw.keyword}</span>
                      {kw.category && (
                        <span className="ml-2 px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px]">
                          {kw.category}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveKeyword(kw.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                      title="Hapus"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: PROMPT ARTIKEL */}
      {activeTab === 'prompt' && (
        <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#101828]">3. Prompt Artikel Siap Pakai</h2>
              <p className="text-xs text-[#667085] mt-0.5">
                Prompt ini otomatis dirakit dari Data Website + Kata Kunci. Salin untuk dijalankan di Dagang Bot atau AI pilihanmu, lalu tempel hasil JSON-nya di tab <strong>4. Upload JSON</strong>.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleCopy(generatedPrompt, 'prompt')}
              className="min-h-[38px] px-3.5 py-2 rounded-xl bg-[#0044ff] hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {copiedField === 'prompt' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copiedField === 'prompt' ? 'Prompt Tersalin' : 'Copy Prompt'}
            </button>
          </div>

          <pre className="p-4 rounded-xl bg-[#0C111D] text-slate-200 text-xs font-mono whitespace-pre-wrap leading-relaxed overflow-x-auto">
            {generatedPrompt}
          </pre>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setActiveTab('upload')}
              className="text-xs font-semibold text-[#0044ff] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              Sudah punya hasil JSON? Lanjut ke 4. Upload JSON <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* TAB 4: UPLOAD JSON */}
      {activeTab === 'upload' && (
        <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#101828]">4. Upload / Paste JSON Artikel</h2>
              <p className="text-xs text-[#667085] mt-0.5">
                Tempel JSON hasil AI atau pilih file <code>.json</code> untuk pratinjau dan impor sekaligus ke blog.
              </p>
            </div>
            <label className="min-h-[38px] px-3.5 py-2 rounded-xl border border-[#EAECF0] bg-[#F9FAFB] hover:bg-slate-100 text-xs font-semibold text-[#344054] inline-flex items-center gap-1.5 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>Pilih File .json</span>
              <input
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = () => {
                    if (typeof reader.result === 'string') setRawJsonInput(reader.result);
                  };
                  reader.readAsText(file);
                  e.target.value = '';
                }}
              />
            </label>
          </div>

          <textarea
            rows={8}
            value={rawJsonInput}
            onChange={(e) => setRawJsonInput(e.target.value)}
            placeholder='[{"title": "Judul Artikel", "content": "<p>Isi artikel...</p>", "category": "Business Growth"}]'
            className="w-full p-3.5 text-xs font-mono bg-[#F9FAFB] border border-[#EAECF0] focus:border-[#0044ff] focus:bg-white rounded-xl outline-none"
          />

          {parsedJsonPreview.parseError && (
            <p className="text-xs text-rose-600">{parsedJsonPreview.parseError}</p>
          )}

          {parsedJsonPreview.items.length > 0 && (
            <div className="space-y-3 border-t border-[#EAECF0] pt-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs font-bold text-[#101828]">
                  Pratinjau Siap Impor ({parsedJsonPreview.items.length} artikel)
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={importMode}
                    onChange={(e) =>
                      setImportMode(e.target.value as 'draft' | 'published' | 'scheduled')
                    }
                    className="min-h-[38px] px-3 py-1.5 text-xs border border-[#EAECF0] rounded-xl bg-white"
                  >
                    <option value="draft">Simpan sebagai Draf</option>
                    <option value="published">Langsung Terbitkan</option>
                    <option value="scheduled">Kirim ke Antrean Terjadwal</option>
                  </select>
                  {importMode === 'scheduled' ? (
                    <button
                      type="button"
                      onClick={() => setActiveTab('queue')}
                      className="min-h-[38px] px-4 py-2 rounded-xl bg-[#0044ff] hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      Atur Jadwal di 5. Antrean Otomatis <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={importing}
                      onClick={() => void handleImportSubmit(importMode)}
                      className="min-h-[38px] px-4 py-2 rounded-xl bg-[#0044ff] hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      {importing ? 'Mengimpor...' : `Impor ${parsedJsonPreview.items.length} Artikel`}
                    </button>
                  )}
                </div>
              </div>

              <div className="divide-y divide-[#EAECF0] border border-[#EAECF0] rounded-xl overflow-hidden">
                {parsedJsonPreview.items.map((art, i) => (
                  <div key={i} className="px-4 py-2.5 text-xs flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-[#101828] truncate">{art.title}</p>
                      <p className="text-[11px] text-[#667085] truncate">
                        Kategori: {art.category || 'Business Growth'}
                        {art.focusKeyphrase ? ` • Keyphrase: ${art.focusKeyphrase}` : ''}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: ANTREAN OTOMATIS */}
      {activeTab === 'queue' && (
        <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 sm:p-6 space-y-5">
          <div>
            <h2 className="text-base font-bold text-[#101828]">5. Antrean Publikasi Otomatis</h2>
            <p className="text-xs text-[#667085] mt-0.5">
              Jadwalkan artikel dari <strong>4. Upload JSON</strong> agar terbit bertahap otomatis (misal 1 artikel per hari) memakai scheduler server.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#344054]">
                Mulai Tayang (WIB)
              </label>
              <input
                type="datetime-local"
                value={queueStartAt}
                onChange={(e) => setQueueStartAt(e.target.value)}
                className="w-full min-h-[40px] px-3.5 py-2 text-sm bg-[#F9FAFB] border border-[#EAECF0] rounded-xl outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#344054]">
                Interval Antar Artikel (Jam)
              </label>
              <input
                type="number"
                min={1}
                max={168}
                value={queueIntervalHours}
                onChange={(e) => setQueueIntervalHours(Math.max(1, Number(e.target.value) || 24))}
                className="w-full min-h-[40px] px-3.5 py-2 text-sm bg-[#F9FAFB] border border-[#EAECF0] rounded-xl outline-none"
              />
            </div>
          </div>

          {parsedJsonPreview.items.length === 0 ? (
            <div className="p-6 rounded-xl border border-dashed border-[#EAECF0] text-center space-y-2">
              <p className="text-xs text-[#667085]">
                Belum ada artikel JSON yang siap dijadwalkan.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('upload')}
                className="text-xs font-semibold text-[#0044ff] hover:underline cursor-pointer"
              >
                Isi JSON di 4. Upload JSON terlebih dahulu
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-xs font-semibold text-[#101828]">
                {parsedJsonPreview.items.length} artikel akan dijadwalkan setiap {queueIntervalHours} jam mulai{' '}
                {queueStartAt.replace('T', ' ')} WIB.
              </p>
              <button
                type="button"
                disabled={importing}
                onClick={() => void handleImportSubmit('scheduled')}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0044ff] hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                <CalendarClock className="w-4 h-4" />
                {importing ? 'Menjadwalkan...' : `Jadwalkan ${parsedJsonPreview.items.length} Artikel ke Antrean`}
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB 6: RIWAYAT IMPORT */}
      {activeTab === 'history' && (
        <div className="bg-white rounded-2xl border border-[#EAECF0] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#EAECF0] flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[#101828]">6. Riwayat Import & Aktivitas API</h3>
              <p className="text-xs text-[#667085]">
                30 aktivitas terakhir dari Upload JSON, Antrean Otomatis, dan API Dagang Bot.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadIntegration()}
              className="min-h-[36px] px-3 py-1.5 rounded-xl border border-[#EAECF0] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#344054] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>

          {logs.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#667085]">
              Belum ada aktivitas yang tercatat.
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
      )}

      {/* TAB 7: PENGATURAN (API KEY & TOKEN) */}
      {activeTab === 'settings' && (
        <div className="space-y-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void persistConfig(
                {
                  dagangBotApiKey: config.dagangBotApiKey,
                  dagangBotEndpointUrl: config.dagangBotEndpointUrl,
                  defaultAuthorName: config.defaultAuthorName,
                  defaultStatus: config.defaultStatus,
                  autoPublishAllowed: config.autoPublishAllowed,
                },
                'Pengaturan API Key & default berhasil disimpan.'
              );
            }}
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
                    Simpan API Key dari dashboard Dagang Bot agar admin dapat melihat (Show/Hide), menyalin, dan mengelolanya dari satu tempat.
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
                      onChange={(e) =>
                        setConfig((prev) => ({ ...prev, dagangBotApiKey: e.target.value }))
                      }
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
                    {copiedField === 'dagang' ? (
                      <Check className="w-4 h-4 text-emerald-600" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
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
              <span className="text-[11px] text-[#667085]">
                Terakhir diperbarui: <strong className="text-[#344054]">{formatDate(config.updatedAt)}</strong>
              </span>
              <div className="flex items-center gap-2">
                {config.dagangBotApiKey && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() =>
                      void persistConfig(
                        { dagangBotApiKey: '' },
                        'API Key Dagang Bot dihapus.'
                      )
                    }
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

          {/* Token API Blog untuk Dagang Bot */}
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
                    Token rahasia blog ini agar Dagang Bot dapat mengirim artikel otomatis ke{' '}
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
                {copiedField === 'blog' ? (
                  <Check className="w-4 h-4 text-emerald-600" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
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
                  {copiedField === 'curl' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  Copy Snippet
                </button>
              </div>
              <pre className="text-[11px] font-mono text-slate-300 overflow-x-auto leading-relaxed">
                {curlSnippet}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

