import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Bot,
  Eye,
  EyeOff,
  Copy,
  Check,
  RefreshCw,
  Trash2,
  Save,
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
  PlugZap,
  RotateCcw,
  Lock,
  Wallet,
} from 'lucide-react';
import { fileFromDataUrl, uploadImageAsWebP } from '../../utils/imageUpload';
import { CustomSelect } from '../ui/CustomSelect';
import { CustomDatePicker } from '../ui/CustomDatePicker';
import { ConfirmModal } from '../ui/ConfirmModal';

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

export type AIProviderId = 'dagangbot' | 'openai' | 'claude' | 'deepseek';

interface DagangBotConfig {
  blogApiToken: string;
  blogTokenCreatedAt?: string;
  blogTokenLastUsedAt?: string;
  textProvider: AIProviderId;
  openAiApiKey: string;
  openAiModel: string;
  claudeApiKey: string;
  claudeModel: string;
  deepSeekApiKey: string;
  deepSeekModel: string;
  dagangBotApiKey: string;
  dagangBotAllInOneKey: string;
  dagangBotEndpointUrl?: string;
  dagangBotModel?: string;
  dagangBotBalance?: string;
  showSaldo: boolean;
  minWordsTofu: number;
  minWordsMofu: number;
  minWordsBofu: number;
  defaultTone: string;
  batchSize: number;
  defaultFileFormat: 'batch' | 'single';
  defaultCategory: string;
  defaultAuthorName: string;
  defaultStatus: 'draft' | 'published';
  autoPublishAllowed: boolean;
  autoGenerateInlineImages: boolean;
  autoGenerateThumbnail: boolean;
  articleImageSource: 'ai' | 'gallery';
  thumbnailImageSource: 'ai' | 'gallery';
  galleryMatchMode: 'smart' | 'random';
  imageRatio: '16:9' | '1:1' | '9:16';
  illustrationsPerArticle: 'auto' | '0' | '1' | '2' | '3' | '4';
  imageModel: 'dagangbot' | 'dall-e-3' | 'dall-e-2' | 'manual';
  imageQuality: 'low' | 'medium' | 'high';
  imageStyle: string;
  promptTemplate: string;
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

interface SiteMediaSummary {
  id: string;
  title: string;
  url: string;
  altText?: string;
}

const TONE_PRESETS = [
  'Santai tapi Profesional (Rekomendasi) — Akrab, hangat, mudah dipahami, tidak kaku, dan tetap berbobot kredibel.',
  'Mentor & Partner Edukatif (Thought Leadership) — Membimbing pembaca dengan empati tinggi, memberikan wawasan mendalam, dan tidak menggurui.',
  'Profesional & Otoritatif (B2B / Formal) — Lugas, berbasis data/solusi konkret, terstruktur rapi, tanpa bahasa gaul.',
  'Persuasif & Penjualan (Marketing Oriented) — Menyorot masalah pembaca, membandingkan solusi, dan mengarahkan konversi/closing.',
  'Santai & Bercerita (Conversational) — Seperti mengobrol santai dengan teman, memakai studi kasus ringan dan analogi nyata.',
];

const DEFAULT_IMAGE_STYLE = 'Editorial fotografi bersih, pencahayaan natural';

const DEFAULT_PROMPT_TEMPLATE = `Tujuan Artikel:
Tulis artikel SEO berbahasa Indonesia yang mendalam, orisinal, terstruktur, dan memberi solusi nyata bagi pembaca sesuai intensi kata kunci serta profil bisnis.

Panduan Panjang & Funnel:
- TOFU (Edukasi & Kesadaran): minimal {{MIN_TOFU}} kata. Fokus pada pemahaman masalah, panduan praktis, dan wawasan mendasar.
- MOFU (Perbandingan & Pertimbangan): minimal {{MIN_MOFU}} kata. Fokus pada perbandingan solusi, studi kasus, dan kriteria memilih vendor/produk.
- BOFU (Konversi & Keputusan): minimal {{MIN_BOFU}} kata. Fokus pada manfaat langsung, detail layanan/implementasi, dan Call to Action (CTA) yang persuasif.

Instruksi Penulisan:
- Gunakan heading H2 dan H3 yang alami, paragraf singkat 2-4 kalimat, serta poin/daftar agar nyaman dibaca di layar desktop dan ponsel.
- Sebutkan nama brand secara natural di dalam pembahasan solusi dan minimal 1 kali pada bagian Call to Action (CTA) penutup.`;

function getProviderMeta(cfg: DagangBotConfig): {
  provider: AIProviderId;
  shortLabel: string;
  label: string;
  apiKey: string;
  model: string;
} {
  const provider: AIProviderId =
    cfg.textProvider === 'openai' ||
    cfg.textProvider === 'claude' ||
    cfg.textProvider === 'deepseek'
      ? cfg.textProvider
      : 'dagangbot';
  switch (provider) {
    case 'openai':
      return {
        provider,
        shortLabel: 'OpenAI',
        label: 'OpenAI (ChatGPT API)',
        apiKey: cfg.openAiApiKey || '',
        model: cfg.openAiModel?.trim() || 'gpt-4o-mini',
      };
    case 'claude':
      return {
        provider,
        shortLabel: 'Claude',
        label: 'Claude (Anthropic)',
        apiKey: cfg.claudeApiKey || '',
        model: cfg.claudeModel?.trim() || 'claude-3-5-sonnet-latest',
      };
    case 'deepseek':
      return {
        provider,
        shortLabel: 'DeepSeek',
        label: 'DeepSeek',
        apiKey: cfg.deepSeekApiKey || '',
        model: cfg.deepSeekModel?.trim() || 'deepseek-chat',
      };
    default:
      return {
        provider: 'dagangbot',
        shortLabel: 'DagangBot',
        label: 'DagangBot AI Gateway',
        apiKey: cfg.dagangBotApiKey || '',
        model: cfg.dagangBotModel?.trim() || 'gpt-4o-mini',
      };
  }
}

function formatSaldoIDR(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  const cleaned = trimmed.replace(/[^0-9.-]/g, '');
  const num = Number(cleaned);
  if (!Number.isNaN(num) && Number.isFinite(num) && cleaned !== '') {
    return `Rp ${new Intl.NumberFormat('id-ID').format(num)}`;
  }
  return trimmed;
}

function countPlainWords(html: string): number {
  const text = html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  return text ? text.split(' ').length : 0;
}

function pickGalleryImageForArticle(
  assets: SiteMediaSummary[],
  art: ParsedImportArticle,
  mode: 'smart' | 'random',
  index: number
): string {
  if (assets.length === 0) return '';
  if (mode === 'random') {
    return assets[index % assets.length]?.url || '';
  }
  const queryTokens = `${art.title} ${art.focusKeyphrase || ''} ${art.category || ''}`
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);
  let best = assets[index % assets.length];
  let bestScore = -1;
  for (const asset of assets) {
    const hay = `${asset.title} ${asset.altText || ''}`.toLowerCase();
    let score = 0;
    for (const token of queryTokens) {
      if (hay.includes(token)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      best = asset;
    }
  }
  return best?.url || '';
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
  textProvider: 'dagangbot',
  openAiApiKey: '',
  openAiModel: 'gpt-4o-mini',
  claudeApiKey: '',
  claudeModel: 'claude-3-5-sonnet-latest',
  deepSeekApiKey: '',
  deepSeekModel: 'deepseek-chat',
  dagangBotApiKey: '',
  dagangBotAllInOneKey: '',
  dagangBotEndpointUrl: 'https://dagangbot.co.id/api/v1/ai',
  dagangBotModel: 'gpt-4o-mini',
  dagangBotBalance: '',
  showSaldo: true,
  minWordsTofu: 800,
  minWordsMofu: 1200,
  minWordsBofu: 1000,
  defaultTone: TONE_PRESETS[0],
  batchSize: 10,
  defaultFileFormat: 'batch',
  defaultCategory: '',
  defaultAuthorName: 'DagangRank AI',
  defaultStatus: 'draft',
  autoPublishAllowed: false,
  autoGenerateInlineImages: true,
  autoGenerateThumbnail: true,
  articleImageSource: 'ai',
  thumbnailImageSource: 'ai',
  galleryMatchMode: 'smart',
  imageRatio: '16:9',
  illustrationsPerArticle: 'auto',
  imageModel: 'dagangbot',
  imageQuality: 'medium',
  imageStyle: DEFAULT_IMAGE_STYLE,
  promptTemplate: DEFAULT_PROMPT_TEMPLATE,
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
  const [testingConnection, setTestingConnection] = useState(false);
  const [connectionTestResult, setConnectionTestResult] = useState<{
    ok: boolean;
    message: string;
    endpoint?: string;
    latencyMs?: number;
    models?: string[];
  } | null>(null);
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
  const [showOpenAIKey, setShowOpenAIKey] = useState(false);
  const [showClaudeKey, setShowClaudeKey] = useState(false);
  const [showDeepSeekKey, setShowDeepSeekKey] = useState(false);
  const [showAllInOneKey, setShowAllInOneKey] = useState(false);
  const [showLockedPrompt, setShowLockedPrompt] = useState(false);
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
  const [promptTone, setPromptTone] = useState(TONE_PRESETS[0]);
  const [promptStatusMode, setPromptStatusMode] = useState<'draft' | 'scheduled' | 'published'>('draft');
  const [batchSize, setBatchSize] = useState(10);
  const [aiFileFormat, setAiFileFormat] = useState<'batch' | 'single'>('batch');
  const [showManualPromptBox, setShowManualPromptBox] = useState(false);

  // Generator Gambar helpers
  const [imgKeyword, setImgKeyword] = useState('');
  const [imgModel, setImgModel] = useState('dagangbot');
  const [imgRatio, setImgRatio] = useState<'16:9' | '1:1' | '9:16'>('16:9');
  const [imgQuality, setImgQuality] = useState<'low' | 'medium' | 'high'>('medium');
  const [imgPreviewUrl, setImgPreviewUrl] = useState('');
  const [imgGeneratedPromptOutput, setImgGeneratedPromptOutput] = useState('');

  // Real CMS context + AI execution state
  const [siteCategories, setSiteCategories] = useState<string[]>(DEFAULT_CATEGORIES);
  const [recentArticles, setRecentArticles] = useState<SiteArticleSummary[]>([]);
  const [scheduledArticles, setScheduledArticles] = useState<SiteArticleSummary[]>([]);
  const [mediaAssets, setMediaAssets] = useState<SiteMediaSummary[]>([]);
  const [aiRunningTask, setAiRunningTask] = useState<string | null>(null);
  const [queueActionLoading, setQueueActionLoading] = useState<string | null>(null);

  const activeAi = useMemo(() => getProviderMeta(config), [config]);
  const hasLiveAiConfig = Boolean(activeAi.apiKey.trim());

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
      const mergedConfig: DagangBotConfig = {
        ...DEFAULT_CONFIG,
        ...incoming,
        promptTemplate:
          typeof incoming.promptTemplate === 'string' && incoming.promptTemplate.trim()
            ? incoming.promptTemplate
            : DEFAULT_PROMPT_TEMPLATE,
        imageStyle:
          typeof incoming.imageStyle === 'string' && incoming.imageStyle.trim()
            ? incoming.imageStyle
            : DEFAULT_IMAGE_STYLE,
        defaultTone:
          typeof incoming.defaultTone === 'string' && incoming.defaultTone.trim()
            ? incoming.defaultTone
            : TONE_PRESETS[0],
        siteProfile: { ...DEFAULT_CONFIG.siteProfile, ...(incoming.siteProfile || {}) },
        keywords: loadedKeywords,
      };
      setConfig(mergedConfig);
      setBatchSize(mergedConfig.batchSize > 0 ? mergedConfig.batchSize : 10);
      setAiFileFormat(mergedConfig.defaultFileFormat === 'single' ? 'single' : 'batch');
      setPromptTone(mergedConfig.defaultTone || TONE_PRESETS[0]);
      setPromptCategory(mergedConfig.defaultCategory || 'auto');
      setUploadCategory(mergedConfig.defaultCategory || 'auto');
      setImgModel(mergedConfig.imageModel || 'dagangbot');
      setImgRatio(
        mergedConfig.imageRatio === '1:1' || mergedConfig.imageRatio === '9:16'
          ? mergedConfig.imageRatio
          : '16:9'
      );
      setImgQuality(
        mergedConfig.imageQuality === 'low' || mergedConfig.imageQuality === 'high'
          ? mergedConfig.imageQuality
          : 'medium'
      );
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
        setMediaAssets(Array.isArray(ctx.mediaAssets) ? ctx.mediaAssets : []);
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
          textProvider: next.textProvider,
          openAiApiKey: next.openAiApiKey,
          openAiModel: next.openAiModel,
          claudeApiKey: next.claudeApiKey,
          claudeModel: next.claudeModel,
          deepSeekApiKey: next.deepSeekApiKey,
          deepSeekModel: next.deepSeekModel,
          dagangBotApiKey: next.dagangBotApiKey,
          dagangBotAllInOneKey: next.dagangBotAllInOneKey,
          dagangBotEndpointUrl: next.dagangBotEndpointUrl || '',
          dagangBotModel: next.dagangBotModel || '',
          showSaldo: next.showSaldo,
          minWordsTofu: next.minWordsTofu,
          minWordsMofu: next.minWordsMofu,
          minWordsBofu: next.minWordsBofu,
          defaultTone: next.defaultTone,
          batchSize: next.batchSize,
          defaultFileFormat: next.defaultFileFormat,
          defaultCategory: next.defaultCategory,
          defaultAuthorName: next.defaultAuthorName,
          defaultStatus: next.defaultStatus,
          autoPublishAllowed: next.autoPublishAllowed,
          autoGenerateInlineImages: next.autoGenerateInlineImages,
          autoGenerateThumbnail: next.autoGenerateThumbnail,
          articleImageSource: next.articleImageSource,
          thumbnailImageSource: next.thumbnailImageSource,
          galleryMatchMode: next.galleryMatchMode,
          imageRatio: next.imageRatio,
          illustrationsPerArticle: next.illustrationsPerArticle,
          imageModel: next.imageModel,
          imageQuality: next.imageQuality,
          imageStyle: next.imageStyle,
          promptTemplate: next.promptTemplate,
          siteProfile: next.siteProfile,
          keywords: next.keywords,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan konfigurasi');
      const saved: DagangBotConfig = {
        ...DEFAULT_CONFIG,
        ...json.data,
        promptTemplate:
          typeof json.data?.promptTemplate === 'string' && json.data.promptTemplate.trim()
            ? json.data.promptTemplate
            : DEFAULT_PROMPT_TEMPLATE,
        imageStyle:
          typeof json.data?.imageStyle === 'string' && json.data.imageStyle.trim()
            ? json.data.imageStyle
            : DEFAULT_IMAGE_STYLE,
        defaultTone:
          typeof json.data?.defaultTone === 'string' && json.data.defaultTone.trim()
            ? json.data.defaultTone
            : TONE_PRESETS[0],
        siteProfile: { ...DEFAULT_CONFIG.siteProfile, ...(json.data?.siteProfile || {}) },
        keywords: Array.isArray(json.data?.keywords) ? json.data.keywords : [],
      };
      setConfig(saved);
      setBatchSize(saved.batchSize > 0 ? saved.batchSize : 10);
      setAiFileFormat(saved.defaultFileFormat === 'single' ? 'single' : 'batch');
      setPromptTone(saved.defaultTone || TONE_PRESETS[0]);
      setPromptCategory(saved.defaultCategory || 'auto');
      setUploadCategory(saved.defaultCategory || 'auto');
      setImgModel(saved.imageModel || 'dagangbot');
      setImgRatio(
        saved.imageRatio === '1:1' || saved.imageRatio === '9:16' ? saved.imageRatio : '16:9'
      );
      setImgQuality(
        saved.imageQuality === 'low' || saved.imageQuality === 'high' ? saved.imageQuality : 'medium'
      );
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

  const handleTestConnection = async () => {
    setTestingConnection(true);
    setConnectionTestResult(null);
    setError('');
    try {
      const res = await fetch('/api/admin/integrations/dagangbot/test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          textProvider: config.textProvider,
          openAiApiKey: config.openAiApiKey,
          openAiModel: config.openAiModel,
          claudeApiKey: config.claudeApiKey,
          claudeModel: config.claudeModel,
          deepSeekApiKey: config.deepSeekApiKey,
          deepSeekModel: config.deepSeekModel,
          dagangBotApiKey: config.dagangBotApiKey,
          dagangBotAllInOneKey: config.dagangBotAllInOneKey,
          dagangBotEndpointUrl: config.dagangBotEndpointUrl || '',
          dagangBotModel: config.dagangBotModel || '',
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setConnectionTestResult({
          ok: false,
          message: json.error || `Gagal mengetes koneksi (HTTP ${res.status}).`,
        });
        return;
      }
      const d = json.data || {};
      if (typeof d.balance === 'string' && d.balance.trim()) {
        setConfig((prev) => ({ ...prev, dagangBotBalance: d.balance.trim() }));
      }
      setConnectionTestResult({
        ok: Boolean(d.ok ?? true),
        message: d.message || 'Koneksi berhasil.',
        endpoint: d.endpoint,
        latencyMs: d.latencyMs,
        models: Array.isArray(d.models) ? d.models : [],
      });
      onNotify?.('Koneksi endpoint AI berhasil terverifikasi.');
    } catch (err: unknown) {
      setConnectionTestResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Gagal menghubungi server test koneksi.',
      });
    } finally {
      setTestingConnection(false);
    }
  };

  const resolvedPromptInstructions = useMemo(() => {
    const raw = (config.promptTemplate || DEFAULT_PROMPT_TEMPLATE).trim() || DEFAULT_PROMPT_TEMPLATE;
    return raw
      .replace(/\{\{MIN_TOFU\}\}/g, String(config.minWordsTofu || 800))
      .replace(/\{\{MIN_MOFU\}\}/g, String(config.minWordsMofu || 1200))
      .replace(/\{\{MIN_BOFU\}\}/g, String(config.minWordsBofu || 1000));
  }, [config.promptTemplate, config.minWordsTofu, config.minWordsMofu, config.minWordsBofu]);

  const generatedPrompt = useMemo(() => {
    const p = config.siteProfile;
    const activeKws = config.keywords.filter((k) => k.status !== 'done').slice(0, 15);
    const defaultCat = config.defaultCategory || 'Business Growth';
    const kwLines =
      activeKws.length > 0
        ? activeKws
            .map(
              (k, i) =>
                `${i + 1}. Keyword: "${k.keyword}" | Funnel: ${k.funnel || 'TOFU'} | Kategori: "${
                  k.category || defaultCat
                }"${k.title ? ` | Saran Judul: "${k.title}"` : ''}`
            )
            .join('\n')
        : `1. Keyword: "contoh kata kunci seo" | Funnel: TOFU | Kategori: "${defaultCat}"`;

    const imageBriefRule = config.autoGenerateInlineImages
      ? `Sertakan instruksi singkat gambar ilustrasi (rasio ${config.imageRatio || '16:9'}, gaya: ${
          config.imageStyle || DEFAULT_IMAGE_STYLE
        }, jumlah ilustrasi: ${config.illustrationsPerArticle || 'auto'}) apabila dibutuhkan di dalam artikel.`
      : 'Jangan menyertakan gambar ilustrasi tambahan di dalam isi artikel.';

    return `Buatkan artikel SEO berbahasa ${p.language || 'Bahasa Indonesia'} untuk website "${
      p.siteName || 'Sardeka'
    }" (${p.siteUrl || 'https://www.sardeka.my.id'}).
- Nama Brand Resmi (wajib disebut di artikel & minimal 1x di CTA): ${p.siteName || 'Sardeka'}
- Niche/Topik: ${p.niche || 'Bisnis & Teknologi'}
- Target Audiens: ${p.targetAudience || 'Pembaca umum & pelaku usaha'}
- Gaya Bahasa Bawaan: ${config.defaultTone || p.toneOfVoice || 'Profesional & mudah dipahami'}
${p.callToAction ? `- CTA Penutup: ${p.callToAction}\n` : ''}${
      p.companyProfile?.trim()
        ? `\nData Profil Perusahaan / Website (Acuan Konten & Internal Link):\n${p.companyProfile.trim()}\n`
        : ''
    }
${resolvedPromptInstructions}

Catatan Media & Visual:
${imageBriefRule}

Daftar Kata Kunci & Funnel Target:
${kwLines}

Kembalikan HANYA JSON Array yang valid (tanpa teks pembuka/penutup) dengan format persis seperti ini agar bisa langsung di-upload ke menu "Upload JSON":
[
  {
    "title": "Judul artikel SEO yang menarik",
    "summary": "Ringkasan 1-2 kalimat untuk preview beranda",
    "content": "<h2>Subjudul</h2><p>Isi artikel lengkap terstruktur dengan H2, H3, dan paragraf rapi...</p>",
    "category": "${defaultCat}",
    "tags": ["Tag1", "Tag2", "Tag3"],
    "focusKeyphrase": "kata kunci utama",
    "metaTitle": "Meta Title SEO (maks 60 karakter)",
    "metaDescription": "Meta Description SEO (maks 155 karakter)"
  }
]`;
  }, [
    config.siteProfile,
    config.keywords,
    config.defaultCategory,
    config.defaultTone,
    config.autoGenerateInlineImages,
    config.imageRatio,
    config.imageStyle,
    config.illustrationsPerArticle,
    resolvedPromptInstructions,
  ]);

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
      const articlesToSend = parsedJsonPreview.items.map((item, idx) => {
        const resolvedCat =
          uploadCategory !== 'auto'
            ? uploadCategory
            : item.category?.trim() || config.defaultCategory || undefined;
        let resolvedCover = item.coverImage;
        if (
          !resolvedCover &&
          config.autoGenerateThumbnail &&
          config.thumbnailImageSource === 'gallery' &&
          mediaAssets.length > 0
        ) {
          resolvedCover = pickGalleryImageForArticle(
            mediaAssets,
            item,
            config.galleryMatchMode || 'smart',
            idx
          );
        }
        return {
          ...item,
          ...(resolvedCat ? { category: resolvedCat } : {}),
          ...(resolvedCover ? { coverImage: resolvedCover } : {}),
        };
      });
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
    const style = config.imageStyle?.trim() || DEFAULT_IMAGE_STYLE;
    return `Create a clean, modern ${imgRatio} editorial blog cover image about "${topic}". Style: ${style}. No text or watermark inside the image, high contrast, crisp composition.`;
  }, [imgKeyword, config.imageStyle, imgRatio, config.keywords, config.siteProfile.niche]);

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

  if (loading && !config.updatedAt && !activeAi.apiKey) {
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
                activeAi.apiKey
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-slate-50 text-slate-600 border-slate-200'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  activeAi.apiKey ? 'bg-emerald-500' : 'bg-slate-400'
                }`}
              />
              {activeAi.shortLabel} • {activeAi.apiKey ? 'Aktif' : 'Belum Diisi'}
            </span>
            {config.showSaldo && activeAi.provider === 'dagangbot' && config.dagangBotBalance && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                <Wallet className="w-3 h-3" />
                Saldo: {formatSaldoIDR(config.dagangBotBalance)}
              </span>
            )}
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
              <div className="text-sm font-bold text-[#101828] truncate">{activeAi.label}</div>
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className={`text-[11px] font-semibold cursor-pointer ${
                  activeAi.apiKey ? 'text-emerald-600' : 'text-amber-600'
                }`}
              >
                {activeAi.apiKey ? '✓ Siap dipakai' : 'Isi API Key di Pengaturan →'}
              </button>
            </div>

            <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[#667085]">Model AI Aktif</span>
                <Sparkles className="w-3.5 h-3.5 text-slate-400" />
              </div>
              <div className="text-sm font-bold text-[#101828] truncate">{activeAi.model}</div>
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className="text-[11px] font-semibold text-[var(--brand-accent)] hover:underline cursor-pointer"
              >
                Atur Model &amp; Tes Koneksi →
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
                    <span className="text-[#667085]">Provider &amp; Model</span>
                    <span className="font-semibold text-[#101828] font-mono text-[11px] truncate max-w-[190px]">
                      {activeAi.shortLabel} · {activeAi.model}
                    </span>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-[#667085]">Min kata (T/M/B)</span>
                    <span className="font-semibold text-[#101828]">
                      {config.minWordsTofu}/{config.minWordsMofu}/{config.minWordsBofu}
                    </span>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-[#667085]">Koneksi AI</span>
                    <span
                      className={`font-semibold ${
                        activeAi.apiKey ? 'text-emerald-600' : 'text-amber-600'
                      }`}
                    >
                      {activeAi.apiKey ? '✓ Terisi' : 'Belum diisi'}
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
                    options={TONE_PRESETS.map((tone) => ({ value: tone, label: tone }))}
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

              {parsedJsonPreview.items.length > 0 && (() => {
                const minWordFloor = Math.min(
                  config.minWordsTofu || 800,
                  config.minWordsMofu || 1200,
                  config.minWordsBofu || 1000
                );
                return (
                  <div className="space-y-2 border-t border-[#EAECF0] pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-[#101828]">
                      <span>Pratinjau Siap Impor ({parsedJsonPreview.items.length} artikel)</span>
                      <span className="text-[11px] font-normal text-[#667085]">
                        Batas minimal kata: {minWordFloor} kata
                      </span>
                    </div>
                    <div className="divide-y divide-[#EAECF0] border border-[#EAECF0] rounded-xl overflow-hidden max-h-60 overflow-y-auto">
                      {parsedJsonPreview.items.map((art, i) => {
                        const words = countPlainWords(art.content);
                        const isShort = words < minWordFloor;
                        const usesGalleryThumb =
                          !art.coverImage &&
                          config.autoGenerateThumbnail &&
                          config.thumbnailImageSource === 'gallery' &&
                          mediaAssets.length > 0;
                        return (
                          <div key={i} className="px-4 py-2.5 text-xs flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className="font-semibold text-[#101828] truncate">{art.title}</p>
                              <p className="text-[11px] text-[#667085] truncate">
                                Kategori:{' '}
                                {uploadCategory !== 'auto'
                                  ? uploadCategory
                                  : art.category || config.defaultCategory || 'Business Growth'}
                                {art.focusKeyphrase ? ` • Keyphrase: ${art.focusKeyphrase}` : ''}
                                {` • ${words} kata`}
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {usesGalleryThumb && (
                                <span className="px-2 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-[10px] font-semibold text-blue-700">
                                  Thumb Galeri
                                </span>
                              )}
                              {isShort && (
                                <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[10px] font-semibold text-amber-800">
                                  &lt; {minWordFloor} kata
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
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
        const imgProviderLabel =
          config.textProvider === 'openai' && config.openAiApiKey
            ? 'OpenAI'
            : config.dagangBotApiKey
              ? 'DagangBot Gateway'
              : 'OpenAI / DagangBot';
        const rawKey =
          config.textProvider === 'openai' && config.openAiApiKey
            ? config.openAiApiKey
            : config.dagangBotApiKey || config.openAiApiKey || '';
        const maskedKey =
          rawKey.length > 8
            ? `${rawKey.slice(0, 4)}••••${rawKey.slice(-4)}`
            : rawKey
              ? '••••••••'
              : '';
        const activeImgStyle = config.imageStyle?.trim() || DEFAULT_IMAGE_STYLE;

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
                            ✓ {imgProviderLabel} · {maskedKey}
                          </span>
                          <span className="text-[11px] text-emerald-700">dari Pengaturan</span>
                        </div>
                      ) : (
                        <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800">
                          Belum ada API Key DagangBot atau OpenAI tersimpan di Pengaturan.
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
                          { value: 'dagangbot', label: 'Otomatis ikuti Provider Aktif (Rekomendasi)' },
                          { value: 'dall-e-3', label: 'DALL-E 3 (Kualitas Tinggi)' },
                          { value: 'dall-e-2', label: 'DALL-E 2 (Hemat / Alternatif)' },
                          { value: 'manual', label: 'Mode Prompt Manual (Copy ke AI Eksternal)' },
                        ]}
                      />
                      <p className="text-[11px] text-[#667085]">
                        Bawaan diambil dari pengaturan Gambar Otomatis. Gaya aktif: <em>{activeImgStyle}</em>.
                      </p>
                    </div>
                  </div>

                  {/* Rasio & orientasi row */}
                  <div className="py-3.5 grid grid-cols-1 sm:grid-cols-[150px_minmax(0,1fr)] gap-2 items-start">
                    <span className="font-semibold text-[#344054] pt-2">Rasio &amp; orientasi</span>
                    <div className="space-y-1">
                      <CustomSelect
                        value={imgRatio}
                        onChange={(v) =>
                          setImgRatio(v === '1:1' || v === '9:16' ? v : '16:9')
                        }
                        ariaLabel="Rasio & orientasi gambar"
                        className="w-full min-h-[38px] px-3 py-1.5 text-xs bg-white border border-[#EAECF0] rounded-xl outline-none"
                        options={[
                          { value: '16:9', label: 'Landscape 16:9 (Rekomendasi Blog & Thumbnail)' },
                          { value: '1:1', label: 'Persegi 1:1 (Infografis & Standar)' },
                          { value: '9:16', label: 'Portrait 9:16 (Vertikal & Mobile)' },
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
                      onChange={(v) =>
                        setImgQuality(v === 'low' || v === 'high' ? v : 'medium')
                      }
                      ariaLabel="Kualitas gambar"
                      className="w-full min-h-[38px] px-3 py-1.5 text-xs bg-white border border-[#EAECF0] rounded-xl outline-none"
                      options={[
                        { value: 'low', label: 'Rendah (paling murah)' },
                        { value: 'medium', label: 'Sedang (Rekomendasi — Cepat & Tajam)' },
                        { value: 'high', label: 'Tinggi (Detail Maksimal)' },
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
                      const fullPrompt = `${desc}. Rasio: ${imgRatio}. Kualitas: ${imgQuality}. Gaya: ${activeImgStyle}. Tanpa teks, tanpa watermark, format WebP siap pakai.`;
                      setImgGeneratedPromptOutput(fullPrompt);

                      if (hasLiveAiConfig && imgModel !== 'manual') {
                        const size =
                          imgRatio === '1:1'
                            ? '1024x1024'
                            : imgRatio === '9:16'
                              ? '1024x1792'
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

      {/* TAB 9: PENGATURAN LENGKAP (UMUM, SALDO, API MULTI-PROVIDER, GAMBAR, PROMPT) */}
      {activeTab === 'settings' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void persistConfig(
              {
                textProvider: config.textProvider,
                openAiApiKey: config.openAiApiKey,
                openAiModel: config.openAiModel,
                claudeApiKey: config.claudeApiKey,
                claudeModel: config.claudeModel,
                deepSeekApiKey: config.deepSeekApiKey,
                deepSeekModel: config.deepSeekModel,
                dagangBotApiKey: config.dagangBotApiKey,
                dagangBotAllInOneKey: config.dagangBotAllInOneKey,
                dagangBotEndpointUrl: config.dagangBotEndpointUrl,
                dagangBotModel: config.dagangBotModel,
                showSaldo: config.showSaldo,
                minWordsTofu: config.minWordsTofu,
                minWordsMofu: config.minWordsMofu,
                minWordsBofu: config.minWordsBofu,
                defaultTone: config.defaultTone,
                batchSize: config.batchSize,
                defaultFileFormat: config.defaultFileFormat,
                defaultCategory: config.defaultCategory,
                defaultAuthorName: config.defaultAuthorName,
                defaultStatus: config.defaultStatus,
                autoPublishAllowed: config.autoPublishAllowed,
                autoGenerateInlineImages: config.autoGenerateInlineImages,
                autoGenerateThumbnail: config.autoGenerateThumbnail,
                articleImageSource: config.articleImageSource,
                thumbnailImageSource: config.thumbnailImageSource,
                galleryMatchMode: config.galleryMatchMode,
                imageRatio: config.imageRatio,
                illustrationsPerArticle: config.illustrationsPerArticle,
                imageModel: config.imageModel,
                imageQuality: config.imageQuality,
                imageStyle: config.imageStyle,
                promptTemplate: config.promptTemplate,
                siteProfile: config.siteProfile,
              },
              'Semua pengaturan DagangRank AI berhasil disimpan.'
            );
          }}
          className="space-y-5"
        >
          <div>
            <h2 className="text-xl font-extrabold tracking-tight text-[#101828]">Pengaturan</h2>
            <p className="text-xs text-[#667085] mt-0.5">
              Atur default artikel, koneksi multi-provider API, tampilan saldo, media gambar, dan template prompt.
            </p>
          </div>

          {/* SECTION 1: UMUM */}
          <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 sm:p-6">
            <h3 className="text-sm font-bold text-[#101828] pb-3 border-b border-[#EAECF0]">
              Umum
            </h3>
            <div className="divide-y divide-[#EAECF0] text-xs">
              {/* Minimal jumlah kata */}
              <div className="py-4 grid grid-cols-1 md:grid-cols-[210px_minmax(0,1fr)] gap-3 items-start">
                <span className="font-semibold text-[#344054] pt-2">Minimal jumlah kata</span>
                <div className="space-y-1.5">
                  <div className="grid grid-cols-3 gap-3 max-w-sm">
                    <div>
                      <span className="block text-[11px] font-semibold text-[#667085] mb-1">
                        TOFU
                      </span>
                      <input
                        type="number"
                        min={200}
                        max={5000}
                        value={config.minWordsTofu}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            minWordsTofu: Math.max(200, Number(e.target.value) || 800),
                          }))
                        }
                        className="w-full min-h-[38px] px-3 py-1.5 text-sm bg-white border border-[#D0D5DD] rounded-xl outline-none focus:border-[var(--brand-accent)]"
                      />
                    </div>
                    <div>
                      <span className="block text-[11px] font-semibold text-[#667085] mb-1">
                        MOFU
                      </span>
                      <input
                        type="number"
                        min={200}
                        max={5000}
                        value={config.minWordsMofu}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            minWordsMofu: Math.max(200, Number(e.target.value) || 1200),
                          }))
                        }
                        className="w-full min-h-[38px] px-3 py-1.5 text-sm bg-white border border-[#D0D5DD] rounded-xl outline-none focus:border-[var(--brand-accent)]"
                      />
                    </div>
                    <div>
                      <span className="block text-[11px] font-semibold text-[#667085] mb-1">
                        BOFU
                      </span>
                      <input
                        type="number"
                        min={200}
                        max={5000}
                        value={config.minWordsBofu}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            minWordsBofu: Math.max(200, Number(e.target.value) || 1000),
                          }))
                        }
                        className="w-full min-h-[38px] px-3 py-1.5 text-sm bg-white border border-[#D0D5DD] rounded-xl outline-none focus:border-[var(--brand-accent)]"
                      />
                    </div>
                  </div>
                  <p className="text-[11px] text-[#667085]">
                    Dipakai otomatis pada placeholder prompt artikel dan pemeriksaan pratinjau Upload JSON.
                  </p>
                </div>
              </div>

              {/* Nama Brand / Bisnis */}
              <div className="py-4 grid grid-cols-1 md:grid-cols-[210px_minmax(0,1fr)] gap-3 items-start">
                <span className="font-semibold text-[#344054] pt-2">Nama Brand / Bisnis</span>
                <div className="space-y-1.5 max-w-lg">
                  <input
                    type="text"
                    value={config.siteProfile.siteName}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        siteProfile: { ...prev.siteProfile, siteName: e.target.value },
                      }))
                    }
                    placeholder="Sardeka"
                    className="w-full min-h-[38px] px-3 py-1.5 text-sm bg-white border border-[#D0D5DD] rounded-xl outline-none focus:border-[var(--brand-accent)]"
                  />
                  <p className="text-[11px] text-[#667085]">
                    Nama brand resmi yang wajib disebut dalam artikel dan minimal 1 kali di dalam Call to Action (CTA).
                  </p>
                </div>
              </div>

              {/* Default Gaya Bahasa */}
              <div className="py-4 grid grid-cols-1 md:grid-cols-[210px_minmax(0,1fr)] gap-3 items-start">
                <span className="font-semibold text-[#344054] pt-2">Default Gaya Bahasa</span>
                <div className="space-y-1.5 max-w-lg">
                  <CustomSelect
                    value={config.defaultTone}
                    onChange={(val) =>
                      setConfig((prev) => ({ ...prev, defaultTone: val }))
                    }
                    ariaLabel="Default Gaya Bahasa"
                    className="w-full min-h-[38px] px-3 py-1.5 text-xs bg-white border border-[#D0D5DD] rounded-xl outline-none"
                    options={TONE_PRESETS.map((tone) => ({ value: tone, label: tone }))}
                  />
                  <p className="text-[11px] text-[#667085]">
                    Gaya bahasa bawaan saat menyusun prompt atau membuat artikel baru.
                  </p>
                </div>
              </div>

              {/* Artikel per batch */}
              <div className="py-4 grid grid-cols-1 md:grid-cols-[210px_minmax(0,1fr)] gap-3 items-start">
                <span className="font-semibold text-[#344054] pt-2">Artikel per batch</span>
                <div className="space-y-1.5 max-w-[140px]">
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={config.batchSize}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        batchSize: Math.max(1, Math.min(50, Number(e.target.value) || 10)),
                      }))
                    }
                    className="w-full min-h-[38px] px-3 py-1.5 text-sm bg-white border border-[#D0D5DD] rounded-xl outline-none focus:border-[var(--brand-accent)]"
                  />
                </div>
              </div>

              {/* Format file default */}
              <div className="py-4 grid grid-cols-1 md:grid-cols-[210px_minmax(0,1fr)] gap-3 items-start">
                <span className="font-semibold text-[#344054] pt-2">Format file default</span>
                <div className="max-w-lg">
                  <CustomSelect
                    value={config.defaultFileFormat}
                    onChange={(val) =>
                      setConfig((prev) => ({
                        ...prev,
                        defaultFileFormat: val === 'single' ? 'single' : 'batch',
                      }))
                    }
                    ariaLabel="Format file default"
                    className="w-full min-h-[38px] px-3 py-1.5 text-xs bg-white border border-[#D0D5DD] rounded-xl outline-none"
                    options={[
                      { value: 'batch', label: '1 file berisi semua artikel per batch' },
                      { value: 'single', label: '1 file per artikel' },
                    ]}
                  />
                </div>
              </div>

              {/* Kategori default */}
              <div className="py-4 grid grid-cols-1 md:grid-cols-[210px_minmax(0,1fr)] gap-3 items-start">
                <span className="font-semibold text-[#344054] pt-2">Kategori default</span>
                <div className="space-y-1.5 max-w-lg">
                  <CustomSelect
                    value={config.defaultCategory}
                    onChange={(val) =>
                      setConfig((prev) => ({ ...prev, defaultCategory: val }))
                    }
                    ariaLabel="Kategori default"
                    className="w-full min-h-[38px] px-3 py-1.5 text-xs bg-white border border-[#D0D5DD] rounded-xl outline-none"
                    options={[
                      { value: '', label: '— Otomatis / Ikuti kategori JSON —' },
                      ...categoryOptions.map((cat) => ({ value: cat, label: cat })),
                    ]}
                  />
                  <p className="text-[11px] text-[#667085]">
                    Dipakai jika JSON tidak menyebutkan kategori atau menjadi kategori awal Prompt &amp; Upload JSON.
                  </p>
                </div>
              </div>

              {/* Penulis & Publish Default */}
              <div className="py-4 grid grid-cols-1 md:grid-cols-[210px_minmax(0,1fr)] gap-3 items-start">
                <span className="font-semibold text-[#344054] pt-2">Penulis &amp; status masuk</span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center max-w-2xl">
                  <input
                    type="text"
                    value={config.defaultAuthorName}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, defaultAuthorName: e.target.value }))
                    }
                    placeholder="DagangRank AI"
                    className="w-full min-h-[38px] px-3 py-1.5 text-xs bg-white border border-[#D0D5DD] rounded-xl outline-none focus:border-[var(--brand-accent)]"
                  />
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
                    className="w-full min-h-[38px] px-3 py-1.5 text-xs bg-white border border-[#D0D5DD] rounded-xl outline-none disabled:opacity-60"
                    options={[
                      { value: 'draft', label: 'Draf (Review dulu)' },
                      { value: 'published', label: 'Langsung Terbit (Published)' },
                    ]}
                  />
                  <button
                    type="button"
                    role="switch"
                    aria-checked={config.autoPublishAllowed}
                    onClick={() =>
                      setConfig((prev) => ({
                        ...prev,
                        autoPublishAllowed: !prev.autoPublishAllowed,
                        defaultStatus: !prev.autoPublishAllowed ? prev.defaultStatus : 'draft',
                      }))
                    }
                    className="inline-flex items-center gap-2.5 text-xs font-semibold text-[#344054] cursor-pointer"
                  >
                    <span
                      className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors ${
                        config.autoPublishAllowed ? 'bg-[#B45309]' : 'bg-slate-300'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform mt-0.5 ${
                          config.autoPublishAllowed ? 'translate-x-4 ml-0.5' : 'translate-x-0.5'
                        }`}
                      />
                    </span>
                    <span>Izinkan Auto-Publish</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* SECTION 2: TAMPILAN STATUS & SALDO */}
          <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 sm:p-6">
            <h3 className="text-sm font-bold text-[#101828] pb-3 border-b border-[#EAECF0]">
              Tampilan Status &amp; Saldo
            </h3>
            <div className="divide-y divide-[#EAECF0] text-xs">
              <div className="py-4 grid grid-cols-1 md:grid-cols-[210px_minmax(0,1fr)] gap-3 items-start">
                <span className="font-semibold text-[#344054] pt-0.5">Saldo di header studio</span>
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={config.showSaldo}
                      onClick={() =>
                        setConfig((prev) => ({ ...prev, showSaldo: !prev.showSaldo }))
                      }
                      className="inline-flex items-center gap-2.5 text-xs font-semibold text-[#101828] cursor-pointer"
                    >
                      <span
                        className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors ${
                          config.showSaldo ? 'bg-[#B45309]' : 'bg-slate-300'
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform mt-0.5 ${
                            config.showSaldo ? 'translate-x-4 ml-0.5' : 'translate-x-0.5'
                          }`}
                        />
                      </span>
                      <span>Tampilkan sisa saldo DagangBot di header Studio DagangRank AI</span>
                    </button>
                    {config.dagangBotBalance && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-800">
                        <Wallet className="w-3 h-3" />
                        Saldo terakhir: {formatSaldoIDR(config.dagangBotBalance)}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[#667085]">
                    Hanya berlaku jika provider DagangBot aktif. Saldo diperbarui otomatis saat Tes Koneksi atau setiap ada pemakaian API AI.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* SECTION 3: MODE OTOMATIS (API) */}
          <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#EAECF0]">
              <div>
                <h3 className="text-sm font-bold text-[#101828]">Mode Otomatis (API)</h3>
                <p className="text-[11px] text-[#667085] mt-0.5">
                  Isi API key provider pilihan untuk mengaktifkan penulisan dan pembuatan gambar otomatis langsung dari panel.
                </p>
              </div>
              <span
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                  activeAi.apiKey
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-slate-50 text-slate-600 border-slate-200'
                }`}
              >
                {activeAi.shortLabel}: {activeAi.apiKey ? 'Key Tersimpan' : 'Belum Diisi'}
              </span>
            </div>

            <div className="divide-y divide-[#EAECF0] text-xs">
              {/* Provider teks */}
              <div className="py-4 grid grid-cols-1 md:grid-cols-[210px_minmax(0,1fr)] gap-3 items-start">
                <span className="font-semibold text-[#344054] pt-1">Provider teks</span>
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-3 sm:gap-4">
                    {(
                      [
                        { id: 'openai', label: 'OpenAI' },
                        { id: 'claude', label: 'Claude (Anthropic)' },
                        { id: 'deepseek', label: 'DeepSeek' },
                        { id: 'dagangbot', label: 'DagangBot AI Gateway (All-in-One)' },
                      ] as const
                    ).map((opt) => {
                      const active = config.textProvider === opt.id;
                      return (
                        <label
                          key={opt.id}
                          className="inline-flex items-center gap-2 cursor-pointer font-medium text-[#101828]"
                        >
                          <input
                            type="radio"
                            name="textProvider"
                            checked={active}
                            onChange={() => {
                              setConnectionTestResult(null);
                              setConfig((prev) => ({ ...prev, textProvider: opt.id }));
                            }}
                            className="accent-[var(--brand-accent)]"
                          />
                          <span className={active ? 'font-bold text-[#101828]' : 'text-[#475467]'}>
                            {opt.label}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-[#667085]">
                    Provider teks utama yang dipakai untuk analisa website, riset kata kunci, dan generate artikel otomatis.
                  </p>
                </div>
              </div>

              {/* OpenAI API Key */}
              <div className="py-4 grid grid-cols-1 md:grid-cols-[210px_minmax(0,1fr)] gap-3 items-start">
                <span className="font-semibold text-[#344054] pt-2">OpenAI API key</span>
                <div className="space-y-1.5 max-w-xl">
                  <div className="relative">
                    <input
                      type={showOpenAIKey ? 'text' : 'password'}
                      value={config.openAiApiKey}
                      onChange={(e) => {
                        setConnectionTestResult(null);
                        setConfig((prev) => ({ ...prev, openAiApiKey: e.target.value }));
                      }}
                      placeholder="sk-..."
                      className="w-full min-h-[38px] pl-3 pr-9 py-1.5 text-xs font-mono bg-white border border-[#D0D5DD] rounded-xl outline-none focus:border-[var(--brand-accent)]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowOpenAIKey((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#667085] hover:text-[#101828] cursor-pointer"
                    >
                      {showOpenAIKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                  <p className="text-[11px] text-[#667085]">
                    Untuk teks (jika provider OpenAI) dan gambar OpenAI DALL-E. Buat di platform.openai.com.
                  </p>
                </div>
              </div>

              {/* Claude API Key */}
              <div className="py-4 grid grid-cols-1 md:grid-cols-[210px_minmax(0,1fr)] gap-3 items-start">
                <span className="font-semibold text-[#344054] pt-2">Claude API key</span>
                <div className="space-y-1.5 max-w-xl">
                  <div className="relative">
                    <input
                      type={showClaudeKey ? 'text' : 'password'}
                      value={config.claudeApiKey}
                      onChange={(e) => {
                        setConnectionTestResult(null);
                        setConfig((prev) => ({ ...prev, claudeApiKey: e.target.value }));
                      }}
                      placeholder="sk-ant-..."
                      className="w-full min-h-[38px] pl-3 pr-9 py-1.5 text-xs font-mono bg-white border border-[#D0D5DD] rounded-xl outline-none focus:border-[var(--brand-accent)]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowClaudeKey((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#667085] hover:text-[#101828] cursor-pointer"
                    >
                      {showClaudeKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                  <p className="text-[11px] text-[#667085]">
                    Hanya jika provider teks Claude. Buat di console.anthropic.com.
                  </p>
                </div>
              </div>

              {/* DeepSeek API Key */}
              <div className="py-4 grid grid-cols-1 md:grid-cols-[210px_minmax(0,1fr)] gap-3 items-start">
                <span className="font-semibold text-[#344054] pt-2">DeepSeek API key</span>
                <div className="space-y-1.5 max-w-xl">
                  <div className="relative">
                    <input
                      type={showDeepSeekKey ? 'text' : 'password'}
                      value={config.deepSeekApiKey}
                      onChange={(e) => {
                        setConnectionTestResult(null);
                        setConfig((prev) => ({ ...prev, deepSeekApiKey: e.target.value }));
                      }}
                      placeholder="sk-..."
                      className="w-full min-h-[38px] pl-3 pr-9 py-1.5 text-xs font-mono bg-white border border-[#D0D5DD] rounded-xl outline-none focus:border-[var(--brand-accent)]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowDeepSeekKey((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#667085] hover:text-[#101828] cursor-pointer"
                    >
                      {showDeepSeekKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                  <p className="text-[11px] text-[#667085]">
                    Hanya jika provider teks DeepSeek. Buat di platform.deepseek.com.
                  </p>
                </div>
              </div>

              {/* DagangBot API Key */}
              <div className="py-4 grid grid-cols-1 md:grid-cols-[210px_minmax(0,1fr)] gap-3 items-start">
                <span className="font-semibold text-[#344054] pt-2">DagangBot API key</span>
                <div className="space-y-1.5 max-w-xl">
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1 min-w-0">
                      <input
                        type={showDagangKey ? 'text' : 'password'}
                        value={config.dagangBotApiKey}
                        onChange={(e) => {
                          setConnectionTestResult(null);
                          setConfig((prev) => ({ ...prev, dagangBotApiKey: e.target.value }));
                        }}
                        placeholder="dgb_ai_..."
                        className="w-full min-h-[38px] pl-3 pr-9 py-1.5 text-xs font-mono bg-white border border-[#D0D5DD] rounded-xl outline-none focus:border-[var(--brand-accent)]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowDagangKey((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#667085] hover:text-[#101828] cursor-pointer"
                      >
                        {showDagangKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                    {config.dagangBotApiKey && (
                      <button
                        type="button"
                        disabled={saving || testingConnection}
                        onClick={() =>
                          void persistConfig({ dagangBotApiKey: '' }, 'DagangBot API key dihapus.')
                        }
                        className="min-h-[38px] px-3 rounded-xl border border-[#D0D5DD] bg-white hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 text-xs font-semibold text-[#344054] cursor-pointer shrink-0"
                      >
                        Hapus key
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-[#667085]">
                    API Key AI Gateway dari dasbor DagangBot (<code className="px-1 bg-slate-100 rounded">dgb_ai_...</code>).
                  </p>
                </div>
              </div>

              {/* DagangBot All-in-One Key & Endpoint */}
              <div className="py-4 grid grid-cols-1 md:grid-cols-[210px_minmax(0,1fr)] gap-3 items-start">
                <span className="font-semibold text-[#344054] pt-2">
                  Key All-in-One &amp; Endpoint
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl">
                  <div className="space-y-1">
                    <div className="relative">
                      <input
                        type={showAllInOneKey ? 'text' : 'password'}
                        value={config.dagangBotAllInOneKey}
                        onChange={(e) =>
                          setConfig((prev) => ({ ...prev, dagangBotAllInOneKey: e.target.value }))
                        }
                        placeholder="dgb_all_... (opsional cek saldo)"
                        className="w-full min-h-[38px] pl-3 pr-9 py-1.5 text-xs font-mono bg-white border border-[#D0D5DD] rounded-xl outline-none focus:border-[var(--brand-accent)]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowAllInOneKey((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#667085] hover:text-[#101828] cursor-pointer"
                      >
                        {showAllInOneKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                    <p className="text-[11px] text-[#667085]">
                      Dipakai opsional untuk mengambil sisa saldo All-in-One API saat Tes Koneksi.
                    </p>
                  </div>
                  <div className="space-y-1">
                    <input
                      type="url"
                      value={config.dagangBotEndpointUrl || ''}
                      onChange={(e) => {
                        setConnectionTestResult(null);
                        setConfig((prev) => ({ ...prev, dagangBotEndpointUrl: e.target.value }));
                      }}
                      placeholder="https://dagangbot.co.id/api/v1/ai"
                      className="w-full min-h-[38px] px-3 py-1.5 text-xs bg-white border border-[#D0D5DD] rounded-xl outline-none focus:border-[var(--brand-accent)]"
                    />
                    <p className="text-[11px] text-[#667085]">
                      Endpoint DagangBot AI Gateway (default: https://dagangbot.co.id/api/v1/ai).
                    </p>
                  </div>
                </div>
              </div>

              {/* Per-Provider Model Inputs */}
              <div className="py-4 grid grid-cols-1 md:grid-cols-[210px_minmax(0,1fr)] gap-3 items-start">
                <span className="font-semibold text-[#344054] pt-2">Model OpenAI (teks)</span>
                <div className="max-w-md space-y-1">
                  <input
                    type="text"
                    value={config.openAiModel}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, openAiModel: e.target.value }))
                    }
                    placeholder="gpt-4o-mini"
                    className="w-full min-h-[38px] px-3 py-1.5 text-xs font-mono bg-white border border-[#D0D5DD] rounded-xl outline-none focus:border-[var(--brand-accent)]"
                  />
                </div>
              </div>

              <div className="py-4 grid grid-cols-1 md:grid-cols-[210px_minmax(0,1fr)] gap-3 items-start">
                <span className="font-semibold text-[#344054] pt-2">Model Claude (teks)</span>
                <div className="max-w-md space-y-1">
                  <input
                    type="text"
                    value={config.claudeModel}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, claudeModel: e.target.value }))
                    }
                    placeholder="claude-3-5-sonnet-latest"
                    className="w-full min-h-[38px] px-3 py-1.5 text-xs font-mono bg-white border border-[#D0D5DD] rounded-xl outline-none focus:border-[var(--brand-accent)]"
                  />
                  <p className="text-[11px] text-[#667085]">
                    Ganti nama model jika tidak tersedia di akun Anthropic Anda.
                  </p>
                </div>
              </div>

              <div className="py-4 grid grid-cols-1 md:grid-cols-[210px_minmax(0,1fr)] gap-3 items-start">
                <span className="font-semibold text-[#344054] pt-2">Model DeepSeek (teks)</span>
                <div className="max-w-md space-y-1">
                  <input
                    type="text"
                    value={config.deepSeekModel}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, deepSeekModel: e.target.value }))
                    }
                    placeholder="deepseek-chat"
                    className="w-full min-h-[38px] px-3 py-1.5 text-xs font-mono bg-white border border-[#D0D5DD] rounded-xl outline-none focus:border-[var(--brand-accent)]"
                  />
                  <p className="text-[11px] text-[#667085]">
                    Contoh: deepseek-chat (V3) atau deepseek-reasoner (R1).
                  </p>
                </div>
              </div>

              <div className="py-4 grid grid-cols-1 md:grid-cols-[210px_minmax(0,1fr)] gap-3 items-start">
                <span className="font-semibold text-[#344054] pt-2">Model DagangBot (teks)</span>
                <div className="max-w-md space-y-1">
                  <input
                    type="text"
                    value={config.dagangBotModel || ''}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, dagangBotModel: e.target.value }))
                    }
                    placeholder="gpt-4o-mini"
                    className="w-full min-h-[38px] px-3 py-1.5 text-xs font-mono bg-white border border-[#D0D5DD] rounded-xl outline-none focus:border-[var(--brand-accent)]"
                  />
                  <p className="text-[11px] text-[#667085]">
                    Pilihan model di DagangBot Gateway, contoh: gpt-4o-mini, claude-3-5-sonnet, deepseek-chat, atau conversational-v1.
                  </p>
                </div>
              </div>
            </div>

            {connectionTestResult && (
              <div
                className={`rounded-xl border p-3.5 text-xs space-y-2 ${
                  connectionTestResult.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                <div className="flex items-start gap-2">
                  {connectionTestResult.ok ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="font-semibold break-words">{connectionTestResult.message}</div>
                    {connectionTestResult.endpoint && (
                      <div className="text-[11px] opacity-80 font-mono truncate">
                        {connectionTestResult.endpoint}
                      </div>
                    )}
                  </div>
                </div>
                {connectionTestResult.models && connectionTestResult.models.length > 0 && (
                  <div className="pt-1 border-t border-emerald-200/70 space-y-1.5">
                    <div className="text-[11px] font-semibold text-emerald-800">
                      Klik model untuk memilih bagi provider {activeAi.shortLabel}:
                    </div>
                    <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                      {connectionTestResult.models.map((modelId) => {
                        const isPicked = activeAi.model.trim() === modelId;
                        return (
                          <button
                            key={modelId}
                            type="button"
                            onClick={() =>
                              setConfig((prev) => {
                                if (prev.textProvider === 'openai') {
                                  return { ...prev, openAiModel: modelId };
                                }
                                if (prev.textProvider === 'claude') {
                                  return { ...prev, claudeModel: modelId };
                                }
                                if (prev.textProvider === 'deepseek') {
                                  return { ...prev, deepSeekModel: modelId };
                                }
                                return { ...prev, dagangBotModel: modelId };
                              })
                            }
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-mono border transition-colors cursor-pointer ${
                              isPicked
                                ? 'bg-emerald-700 text-white border-emerald-700 font-semibold'
                                : 'bg-white text-emerald-900 border-emerald-300 hover:bg-emerald-100'
                            }`}
                          >
                            {modelId}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* SECTION 4: GAMBAR OTOMATIS & MEDIA */}
          <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 sm:p-6">
            <h3 className="text-sm font-bold text-[#101828] pb-3 border-b border-[#EAECF0]">
              Gambar Otomatis &amp; Media
            </h3>
            <div className="divide-y divide-[#EAECF0] text-xs">
              {/* Gambar otomatis checkboxes */}
              <div className="py-4 grid grid-cols-1 md:grid-cols-[210px_minmax(0,1fr)] gap-3 items-start">
                <span className="font-semibold text-[#344054] pt-0.5">Gambar otomatis</span>
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-5">
                    <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-[#101828]">
                      <input
                        type="checkbox"
                        checked={config.autoGenerateInlineImages}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            autoGenerateInlineImages: e.target.checked,
                          }))
                        }
                        className="rounded border-slate-300 accent-[var(--brand-accent)]"
                      />
                      <span>Buat gambar ilustrasi di dalam artikel</span>
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-[#101828]">
                      <input
                        type="checkbox"
                        checked={config.autoGenerateThumbnail}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            autoGenerateThumbnail: e.target.checked,
                          }))
                        }
                        className="rounded border-slate-300 accent-[var(--brand-accent)]"
                      />
                      <span>Buat thumbnail (featured image)</span>
                    </label>
                  </div>
                  <p className="text-[11px] text-[#667085]">
                    Brief yang ditandai foto asli perusahaan tidak dibuat AI dan tetap berupa catatan brief.
                  </p>
                </div>
              </div>

              {/* Sumber gambar artikel */}
              <div className="py-4 grid grid-cols-1 md:grid-cols-[210px_minmax(0,1fr)] gap-3 items-start">
                <span className="font-semibold text-[#344054] pt-2">Sumber gambar artikel</span>
                <div className="space-y-1.5 max-w-lg">
                  <CustomSelect
                    value={config.articleImageSource}
                    onChange={(val) =>
                      setConfig((prev) => ({
                        ...prev,
                        articleImageSource: val === 'gallery' ? 'gallery' : 'ai',
                      }))
                    }
                    ariaLabel="Sumber gambar artikel"
                    className="w-full min-h-[38px] px-3 py-1.5 text-xs bg-white border border-[#D0D5DD] rounded-xl outline-none"
                    options={[
                      { value: 'ai', label: 'Generate via AI (OpenAI / DagangBot)' },
                      { value: 'gallery', label: 'Ambil dari Galeri Media CMS' },
                    ]}
                  />
                  <p className="text-[11px] text-[#667085]">
                    Pilih Galeri Media CMS ({mediaAssets.length} aset tersedia) untuk memakai foto aset perusahaan dan menghemat saldo API.
                  </p>
                </div>
              </div>

              {/* Sumber thumbnail */}
              <div className="py-4 grid grid-cols-1 md:grid-cols-[210px_minmax(0,1fr)] gap-3 items-start">
                <span className="font-semibold text-[#344054] pt-2">Sumber thumbnail</span>
                <div className="space-y-1.5 max-w-lg">
                  <CustomSelect
                    value={config.thumbnailImageSource}
                    onChange={(val) =>
                      setConfig((prev) => ({
                        ...prev,
                        thumbnailImageSource: val === 'gallery' ? 'gallery' : 'ai',
                      }))
                    }
                    ariaLabel="Sumber thumbnail"
                    className="w-full min-h-[38px] px-3 py-1.5 text-xs bg-white border border-[#D0D5DD] rounded-xl outline-none"
                    options={[
                      { value: 'ai', label: 'Generate via AI (Unik per Judul Artikel)' },
                      { value: 'gallery', label: 'Ambil otomatis dari Galeri Media CMS' },
                    ]}
                  />
                  <p className="text-[11px] text-[#667085]">
                    Bisa diatur agar thumbnail diambil otomatis dari Galeri Media saat impor JSON tanpa memanggil AI.
                  </p>
                </div>
              </div>

              {/* Pencocokan foto galeri */}
              <div className="py-4 grid grid-cols-1 md:grid-cols-[210px_minmax(0,1fr)] gap-3 items-start">
                <span className="font-semibold text-[#344054] pt-2">Pencocokan foto galeri</span>
                <div className="space-y-1.5 max-w-lg">
                  <CustomSelect
                    value={config.galleryMatchMode}
                    onChange={(val) =>
                      setConfig((prev) => ({
                        ...prev,
                        galleryMatchMode: val === 'random' ? 'random' : 'smart',
                      }))
                    }
                    ariaLabel="Pencocokan foto galeri"
                    className="w-full min-h-[38px] px-3 py-1.5 text-xs bg-white border border-[#D0D5DD] rounded-xl outline-none"
                    options={[
                      { value: 'smart', label: 'Pencocokan Cerdas (Smart Match relevansi judul & Alt foto)' },
                      { value: 'random', label: 'Bergilir dari Galeri Media (Anti-duplikasi per batch)' },
                    ]}
                  />
                </div>
              </div>

              {/* Rasio & resolusi default */}
              <div className="py-4 grid grid-cols-1 md:grid-cols-[210px_minmax(0,1fr)] gap-3 items-start">
                <span className="font-semibold text-[#344054] pt-2">Rasio &amp; resolusi default</span>
                <div className="max-w-lg">
                  <CustomSelect
                    value={config.imageRatio}
                    onChange={(val) =>
                      setConfig((prev) => ({
                        ...prev,
                        imageRatio: val === '1:1' || val === '9:16' ? val : '16:9',
                      }))
                    }
                    ariaLabel="Rasio & resolusi default"
                    className="w-full min-h-[38px] px-3 py-1.5 text-xs bg-white border border-[#D0D5DD] rounded-xl outline-none"
                    options={[
                      { value: '16:9', label: 'Landscape 16:9 (Rekomendasi Blog & Thumbnail)' },
                      { value: '1:1', label: 'Persegi 1:1 (Infografis & Standar)' },
                      { value: '9:16', label: 'Portrait 9:16 (Vertikal & Mobile)' },
                    ]}
                  />
                </div>
              </div>

              {/* Ilustrasi per artikel */}
              <div className="py-4 grid grid-cols-1 md:grid-cols-[210px_minmax(0,1fr)] gap-3 items-start">
                <span className="font-semibold text-[#344054] pt-2">Ilustrasi per artikel</span>
                <div className="space-y-1.5 max-w-lg">
                  <CustomSelect
                    value={config.illustrationsPerArticle}
                    onChange={(val) =>
                      setConfig((prev) => ({
                        ...prev,
                        illustrationsPerArticle:
                          val === '0' || val === '1' || val === '2' || val === '3' || val === '4'
                            ? val
                            : 'auto',
                      }))
                    }
                    ariaLabel="Ilustrasi per artikel"
                    className="w-full min-h-[38px] px-3 py-1.5 text-xs bg-white border border-[#D0D5DD] rounded-xl outline-none"
                    options={[
                      { value: 'auto', label: 'Sesuaikan otomatis dengan kebutuhan artikel (1–3 ilustrasi)' },
                      { value: '0', label: '0 — Hanya Thumbnail (tanpa ilustrasi di dalam artikel)' },
                      { value: '1', label: 'Maksimal 1 ilustrasi di dalam artikel' },
                      { value: '2', label: 'Maksimal 2 ilustrasi di dalam artikel' },
                      { value: '3', label: 'Maksimal 3 ilustrasi di dalam artikel' },
                      { value: '4', label: 'Maksimal 4 ilustrasi di dalam artikel' },
                    ]}
                  />
                  <p className="text-[11px] text-[#667085]">
                    Thumbnail tidak termasuk hitungan ilustrasi di dalam isi artikel.
                  </p>
                </div>
              </div>

              {/* Model gambar */}
              <div className="py-4 grid grid-cols-1 md:grid-cols-[210px_minmax(0,1fr)] gap-3 items-start">
                <span className="font-semibold text-[#344054] pt-2">Model gambar</span>
                <div className="max-w-lg">
                  <CustomSelect
                    value={config.imageModel}
                    onChange={(val) =>
                      setConfig((prev) => ({
                        ...prev,
                        imageModel:
                          val === 'dall-e-3' || val === 'dall-e-2' || val === 'manual'
                            ? val
                            : 'dagangbot',
                      }))
                    }
                    ariaLabel="Model gambar"
                    className="w-full min-h-[38px] px-3 py-1.5 text-xs bg-white border border-[#D0D5DD] rounded-xl outline-none"
                    options={[
                      { value: 'dagangbot', label: 'Otomatis ikuti Provider Aktif (dagangbot / openai)' },
                      { value: 'dall-e-3', label: 'DALL-E 3 (Rekomendasi)' },
                      { value: 'dall-e-2', label: 'DALL-E 2 (Alternatif hemat)' },
                      { value: 'manual', label: 'Mode Prompt Manual' },
                    ]}
                  />
                </div>
              </div>

              {/* Kualitas gambar */}
              <div className="py-4 grid grid-cols-1 md:grid-cols-[210px_minmax(0,1fr)] gap-3 items-start">
                <span className="font-semibold text-[#344054] pt-2">Kualitas gambar</span>
                <div className="max-w-lg">
                  <CustomSelect
                    value={config.imageQuality}
                    onChange={(val) =>
                      setConfig((prev) => ({
                        ...prev,
                        imageQuality: val === 'low' || val === 'high' ? val : 'medium',
                      }))
                    }
                    ariaLabel="Kualitas gambar"
                    className="w-full min-h-[38px] px-3 py-1.5 text-xs bg-white border border-[#D0D5DD] rounded-xl outline-none"
                    options={[
                      { value: 'low', label: 'Rendah (paling murah)' },
                      { value: 'medium', label: 'Sedang (rekomendasi)' },
                      { value: 'high', label: 'Tinggi (paling detail)' },
                    ]}
                  />
                </div>
              </div>

              {/* Gaya gambar */}
              <div className="py-4 grid grid-cols-1 md:grid-cols-[210px_minmax(0,1fr)] gap-3 items-start">
                <span className="font-semibold text-[#344054] pt-2">Gaya gambar</span>
                <div className="space-y-1.5 max-w-xl">
                  <input
                    type="text"
                    value={config.imageStyle}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, imageStyle: e.target.value }))
                    }
                    placeholder={DEFAULT_IMAGE_STYLE}
                    className="w-full min-h-[38px] px-3 py-1.5 text-xs bg-white border border-[#D0D5DD] rounded-xl outline-none focus:border-[var(--brand-accent)]"
                  />
                  <p className="text-[11px] text-[#667085]">
                    Disamakan untuk semua gambar agar tampilan artikel dan cover website konsisten.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* SECTION 5: TEMPLATE PROMPT ARTIKEL */}
          <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 sm:p-6 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-[#101828]">Template Prompt Artikel</h3>
              <p className="text-[11px] text-[#667085] mt-1">
                Bagian Tujuan Artikel, Gaya Funnel, dan Instruksi Penulisan bisa diedit. Placeholder yang tersedia:{' '}
                <code className="px-1 bg-slate-100 rounded">{'{{MIN_TOFU}}'}</code>,{' '}
                <code className="px-1 bg-slate-100 rounded">{'{{MIN_MOFU}}'}</code>,{' '}
                <code className="px-1 bg-slate-100 rounded">{'{{MIN_BOFU}}'}</code>.
              </p>
            </div>

            <textarea
              rows={9}
              value={config.promptTemplate}
              onChange={(e) =>
                setConfig((prev) => ({ ...prev, promptTemplate: e.target.value }))
              }
              className="w-full p-3.5 text-xs font-mono leading-relaxed bg-[#F9FAFB] border border-[#D0D5DD] focus:border-[var(--brand-accent)] focus:bg-white rounded-xl outline-none"
            />

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setShowLockedPrompt((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#344054] cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5 text-[#667085]" />
                Lihat bagian yang dikunci (Gambar, SEO Data, Format Output JSON)
              </button>
              <p className="text-[11px] text-[#667085]">
                Bagian ini tidak bisa diubah agar file JSON dari AI selalu valid saat di-upload ke CMS.
              </p>
              {showLockedPrompt && (
                <pre className="p-3.5 rounded-xl bg-[#0C111D] text-slate-200 text-[11px] font-mono overflow-x-auto leading-relaxed">
{`[
  {
    "title": "Judul artikel SEO yang menarik",
    "summary": "Ringkasan 1-2 kalimat untuk preview beranda",
    "content": "<h2>Subjudul</h2><p>Isi artikel lengkap terstruktur dengan H2, H3, dan paragraf rapi...</p>",
    "category": "${config.defaultCategory || 'Business Growth'}",
    "tags": ["Tag1", "Tag2", "Tag3"],
    "focusKeyphrase": "kata kunci utama",
    "metaTitle": "Meta Title SEO (maks 60 karakter)",
    "metaDescription": "Meta Description SEO (maks 155 karakter)"
  }
]`}
                </pre>
              )}
            </div>
          </div>

          {/* BOTTOM ACTION BAR */}
          <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 sm:px-6 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                disabled={saving || testingConnection}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
              </button>
              <button
                type="button"
                disabled={testingConnection || saving}
                onClick={() => void handleTestConnection()}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#101828] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {testingConnection ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <PlugZap className="w-3.5 h-3.5" />
                )}
                {testingConnection ? 'Menguji...' : 'Tes Koneksi API'}
              </button>
              <button
                type="button"
                disabled={saving || testingConnection}
                onClick={() =>
                  void persistConfig(
                    { promptTemplate: DEFAULT_PROMPT_TEMPLATE },
                    'Template prompt dikembalikan ke default.'
                  )
                }
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#344054] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Kembalikan Template Prompt ke Default
              </button>
            </div>
            <span className="text-[11px] text-[#667085]">
              Terakhir diperbarui: <strong className="text-[#344054]">{formatDate(config.updatedAt)}</strong>
            </span>
          </div>
        </form>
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
