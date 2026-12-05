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
  LayoutDashboard,
  GitBranch,
  Image as ImageIcon,
  Download,
} from 'lucide-react';
import { fileFromDataUrl, uploadImageAsWebP } from '../utils/imageUpload';
import { CustomSelect } from './CustomSelect';
import { CustomDatePicker } from './CustomDatePicker';
import { ConfirmModal } from './ConfirmModal';

type StudioTab =
  | 'dashboard'
  | 'site'
  | 'keywords'
  | 'funnel'
  | 'prompt'
  | 'upload'
  | 'queue'
  | 'history'
  | 'images'
  | 'settings';

interface DagangBotSiteProfile {
  siteName: string;
  siteUrl: string;
  niche: string;
  targetAudience: string;
  toneOfVoice: string;
  language: string;
  callToAction: string;
  companyProfile: string;
}

interface DagangBotKeywordItem {
  id: string;
  keyword: string;
  title?: string;
  category?: string;
  funnel?: 'TOFU' | 'MOFU' | 'BOFU' | string;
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

interface SiteArticleSummary {
  id: string;
  title: string;
  slug: string;
  category: string;
  status: string;
  scheduledAt?: string;
}

const DEFAULT_CATEGORIES = [
  'Business Growth',
  'Design',
  'Product',
  'Development',
  'Customer Support',
  'Leadership',
  'Management',
  'Interviews',
];

function classifyKeywordFunnel(keyword: string): 'BOFU' | 'MOFU' | 'TOFU' {
  const kw = keyword.toLowerCase();
  if (
    /\b(harga|biaya|tarif|jasa|beli|jual|vendor|paket|promo|diskon|sewa|order|pesan|konsultasi|terpercaya|murah|kontak|agen|distributor|supplier)\b/i.test(
      kw
    )
  ) {
    return 'BOFU';
  }
  if (
    /\b(perbandingan|terbaik|rekomendasi|memilih|review|ulasan|kelebihan|kekurangan|vs|alternatif|solusi|strategi|contoh|software|aplikasi)\b/i.test(
      kw
    )
  ) {
    return 'MOFU';
  }
  return 'TOFU';
}

function buildFunnelLine(items: DagangBotKeywordItem[]): string {
  const rank: Record<string, number> = { BOFU: 0, MOFU: 1, TOFU: 2 };
  const sorted = [...items].sort(
    (a, b) => (rank[(a.funnel || 'TOFU').toUpperCase()] ?? 3) - (rank[(b.funnel || 'TOFU').toUpperCase()] ?? 3)
  );
  return sorted.map((k) => `${k.keyword} (${(k.funnel || 'TOFU').toUpperCase()})`).join(', ');
}

function parseMarkdownKeywordTable(
  markdown: string,
  defaultCategory: string
): DagangBotKeywordItem[] {
  const lines = markdown.split('\n');
  const results: DagangBotKeywordItem[] = [];
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line.startsWith('|') || !line.endsWith('|')) continue;
    const cols = line
      .slice(1, -1)
      .split('|')
      .map((c) => c.trim());
    if (cols.length < 2) continue;
    // Skip header or separator rows
    if (/^:?-+:?$/.test(cols[0]) || /^(no|#|kata kunci|keyword)$/i.test(cols[0])) continue;
    const kw = cols[1] || cols[0];
    if (!kw || /^:?-+:?$/.test(kw) || /^(kata kunci|keyword)$/i.test(kw)) continue;
    const rawFunnel = (cols[2] || '').toUpperCase();
    const funnel: 'BOFU' | 'MOFU' | 'TOFU' =
      rawFunnel === 'BOFU' || rawFunnel === 'MOFU' || rawFunnel === 'TOFU'
        ? rawFunnel
        : classifyKeywordFunnel(kw);
    const suggestedTitle = cols[4] || cols[3] || '';
    const cleanTitle = /^(informational|commercial|transactional|navigational)$/i.test(suggestedTitle)
      ? ''
      : suggestedTitle;
    results.push({
      id: `kw_${Date.now()}_${results.length}`,
      keyword: kw,
      title: cleanTitle,
      category: defaultCategory || 'Business Growth',
      funnel,
      status: 'pending',
    });
  }
  return results;
}

interface AdminDagangBotPanelProps {
  token: string;
  onNotify?: (msg: string) => void;
}

const DEFAULT_CONFIG: DagangBotConfig = {
  blogApiToken: '',
  dagangBotApiKey: '',
  dagangBotEndpointUrl: '',
  defaultAuthorName: 'DagangRank AI',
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
    companyProfile: '',
  },
  keywords: [],
};

const TABS: { id: StudioTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'site', label: 'Data Website', icon: Globe },
  { id: 'keywords', label: 'Kata Kunci', icon: ListChecks },
  { id: 'funnel', label: 'Susun Funnel', icon: GitBranch },
  { id: 'prompt', label: 'Prompt Artikel', icon: Sparkles },
  { id: 'upload', label: 'Upload JSON', icon: Upload },
  { id: 'queue', label: 'Antrean Otomatis', icon: CalendarClock },
  { id: 'history', label: 'Riwayat & Excel', icon: History },
  { id: 'images', label: 'Generator Gambar', icon: ImageIcon },
  { id: 'settings', label: 'Pengaturan', icon: Settings },
];

