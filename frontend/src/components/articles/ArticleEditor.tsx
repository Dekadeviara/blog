import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  ArrowLeft,
  Send,
  AlertCircle,
  Eye,
  Save,
  Upload,
  CheckCircle2,
  BookOpen,
  Lock,
  X,
  CalendarClock,
  History,
  SlidersHorizontal,
  ExternalLink,
  RefreshCw,
  Video,
  FolderOpen,
} from 'lucide-react';
import type { Article, PostRevision, PostSEO, TagItem, User } from '../../types';
import { ROLE_LABELS } from '../../types';
import { uploadImageAsWebP, formatFileBytes } from '../../utils/imageUpload';
import { RichTextEditor } from './RichTextEditor';
import { PostSEOPanel } from './PostSEOPanel';
import { ProductVideoEmbed } from './ProductVideoEmbed';
import { CustomSelect } from '../ui/CustomSelect';
import { CustomDatePicker } from '../ui/CustomDatePicker';
import { analyzePostSEO, ensureHTMLContent, stripHTML } from '../../utils/seoAnalyzer';

export const ARTICLE_CATEGORY_OPTIONS = [
  'Design',
  'Product',
  'Development',
  'Business Growth',
  'Customer Support',
  'Leadership',
  'Management',
  'Interviews',
];

const DEFAULT_COVER_IMAGE =
  'https://images.unsplash.com/photo-1518770660439-4636190af475?q=80&w=1200&auto=format&fit=crop';

const DRAFT_STORAGE_KEY = 'polindra_article_draft_v1';

function slugifyText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

function estimateReadTime(htmlOrText: string): string {
  const words = stripHTML(ensureHTMLContent(htmlOrText)).split(/\s+/).filter(Boolean).length;
  const mins = Math.max(1, Math.ceil(words / 200));
  return `${mins} min read`;
}

// Convert UTC ISO string -> YYYY-MM-DDTHH:mm in WIB (UTC+7)
function utcISOToWIBInput(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const wibMs = d.getTime() + 7 * 60 * 60 * 1000;
  const wib = new Date(wibMs);
  return wib.toISOString().slice(0, 16);
}

// Convert YYYY-MM-DDTHH:mm (WIB) -> UTC ISO string
function wibInputToUTCISO(wibLocal: string): string | undefined {
  if (!wibLocal) return undefined;
  const parsed = new Date(`${wibLocal}:00+07:00`);
  if (Number.isNaN(parsed.getTime())) return undefined;
  return parsed.toISOString();
}

interface ArticleEditorProps {
  initialArticle?: Article | null;
  defaultSeries?: {
    seriesTitle: string;
    seriesSlug: string;
    seriesOrder: number;
    isPaid: boolean;
  } | null;
  currentUser?: User | null;
  authToken?: string;
  categories?: string[];
  backLabel?: string;
  embedded?: boolean;
  onCancel: () => void;
  onSaved: (article: Article, isEdit: boolean) => void;
  onOpenTerms?: () => void;
}

