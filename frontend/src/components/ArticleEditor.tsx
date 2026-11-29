import React, { useState, useEffect, useRef } from 'react';
import {
  ArrowLeft,
  Send,
  AlertCircle,
  Eye,
  PenLine,
  Image as ImageIcon,
  Save,
  Upload,
  CheckCircle2,
  Heading2,
  Bold,
  Italic,
  List,
  Quote,
  BookOpen,
  Lock,
  X,
} from 'lucide-react';
import type { Article, User } from '../types';
import { ROLE_LABELS } from '../types';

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
const MAX_IMAGE_WIDTH = 1440;
const MAX_IMAGE_HEIGHT = 960;
const WEBP_QUALITY = 0.82;

interface WebPConversionResult {
  blob: Blob;
  width: number;
  height: number;
  originalSize: number;
  webpSize: number;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

function estimateReadTime(text: string): string {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const mins = Math.max(1, Math.ceil(words / 200));
  return `${mins} min read`;
}

async function convertImageToWebP(file: File): Promise<WebPConversionResult> {
  if (!file.type.startsWith('image/')) {
    throw new Error('File harus berupa gambar (PNG, JPG, WebP, dll).');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Ukuran file mentah maksimal 15 MB.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gagal membaca file gambar.'));
      el.src = objectUrl;
    });