export const AdminDagangBotPanel: React.FC<AdminDagangBotPanelProps> = ({ token, onNotify }) => {
  const [activeTab, setActiveTab] = useState<StudioTab>('dashboard');
  const [config, setConfig] = useState<DagangBotConfig>(DEFAULT_CONFIG);
  const [logs, setLogs] = useState<DagangBotRequestLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');
  const [confirmState, setConfirmState] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    tone: 'danger' | 'warning';
    onConfirm: () => Promise<void> | void;
  } | null>(null);

  const [showDagangKey, setShowDagangKey] = useState(false);
  const [showBlogToken, setShowBlogToken] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const [bulkKeywordsInput, setBulkKeywordsInput] = useState('');
  const [keywordCategory, setKeywordCategory] = useState('Business Growth');

  const [rawJsonInput, setRawJsonInput] = useState('');
  const [importMode, setImportMode] = useState<'draft' | 'published' | 'scheduled'>('draft');
  const [queueStartAt, setQueueStartAt] = useState(() => {
    const d = new Date(Date.now() + 2 * 60 * 60 * 1000 + 7 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 16);
  });
  const [queueIntervalHours, setQueueIntervalHours] = useState(24);

  // Tab 1: Prompt Analisa Website
  const [analysisPromptText, setAnalysisPromptText] = useState('');

  // Tab 2: Riset Kata Kunci Otomatis (Opsi B)
  const [researchTopic, setResearchTopic] = useState('');
  const [tofuCount, setTofuCount] = useState(3);
  const [mofuCount, setMofuCount] = useState(3);
  const [bofuCount, setBofuCount] = useState(2);
  const [researchPromptText, setResearchPromptText] = useState('');
  const [researchResultText, setResearchResultText] = useState('');

  // Tab 3: Susun Funnel final line
  const [finalFunnelLine, setFinalFunnelLine] = useState('');

  // Tab 5: Upload JSON options
  const [uploadCategory, setUploadCategory] = useState('auto');
  const [overwriteDrafts, setOverwriteDrafts] = useState(false);
  const [isDraggingJson, setIsDraggingJson] = useState(false);
  const [uploadedFileNames, setUploadedFileNames] = useState<string[]>([]);
  const [showRawJsonPaste, setShowRawJsonPaste] = useState(false);
  const [promptCategory, setPromptCategory] = useState('auto');
  const [promptTone, setPromptTone] = useState(
    'Santai tapi Profesional (Rekomendasi) — Akrab, hangat, mudah dipahami, tidak kaku, dan tetap berbobot kredibel.'
  );
  const [promptStatusMode, setPromptStatusMode] = useState<'draft' | 'scheduled' | 'published'>('draft');
  const [batchSize, setBatchSize] = useState(10);
  const [aiFileFormat, setAiFileFormat] = useState<'batch' | 'single'>('batch');
  const [showManualPromptBox, setShowManualPromptBox] = useState(false);

  // Generator Gambar helpers
  const [imgKeyword, setImgKeyword] = useState('');
  const imgStyle = 'Editorial fotografi bersih, pencahayaan natural';
  const [imgModel, setImgModel] = useState('dagangbot');
  const [imgRatio, setImgRatio] = useState('Landscape 16:9 (Rekomendasi Blog & Thumbnail)');
  const [imgQuality, setImgQuality] = useState('Sedang (Rekomendasi - Cepat & Tajam)');
  const [imgPreviewUrl, setImgPreviewUrl] = useState('');
  const [imgGeneratedPromptOutput, setImgGeneratedPromptOutput] = useState('');

  // Real CMS context + AI execution state
  const [siteCategories, setSiteCategories] = useState<string[]>(DEFAULT_CATEGORIES);
  const [recentArticles, setRecentArticles] = useState<SiteArticleSummary[]>([]);
  const [scheduledArticles, setScheduledArticles] = useState<SiteArticleSummary[]>([]);
  const [aiRunningTask, setAiRunningTask] = useState<string | null>(null);
  const [queueActionLoading, setQueueActionLoading] = useState<string | null>(null);

  const hasLiveAiConfig = Boolean(
    config.dagangBotApiKey.trim() && (config.dagangBotEndpointUrl || '').trim()
  );

  const categoryOptions = useMemo(() => {
    const merged = [...DEFAULT_CATEGORIES];
    for (const c of siteCategories) {
      if (c && !merged.some((m) => m.toLowerCase() === c.toLowerCase())) {
        merged.push(c);
      }
    }
    return merged;
  }, [siteCategories]);

  const loadIntegration = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/admin/integrations/dagangbot', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || 'Gagal memuat konfigurasi DagangRank AI');
      }
      const incoming = json.data?.config || {};
      const loadedKeywords: DagangBotKeywordItem[] = Array.isArray(incoming.keywords)
        ? incoming.keywords
        : [];
      setConfig({
        ...DEFAULT_CONFIG,
        ...incoming,
        siteProfile: { ...DEFAULT_CONFIG.siteProfile, ...(incoming.siteProfile || {}) },
        keywords: loadedKeywords,
      });
      if (loadedKeywords.length > 0) {
        setFinalFunnelLine(buildFunnelLine(loadedKeywords));
      } else {
        setFinalFunnelLine('');
      }
      const ctx = json.data?.siteContext;
      if (ctx) {
        if (Array.isArray(ctx.categories) && ctx.categories.length > 0) {
          setSiteCategories(ctx.categories);
        }
        setRecentArticles(Array.isArray(ctx.recentArticles) ? ctx.recentArticles : []);
        setScheduledArticles(Array.isArray(ctx.scheduledArticles) ? ctx.scheduledArticles : []);
      }
      setLogs(Array.isArray(json.data?.logs) ? json.data.logs : []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data DagangRank AI');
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

  const handleAddKeywords = async () => {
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
        funnel: 'TOFU',
        status: 'pending',
      }));

    if (newItems.length === 0) {
      onNotify?.('Semua kata kunci tersebut sudah ada di daftar.');
      return;
    }

    const updated = [...config.keywords, ...newItems];
    setBulkKeywordsInput('');
    setFinalFunnelLine(buildFunnelLine(updated));
    await persistConfig({ keywords: updated }, `${newItems.length} kata kunci ditambahkan.`);
    setActiveTab('funnel');
  };

  const handleRemoveKeyword = (id: string) => {
    const updated = config.keywords.filter((k) => k.id !== id);
    setFinalFunnelLine(buildFunnelLine(updated));
    void persistConfig({ keywords: updated }, 'Kata kunci dihapus.');
  };

  const handleUpdateKeywordField = (
    id: string,
    patch: Partial<Pick<DagangBotKeywordItem, 'funnel' | 'title' | 'category'>>
  ) => {
    setConfig((prev) => {
      const nextKeywords = prev.keywords.map((k) => (k.id === id ? { ...k, ...patch } : k));
      setFinalFunnelLine(buildFunnelLine(nextKeywords));
      return {
        ...prev,
        keywords: nextKeywords,
      };
    });
  };

  const callAiExecute = async (
    task: 'analyze_site' | 'research_keywords' | 'classify_funnel' | 'generate_articles' | 'generate_image',
    prompt: string,
    systemPrompt?: string,
    size?: string
  ): Promise<{ content: string; imageUrl: string }> => {
    setAiRunningTask(task);
    setError('');
    try {
      const res = await fetch('/api/admin/integrations/dagangbot/ai-execute', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ task, prompt, systemPrompt, size }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || 'Gagal menjalankan eksekusi AI');
      }
      void loadIntegration();
      return {
        content: json.data?.content || '',
        imageUrl: json.data?.imageUrl || '',
      };
    } finally {
      setAiRunningTask(null);
    }
  };

  const handlePublishScheduledNow = async () => {
    setQueueActionLoading('publish-scheduled');
    setError('');
    try {
      const res = await fetch('/api/admin/articles/publish-scheduled', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Gagal menjalankan scheduler');
      onNotify?.(
        json.publishedCount > 0
          ? `${json.publishedCount} artikel terjadwal berhasil diterbitkan!`
          : 'Belum ada artikel terjadwal yang sudah melewati waktu tayang.'
      );
      void loadIntegration();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal menjalankan scheduler');
    } finally {
      setQueueActionLoading(null);
    }
  };

  const handlePublishSingleArticle = async (articleId: string) => {
    setQueueActionLoading(articleId);
    setError('');
    try {
      const res = await fetch(`/api/admin/articles/${articleId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status: 'published' }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Gagal menerbitkan artikel');
      onNotify?.('Artikel berhasil diterbitkan sekarang.');
      void loadIntegration();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal menerbitkan artikel');
    } finally {
      setQueueActionLoading(null);
    }
  };

  const executeDeleteScheduledArticle = async (articleId: string) => {
    setQueueActionLoading(articleId);
    setError('');
    try {
      const res = await fetch(`/api/admin/articles/${articleId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Gagal menghapus artikel');
      onNotify?.('Artikel terjadwal dihapus.');
      void loadIntegration();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus artikel');
    } finally {
      setQueueActionLoading(null);
    }
  };

  const handleDeleteScheduledArticle = (articleId: string) => {
    setConfirmState({
      title: 'Hapus Artikel Terjadwal',
      description: 'Hapus artikel terjadwal ini dari CMS?',
      confirmLabel: 'Ya, Hapus',
      tone: 'danger',
      onConfirm: () => executeDeleteScheduledArticle(articleId),
    });
  };

  const executeGenerateToken = async () => {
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

  const handleGenerateToken = () => {
    if (config.blogApiToken) {
      setConfirmState({
        title: 'Generate Token API Baru',
        description: 'Generate token baru akan menonaktifkan token lama. Lanjutkan?',
        confirmLabel: 'Ya, Generate Token',
        tone: 'warning',
        onConfirm: executeGenerateToken,
      });
      return;
    }
    void executeGenerateToken();
  };

  const executeRevokeToken = async () => {
    if (!config.blogApiToken) return;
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

  const handleRevokeToken = () => {
    if (!config.blogApiToken) return;
    setConfirmState({
      title: 'Cabut Token API Blog',
      description:
        'Cabut (revoke) Token API Blog ini? DagangRank AI tidak akan bisa kirim artikel sebelum dibuat token baru.',
      confirmLabel: 'Ya, Cabut Token',
      tone: 'danger',
      onConfirm: executeRevokeToken,
    });
  };

  const generatedPrompt = useMemo(() => {
    const p = config.siteProfile;
    const activeKws = config.keywords.filter((k) => k.status !== 'done').slice(0, 15);
    const kwLines =
      activeKws.length > 0
        ? activeKws
          .map(
            (k, i) =>
              `${i + 1}. Keyword: "${k.keyword}" | Funnel: ${k.funnel || 'TOFU'} | Kategori: "${k.category || 'Business Growth'
              }"${k.title ? ` | Saran Judul: "${k.title}"` : ''}`
          )
          .join('\n')
        : '1. Keyword: "contoh kata kunci seo" | Funnel: TOFU | Kategori: "Business Growth"';

    return `Buatkan artikel SEO berbahasa ${p.language || 'Bahasa Indonesia'} untuk website "${p.siteName || 'Sardeka'
      }" (${p.siteUrl || 'https://www.sardeka.my.id'}).
- Niche/Topik: ${p.niche || 'Bisnis & Teknologi'}
- Target Audiens: ${p.targetAudience || 'Pembaca umum & pelaku usaha'}
- Gaya Bahasa: ${p.toneOfVoice || 'Profesional & mudah dipahami'}
${p.callToAction ? `- CTA Penutup: ${p.callToAction}\n` : ''}${
      p.companyProfile?.trim()
        ? `\nData Profil Perusahaan / Website (Acuan Konten & Internal Link):\n${p.companyProfile.trim()}\n`
        : ''
    }
Daftar Kata Kunci & Funnel Target (TOFU=Edukasi, MOFU=Perbandingan/Solusi, BOFU=Konversi/Aksi):
${kwLines}

Kembalikan HANYA JSON Array yang valid (tanpa teks pembuka/penutup) dengan format persis seperti ini agar bisa langsung di-upload ke menu "5. Upload JSON":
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
      const articlesToSend = parsedJsonPreview.items.map((item) =>
        uploadCategory !== 'auto' ? { ...item, category: uploadCategory } : item
      );
      const res = await fetch('/api/admin/integrations/dagangbot/import', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          articles: articlesToSend,
          mode: chosenMode,
          startAt: startISO,
          intervalHours: queueIntervalHours,
          overwriteDrafts,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Gagal mengimpor artikel');
      setRawJsonInput('');
      const partsMsg: string[] = [];
      if (json.createdCount > 0) partsMsg.push(`${json.createdCount} baru`);
      if (json.updatedCount > 0) partsMsg.push(`${json.updatedCount} draft ditimpa`);
      if (json.skippedCount > 0) partsMsg.push(`${json.skippedCount} sudah terbit dilewati`);
      onNotify?.(
        partsMsg.length > 0
          ? `Import selesai (${chosenMode}): ${partsMsg.join(', ')}.`
          : `${json.count || parsedJsonPreview.items.length} artikel berhasil diimpor (${chosenMode}).`
      );
      setActiveTab('history');
      void loadIntegration();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal mengimpor artikel');
    } finally {
      setImporting(false);
    }
  };

  const handleExportLogsCSV = () => {
    if (logs.length === 0) return;
    const escape = (v: string | number | boolean | undefined) =>
      `"${String(v ?? '').replace(/"/g, '""')}"`;
    const headers = ['Waktu', 'Sumber', 'HTTP', 'Status', 'Judul Artikel', 'Status Artikel', 'Pesan'];
    const rows = logs.map((l) =>
      [
        l.timestamp,
        l.source,
        l.statusCode,
        l.success ? 'Sukses' : 'Gagal',
        l.articleTitle || '',
        l.articleStatus || '',
        l.message,
      ]
        .map(escape)
        .join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dagangrank-riwayat-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify?.('Riwayat berhasil diekspor ke CSV (Excel).');
  };

  const generatedImagePrompt = useMemo(() => {
    const topic = imgKeyword.trim() || config.keywords[0]?.keyword || config.siteProfile.niche;
    return `Create a clean, modern 16:9 editorial blog cover image about "${topic}". Style: ${imgStyle}. No text or watermark inside the image, high contrast, crisp composition.`;
  }, [imgKeyword, imgStyle, config.keywords, config.siteProfile.niche]);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://www.sardeka.my.id';
  const curlSnippet = `curl -X POST "${origin}/api/integrations/dagangbot/articles" \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer ${config.blogApiToken || 'TOKEN_BLOG_ANDA'}" \\
  -d '{
    "title": "Judul Artikel Otomatis",
    "summary": "Ringkasan singkat artikel.",
    "content": "<p>Isi artikel lengkap dalam HTML atau teks.</p>",
    "category": "Business Growth",
    "tags": ["DagangRank", "Otomasi"],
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

  const importedArticleCount = useMemo(
    () =>
      logs.filter(
        (l) => l.success && (l.source === 'json_import' || l.source === 'inbound_article')
      ).length,
    [logs]
  );

  if (loading && !config.updatedAt && !config.blogApiToken && !config.dagangBotApiKey) {
    return (
      <div className="bg-white rounded-2xl border border-[#EAECF0] p-8 text-center text-sm text-[#667085]">
        Memuat DagangRank AI...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top Brand Strip + Sub-Nav matching DagangRank AI */}
      <div className="bg-white rounded-2xl border border-[#EAECF0] overflow-hidden">
        <div className="px-4 sm:px-5 py-3 border-b border-[#EAECF0] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#F97316] to-[var(--brand-accent)] text-white flex items-center justify-center shadow-xs">
              <Bot className="w-4 h-4" />
            </div>
            <span className="text-sm font-extrabold tracking-tight text-[#101828]">
              DagangRank <span className="text-[var(--brand-accent)]">AI</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="text-[#667085]">
              Situs:{' '}
              <strong className="text-[#101828]">
                {(config.siteProfile.siteUrl || 'sardeka.my.id').replace(/^https?:\/\//, '')}
              </strong>
            </span>
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-semibold border ${
                config.dagangBotApiKey
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-slate-50 text-slate-600 border-slate-200'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  config.dagangBotApiKey ? 'bg-emerald-500' : 'bg-slate-400'
                }`}
              />
              DagangBot • {config.dagangBotApiKey ? 'Aktif' : 'Belum Diisi'}
            </span>
          </div>
        </div>

        <div className="px-3 sm:px-4 flex flex-wrap items-center gap-1">
          {TABS.map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 py-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                  active
                    ? 'border-[#101828] text-[#101828]'
                    : 'border-transparent text-[#667085] hover:text-[#101828]'
                }`}
              >
                <span>{t.label}</span>
                {t.id === 'keywords' && config.keywords.length > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-slate-100 text-slate-700">
                    {config.keywords.length}
                  </span>
                )}
                {t.id === 'upload' && parsedJsonPreview.items.length > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-blue-50 text-[var(--brand-accent)]">
                    {parsedJsonPreview.items.length}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* TAB 0: DASHBOARD (matching DagangRank AI Dashboard) */}
      {activeTab === 'dashboard' && (
        <div className="space-y-5">
          {/* Hero Row */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-extrabold tracking-tight text-[#101828]">
                {config.siteProfile.siteName || 'Sardeka'}
              </h2>
              <p className="text-xs text-[#667085] mt-0.5">
                Rencanakan kata kunci funnel TOFU/MOFU/BOFU, susun prompt artikel SEO, dan impor JSON siap terbit.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setActiveTab('queue')}
                className="min-h-[38px] px-3.5 py-2 rounded-xl border border-[#EAECF0] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#101828] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <CalendarClock className="w-3.5 h-3.5" />
                Antrean Otomatis
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('keywords')}
                className="min-h-[38px] px-4 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Riset Baru
              </button>
            </div>
          </div>

          {/* 4 Summary KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[#667085]">Provider AI Teks</span>
                <Bot className="w-3.5 h-3.5 text-slate-400" />
              </div>
              <div className="text-sm font-bold text-[#101828]">DagangBot (dagangbot)</div>
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className={`text-[11px] font-semibold cursor-pointer ${
                  config.dagangBotApiKey ? 'text-emerald-600' : 'text-amber-600'
                }`}
              >
                {config.dagangBotApiKey ? '✓ Siap dipakai' : 'Isi API Key di Pengaturan →'}
              </button>
            </div>

            <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[#667085]">Token API Blog</span>
                <KeyRound className="w-3.5 h-3.5 text-slate-400" />
              </div>
              <div className="text-lg font-extrabold text-[#101828]">
                {config.blogApiToken ? 'Aktif' : 'Belum Ada'}
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className="text-[11px] font-semibold text-[var(--brand-accent)] hover:underline cursor-pointer"
              >
                Kelola / Lihat Token →
              </button>
            </div>

            <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[#667085]">Kata Kunci & Funnel</span>
                <GitBranch className="w-3.5 h-3.5 text-slate-400" />
              </div>
              <div className="text-lg font-extrabold text-[#101828]">
                {config.keywords.length}{' '}
                <span className="text-xs font-normal text-[#667085]">topik tersimpan</span>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('funnel')}
                className="text-[11px] font-semibold text-[var(--brand-accent)] hover:underline cursor-pointer"
              >
                Susun Funnel →
              </button>
            </div>

            <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[#667085]">Artikel Terimpor</span>
                <History className="w-3.5 h-3.5 text-slate-400" />
              </div>
              <div className="text-lg font-extrabold text-[#101828]">
                {importedArticleCount}{' '}
                <span className="text-xs font-normal text-[#667085]">artikel</span>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('history')}
                className="text-[11px] font-semibold text-[var(--brand-accent)] hover:underline cursor-pointer"
              >
                Riwayat Import →
              </button>
            </div>
          </div>

          {/* Section: Alur kerja (5 steps) */}
          <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-[#101828]">Alur kerja</h3>
              <p className="text-xs text-[#667085]">
                Lima tahap untuk menyusun konten yang mengikuti funnel pencarian Google.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-5 border border-[#EAECF0] rounded-xl overflow-hidden divide-y md:divide-y-0 md:divide-x divide-[#EAECF0]">
              {[
                {
                  num: '1',
                  title: 'Data Website',
                  desc: 'Profil dan struktur website sebagai acuan identitas artikel.',
                  tab: 'site' as const,
                  icon: Globe,
                },
                {
                  num: '2',
                  title: 'Kata Kunci',
                  desc: 'Input keyword target SEO atau daftar topik artikel.',
                  tab: 'keywords' as const,
                  icon: ListChecks,
                },
                {
                  num: '3',
                  title: 'Susun Funnel',
                  desc: 'Petakan intent pencarian ke tahap TOFU, MOFU, dan BOFU.',
                  tab: 'funnel' as const,
                  icon: GitBranch,
                },
                {
                  num: '4',
                  title: 'Prompt / Antrean',
                  desc: 'Susun prompt otomatis lalu jalankan pembuatan artikel.',
                  tab: 'prompt' as const,
                  icon: Sparkles,
                },
                {
                  num: '5',
                  title: 'Upload JSON',
                  desc: 'Impor file JSON hasil generator ke draf atau jadwal tayang.',
                  tab: 'upload' as const,
                  icon: Upload,
                },
              ].map((step) => {
                const StepIcon = step.icon;
                return (
                  <div key={step.num} className="p-4 flex flex-col justify-between gap-3 bg-white">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <div className="text-xl font-extrabold text-[#101828]">{step.num}</div>
                        <StepIcon className="w-4 h-4 text-slate-400" />
                      </div>
                      <div className="text-xs font-bold text-[#101828]">{step.title}</div>
                      <p className="text-[11px] text-[#667085] leading-relaxed">{step.desc}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab(step.tab)}
                      className="text-left text-[11px] font-semibold text-[var(--brand-accent)] hover:underline cursor-pointer"
                    >
                      Buka →
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Bottom 2-Column Row: Alat pendukung & Konfigurasi */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 space-y-4">
              <div>
                <h3 className="text-sm font-bold text-[#101828]">Alat pendukung</h3>
                <p className="text-xs text-[#667085]">Gambar cover dan ekspor data hasil proses.</p>
              </div>
              <div className="space-y-2.5">
                <div className="p-3.5 rounded-xl border border-[#EAECF0] bg-[#F9FAFB] flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-[#101828]">Generator Gambar</div>
                    <div className="text-[11px] text-[#667085]">
                      Buat prompt gambar AI & uji URL cover artikel.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('images')}
                    className="px-3 py-1.5 rounded-lg border border-[#EAECF0] bg-white hover:bg-slate-50 text-xs font-semibold text-[#101828] cursor-pointer"
                  >
                    Buka
                  </button>
                </div>

                <div className="p-3.5 rounded-xl border border-[#EAECF0] bg-[#F9FAFB] flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-[#101828]">Ekspor Excel (.csv)</div>
                    <div className="text-[11px] text-[#667085]">
                      Unduh riwayat impor artikel dan aktivitas API.
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={logs.length === 0}
                    onClick={handleExportLogsCSV}
                    className="px-3 py-1.5 rounded-lg border border-[#EAECF0] bg-white hover:bg-slate-50 text-xs font-semibold text-[#101828] disabled:opacity-40 cursor-pointer"
                  >
                    Unduh
                  </button>
                </div>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div>
                  <h3 className="text-sm font-bold text-[#101828]">Konfigurasi</h3>
                  <p className="text-xs text-[#667085]">Ringkasan pengaturan yang sedang aktif.</p>
                </div>
                <div className="divide-y divide-[#EAECF0] text-xs">
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-[#667085]">Nama brand</span>
                    <span className="font-semibold text-[#101828]">
                      {config.siteProfile.siteName || 'Sardeka'}
                    </span>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-[#667085]">Model AI teks</span>
                    <span className="font-semibold text-[#101828]">DagangBot (dagangbot)</span>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-[#667085]">Token API Blog</span>
                    <span
                      className={`font-semibold ${
                        config.blogApiToken ? 'text-emerald-600' : 'text-amber-600'
                      }`}
                    >
                      {config.blogApiToken ? '✓ Aktif' : 'Belum dibuat'}
                    </span>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-[#667085]">Auto-Publish</span>
                    <span className="font-semibold text-[#101828]">
                      {config.autoPublishAllowed ? 'Diizinkan' : 'Draf dulu'}
                    </span>
                  </div>
                </div>
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => setActiveTab('settings')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#EAECF0] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#101828] cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5" />
                  Buka Pengaturan
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 1: DATA WEBSITE (LANGKAH 1 DARI 5) */}
      {activeTab === 'site' && (
        <div className="space-y-5">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--brand-accent)]">
              LANGKAH 1 DARI 5
            </div>
            <h2 className="text-xl font-extrabold tracking-tight text-[#101828] mt-0.5">
              Data Website
            </h2>
            <p className="text-xs text-[#667085] mt-0.5">
              Profil dan struktur website sebagai acuan identitas artikel.
            </p>
          </div>

          {/* A. Buat Prompt Analisa Website */}
          <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 sm:p-6 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-[#101828]">A. Buat Prompt Analisa Website</h3>
              <p className="text-xs text-[#667085] mt-0.5">
                Sistem otomatis menyertakan URL website, nama brand, dan niche ke dalam prompt analisa.
              </p>
            </div>

            <div className="space-y-1.5 max-w-md">
              <label className="block text-xs font-semibold text-[#344054]">
                URL website klien
              </label>
              <input
                type="url"
                value={config.siteProfile.siteUrl}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    siteProfile: { ...prev.siteProfile, siteUrl: e.target.value },
                  }))
                }
                placeholder="https://www.sardeka.my.id/"
                className="w-full min-h-[40px] px-3.5 py-2 text-sm bg-white border border-[#EAECF0] focus:border-[var(--brand-accent)] rounded-xl outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  const targetUrl = config.siteProfile.siteUrl || 'https://www.sardeka.my.id';
                  const catList = siteCategories.length > 0 ? siteCategories.join(', ') : 'Business Growth';
                  const artList =
                    recentArticles.length > 0
                      ? recentArticles
                          .slice(0, 10)
                          .map((a) => `- ${a.title} (${targetUrl.replace(/\/$/, '')}/article/${a.slug}) [${a.category}]`)
                          .join('\n')
                      : '- Belum ada artikel terpublikasi';
                  const prompt = `Analisa website ${targetUrl} dan susun # DATA PROFIL PERUSAHAAN (SEO & CONTENT GUIDELINE) secara terstruktur meliputi:
1. Nama Perusahaan / Brand (${config.siteProfile.siteName || 'Sardeka'})
2. Bidang Usaha & Niche (${config.siteProfile.niche || 'Bisnis & Teknologi'})
3. Layanan, Kategori & Konten Utama (Acuan Internal Link):
   Kategori aktif di blog: ${catList}
   Artikel yang sudah ada:
${artList}
4. Target Audiens (${config.siteProfile.targetAudience || 'Pelaku usaha & pembaca umum'})
5. Gaya Bahasa (${config.siteProfile.toneOfVoice || 'Profesional & informatif'})
6. Call-to-Action (CTA) penutup artikel.`;
                  setAnalysisPromptText(prompt);
                  onNotify?.('Prompt analisa website (beserta kategori & artikel blog) siap disalin.');
                }}
                className="min-h-[38px] px-4 py-2 rounded-xl border border-[#EAECF0] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#101828] cursor-pointer"
              >
                Buat Prompt (Manual)
              </button>

              <button
                type="button"
                disabled={aiRunningTask === 'analyze_site'}
                onClick={async () => {
                  const brand = config.siteProfile.siteName || 'Sardeka';
                  const url = config.siteProfile.siteUrl || 'https://www.sardeka.my.id';
                  const catList = siteCategories.length > 0 ? siteCategories.join(', ') : 'Business Growth';
                  const artLines =
                    recentArticles.length > 0
                      ? recentArticles
                          .slice(0, 8)
                          .map((a) => `* ${a.title}: \`${url.replace(/\/$/, '')}/article/${a.slug}\` (${a.category})`)
                          .join('\n')
                      : `* Belum ada artikel yang dipublikasikan di CMS.`;

                  if (hasLiveAiConfig) {
                    try {
                      const aiPrompt = `Susun dokumen "# DATA PROFIL PERUSAHAAN (SEO & CONTENT GUIDELINE)" dalam Bahasa Indonesia untuk website "${brand}" (${url}) dengan niche "${config.siteProfile.niche}".\nKategori blog: ${catList}\nArtikel eksisting:\n${artLines}\nTarget audiens: ${config.siteProfile.targetAudience}\nGaya bahasa: ${config.siteProfile.toneOfVoice}\nCTA: ${config.siteProfile.callToAction || url}`;
                      const res = await callAiExecute('analyze_site', aiPrompt);
                      if (res.content) {
                        const nextProfile = { ...config.siteProfile, companyProfile: res.content };
                        setConfig((prev) => ({ ...prev, siteProfile: nextProfile }));
                        await persistConfig({ siteProfile: nextProfile }, 'Analisa AI selesai & Data Perusahaan tersimpan.');
                        return;
                      }
                    } catch (err: unknown) {
                      setError(err instanceof Error ? err.message : 'Gagal menjalankan analisa AI');
                      return;
                    }
                  }

                  const template = `Berikut adalah hasil analisis data website dan profil bisnis **${url}** untuk acuan penulisan artikel SEO:

---

# DATA PROFIL PERUSAHAAN (SEO & CONTENT GUIDELINE)

### 1. Nama Perusahaan / Brand
* **Brand / Nama Komersial:** ${brand}
* **Website Resmi:** ${url}

### 2. Bidang Usaha
${config.siteProfile.niche || 'Media, edukasi, dan solusi digital untuk UMKM hingga korporasi di Indonesia.'}

### 3. Kategori & Konten Eksisting (Acuan Internal Link)
* **Kategori Blog:** ${catList}
${artLines}

### 4. Target Audiens & Gaya Bahasa
* **Target Pembaca:** ${config.siteProfile.targetAudience || 'Pemilik usaha, kreator, dan tim digital'}
* **Gaya Bahasa:** ${config.siteProfile.toneOfVoice || 'Profesional, informatif, dan mudah dipahami'}
* **Bahasa:** ${config.siteProfile.language || 'Bahasa Indonesia'}

### 5. CTA Penutup Artikel
${config.siteProfile.callToAction || `Kunjungi ${url} untuk informasi dan panduan lengkap lainnya.`}`;
                  const nextProfile = { ...config.siteProfile, companyProfile: template };
                  setConfig((prev) => ({ ...prev, siteProfile: nextProfile }));
                  await persistConfig(
                    { siteProfile: nextProfile },
                    'Data Perusahaan otomatis disusun dari data CMS & disimpan.'
                  );
                }}
                className="min-h-[38px] px-4 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                <Sparkles className={`w-3.5 h-3.5 ${aiRunningTask === 'analyze_site' ? 'animate-spin' : ''}`} />
                {aiRunningTask === 'analyze_site' ? 'Menganalisa via AI...' : 'Analisa Otomatis'}
              </button>
            </div>

            {analysisPromptText && (
              <div className="p-4 rounded-xl bg-[#0C111D] text-slate-200 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-300">
                    Prompt Analisa Website (Manual)
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopy(analysisPromptText, 'siteAnalysis')}
                    className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedField === 'siteAnalysis' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    Copy Prompt
                  </button>
                </div>
                <pre className="text-xs font-mono text-slate-300 whitespace-pre-wrap leading-relaxed">
                  {analysisPromptText}
                </pre>
              </div>
            )}
          </div>

          {/* B. Data Perusahaan */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void persistConfig(
                { siteProfile: config.siteProfile },
                'Data perusahaan berhasil disimpan.'
              );
            }}
            className="bg-white rounded-2xl border border-[#EAECF0] p-5 sm:p-6 space-y-4"
          >
            <h3 className="text-sm font-bold text-[#101828]">B. Data Perusahaan</h3>

            {config.siteProfile.companyProfile?.trim() && (
              <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  Data perusahaan sudah tersimpan dan otomatis dipakai di prompt Kata Kunci dan Prompt Artikel.
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="block text-[11px] font-semibold text-[#344054]">
                  Nama Brand
                </label>
                <input
                  type="text"
                  value={config.siteProfile.siteName}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      siteProfile: { ...prev.siteProfile, siteName: e.target.value },
                    }))
                  }
                  className="w-full min-h-[38px] px-3 py-1.5 text-xs bg-[#F9FAFB] border border-[#EAECF0] focus:border-[var(--brand-accent)] focus:bg-white rounded-xl outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] font-semibold text-[#344054]">
                  Niche / Bidang Usaha
                </label>
                <input
                  type="text"
                  value={config.siteProfile.niche}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      siteProfile: { ...prev.siteProfile, niche: e.target.value },
                    }))
                  }
                  className="w-full min-h-[38px] px-3 py-1.5 text-xs bg-[#F9FAFB] border border-[#EAECF0] focus:border-[var(--brand-accent)] focus:bg-white rounded-xl outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] font-semibold text-[#344054]">
                  Gaya Bahasa
                </label>
                <input
                  type="text"
                  value={config.siteProfile.toneOfVoice}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      siteProfile: { ...prev.siteProfile, toneOfVoice: e.target.value },
                    }))
                  }
                  className="w-full min-h-[38px] px-3 py-1.5 text-xs bg-[#F9FAFB] border border-[#EAECF0] focus:border-[var(--brand-accent)] focus:bg-white rounded-xl outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#344054]">
                Profil perusahaan
              </label>
              <textarea
                rows={12}
                value={config.siteProfile.companyProfile}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    siteProfile: { ...prev.siteProfile, companyProfile: e.target.value },
                  }))
                }
                placeholder={`# DATA PROFIL PERUSAHAAN (SEO & CONTENT GUIDELINE)\n\n### 1. Nama Perusahaan / Brand\n...\n\n### 2. Bidang Usaha\n...\n\n### 3. Layanan & Produk Utama\n...`}
                className="w-full p-3.5 text-xs font-mono leading-relaxed bg-[#F9FAFB] border border-[#EAECF0] focus:border-[var(--brand-accent)] focus:bg-white rounded-xl outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <button
                type="submit"
                disabled={saving}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Menyimpan...' : 'Simpan Data Perusahaan'}
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('keywords')}
                className="text-xs font-semibold text-[var(--brand-accent)] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                Lanjut ke 2. Kata Kunci <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 2: KATA KUNCI (LANGKAH 2 DARI 5) */}
      {activeTab === 'keywords' && (
        <div className="space-y-5">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--brand-accent)]">
              LANGKAH 2 DARI 5
            </div>
            <h2 className="text-xl font-extrabold tracking-tight text-[#101828] mt-0.5">
              Kata Kunci
            </h2>
            <p className="text-xs text-[#667085] mt-0.5">
              Input keyword dari Google Keyword Planner atau riset otomatis AI.
            </p>
          </div>

          {/* OPSI A: Input Kata Kunci Mandiri */}
          <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 sm:p-6 space-y-4">
            <div className="space-y-1.5">
              <span className="inline-block px-2 py-0.5 rounded-md bg-slate-100 text-[10px] font-bold uppercase tracking-wider text-slate-700">
                OPSI A
              </span>
              <h3 className="text-sm font-bold text-[#101828]">
                Input Kata Kunci Mandiri (Google Keyword Planner / Riset Sendiri)
              </h3>
              <p className="text-xs text-[#667085]">
                Punya daftar kata kunci sendiri dari Google Keyword Planner atau tools riset SEO lainnya? Tempelkan di sini (bisa 50–100+ kata kunci, 1 kata kunci per baris). Di langkah 3, sistem akan mengelompokkan dan mengklasifikasikan funnelnya (TOFU / MOFU / BOFU).
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="block text-xs font-semibold text-[#344054]">
                  Daftar kata kunci <span className="font-normal text-[#667085]">(1 kata kunci per baris)</span>
                </label>
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-[#667085]">Kategori default:</span>
                  <input
                    type="text"
                    value={keywordCategory}
                    onChange={(e) => setKeywordCategory(e.target.value)}
                    className="w-40 px-2.5 py-1 text-xs bg-[#F9FAFB] border border-[#EAECF0] focus:border-[var(--brand-accent)] focus:bg-white rounded-lg outline-none"
                  />
                </div>
              </div>
              <textarea
                rows={7}
                value={bulkKeywordsInput}
                onChange={(e) => setBulkKeywordsInput(e.target.value)}
                placeholder={"cara jualan otomatis di whatsapp\ntips optimasi seo blog 2026\nstrategi konten umkm\nrekomendasi software kasir umkm"}
                className="w-full p-3.5 text-xs font-mono leading-relaxed bg-[#F9FAFB] border border-[#EAECF0] focus:border-[var(--brand-accent)] focus:bg-white rounded-xl outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                disabled={saving || !bulkKeywordsInput.trim()}
                onClick={handleAddKeywords}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                <span>Simpan Kata Kunci & Lanjut ke Langkah 3: Susun</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>

              {config.keywords.length > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveTab('funnel')}
                  className="text-xs font-semibold text-[var(--brand-accent)] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  Lihat {config.keywords.length} kata kunci tersimpan di Susun Funnel →
                </button>
              )}
            </div>

            {config.keywords.length > 0 && (
              <div className="border-t border-[#EAECF0] pt-4 space-y-2">
                <div className="text-xs font-bold text-[#101828]">
                  Kata Kunci Tersimpan ({config.keywords.length})
                </div>
                <div className="divide-y divide-[#EAECF0] border border-[#EAECF0] rounded-xl overflow-hidden max-h-60 overflow-y-auto">
                  {config.keywords.map((kw) => (
                    <div
                      key={kw.id}
                      className="px-4 py-2 flex items-center justify-between gap-3 text-xs bg-white"
                    >
                      <div className="min-w-0">
                        <span className="font-semibold text-[#101828]">{kw.keyword}</span>
                        {kw.category && (
                          <span className="ml-2 px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px]">
                            {kw.category}
                          </span>
                        )}
                        {kw.funnel && (
                          <span className="ml-1.5 px-2 py-0.5 rounded-full bg-orange-50 text-[var(--brand-accent)] text-[11px] font-semibold">
                            {kw.funnel}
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
              </div>
            )}
          </div>

          {/* OPSI B: Riset Kata Kunci Otomatis via AI */}
          <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 sm:p-6 space-y-4">
            <div className="space-y-1.5">
              <span className="inline-block px-2 py-0.5 rounded-md bg-slate-100 text-[10px] font-bold uppercase tracking-wider text-slate-700">
                OPSI B
              </span>
              <h3 className="text-sm font-bold text-[#101828]">
                Riset Kata Kunci Otomatis via AI (TOFU / MOFU / BOFU)
              </h3>
              <p className="text-xs text-[#667085]">
                Belum punya daftar kata kunci? Biarkan AI yang merisetkan kata kunci baru berdasarkan topik bisnis Anda.
              </p>
            </div>

            <div className="space-y-1.5 max-w-md">
              <label className="block text-xs font-semibold text-[#344054]">
                Topik / niche <span className="font-normal text-[#667085]">(opsional)</span>
              </label>
              <input
                type="text"
                value={researchTopic}
                onChange={(e) => setResearchTopic(e.target.value)}
                placeholder={`contoh: ${config.siteProfile.niche || 'service AC rumah di Bandung'}`}
                className="w-full min-h-[40px] px-3.5 py-2 text-sm bg-white border border-[#EAECF0] focus:border-[var(--brand-accent)] rounded-xl outline-none"
              />
            </div>

            <div className="space-y-2">
              <div>
                <div className="text-xs font-semibold text-[#344054]">Jumlah kata kunci per funnel</div>
                <p className="text-[11px] text-[#667085]">
                  Jumlah ini otomatis dipakai juga di langkah 3 untuk menyusun daftar final.
                </p>
              </div>
              <div className="flex flex-wrap items-end gap-3">
                <div className="w-24 space-y-1">
                  <label className="block text-[11px] font-semibold text-[#344054]">TOFU</label>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={tofuCount}
                    onChange={(e) => setTofuCount(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-[#EAECF0] rounded-xl bg-white outline-none"
                  />
                </div>
                <div className="w-24 space-y-1">
                  <label className="block text-[11px] font-semibold text-[#344054]">MOFU</label>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={mofuCount}
                    onChange={(e) => setMofuCount(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-[#EAECF0] rounded-xl bg-white outline-none"
                  />
                </div>
                <div className="w-24 space-y-1">
                  <label className="block text-[11px] font-semibold text-[#344054]">BOFU</label>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={bofuCount}
                    onChange={(e) => setBofuCount(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-[#EAECF0] rounded-xl bg-white outline-none"
                  />
                </div>
                <div className="min-h-[38px] px-3.5 py-2 rounded-xl bg-[#F9FAFB] border border-[#EAECF0] text-xs font-bold text-[#101828] inline-flex items-center">
                  Total: {tofuCount + mofuCount + bofuCount}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  const topic = researchTopic.trim() || config.siteProfile.niche || 'Bisnis & Teknologi';
                  const prompt = `Risetkan kata kunci SEO untuk website "${config.siteProfile.siteName || 'Sardeka'}" (${config.siteProfile.siteUrl || 'https://www.sardeka.my.id'}) dengan topik "${topic}".
${config.siteProfile.companyProfile?.trim() ? `\nAcuan Data Perusahaan:\n${config.siteProfile.companyProfile.trim()}\n` : ''}
Buatkan tepat:
- ${tofuCount} kata kunci TOFU (Top of Funnel / Edukasi)
- ${mofuCount} kata kunci MOFU (Middle of Funnel / Perbandingan & Solusi)
- ${bofuCount} kata kunci BOFU (Bottom of Funnel / Transaksional & Konversi)

Format output sebagai tabel markdown:
| No | Kata Kunci | Funnel | Search Intent | Usulan Judul Artikel |`;
                  setResearchPromptText(prompt);
                  onNotify?.('Prompt riset AI siap disalin.');
                }}
                className="min-h-[38px] px-4 py-2 rounded-xl border border-[#EAECF0] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#101828] cursor-pointer"
              >
                Buat Prompt Riset AI (Manual)
              </button>

              <button
                type="button"
                disabled={aiRunningTask === 'research_keywords'}
                onClick={async () => {
                  const topic = researchTopic.trim() || config.siteProfile.niche || 'Bisnis Digital';
                  if (hasLiveAiConfig) {
                    try {
                      const prompt = `Risetkan kata kunci SEO untuk website "${config.siteProfile.siteName || 'Sardeka'}" (${config.siteProfile.siteUrl || 'https://www.sardeka.my.id'}) dengan topik "${topic}".\n${config.siteProfile.companyProfile?.trim() ? `\nAcuan Data Perusahaan:\n${config.siteProfile.companyProfile.trim()}\n` : ''}\nBuatkan tepat:\n- ${tofuCount} kata kunci TOFU (Edukasi)\n- ${mofuCount} kata kunci MOFU (Perbandingan/Solusi)\n- ${bofuCount} kata kunci BOFU (Transaksional/Konversi)\n\nKembalikan dalam tabel markdown persis kolom ini:\n| No | Kata Kunci | Funnel | Search Intent | Usulan Judul Artikel |`;
                      const res = await callAiExecute('research_keywords', prompt);
                      if (res.content) {
                        setResearchResultText(res.content);
                        onNotify?.('Riset kata kunci via AI selesai! Klik "Masukkan ke Daftar Kata Kunci" untuk menyimpan.');
                        return;
                      }
                    } catch (err: unknown) {
                      setError(err instanceof Error ? err.message : 'Gagal riset kata kunci via AI');
                      return;
                    }
                  }

                  const rows: string[] = [];
                  let n = 1;
                  for (let i = 0; i < tofuCount; i++) {
                    rows.push(`| ${n++} | panduan ${topic.toLowerCase()} pemula ${i + 1} | TOFU | Informational | Panduan Lengkap ${topic} untuk Pemula |`);
                  }
                  for (let i = 0; i < mofuCount; i++) {
                    rows.push(`| ${n++} | cara memilih solusi ${topic.toLowerCase()} ${i + 1} | MOFU | Commercial | Perbandingan & Strategi Terbaik ${topic} |`);
                  }
                  for (let i = 0; i < bofuCount; i++) {
                    rows.push(`| ${n++} | jasa ${topic.toLowerCase()} terpercaya ${i + 1} | BOFU | Transactional | Rekomendasi Layanan ${topic} Terbaik untuk Bisnis Anda |`);
                  }
                  const md = `Berikut adalah daftar kata kunci SEO yang disusun berdasarkan data perusahaan dan topik **${topic}**.\n\n### Daftar Kata Kunci SEO (TOFU / MOFU / BOFU)\n\n| No | Kata Kunci | Funnel | Search Intent | Usulan Judul Artikel |\n| :-- | :-- | :-- | :-- | :-- |\n${rows.join('\n')}`;
                  setResearchResultText(md);
                  onNotify?.('Hasil riset template disiapkan (isi API Key & Endpoint di Pengaturan untuk riset live AI).');
                }}
                className="min-h-[38px] px-4 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                <Sparkles className={`w-3.5 h-3.5 ${aiRunningTask === 'research_keywords' ? 'animate-spin' : ''}`} />
                {aiRunningTask === 'research_keywords' ? 'Meriset via API...' : 'Riset Otomatis via API'}
              </button>
            </div>

            {researchPromptText && (
              <div className="p-4 rounded-xl bg-[#0C111D] text-slate-200 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-300">Prompt Riset Kata Kunci (Manual)</span>
                  <button
                    type="button"
                    onClick={() => void handleCopy(researchPromptText, 'kwPrompt')}
                    className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedField === 'kwPrompt' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    Copy Prompt
                  </button>
                </div>
                <pre className="text-xs font-mono text-slate-300 whitespace-pre-wrap leading-relaxed">
                  {researchPromptText}
                </pre>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#344054]">
                Hasil riset otomatis terakhir
              </label>
              <textarea
                rows={7}
                value={researchResultText}
                onChange={(e) => setResearchResultText(e.target.value)}
                placeholder="Hasil riset AI (tabel markdown TOFU / MOFU / BOFU) akan muncul di sini atau tempel hasil dari AI eksternal..."
                className="w-full p-3.5 text-xs font-mono leading-relaxed bg-[#F9FAFB] border border-[#EAECF0] focus:border-[var(--brand-accent)] focus:bg-white rounded-xl outline-none"
              />
            </div>

            {researchResultText.trim() && (
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={saving}
                  onClick={async () => {
                    const parsed = parseMarkdownKeywordTable(
                      researchResultText,
                      keywordCategory.trim() || 'Business Growth'
                    );
                    if (parsed.length === 0) {
                      setError('Tidak ditemukan baris tabel markdown kata kunci yang valid.');
                      return;
                    }
                    const existingSet = new Set(config.keywords.map((k) => k.keyword.toLowerCase()));
                    const newOnes = parsed.filter((p) => !existingSet.has(p.keyword.toLowerCase()));
                    if (newOnes.length === 0) {
                      onNotify?.('Semua kata kunci dari tabel sudah ada di daftar.');
                      return;
                    }
                    const updated = [...config.keywords, ...newOnes];
                    setFinalFunnelLine(buildFunnelLine(updated));
                    await persistConfig(
                      { keywords: updated },
                      `${newOnes.length} kata kunci dari tabel berhasil dimasukkan & disimpan.`
                    );
                    setActiveTab('funnel');
                  }}
                  className="min-h-[38px] px-4 py-2 rounded-xl bg-[#101828] hover:bg-[#1D2939] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Masukkan Hasil Tabel ke Daftar Kata Kunci &amp; Lanjut
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: SUSUN FUNNEL (LANGKAH 3 DARI 5) */}
      {activeTab === 'funnel' && (
        <div className="space-y-5">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--brand-accent)]">
              LANGKAH 3 DARI 5
            </div>
            <h2 className="text-xl font-extrabold tracking-tight text-[#101828] mt-0.5">
              Susun Kata Kunci
            </h2>
            <p className="text-xs text-[#667085] mt-0.5">
              Petakan intent pencarian ke tahap BOFU, MOFU, dan TOFU.
            </p>
          </div>

          {/* Card 1: Susun & Klasifikasikan Kata Kunci */}
          <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 sm:p-6 space-y-4">
            <h3 className="text-sm font-bold text-[#101828]">Susun &amp; Klasifikasikan Kata Kunci</h3>

            <div className="px-3.5 py-2.5 rounded-xl bg-[#F9FAFB] border border-[#EAECF0] text-xs text-[#475467]">
              Prompt ini dipakai di <strong>chat AI yang sama</strong> dengan langkah 2. AI hanya akan menyusun seluruh kata kunci yang telah dibuat sebelumnya menjadi satu baris dipisah tanda koma (lengkap dengan label funnel).
            </div>

            <div>
              <button
                type="button"
                disabled={aiRunningTask === 'classify_funnel'}
                onClick={async () => {
                  if (config.keywords.length === 0) {
                    onNotify?.('Belum ada kata kunci. Tambahkan dulu di Langkah 2.');
                    return;
                  }
                  if (hasLiveAiConfig) {
                    try {
                      const kwList = config.keywords.map((k) => k.keyword).join('\n');
                      const prompt = `Klasifikasikan setiap kata kunci berikut ke funnel (BOFU), (MOFU), atau (TOFU) lalu kembalikan dalam SATU BARIS dipisah koma, urut BOFU dulu lalu MOFU lalu TOFU, tanpa penjelasan tambahan:\n\n${kwList}`;
                      const res = await callAiExecute('classify_funnel', prompt);
                      if (res.content) {
                        const cleanLine = res.content.replace(/\n+/g, ', ').trim();
                        setFinalFunnelLine(cleanLine);
                        onNotify?.('Kata kunci diklasifikasikan oleh AI. Klik Simpan Perubahan untuk menyimpan.');
                        return;
                      }
                    } catch (err: unknown) {
                      setError(err instanceof Error ? err.message : 'Gagal menyusun funnel via AI');
                      return;
                    }
                  }
                  const classified = config.keywords.map((k) => ({
                    ...k,
                    funnel: classifyKeywordFunnel(k.keyword),
                  }));
                  const rank: Record<string, number> = { BOFU: 0, MOFU: 1, TOFU: 2 };
                  const sorted = [...classified].sort(
                    (a, b) => (rank[a.funnel || 'TOFU'] ?? 3) - (rank[b.funnel || 'TOFU'] ?? 3)
                  );
                  const line = buildFunnelLine(sorted);
                  setFinalFunnelLine(line);
                  await persistConfig(
                    { keywords: sorted },
                    'Kata kunci otomatis diklasifikasikan (BOFU → MOFU → TOFU) & disimpan.'
                  );
                }}
                className="min-h-[38px] px-4 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                <Sparkles className={`w-3.5 h-3.5 ${aiRunningTask === 'classify_funnel' ? 'animate-spin' : ''}`} />
                {aiRunningTask === 'classify_funnel' ? 'Menyusun via AI...' : 'Susun Otomatis'}
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#344054]">
                Daftar kata kunci final terakhir{' '}
                <span className="font-normal text-[#667085]">(ber-label funnel)</span>
              </label>
              <textarea
                rows={4}
                value={finalFunnelLine}
                onChange={(e) => setFinalFunnelLine(e.target.value)}
                placeholder="Biaya pembuatan website Bandung (BOFU), Vendor software house Indonesia (BOFU), Cara memilih software kasir (MOFU)"
                className="w-full p-3.5 text-xs font-mono leading-relaxed bg-[#F9FAFB] border border-[#EAECF0] focus:border-[var(--brand-accent)] focus:bg-white rounded-xl outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  const parts = finalFunnelLine
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean);
                  if (parts.length === 0) {
                    void persistConfig(
                      { keywords: config.keywords },
                      'Perubahan kata kunci final disimpan.'
                    );
                    return;
                  }
                  const existingMap = new Map(
                    config.keywords.map((k) => [k.keyword.toLowerCase(), k])
                  );
                  const parsed: DagangBotKeywordItem[] = parts.map((raw, idx) => {
                    const match = raw.match(/^(.*?)\s*\((BOFU|MOFU|TOFU)\)\s*$/i);
                    const kwText = (match ? match[1] : raw).trim();
                    const funnel = (match ? match[2].toUpperCase() : 'TOFU') as
                      | 'BOFU'
                      | 'MOFU'
                      | 'TOFU';
                    const prev = existingMap.get(kwText.toLowerCase());
                    return {
                      id: prev?.id || `kw_${Date.now()}_${idx}`,
                      keyword: kwText,
                      title: prev?.title || '',
                      category: prev?.category || keywordCategory || 'Business Growth',
                      funnel,
                      status: prev?.status || 'pending',
                    };
                  });
                  void persistConfig(
                    { keywords: parsed },
                    `${parsed.length} kata kunci final berhasil disimpan.`
                  );
                }}
                className="min-h-[38px] px-4 py-2 rounded-xl border border-[#EAECF0] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#101828] inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                Simpan Perubahan Kata Kunci Final
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('prompt')}
                className="min-h-[38px] px-4 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>Lanjut ke Langkah 4: Eksekusi Artikel</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {config.keywords.length > 0 && (
              <div className="border-t border-[#EAECF0] pt-4 space-y-2">
                <div className="text-xs font-bold text-[#101828]">
                  Atur Funnel &amp; Judul per Item ({config.keywords.length})
                </div>
                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {config.keywords.map((kw) => (
                    <div
                      key={kw.id}
                      className="p-3 rounded-xl border border-[#EAECF0] bg-[#F9FAFB] grid grid-cols-1 md:grid-cols-[200px_135px_minmax(0,1fr)] gap-2.5 items-center"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#101828] truncate">{kw.keyword}</div>
                        <div className="text-[11px] text-[#667085]">
                          {kw.category || 'Business Growth'}
                        </div>
                      </div>
                      <CustomSelect
                        value={kw.funnel || 'TOFU'}
                        onChange={(val) =>
                          handleUpdateKeywordField(kw.id, {
                            funnel: val as 'TOFU' | 'MOFU' | 'BOFU',
                          })
                        }
                        ariaLabel="Funnel keyword"
                        className="min-h-[34px] px-2.5 py-1 text-xs font-semibold border border-[#EAECF0] rounded-lg bg-white"
                        options={[
                          { value: 'BOFU', label: 'BOFU (Konversi)' },
                          { value: 'MOFU', label: 'MOFU (Solusi)' },
                          { value: 'TOFU', label: 'TOFU (Edukasi)' },
                        ]}
                      />
                      <input
                        type="text"
                        value={kw.title || ''}
                        onChange={(e) => handleUpdateKeywordField(kw.id, { title: e.target.value })}
                        placeholder="Saran judul artikel (opsional)..."
                        className="min-h-[34px] px-3 py-1 text-xs border border-[#EAECF0] rounded-lg bg-white outline-none focus:border-[var(--brand-accent)]"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Card 2: Cara manual via chat AI */}
          <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 sm:p-6 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-[#101828]">Cara manual via chat AI</h3>
              <p className="text-xs text-[#667085] mt-0.5">
                Tanpa API key: salin prompt, jalankan di chat AI, lalu tempel hasilnya.
              </p>
            </div>

            <ol className="space-y-2 text-xs text-[#344054]">
              <li className="flex items-center gap-2.5">
                <span className="w-5 h-5 rounded-full bg-[#101828] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                  1
                </span>
                <span>Salin prompt di bawah, lalu tempel ke chat AI yang sama dengan langkah 2.</span>
              </li>
              <li className="flex items-center gap-2.5">
                <span className="w-5 h-5 rounded-full bg-[#101828] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                  2
                </span>
                <span>Salin satu baris hasilnya.</span>
              </li>
              <li className="flex items-center gap-2.5">
                <span className="w-5 h-5 rounded-full bg-[#101828] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                  3
                </span>
                <span>
                  Tempel di kotak di atas atau langsung ke{' '}
                  <button
                    type="button"
                    onClick={() => setActiveTab('prompt')}
                    className="font-semibold text-[var(--brand-accent)] underline cursor-pointer"
                  >
                    langkah 4: Prompt Artikel
                  </button>
                  .
                </span>
              </li>
            </ol>

            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-xs font-semibold text-[#344054]">Prompt 3: Susun Kata Kunci</span>
              <button
                type="button"
                onClick={() =>
                  void handleCopy(
                    `Dari seluruh daftar kata kunci yang telah kamu buat sebelumnya, susun dan tuliskan kembali SEMUA kata kunci tersebut ke dalam SATU BARIS saja dipisahkan dengan tanda koma, lengkap dengan label funnel di dalam kurung: (BOFU), (MOFU), atau (TOFU).\n\nHANYA susun dari kata kunci yang sudah dibuat sebelumnya, DILARANG membuat atau menambah kata kunci baru. Urutkan: semua BOFU dulu, lalu MOFU, lalu TOFU. Tanpa penomoran dan tanpa penjelasan tambahan.\n\nContoh format:\nkata kunci satu (BOFU), kata kunci dua (BOFU), kata kunci tiga (MOFU), kata kunci empat (TOFU)`,
                    'prompt3'
                  )
                }
                className="min-h-[34px] px-3.5 py-1.5 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedField === 'prompt3' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedField === 'prompt3' ? 'Tersalin' : 'Salin Prompt'}
              </button>
            </div>

            <textarea
              readOnly
              rows={6}
              value={`Dari seluruh daftar kata kunci yang telah kamu buat sebelumnya, susun dan tuliskan kembali SEMUA kata kunci tersebut ke dalam SATU BARIS saja dipisahkan dengan tanda koma, lengkap dengan label funnel di dalam kurung: (BOFU), (MOFU), atau (TOFU).\n\nHANYA susun dari kata kunci yang sudah dibuat sebelumnya, DILARANG membuat atau menambah kata kunci baru. Urutkan: semua BOFU dulu, lalu MOFU, lalu TOFU. Tanpa penomoran dan tanpa penjelasan tambahan.\n\nContoh format:\nkata kunci satu (BOFU), kata kunci dua (BOFU), kata kunci tiga (MOFU), kata kunci empat (TOFU)`}
              className="w-full p-3.5 text-xs font-mono leading-relaxed bg-[#F9FAFB] border border-[#EAECF0] rounded-xl text-[#344054] outline-none"
            />
          </div>
        </div>
      )}

      {/* TAB 4: PROMPT ARTIKEL (LANGKAH 4 DARI 5) */}
      {activeTab === 'prompt' && (() => {
        const parsedFinalItems = finalFunnelLine
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        const bofuCountLine = parsedFinalItems.filter((s) => /\(BOFU\)/i.test(s)).length;
        const mofuCountLine = parsedFinalItems.filter((s) => /\(MOFU\)/i.test(s)).length;
        const tofuCountLine = parsedFinalItems.filter((s) => /\(TOFU\)/i.test(s)).length;
        const totalItems = parsedFinalItems.length || config.keywords.length;
        const totalBatches = Math.max(1, Math.ceil(totalItems / Math.max(1, batchSize)));

        const effectivePrompt = `${generatedPrompt}\n\nPengaturan Tambahan:\n- Kategori: ${
          promptCategory === 'auto' ? 'Pilih otomatis sesuai isi artikel' : promptCategory
        }\n- Gaya Bahasa: ${promptTone}\n- Format Output: ${
          aiFileFormat === 'batch'
            ? `1 JSON Array berisi maksimal ${batchSize} artikel per batch`
            : '1 objek JSON per artikel'
        }`;

        return (
          <div className="space-y-5">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--brand-accent)]">
                LANGKAH 4 DARI 5
              </div>
              <h2 className="text-xl font-extrabold tracking-tight text-[#101828] mt-0.5">
                Prompt Artikel
              </h2>
              <p className="text-xs text-[#667085] mt-0.5">
                Atur ukuran batch lalu jalankan pembuatan artikel dan gambar.
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 sm:p-6 space-y-5">
              <div className="space-y-2">
                <h3 className="text-sm font-bold text-[#101828]">Kata Kunci Artikel</h3>
                <label className="block text-xs font-semibold text-[#344054]">
                  Kata kunci artikel{' '}
                  <span className="font-normal text-[#667085]">
                    (dipisah koma, label funnel opsional)
                  </span>
                </label>
                <textarea
                  rows={4}
                  value={finalFunnelLine}
                  onChange={(e) => setFinalFunnelLine(e.target.value)}
                  placeholder="Biaya pembuatan website Bandung (BOFU), Vendor software house Indonesia (BOFU)"
                  className="w-full p-3.5 text-xs font-mono leading-relaxed bg-[#F9FAFB] border border-[#EAECF0] focus:border-[var(--brand-accent)] focus:bg-white rounded-xl outline-none"
                />
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#101828] text-white text-[10px] font-bold">
                    BOFU
                  </span>
                  <span className="font-bold text-[#101828]">{bofuCountLine}</span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-orange-100 text-[var(--brand-accent)] text-[10px] font-bold">
                    MOFU
                  </span>
                  <span className="font-bold text-[#101828]">{mofuCountLine}</span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold">
                    TOFU
                  </span>
                  <span className="font-bold text-[#101828]">{tofuCountLine}</span>
                  <span className="text-[#667085]">
                    → <strong className="text-[#101828]">{totalItems}</strong> artikel dalam{' '}
                    <strong className="text-[#101828]">{totalBatches}</strong> batch
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-[#344054]">Kategori</label>
                  <CustomSelect
                    value={promptCategory}
                    onChange={setPromptCategory}
                    ariaLabel="Kategori prompt"
                    className="w-full min-h-[40px] px-3 py-2 text-xs bg-white border border-[#EAECF0] rounded-xl outline-none"
                    options={[
                      { value: 'auto', label: '— Dipilih AI sesuai isi artikel —' },
                      ...categoryOptions.map((cat) => ({ value: cat, label: cat })),
                    ]}
                  />
                  <p className="text-[11px] text-[#667085]">
                    Jika dipilih, semua artikel masuk ke kategori ini (mode otomatis dan manual).
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-[#344054]">
                    Gaya bahasa artikel <span className="font-normal text-[#667085]">(tone of voice)</span>
                  </label>
                  <CustomSelect
                    value={promptTone}
                    onChange={setPromptTone}
                    ariaLabel="Gaya bahasa artikel"
                    className="w-full min-h-[40px] px-3 py-2 text-xs bg-white border border-[#EAECF0] rounded-xl outline-none"
                    options={[
                      {
                        value:
                          'Santai tapi Profesional (Rekomendasi) — Akrab, hangat, mudah dipahami, tidak kaku, dan tetap berbobot kredibel.',
                        label:
                          'Santai tapi Profesional (Rekomendasi) — Akrab, hangat, mudah dipahami, tidak kaku, dan tetap berbobot kredibel.',
                      },
                      {
                        value:
                          'Formal & Korporat — Tegas, terstruktur, dan berwibawa untuk segmen B2B.',
                        label:
                          'Formal & Korporat — Tegas, terstruktur, dan berwibawa untuk segmen B2B.',
                      },
                      {
                        value:
                          'Storytelling & Edukatif — Mengalir dengan studi kasus praktis dan contoh nyata.',
                        label:
                          'Storytelling & Edukatif — Mengalir dengan studi kasus praktis dan contoh nyata.',
                      },
                      {
                        value:
                          'Singkat, Padat & To-the-Point — Langsung ke inti solusi dan langkah aksi.',
                        label:
                          'Singkat, Padat & To-the-Point — Langsung ke inti solusi dan langkah aksi.',
                      },
                    ]}
                  />
                  <p className="text-[11px] text-[#667085]">
                    Pilih karakter gaya penyampaian artikel untuk branding bisnis dan kenyamanan pembaca.
                  </p>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#F9FAFB] border border-[#EAECF0] space-y-2.5">
                <div className="text-xs font-bold text-[#101828]">Status artikel (mode otomatis)</div>
                <div className="flex flex-wrap items-center gap-5 text-xs text-[#344054]">
                  {[
                    { id: 'draft' as const, label: 'Draft' },
                    { id: 'scheduled' as const, label: 'Terjadwal' },
                    { id: 'published' as const, label: 'Langsung terbit' },
                  ].map((opt) => (
                    <label key={opt.id} className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="promptStatusMode"
                        checked={promptStatusMode === opt.id}
                        onChange={() => {
                          setPromptStatusMode(opt.id);
                          setImportMode(opt.id);
                        }}
                        className="text-[var(--brand-accent)] accent-[var(--brand-accent)]"
                      />
                      <span className="font-medium">{opt.label}</span>
                    </label>
                  ))}
                </div>
                <p className="text-[11px] text-[#667085]">
                  Artikel baru diterbitkan/dijadwalkan setelah tulisan dan gambarnya selesai.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-[#344054]">
                    Artikel per batch
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={batchSize}
                      onChange={(e) => setBatchSize(Math.max(1, Number(e.target.value) || 10))}
                      className="w-20 min-h-[38px] px-3 py-1.5 text-sm border border-[#EAECF0] rounded-xl bg-white outline-none"
                    />
                    {[5, 10, 15, 20].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setBatchSize(preset)}
                        className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                          batchSize === preset
                            ? 'border-[var(--brand-accent)] text-[var(--brand-accent)] bg-orange-50'
                            : 'border-[#EAECF0] text-[#344054] bg-white hover:bg-[#F9FAFB]'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                  <p className="text-[11px] text-[#667085]">
                    Disarankan <strong>10 artikel per batch</strong>. Setiap batch dikerjakan di chat AI baru pada mode manual.
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-semibold text-[#344054]">Format file dari AI</div>
                  <div className="space-y-2 text-xs">
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="radio"
                        name="aiFileFormat"
                        checked={aiFileFormat === 'batch'}
                        onChange={() => setAiFileFormat('batch')}
                        className="mt-0.5 accent-[var(--brand-accent)]"
                      />
                      <div>
                        <div className="font-semibold text-[#101828]">
                          1 file berisi semua artikel per batch
                        </div>
                        <div className="text-[11px] text-[#667085]">
                          Disarankan, sekali upload langsung banyak artikel
                        </div>
                      </div>
                    </label>
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="radio"
                        name="aiFileFormat"
                        checked={aiFileFormat === 'single'}
                        onChange={() => setAiFileFormat('single')}
                        className="mt-0.5 accent-[var(--brand-accent)]"
                      />
                      <div>
                        <div className="font-semibold text-[#101828]">1 file per artikel</div>
                        <div className="text-[11px] text-[#667085]">
                          AI menulis satu per satu, ketik &quot;lanjut&quot;
                        </div>
                      </div>
                    </label>
                  </div>
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setShowManualPromptBox((v) => !v)}
                    className="min-h-[40px] px-4 py-2 rounded-xl border border-[#EAECF0] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#101828] cursor-pointer"
                  >
                    {showManualPromptBox ? 'Tutup Prompt Manual' : 'Buat Prompt Artikel (Manual)'}
                  </button>

                  <button
                    type="button"
                    disabled={aiRunningTask === 'generate_articles'}
                    onClick={async () => {
                      const kws =
                        parsedFinalItems.length > 0
                          ? parsedFinalItems
                          : config.keywords.map((k) => `${k.keyword} (${k.funnel || 'TOFU'})`);
                      if (kws.length === 0) {
                        onNotify?.('Tambahkan kata kunci dulu di Langkah 2 atau kolom di atas.');
                        return;
                      }
                      const targetSlice = kws.slice(0, batchSize);
                      if (hasLiveAiConfig) {
                        try {
                          const batchPrompt = `${effectivePrompt}\n\nBuat artikel khusus untuk daftar kata kunci batch ini saja:\n${targetSlice
                            .map((k, i) => `${i + 1}. ${k}`)
                            .join('\n')}`;
                          const res = await callAiExecute('generate_articles', batchPrompt);
                          if (res.content) {
                            const cleaned = res.content
                              .replace(/^```json\s*/i, '')
                              .replace(/^```\s*/i, '')
                              .replace(/```$/i, '')
                              .trim();
                            setRawJsonInput(cleaned);
                            setImportMode(promptStatusMode);
                            setActiveTab(promptStatusMode === 'scheduled' ? 'queue' : 'upload');
                            onNotify?.('Artikel berhasil dibuat oleh AI! Periksa pratinjau lalu klik Import.');
                            return;
                          }
                        } catch (err: unknown) {
                          setError(err instanceof Error ? err.message : 'Gagal membuat artikel via AI');
                          return;
                        }
                      }

                      const starterJson = targetSlice.map((raw) => {
                        const m = raw.match(/^(.*?)\s*\((BOFU|MOFU|TOFU)\)\s*$/i);
                        const kw = (m ? m[1] : raw).trim();
                        const cat =
                          promptCategory === 'auto' ? 'Business Growth' : promptCategory;
                        return {
                          title: kw.charAt(0).toUpperCase() + kw.slice(1),
                          summary: `Panduan lengkap membahas ${kw} untuk pembaca ${
                            config.siteProfile.siteName || 'Sardeka'
                          }.`,
                          content: `<h2>Pengenalan ${kw}</h2><p>Artikel draf untuk kata kunci <strong>${kw}</strong>. Lengkapi isi artikel atau ganti dengan hasil generate AI.</p>`,
                          category: cat,
                          tags: [kw.split(' ')[0] || 'SEO', 'DagangRank'],
                          focusKeyphrase: kw,
                        };
                      });
                      setRawJsonInput(JSON.stringify(starterJson, null, 2));
                      setImportMode(promptStatusMode);
                      setActiveTab(promptStatusMode === 'scheduled' ? 'queue' : 'upload');
                      onNotify?.(
                        `Draf JSON untuk ${starterJson.length} kata kunci disiapkan. Periksa lalu impor!`
                      );
                    }}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    <Sparkles className={`w-3.5 h-3.5 ${aiRunningTask === 'generate_articles' ? 'animate-spin' : ''}`} />
                    {aiRunningTask === 'generate_articles'
                      ? 'Membuat Artikel via AI...'
                      : 'Mulai Buat Artikel Otomatis'}
                  </button>
                </div>
                <p className="text-[11px] text-[#667085]">
                  Mode otomatis: setiap kata kunci menjadi satu artikel draft siap review/impor. Pengaturan artikel per batch dan format file berlaku untuk mode manual.
                </p>
              </div>

              {showManualPromptBox && (
                <div className="p-4 rounded-xl bg-[#0C111D] text-slate-200 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-300">
                      Prompt Artikel Manual (Siap Copy)
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopy(effectivePrompt, 'prompt')}
                      className="px-3 py-1.5 rounded-lg bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-[11px] font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {copiedField === 'prompt' ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {copiedField === 'prompt' ? 'Prompt Tersalin' : 'Copy Prompt'}
                    </button>
                  </div>
                  <pre className="text-xs font-mono text-slate-300 whitespace-pre-wrap leading-relaxed overflow-x-auto">
                    {effectivePrompt}
                  </pre>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* TAB 5: UPLOAD JSON (LANGKAH 5 DARI 5) */}
      {activeTab === 'upload' && (() => {
        const handleJsonFiles = async (fileList: FileList | null) => {
          if (!fileList || fileList.length === 0) return;
          const files = Array.from(fileList).slice(0, 20);
          const merged: unknown[] = [];
          const names: string[] = [];
          for (const f of files) {
            try {
              const txt = await f.text();
              const cleaned = txt
                .replace(/^```json\s*/i, '')
                .replace(/^```\s*/i, '')
                .replace(/```$/i, '')
                .trim();
              const parsed = JSON.parse(cleaned);
              if (Array.isArray(parsed)) merged.push(...parsed);
              else if (Array.isArray(parsed?.articles)) merged.push(...parsed.articles);
              else if (parsed && typeof parsed === 'object') merged.push(parsed);
              names.push(f.name);
            } catch {
              setError(`File "${f.name}" bukan JSON yang valid.`);
            }
          }
          if (merged.length > 0) {
            setRawJsonInput(JSON.stringify(merged, null, 2));
            setUploadedFileNames(names);
            onNotify?.(`${merged.length} artikel terbaca dari ${names.length} file JSON.`);
          }
        };

        return (
          <div className="space-y-5">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--brand-accent)]">
                LANGKAH 5 DARI 5
              </div>
              <h2 className="text-xl font-extrabold tracking-tight text-[#101828] mt-0.5">
                Upload JSON
              </h2>
              <p className="text-xs text-[#667085] mt-0.5">
                Impor file JSON hasil generator jika memakai chat AI manual.
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#101828]">Upload File JSON</h3>
                <button
                  type="button"
                  onClick={() => setShowRawJsonPaste((v) => !v)}
                  className="text-xs font-semibold text-[var(--brand-accent)] hover:underline cursor-pointer"
                >
                  {showRawJsonPaste ? 'Sembunyikan Editor JSON' : 'Atau Tempel Teks JSON Manual'}
                </button>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#344054]">File JSON</label>
                <label
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDraggingJson(true);
                  }}
                  onDragLeave={() => setIsDraggingJson(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDraggingJson(false);
                    void handleJsonFiles(e.dataTransfer.files);
                  }}
                  className={`block cursor-pointer rounded-2xl border-2 border-dashed p-8 text-center transition-colors ${
                    isDraggingJson
                      ? 'border-[var(--brand-accent)] bg-orange-50/50'
                      : 'border-[#EAECF0] bg-[#F9FAFB] hover:border-slate-300'
                  }`}
                >
                  <input
                    type="file"
                    multiple
                    accept=".json,application/json"
                    className="hidden"
                    onChange={(e) => {
                      void handleJsonFiles(e.target.files);
                      e.target.value = '';
                    }}
                  />
                  <div className="flex flex-col items-center gap-1.5">
                    <Upload className="w-5 h-5 text-[#667085]" />
                    <div className="text-xs font-semibold text-[#101828]">
                      Seret file JSON ke sini, atau{' '}
                      <span className="text-[var(--brand-accent)] underline">pilih file</span>
                    </div>
                    <p className="text-[11px] text-[#667085]">
                      Satu file bisa berisi banyak artikel (format batch) atau satu artikel. Bisa memilih banyak file sekaligus (maksimal 20 file).
                    </p>
                    {uploadedFileNames.length > 0 && (
                      <div className="mt-2 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-700">
                        File terpilih: {uploadedFileNames.join(', ')}
                      </div>
                    )}
                  </div>
                </label>
              </div>

              {(showRawJsonPaste || rawJsonInput.trim() !== '') && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-[#344054]">
                    Isi JSON <span className="font-normal text-[#667085]">(dapat diedit langsung)</span>
                  </label>
                  <textarea
                    rows={7}
                    value={rawJsonInput}
                    onChange={(e) => setRawJsonInput(e.target.value)}
                    placeholder='[{"title": "Judul Artikel", "content": "<p>Isi artikel...</p>", "category": "Business Growth"}]'
                    className="w-full p-3.5 text-xs font-mono bg-[#F9FAFB] border border-[#EAECF0] focus:border-[var(--brand-accent)] focus:bg-white rounded-xl outline-none"
                  />
                </div>
              )}

              {parsedJsonPreview.parseError && (
                <p className="text-xs text-rose-600">{parsedJsonPreview.parseError}</p>
              )}

              <div className="space-y-1.5 max-w-sm">
                <label className="block text-xs font-semibold text-[#344054]">Kategori</label>
                <CustomSelect
                  value={uploadCategory}
                  onChange={setUploadCategory}
                  ariaLabel="Kategori upload"
                  className="w-full min-h-[40px] px-3 py-2 text-xs bg-white border border-[#EAECF0] rounded-xl outline-none"
                  options={[
                    { value: 'auto', label: '— Dipilih AI sesuai isi artikel —' },
                    ...categoryOptions.map((cat) => ({ value: cat, label: cat })),
                  ]}
                />
                <p className="text-[11px] text-[#667085]">
                  Jika dipilih, semua artikel masuk ke kategori ini (mengabaikan kategori di JSON).
                </p>
              </div>

              <div className="p-4 rounded-xl bg-[#F9FAFB] border border-[#EAECF0] space-y-2.5">
                <div className="text-xs font-bold text-[#101828]">Status artikel</div>
                <div className="flex flex-wrap items-center gap-5 text-xs text-[#344054]">
                  {[
                    { id: 'draft' as const, label: 'Draft' },
                    { id: 'scheduled' as const, label: 'Terjadwal' },
                    { id: 'published' as const, label: 'Langsung terbit' },
                  ].map((opt) => (
                    <label key={opt.id} className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="uploadStatusMode"
                        checked={importMode === opt.id}
                        onChange={() => setImportMode(opt.id)}
                        className="accent-[var(--brand-accent)]"
                      />
                      <span className="font-medium">{opt.label}</span>
                    </label>
                  ))}
                </div>
                <p className="text-[11px] text-[#667085]">
                  Artikel baru diterbitkan/dijadwalkan setelah proses impor selesai.
                </p>
              </div>

              <label className="inline-flex items-center gap-2.5 text-xs text-[#344054] cursor-pointer">
                <input
                  type="checkbox"
                  checked={overwriteDrafts}
                  onChange={(e) => setOverwriteDrafts(e.target.checked)}
                  className="rounded border-slate-300 accent-[var(--brand-accent)]"
                />
                <span>
                  Timpa draft yang sudah ada dengan judul/slug yang sama (artikel yang sudah terbit tidak pernah ditimpa)
                </span>
              </label>

              <div className="flex flex-wrap items-center gap-3">
                {importMode === 'scheduled' ? (
                  <button
                    type="button"
                    disabled={parsedJsonPreview.items.length === 0}
                    onClick={() => setActiveTab('queue')}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    <CalendarClock className="w-4 h-4" />
                    Atur Jadwal di Antrean Otomatis ({parsedJsonPreview.items.length})
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={importing || parsedJsonPreview.items.length === 0}
                    onClick={() => void handleImportSubmit(importMode)}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    <Upload className="w-4 h-4" />
                    {importing
                      ? 'Mengimpor...'
                      : parsedJsonPreview.items.length > 0
                        ? `Import ${parsedJsonPreview.items.length} Artikel`
                        : 'Import Artikel'}
                  </button>
                )}
              </div>

              {parsedJsonPreview.items.length > 0 && (
                <div className="space-y-2 border-t border-[#EAECF0] pt-4">
                  <div className="text-xs font-bold text-[#101828]">
                    Pratinjau Siap Impor ({parsedJsonPreview.items.length} artikel)
                  </div>
                  <div className="divide-y divide-[#EAECF0] border border-[#EAECF0] rounded-xl overflow-hidden max-h-60 overflow-y-auto">
                    {parsedJsonPreview.items.map((art, i) => (
                      <div key={i} className="px-4 py-2.5 text-xs flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-semibold text-[#101828] truncate">{art.title}</p>
                          <p className="text-[11px] text-[#667085] truncate">
                            Kategori: {uploadCategory !== 'auto' ? uploadCategory : art.category || 'Business Growth'}
                            {art.focusKeyphrase ? ` • Keyphrase: ${art.focusKeyphrase}` : ''}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* TAB 6: ANTREAN OTOMATIS */}
      {activeTab === 'queue' && (() => {
        const articleLogs = logs.filter(
          (l) => l.source === 'json_import' || l.source === 'inbound_article'
        );
        const draftReadyCount = articleLogs.filter(
          (l) => l.success && l.articleStatus === 'draft'
        ).length;
        const waitingCount = parsedJsonPreview.items.length + scheduledArticles.length;
        const failedCount = articleLogs.filter((l) => !l.success).length;
        const totalQueueCount = Math.max(articleLogs.length, scheduledArticles.length) + parsedJsonPreview.items.length;

        return (
          <div className="space-y-5">
            <div>
              <h2 className="text-xl font-extrabold tracking-tight text-[#101828]">
                Antrean Otomatis
              </h2>
              <p className="text-xs text-[#667085] mt-0.5">
                Pantau pembuatan dan penjadwalan artikel yang sedang berjalan.
              </p>
            </div>

            <div className="px-4 py-2.5 rounded-xl bg-white border border-[#EAECF0] text-xs text-[#475467]">
              Scheduler server aktif. Artikel berstatus <strong>Terjadwal</strong> akan otomatis diterbitkan sesuai jadwal WIB.
            </div>

            {/* 5 KPI Summary + Toolbar */}
            <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div className="p-3.5 rounded-xl border border-[#EAECF0] bg-[#F9FAFB]">
                  <div className="text-[11px] text-[#667085]">Total artikel</div>
                  <div className="text-xl font-extrabold text-[#101828] mt-1">{totalQueueCount}</div>
                </div>
                <div className="p-3.5 rounded-xl border border-[#EAECF0] bg-[#F9FAFB]">
                  <div className="text-[11px] text-[#667085]">Draft siap</div>
                  <div className="text-xl font-extrabold text-emerald-600 mt-1">{draftReadyCount}</div>
                </div>
                <div className="p-3.5 rounded-xl border border-[#EAECF0] bg-[#F9FAFB]">
                  <div className="text-[11px] text-[#667085]">Dalam proses / menunggu</div>
                  <div className="text-xl font-extrabold text-[#101828] mt-1">{waitingCount}</div>
                </div>
                <div className="p-3.5 rounded-xl border border-[#EAECF0] bg-[#F9FAFB]">
                  <div className="text-[11px] text-[#667085]">Gagal</div>
                  <div className="text-xl font-extrabold text-rose-600 mt-1">{failedCount}</div>
                </div>
                <div className="p-3.5 rounded-xl border border-[#EAECF0] bg-[#F9FAFB]">
                  <div className="text-[11px] text-[#667085]">Dilewati</div>
                  <div className="text-xl font-extrabold text-[#101828] mt-1">0</div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void loadIntegration()}
                  className="min-h-[36px] px-3.5 py-1.5 rounded-xl border border-[#EAECF0] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#101828] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                  Muat Ulang Status
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('upload')}
                  className="min-h-[36px] px-3.5 py-1.5 rounded-xl border border-[#EAECF0] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#101828] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Tambah dari Upload JSON
                </button>
                <button
                  type="button"
                  disabled={queueActionLoading === 'publish-scheduled'}
                  onClick={() => void handlePublishScheduledNow()}
                  className="min-h-[36px] px-3.5 py-1.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-xs font-semibold text-emerald-700 inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {queueActionLoading === 'publish-scheduled' ? 'Memproses...' : 'Jalankan Scheduler Sekarang'}
                </button>
                <button
                  type="button"
                  disabled={logs.length === 0}
                  onClick={handleExportLogsCSV}
                  className="min-h-[36px] px-4 py-1.5 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download Excel
                </button>
              </div>
            </div>

            {/* Staggered Schedule Controls for Pending JSON */}
            {parsedJsonPreview.items.length > 0 && (
              <div className="bg-white rounded-2xl border border-orange-200 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-[#101828]">
                      Jadwalkan {parsedJsonPreview.items.length} Artikel dari Upload JSON
                    </h3>
                    <p className="text-xs text-[#667085]">
                      Atur waktu mulai tayang WIB dan jeda jam antar artikel.
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-[#344054]">Mulai Tayang (WIB)</label>
                    <CustomDatePicker
                      mode="datetime"
                      value={queueStartAt}
                      onChange={setQueueStartAt}
                      ariaLabel="Mulai Tayang (WIB)"
                      placeholder="Pilih tanggal & jam WIB"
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
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => void handleImportSubmit('scheduled')}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  <CalendarClock className="w-4 h-4" />
                  {importing
                    ? 'Menjadwalkan...'
                    : `Jadwalkan ${parsedJsonPreview.items.length} Artikel ke Antrean`}
                </button>
              </div>
            )}

            {/* Scheduled Articles in CMS */}
            {scheduledArticles.length > 0 && (
              <div className="bg-white rounded-2xl border border-[#EAECF0] overflow-hidden">
                <div className="px-4 py-3 border-b border-[#EAECF0] bg-[#F9FAFB] flex items-center justify-between">
                  <span className="text-xs font-bold text-[#101828]">
                    Artikel Terjadwal Aktif di CMS ({scheduledArticles.length})
                  </span>
                  <span className="text-[11px] text-[#667085]">Siap tayang otomatis</span>
                </div>
                <div className="divide-y divide-[#EAECF0]">
                  {scheduledArticles.map((art) => (
                    <div key={art.id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <div className="font-semibold text-[#101828] truncate">{art.title}</div>
                        <div className="text-[11px] text-[#667085]">
                          {art.category} • Jadwal: {formatDate(art.scheduledAt)}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={queueActionLoading === art.id}
                          onClick={() => void handlePublishSingleArticle(art.id)}
                          className="px-2.5 py-1 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-[11px] font-semibold text-emerald-700 cursor-pointer disabled:opacity-50"
                        >
                          Terbitkan Sekarang
                        </button>
                        <button
                          type="button"
                          disabled={queueActionLoading === art.id}
                          onClick={() => void handleDeleteScheduledArticle(art.id)}
                          className="px-2.5 py-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-[11px] font-semibold text-rose-700 cursor-pointer disabled:opacity-50"
                        >
                          Hapus
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Queue Table */}
            <div className="bg-white rounded-2xl border border-[#EAECF0] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#EAECF0] bg-[#F9FAFB] text-[11px] font-semibold text-[#667085]">
                      <th className="py-3 px-4">Kata kunci / Sumber</th>
                      <th className="py-3 px-3">Status</th>
                      <th className="py-3 px-4">Judul</th>
                      <th className="py-3 px-3">Terbit</th>
                      <th className="py-3 px-4">Catatan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EAECF0]">
                    {parsedJsonPreview.items.map((item, idx) => (
                      <tr key={`pending_${idx}`} className="bg-orange-50/20">
                        <td className="py-3 px-4 font-medium text-[#101828]">
                          {item.focusKeyphrase || item.category || 'JSON Batch'}
                        </td>
                        <td className="py-3 px-3">
                          <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-[11px] font-semibold">
                            Menunggu Jadwal
                          </span>
                        </td>
                        <td className="py-3 px-4 font-semibold text-[var(--brand-accent)]">{item.title}</td>
                        <td className="py-3 px-3 text-[#667085]">Belum dijadwalkan</td>
                        <td className="py-3 px-4 text-[#667085]">Siap masuk antrean</td>
                      </tr>
                    ))}
                    {articleLogs.length === 0 && parsedJsonPreview.items.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 px-4 text-center text-xs text-[#667085]">
                          Belum ada artikel dalam antrean. Impor artikel melalui tab{' '}
                          <button
                            type="button"
                            onClick={() => setActiveTab('upload')}
                            className="font-semibold text-[var(--brand-accent)] underline cursor-pointer"
                          >
                            Upload JSON
                          </button>
                          .
                        </td>
                      </tr>
                    ) : (
                      articleLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-[#F9FAFB]">
                          <td className="py-3 px-4 text-[#344054]">{log.source}</td>
                          <td className="py-3 px-3">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                                !log.success
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : log.articleStatus === 'published'
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : log.articleStatus === 'scheduled'
                                      ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              }`}
                            >
                              {!log.success
                                ? 'Gagal'
                                : log.articleStatus === 'published'
                                  ? 'Terbit'
                                  : log.articleStatus === 'scheduled'
                                    ? 'Terjadwal'
                                    : 'Draft siap'}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-semibold text-[#101828]">
                            {log.articleTitle || '—'}
                          </td>
                          <td className="py-3 px-3 text-[#667085]">{formatDate(log.timestamp)}</td>
                          <td className="py-3 px-4 text-[#667085]">{log.message}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <p className="text-[11px] text-[#667085]">
              Menghapus atau menyegarkan daftar antrean tidak menghapus draft artikel yang sudah tersimpan di CMS.
            </p>
          </div>
        );
      })()}

      {/* TAB 7: RIWAYAT & EXCEL */}
      {activeTab === 'history' && (
        <div className="bg-white rounded-2xl border border-[#EAECF0] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#EAECF0] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[#101828]">Riwayat & Export Excel (CSV)</h3>
              <p className="text-xs text-[#667085]">
                30 aktivitas terakhir dari Upload JSON, Antrean Otomatis, dan API DagangRank AI.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={logs.length === 0}
                onClick={handleExportLogsCSV}
                className="min-h-[36px] px-3 py-1.5 rounded-xl border border-[#EAECF0] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#344054] inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export Excel (CSV)
              </button>
              <button
                type="button"
                onClick={() => void loadIntegration()}
                className="min-h-[36px] px-3 py-1.5 rounded-xl border border-[#EAECF0] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#344054] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>
          </div>

          {logs.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#667085]">Belum ada aktivitas yang tercatat.</div>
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

      {/* TAB 8: GENERATOR GAMBAR MANDIRI */}
      {activeTab === 'images' && (() => {
        const rawKey = config.dagangBotApiKey || '';
        const maskedKey =
          rawKey.length > 8
            ? `${rawKey.slice(0, 4)}••••${rawKey.slice(-4)}`
            : rawKey
              ? '••••••••'
              : '';

        return (
          <div className="space-y-5">
            <div>
              <h2 className="text-xl font-extrabold tracking-tight text-[#101828]">
                Generator Gambar Mandiri
              </h2>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_380px] gap-5 items-start">
              {/* LEFT: Buat Gambar Baru */}
              <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 sm:p-6 space-y-5">
                <div>
                  <h3 className="text-sm font-bold text-[#101828]">Buat Gambar Baru</h3>
                  <p className="text-xs text-[#667085] mt-0.5">
                    Masukkan instruksi gambar dari brief artikel atau tulis deskripsi sendiri. Gambar siap diproses dalam format WebP berukuran ringkas.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-[#344054]">
                    Instruksi / prompt gambar
                  </label>
                  <textarea
                    rows={4}
                    value={imgKeyword}
                    onChange={(e) => setImgKeyword(e.target.value)}
                    placeholder="Contoh: Buat gambar teknisi sedang membersihkan filter AC dengan teliti di rumah modern, pencahayaan alami terang, gaya foto realistis editorial, tanpa teks tanpa watermark"
                    className="w-full p-3.5 text-xs bg-white border border-[#EAECF0] focus:border-[var(--brand-accent)] rounded-xl outline-none"
                  />
                  <p className="text-[11px] text-[#667085]">
                    Tips: Anda bisa menyalin instruksi gambar dari brief artikel lalu menempelkannya (paste) di sini.
                  </p>
                </div>

                <div className="divide-y divide-[#EAECF0] border-t border-[#EAECF0] text-xs">
                  {/* API key row */}
                  <div className="py-3.5 grid grid-cols-1 sm:grid-cols-[150px_minmax(0,1fr)] gap-2 items-start">
                    <span className="font-semibold text-[#344054] pt-1">API key</span>
                    <div className="space-y-1.5">
                      {rawKey ? (
                        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800">
                          <span className="font-mono font-semibold">
                            ✓ DagangBot · {maskedKey}
                          </span>
                          <span className="text-[11px] text-emerald-700">dari Pengaturan</span>
                        </div>
                      ) : (
                        <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800">
                          Belum ada API Key DagangBot tersimpan di Pengaturan.
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => setActiveTab('settings')}
                        className="text-[11px] font-semibold text-[var(--brand-accent)] hover:underline cursor-pointer"
                      >
                        Pakai key lain / Kelola di Pengaturan
                      </button>
                    </div>
                  </div>

                  {/* Model gambar row */}
                  <div className="py-3.5 grid grid-cols-1 sm:grid-cols-[150px_minmax(0,1fr)] gap-2 items-start">
                    <span className="font-semibold text-[#344054] pt-2">Model gambar</span>
                    <div className="space-y-1">
                      <CustomSelect
                        value={imgModel}
                        onChange={setImgModel}
                        ariaLabel="Model gambar"
                        className="w-full min-h-[38px] px-3 py-1.5 text-xs bg-white border border-[#EAECF0] rounded-xl outline-none"
                        options={[
                          { value: 'dagangbot', label: 'Ikuti model DagangBot (dagangbot)' },
                          { value: 'manual', label: 'Mode Prompt Manual (Copy ke AI Eksternal)' },
                        ]}
                      />
                      <p className="text-[11px] text-[#667085]">
                        Otomatis memakai konfigurasi DagangBot dari Pengaturan.
                      </p>
                    </div>
                  </div>

                  {/* Rasio & orientasi row */}
                  <div className="py-3.5 grid grid-cols-1 sm:grid-cols-[150px_minmax(0,1fr)] gap-2 items-start">
                    <span className="font-semibold text-[#344054] pt-2">Rasio &amp; orientasi</span>
                    <div className="space-y-1">
                      <CustomSelect
                        value={imgRatio}
                        onChange={setImgRatio}
                        ariaLabel="Rasio & orientasi gambar"
                        className="w-full min-h-[38px] px-3 py-1.5 text-xs bg-white border border-[#EAECF0] rounded-xl outline-none"
                        options={[
                          {
                            value: 'Landscape 16:9 (Rekomendasi Blog & Thumbnail)',
                            label: 'Landscape 16:9 (Rekomendasi Blog & Thumbnail)',
                          },
                          { value: 'Square 1:1 (Sosial Media)', label: 'Square 1:1 (Sosial Media)' },
                          {
                            value: 'Portrait 4:5 (Mobile / Reels)',
                            label: 'Portrait 4:5 (Mobile / Reels)',
                          },
                        ]}
                      />
                      <p className="text-[11px] text-[#667085]">
                        Untuk blog artikel dan featured image, sangat direkomendasikan{' '}
                        <strong>Landscape 16:9</strong>.
                      </p>
                    </div>
                  </div>

                  {/* Kualitas row */}
                  <div className="py-3.5 grid grid-cols-1 sm:grid-cols-[150px_minmax(0,1fr)] gap-2 items-start">
                    <span className="font-semibold text-[#344054] pt-2">Kualitas</span>
                    <CustomSelect
                      value={imgQuality}
                      onChange={setImgQuality}
                      ariaLabel="Kualitas gambar"
                      className="w-full min-h-[38px] px-3 py-1.5 text-xs bg-white border border-[#EAECF0] rounded-xl outline-none"
                      options={[
                        {
                          value: 'Sedang (Rekomendasi - Cepat & Tajam)',
                          label: 'Sedang (Rekomendasi - Cepat & Tajam)',
                        },
                        { value: 'Tinggi (Detail Maksimal)', label: 'Tinggi (Detail Maksimal)' },
                      ]}
                    />
                  </div>
                </div>

                <div className="pt-1 flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={aiRunningTask === 'generate_image'}
                    onClick={async () => {
                      const desc =
                        imgKeyword.trim() ||
                        config.keywords[0]?.keyword ||
                        config.siteProfile.niche ||
                        'ilustrasi bisnis modern';
                      const fullPrompt = `${desc}. Rasio: ${imgRatio}. Kualitas: ${imgQuality}. Gaya: ${imgStyle}. Tanpa teks, tanpa watermark, format WebP siap pakai.`;
                      setImgGeneratedPromptOutput(fullPrompt);

                      if (hasLiveAiConfig && imgModel !== 'manual') {
                        const size = imgRatio.includes('1:1')
                          ? '1024x1024'
                          : imgRatio.includes('4:5')
                            ? '1024x1280'
                            : '1792x1024';
                        try {
                          const res = await callAiExecute('generate_image', fullPrompt, undefined, size);
                          if (res.imageUrl) {
                            let finalImgUrl = res.imageUrl;
                            if (
                              /^data:image\/(?!webp)[a-z0-9.+-]+;base64,/i.test(res.imageUrl)
                            ) {
                              const rawFile = await fileFromDataUrl(
                                res.imageUrl,
                                'dagangbot-cover'
                              );
                              const uploaded = await uploadImageAsWebP(rawFile, {
                                authToken: token,
                              });
                              finalImgUrl = uploaded.url;
                            }
                            setImgPreviewUrl(finalImgUrl);
                            onNotify?.('Gambar berhasil digenerate via API!');
                            return;
                          }
                        } catch (err: unknown) {
                          setError(err instanceof Error ? err.message : 'Gagal generate gambar via API');
                          return;
                        }
                      }

                      onNotify?.('Prompt gambar siap disalin di panel Hasil.');
                    }}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    <ImageIcon className={`w-4 h-4 ${aiRunningTask === 'generate_image' ? 'animate-pulse' : ''}`} />
                    {aiRunningTask === 'generate_image' ? 'Membuat Gambar...' : 'Generate Gambar Sekarang'}
                  </button>
                </div>
              </div>

              {/* RIGHT: Hasil */}
              <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 space-y-4">
                <h3 className="text-sm font-bold text-[#101828]">Hasil</h3>

                <div className="rounded-xl border-2 border-dashed border-[#EAECF0] bg-[#F9FAFB] min-h-[210px] flex flex-col items-center justify-center p-4 text-center overflow-hidden">
                  {imgPreviewUrl ? (
                    <img
                      src={imgPreviewUrl}
                      alt="Hasil Gambar Cover"
                      className="w-full aspect-video object-cover rounded-lg"
                    />
                  ) : (
                    <div className="space-y-2 text-[#667085]">
                      <ImageIcon className="w-6 h-6 mx-auto text-slate-400" />
                      <p className="text-xs">
                        Gambar WebP hasil generate atau pratinjau URL akan tampil di sini.
                      </p>
                    </div>
                  )}
                </div>

                {(imgGeneratedPromptOutput || imgKeyword.trim()) && (
                  <div className="p-3 rounded-xl bg-[#0C111D] text-slate-200 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-300">
                        Prompt Gambar Siap Pakai
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopy(
                            imgGeneratedPromptOutput || generatedImagePrompt,
                            'imgPrompt'
                          )
                        }
                        className="px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-[10px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedField === 'imgPrompt' ? (
                          <Check className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        Copy
                      </button>
                    </div>
                    <p className="text-[11px] font-mono text-slate-300 leading-relaxed">
                      {imgGeneratedPromptOutput || generatedImagePrompt}
                    </p>
                  </div>
                )}

                <div className="space-y-1.5 pt-2 border-t border-[#EAECF0]">
                  <label className="block text-[11px] font-semibold text-[#344054]">
                    Pratinjau / Uji URL Gambar Cover
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="url"
                      value={imgPreviewUrl}
                      onChange={(e) => setImgPreviewUrl(e.target.value)}
                      placeholder="https://images.unsplash.com/..."
                      className="flex-1 min-h-[38px] px-3 py-1.5 text-xs bg-[#F9FAFB] border border-[#EAECF0] rounded-xl outline-none"
                    />
                    <button
                      type="button"
                      disabled={!imgPreviewUrl}
                      onClick={() => void handleCopy(imgPreviewUrl, 'imgUrl')}
                      className="min-h-[38px] px-3 rounded-xl border border-[#EAECF0] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#344054] inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
                    >
                      {copiedField === 'imgUrl' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      Copy URL
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* TAB 9: PENGATURAN (API KEY & TOKEN) */}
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
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-[var(--brand-accent)] flex items-center justify-center shrink-0">
                  <Bot className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-[#101828]">API Key Akun DagangRank AI</h2>
                  <p className="text-xs text-[#667085] mt-0.5">
                    Simpan API Key dari dashboard DagangRank AI / Dagang Bot agar admin dapat melihat (Show/Hide), menyalin, dan mengelolanya dari satu tempat.
                  </p>
                </div>
              </div>
              <span
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${config.dagangBotApiKey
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
                  API Key / Token DagangRank AI
                </label>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <input
                      type={showDagangKey ? 'text' : 'password'}
                      value={config.dagangBotApiKey}
                      onChange={(e) =>
                        setConfig((prev) => ({ ...prev, dagangBotApiKey: e.target.value }))
                      }
                      placeholder="Tempel API Key dari dashboard DagangRank..."
                      className="w-full min-h-[42px] pl-3.5 pr-10 py-2 text-sm font-mono bg-[#F9FAFB] border border-[#EAECF0] focus:border-[var(--brand-accent)] focus:bg-white rounded-xl outline-none"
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
                  URL Endpoint API DagangRank (Opsional)
                </label>
                <input
                  type="url"
                  value={config.dagangBotEndpointUrl || ''}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, dagangBotEndpointUrl: e.target.value }))
                  }
                  placeholder="https://api.dagangbot.com/..."
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-[#F9FAFB] border border-[#EAECF0] focus:border-[var(--brand-accent)] focus:bg-white rounded-xl outline-none"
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
                  placeholder="DagangRank AI"
                  className="w-full min-h-[40px] px-3 py-2 text-sm bg-[#F9FAFB] border border-[#EAECF0] focus:border-[var(--brand-accent)] focus:bg-white rounded-xl outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#344054]">
                  Status Default Artikel Masuk
                </label>
                <CustomSelect
                  value={config.autoPublishAllowed ? config.defaultStatus : 'draft'}
                  disabled={!config.autoPublishAllowed}
                  onChange={(val) =>
                    setConfig((prev) => ({
                      ...prev,
                      defaultStatus: val === 'published' ? 'published' : 'draft',
                    }))
                  }
                  ariaLabel="Status Default Artikel Masuk"
                  className="w-full min-h-[40px] px-3 py-2 text-sm bg-[#F9FAFB] border border-[#EAECF0] rounded-xl outline-none disabled:opacity-60"
                  options={[
                    { value: 'draft', label: 'Draf (Review dulu)' },
                    { value: 'published', label: 'Langsung Terbit (Published)' },
                  ]}
                />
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
                  className="rounded border-slate-300 text-[var(--brand-accent)]"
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
                        'API Key DagangRank dihapus.'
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
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
                </button>
              </div>
            </div>
          </form>

          {/* Token API Blog untuk DagangRank AI */}
          <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-[#101828]">
                    Token API Artikel Otomatis (Untuk DagangRank AI)
                  </h2>
                  <p className="text-xs text-[#667085] mt-0.5">
                    Token rahasia blog ini agar DagangRank AI / Dagang Bot dapat mengirim artikel otomatis ke{' '}
                    <code className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 font-mono">
                      POST /api/integrations/dagangbot/articles
                    </code>
                    .
                  </p>
                </div>
              </div>
              <span
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${config.blogApiToken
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
                className="min-h-[42px] px-4 rounded-xl bg-[var(--brand-accent)] hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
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
                  Contoh Request API untuk DagangRank AI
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

      <ConfirmModal
        isOpen={Boolean(confirmState)}
        title={confirmState?.title || ''}
        description={confirmState?.description || ''}
        confirmLabel={confirmState?.confirmLabel}
        tone={confirmState?.tone}
        onCancel={() => setConfirmState(null)}
        onConfirm={() => {
          const action = confirmState?.onConfirm;
          setConfirmState(null);
          if (action) void action();
        }}
      />
    </div>
  );
};
