import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  ExternalLink,
  FolderOpen,
  Heart,
  Home,
  LayoutDashboard,
  MessageCircle,
  Play,
  Plus,
  Search,
  Send,
  Trash2,
  User as UserIcon,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { Article, Category, Reel, ReelComment, User } from '../types';
import { hasPermission, isAdminRole } from '../types';
import { resolveProductVideoUrl, shouldResolveDirectVideoUrl } from '../utils/videoEmbed';
import { VerifiedAuthorBadge } from './VerifiedAuthorBadge';
import { CustomSelect } from './CustomSelect';

interface ReelsPageProps {
  initialReelId?: string | null;
  currentUser: User | null;
  authToken: string;
  categories: Category[];
  articles: Article[];
  brand?: {
    siteName?: string;
    logoUrl?: string;
    faviconUrl?: string;
    logoMode?: 'compact' | 'wide' | string;
  };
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
  brand,
  onBack,
  onNavigate,
  onRequireLogin,
}) => {
  const [reels, setReels] = useState<Reel[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeIndex, setActiveIndex] = useState(0);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [toast, setToast] = useState('');

  const [commentsOpen, setCommentsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const commentInputRef = useRef<HTMLInputElement | null>(null);
  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const touchLastXRef = useRef<number | null>(null);
  const touchLastYRef = useRef<number | null>(null);
  const didSwipeRef = useRef(false);
  const [swipeOffsetY, setSwipeOffsetY] = useState(0);
  const [swipeSnapping, setSwipeSnapping] = useState(false);
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [videoProgress, setVideoProgress] = useState(0);
  const [videoDuration, setVideoDuration] = useState(0);
  const [mobileCaptionExpanded, setMobileCaptionExpanded] = useState(false);
  const [replyToComment, setReplyToComment] = useState<{ id: string; userName: string } | null>(null);
  const [deleteConfirmReel, setDeleteConfirmReel] = useState<Reel | null>(null);
  const [deletingReel, setDeletingReel] = useState(false);
  const [resolvedDirectVideos, setResolvedDirectVideos] = useState<
    Record<string, { status: 'loading' | 'video' | 'fallback'; videoUrl?: string }>
  >({});

  const handleToggleSave = async (reelId: string) => {
    if (!authToken || !currentUser) {
      onRequireLogin();
      return;
    }
    const currentReel = reels.find((r) => r.id === reelId);
    if (!currentReel) return;
    const prevSaved = Boolean(currentReel.savedByMe);
    const optimisticSaved = !prevSaved;

    setReels((prev) =>
      prev.map((r) => (r.id === reelId ? { ...r, savedByMe: optimisticSaved } : r))
    );
    showToast(optimisticSaved ? 'Reels disimpan ke profil!' : 'Dihapus dari tersimpan');

    try {
      const res = await fetch(`/api/reels/${encodeURIComponent(reelId)}/save`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setReels((prev) =>
          prev.map((r) => (r.id === reelId ? { ...r, savedByMe: prevSaved } : r))
        );
        showToast(json?.error || 'Gagal menyimpan Reels');
        return;
      }
      const nextSaved = Boolean(json.data?.saved);
      setReels((prev) =>
        prev.map((r) => (r.id === reelId ? { ...r, savedByMe: nextSaved } : r))
      );
    } catch {
      setReels((prev) =>
        prev.map((r) => (r.id === reelId ? { ...r, savedByMe: prevSaved } : r))
      );
      showToast('Gagal menyimpan Reels');
    }
  };
  const [comments, setComments] = useState<ReelComment[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentInput, setCommentInput] = useState('');
  const [commentSending, setCommentSending] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [formCaption, setFormCaption] = useState('');
  const [formVideoUrl, setFormVideoUrl] = useState('');
  const [formHashtags, setFormHashtags] = useState<string[]>([]);
  const [formHashtagInput, setFormHashtagInput] = useState('');
  const [formTags, setFormTags] = useState<string[]>([]);
  const [formTagInput, setFormTagInput] = useState('');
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
    setVideoProgress(0);
    setVideoDuration(0);
    setIsPlaying(true);
    setMobileCaptionExpanded(false);
    setReplyToComment(null);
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
    const candidates = [reels[activeIndex]?.videoUrl, reels[activeIndex + 1]?.videoUrl].filter(
      (u): u is string => Boolean(u) && shouldResolveDirectVideoUrl(u)
    );
    if (candidates.length === 0) return;

    candidates.forEach((rawUrl) => {
      setResolvedDirectVideos((prev) => {
        if (prev[rawUrl]) return prev;
        void fetch(`/api/reels/resolve-video?url=${encodeURIComponent(rawUrl)}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((json) => {
            const data = json?.data;
            if (data?.kind === 'video' && data?.videoUrl) {
              setResolvedDirectVideos((curr) => ({
                ...curr,
                [rawUrl]: { status: 'video', videoUrl: data.videoUrl },
              }));
            } else {
              setResolvedDirectVideos((curr) => ({
                ...curr,
                [rawUrl]: { status: 'fallback' },
              }));
            }
          })
          .catch(() => {
            setResolvedDirectVideos((curr) => ({
              ...curr,
              [rawUrl]: { status: 'fallback' },
            }));
          });
        return { ...prev, [rawUrl]: { status: 'loading' } };
      });
    });
  }, [activeIndex, reels]);

  const touchStateRef = useRef({
    blocked: false,
    activeIndex: 0,
    total: 0,
  });

  useEffect(() => {
    touchStateRef.current = {
      blocked: commentsOpen || searchOpen || createOpen || Boolean(deleteConfirmReel),
      activeIndex,
      total: reels.length,
    };
  }, [commentsOpen, searchOpen, createOpen, deleteConfirmReel, activeIndex, reels.length]);

  // Prevent browser pull-to-refresh / overscroll from swallowing downward mobile swipes on Reels
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const html = document.documentElement;
    const body = document.body;
    const prevHtmlOverscroll = html.style.overscrollBehaviorY;
    const prevBodyOverscroll = body.style.overscrollBehaviorY;
    html.style.overscrollBehaviorY = 'none';
    body.style.overscrollBehaviorY = 'none';
    return () => {
      html.style.overscrollBehaviorY = prevHtmlOverscroll;
      body.style.overscrollBehaviorY = prevBodyOverscroll;
    };
  }, []);

  const hasActiveReel = Boolean(activeReel);

  // Non-passive touchmove so mobile browsers cannot hijack vertical swipe into pull-to-refresh or touchcancel
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const handleNativeTouchMove = (e: TouchEvent) => {
      const startY = touchStartYRef.current;
      if (startY === null || touchStateRef.current.blocked) return;
      const touch = e.touches[0];
      if (!touch) return;
      const startX = touchStartXRef.current ?? touch.clientX;
      touchLastXRef.current = touch.clientX;
      touchLastYRef.current = touch.clientY;
      const dy = touch.clientY - startY;
      const dx = touch.clientX - startX;

      if (Math.abs(dy) > 8 && Math.abs(dy) >= Math.abs(dx)) {
        didSwipeRef.current = true;
        if (e.cancelable) e.preventDefault();
        const { activeIndex: idx, total } = touchStateRef.current;
        const atBoundary = (dy > 0 && idx <= 0) || (dy < 0 && idx >= total - 1);
        const damped = Math.max(-72, Math.min(72, dy * (atBoundary ? 0.2 : 0.55)));
        setSwipeSnapping(false);
        setSwipeOffsetY(damped);
      }
    };

    el.addEventListener('touchmove', handleNativeTouchMove, { passive: false });
    return () => {
      el.removeEventListener('touchmove', handleNativeTouchMove);
    };
  }, [hasActiveReel]);

  const finishTouchSwipe = (endYInput?: number, endXInput?: number) => {
    const startY = touchStartYRef.current;
    const startX = touchStartXRef.current ?? endXInput ?? 0;
    const lastY = touchLastYRef.current;
    const lastX = touchLastXRef.current;
    touchStartXRef.current = null;
    touchStartYRef.current = null;
    touchLastXRef.current = null;
    touchLastYRef.current = null;

    if (startY === null || touchStateRef.current.blocked) {
      setSwipeSnapping(false);
      setSwipeOffsetY(0);
      return;
    }
    const endY = endYInput ?? lastY ?? startY;
    const endX = endXInput ?? lastX ?? startX;
    const deltaY = startY - endY;
    const absDy = Math.abs(deltaY);
    const absDx = Math.abs(endX - startX);

    let switched = false;
    if (absDy >= 40 && absDy >= absDx * 0.75) {
      if (deltaY > 0 && activeIndex < reels.length - 1) {
        switched = true;
        setActiveIndex((i) => Math.min(reels.length - 1, i + 1));
      } else if (deltaY < 0 && activeIndex > 0) {
        switched = true;
        setActiveIndex((i) => Math.max(0, i - 1));
      }
    }
    setSwipeSnapping(!switched);
    setSwipeOffsetY(0);
  };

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
      const headers: Record<string, string> = {};
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      const res = await fetch(`/api/reels/${encodeURIComponent(reelId)}/comments`, { headers });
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
    const prevLiked = Boolean(reel.likedByMe);
    const prevLikes = reel.likes;
    const optimisticLiked = !prevLiked;
    const optimisticLikes = optimisticLiked ? prevLikes + 1 : Math.max(0, prevLikes - 1);

    setReels((prev) =>
      prev.map((r) =>
        r.id === reel.id ? { ...r, likedByMe: optimisticLiked, likes: optimisticLikes } : r
      )
    );

    try {
      const res = await fetch(`/api/reels/${encodeURIComponent(reel.id)}/like`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setReels((prev) =>
          prev.map((r) =>
            r.id === reel.id ? { ...r, likedByMe: prevLiked, likes: prevLikes } : r
          )
        );
        return;
      }
      setReels((prev) =>
        prev.map((r) =>
          r.id === reel.id
            ? {
                ...r,
                likes: typeof json.data?.likes === 'number' ? json.data.likes : optimisticLikes,
                likedByMe: Boolean(json.data?.liked),
              }
            : r
        )
      );
    } catch {
      setReels((prev) =>
        prev.map((r) =>
          r.id === reel.id ? { ...r, likedByMe: prevLiked, likes: prevLikes } : r
        )
      );
    }
  };

  const handleToggleFollow = async (reel: Reel) => {
    if (!authToken || !currentUser) {
      onRequireLogin();
      return;
    }
    if (reel.authorId === currentUser.id) return;
    const prevFollowing = Boolean(reel.isFollowing);
    const optimisticFollowing = !prevFollowing;
    const method = prevFollowing ? 'DELETE' : 'POST';

    setReels((prev) =>
      prev.map((r) =>
        r.authorId === reel.authorId ? { ...r, isFollowing: optimisticFollowing } : r
      )
    );

    try {
      const res = await fetch(`/api/users/${encodeURIComponent(reel.authorId)}/follow`, {
        method,
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) {
        setReels((prev) =>
          prev.map((r) =>
            r.authorId === reel.authorId ? { ...r, isFollowing: prevFollowing } : r
          )
        );
        return;
      }
      const json = await res.json().catch(() => ({}));
      const nextFollow = Boolean(json.isFollowing);
      setReels((prev) =>
        prev.map((r) => (r.authorId === reel.authorId ? { ...r, isFollowing: nextFollow } : r))
      );
    } catch {
      setReels((prev) =>
        prev.map((r) =>
          r.authorId === reel.authorId ? { ...r, isFollowing: prevFollowing } : r
        )
      );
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
        body: JSON.stringify({
          content: text,
          parentId: replyToComment?.id || '',
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.data) {
        setComments((prev) => [...prev, json.data]);
        setCommentInput('');
        setReplyToComment(null);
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

  const handleToggleCommentLike = async (commentId: string) => {
    if (!activeReel) return;
    if (!authToken || !currentUser) {
      onRequireLogin();
      return;
    }
    const target = comments.find((c) => c.id === commentId);
    if (!target) return;
    const prevLiked = Boolean(target.likedByMe);
    const prevLikes = target.likes || 0;
    const optimisticLiked = !prevLiked;
    const optimisticLikes = optimisticLiked ? prevLikes + 1 : Math.max(0, prevLikes - 1);

    setComments((prev) =>
      prev.map((c) =>
        c.id === commentId ? { ...c, likedByMe: optimisticLiked, likes: optimisticLikes } : c
      )
    );

    try {
      const res = await fetch(
        `/api/reels/${encodeURIComponent(activeReel.id)}/comments/${encodeURIComponent(commentId)}/like`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${authToken}` },
        }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setComments((prev) =>
          prev.map((c) =>
            c.id === commentId ? { ...c, likedByMe: prevLiked, likes: prevLikes } : c
          )
        );
        return;
      }
      setComments((prev) =>
        prev.map((c) =>
          c.id === commentId
            ? {
                ...c,
                likes: typeof json.data?.likes === 'number' ? json.data.likes : optimisticLikes,
                likedByMe: Boolean(json.data?.liked),
              }
            : c
        )
      );
    } catch {
      setComments((prev) =>
        prev.map((c) =>
          c.id === commentId ? { ...c, likedByMe: prevLiked, likes: prevLikes } : c
        )
      );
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
      setComments((prev) => prev.filter((c) => c.id !== commentId && c.parentId !== commentId));
      setReels((prev) =>
        prev.map((r) =>
          r.id === activeReel.id ? { ...r, commentsCount: Math.max(0, r.commentsCount - 1) } : r
        )
      );
    }
  };

  const handleDeleteReel = async (reel: Reel) => {
    if (!authToken) {
      onRequireLogin();
      return;
    }
    setDeletingReel(true);
    try {
      const res = await fetch(`/api/reels/${encodeURIComponent(reel.id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(json?.error || 'Gagal menghapus Reels.');
        return;
      }
      setDeleteConfirmReel(null);
      setCommentsOpen(false);
      showToast('Reels berhasil dihapus.');
      setReels((prev) => {
        const next = prev.filter((r) => r.id !== reel.id);
        setActiveIndex((i) => Math.max(0, Math.min(i, next.length - 1)));
        return next;
      });
    } catch {
      showToast('Gagal menghapus Reels.');
    } finally {
      setDeletingReel(false);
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

  const addFormToken = (raw: string, type: 'hashtag' | 'tag') => {
    const clean = raw
      .trim()
      .replace(/^[#@]+/, '')
      .replace(/[,\s]+$/g, '');
    if (!clean) return;
    const formatted = type === 'hashtag' ? `#${clean.toLowerCase()}` : `@${clean}`;
    if (type === 'hashtag') {
      setFormHashtags((prev) =>
        prev.some((t) => t.toLowerCase() === formatted.toLowerCase()) || prev.length >= 15
          ? prev
          : [...prev, formatted]
      );
      setFormHashtagInput('');
    } else {
      setFormTags((prev) =>
        prev.some((t) => t.toLowerCase() === formatted.toLowerCase()) || prev.length >= 15
          ? prev
          : [...prev, formatted]
      );
      setFormTagInput('');
    }
  };

  const handleCreateReel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken || !currentUser) {
      onRequireLogin();
      return;
    }
    setFormError('');
    if (!formVideoUrl.trim()) {
      setFormError('Link video atau unggah file video terlebih dahulu.');
      return;
    }
    const pendingHashtags = formHashtagInput
      .split(/[\s,]+/)
      .map((s) => s.trim().replace(/^#+/, ''))
      .filter(Boolean)
      .map((s) => `#${s.toLowerCase()}`);
    const pendingTags = formTagInput
      .split(/[\s,]+/)
      .map((s) => s.trim().replace(/^@+/, ''))
      .filter(Boolean)
      .map((s) => `@${s}`);
    const mergedHashtags = Array.from(new Set([...formHashtags, ...pendingHashtags]));
    const mergedTags = Array.from(new Set([...formTags, ...pendingTags]));

    setFormSaving(true);
    try {
      const res = await fetch('/api/reels', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          caption: formCaption.trim(),
          videoUrl: formVideoUrl.trim(),
          category: formCategory,
          hashtags: mergedHashtags,
          tags: mergedTags,
          articleSlug: formArticleSlug.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.error || 'Gagal menyimpan Reels');
      }
      const created: Reel | undefined = json.data;
      setCreateOpen(false);
      setFormCaption('');
      setFormVideoUrl('');
      setFormHashtags([]);
      setFormHashtagInput('');
      setFormTags([]);
      setFormTagInput('');
      setFormArticleSlug('');
      if (created) {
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

  const baseResolvedVideo = activeReel ? resolveProductVideoUrl(activeReel.videoUrl) : null;
  const directExtractState = activeReel ? resolvedDirectVideos[activeReel.videoUrl] : undefined;
  const isResolvingDirectVideo =
    !!activeReel &&
    shouldResolveDirectVideoUrl(activeReel.videoUrl) &&
    (!directExtractState || directExtractState.status === 'loading');
  const resolvedVideo =
    directExtractState?.status === 'video' && directExtractState.videoUrl
      ? {
          kind: 'video' as const,
          providerLabel: baseResolvedVideo?.providerLabel || 'Video',
          embedUrl: directExtractState.videoUrl,
          sourceUrl: activeReel?.videoUrl || '',
        }
      : baseResolvedVideo;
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

  const siteName = brand?.siteName || 'sardeka.my.id';
  const compactLogo = brand?.faviconUrl || brand?.logoUrl || '/favicon.png';

  const handleShareActive = async () => {
    const url = activeReel
      ? `${window.location.origin}/reels/${activeReel.id}`
      : `${window.location.origin}/reels`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: activeReel?.title || siteName,
          text: activeReel?.caption || activeReel?.title || `Tonton Reels di ${siteName}`,
          url,
        });
        return;
      } catch (err: unknown) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard?.writeText(url);
      showToast('Link Reels disalin!');
    } catch {
      showToast(url);
    }
  };

  const searchResults = searchQuery.trim()
    ? reels.filter((r) => {
        const q = searchQuery.trim().toLowerCase();
        return (
          r.title.toLowerCase().includes(q) ||
          (r.caption || '').toLowerCase().includes(q) ||
          r.authorName.toLowerCase().includes(q) ||
          (r.category || '').toLowerCase().includes(q) ||
          (r.hashtags || []).some((h) => h.toLowerCase().includes(q)) ||
          (r.tags || []).some((t) => t.toLowerCase().includes(q))
        );
      })
    : reels.slice(0, 8);

  const renderReelCaptionAndTags = (reel: Reel, compact = false, darkOverlay = false) => {
    const captionText = (reel.caption || (reel.title !== 'Reels' ? reel.title : '')).trim();
    const captionLower = captionText.toLowerCase();
    const extraHashtags = (reel.hashtags || []).filter(
      (h) => !captionLower.includes(h.toLowerCase())
    );
    const extraTags = (reel.tags || []).filter(
      (t) => !captionLower.includes(t.toLowerCase())
    );
    const isLongCaption = darkOverlay && (captionText.length > 75 || captionText.includes('\n'));
    return (
      <div className="space-y-1">
        {captionText && (
          <div
            onClick={
              isLongCaption
                ? (e) => {
                    e.stopPropagation();
                    setMobileCaptionExpanded((v) => !v);
                  }
                : undefined
            }
            className={isLongCaption ? 'cursor-pointer' : ''}
          >
            <p
              className={`${
                compact
                  ? 'text-xs leading-relaxed'
                  : darkOverlay
                    ? `text-[13px] leading-snug ${mobileCaptionExpanded ? '' : 'line-clamp-2'}`
                    : 'text-[13px] leading-[1.5] line-clamp-3'
              } font-normal ${darkOverlay ? 'text-white/95 drop-shadow-sm' : 'text-[#344054]'} whitespace-pre-line break-words`}
            >
              {captionText.split(/([#@][a-zA-Z0-9_.-]+)/g).map((part, idx) =>
                part.startsWith('#') ? (
                  <button
                    key={idx}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSearchQuery(part);
                      setSearchOpen(true);
                    }}
                    className={`${
                      darkOverlay ? 'text-white font-semibold' : 'text-[var(--brand-accent)] font-medium'
                    } hover:underline cursor-pointer`}
                  >
                    {part}
                  </button>
                ) : part.startsWith('@') ? (
                  <span
                    key={idx}
                    className={darkOverlay ? 'text-white font-semibold' : 'text-[#101828] font-medium'}
                  >
                    {part}
                  </span>
                ) : (
                  <React.Fragment key={idx}>{part}</React.Fragment>
                )
              )}
            </p>
            {isLongCaption && !mobileCaptionExpanded && (
              <span className="text-[11.5px] font-medium text-white/75">... lainnya</span>
            )}
          </div>
        )}
        {(extraHashtags.length > 0 || extraTags.length > 0) && (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            {extraHashtags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSearchQuery(tag);
                  setSearchOpen(true);
                }}
                className={`text-[11.5px] font-medium hover:underline cursor-pointer ${
                  darkOverlay ? 'text-white/90 drop-shadow-sm' : 'text-[var(--brand-accent)]'
                }`}
              >
                {tag}
              </button>
            ))}
            {extraTags.map((person) => (
              <span
                key={person}
                className={`text-[11.5px] font-medium px-2 py-0.5 rounded-full ${
                  darkOverlay
                    ? 'text-white bg-white/15 backdrop-blur-xs'
                    : 'text-[#475467] bg-[#F2F4F7]'
                }`}
              >
                {person}
              </span>
            ))}
          </div>
        )}
      </div>
    );
  };

  const railBtnClass = (active = false) =>
    `w-full h-11 rounded-xl flex items-center px-2.5 gap-0 group-hover/rail:gap-3 transition-colors cursor-pointer overflow-hidden ${
      active
        ? 'bg-[#F2F4F7] text-[#101828] font-bold'
        : 'text-[#667085] hover:text-[#101828] hover:bg-[#F2F4F7]'
    }`;

  const railLabelClass =
    'text-sm whitespace-nowrap opacity-0 max-w-0 group-hover/rail:opacity-100 group-hover/rail:max-w-[130px] transition-all duration-200 truncate';

  return (
    <div className="h-[100dvh] md:h-auto md:min-h-screen bg-black md:bg-[#F9FAFB] text-white md:text-[#101828] flex flex-col md:pl-[72px] overflow-hidden md:overflow-visible overscroll-none">
      {/* Desktop Left Navigation Rail (Logo paling atas + Beranda, Reels, Pencarian, Bagikan, Buat, Profil) */}
      <aside className="group/rail hidden md:flex flex-col justify-between fixed left-0 top-0 bottom-0 w-[72px] hover:w-[220px] border-r border-[#EAECF0] bg-white hover:shadow-[8px_0_30px_rgba(16,24,40,0.08)] py-4 px-3 transition-[width,box-shadow] duration-200 ease-out z-40 overflow-visible">
        <div className="flex flex-col gap-3 w-full">
          <button
            type="button"
            onClick={onBack}
            title={`${siteName} — Beranda`}
            aria-label={`Logo ${siteName}, kembali ke Beranda`}
            className="w-full h-11 rounded-xl hover:bg-[#F2F4F7] flex items-center px-2.5 gap-0 group-hover/rail:gap-3 cursor-pointer transition-colors overflow-hidden"
          >
            <span className="w-7 h-7 flex items-center justify-center shrink-0">
              <img
                src={compactLogo}
                alt={`Logo ${siteName}`}
                className="w-7 h-7 object-contain"
              />
            </span>
            <span className="font-bold text-sm text-[#101828] whitespace-nowrap opacity-0 max-w-0 group-hover/rail:opacity-100 group-hover/rail:max-w-[130px] transition-all duration-200 truncate">
              {siteName}
            </span>
          </button>

          <div className="border-t border-[#EAECF0]" />

          <nav className="flex flex-col gap-1 w-full" aria-label="Navigasi Reels">
            <button
              type="button"
              onClick={onBack}
              title="Beranda"
              aria-label="Beranda"
              className={railBtnClass(false)}
            >
              <span className="w-7 h-7 flex items-center justify-center shrink-0">
                <Home className="w-5 h-5" />
              </span>
              <span className={railLabelClass}>Beranda</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSearchOpen(false);
                setCommentsOpen(false);
              }}
              title="Reels"
              aria-label="Reels"
              className={railBtnClass(!searchOpen && !commentsOpen)}
            >
              <span className="w-7 h-7 flex items-center justify-center shrink-0">
                <Clapperboard className="w-5 h-5" />
              </span>
              <span className={railLabelClass}>Reels</span>
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setSearchOpen((v) => !v)}
                title="Pencarian"
                aria-label="Pencarian"
                aria-expanded={searchOpen}
                className={railBtnClass(searchOpen)}
              >
                <span className="w-7 h-7 flex items-center justify-center shrink-0">
                  <Search className="w-5 h-5" />
                </span>
                <span className={railLabelClass}>Pencarian</span>
              </button>

              {searchOpen && (
                <div className="absolute left-full ml-3 top-0 w-72 rounded-2xl border border-[#EAECF0] bg-white shadow-xl p-3 z-50 space-y-2.5">
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <Search className="w-3.5 h-3.5 text-[#667085] absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        autoFocus
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Cari judul, kreator, topik..."
                        className="w-full pl-8 pr-2.5 py-1.5 rounded-xl border border-[#D0D5DD] text-xs text-[#101828] outline-none focus:border-[var(--brand-accent)]"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setSearchOpen(false)}
                      className="p-1.5 rounded-lg text-[#667085] hover:bg-[#F2F4F7] cursor-pointer"
                      aria-label="Tutup pencarian"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-1">
                    <button
                      type="button"
                      onClick={() => setSelectedCategory('all')}
                      className={`px-2 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                        selectedCategory === 'all'
                          ? 'bg-[var(--brand-accent)] text-white'
                          : 'bg-[#F2F4F7] text-[#344054] hover:bg-[#EAECF0]'
                      }`}
                    >
                      Semua
                    </button>
                    {categoryNames.slice(0, 6).map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setSelectedCategory(cat)}
                        className={`px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer ${
                          selectedCategory === cat
                            ? 'bg-[var(--brand-accent)] text-white'
                            : 'bg-[#F2F4F7] text-[#344054] hover:bg-[#EAECF0]'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>

                  <div className="max-h-56 overflow-y-auto divide-y divide-[#F2F4F7]">
                    {searchResults.length === 0 ? (
                      <p className="text-xs text-[#667085] py-4 text-center">
                        Reels tidak ditemukan.
                      </p>
                    ) : (
                      searchResults.map((r) => {
                        const idx = reels.findIndex((item) => item.id === r.id);
                        return (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => {
                              if (idx >= 0) setActiveIndex(idx);
                              setSearchOpen(false);
                            }}
                            className="w-full py-2 px-1.5 text-left hover:bg-[#F9FAFB] rounded-lg cursor-pointer"
                          >
                            <div className="text-xs font-semibold text-[#101828] truncate">
                              {r.title}
                            </div>
                            <div className="text-[11px] text-[#667085] truncate">
                              {r.authorName} • {r.category}
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={openCreateModal}
              title="Buat Reels"
              aria-label="Buat Reels"
              className="w-full h-11 rounded-xl flex items-center px-2.5 gap-0 group-hover/rail:gap-3 text-white bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] shadow-xs transition-colors cursor-pointer mt-1 overflow-hidden"
            >
              <span className="w-7 h-7 flex items-center justify-center shrink-0">
                <Plus className="w-5 h-5" />
              </span>
              <span className="text-sm font-semibold whitespace-nowrap opacity-0 max-w-0 group-hover/rail:opacity-100 group-hover/rail:max-w-[130px] transition-all duration-200">
                Buat
              </span>
            </button>
          </nav>
        </div>

        <div className="flex flex-col gap-1 w-full">
          {currentUser && (
            <button
              type="button"
              onClick={() => onNavigate('/dashboard')}
              title="Dashboard"
              aria-label="Dashboard"
              className={railBtnClass(false)}
            >
              <span className="w-7 h-7 flex items-center justify-center shrink-0">
                <LayoutDashboard className="w-5 h-5" />
              </span>
              <span className={railLabelClass}>Dashboard</span>
            </button>
          )}
          {currentUser ? (
            <button
              type="button"
              onClick={() => onNavigate('/profile')}
              title={`Profil: ${currentUser.name}`}
              aria-label="Buka Profil Saya"
              className={railBtnClass(false)}
            >
              <img
                src={
                  currentUser.avatar ||
                  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=200&auto=format&fit=crop'
                }
                alt={currentUser.name}
                className="w-7 h-7 rounded-full object-cover ring-1 ring-[#EAECF0] shrink-0"
              />
              <span className={railLabelClass}>Profil</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onRequireLogin}
              title="Masuk"
              aria-label="Masuk"
              className={railBtnClass(false)}
            >
              <span className="w-7 h-7 rounded-full bg-[var(--brand-accent)] text-white flex items-center justify-center shrink-0">
                <UserIcon className="w-4 h-4" />
              </span>
              <span className="text-sm font-semibold whitespace-nowrap opacity-0 max-w-0 group-hover/rail:opacity-100 group-hover/rail:max-w-[130px] transition-all duration-200">
                Masuk
              </span>
            </button>
          )}
        </div>
      </aside>

      {toast && (
        <div className="fixed top-16 md:top-5 left-1/2 -translate-x-1/2 md:left-auto md:translate-x-0 md:right-4 z-50 px-4 py-2.5 rounded-xl bg-[#101828]/90 backdrop-blur-sm text-white text-xs font-semibold shadow-lg whitespace-nowrap">
          {toast}
        </div>
      )}

      {/* Main Content */}
      <main className="relative flex-1 min-h-0 min-w-0 w-full p-0 md:px-6 lg:px-5 xl:px-6 md:py-4 lg:py-5 flex flex-col lg:flex-row items-center lg:items-stretch justify-center lg:h-screen lg:overflow-hidden">
        {/* Mobile Floating Top Overlay Bar (Reels) */}
        <div className="md:hidden absolute inset-x-0 top-0 z-30 px-3 pt-3 pb-8 bg-gradient-to-b from-black/70 via-black/25 to-transparent flex items-center justify-between gap-2 pointer-events-none">
          <div className="flex items-center gap-2 pointer-events-auto">
            <button
              type="button"
              onClick={onBack}
              className="w-9 h-9 rounded-full bg-black/35 backdrop-blur-xs text-white flex items-center justify-center cursor-pointer"
              aria-label="Kembali ke Beranda"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <span className="text-base font-bold text-white tracking-tight drop-shadow-sm">
              Reels
            </span>
          </div>

          {reels.length > 1 && (
            <div
              className={`pointer-events-auto flex items-center gap-1 rounded-full bg-black/35 backdrop-blur-xs p-0.5 ${
                resolvedVideo?.kind === 'video' ? 'mr-10' : ''
              }`}
            >
              <button
                type="button"
                disabled={activeIndex <= 0}
                onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
                aria-label="Reels sebelumnya"
                className="w-7 h-7 rounded-full flex items-center justify-center text-white disabled:opacity-35 cursor-pointer"
              >
                <ChevronUp className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={activeIndex >= reels.length - 1}
                onClick={() => setActiveIndex((i) => Math.min(reels.length - 1, i + 1))}
                aria-label="Reels berikutnya"
                className="w-7 h-7 rounded-full flex items-center justify-center text-white disabled:opacity-35 cursor-pointer"
              >
                <ChevronDown className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        {loading ? (
          <div className="w-full h-full md:h-auto md:max-w-[360px] md:aspect-[9/16] md:rounded-3xl bg-neutral-900 md:bg-[#EAECF0] animate-pulse flex items-center justify-center text-xs font-medium text-white/70 md:text-[#667085]">
            Memuat Reels...
          </div>
        ) : !activeReel ? (
          <div className="max-w-md text-center px-6 py-20 space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-white/10 md:bg-white border border-white/15 md:border-[#EAECF0] shadow-xs flex items-center justify-center mx-auto">
              <Clapperboard className="w-7 h-7 text-[var(--brand-accent)]" />
            </div>
            <h2 className="text-lg font-bold text-white md:text-[#101828]">
              Belum ada Reels di kategori ini
            </h2>
            <p className="text-xs text-white/70 md:text-[#667085]">
              Bagikan video pendek, demo produk, atau ringkasan artikel dalam format vertikal.
            </p>
            <button
              type="button"
              onClick={openCreateModal}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Buat Reels Pertama</span>
            </button>
          </div>
        ) : (
          <>
            {/* Center Stage: Bottom-Left Caption (desktop) + 9:16 Video (full-bleed on mobile) + Side Action Rail (tablet/desktop) */}
            <div className="flex-1 min-h-0 min-w-0 w-full h-full flex flex-col lg:flex-row items-center justify-center gap-0 md:gap-4 lg:gap-5">
              <div
                aria-hidden={commentsOpen}
                className={`hidden lg:flex flex-col items-end justify-end self-end pb-4 min-w-0 overflow-hidden transition-[flex-grow,opacity] duration-300 ease-out ${
                  !commentsOpen
                    ? 'flex-1 opacity-100'
                    : 'flex-[0_0_0px] opacity-0 pointer-events-none'
                }`}
              >
                <div
                  className={`w-[210px] xl:w-[270px] shrink-0 space-y-2 transition-all ease-out ${
                    !commentsOpen
                      ? 'opacity-100 translate-x-0 duration-200 delay-75'
                      : 'opacity-0 -translate-x-2 duration-150'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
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
                        className="w-8 h-8 rounded-full object-cover ring-1 ring-[#EAECF0] shrink-0"
                      />
                      <span className="text-[13px] font-semibold text-[#101828] leading-tight flex items-center gap-1 truncate group-hover:underline">
                        <span className="truncate">{activeReel.authorName}</span>
                        <VerifiedAuthorBadge verified={activeReel.authorVerified} size="sm" tooltipAlign="left" />
                      </span>
                    </button>

                    {currentUser?.id !== activeReel.authorId && (
                      <button
                        type="button"
                        onClick={() => handleToggleFollow(activeReel)}
                        className={`text-[13px] font-semibold cursor-pointer transition-colors shrink-0 ${
                          activeReel.isFollowing
                            ? 'text-[#667085] hover:text-[#101828]'
                            : 'text-[var(--brand-accent)] hover:opacity-80'
                        }`}
                      >
                        {activeReel.isFollowing ? 'Mengikuti' : 'Ikuti'}
                      </button>
                    )}
                  </div>

                  <div className="space-y-1">
                    {renderReelCaptionAndTags(activeReel)}
                    {activeReel.articleSlug && (
                      <button
                        type="button"
                        onClick={() => onNavigate(`/${activeReel.articleSlug}/`)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--brand-accent)] hover:underline cursor-pointer"
                      >
                        <span>Baca Artikel Terkait</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-center gap-0 md:gap-4 w-full h-full md:h-auto lg:w-auto lg:h-full shrink-0">
              <div
                ref={stageRef}
                onTouchStart={(e) => {
                  didSwipeRef.current = false;
                  if (touchStateRef.current.blocked) return;
                  const t = e.touches[0];
                  touchStartXRef.current = t?.clientX ?? null;
                  touchStartYRef.current = t?.clientY ?? null;
                  touchLastXRef.current = t?.clientX ?? null;
                  touchLastYRef.current = t?.clientY ?? null;
                }}
                onTouchEnd={(e) => {
                  const t = e.changedTouches[0];
                  finishTouchSwipe(t?.clientY, t?.clientX);
                }}
                onTouchCancel={(e) => {
                  const t = e.changedTouches[0];
                  finishTouchSwipe(t?.clientY, t?.clientX);
                }}
                style={{
                  transform: swipeOffsetY !== 0 ? `translateY(${swipeOffsetY}px)` : undefined,
                }}
                className={`relative w-full h-full md:h-auto md:max-w-[380px] lg:w-auto lg:h-[calc(100vh-2.5rem)] lg:max-h-[760px] md:aspect-[9/16] rounded-none md:rounded-3xl overflow-hidden bg-black border-0 md:border md:border-[#EAECF0] shadow-none md:shadow-xl flex items-center justify-center lg:justify-self-center touch-none overscroll-none ${
                  swipeSnapping ? 'transition-transform duration-200 ease-out' : ''
                }`}
              >
                {isResolvingDirectVideo ? (
                  <div className="flex flex-col items-center gap-2 text-white/75">
                    <div className="w-7 h-7 rounded-full border-2 border-white/25 border-t-white animate-spin" />
                    <span className="text-[11px] font-medium">Memuat video...</span>
                  </div>
                ) : resolvedVideo?.kind === 'iframe' ? (
                  <iframe
                    key={activeReel.id}
                    src={resolvedVideo.embedUrl}
                    title={activeReel.title}
                    className="w-full h-full border-0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    allowFullScreen
                  />
                ) : resolvedVideo?.kind === 'video' ? (
                  <div
                    className="relative w-full h-full cursor-pointer select-none group/player"
                    onClick={() => {
                      if (didSwipeRef.current) {
                        didSwipeRef.current = false;
                        return;
                      }
                      const el = videoRef.current;
                      if (!el) return;
                      if (el.paused) {
                        void el.play();
                      } else {
                        el.pause();
                      }
                    }}
                  >
                    <video
                      ref={videoRef}
                      key={`${activeReel.id}:${resolvedVideo.embedUrl}`}
                      src={resolvedVideo.embedUrl}
                      autoPlay
                      loop
                      muted={isMuted}
                      playsInline
                      onPlay={() => setIsPlaying(true)}
                      onPause={() => setIsPlaying(false)}
                      onError={() => {
                        if (directExtractState?.status === 'video' && activeReel) {
                          setResolvedDirectVideos((curr) => ({
                            ...curr,
                            [activeReel.videoUrl]: { status: 'fallback' },
                          }));
                        }
                      }}
                      onLoadedMetadata={(e) => {
                        const dur = e.currentTarget.duration;
                        if (Number.isFinite(dur) && dur > 0) setVideoDuration(dur);
                      }}
                      onTimeUpdate={(e) => {
                        const el = e.currentTarget;
                        const dur = el.duration || videoDuration;
                        if (dur > 0) {
                          setVideoProgress(Math.min(100, Math.max(0, (el.currentTime / dur) * 100)));
                        }
                      }}
                      className="w-full h-full object-cover"
                    />

                    {/* Center Play button when paused (ala TikTok / IG Reels) */}
                    {!isPlaying && (
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                        <div className="w-16 h-16 rounded-full bg-black/45 backdrop-blur-xs text-white flex items-center justify-center shadow-lg">
                          <Play className="w-7 h-7 fill-current ml-0.5" />
                        </div>
                      </div>
                    )}

                    {/* Top-right mute/unmute toggle */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setIsMuted((m) => !m);
                      }}
                      aria-label={isMuted ? 'Nyalakan suara' : 'Bisukan suara'}
                      title={isMuted ? 'Nyalakan suara' : 'Bisukan suara'}
                      className="absolute top-3.5 right-3 md:top-3 z-30 w-8 h-8 rounded-full bg-black/45 hover:bg-black/65 text-white flex items-center justify-center backdrop-blur-xs transition-colors cursor-pointer"
                    >
                      {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                    </button>

                    {/* Thin bottom progress line */}
                    <div
                      onClick={(e) => {
                        e.stopPropagation();
                        const el = videoRef.current;
                        if (!el) return;
                        const dur = el.duration || videoDuration;
                        if (!dur || !Number.isFinite(dur)) return;
                        const rect = e.currentTarget.getBoundingClientRect();
                        const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
                        el.currentTime = ratio * dur;
                        setVideoProgress(ratio * 100);
                      }}
                      className="absolute inset-x-0 bottom-0 z-30 pt-3 cursor-pointer group/seek"
                      aria-label="Progress video"
                    >
                      <div className="h-[3px] group-hover/seek:h-[5px] w-full bg-white/30 transition-all overflow-hidden">
                        <div
                          className="h-full bg-white transition-[width] duration-75"
                          style={{ width: `${videoProgress}%` }}
                        />
                      </div>
                    </div>
                  </div>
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

                {/* Mobile-only IG Reels Overlays (bottom gradient + creator/caption + right vertical white action icons) */}
                <div className="md:hidden absolute inset-x-0 bottom-0 h-52 bg-gradient-to-t from-black/85 via-black/40 to-transparent pointer-events-none z-10" />

                {/* Mobile Bottom-Left Creator + Follow + Caption */}
                <div className="md:hidden absolute left-3.5 right-16 bottom-4 z-20 space-y-2 text-white">
                  <div className="flex items-center gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onNavigate(
                          `/u/${encodeURIComponent(activeReel.authorUsername || activeReel.authorId)}`
                        );
                      }}
                      className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
                    >
                      <img
                        src={
                          activeReel.authorAvatar ||
                          'https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=200&auto=format&fit=crop'
                        }
                        alt={activeReel.authorName}
                        className="w-8 h-8 rounded-full object-cover ring-1 ring-white/60 shrink-0"
                      />
                      <span className="text-[13px] font-semibold text-white leading-tight flex items-center gap-1 truncate drop-shadow-sm">
                        <span className="truncate">{activeReel.authorName}</span>
                        <VerifiedAuthorBadge verified={activeReel.authorVerified} size="sm" tooltipAlign="left" />
                      </span>
                    </button>

                    {currentUser?.id !== activeReel.authorId && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleToggleFollow(activeReel);
                        }}
                        className={`px-2.5 py-0.5 rounded-lg border text-xs font-semibold cursor-pointer transition-colors shrink-0 ${
                          activeReel.isFollowing
                            ? 'border-white/40 bg-white/15 text-white/90'
                            : 'border-white/80 bg-black/25 text-white'
                        }`}
                      >
                        {activeReel.isFollowing ? 'Mengikuti' : 'Ikuti'}
                      </button>
                    )}
                  </div>

                  {renderReelCaptionAndTags(activeReel, false, true)}

                  {activeReel.articleSlug && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onNavigate(`/${activeReel.articleSlug}/`);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/15 backdrop-blur-xs text-[11px] font-semibold text-white cursor-pointer"
                    >
                      <span>Baca Artikel Terkait</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  )}
                </div>

                {/* Mobile Right Vertical Action Rail overlaid on video */}
                <div className="md:hidden absolute right-2.5 bottom-4 z-20 flex flex-col items-center gap-4 text-white">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleToggleLike(activeReel);
                    }}
                    className="flex flex-col items-center gap-0.5 cursor-pointer active:scale-90 transition-transform"
                    aria-label="Suka"
                  >
                    <Heart
                      className={`w-7 h-7 drop-shadow-md ${
                        activeReel.likedByMe ? 'text-rose-500 fill-current' : 'text-white'
                      }`}
                    />
                    <span className="text-[11px] font-semibold text-white tabular-nums drop-shadow-sm">
                      {activeReel.likes}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setCommentsOpen((v) => !v);
                    }}
                    className="flex flex-col items-center gap-0.5 cursor-pointer active:scale-90 transition-transform"
                    aria-label="Komentar"
                  >
                    <MessageCircle className="w-7 h-7 text-white drop-shadow-md" />
                    <span className="text-[11px] font-semibold text-white tabular-nums drop-shadow-sm">
                      {activeReel.commentsCount}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleToggleSave(activeReel.id);
                    }}
                    className="flex flex-col items-center gap-0.5 cursor-pointer active:scale-90 transition-transform"
                    aria-label="Simpan Reels"
                  >
                    <Bookmark
                      className={`w-6 h-6 drop-shadow-md ${
                        activeReel.savedByMe ? 'text-amber-400 fill-current' : 'text-white'
                      }`}
                    />
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleShareActive();
                    }}
                    className="flex flex-col items-center gap-0.5 cursor-pointer active:scale-90 transition-transform"
                    aria-label="Bagikan"
                  >
                    <Send className="w-6 h-6 text-white drop-shadow-md" />
                  </button>

                  {canDeleteActive && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDeleteConfirmReel(activeReel);
                      }}
                      className="flex flex-col items-center gap-0.5 cursor-pointer active:scale-90 transition-transform"
                      title="Hapus Reels"
                      aria-label="Hapus Reels"
                    >
                      <Trash2 className="w-5 h-5 text-white/90 drop-shadow-md" />
                    </button>
                  )}
                </div>
              </div>

              {/* Tablet/Desktop Right Social Action Rail (Like, Komen, Simpan, Bagikan, Hapus) */}
              <div className="hidden md:flex flex-col items-center gap-4 shrink-0 lg:justify-self-start">
                <button
                  type="button"
                  disabled={activeIndex <= 0}
                  onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
                  className="lg:hidden w-9 h-9 rounded-full hover:bg-[#EAECF0]/80 text-[#344054] disabled:opacity-30 flex items-center justify-center transition-colors cursor-pointer"
                  title="Reels sebelumnya"
                  aria-label="Reels sebelumnya"
                >
                  <ChevronUp className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  onClick={() => handleToggleLike(activeReel)}
                  className="flex flex-col items-center gap-1 cursor-pointer group"
                  aria-label="Suka"
                >
                  <span
                    className={`w-10 h-10 rounded-full flex items-center justify-center transition-transform duration-150 group-hover:scale-110 active:scale-90 ${
                      activeReel.likedByMe
                        ? 'text-rose-600'
                        : 'text-[#101828] group-hover:bg-[#EAECF0]/70'
                    }`}
                  >
                    <Heart className={`w-6 h-6 ${activeReel.likedByMe ? 'fill-current' : ''}`} />
                  </span>
                  <span className="text-[11px] font-semibold text-[#344054] tabular-nums">{activeReel.likes}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setCommentsOpen((v) => !v)}
                  className="flex flex-col items-center gap-1 cursor-pointer group"
                  aria-label="Komentar"
                >
                  <span
                    className={`w-10 h-10 rounded-full flex items-center justify-center transition-transform group-hover:scale-110 ${
                      commentsOpen
                        ? 'text-[var(--brand-accent)]'
                        : 'text-[#101828] group-hover:bg-[#EAECF0]/70'
                    }`}
                  >
                    <MessageCircle className="w-6 h-6" />
                  </span>
                  <span className="text-[11px] font-semibold text-[#344054] tabular-nums">
                    {activeReel.commentsCount}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleToggleSave(activeReel.id)}
                  className="flex flex-col items-center gap-1 cursor-pointer group"
                  aria-label="Simpan Reels"
                >
                  <span
                    className={`w-10 h-10 rounded-full flex items-center justify-center transition-transform group-hover:scale-110 ${
                      activeReel.savedByMe
                        ? 'text-amber-500'
                        : 'text-[#101828] group-hover:bg-[#EAECF0]/70'
                    }`}
                  >
                    <Bookmark
                      className={`w-6 h-6 ${activeReel.savedByMe ? 'fill-current' : ''}`}
                    />
                  </span>
                  <span className="text-[11px] font-semibold text-[#344054]">
                    {activeReel.savedByMe ? 'Tersimpan' : 'Simpan'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleShareActive()}
                  className="flex flex-col items-center gap-1 cursor-pointer group"
                  aria-label="Bagikan"
                >
                  <span className="w-10 h-10 rounded-full text-[#101828] group-hover:bg-[#EAECF0]/70 flex items-center justify-center transition-transform group-hover:scale-110">
                    <Send className="w-6 h-6" />
                  </span>
                  <span className="text-[11px] font-semibold text-[#344054]">Bagikan</span>
                </button>

                {canDeleteActive && (
                  <button
                    type="button"
                    onClick={() => setDeleteConfirmReel(activeReel)}
                    className="flex flex-col items-center gap-1 cursor-pointer group"
                    title="Hapus Reels"
                    aria-label="Hapus Reels"
                  >
                    <span className="w-10 h-10 rounded-full text-[#667085] group-hover:text-rose-600 group-hover:bg-rose-50 flex items-center justify-center transition-all group-hover:scale-110">
                      <Trash2 className="w-5 h-5" />
                    </span>
                    <span className="text-[11px] font-semibold text-[#667085] group-hover:text-rose-600">
                      Hapus
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={activeIndex >= reels.length - 1}
                  onClick={() => setActiveIndex((i) => Math.min(reels.length - 1, i + 1))}
                  className="lg:hidden w-9 h-9 rounded-full hover:bg-[#EAECF0]/80 text-[#344054] disabled:opacity-30 flex items-center justify-center transition-colors cursor-pointer"
                  title="Reels berikutnya"
                  aria-label="Reels berikutnya"
                >
                  <ChevronDown className="w-5 h-5" />
                </button>
              </div>
              </div>

              <div
                className={`hidden lg:block min-w-0 transition-[flex-grow] duration-300 ease-out ${
                  !commentsOpen ? 'flex-1' : 'flex-[0_0_0px]'
                }`}
              />

              {/* Tablet Creator + Caption below video when comments closed (mobile uses overlay inside video) */}
              {!commentsOpen && (
                <div className="hidden md:block lg:hidden w-full max-w-[380px] px-1 pt-1 space-y-1.5">
                  <div className="flex items-center gap-2 min-w-0">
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
                        className="w-8 h-8 rounded-full object-cover ring-1 ring-[#EAECF0] shrink-0"
                      />
                      <span className="text-[13px] font-semibold text-[#101828] leading-tight flex items-center gap-1 truncate group-hover:underline">
                        <span className="truncate">{activeReel.authorName}</span>
                        <VerifiedAuthorBadge verified={activeReel.authorVerified} size="sm" tooltipAlign="left" />
                      </span>
                    </button>

                    {currentUser?.id !== activeReel.authorId && (
                      <button
                        type="button"
                        onClick={() => handleToggleFollow(activeReel)}
                        className={`text-[13px] font-semibold cursor-pointer transition-colors shrink-0 ${
                          activeReel.isFollowing
                            ? 'text-[#667085] hover:text-[#101828]'
                            : 'text-[var(--brand-accent)] hover:opacity-80'
                        }`}
                      >
                        {activeReel.isFollowing ? 'Mengikuti' : 'Ikuti'}
                      </button>
                    )}
                  </div>
                  {renderReelCaptionAndTags(activeReel)}
                </div>
              )}
            </div>

            {/* Desktop Up/Down Scroll Buttons (slide left smoothly alongside comments drawer when open) */}
            <div className="hidden lg:flex flex-col justify-center gap-2.5 shrink-0 z-20 lg:ml-2">
              <button
                type="button"
                disabled={activeIndex <= 0}
                onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
                className="w-10 h-10 rounded-full border border-[#101828] bg-[#101828]/85 hover:bg-[#101828] text-white disabled:bg-[#E4E7EC] disabled:text-[#667085] disabled:border-[#D0D5DD] disabled:opacity-85 disabled:shadow-none disabled:cursor-not-allowed flex items-center justify-center shadow-md transition-colors cursor-pointer"
                title="Reels sebelumnya"
                aria-label="Reels sebelumnya"
              >
                <ChevronUp className="w-5 h-5" />
              </button>
              <button
                type="button"
                disabled={activeIndex >= reels.length - 1}
                onClick={() => setActiveIndex((i) => Math.min(reels.length - 1, i + 1))}
                className="w-10 h-10 rounded-full border border-[#101828] bg-[#101828]/85 hover:bg-[#101828] text-white disabled:bg-[#E4E7EC] disabled:text-[#667085] disabled:border-[#D0D5DD] disabled:opacity-85 disabled:shadow-none disabled:cursor-not-allowed flex items-center justify-center shadow-md transition-colors cursor-pointer"
                title="Reels berikutnya"
                aria-label="Reels berikutnya"
              >
                <ChevronDown className="w-5 h-5" />
              </button>
            </div>

            {/* Mobile/Tablet Backdrop when comments open */}
            {commentsOpen && (
              <div
                onClick={() => setCommentsOpen(false)}
                className="lg:hidden fixed inset-0 z-40 bg-black/50 backdrop-blur-[1px]"
              />
            )}

            {/* Right Column on Desktop / Slide-up Bottom Sheet on Mobile */}
            <aside
              aria-hidden={!commentsOpen}
              className={`shrink-0 bg-white text-[#101828] shadow-xl lg:shadow-xs overflow-hidden transition-[width,margin,opacity,transform] duration-300 ease-out fixed inset-x-0 bottom-0 z-50 h-[72dvh] rounded-t-3xl border-t border-x lg:border lg:static lg:inset-auto lg:z-auto lg:rounded-2xl ${
                commentsOpen
                  ? 'translate-y-0 opacity-100 pointer-events-auto border-[#EAECF0] lg:w-[360px] xl:w-[390px] lg:ml-4 xl:ml-5 lg:max-h-[760px] lg:h-[calc(100vh-2.5rem)] lg:translate-x-0'
                  : 'translate-y-full opacity-0 pointer-events-none border-transparent lg:translate-y-0 lg:w-0 lg:ml-0 lg:max-h-[760px] lg:h-[calc(100vh-2.5rem)] lg:translate-x-4'
              }`}
            >
              <div className="w-full lg:w-[360px] xl:w-[390px] h-full flex flex-col">
                <div className="px-4 py-3 border-b border-[#EAECF0] flex items-center justify-between gap-2 bg-[#F9FAFB]">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-[#101828]">
                      Komentar
                    </h3>
                    <span className="text-xs font-semibold text-[#667085]">
                      {activeReel.commentsCount}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCommentsOpen(false)}
                    aria-label="Tutup komentar"
                    className="w-7 h-7 rounded-full bg-[#EAECF0]/80 hover:bg-[#D0D5DD] text-[#344054] flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Creator + Caption Header */}
                <div className="px-4 py-3 border-b border-[#EAECF0] space-y-1.5 bg-white">
                  <div className="flex items-center justify-between gap-2">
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
                        className="w-7 h-7 rounded-full object-cover border border-[#EAECF0] shrink-0"
                      />
                      <span className="text-xs font-semibold text-[#101828] flex items-center gap-1 truncate group-hover:underline">
                        <span className="truncate">{activeReel.authorName}</span>
                        <VerifiedAuthorBadge verified={activeReel.authorVerified} size="sm" tooltipAlign="left" />
                      </span>
                    </button>
                    <span className="text-[11px] font-medium text-[#667085] shrink-0">
                      {activeReel.category}
                    </span>
                  </div>
                  {renderReelCaptionAndTags(activeReel, true)}
                  {activeReel.articleSlug && (
                    <button
                      type="button"
                      onClick={() => onNavigate(`/${activeReel.articleSlug}/`)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--brand-accent)] hover:underline cursor-pointer"
                    >
                      <span>Baca Artikel Terkait</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  )}
                </div>

                <>
                  <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
                    {commentsLoading ? (
                      <p className="text-xs text-[#667085]">Memuat komentar...</p>
                    ) : comments.length === 0 ? (
                      <p className="text-xs text-[#667085] text-center py-8">
                        Belum ada komentar. Jadilah yang pertama!
                      </p>
                    ) : (
                      comments
                        .filter((c) => !c.parentId)
                        .map((c) => {
                          const replies = comments.filter((r) => r.parentId === c.id);
                          const renderCommentItem = (item: ReelComment, isReply = false) => {
                            const canDel =
                              !!currentUser &&
                              (item.userId === currentUser.id || isAdminRole(currentUser.role));
                            return (
                              <div key={item.id} className="flex items-start gap-2.5 text-xs">
                                <img
                                  src={
                                    item.userAvatar ||
                                    'https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=200&auto=format&fit=crop'
                                  }
                                  alt={item.userName}
                                  className={`${
                                    isReply ? 'w-6 h-6' : 'w-7 h-7'
                                  } rounded-full object-cover shrink-0 border border-[#EAECF0]`}
                                />
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-semibold text-[#101828] flex items-center gap-1 truncate">
                                      <span className="truncate">{item.userName}</span>
                                      <VerifiedAuthorBadge verified={item.userVerified} size="sm" />
                                    </span>
                                    {canDel && (
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteComment(item.id)}
                                        className="text-[#98A2B3] hover:text-rose-600 cursor-pointer shrink-0"
                                        title="Hapus komentar"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                      </button>
                                    )}
                                  </div>
                                  <p className="text-[#344054] mt-0.5 break-words">{item.content}</p>
                                  <div className="flex items-center gap-3 mt-1.5 text-[11px] text-[#667085]">
                                    <button
                                      type="button"
                                      onClick={() => handleToggleCommentLike(item.id)}
                                      className={`inline-flex items-center gap-1 cursor-pointer transition-colors ${
                                        item.likedByMe
                                          ? 'text-rose-600 font-semibold'
                                          : 'hover:text-[#101828]'
                                      }`}
                                    >
                                      <Heart
                                        className={`w-3 h-3 ${item.likedByMe ? 'fill-current' : ''}`}
                                      />
                                      <span className="tabular-nums">{item.likes || 0}</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (!authToken || !currentUser) {
                                          onRequireLogin();
                                          return;
                                        }
                                        setReplyToComment({
                                          id: item.parentId || item.id,
                                          userName: item.userName,
                                        });
                                        setTimeout(() => commentInputRef.current?.focus(), 50);
                                      }}
                                      className="font-semibold hover:text-[#101828] cursor-pointer"
                                    >
                                      Balas
                                    </button>
                                  </div>
                                </div>
                              </div>
                            );
                          };

                          return (
                            <div key={c.id} className="space-y-2.5">
                              {renderCommentItem(c, false)}
                              {replies.length > 0 && (
                                <div className="pl-8 space-y-2.5 border-l border-[#EAECF0] ml-3.5">
                                  {replies.map((reply) => renderCommentItem(reply, true))}
                                </div>
                              )}
                            </div>
                          );
                        })
                    )}
                  </div>
                  {currentUser ? (
                    <form
                      onSubmit={handleSendComment}
                      className="p-3 border-t border-[#EAECF0] bg-[#F9FAFB] space-y-2"
                    >
                      {replyToComment && (
                        <div className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-lg bg-[#EAECF0]/70 text-[11px] text-[#344054]">
                          <span className="truncate">
                            Membalas <span className="font-semibold">@{replyToComment.userName}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => setReplyToComment(null)}
                            className="text-[#667085] hover:text-[#101828] cursor-pointer"
                            aria-label="Batal balas"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                      <div className="flex items-center gap-2">
                        <input
                          ref={commentInputRef}
                          type="text"
                          value={commentInput}
                          onChange={(e) => setCommentInput(e.target.value)}
                          placeholder={
                            replyToComment
                              ? `Balas @${replyToComment.userName}...`
                              : 'Tulis komentar...'
                          }
                          className="flex-1 min-h-[38px] px-3 py-1.5 rounded-xl bg-white border border-[#D0D5DD] text-xs text-[#101828] placeholder:text-[#98A2B3] outline-none focus:border-[var(--brand-accent)]"
                        />
                        <button
                          type="submit"
                          disabled={commentSending || !commentInput.trim()}
                          className="min-w-[38px] min-h-[38px] rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] disabled:opacity-40 flex items-center justify-center cursor-pointer"
                          aria-label="Kirim komentar"
                        >
                          <Send className="w-4 h-4 text-white" />
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="p-3 border-t border-[#EAECF0] bg-[#F9FAFB]">
                      <button
                        type="button"
                        onClick={onRequireLogin}
                        className="w-full min-h-[42px] rounded-full bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-bold inline-flex items-center justify-center gap-2 shadow-xs cursor-pointer transition-colors"
                      >
                        <MessageCircle className="w-4 h-4" />
                        <span>Masuk untuk berkomentar</span>
                      </button>
                    </div>
                  )}
                </>
              </div>
            </aside>
          </>
        )}
      </main>

      {/* Mobile Bottom Navigation Bar (ala IG Reels) */}
      <nav
        aria-label="Navigasi bawah Reels"
        className="md:hidden h-14 shrink-0 bg-black border-t border-white/10 px-4 flex items-center justify-around text-white z-30"
      >
        <button
          type="button"
          onClick={onBack}
          className="p-2 text-white/80 hover:text-white cursor-pointer"
          aria-label="Beranda"
        >
          <Home className="w-6 h-6" />
        </button>

        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          className="p-2 text-white/80 hover:text-white cursor-pointer"
          aria-label="Cari Reels"
        >
          <Search className="w-6 h-6" />
        </button>

        <button
          type="button"
          onClick={openCreateModal}
          className="p-1.5 text-white cursor-pointer"
          aria-label="Buat Reels"
        >
          <span className="w-6 h-6 rounded-md border-[1.75px] border-white flex items-center justify-center">
            <Plus className="w-4 h-4" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setSearchOpen(false);
            setCommentsOpen(false);
          }}
          className="p-2 text-white cursor-pointer"
          aria-label="Reels"
        >
          <Clapperboard className="w-6 h-6" />
        </button>

        {currentUser ? (
          <button
            type="button"
            onClick={() => onNavigate('/profile')}
            className="p-1.5 cursor-pointer"
            aria-label="Profil Saya"
          >
            <img
              src={
                currentUser.avatar ||
                'https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=200&auto=format&fit=crop'
              }
              alt={currentUser.name}
              className="w-6 h-6 rounded-full object-cover ring-1 ring-white/70"
            />
          </button>
        ) : (
          <button
            type="button"
            onClick={onRequireLogin}
            className="p-2 text-white/80 hover:text-white cursor-pointer"
            aria-label="Masuk"
          >
            <UserIcon className="w-6 h-6" />
          </button>
        )}
      </nav>

      {/* Mobile Search Modal */}
      {searchOpen && (
        <div className="md:hidden fixed inset-0 z-50 bg-white text-[#101828] flex flex-col">
          <div className="px-4 py-3 border-b border-[#EAECF0] flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#667085] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari caption, #tagar, kreator..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#D0D5DD] text-sm text-[#101828] outline-none focus:border-[var(--brand-accent)]"
              />
            </div>
            <button
              type="button"
              onClick={() => setSearchOpen(false)}
              className="px-3 py-2 rounded-xl text-xs font-semibold text-[#344054] hover:bg-[#F2F4F7] cursor-pointer"
            >
              Tutup
            </button>
          </div>

          <div className="px-4 py-2.5 border-b border-[#F2F4F7] flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`px-3 py-1 rounded-full text-xs font-semibold cursor-pointer ${
                selectedCategory === 'all'
                  ? 'bg-[var(--brand-accent)] text-white'
                  : 'bg-[#F2F4F7] text-[#344054]'
              }`}
            >
              Semua
            </button>
            {categoryNames.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1 rounded-full text-xs font-medium cursor-pointer ${
                  selectedCategory === cat
                    ? 'bg-[var(--brand-accent)] text-white'
                    : 'bg-[#F2F4F7] text-[#344054]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-[#F2F4F7] px-4">
            {searchResults.length === 0 ? (
              <p className="text-xs text-[#667085] py-10 text-center">Reels tidak ditemukan.</p>
            ) : (
              searchResults.map((r) => {
                const idx = reels.findIndex((item) => item.id === r.id);
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      if (idx >= 0) setActiveIndex(idx);
                      setSearchOpen(false);
                    }}
                    className="w-full py-3 text-left flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#101828] truncate">
                        {r.caption || r.title}
                      </div>
                      <div className="text-xs text-[#667085] truncate">
                        {r.authorName} • {r.category}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}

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

            <form onSubmit={handleCreateReel} noValidate className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#344054] mb-1">
                  Video (YouTube Shorts, TikTok, Drive, MP4){' '}
                  {videoPolicy.folderEnabled ? `atau Folder (maks. ${videoPolicy.maxSizeMB} MB)` : ''}
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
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

              <div>
                <label className="block text-xs font-semibold text-[#344054] mb-1">
                  Caption
                </label>
                <textarea
                  rows={3}
                  value={formCaption}
                  onChange={(e) => setFormCaption(e.target.value)}
                  placeholder="Tulis caption untuk video ini... (bisa langsung pakai #tagar)"
                  className="w-full px-3 py-2 text-xs border border-[#D0D5DD] rounded-xl outline-none focus:border-[var(--brand-accent)] resize-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#344054] mb-1">
                  Tagar (Opsional)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={formHashtagInput}
                    onChange={(e) => setFormHashtagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ',' || e.key === ' ') {
                        if (formHashtagInput.trim()) {
                          e.preventDefault();
                          addFormToken(formHashtagInput, 'hashtag');
                        }
                      }
                    }}
                    placeholder="Ketik tagar lalu Enter, misal: #tutorial"
                    className="flex-1 min-w-0 min-h-[38px] px-3 py-1.5 text-xs border border-[#D0D5DD] rounded-xl outline-none focus:border-[var(--brand-accent)]"
                  />
                  <button
                    type="button"
                    onClick={() => addFormToken(formHashtagInput, 'hashtag')}
                    className="min-h-[38px] px-3 rounded-xl border border-[#D0D5DD] bg-[#F9FAFB] hover:bg-white text-xs font-semibold text-[#344054] cursor-pointer shrink-0"
                  >
                    + #Tagar
                  </button>
                </div>
                {formHashtags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {formHashtags.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--brand-accent)]/10 text-[var(--brand-accent)] text-[11px] font-semibold"
                      >
                        <span>{tag}</span>
                        <button
                          type="button"
                          onClick={() => setFormHashtags((prev) => prev.filter((t) => t !== tag))}
                          className="hover:opacity-70 cursor-pointer"
                          aria-label={`Hapus ${tag}`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#344054] mb-1">
                  Tag (Opsional)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={formTagInput}
                    onChange={(e) => setFormTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ',') {
                        if (formTagInput.trim()) {
                          e.preventDefault();
                          addFormToken(formTagInput, 'tag');
                        }
                      }
                    }}
                    placeholder="Tandai akun atau topik, misal: @admin"
                    className="flex-1 min-w-0 min-h-[38px] px-3 py-1.5 text-xs border border-[#D0D5DD] rounded-xl outline-none focus:border-[var(--brand-accent)]"
                  />
                  <button
                    type="button"
                    onClick={() => addFormToken(formTagInput, 'tag')}
                    className="min-h-[38px] px-3 rounded-xl border border-[#D0D5DD] bg-[#F9FAFB] hover:bg-white text-xs font-semibold text-[#344054] cursor-pointer shrink-0"
                  >
                    + @Tag
                  </button>
                </div>
                {formTags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {formTags.map((t) => (
                      <span
                        key={t}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#F2F4F7] text-[#344054] text-[11px] font-semibold"
                      >
                        <span>{t}</span>
                        <button
                          type="button"
                          onClick={() => setFormTags((prev) => prev.filter((item) => item !== t))}
                          className="hover:text-[#101828] cursor-pointer"
                          aria-label={`Hapus ${t}`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#344054] mb-1">
                    Kategori
                  </label>
                  <CustomSelect
                    value={formCategory}
                    onChange={setFormCategory}
                    ariaLabel="Kategori"
                    className="w-full min-h-[40px] px-3 py-2 text-xs border border-[#D0D5DD] rounded-xl bg-white outline-none"
                    options={[
                      { value: 'Umum', label: 'Umum' },
                      ...categoryNames.map((c) => ({ value: c, label: c })),
                    ]}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#344054] mb-1">
                    Tautan Artikel (Opsional)
                  </label>
                  <CustomSelect
                    value={formArticleSlug}
                    onChange={setFormArticleSlug}
                    ariaLabel="Tautan Artikel"
                    searchable
                    className="w-full min-h-[40px] px-3 py-2 text-xs border border-[#D0D5DD] rounded-xl bg-white outline-none"
                    options={[
                      { value: '', label: '-- Tidak ada --' },
                      ...articles.slice(0, 30).map((a) => ({ value: a.slug, label: a.title })),
                    ]}
                  />
                </div>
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
      {/* Delete Reel Confirmation Modal */}
      {deleteConfirmReel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl bg-white text-[#101828] border border-[#EAECF0] shadow-2xl p-5 space-y-4">
            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-[#101828]">Hapus Reels ini?</h3>
              <p className="text-xs text-[#667085] leading-relaxed">
                Reels yang dihapus tidak dapat dikembalikan beserta seluruh suka dan komentarnya.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#EAECF0]">
              <button
                type="button"
                disabled={deletingReel}
                onClick={() => setDeleteConfirmReel(null)}
                className="min-h-[38px] px-4 py-2 rounded-xl border border-[#D0D5DD] text-xs font-semibold text-[#344054] hover:bg-[#F9FAFB] cursor-pointer disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deletingReel}
                onClick={() => void handleDeleteReel(deleteConfirmReel)}
                className="min-h-[38px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {deletingReel ? 'Menghapus...' : 'Ya, Hapus'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