    const scale = Math.min(
      1,
      MAX_IMAGE_WIDTH / img.naturalWidth,
      MAX_IMAGE_HEIGHT / img.naturalHeight
    );
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas tidak tersedia untuk konversi gambar.');
    }
    ctx.drawImage(img, 0, 0, width, height);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => {
          if (!result) {
            reject(new Error('Browser gagal mengonversi gambar ke WebP.'));
            return;
          }
          resolve(result);
        },
        'image/webp',
        WEBP_QUALITY
      );
    });

    return {
      blob,
      width,
      height,
      originalSize: file.size,
      webpSize: blob.size,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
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
  onCancel,
  onSaved,
  onOpenTerms,
}) => {
  const categoryOptions = React.useMemo(() => {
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
  const [summary, setSummary] = useState(initialArticle?.summary ?? '');
  const [category, setCategory] = useState(initialArticle?.category ?? categoryOptions[0] ?? 'Design');
  const [coverImage, setCoverImage] = useState(
    initialArticle?.coverImage ?? ''
  );
  const [tagsInput, setTagsInput] = useState((initialArticle?.tags || []).join(', '));
  const [content, setContent] = useState(initialArticle?.content ?? '');
  const [keyPoints, setKeyPoints] = useState(
    (initialArticle?.keyPoints || []).join('\n')
  );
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
  const [editorMode, setEditorMode] = useState<'write' | 'preview'>('write');
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [agreedTerms, setAgreedTerms] = useState(!isReader);

  const [coverLoadError, setCoverLoadError] = useState(false);
  const [isDraggingCover, setIsDraggingCover] = useState(false);
  const [coverUploading, setCoverUploading] = useState(false);
  const [coverUploadError, setCoverUploadError] = useState('');
  const [coverMeta, setCoverMeta] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const contentTextareaRef = useRef<HTMLTextAreaElement>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Load saved local draft on create
  useEffect(() => {
    if (isEdit) {
      setTitle(initialArticle?.title ?? '');
      setSummary(initialArticle?.summary ?? '');
      setCategory(initialArticle?.category ?? categoryOptions[0] ?? 'Design');
      setCoverImage(initialArticle?.coverImage ?? '');
      setTagsInput((initialArticle?.tags || []).join(', '));
      setContent(initialArticle?.content ?? '');
      setKeyPoints((initialArticle?.keyPoints || []).join('\n'));
      setSeriesTitle(initialArticle?.seriesTitle ?? '');
      setSeriesSlug(initialArticle?.seriesSlug ?? '');
      setSeriesOrder(initialArticle?.seriesOrder || 1);
      setIsPaid(Boolean(initialArticle?.isPaid));
      setAgreedTerms(true);
    } else {
      try {
        const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed.title) setTitle(parsed.title);
          if (parsed.summary) setSummary(parsed.summary);
          if (parsed.category) setCategory(parsed.category);
          if (parsed.coverImage && parsed.coverImage !== DEFAULT_COVER_IMAGE) {
            setCoverImage(parsed.coverImage);
          }
          if (parsed.tagsInput) setTagsInput(parsed.tagsInput);
          if (parsed.content) setContent(parsed.content);
        }
      } catch {
        // ignore broken local draft
      }
      setAgreedTerms(!isReader);
      if (defaultSeries) {
        setSeriesTitle(defaultSeries.seriesTitle);
        setSeriesSlug(defaultSeries.seriesSlug);
        setSeriesOrder(defaultSeries.seriesOrder);
        setIsPaid(defaultSeries.isPaid);
      } else {
        setSeriesTitle('');
        setSeriesSlug('');
        setSeriesOrder(1);
        setIsPaid(false);
      }
    }
    setEditorMode('write');
    setCoverLoadError(false);
    setCoverUploadError('');
    setCoverMeta('');
    setError('');
  }, [initialArticle, defaultSeries, isEdit, isReader]);

  // Auto-save draft while writing
  useEffect(() => {
    if (isEdit) return;
    if (!title.trim() && !summary.trim() && !content.trim()) return;
    const t = setTimeout(() => {
      try {
        localStorage.setItem(
          DRAFT_STORAGE_KEY,
          JSON.stringify({ title, summary, category, coverImage, tagsInput, content })
        );
      } catch {
        // ignore quota errors
      }
    }, 800);
    return () => clearTimeout(t);
  }, [isEdit, title, summary, category, coverImage, tagsInput, content]);

  const insertFormat = (prefix: string, suffix = '', placeholder = 'teks') => {
    const el = contentTextareaRef.current;
    if (!el) {
      setContent((prev) => `${prev}${prev ? '\n' : ''}${prefix}${placeholder}${suffix}`);
      return;
    }
    const start = el.selectionStart ?? content.length;
    const end = el.selectionEnd ?? content.length;
    const selected = content.slice(start, end) || placeholder;
    const next = `${content.slice(0, start)}${prefix}${selected}${suffix}${content.slice(end)}`;
    setContent(next);
    requestAnimationFrame(() => {
      el.focus();
      const cursorPos = start + prefix.length + selected.length + suffix.length;
      el.setSelectionRange(cursorPos, cursorPos);
    });
  };

  const handleCoverFile = async (file: File) => {
    setCoverUploading(true);
    setCoverUploadError('');
    setCoverMeta('');
    try {
      const converted = await convertImageToWebP(file);
      const formData = new FormData();
      const baseName = file.name.replace(/\.[^.]+$/, '') || 'cover';
      formData.append('file', converted.blob, `${baseName}.webp`);

      const res = await fetch('/api/uploads/image', {
        method: 'POST',
        body: formData,
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Gagal mengunggah gambar');
      }

      setCoverLoadError(false);
      setCoverImage(json.data.url);
      const savedPct =
        converted.originalSize > 0
          ? Math.max(0, Math.round((1 - converted.webpSize / converted.originalSize) * 100))
          : 0;
      const pctText = savedPct > 0 ? ` • hemat ${savedPct}%` : '';
      setCoverMeta(
        `WebP ${converted.width}×${converted.height} • ${formatBytes(converted.webpSize)}${pctText}`
      );
    } catch (err: unknown) {
      setCoverUploadError(err instanceof Error ? err.message : 'Gagal memproses gambar');
    } finally {
      setCoverUploading(false);
    }
  };

  const autoReadTime = estimateReadTime(content);

  const submitArticle = async (targetMode: 'draft' | 'publish') => {
    const isDraft = targetMode === 'draft';
    if (!title.trim()) {
      setError('Judul artikel wajib diisi.');
      return;
    }
    if (!isDraft && !content.trim()) {
      setError('Konten artikel wajib diisi sebelum diterbitkan.');
      return;
    }
    if (!isDraft && !isEdit && isReader && !agreedTerms) {
      setError('Centang persetujuan Syarat & Ketentuan menulis sebelum mengirim artikel.');
      return;
    }

    setSubmitting(true);
    setError('');

    const parsedTags = tagsInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 5);
    const finalTags = parsedTags.length > 0 ? parsedTags : [category.split(' ')[0]];

    try {
      if (isEdit && initialArticle) {
        const nextStatus = isDraft
          ? 'draft'
          : isReader
            ? 'pending'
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
            category,
            summary: summary.trim(),
            content,
            readTime: autoReadTime,
            coverImage: isDraft ? coverImage.trim() : coverImage.trim() || DEFAULT_COVER_IMAGE,
            tags: finalTags,
            status: nextStatus,
            seriesSlug: seriesSlug.trim(),
            seriesTitle: seriesTitle.trim(),
            seriesOrder:
              seriesSlug.trim() || seriesTitle.trim() ? Math.max(1, Number(seriesOrder) || 1) : 0,
            isPaid,
          }),
        });
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error || 'Gagal memperbarui artikel');
        }
        onSaved(json.data, true);
      } else {
        const parsedKeyPoints = isPrivileged
          ? keyPoints
              .split('\n')
              .map((s) => s.trim())
              .filter(Boolean)
          : [];

        const payload = {
          title: title.trim(),
          summary: summary.trim(),
          category,
          coverImage: isDraft ? coverImage.trim() : coverImage.trim() || DEFAULT_COVER_IMAGE,
          readTime: autoReadTime,
          content,
          keyPoints: parsedKeyPoints,
          tags: finalTags,
          featured: false,
          status: isDraft ? 'draft' : undefined,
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
        const json = await res.json();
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitArticle('publish');
  };

  const renderPreviewBlocks = (raw: string) => {
    if (!raw.trim()) {
      return (
        <p className="text-sm text-[#667085] italic">
          Belum ada isi artikel untuk dipratinjau.
        </p>
      );
    }

    return raw.split(/\n\n+/).map((block, idx) => {
      const trimmed = block.trim();
      if (trimmed.startsWith('### ')) {
        return (
          <h3 key={idx} className="text-lg font-bold text-[#101828] mt-5 first:mt-0">
            {trimmed.replace(/^###\s+/, '')}
          </h3>
        );
      }
      if (trimmed.startsWith('## ')) {
        return (
          <h2 key={idx} className="text-xl font-bold text-[#101828] mt-6 first:mt-0">
            {trimmed.replace(/^##\s+/, '')}
          </h2>
        );
      }
      if (trimmed.startsWith('> ')) {
        return (
          <blockquote
            key={idx}
            className="border-l-4 border-[#101828] pl-4 py-1 italic text-sm text-[#344054] bg-white rounded-r"
          >
            {trimmed.replace(/^>\s+/, '')}
          </blockquote>
        );
      }
      const lines = trimmed.split('\n');
      if (lines.every((l) => l.trim().startsWith('- '))) {
        return (
          <ul key={idx} className="list-disc pl-5 space-y-1.5 text-sm text-[#344054]">
            {lines.map((l, i) => (
              <li key={i}>{l.trim().replace(/^-\s+/, '')}</li>
            ))}
          </ul>
        );
      }
      return (
        <p key={idx} className="text-sm text-[#344054] leading-relaxed whitespace-pre-line">
          {trimmed}
        </p>
      );
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4 sm:space-y-6">
      {/* Top Action Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 pb-4 border-b border-[#EAECF0]">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[36px] sm:min-h-[40px] self-start inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#EAECF0] bg-white hover:bg-[#F9FAFB] text-xs sm:text-sm font-semibold text-[#344054] transition-colors cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span>{backLabel}</span>
          </button>

          <div className="min-w-0">
            <h2 className="text-lg font-bold text-[#101828] leading-snug">
              {isEdit ? 'Edit Artikel' : 'Tulis Artikel Baru'}
            </h2>
            <p className="text-xs text-[#667085] mt-0.5 leading-relaxed">
              {isEdit
                ? 'Perbarui isi, kategori, atau gambar cover artikel.'
                : isReader
                  ? 'Artikel kiriman Pembaca masuk antrean moderasi Admin sebelum tayang.'
                  : 'Artikel baru langsung tampil di halaman utama.'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto shrink-0">
          <button
            type="button"
            disabled={submitting}
            onClick={() => submitArticle('draft')}
            className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs sm:text-sm font-semibold text-[#344054] transition-colors cursor-pointer disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5 shrink-0" />
            <span>Simpan Draf</span>
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 sm:px-5 py-2 rounded-xl bg-[#0C111D] hover:bg-[#1D2939] text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
          >
            {isEdit && initialArticle?.status !== 'draft' ? (
              <Save className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            ) : (
              <Send className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            )}
            <span className="truncate">
              {submitting
                ? 'Menyimpan...'
                : isEdit && initialArticle?.status !== 'draft'
                  ? 'Simpan Perubahan'
                  : isReader
                    ? 'Kirim Artikel'
                    : 'Terbitkan'}
            </span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 flex items-center gap-2 text-rose-700 text-xs sm:text-sm">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Clean Editorial Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Main Writing Column */}
        <div className="lg:col-span-8 space-y-5">
          <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 sm:p-6 space-y-5">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold text-[#344054]">Judul Artikel</label>
                <span className="text-[11px] text-[#667085]">{title.length}/120</span>
              </div>
              <input
                type="text"
                required
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Tulis judul yang jelas dan menarik..."
                className="w-full min-h-[44px] px-3.5 py-2 text-sm sm:text-base font-semibold text-[#101828] border border-[#D0D5DD] rounded-xl focus:border-[#101828] focus:ring-1 focus:ring-[#101828] outline-none"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold text-[#344054]">
                  Ringkasan Singkat
                </label>
                <span className="text-[11px] text-[#667085]">{summary.length}/180</span>
              </div>
              <textarea
                rows={2}
                required
                maxLength={180}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Ringkas isi utama tulisan Anda dalam 1-2 kalimat..."
                className="w-full px-3.5 py-2.5 text-base sm:text-sm text-[#101828] border border-[#D0D5DD] rounded-xl focus:border-[#101828] focus:ring-1 focus:ring-[#101828] outline-none"
              />
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <label className="block text-xs font-semibold text-[#344054]">
                  Isi Artikel{' '}
                  <span className="text-[#667085] font-normal">({autoReadTime})</span>
                </label>

                <div className="inline-flex rounded-lg bg-[#F2F4F7] p-0.5 border border-[#EAECF0]">
                  <button
                    type="button"
                    onClick={() => setEditorMode('write')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                      editorMode === 'write'
                        ? 'bg-white text-[#101828] shadow-xs'
                        : 'text-[#667085] hover:text-[#101828]'
                    }`}
                  >
                    <PenLine className="w-3.5 h-3.5" />
                    <span>Tulis</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditorMode('preview')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                      editorMode === 'preview'
                        ? 'bg-white text-[#101828] shadow-xs'
                        : 'text-[#667085] hover:text-[#101828]'
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Preview</span>
                  </button>
                </div>
              </div>

              {editorMode === 'write' && (
                <div className="flex items-center gap-1 p-1 mb-2 rounded-xl border border-[#EAECF0] bg-[#F9FAFB] overflow-x-auto scrollbar-none flex-nowrap">
                  <button
                    type="button"
                    onClick={() => insertFormat('\n### ', '\n', 'Subjudul Bagian')}
                    className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-white text-xs font-semibold text-[#344054] cursor-pointer whitespace-nowrap shrink-0"
                    title="Tambah Subjudul"
                  >
                    <Heading2 className="w-3.5 h-3.5" />
                    <span>Subjudul</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => insertFormat('**', '**', 'teks tebal')}
                    className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-white text-xs font-semibold text-[#344054] cursor-pointer whitespace-nowrap shrink-0"
                    title="Cetak Tebal"
                  >
                    <Bold className="w-3.5 h-3.5" />
                    <span>Tebal</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => insertFormat('*', '*', 'teks miring')}
                    className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-white text-xs font-semibold text-[#344054] cursor-pointer whitespace-nowrap shrink-0"
                    title="Cetak Miring"
                  >
                    <Italic className="w-3.5 h-3.5" />
                    <span>Miring</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => insertFormat('\n- ', '', 'Poin pertama')}
                    className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-white text-xs font-semibold text-[#344054] cursor-pointer whitespace-nowrap shrink-0"
                    title="Daftar Poin"
                  >
                    <List className="w-3.5 h-3.5" />
                    <span>Poin</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => insertFormat('\n> ', '\n', 'Kutipan penting')}
                    className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-white text-xs font-semibold text-[#344054] cursor-pointer whitespace-nowrap shrink-0"
                    title="Kutipan"
                  >
                    <Quote className="w-3.5 h-3.5" />
                    <span>Kutipan</span>
                  </button>
                </div>
              )}

              {editorMode === 'write' ? (
                <textarea
                  ref={contentTextareaRef}
                  rows={14}
                  required
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Mulai tulis isi artikel Anda di sini..."
                  className="w-full px-3.5 py-3 border border-[#D0D5DD] rounded-xl focus:border-[#101828] focus:ring-1 focus:ring-[#101828] outline-none text-sm sm:text-[15px] leading-relaxed text-[#101828]"
                />
              ) : (
                <div className="min-h-[320px] p-4 sm:p-5 rounded-xl border border-[#EAECF0] bg-[#F9FAFB]/60 space-y-3">
                  {renderPreviewBlocks(content)}
                </div>
              )}
            </div>
          </div>

          {!isEdit && isPrivileged && (
            <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 sm:p-6">
              <label className="block text-xs font-semibold text-[#344054] mb-1.5">
                Poin Ringkasan Utama (Opsional, pisahkan per baris)
              </label>
              <textarea
                rows={3}
                value={keyPoints}
                onChange={(e) => setKeyPoints(e.target.value)}
                placeholder={'Poin utama pertama\nPoin utama kedua\nPoin utama ketiga'}
                className="w-full px-3.5 py-2.5 text-base sm:text-sm text-[#101828] border border-[#D0D5DD] rounded-xl focus:border-[#101828] focus:ring-1 focus:ring-[#101828] outline-none"
              />
            </div>
          )}
        </div>

        {/* Metadata & Media Column */}
        <div className="lg:col-span-4 space-y-5">
          <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 sm:p-5 space-y-4">
            <h3 className="text-sm font-bold text-[#101828]">Kategori & Tagar</h3>

            <div>
              <label className="block text-xs font-semibold text-[#344054] mb-1.5">
                Pilih Kanal Kategori
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm border border-[#D0D5DD] rounded-xl focus:border-[#101828] outline-none bg-white cursor-pointer"
              >
                {categoryOptions.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#344054] mb-1.5">
                Tagar Topik (pisahkan koma, maks 5)
              </label>
              <input
                type="text"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="Contoh: AI, Bisnis, Kampus"
                className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm border border-[#D0D5DD] rounded-xl focus:border-[#101828] outline-none"
              />
            </div>

            {currentUser && (
              <div className="pt-2 border-t border-[#EAECF0] flex items-center gap-2.5 text-xs text-[#475467]">
                <span className="w-7 h-7 rounded-full bg-[#101828] text-white flex items-center justify-center font-bold shrink-0">
                  {currentUser.name.charAt(0).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <div className="font-semibold text-[#101828] truncate">
                    Penulis: {currentUser.name}
                  </div>
                  <div className="text-[11px] text-[#667085]">
                    {ROLE_LABELS[currentUser.role] || currentUser.role} • {autoReadTime}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Series & Paid Chapter Card */}
          <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 sm:p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-[#14083F]" />
                <h3 className="text-sm font-bold text-[#101828]">Series &amp; Akses Chapter</h3>
              </div>
              {isPaid && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                  <Lock className="w-3 h-3" />
                  Berbayar
                </span>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#344054] mb-1">
                Nama Series (Opsional)
              </label>
              <input
                type="text"
                value={seriesTitle}
                onChange={(e) => {
                  const val = e.target.value;
                  setSeriesTitle(val);
                  if (!seriesSlug.trim() || seriesSlug === seriesTitle.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')) {
                    setSeriesSlug(
                      val
                        .toLowerCase()
                        .trim()
                        .replace(/[^a-z0-9]+/g, '-')
                        .replace(/^-|-$/g, '')
                    );
                  }
                }}
                placeholder="Contoh: Panduan Lengkap Membangun Bisnis SaaS"
                className="w-full min-h-[40px] px-3 py-1.5 text-sm border border-[#D0D5DD] rounded-xl focus:border-[#101828] outline-none"
              />
            </div>

            {(seriesTitle.trim() !== '' || seriesSlug.trim() !== '') && (
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-[#344054] mb-1">
                    Slug Series
                  </label>
                  <input
                    type="text"
                    value={seriesSlug}
                    onChange={(e) => setSeriesSlug(e.target.value)}
                    placeholder="panduan-bisnis-saas"
                    className="w-full min-h-[38px] px-2.5 py-1.5 text-xs font-mono border border-[#D0D5DD] rounded-xl focus:border-[#101828] outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#344054] mb-1">
                    Urutan Part ke-
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={seriesOrder}
                    onChange={(e) => setSeriesOrder(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full min-h-[38px] px-2.5 py-1.5 text-sm font-semibold border border-[#D0D5DD] rounded-xl focus:border-[#101828] outline-none"
                  />
                </div>
              </div>
            )}

            <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[#EAECF0] bg-[#F9FAFB] cursor-pointer">
              <input
                type="checkbox"
                checked={isPaid}
                onChange={(e) => setIsPaid(e.target.checked)}
                className="w-4 h-4 mt-0.5 rounded border-[#D0D5DD] accent-[#14083F] shrink-0"
              />
              <div className="text-xs leading-snug">
                <div className="font-semibold text-[#101828]">
                  Kunci Sebagai Konten Berbayar (Premium)
                </div>
                <div className="text-[#667085] mt-0.5">
                  Pengunjung gratis hanya melihat pratinjau 2 paragraf sebelum diminta masuk sebagai Member Premium.
                </div>
              </div>
            </label>
          </div>

          <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#101828]">Gambar Cover</h3>
              <div className="flex items-center gap-1.5">
                {coverImage.trim() && (
                  <button
                    type="button"
                    disabled={coverUploading}
                    onClick={() => {
                      setCoverImage('');
                      setCoverLoadError(false);
                      setCoverMeta('');
                      setCoverUploadError('');
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#EAECF0] bg-white hover:bg-[#FEF3F2] hover:border-[#FECDCA] text-xs font-medium text-[#667085] hover:text-[#B42318] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Hapus</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={coverUploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#344054] transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{coverUploading ? 'Memproses...' : 'Pilih Gambar'}</span>
                </button>
              </div>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const selected = e.target.files?.[0];
                if (selected) {
                  handleCoverFile(selected);
                }
                e.target.value = '';
              }}
            />

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingCover(true);
              }}
              onDragLeave={(e) => {
                e.preventDefault();
                setIsDraggingCover(false);
              }}
              onDrop={(e) => {
                e.preventDefault();
                setIsDraggingCover(false);
                const dropped = e.dataTransfer.files?.[0];
                if (dropped) {
                  handleCoverFile(dropped);
                }
              }}
              onClick={() => {
                if (!coverUploading) fileInputRef.current?.click();
              }}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if ((e.key === 'Enter' || e.key === ' ') && !coverUploading) {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              aria-label="Seret dan lepas gambar atau klik untuk memilih file"
              className={`relative aspect-video rounded-xl overflow-hidden border-2 border-dashed transition-colors flex items-center justify-center cursor-pointer group ${
                isDraggingCover
                  ? 'border-[#101828] bg-[#F2F4F7]'
                  : 'border-[#D0D5DD] hover:border-[#98A2B3] bg-[#F9FAFB]'
              }`}
            >
              {coverImage.trim() && !coverLoadError ? (
                <>
                  <img
                    src={coverImage}
                    alt="Preview cover artikel"
                    onError={() => setCoverLoadError(true)}
                    className="w-full h-full object-cover"
                  />
                  <div
                    className={`absolute inset-0 flex flex-col items-center justify-center gap-1.5 px-4 text-center transition-opacity ${
                      isDraggingCover || coverUploading
                        ? 'opacity-100 bg-[#101828]/70 text-white'
                        : 'opacity-0 group-hover:opacity-100 bg-[#101828]/55 text-white'
                    }`}
                  >
                    <Upload className="w-5 h-5" />
                    <span className="text-xs font-semibold">
                      {coverUploading
                        ? 'Mengonversi ke WebP & mengunggah...'
                        : 'Drop gambar di sini atau klik untuk ganti'}
                    </span>
                  </div>
                </>
              ) : (
                <div className="flex flex-col items-center gap-1.5 text-[#667085] px-4 text-center">
                  <ImageIcon className="w-6 h-6" />
                  <span className="text-xs font-medium text-[#344054]">
                    {coverUploading
                      ? 'Mengonversi ke WebP & mengunggah...'
                      : 'Drag & drop gambar atau klik untuk pilih file'}
                  </span>
                  <span className="text-[11px] text-[#667085]">
                    Otomatis dikonversi ke WebP agar ringan
                  </span>
                </div>
              )}
            </div>

            {coverMeta && (
              <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>{coverMeta}</span>
              </div>
            )}

            {coverUploadError && (
              <div className="flex items-center gap-1.5 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{coverUploadError}</span>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowUrlInput((prev) => !prev)}
              className="text-xs font-medium text-[#475467] hover:text-[#101828] underline cursor-pointer"
            >
              {showUrlInput ? 'Sembunyikan input URL' : 'atau tempel link URL gambar'}
            </button>

            {showUrlInput && (
              <input
                type="text"
                value={coverImage}
                onChange={(e) => {
                  setCoverLoadError(false);
                  setCoverMeta('');
                  setCoverUploadError('');
                  setCoverImage(e.target.value);
                }}
                placeholder="https://contoh.com/gambar-cover.webp"
                className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm border border-[#D0D5DD] rounded-xl focus:border-[#101828] outline-none"
              />
            )}
          </div>

          {!isEdit && isReader && (
            <div className="bg-[#F9FAFB] rounded-2xl border border-[#EAECF0] p-4 space-y-2.5">
              <label className="flex items-start gap-2.5 text-xs text-[#344054] leading-relaxed cursor-pointer">
                <input
                  type="checkbox"
                  checked={agreedTerms}
                  onChange={(e) => setAgreedTerms(e.target.checked)}
                  className="w-4 h-4 mt-0.5 rounded border-[#D0D5DD] accent-[#101828] shrink-0"
                />
                <span>
                  Saya setuju dengan{' '}
                  {onOpenTerms ? (
                    <button
                      type="button"
                      onClick={onOpenTerms}
                      className="font-semibold text-[#101828] underline cursor-pointer"
                    >
                      Syarat &amp; Ketentuan Menulis
                    </button>
                  ) : (
                    <strong>Syarat &amp; Ketentuan Menulis</strong>
                  )}{' '}
                  dan memahami bahwa artikel akan diperiksa Admin sebelum tayang.
                </span>
              </label>
            </div>
          )}
        </div>
      </div>
    </form>
  );
};
