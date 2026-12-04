import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Compass,
  ExternalLink,
  FolderOpen,
  Heart,
  Home,
  ListVideo,
  MessageCircle,
  Plus,
  PlusSquare,
  Send,
  Share2,
  Trash2,
  User as UserIcon,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import type { Article, Category, Reel, ReelComment, User } from '../types';
import { hasPermission, isAdminRole } from '../types';
import { resolveProductVideoUrl } from '../utils/videoEmbed';
import { VerifiedAuthorBadge } from './VerifiedAuthorBadge';

interface ReelsPageProps {
  initialReelId?: string | null;
  currentUser: User | null;
  authToken: string;
  categories: Category[];
  articles: Article[];
  onBack: () => void;
  onNavigate: (path: string) => void;
  onRequireLogin: () => void;
}

export const ReelsPage: React.FC<ReelsPageProps> = ({
  initialReelId,
  currentUser,
  authToken,
  categories,
  articles,
  onBack,
  onNavigate,
  onRequireLogin,
}) => {
  const [reels, setReels] = useState<Reel[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeIndex, setActiveIndex] = useState(0);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [toast, setToast] = useState('');

  const [commentsOpen, setCommentsOpen] = useState(true);
  const [topicMenuOpen, setTopicMenuOpen] = useState(false);
  const [comments, setComments] = useState<ReelComment[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentInput, setCommentInput] = useState('');
  const [commentSending, setCommentSending] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [formTitle, setFormTitle] = useState('');
  const [formCaption, setFormCaption] = useState('');
  const [formVideoUrl, setFormVideoUrl] = useState('');
  const [formCategory, setFormCategory] = useState('Umum');
  const [formArticleSlug, setFormArticleSlug] = useState('');
  const [formSaving, setFormSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [videoUploading, setVideoUploading] = useState(false);
  const [videoPolicy, setVideoPolicy] = useState({ folderEnabled: true, maxSizeMB: 1.3 });
  const videoFileRef = useRef<HTMLInputElement>(null);

  const viewedIdsRef = useRef<Set<string>>(new Set());

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  };

  useEffect(() => {
    fetch('/api/settings/paywall')
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!json) return;
        const folderEnabled = Boolean(
          json.videoFolderEnabled ?? json.data?.videoFolderEnabled ?? true
        );
        const rawMB = Number(json.videoMaxSizeMB ?? json.data?.videoMaxSizeMB ?? 1.3);
        const maxSizeMB = Number.isFinite(rawMB) && rawMB > 0 ? Math.round(rawMB * 10) / 10 : 1.3;
        setVideoPolicy({ folderEnabled, maxSizeMB });
      })
      .catch(() => {});
  }, []);

  const loadReels = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (selectedCategory !== 'all') qs.set('category', selectedCategory);
      const headers: Record<string, string> = {};
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      const res = await fetch(`/api/reels?${qs.toString()}`, { headers });
      const json = await res.json().catch(() => ({}));
      const list: Reel[] = Array.isArray(json.data) ? json.data : [];
      setReels(list);
      if (initialReelId) {
        const idx = list.findIndex((r) => r.id === initialReelId);
        setActiveIndex(idx >= 0 ? idx : 0);
      } else {
        setActiveIndex(0);
      }
    } catch {
      setReels([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadReels();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCategory, authToken]);

  const activeReel = reels[activeIndex] || null;

  useEffect(() => {
    if (!activeReel) return;
    if (!viewedIdsRef.current.has(activeReel.id)) {
      viewedIdsRef.current.add(activeReel.id);
      void fetch(`/api/reels/${encodeURIComponent(activeReel.id)}/view`, { method: 'POST' });
    }
    if (commentsOpen) {
      void fetchComments(activeReel.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeReel?.id, commentsOpen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (createOpen) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'ArrowDown' && activeIndex < reels.length - 1) {
        e.preventDefault();
        setActiveIndex((i) => i + 1);
      } else if (e.key === 'ArrowUp' && activeIndex > 0) {
        e.preventDefault();
        setActiveIndex((i) => i - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIndex, reels.length, createOpen]);

  const fetchComments = async (reelId: string) => {
    setCommentsLoading(true);
    try {
      const res = await fetch(`/api/reels/${encodeURIComponent(reelId)}/comments`);
      const json = await res.json().catch(() => ({}));
      setComments(Array.isArray(json.data) ? json.data : []);
    } catch {
      setComments([]);
    } finally {
      setCommentsLoading(false);
    }
  };

  const handleToggleLike = async (reel: Reel) => {
    if (!authToken || !currentUser) {
      onRequireLogin();
      return;
    }
    try {
      const res = await fetch(`/api/reels/${encodeURIComponent(reel.id)}/like`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return;
      setReels((prev) =>
        prev.map((r) =>
          r.id === reel.id
            ? {
                ...r,
                likes: typeof json.data?.likes === 'number' ? json.data.likes : r.likes,
                likedByMe: Boolean(json.data?.liked),
              }
            : r
        )
      );
    } catch {
      // ignore
    }
  };

  const handleToggleFollow = async (reel: Reel) => {
    if (!authToken || !currentUser) {
      onRequireLogin();
      return;
    }
    if (reel.authorId === currentUser.id) return;
    const method = reel.isFollowing ? 'DELETE' : 'POST';
    try {
      const res = await fetch(`/api/users/${encodeURIComponent(reel.authorId)}/follow`, {
        method,
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) return;
      const json = await res.json().catch(() => ({}));
      const nextFollow = Boolean(json.isFollowing);
      setReels((prev) =>
        prev.map((r) => (r.authorId === reel.authorId ? { ...r, isFollowing: nextFollow } : r))
      );
    } catch {
      // ignore
    }
  };

  const handleSendComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeReel) return;
    if (!authToken || !currentUser) {
      onRequireLogin();
      return;
    }
    const text = commentInput.trim();
    if (!text) return;
    setCommentSending(true);
    try {
      const res = await fetch(`/api/reels/${encodeURIComponent(activeReel.id)}/comments`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ content: text }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.data) {
        setComments((prev) => [...prev, json.data]);
        setCommentInput('');
        setReels((prev) =>
          prev.map((r) =>
            r.id === activeReel.id ? { ...r, commentsCount: r.commentsCount + 1 } : r
          )
        );
      }
    } finally {
      setCommentSending(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!activeReel || !authToken) return;
    const res = await fetch(
      `/api/reels/${encodeURIComponent(activeReel.id)}/comments/${encodeURIComponent(commentId)}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      }
    );
    if (res.ok) {
      setComments((prev) => prev.filter((c) => c.id !== commentId));
      setReels((prev) =>
        prev.map((r) =>
          r.id === activeReel.id ? { ...r, commentsCount: Math.max(0, r.commentsCount - 1) } : r
        )
      );
    }
  };

  const handleDeleteReel = async (reel: Reel) => {
    if (!authToken) return;
    const res = await fetch(`/api/reels/${encodeURIComponent(reel.id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (res.ok) {
      showToast('Reels berhasil dihapus.');
      setReels((prev) => {
        const next = prev.filter((r) => r.id !== reel.id);
        setActiveIndex((i) => Math.max(0, Math.min(i, next.length - 1)));
        return next;
      });
    }
  };

  const handleUploadVideoFile = async (file: File) => {
    setFormError('');
    if (!videoPolicy.folderEnabled) {
      setFormError('Upload video dari folder dinonaktifkan oleh Admin. Gunakan link video.');
      return;
    }
    const maxBytes = Math.round(videoPolicy.maxSizeMB * 1024 * 1024);
    if (file.size > maxBytes) {
      setFormError(
        `Ukuran video melebihi batas Admin (${videoPolicy.maxSizeMB} MB). Gunakan link YouTube Shorts / Google Drive.`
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
      const json = await res.json().catch(() => ({}));
      const url = json?.data?.url || json?.url || '';
      if (!res.ok || !url) {
        throw new Error(json?.error || `Gagal mengunggah video (HTTP ${res.status})`);
      }
      setFormVideoUrl(url);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Gagal mengunggah video.');
    } finally {
      setVideoUploading(false);
    }
  };

  const handleCreateReel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken || !currentUser) {
      onRequireLogin();
      return;
    }
    setFormError('');
    setFormSaving(true);
    try {
      const res = await fetch('/api/reels', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          title: formTitle.trim(),
          caption: formCaption.trim(),
          videoUrl: formVideoUrl.trim(),
          category: formCategory,
          articleSlug: formArticleSlug.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.error || 'Gagal menyimpan Reels');
      }
      const created: Reel | undefined = json.data;
      setCreateOpen(false);
      setFormTitle('');
      setFormCaption('');
      setFormVideoUrl('');
      setFormArticleSlug('');
      if (created?.status === 'pending') {
        showToast('Reels dikirim! Menunggu persetujuan Admin sebelum tayang.');
      } else if (created) {
        setReels((prev) => [created, ...prev]);
        setActiveIndex(0);
        showToast('Reels berhasil ditayangkan!');
      }
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Gagal membuat Reels');
    } finally {
      setFormSaving(false);
    }
  };

  const resolvedVideo = activeReel ? resolveProductVideoUrl(activeReel.videoUrl) : null;
  const canDeleteActive =
    !!activeReel &&
    !!currentUser &&
    (activeReel.authorId === currentUser.id ||
      isAdminRole(currentUser.role) ||
      hasPermission(currentUser, 'articles:manage'));

  const categoryNames = categories
    .map((c) => c.name)
    .filter((n) => n.toLowerCase() !== 'view all' && n.toLowerCase() !== 'semua');

  const openCreateModal = () => {
    if (!authToken || !currentUser) {
      onRequireLogin();
      return;
    }
    setCreateOpen(true);
  };

  return (
    <div className="min-h-screen bg-[#090B10] text-white flex flex-col md:flex-row">
      {/* Desktop Left Navigation Rail (TikTok-style) */}
      <aside className="hidden md:flex flex-col items-center justify-between w-[72px] shrink-0 border-r border-white/10 bg-[#0D1017] py-4 sticky top-0 h-screen z-30">
        <div className="flex flex-col items-center gap-3 w-full">
          <button
            type="button"
            onClick={onBack}
            title="Kembali ke Beranda"
            aria-label="Kembali ke Beranda"
            className="w-10 h-10 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] flex items-center justify-center shadow-md cursor-pointer transition-colors"
          >
            <Clapperboard className="w-5 h-5 text-white" />
          </button>

          <nav className="flex flex-col items-center gap-1.5 mt-2 w-full px-2" aria-label="Navigasi Reels">
            <button
              type="button"
              onClick={onBack}
              title="Beranda"
              aria-label="Beranda"
              className="w-11 h-11 rounded-xl flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <Home className="w-5 h-5" />
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setTopicMenuOpen((v) => !v)}
                title="Filter Topik"
                aria-label="Filter Topik"
                aria-expanded={topicMenuOpen}
                className={`w-11 h-11 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                  topicMenuOpen || selectedCategory !== 'all'
                    ? 'bg-white/15 text-white'
                    : 'text-slate-400 hover:text-white hover:bg-white/10'
                }`}
              >
                <Compass className="w-5 h-5" />
              </button>

              {topicMenuOpen && (
                <div className="absolute left-14 top-0 w-52 rounded-2xl border border-white/15 bg-[#151924] shadow-2xl p-2 z-50 space-y-1">
                  <div className="px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Topik Reels
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCategory('all');
                      setTopicMenuOpen(false);
                    }}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      selectedCategory === 'all'
                        ? 'bg-[var(--brand-accent)] text-white'
                        : 'text-slate-200 hover:bg-white/10'
                    }`}
                  >
                    Semua Topik
                  </button>
                  <div className="max-h-60 overflow-y-auto space-y-0.5">
                    {categoryNames.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => {
                          setSelectedCategory(cat);
                          setTopicMenuOpen(false);
                        }}
                        className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium truncate cursor-pointer ${
                          selectedCategory === cat
                            ? 'bg-[var(--brand-accent)] text-white'
                            : 'text-slate-200 hover:bg-white/10'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setCommentsOpen(false)}
              title="Daftar Reels"
              aria-label="Daftar Reels"
              className={`w-11 h-11 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                !commentsOpen
                  ? 'bg-white/15 text-white'
                  : 'text-slate-400 hover:text-white hover:bg-white/10'
              }`}
            >
              <ListVideo className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => setCommentsOpen(true)}
              title="Komentar"
              aria-label="Komentar"
              className={`w-11 h-11 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                commentsOpen
                  ? 'bg-white/15 text-white'
                  : 'text-slate-400 hover:text-white hover:bg-white/10'
              }`}
            >
              <MessageCircle className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={openCreateModal}
              title="Buat Reels Baru"
              aria-label="Buat Reels Baru"
              className="w-11 h-11 rounded-xl flex items-center justify-center text-white bg-[var(--brand-accent)]/90 hover:bg-[var(--brand-accent)] transition-colors cursor-pointer mt-1"
            >
              <PlusSquare className="w-5 h-5" />
            </button>
          </nav>
        </div>

        <div className="flex flex-col items-center gap-2">
          {currentUser ? (
            <button
              type="button"
              onClick={() => onNavigate('/profile')}
              title={`Profil: ${currentUser.name}`}
              aria-label="Buka Profil Saya"
              className="w-10 h-10 rounded-full overflow-hidden ring-2 ring-white/20 hover:ring-[var(--brand-accent)] transition-all cursor-pointer"
            >
              <img
                src={
                  currentUser.avatar ||
                  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=200&auto=format&fit=crop'
                }
                alt={currentUser.name}
                className="w-full h-full object-cover"
              />
            </button>
          ) : (
            <button
              type="button"
              onClick={onRequireLogin}
              title="Masuk"
              aria-label="Masuk"
              className="w-10 h-10 rounded-full bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white flex items-center justify-center shadow-md cursor-pointer"
            >
              <UserIcon className="w-5 h-5" />
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Top Bar */}
      <header className="md:hidden sticky top-0 z-30 border-b border-white/10 bg-[#0D1017]/95 backdrop-blur-md">
        <div className="px-3 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="min-h-[36px] px-2.5 py-1.5 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-semibold text-white inline-flex items-center gap-1 cursor-pointer shrink-0"
              aria-label="Kembali ke Beranda"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="w-7 h-7 rounded-lg bg-[var(--brand-accent)] flex items-center justify-center shrink-0">
                <Clapperboard className="w-3.5 h-3.5 text-white" />
              </span>
              <h1 className="text-sm font-extrabold tracking-tight truncate">Reels</h1>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              aria-label="Filter kategori Reels"
              className="min-h-[36px] max-w-[130px] px-2.5 py-1.5 rounded-xl bg-white/10 border border-white/15 text-xs font-semibold text-white outline-none cursor-pointer"
            >
              <option value="all" className="text-slate-900">Semua Topik</option>
              {categoryNames.map((cat) => (
                <option key={cat} value={cat} className="text-slate-900">
                  {cat}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={openCreateModal}
              className="min-h-[36px] inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold cursor-pointer shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Buat</span>
            </button>
          </div>
        </div>
      </header>

      {toast && (
        <div className="fixed top-16 md:top-5 right-4 z-50 px-4 py-2.5 rounded-xl bg-white text-[#101828] text-xs font-semibold shadow-lg">
          {toast}
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 min-w-0 w-full px-3 sm:px-6 py-4 lg:py-5 flex flex-col lg:flex-row items-center lg:items-stretch justify-center gap-5 lg:gap-6 lg:h-screen lg:overflow-hidden">
        {loading ? (
          <div className="w-full max-w-[380px] aspect-[9/16] rounded-3xl bg-white/10 animate-pulse flex items-center justify-center text-xs text-slate-300">
            Memuat Reels...
          </div>
        ) : !activeReel ? (
          <div className="max-w-md text-center py-20 space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-white/10 flex items-center justify-center mx-auto">
              <Clapperboard className="w-7 h-7 text-[var(--brand-accent)]" />
            </div>
            <h2 className="text-lg font-bold">Belum ada Reels di kategori ini</h2>
            <p className="text-xs text-slate-400">
              Bagikan video pendek, demo produk, atau ringkasan artikel dalam format vertikal.
            </p>
            <button
              type="button"
              onClick={() => {
                if (!authToken || !currentUser) {
                  onRequireLogin();
                  return;
                }
                setCreateOpen(true);
              }}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Buat Reels Pertama</span>
            </button>
          </div>
        ) : (
          <>
            {/* Center 9:16 Video Player + Side Social Rail */}
            <div className="flex-1 min-w-0 flex items-center justify-center gap-3 sm:gap-4 w-full lg:h-full">
              <div className="relative w-full max-w-[380px] lg:w-auto lg:h-[calc(100vh-2.5rem)] lg:max-h-[760px] aspect-[9/16] rounded-2xl sm:rounded-3xl overflow-hidden bg-black border border-white/15 shadow-2xl flex items-center justify-center">
                {resolvedVideo?.kind === 'iframe' ? (
                  <iframe
                    key={activeReel.id}
                    src={resolvedVideo.embedUrl}
                    title={activeReel.title}
                    className="w-full h-full border-0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    allowFullScreen
                  />
                ) : resolvedVideo?.kind === 'video' ? (
                  <video
                    key={activeReel.id}
                    src={resolvedVideo.embedUrl}
                    controls
                    autoPlay
                    loop
                    playsInline
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="p-6 text-center space-y-3">
                    <p className="text-xs text-slate-300">Video tidak dapat diputar langsung.</p>
                    <a
                      href={activeReel.videoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--brand-accent)] text-white text-xs font-semibold"
                    >
                      <span>Buka Video</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                )}

                {/* Bottom Overlay Creator + Caption */}
                <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent p-4 pt-12 space-y-2">
                  <div className="pointer-events-auto flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onNavigate(
                          `/u/${encodeURIComponent(activeReel.authorUsername || activeReel.authorId)}`
                        )
                      }
                      className="flex items-center gap-2 min-w-0 text-left cursor-pointer group"
                    >
                      <img
                        src={
                          activeReel.authorAvatar ||
                          'https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=200&auto=format&fit=crop'
                        }
                        alt={activeReel.authorName}
                        className="w-8 h-8 rounded-full object-cover ring-1 ring-white/30 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white flex items-center gap-1 truncate group-hover:underline">
                          <span className="truncate">{activeReel.authorName}</span>
                          <VerifiedAuthorBadge verified={activeReel.authorVerified} size="sm" tooltipAlign="left" />
                        </div>
                        <div className="text-[10px] text-slate-300">{activeReel.category}</div>
                      </div>
                    </button>

                    {currentUser?.id !== activeReel.authorId && (
                      <button
                        type="button"
                        onClick={() => handleToggleFollow(activeReel)}
                        className={`px-3 py-1 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors shrink-0 ${
                          activeReel.isFollowing
                            ? 'bg-white/20 text-white hover:bg-white/30'
                            : 'bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white'
                        }`}
                      >
                        {activeReel.isFollowing ? (
                          <>
                            <UserCheck className="w-3 h-3" />
                            <span>Mengikuti</span>
                          </>
                        ) : (
                          <>
                            <UserPlus className="w-3 h-3" />
                            <span>Ikuti</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  <div className="pointer-events-auto space-y-1">
                    <h2 className="text-sm font-bold text-white leading-snug">{activeReel.title}</h2>
                    {activeReel.caption && (
                      <p className="text-xs text-slate-200 line-clamp-2">{activeReel.caption}</p>
                    )}
                    {activeReel.articleSlug && (
                      <button
                        type="button"
                        onClick={() => onNavigate(`/${activeReel.articleSlug}/`)}
                        className="mt-1 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-[11px] font-semibold text-white cursor-pointer"
                      >
                        <span>Baca Artikel Terkait</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Right Social Action Rail */}
              <div className="flex flex-col items-center gap-3 shrink-0">
                <button
                  type="button"
                  disabled={activeIndex <= 0}
                  onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
                  className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-30 flex items-center justify-center cursor-pointer"
                  title="Reels sebelumnya"
                  aria-label="Reels sebelumnya"
                >
                  <ChevronUp className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  onClick={() => handleToggleLike(activeReel)}
                  className="flex flex-col items-center gap-1 cursor-pointer group"
                >
                  <span
                    className={`w-11 h-11 rounded-full flex items-center justify-center transition-colors ${
                      activeReel.likedByMe
                        ? 'bg-rose-600 text-white'
                        : 'bg-white/10 group-hover:bg-white/20 text-white'
                    }`}
                  >
                    <Heart className={`w-5 h-5 ${activeReel.likedByMe ? 'fill-current' : ''}`} />
                  </span>
                  <span className="text-[11px] font-semibold text-slate-200">{activeReel.likes}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setCommentsOpen((v) => !v)}
                  className="flex flex-col items-center gap-1 cursor-pointer group"
                >
                  <span
                    className={`w-11 h-11 rounded-full flex items-center justify-center transition-colors ${
                      commentsOpen
                        ? 'bg-[var(--brand-accent)] text-white'
                        : 'bg-white/10 group-hover:bg-white/20 text-white'
                    }`}
                  >
                    <MessageCircle className="w-5 h-5" />
                  </span>
                  <span className="text-[11px] font-semibold text-slate-200">
                    {activeReel.commentsCount}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const url = `${window.location.origin}/reels/${activeReel.id}`;
                    void navigator.clipboard?.writeText(url);
                    showToast('Link Reels disalin!');
                  }}
                  className="flex flex-col items-center gap-1 cursor-pointer group"
                >
                  <span className="w-11 h-11 rounded-full bg-white/10 group-hover:bg-white/20 flex items-center justify-center">
                    <Share2 className="w-5 h-5" />
                  </span>
                  <span className="text-[11px] font-semibold text-slate-200">Bagikan</span>
                </button>

                {canDeleteActive && (
                  <button
                    type="button"
                    onClick={() => handleDeleteReel(activeReel)}
                    className="w-10 h-10 rounded-full bg-white/10 hover:bg-rose-600 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
                    title="Hapus Reels"
                    aria-label="Hapus Reels"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}

                <button
                  type="button"
                  disabled={activeIndex >= reels.length - 1}
                  onClick={() => setActiveIndex((i) => Math.min(reels.length - 1, i + 1))}
                  className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-30 flex items-center justify-center cursor-pointer"
                  title="Reels berikutnya"
                  aria-label="Reels berikutnya"
                >
                  <ChevronDown className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Right Column: Comments Panel & Playlist Tabs */}
            <aside className="w-full lg:w-[360px] xl:w-[390px] shrink-0 rounded-2xl border border-white/10 bg-[#141722] flex flex-col overflow-hidden max-h-[540px] lg:max-h-none lg:h-full">
              <div className="px-3 py-2.5 border-b border-white/10 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1 bg-white/5 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setCommentsOpen(true)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      commentsOpen
                        ? 'bg-white/15 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Komentar ({activeReel.commentsCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setCommentsOpen(false)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      !commentsOpen
                        ? 'bg-white/15 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Daftar ({activeIndex + 1}/{reels.length})
                  </button>
                </div>
                {selectedCategory !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setSelectedCategory('all')}
                    className="text-[11px] font-medium text-slate-300 hover:text-white px-2 py-1 rounded-lg bg-white/10 truncate max-w-[110px] cursor-pointer"
                    title="Reset filter topik"
                  >
                    {selectedCategory} ×
                  </button>
                )}
              </div>

              {commentsOpen ? (
                <>
                  <div className="flex-1 overflow-y-auto p-4 space-y-3">
                    {commentsLoading ? (
                      <p className="text-xs text-slate-400">Memuat komentar...</p>
                    ) : comments.length === 0 ? (
                      <p className="text-xs text-slate-400 text-center py-8">
                        Belum ada komentar. Jadilah yang pertama!
                      </p>
                    ) : (
                      comments.map((c) => {
                        const canDel =
                          !!currentUser &&
                          (c.userId === currentUser.id || isAdminRole(currentUser.role));
                        return (
                          <div key={c.id} className="flex items-start gap-2.5 text-xs">
                            <img
                              src={
                                c.userAvatar ||
                                'https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=200&auto=format&fit=crop'
                              }
                              alt={c.userName}
                              className="w-7 h-7 rounded-full object-cover shrink-0"
                            />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-white flex items-center gap-1 truncate">
                                  <span className="truncate">{c.userName}</span>
                                  <VerifiedAuthorBadge verified={c.userVerified} size="sm" />
                                </span>
                                {canDel && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteComment(c.id)}
                                    className="text-slate-400 hover:text-rose-400 cursor-pointer"
                                    title="Hapus komentar"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                              <p className="text-slate-200 mt-0.5 break-words">{c.content}</p>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                  {currentUser ? (
                    <form
                      onSubmit={handleSendComment}
                      className="p-3 border-t border-white/10 flex items-center gap-2"
                    >
                      <input
                        type="text"
                        value={commentInput}
                        onChange={(e) => setCommentInput(e.target.value)}
                        placeholder="Tulis komentar..."
                        className="flex-1 min-h-[38px] px-3 py-1.5 rounded-xl bg-white/10 border border-white/15 text-xs text-white placeholder:text-slate-400 outline-none focus:border-[var(--brand-accent)]"
                      />
                      <button
                        type="submit"
                        disabled={commentSending || !commentInput.trim()}
                        className="min-w-[38px] min-h-[38px] rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] disabled:opacity-40 flex items-center justify-center cursor-pointer"
                        aria-label="Kirim komentar"
                      >
                        <Send className="w-4 h-4 text-white" />
                      </button>
                    </form>
                  ) : (
                    <div className="p-3 border-t border-white/10">
                      <button
                        type="button"
                        onClick={onRequireLogin}
                        className="w-full min-h-[42px] rounded-full bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-bold inline-flex items-center justify-center gap-2 shadow-md cursor-pointer transition-colors"
                      >
                        <MessageCircle className="w-4 h-4" />
                        <span>Masuk untuk berkomentar</span>
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <div className="flex-1 overflow-y-auto divide-y divide-white/10">
                  {reels.map((r, idx) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setActiveIndex(idx)}
                      className={`w-full p-3.5 text-left flex items-center gap-3 hover:bg-white/10 transition-colors cursor-pointer ${
                        idx === activeIndex ? 'bg-white/10' : ''
                      }`}
                    >
                      <span
                        className={`w-6 h-6 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${
                          idx === activeIndex
                            ? 'bg-[var(--brand-accent)] text-white'
                            : 'bg-white/10 text-slate-300'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-white truncate">{r.title}</div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {r.authorName} • {r.likes} suka • {r.commentsCount} komen
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </aside>
          </>
        )}
      </main>

      {/* Create Reels Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white text-[#101828] border border-[#EAECF0] shadow-2xl p-5 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">Buat Reels Baru</h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1.5 rounded-lg text-[#667085] hover:bg-[#F9FAFB] cursor-pointer"
                aria-label="Tutup modal Reels"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
                {formError}
              </div>
            )}

            <form onSubmit={handleCreateReel} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#344054] mb-1">
                  Judul Singkat
                </label>
                <input
                  type="text"
                  required
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="Misal: Demo Aplikasi Kasir 30 Detik"
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-[#D0D5DD] rounded-xl outline-none focus:border-[var(--brand-accent)]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#344054] mb-1">
                  Link Video (YouTube Shorts, TikTok, Drive, MP4){' '}
                  {videoPolicy.folderEnabled ? `atau Folder (maks. ${videoPolicy.maxSizeMB} MB)` : ''}
                </label>
                <div className="flex gap-2">
                  <input
                    type="url"
                    required
                    value={formVideoUrl}
                    onChange={(e) => setFormVideoUrl(e.target.value)}
                    placeholder="https://youtube.com/shorts/..."
                    className="flex-1 min-w-0 min-h-[40px] px-3 py-2 text-sm border border-[#D0D5DD] rounded-xl outline-none focus:border-[var(--brand-accent)]"
                  />
                  {videoPolicy.folderEnabled && (
                    <>
                      <input
                        ref={videoFileRef}
                        type="file"
                        accept="video/mp4,video/webm,video/ogg,video/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleUploadVideoFile(f);
                          e.target.value = '';
                        }}
                      />
                      <button
                        type="button"
                        disabled={videoUploading}
                        onClick={() => videoFileRef.current?.click()}
                        className="min-h-[40px] px-3 rounded-xl border border-[#D0D5DD] bg-[#F9FAFB] hover:bg-white text-xs font-semibold text-[#101828] inline-flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50"
                      >
                        <FolderOpen className="w-4 h-4" />
                        <span>{videoUploading ? '...' : 'Folder'}</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#344054] mb-1">
                    Kategori
                  </label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 text-xs border border-[#D0D5DD] rounded-xl bg-white outline-none"
                  >
                    <option value="Umum">Umum</option>
                    {categoryNames.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#344054] mb-1">
                    Tautan Artikel (Opsional)
                  </label>
                  <select
                    value={formArticleSlug}
                    onChange={(e) => setFormArticleSlug(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 text-xs border border-[#D0D5DD] rounded-xl bg-white outline-none"
                  >
                    <option value="">-- Tidak ada --</option>
                    {articles.slice(0, 30).map((a) => (
                      <option key={a.id} value={a.slug}>
                        {a.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#344054] mb-1">
                  Caption (Opsional)
                </label>
                <textarea
                  rows={2}
                  value={formCaption}
                  onChange={(e) => setFormCaption(e.target.value)}
                  placeholder="Ceritakan singkat isi video ini..."
                  className="w-full px-3 py-2 text-xs border border-[#D0D5DD] rounded-xl outline-none focus:border-[var(--brand-accent)] resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#EAECF0]">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="min-h-[40px] px-4 py-2 rounded-xl border border-[#D0D5DD] text-xs font-semibold text-[#344054] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={formSaving}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {formSaving ? 'Mengunggah...' : 'Terbitkan Reels'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