export const ArticleEditor: React.FC<ArticleEditorProps> = ({
  initialArticle = null,
  defaultSeries = null,
  currentUser = null,
  authToken = '',
  categories = ARTICLE_CATEGORY_OPTIONS,
  backLabel = 'Kembali',
  embedded = false,
  onCancel,
  onSaved,
  onOpenTerms,
}) => {
  const categoryOptions = useMemo(() => {
    const base = categories.length > 0 ? [...categories] : [...ARTICLE_CATEGORY_OPTIONS];
    if (initialArticle?.category && !base.includes(initialArticle.category)) {
      base.push(initialArticle.category);
    }
    return base;
  }, [categories, initialArticle?.category]);

  const isEdit = Boolean(initialArticle);
  const isReader = currentUser?.role === 'pembaca';
  const isPrivileged = currentUser?.role === 'admin' || currentUser?.role === 'super_admin';

  const [title, setTitle] = useState(initialArticle?.title ?? '');
  const [slug, setSlug] = useState(initialArticle?.slug ?? '');
  const [slugTouched, setSlugTouched] = useState(Boolean(initialArticle?.slug));
  const [summary, setSummary] = useState(initialArticle?.summary ?? '');
  const [category, setCategory] = useState(initialArticle?.category ?? categoryOptions[0] ?? 'Design');
  const [isCustomCategory, setIsCustomCategory] = useState(false);
  const [coverImage, setCoverImage] = useState(initialArticle?.coverImage ?? '');
  const [coverAlt, setCoverAlt] = useState(initialArticle?.coverAlt ?? '');
  const [coverCaption, setCoverCaption] = useState(initialArticle?.coverCaption ?? '');
  const [productVideoUrl, setProductVideoUrl] = useState(initialArticle?.productVideoUrl ?? '');
  const [tagsInput, setTagsInput] = useState((initialArticle?.tags || []).join(', '));
  const [content, setContent] = useState(initialArticle?.content ?? '');
  const [keyPoints, setKeyPoints] = useState((initialArticle?.keyPoints || []).join('\n'));
  const [seriesTitle, setSeriesTitle] = useState(
    initialArticle?.seriesTitle ?? defaultSeries?.seriesTitle ?? ''
  );
  const [seriesSlug, setSeriesSlug] = useState(
    initialArticle?.seriesSlug ?? defaultSeries?.seriesSlug ?? ''
  );
  const [seriesOrder, setSeriesOrder] = useState<number>(
    initialArticle?.seriesOrder || defaultSeries?.seriesOrder || 1
  );
  const [isPaid, setIsPaid] = useState<boolean>(
    initialArticle ? Boolean(initialArticle.isPaid) : Boolean(defaultSeries?.isPaid)
  );
  const [seo, setSeo] = useState<PostSEO>(
    initialArticle?.seo ?? { schemaType: 'BlogPosting' }
  );
  const [scheduleWIB, setScheduleWIB] = useState<string>(
    utcISOToWIBInput(initialArticle?.scheduledAt)
  );
  const [publishIntent, setPublishIntent] = useState<'now' | 'scheduled'>(
    initialArticle?.scheduledAt &&
      (initialArticle?.status === 'scheduled' ||
        initialArticle?.status === 'pending' ||
        initialArticle?.status === 'draft')
      ? 'scheduled'
      : 'now'
  );
  const [version, setVersion] = useState<number>(initialArticle?.version || 1);
  const [versionConflict, setVersionConflict] = useState(false);

  const [showUrlInput, setShowUrlInput] = useState(false);
  const [agreedTerms, setAgreedTerms] = useState(!isReader);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [lastAutosaved, setLastAutosaved] = useState<string>('');
  const [previewLoading, setPreviewLoading] = useState(false);

  const [availableTags, setAvailableTags] = useState<TagItem[]>([]);
  const [revisions, setRevisions] = useState<PostRevision[]>([]);
  const [showRevisions, setShowRevisions] = useState(false);

  const [coverLoadError, setCoverLoadError] = useState(false);
  const [isDraggingCover, setIsDraggingCover] = useState(false);
  const [coverUploading, setCoverUploading] = useState(false);
  const [coverUploadError, setCoverUploadError] = useState('');
  const [coverMeta, setCoverMeta] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoFileInputRef = useRef<HTMLInputElement>(null);
  const [videoUploading, setVideoUploading] = useState(false);
  const [videoUploadError, setVideoUploadError] = useState('');
  const [videoUploadPolicy, setVideoUploadPolicy] = useState<{
    folderEnabled: boolean;
    maxSizeMB: number;
  }>({ folderEnabled: true, maxSizeMB: 1.3 });

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Load tags, video upload policy & revisions
  useEffect(() => {
    fetch('/api/tags')
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => setAvailableTags(Array.isArray(data) ? data : []))
      .catch(() => {});
    fetch('/api/settings/paywall')
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!json) return;
        const folderEnabled = Boolean(
          json.videoFolderEnabled ?? json.data?.videoFolderEnabled ?? true
        );
        const rawMB = Number(json.videoMaxSizeMB ?? json.data?.videoMaxSizeMB ?? 1.3);
        const maxSizeMB =
          Number.isFinite(rawMB) && rawMB > 0 ? Math.round(rawMB * 10) / 10 : 1.3;
        setVideoUploadPolicy({ folderEnabled, maxSizeMB });
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!isEdit || !initialArticle?.id || !authToken) {
      setRevisions([]);
      return;
    }
    fetch(`/api/articles/${initialArticle.id}/revisions`, {
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => setRevisions(Array.isArray(data) ? data : []))
      .catch(() => {});
  }, [isEdit, initialArticle?.id, authToken]);

  // Reset form when initialArticle changes
  useEffect(() => {
    if (isEdit && initialArticle) {
      setTitle(initialArticle.title ?? '');
      setSlug(initialArticle.slug ?? '');
      setSlugTouched(true);
      setSummary(initialArticle.summary ?? '');
      setCategory(initialArticle.category ?? categoryOptions[0] ?? 'Design');
      setCoverImage(initialArticle.coverImage ?? '');
      setCoverAlt(initialArticle.coverAlt ?? '');
      setCoverCaption(initialArticle.coverCaption ?? '');
      setProductVideoUrl(initialArticle.productVideoUrl ?? '');
      setTagsInput((initialArticle.tags || []).join(', '));
      setContent(initialArticle.content ?? '');
      setKeyPoints((initialArticle.keyPoints || []).join('\n'));
      setSeriesTitle(initialArticle.seriesTitle ?? '');
      setSeriesSlug(initialArticle.seriesSlug ?? '');
      setSeriesOrder(initialArticle.seriesOrder || 1);
      setIsPaid(Boolean(initialArticle.isPaid));
      setSeo(initialArticle.seo ?? { schemaType: 'BlogPosting' });
      setScheduleWIB(utcISOToWIBInput(initialArticle.scheduledAt));
      setPublishIntent(
        initialArticle.status === 'scheduled' && initialArticle.scheduledAt ? 'scheduled' : 'now'
      );
      setVersion(initialArticle.version || 1);
      setAgreedTerms(true);
    } else {
      try {
        const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed.title) setTitle(parsed.title);
          if (parsed.slug) {
            setSlug(parsed.slug);
            setSlugTouched(true);
          }
          if (parsed.summary) setSummary(parsed.summary);
          if (parsed.category) setCategory(parsed.category);
          if (parsed.coverImage && parsed.coverImage !== DEFAULT_COVER_IMAGE) {
            setCoverImage(parsed.coverImage);
          }
          if (parsed.coverAlt) setCoverAlt(parsed.coverAlt);
          if (parsed.coverCaption) setCoverCaption(parsed.coverCaption);
          if (parsed.productVideoUrl) setProductVideoUrl(parsed.productVideoUrl);
          if (parsed.tagsInput) setTagsInput(parsed.tagsInput);
          if (parsed.content) setContent(parsed.content);
          if (parsed.seo) setSeo(parsed.seo);
        }
      } catch {
        // ignore broken local draft
      }
      setAgreedTerms(!isReader);
      setVersion(1);
      if (defaultSeries) {
        setSeriesTitle(defaultSeries.seriesTitle);
        setSeriesSlug(defaultSeries.seriesSlug);
        setSeriesOrder(defaultSeries.seriesOrder);
        setIsPaid(defaultSeries.isPaid);
      }
    }
    setVersionConflict(false);
    setCoverLoadError(false);
    setCoverUploadError('');
    setCoverMeta('');
    setError('');
  }, [initialArticle, defaultSeries, isEdit, isReader]);

  // Auto-generate slug from title unless manually edited
  useEffect(() => {
    if (!slugTouched) {
      setSlug(slugifyText(title));
    }
  }, [title, slugTouched]);

  // Local autosave for new drafts
  useEffect(() => {
    if (isEdit) return;
    if (!title.trim() && !summary.trim() && !stripHTML(content)) return;
    const t = setTimeout(() => {
      try {
        localStorage.setItem(
          DRAFT_STORAGE_KEY,
          JSON.stringify({
            title,
            slug,
            summary,
            category,
            coverImage,
            coverAlt,
            coverCaption,
            productVideoUrl,
            tagsInput,
            content,
            seo,
          })
        );
        const now = new Date();
        setLastAutosaved(
          now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
        );
      } catch {
        // ignore quota errors
      }
    }, 1000);
    return () => clearTimeout(t);
  }, [isEdit, title, slug, summary, category, coverImage, coverAlt, coverCaption, tagsInput, content, seo]);

  const handleCoverFile = async (file: File) => {
    setCoverUploading(true);
    setCoverUploadError('');
    setCoverMeta('');
    try {
      const uploaded = await uploadImageAsWebP(file, { authToken });
      setCoverLoadError(false);
      setCoverImage(uploaded.url);
      if (!coverAlt) setCoverAlt(file.name.replace(/\.[^.]+$/, ''));
      const savedPct =
        uploaded.originalSize > 0
          ? Math.max(0, Math.round((1 - uploaded.webpSize / uploaded.originalSize) * 100))
          : 0;
      const pctText = savedPct > 0 ? ` • hemat ${savedPct}%` : '';
      setCoverMeta(
        `WebP ${uploaded.width}×${uploaded.height} • ${formatFileBytes(uploaded.webpSize)}${pctText}`
      );
    } catch (err: unknown) {
      setCoverUploadError(err instanceof Error ? err.message : 'Gagal memproses gambar');
    } finally {
      setCoverUploading(false);
    }
  };

  const handleProductVideoFile = async (file: File) => {
    setVideoUploadError('');
    if (!videoUploadPolicy.folderEnabled) {
      setVideoUploadError('Upload video dari folder dinonaktifkan oleh Admin. Gunakan link YouTube atau Google Drive.');
      return;
    }
    const maxMB = videoUploadPolicy.maxSizeMB > 0 ? videoUploadPolicy.maxSizeMB : 1.3;
    const maxAllowedBytes = Math.round(maxMB * 1024 * 1024);
    if (file.size > maxAllowedBytes) {
      setVideoUploadError(
        `Ukuran video (${formatFileBytes(file.size)}) melebihi batas Admin (${maxMB} MB). Untuk video besar, unggah ke YouTube / Google Drive lalu tempel link-nya.`
      );
      return;
    }
    setVideoUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/uploads/video', {
        method: 'POST',
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
        body: fd,
      });
      if (res.status === 413) {
        throw new Error(
          `Ukuran video (${formatFileBytes(file.size)}) ditolak server (> 4,5 MB di Vercel). Unggah ke YouTube / Google Drive lalu tempel link-nya di kolom atas.`
        );
      }
      const json = await res.json().catch(() => ({}));
      const url = json?.data?.url || json?.url || '';
      if (!res.ok || !url) {
        throw new Error(json?.error || `Gagal mengunggah video (HTTP ${res.status}).`);
      }
      setProductVideoUrl(url);
    } catch (err: unknown) {
      setVideoUploadError(err instanceof Error ? err.message : 'Gagal mengunggah video.');
    } finally {
      setVideoUploading(false);
    }
  };

  const liveAnalysis = useMemo(
    () =>
      analyzePostSEO({
        title,
        slug,
        content,
        summary,
        coverImage,
        coverAlt,
        seo,
      }),
    [title, slug, content, summary, coverImage, coverAlt, seo]
  );

  const autoReadTime = estimateReadTime(content);

  const handlePreview = async () => {
    if (!isEdit || !initialArticle?.id || !authToken) {
      setError('Simpan artikel sebagai Draf terlebih dahulu untuk membuat tautan Pratinjau.');
      return;
    }
    setPreviewLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/articles/${initialArticle.id}/preview-token`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.token) {
        throw new Error(json.error || 'Gagal membuat token pratinjau');
      }
      const targetSlug = slug || initialArticle.slug;
      window.open(`/${targetSlug}/?previewToken=${encodeURIComponent(json.token)}`, '_blank', 'noopener');
    } catch (err: any) {
      setError(err?.message || 'Gagal membuka pratinjau');
    } finally {
      setPreviewLoading(false);
    }
  };

  const submitArticle = async (targetMode: 'draft' | 'publish') => {
    const isDraft = targetMode === 'draft';
    if (!title.trim()) {
      setError('Judul artikel wajib diisi.');
      return;
    }
    if (!category.trim()) {
      setError('Kategori artikel wajib diisi.');
      return;
    }
    if (!isDraft && !stripHTML(content)) {
      setError('Konten artikel wajib diisi sebelum diterbitkan.');
      return;
    }
    if (!isDraft && !isEdit && isReader && !agreedTerms) {
      setMobileSidebarOpen(true);
      setError('Centang persetujuan Syarat & Ketentuan menulis sebelum mengirim artikel.');
      return;
    }

    const scheduledUTC =
      publishIntent === 'scheduled' ? wibInputToUTCISO(scheduleWIB) : undefined;
    if (!isDraft && publishIntent === 'scheduled' && !scheduledUTC) {
      setMobileSidebarOpen(true);
      setError('Pilih tanggal dan jam tayang WIB untuk penjadwalan artikel.');
      return;
    }

    setSubmitting(true);
    setError('');
    setVersionConflict(false);

    const parsedTags = tagsInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 8);
    const finalTags = parsedTags.length > 0 ? parsedTags : [category.trim().split(' ')[0]];

    const enrichedSEO: PostSEO = {
      ...seo,
      schemaType: seo.schemaType || 'BlogPosting',
      seoStatus: liveAnalysis.seoStatus,
      readabilityStatus: liveAnalysis.readabilityStatus,
      seoIssues: liveAnalysis.seoIssues,
      readabilityIssues: liveAnalysis.readabilityIssues,
    };

    try {
      if (isEdit && initialArticle) {
        const nextStatus = isDraft
          ? 'draft'
          : isReader
            ? 'pending'
            : publishIntent === 'scheduled'
              ? 'scheduled'
              : 'published';
        const isSelfArticleMode = !isPrivileged || currentUser?.role === 'penulis';
        const updateEndpoint = isSelfArticleMode
          ? `/api/my/articles/${initialArticle.id}`
          : `/api/admin/articles/${initialArticle.id}`;

        const res = await fetch(updateEndpoint, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            title: title.trim(),
            slug: slug.trim() || slugifyText(title),
            category: category.trim(),
            summary: summary.trim(),
            content,
            readTime: autoReadTime,
            coverImage: isDraft ? coverImage.trim() : coverImage.trim() || DEFAULT_COVER_IMAGE,
            coverAlt: coverAlt.trim(),
            coverCaption: coverCaption.trim(),
            productVideoUrl: productVideoUrl.trim(),
            tags: finalTags,
            status: nextStatus,
            scheduledAt: scheduledUTC,
            expectedVersion: version,
            seo: enrichedSEO,
            seriesSlug: seriesSlug.trim(),
            seriesTitle: seriesTitle.trim(),
            seriesOrder:
              seriesSlug.trim() || seriesTitle.trim() ? Math.max(1, Number(seriesOrder) || 1) : 0,
            isPaid,
          }),
        });
        const json = await res.json().catch(() => ({}));
        if (res.status === 409) {
          setVersionConflict(true);
          throw new Error(
            json.error || 'Versi artikel berubah di tab/sesi lain. Muat ulang versi terbaru sebelum menyimpan.'
          );
        }
        if (!res.ok) {
          throw new Error(json.error || 'Gagal memperbarui artikel');
        }
        const savedArticle: Article = json.data;
        if (savedArticle.version) setVersion(savedArticle.version);
        onSaved(savedArticle, true);
      } else {
        const parsedKeyPoints = isPrivileged
          ? keyPoints
              .split('\n')
              .map((s) => s.trim())
              .filter(Boolean)
          : [];

        const nextStatus = isDraft
          ? 'draft'
          : !isReader && publishIntent === 'scheduled'
            ? 'scheduled'
            : undefined;

        const payload = {
          title: title.trim(),
          slug: slug.trim() || slugifyText(title),
          summary: summary.trim(),
          category: category.trim(),
          coverImage: isDraft ? coverImage.trim() : coverImage.trim() || DEFAULT_COVER_IMAGE,
          coverAlt: coverAlt.trim(),
          coverCaption: coverCaption.trim(),
          productVideoUrl: productVideoUrl.trim(),
          readTime: autoReadTime,
          content,
          keyPoints: parsedKeyPoints,
          tags: finalTags,
          featured: false,
          status: nextStatus,
          scheduledAt: scheduledUTC,
          seo: enrichedSEO,
          seriesSlug: seriesSlug.trim(),
          seriesTitle: seriesTitle.trim(),
          seriesOrder:
            seriesSlug.trim() || seriesTitle.trim() ? Math.max(1, Number(seriesOrder) || 1) : 0,
          isPaid,
          author: {
            name: currentUser?.name || 'Kontributor Polindra',
            role: currentUser ? ROLE_LABELS[currentUser.role] : 'Kontributor',
            avatar:
              currentUser?.avatar ||
              'https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=200&auto=format&fit=crop',
            bio: isReader
              ? 'Pembaca & kontributor artikel komunitas Polindra.'
              : 'Penulis & tim editorial publikasi Polindra.',
          },
        };

        const res = await fetch('/api/articles', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          },
          body: JSON.stringify(payload),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(json.error || 'Gagal mengirim artikel');
        }
        localStorage.removeItem(DRAFT_STORAGE_KEY);
        onSaved(json.data, false);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan sistem');
    } finally {
      setSubmitting(false);
    }
  };

  const addQuickTag = (tagName: string) => {
    const current = tagsInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!current.some((t) => t.toLowerCase() === tagName.toLowerCase())) {
      setTagsInput([...current, tagName].join(', '));
    }
  };

  const statusBadge = () => {
    const st = initialArticle?.status || 'draft';
    const map: Record<string, string> = {
      published: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      scheduled: 'bg-indigo-50 text-indigo-700 border-indigo-200',
      pending: 'bg-amber-50 text-amber-700 border-amber-200',
      trash: 'bg-rose-50 text-rose-700 border-rose-200',
      draft: 'bg-slate-100 text-slate-700 border-slate-200',
    };
    const labelMap: Record<string, string> = {
      published: 'Terbit',
      scheduled: 'Terjadwal',
      pending: 'Menunggu Review',
      trash: 'Sampah',
      draft: 'Draf',
    };
    return (
      <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${map[st] || map.draft}`}>
        {labelMap[st] || 'Draf'}
      </span>
    );
  };

  return (
    <div className={embedded ? 'space-y-5' : 'min-h-screen bg-[#F9FAFB] pb-16'}>
      {/* Top Action Bar */}
      <div
        className={
          embedded
            ? 'rounded-2xl border border-[#EAECF0] bg-white p-3 sm:px-4 sm:py-3'
            : 'sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-[#EAECF0]'
        }
      >
        <div
          className={
            embedded
              ? 'w-full flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2.5 sm:gap-3'
              : 'max-w-7xl mx-auto px-3 sm:px-6 py-2.5 sm:py-0 sm:h-16 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3'
          }
        >
          <div className="flex items-center justify-between sm:justify-start gap-2.5 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={onCancel}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 px-2 py-1.5 rounded-lg hover:bg-slate-100 cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
                <span className="sm:hidden">Kembali</span>
                <span className="hidden sm:inline">{backLabel}</span>
              </button>
              <div className="flex items-center gap-1.5 min-w-0">
                {statusBadge()}
                {isEdit && <span className="text-[11px] font-mono text-slate-400">v{version}</span>}
                {lastAutosaved && !isEdit && (
                  <span className="hidden md:inline text-[11px] text-slate-400">
                    Draf lokal tersimpan {lastAutosaved}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen((v) => !v)}
              aria-expanded={mobileSidebarOpen}
              className={`${
                embedded ? 'xl:hidden' : 'lg:hidden'
              } inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                mobileSidebarOpen
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-[#EAECF0] bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Pengaturan</span>
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={() => void submitArticle('draft')}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-xl border border-[#EAECF0] bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              title="Simpan sebagai Draf"
            >
              <Save className="w-3.5 h-3.5" />
              <span className="sm:hidden">Draf</span>
              <span className="hidden sm:inline">Simpan Draf</span>
            </button>

            <button
              type="button"
              disabled={previewLoading}
              onClick={() => void handlePreview()}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-xl border border-[#EAECF0] bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              title="Buka halaman pratinjau aman (noindex)"
            >
              <Eye className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Pratinjau</span>
              <ExternalLink className="w-3 h-3 text-slate-400" />
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={() => void submitArticle('publish')}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-xl bg-[var(--brand-accent)] text-white text-xs font-semibold hover:bg-[var(--brand-accent-hover)] shadow-xs disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              {submitting
                ? 'Menyimpan...'
                : isReader
                  ? publishIntent === 'scheduled'
                    ? 'Kirim & Jadwalkan'
                    : 'Kirim Review'
                  : publishIntent === 'scheduled'
                    ? 'Jadwalkan'
                    : 'Terbitkan'}
            </button>
          </div>
        </div>
      </div>

      {/* Main 2-Column Workspace */}
      <div className={embedded ? '' : 'max-w-7xl mx-auto px-4 sm:px-6 pt-6'}>
        {error && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{error}</span>
            </div>
            {versionConflict && (
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-rose-600 text-white font-semibold hover:bg-rose-700"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Muat Ulang
              </button>
            )}
          </div>
        )}

        <div
          className={`grid grid-cols-1 ${
            embedded ? 'xl:grid-cols-[minmax(0,1fr)_320px]' : 'lg:grid-cols-[minmax(0,1fr)_340px]'
          } gap-5 items-start`}
        >
          {/* LEFT: Main Writing & SEO Column */}
          <div className="space-y-5 min-w-0">
            <div className="rounded-2xl border border-[#EAECF0] bg-white p-4 sm:p-6 space-y-4">
              <div>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Tulis judul artikel yang kuat..."
                  className="w-full text-xl sm:text-3xl font-extrabold text-slate-900 placeholder:text-slate-300 focus:outline-none"
                />
              </div>

              {/* Editable Slug Bar */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                <div className="flex items-center justify-between gap-2 shrink-0">
                  <span className="text-slate-400 font-medium">Permalink:</span>
                  {slugTouched && (
                    <button
                      type="button"
                      onClick={() => {
                        setSlugTouched(false);
                        setSlug(slugifyText(title));
                      }}
                      className="sm:hidden text-[11px] font-semibold text-[var(--brand-accent)] hover:underline cursor-pointer"
                    >
                      Ikuti Judul
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-1.5 flex-1 min-w-0">
                  <span className="text-slate-500 font-mono shrink-0">sardeka.my.id/</span>
                  <input
                    type="text"
                    value={slug}
                    onChange={(e) => {
                      setSlugTouched(true);
                      setSlug(slugifyText(e.target.value));
                    }}
                    placeholder="slug-artikel"
                    className="flex-1 min-w-0 bg-white px-2.5 py-1 rounded-lg border border-slate-200 font-mono text-slate-800 focus:outline-none focus:border-[var(--brand-accent)]"
                  />
                  <span className="text-slate-400 font-mono shrink-0">/</span>
                </div>
                {slugTouched && (
                  <button
                    type="button"
                    onClick={() => {
                      setSlugTouched(false);
                      setSlug(slugifyText(title));
                    }}
                    className="hidden sm:inline text-[11px] font-semibold text-[var(--brand-accent)] hover:underline shrink-0 cursor-pointer"
                  >
                    Ikuti Judul
                  </button>
                )}
              </div>

              {/* TipTap Rich Text Editor */}
              <RichTextEditor
                value={content}
                onChange={setContent}
                token={authToken}
                placeholder="Mulai menulis isi artikel... Gunakan H2 dan H3 untuk struktur rapi dan Daftar Isi otomatis."
              />

              <div className="flex flex-wrap items-center justify-between text-xs text-slate-500 pt-1">
                <span>Estimasi baca: {autoReadTime}</span>
                <span>{liveAnalysis.wordCount} kata</span>
              </div>
            </div>

            {/* Video Produk (Di Bawah Kolom Artikel, Di Atas SEO) */}
            <div className="rounded-2xl border border-[#EAECF0] bg-white p-4 sm:p-6 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-sm font-bold text-[#101828] inline-flex items-center gap-2">
                    <Video className="w-4 h-4 text-[#101828]" />
                    Video Produk (Opsional)
                  </span>
                  <p className="text-xs text-[#667085] mt-0.5">
                    {videoUploadPolicy.folderEnabled
                      ? `Mendukung link YouTube, Shorts, Vimeo, TikTok, Google Drive, Loom, atau upload MP4/WebM (maks. ${videoUploadPolicy.maxSizeMB} MB). Tampil di bawah teks artikel.`
                      : 'Mendukung link YouTube, Shorts, Vimeo, TikTok, Google Drive, atau Loom. Upload folder dinonaktifkan oleh Admin.'}
                  </p>
                </div>
                {productVideoUrl.trim() && (
                  <button
                    type="button"
                    onClick={() => setProductVideoUrl('')}
                    className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer shrink-0"
                  >
                    Hapus
                  </button>
                )}
              </div>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={productVideoUrl}
                  onChange={(e) => {
                    setVideoUploadError('');
                    setProductVideoUrl(e.target.value);
                  }}
                  placeholder={
                    videoUploadPolicy.folderEnabled
                      ? 'https://www.youtube.com/watch?v=... atau ambil video dari folder'
                      : 'https://www.youtube.com/watch?v=... atau link video lainnya'
                  }
                  className="flex-1 min-w-0 min-h-[42px] px-3.5 py-2 text-sm border border-[#D0D5DD] rounded-xl focus:outline-none focus:border-[#101828]"
                />
                {videoUploadPolicy.folderEnabled && (
                  <>
                    <input
                      ref={videoFileInputRef}
                      type="file"
                      accept="video/mp4,video/webm,video/ogg,video/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleProductVideoFile(f);
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      disabled={videoUploading}
                      onClick={() => videoFileInputRef.current?.click()}
                      title={`Ambil file video dari folder (maks. ${videoUploadPolicy.maxSizeMB} MB)`}
                      aria-label="Ambil file video dari folder"
                      className="min-h-[42px] px-3.5 rounded-xl border border-[#D0D5DD] bg-[#F9FAFB] hover:bg-white text-[#101828] inline-flex items-center justify-center gap-1.5 text-xs font-semibold shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      <FolderOpen className="w-4 h-4" />
                      <span className="hidden sm:inline">{videoUploading ? 'Mengunggah...' : 'Folder'}</span>
                    </button>
                  </>
                )}
              </div>
              {videoUploadError && (
                <p className="text-xs font-medium text-rose-600">{videoUploadError}</p>
              )}
              {productVideoUrl.trim() && (
                <ProductVideoEmbed
                  url={productVideoUrl}
                  title={title || 'Pratinjau Video Produk'}
                />
              )}
            </div>

            {/* Yoast-style 4-Tab SEO & Readability Panel */}
            <PostSEOPanel
              title={title}
              slug={slug}
              summary={summary}
              content={content}
              coverImage={coverImage}
              coverAlt={coverAlt}
              seo={seo}
              onChange={setSeo}
            />
          </div>

          {/* RIGHT SIDEBAR (Desktop always visible, Mobile/Tablet drawer toggle at top) */}
          <aside
            className={`${
              mobileSidebarOpen ? 'block order-first' : embedded ? 'hidden xl:block' : 'hidden lg:block'
            } ${embedded ? 'xl:order-last xl:sticky xl:top-20' : 'lg:order-last lg:sticky lg:top-20'} space-y-4 sm:space-y-5 min-w-0`}
          >
            {/* Schedule & Publication */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700">
                <CalendarClock className="w-4 h-4 text-[var(--brand-accent)]" />
                Jadwal Publikasi (WIB)
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPublishIntent('now')}
                  className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                    publishIntent === 'now'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {isReader ? 'Langsung Tayang' : 'Terbit Langsung'}
                </button>
                <button
                  type="button"
                  onClick={() => setPublishIntent('scheduled')}
                  className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                    publishIntent === 'scheduled'
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  Jadwalkan WIB
                </button>
              </div>
              {publishIntent === 'scheduled' && (
                <div className="space-y-1.5 pt-1">
                  <CustomDatePicker
                    mode="datetime"
                    value={scheduleWIB}
                    onChange={setScheduleWIB}
                    ariaLabel="Jadwal terbit (WIB)"
                    placeholder="Pilih tanggal & jam WIB"
                    className="w-full min-w-0 px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-[var(--brand-accent)]"
                  />
                  <p className="text-[11px] text-slate-500">
                    {isReader
                      ? 'Waktu input dalam WIB (UTC+7). Artikel tetap ditinjau Admin, lalu tayang otomatis sesuai jadwal setelah disetujui.'
                      : 'Waktu input dalam WIB (UTC+7), disimpan sebagai UTC di server.'}
                  </p>
                </div>
              )}
            </div>

            {/* Category & Tags */}
            <div className="rounded-2xl border border-[#EAECF0] bg-white p-5 space-y-4">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                    Kategori
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      if (isCustomCategory) {
                        setIsCustomCategory(false);
                        if (!category.trim() || !categoryOptions.includes(category.trim())) {
                          setCategory(categoryOptions[0] ?? 'Design');
                        }
                      } else {
                        setIsCustomCategory(true);
                        setCategory('');
                      }
                    }}
                    className="text-[11px] font-semibold text-[var(--brand-accent)] hover:underline cursor-pointer"
                  >
                    {isCustomCategory ? 'Pilih dari daftar' : '+ Buat kategori baru'}
                  </button>
                </div>
                {isCustomCategory ? (
                  <div className="space-y-1.5">
                    <input
                      type="text"
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      placeholder="Ketik nama kategori baru, mis. Teknologi AI"
                      autoFocus
                      className="w-full px-3.5 py-2 text-sm border border-[var(--brand-accent)] rounded-xl bg-white focus:outline-none"
                    />
                    <p className="text-[11px] text-slate-500">
                      Kategori baru akan otomatis ditambahkan saat artikel disimpan.
                    </p>
                  </div>
                ) : (
                  <CustomSelect
                    value={category}
                    ariaLabel="Kategori artikel"
                    onChange={(val) => {
                      if (val === '__custom__') {
                        setIsCustomCategory(true);
                        setCategory('');
                      } else {
                        setCategory(val);
                      }
                    }}
                    className="w-full px-3.5 py-2 text-sm border border-[#EAECF0] rounded-xl bg-white focus:outline-none focus:border-[var(--brand-accent)]"
                    options={[
                      ...categoryOptions.map((cat) => ({ value: cat, label: cat })),
                      { value: '__custom__', label: '+ Buat kategori baru...' },
                    ]}
                  />
                )}
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                  Tag Artikel
                </label>
                <input
                  type="text"
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  placeholder="Pisahkan dengan koma, mis. SEO, Go, React"
                  className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-[var(--brand-accent)]"
                />
                {availableTags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {availableTags.slice(0, 8).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => addQuickTag(t.name)}
                        className="px-2 py-0.5 rounded-full text-[11px] bg-slate-100 text-slate-600 hover:bg-blue-50 hover:text-[var(--brand-accent)]"
                      >
                        + {t.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Featured Image + Alt + Caption */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Gambar Sampul
                </span>
                <button
                  type="button"
                  onClick={() => setShowUrlInput((v) => !v)}
                  className="text-[11px] font-semibold text-[var(--brand-accent)] hover:underline"
                >
                  {showUrlInput ? 'Tutup URL' : 'Tempel URL'}
                </button>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleCoverFile(file);
                  e.target.value = '';
                }}
              />

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingCover(true);
                }}
                onDragLeave={() => setIsDraggingCover(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDraggingCover(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) void handleCoverFile(file);
                }}
                onClick={() => fileInputRef.current?.click()}
                className={`cursor-pointer rounded-xl border-2 border-dashed p-3 text-center transition-colors ${
                  isDraggingCover
                    ? 'border-[var(--brand-accent)] bg-blue-50/60'
                    : 'border-slate-200 hover:border-slate-300 bg-slate-50/50'
                }`}
              >
                {coverImage && !coverLoadError ? (
                  <div className="relative aspect-video rounded-lg overflow-hidden bg-slate-100">
                    <img
                      src={coverImage}
                      alt={coverAlt || title}
                      onError={() => setCoverLoadError(true)}
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setCoverImage('');
                        setCoverMeta('');
                      }}
                      className="absolute top-2 right-2 p-1 rounded-full bg-slate-900/70 text-white hover:bg-slate-900"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="py-5 flex flex-col items-center gap-1.5 text-slate-500">
                    {coverUploading ? (
                      <span className="text-xs font-medium">Mengonversi ke WebP...</span>
                    ) : (
                      <>
                        <Upload className="w-5 h-5 text-slate-400" />
                        <span className="text-xs font-medium">Klik atau seret gambar (otomatis WebP)</span>
                      </>
                    )}
                  </div>
                )}
              </div>

              {coverMeta && (
                <p className="text-[11px] text-emerald-700 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> {coverMeta}
                </p>
              )}
              {coverUploadError && <p className="text-[11px] text-rose-600">{coverUploadError}</p>}

              {showUrlInput && (
                <input
                  type="url"
                  value={coverImage}
                  onChange={(e) => {
                    setCoverLoadError(false);
                    setCoverImage(e.target.value);
                  }}
                  placeholder="https://..."
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-[var(--brand-accent)]"
                />
              )}

              <input
                type="text"
                value={coverAlt}
                onChange={(e) => setCoverAlt(e.target.value)}
                placeholder="Alt text gambar sampul (SEO)"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-[var(--brand-accent)]"
              />
              <input
                type="text"
                value={coverCaption}
                onChange={(e) => setCoverCaption(e.target.value)}
                placeholder="Caption gambar sampul (opsional)"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-[var(--brand-accent)]"
              />
            </div>

            {/* Excerpt / Summary */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                Ringkasan / Excerpt
              </label>
              <textarea
                rows={3}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Ringkasan singkat artikel untuk kartu beranda..."
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-[var(--brand-accent)]"
              />
            </div>

            {/* Series & Paywall */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700">
                <BookOpen className="w-4 h-4 text-[var(--brand-accent)]" />
                Series &amp; Akses Premium
              </div>
              <input
                type="text"
                value={seriesTitle}
                onChange={(e) => {
                  setSeriesTitle(e.target.value);
                  if (!seriesSlug) setSeriesSlug(slugifyText(e.target.value));
                }}
                placeholder="Judul Series (opsional)"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-[var(--brand-accent)]"
              />
              {(seriesTitle || seriesSlug) && (
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={seriesSlug}
                    onChange={(e) => setSeriesSlug(slugifyText(e.target.value))}
                    placeholder="slug-series"
                    className="px-3 py-2 text-xs border border-slate-200 rounded-xl font-mono focus:outline-none"
                  />
                  <input
                    type="number"
                    min={1}
                    value={seriesOrder}
                    onChange={(e) => setSeriesOrder(Math.max(1, Number(e.target.value) || 1))}
                    placeholder="Urutan"
                    className="px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none"
                  />
                </div>
              )}
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isPaid}
                  onChange={(e) => setIsPaid(e.target.checked)}
                  className="rounded border-slate-300 text-[var(--brand-accent)]"
                />
                <Lock className="w-3.5 h-3.5 text-amber-600" />
                Khusus Member Premium (Berbayar)
              </label>
            </div>

            {/* Key Points (Privileged) */}
            {isPrivileged && (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                  Poin Utama (1 per baris)
                </label>
                <textarea
                  rows={3}
                  value={keyPoints}
                  onChange={(e) => setKeyPoints(e.target.value)}
                  placeholder="Poin penting 1&#10;Poin penting 2"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-[var(--brand-accent)]"
                />
              </div>
            )}

            {/* Revision History (Edit mode) */}
            {isEdit && revisions.length > 0 && (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
                <button
                  type="button"
                  onClick={() => setShowRevisions((v) => !v)}
                  className="w-full flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-700"
                >
                  <span className="inline-flex items-center gap-2">
                    <History className="w-4 h-4 text-[var(--brand-accent)]" />
                    Riwayat Revisi ({revisions.length})
                  </span>
                  <span className="text-[11px] font-semibold text-[var(--brand-accent)]">
                    {showRevisions ? 'Tutup' : 'Lihat'}
                  </span>
                </button>
                {showRevisions && (
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {revisions.map((rev) => (
                      <div
                        key={rev.id}
                        className="p-2.5 rounded-xl border border-slate-100 bg-slate-50 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-800">v{rev.version}</span>
                          <span className="text-[10px] text-slate-400">
                            {new Date(rev.createdAt).toLocaleString('id-ID')}
                          </span>
                        </div>
                        <div className="text-slate-600 truncate">{rev.title}</div>
                        <button
                          type="button"
                          onClick={() => {
                            setTitle(rev.title);
                            setSummary(rev.summary);
                            setContent(rev.content);
                          }}
                          className="text-[11px] font-semibold text-[var(--brand-accent)] hover:underline"
                        >
                          Pulihkan ke editor
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Terms for Readers */}
            {!isEdit && isReader && (
              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <label className="flex items-start gap-2 text-xs text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={agreedTerms}
                    onChange={(e) => setAgreedTerms(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-[var(--brand-accent)]"
                  />
                  <span>
                    Saya menyetujui{' '}
                    {onOpenTerms ? (
                      <button
                        type="button"
                        onClick={onOpenTerms}
                        className="text-[var(--brand-accent)] font-semibold hover:underline"
                      >
                        Syarat &amp; Ketentuan Penulis
                      </button>
                    ) : (
                      'Syarat & Ketentuan Penulis'
                    )}
                    .
                  </span>
                </label>
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
};
