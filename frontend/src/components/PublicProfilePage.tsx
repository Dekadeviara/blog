import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Calendar,
  Check,
  Edit3,
  ExternalLink,
  Eye,
  Heart,
  Link2,
  Lock,
  MapPin,
  Share2,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  X,
  Clapperboard,
  Play,
} from 'lucide-react';
import type {
  Article,
  FollowUserSummary,
  PublicProfileData,
  Reel,
  User,
  UserRole,
} from '../types';
import { isAdminRole, ROLE_LABELS } from '../types';
import { VerifiedAuthorBadge } from './VerifiedAuthorBadge';

const publicProfileCache = new Map<
  string,
  { profile: PublicProfileData | null; articles: Article[]; cachedAt: number }
>();
import { uploadImageAsWebP } from '../utils/imageUpload';
import { sanitizeExternalLinkURL, sanitizeImageURL } from '../utils/authSession';

interface PublicProfilePageProps {
  identifier: string;
  currentUser: User | null;
  authToken: string;
  onBack: () => void;
  onSelectArticle: (slug: string) => void;
  onSelectReel?: (reelId: string) => void;
  onSelectProfile: (identifier: string) => void;
  onRequireLogin: () => void;
  onProfileUpdated?: (updated: User) => void;
}

export const PublicProfilePage: React.FC<PublicProfilePageProps> = ({
  identifier,
  currentUser,
  authToken,
  onBack,
  onSelectArticle,
  onSelectReel,
  onSelectProfile,
  onRequireLogin,
  onProfileUpdated,
}) => {
  const [profile, setProfile] = useState<PublicProfileData | null>(null);
  const [articles, setArticles] = useState<Article[]>([]);
  const [reels, setReels] = useState<Reel[]>([]);
  const [savedReels, setSavedReels] = useState<Reel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [activeTab, setActiveTab] = useState<'articles' | 'reels' | 'saved-reels' | 'followers' | 'following' | 'about'>('articles');
  const [articleSort, setArticleSort] = useState<'latest' | 'popular'>('latest');
  const [followersList, setFollowersList] = useState<FollowUserSummary[]>([]);
  const [followingList, setFollowingList] = useState<FollowUserSummary[]>([]);
  const [listLoading, setListLoading] = useState(false);

  const [followBusy, setFollowBusy] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);
  const [deleteConfirmReel, setDeleteConfirmReel] = useState<Reel | null>(null);
  const [deletingReel, setDeletingReel] = useState(false);

  // Edit Profile Modal state
  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editLocation, setEditLocation] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editWebsite, setEditWebsite] = useState('');
  const [editAvatar, setEditAvatar] = useState('');
  const [editCoverImage, setEditCoverImage] = useState('');
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [coverUploading, setCoverUploading] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setError('');
    setActiveTab('articles');

    const cacheKey = `${identifier}|${currentUser?.id || 'guest'}`;
    const cached = publicProfileCache.get(cacheKey);
    if (cached && Date.now() - cached.cachedAt < 2 * 60 * 1000) {
      setProfile(cached.profile);
      setArticles(cached.articles);
      setLoading(false);
      return;
    }

    setLoading(true);
    const headers: Record<string, string> = {};
    if (authToken) headers.Authorization = `Bearer ${authToken}`;

    fetch(`/api/profiles/${encodeURIComponent(identifier)}`, { headers })
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(json.error || 'Profil tidak ditemukan');
        }
        return json;
      })
      .then((data) => {
        if (cancelled) return;
        const nextProfile = data.profile || null;
        const nextArticles = Array.isArray(data.articles) ? data.articles : [];
        publicProfileCache.set(cacheKey, {
          profile: nextProfile,
          articles: nextArticles,
          cachedAt: Date.now(),
        });
        setProfile(nextProfile);
        setArticles(nextArticles);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Gagal memuat profil');
        setProfile(null);
        setArticles([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [identifier, authToken, currentUser?.id]);

  useEffect(() => {
    if (!profile?.id) {
      setReels([]);
      setSavedReels([]);
      return;
    }
    let cancelled = false;
    const headers: Record<string, string> = {};
    if (authToken) headers.Authorization = `Bearer ${authToken}`;
    fetch(`/api/reels?authorId=${encodeURIComponent(profile.id)}`, { headers })
      .then((r) => (r.ok ? r.json() : { data: [] }))
      .then((json) => {
        if (!cancelled) {
          setReels(Array.isArray(json.data) ? json.data : []);
        }
      })
      .catch(() => {
        if (!cancelled) setReels([]);
      });

    if (profile.isSelf && authToken) {
      fetch('/api/reels/saved', {
        headers: { Authorization: `Bearer ${authToken}` },
      })
        .then((r) => (r.ok ? r.json() : { data: [] }))
        .then((json) => {
          if (!cancelled) {
            setSavedReels(Array.isArray(json.data) ? json.data : []);
          }
        })
        .catch(() => {
          if (!cancelled) setSavedReels([]);
        });
    } else {
      setSavedReels([]);
    }
    return () => {
      cancelled = true;
    };
  }, [profile?.id, profile?.isSelf, authToken]);

  useEffect(() => {
    if (!profile?.id || !profile.followable) return;
    if (activeTab !== 'followers' && activeTab !== 'following') return;

    let cancelled = false;
    setListLoading(true);
    const headers: Record<string, string> = {};
    if (authToken) headers.Authorization = `Bearer ${authToken}`;
    const endpoint =
      activeTab === 'followers'
        ? `/api/users/${encodeURIComponent(profile.id)}/followers`
        : `/api/users/${encodeURIComponent(profile.id)}/following`;

    fetch(endpoint, { headers })
      .then((r) => (r.ok ? r.json() : []))
      .then((items) => {
        if (cancelled) return;
        const arr = Array.isArray(items) ? items : [];
        if (activeTab === 'followers') setFollowersList(arr);
        else setFollowingList(arr);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setListLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeTab, profile?.id, profile?.followable, authToken]);

  const handleToggleFollow = async () => {
    if (!profile || !profile.followable) return;
    if (!authToken || !currentUser) {
      onRequireLogin();
      return;
    }
    setFollowBusy(true);
    try {
      const method = profile.isFollowing ? 'DELETE' : 'POST';
      const res = await fetch(`/api/users/${encodeURIComponent(profile.id)}/follow`, {
        method,
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Gagal memperbarui status ikuti');
      setProfile((prev) => {
        const next = prev
          ? {
              ...prev,
              isFollowing: Boolean(json.isFollowing),
              followersCount:
                typeof json.followersCount === 'number' ? json.followersCount : prev.followersCount,
            }
          : prev;
        if (next) {
          const cacheKey = `${identifier}|${currentUser?.id || 'guest'}`;
          const existing = publicProfileCache.get(cacheKey);
          if (existing) {
            publicProfileCache.set(cacheKey, { ...existing, profile: next });
          }
        }
        return next;
      });
    } catch {
      // keep existing state on error
    } finally {
      setFollowBusy(false);
    }
  };

  const handleToggleListFollow = async (target: FollowUserSummary) => {
    if (!authToken || !currentUser) {
      onRequireLogin();
      return;
    }
    const method = target.isFollowing ? 'DELETE' : 'POST';
    const res = await fetch(`/api/users/${encodeURIComponent(target.id)}/follow`, {
      method,
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (!res.ok) return;
    const json = await res.json().catch(() => ({}));
    const nextState = Boolean(json.isFollowing);
    const updateArr = (list: FollowUserSummary[]) =>
      list.map((u) => (u.id === target.id ? { ...u, isFollowing: nextState } : u));
    setFollowersList(updateArr);
    setFollowingList(updateArr);
  };

  const openEditModal = () => {
    if (!profile) return;
    setEditName(profile.name || '');
    setEditUsername(profile.username || '');
    setEditLocation(profile.location || '');
    setEditBio(profile.bio || '');
    setEditWebsite(profile.website || '');
    setEditAvatar(profile.avatar || '');
    setEditCoverImage(profile.coverImage || '');
    setEditError('');
    setEditOpen(true);
  };

  const handleAvatarFile = async (file: File) => {
    setAvatarUploading(true);
    setEditError('');
    try {
      const uploaded = await uploadImageAsWebP(file, {
        authToken,
        maxWidth: 512,
        maxHeight: 512,
        quality: 0.85,
      });
      setEditAvatar(uploaded.url);
    } catch (err: unknown) {
      setEditError(err instanceof Error ? err.message : 'Gagal mengunggah avatar');
    } finally {
      setAvatarUploading(false);
    }
  };

  const handleCoverFile = async (file: File) => {
    setCoverUploading(true);
    setEditError('');
    try {
      const uploaded = await uploadImageAsWebP(file, {
        authToken,
        maxWidth: 1600,
        maxHeight: 600,
        quality: 0.85,
      });
      setEditCoverImage(uploaded.url);
    } catch (err: unknown) {
      setEditError(err instanceof Error ? err.message : 'Gagal mengunggah sampul');
    } finally {
      setCoverUploading(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) return;
    setEditSaving(true);
    setEditError('');
    try {
      const res = await fetch('/api/auth/profile', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          name: editName.trim(),
          username: editUsername.trim(),
          location: editLocation.trim(),
          bio: editBio.trim(),
          website: editWebsite.trim(),
          avatar: editAvatar.trim(),
          coverImage: editCoverImage.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan profil');
      const updatedUser: User = json.data || json.user;
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              name: updatedUser.name,
              username: updatedUser.username || prev.username,
              location: updatedUser.location || '',
              bio: updatedUser.bio || '',
              website: updatedUser.website || '',
              avatar: updatedUser.avatar || prev.avatar,
              coverImage: updatedUser.coverImage || '',
            }
          : prev
      );
      if (onProfileUpdated) onProfileUpdated(updatedUser);
      setEditOpen(false);
    } catch (err: unknown) {
      setEditError(err instanceof Error ? err.message : 'Gagal menyimpan profil');
    } finally {
      setEditSaving(false);
    }
  };

  const handleShareProfile = () => {
    const shareUrl = `${window.location.origin}/u/${encodeURIComponent(
      profile?.username || profile?.id || identifier
    )}`;
    if (navigator.clipboard) {
      void navigator.clipboard.writeText(shareUrl);
      setCopiedShare(true);
      window.setTimeout(() => setCopiedShare(false), 2000);
    }
  };

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="rounded-3xl bg-white border border-[#EAECF0] overflow-hidden animate-pulse">
          <div className="h-36 sm:h-48 bg-slate-100" />
          <div className="p-6 sm:p-8 flex flex-col sm:flex-row gap-5">
            <div className="w-24 h-24 sm:w-36 sm:h-36 rounded-full bg-slate-200 -mt-12 sm:-mt-16 border-4 border-white shrink-0" />
            <div className="space-y-3 flex-1">
              <div className="h-6 w-48 bg-slate-200 rounded" />
              <div className="h-4 w-64 bg-slate-100 rounded" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-16 text-center space-y-4">
        <h2 className="text-2xl font-bold text-[#101828]">Profil Tidak Ditemukan</h2>
        <p className="text-sm text-[#667085]">{error || 'Akun ini tidak tersedia atau belum terdaftar.'}</p>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#101828] text-white text-sm font-semibold cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Kembali ke Beranda
        </button>
      </div>
    );
  }

  const roleLabel = ROLE_LABELS[profile.role as UserRole] || 'Kontributor';
  const avatarSrc =
    profile.avatar ||
    `https://ui-avatars.com/api/?name=${encodeURIComponent(profile.name)}&background=0044ff&color=fff&size=240`;

  const sortedArticles = [...articles].sort((a, b) => {
    if (articleSort === 'popular') {
      return (b.views || 0) + (b.likes || 0) * 5 - ((a.views || 0) + (a.likes || 0) * 5);
    }
    return new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();
  });

  const safeCoverURL = sanitizeImageURL(profile.coverImage);
  const safeWebsiteURL = sanitizeExternalLinkURL(profile.website);

  return (
    <div className="bg-white min-h-screen pt-4 sm:pt-6 pb-16">
      {/* Main Container (Sampul & Konten sejajar dengan border rapi) */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Top Soft Ambient / Custom Cover Banner */}
        <div
          style={safeCoverURL ? { backgroundImage: `url("${encodeURI(safeCoverURL)}")` } : undefined}
          className={`relative z-0 h-32 sm:h-48 w-full rounded-2xl sm:rounded-3xl border border-[#EAECF0] overflow-hidden bg-cover bg-center ${
            safeCoverURL
              ? ''
              : 'bg-gradient-to-r from-[#EEF4FF] via-[#E8EEFF] to-[#F5F7FA]'
          }`}
        >
          {!profile.coverImage && (
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_25%_35%,rgba(0,68,255,0.14),transparent_48%),radial-gradient(circle_at_80%_60%,rgba(20,8,63,0.08),transparent_45%)]" />
          )}
          {profile.coverImage && (
            <div className="absolute inset-0 bg-gradient-to-b from-black/20 via-transparent to-black/15" />
          )}

          <div className="relative z-10 px-4 sm:px-6 pt-4 flex items-center justify-between">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/90 hover:bg-white backdrop-blur-xs text-xs font-semibold text-[#101828] shadow-xs cursor-pointer transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Kembali
            </button>

            {profile.isSelf && (
              <button
                type="button"
                onClick={openEditModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/90 hover:bg-white backdrop-blur-xs text-xs font-semibold text-[#101828] shadow-xs cursor-pointer transition-colors"
              >
                <Edit3 className="w-3.5 h-3.5" />
                Ubah Sampul
              </button>
            )}
          </div>
        </div>

        {/* Profile Identity Row (Portfolia Airy Style, Avatar z-20 di depan sampul, Nama di area putih) */}
        <div className="relative z-20 flex flex-col lg:flex-row lg:items-end justify-between gap-6 px-2 sm:px-6 pb-8">
          {/* Left: Squircle Avatar + Name + Bio + Action Buttons */}
          <div className="flex flex-col sm:flex-row sm:items-start gap-4 sm:gap-6">
            <img
              src={avatarSrc}
              alt={profile.name}
              className="-mt-12 sm:-mt-16 w-24 h-24 sm:w-36 sm:h-36 rounded-full object-cover ring-4 ring-white bg-white shadow-md shrink-0 relative z-20"
            />

            <div className="space-y-2.5 sm:pt-4">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl sm:text-[28px] font-extrabold text-[#101828] tracking-tight leading-none inline-flex items-center gap-1">
                  <span>{profile.name}</span>
                  <VerifiedAuthorBadge verified={profile.verified} size="md" tooltipAlign="left" />
                </h1>
                <span className="px-2.5 py-0.5 rounded-md text-[11px] font-bold uppercase tracking-wider bg-[#EEF2FF] text-[#4F46E5]">
                  {roleLabel}
                </span>
              </div>

              <div className="text-sm text-[#475467] leading-relaxed max-w-md space-y-0.5">
                {profile.bio ? (
                  <p className="line-clamp-2">{profile.bio}</p>
                ) : (
                  <p className="text-[#667085]">@{profile.username}</p>
                )}
                {profile.location && (
                  <p className="inline-flex items-center gap-1 text-xs text-[#667085]">
                    <MapPin className="w-3.5 h-3.5 text-[#4F46E5]" />
                    Berbasis di {profile.location}
                  </p>
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                {profile.isSelf ? (
                  <button
                    type="button"
                    onClick={openEditModal}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#101828] hover:bg-[#1D2939] text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Edit Profil
                  </button>
                ) : (
                  profile.followable && (
                    <button
                      type="button"
                      disabled={followBusy}
                      onClick={() => void handleToggleFollow()}
                      className={`inline-flex items-center gap-1.5 px-6 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer disabled:opacity-60 ${
                        profile.isFollowing
                          ? 'bg-[#F2F4F7] text-[#101828] hover:bg-rose-50 hover:text-rose-700 border border-[#EAECF0]'
                          : 'bg-[#101828] hover:bg-[#1D2939] text-white'
                      }`}
                    >
                      {profile.isFollowing ? (
                        <>
                          <UserCheck className="w-4 h-4" />
                          Mengikuti
                        </>
                      ) : (
                        <>
                          <UserPlus className="w-4 h-4" />
                          Ikuti
                        </>
                      )}
                    </button>
                  )
                )}

                {safeWebsiteURL ? (
                  <a
                    href={safeWebsiteURL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs sm:text-sm font-semibold text-[#101828] transition-colors"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    Tautan
                    <ExternalLink className="w-3 h-3 text-[#667085]" />
                  </a>
                ) : null}

                <button
                  type="button"
                  onClick={handleShareProfile}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs sm:text-sm font-semibold text-[#101828] transition-colors cursor-pointer"
                >
                  {copiedShare ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      Disalin
                    </>
                  ) : (
                    <>
                      <Share2 className="w-3.5 h-3.5" />
                      Bagikan
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Right: Clean Big Stats */}
          <div className="grid grid-cols-3 gap-6 sm:gap-10 pt-4 lg:pt-0 border-t lg:border-t-0 border-[#F2F4F7] lg:pb-2">
            <button
              type="button"
              onClick={() => profile.followable && setActiveTab('followers')}
              className="text-left group cursor-pointer"
            >
              <div className="text-xs font-medium text-[#667085] group-hover:text-[#101828]">
                Pengikut
              </div>
              <div className="text-xl sm:text-2xl font-extrabold text-[#101828] tracking-tight mt-0.5">
                {profile.followersCount.toLocaleString('id-ID')}
              </div>
            </button>

            <button
              type="button"
              onClick={() => profile.followable && setActiveTab('following')}
              className="text-left group cursor-pointer"
            >
              <div className="text-xs font-medium text-[#667085] group-hover:text-[#101828]">
                Mengikuti
              </div>
              <div className="text-xl sm:text-2xl font-extrabold text-[#101828] tracking-tight mt-0.5">
                {profile.followingCount.toLocaleString('id-ID')}
              </div>
            </button>

            <div className="text-left">
              <div className="text-xs font-medium text-[#667085]">Suka</div>
              <div className="text-xl sm:text-2xl font-extrabold text-[#101828] tracking-tight mt-0.5">
                {profile.totalLikes.toLocaleString('id-ID')}
              </div>
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EAECF0] mb-7">
          <div className="flex items-center gap-6 overflow-x-auto">
            <button
              type="button"
              onClick={() => setActiveTab('articles')}
              className={`pb-3.5 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'articles'
                  ? 'border-[#101828] text-[#101828]'
                  : 'border-transparent text-[#667085] hover:text-[#101828]'
              }`}
            >
              Artikel
              <sup className="ml-1 text-[11px] font-bold text-[#667085]">{articles.length}</sup>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('reels')}
              className={`pb-3.5 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 ${
                activeTab === 'reels'
                  ? 'border-[#101828] text-[#101828]'
                  : 'border-transparent text-[#667085] hover:text-[#101828]'
              }`}
            >
              <Clapperboard className="w-3.5 h-3.5" />
              <span>Reels</span>
              <sup className="ml-0.5 text-[11px] font-bold text-[#667085]">{reels.length}</sup>
            </button>
            {profile.isSelf && (
              <button
                type="button"
                onClick={() => setActiveTab('saved-reels')}
                className={`pb-3.5 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 ${
                  activeTab === 'saved-reels'
                    ? 'border-[#101828] text-[#101828]'
                    : 'border-transparent text-[#667085] hover:text-[#101828]'
                }`}
              >
                <Bookmark className="w-3.5 h-3.5" />
                <span>Tersimpan</span>
                <sup className="ml-0.5 text-[11px] font-bold text-[#667085]">{savedReels.length}</sup>
              </button>
            )}
          </div>

          {activeTab === 'articles' && articles.length > 1 && (
            <div className="pb-2.5 flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setArticleSort('latest')}
                className={`px-3 py-1 rounded-full text-xs font-semibold cursor-pointer ${
                  articleSort === 'latest'
                    ? 'bg-[#101828] text-white'
                    : 'bg-[#F2F4F7] text-[#475467] hover:text-[#101828]'
                }`}
              >
                Terbaru
              </button>
              <button
                type="button"
                onClick={() => setArticleSort('popular')}
                className={`px-3 py-1 rounded-full text-xs font-semibold cursor-pointer ${
                  articleSort === 'popular'
                    ? 'bg-[#101828] text-white'
                    : 'bg-[#F2F4F7] text-[#475467] hover:text-[#101828]'
                }`}
              >
                Populer
              </button>
            </div>
          )}
        </div>

        {/* Tab Content: Articles (Portfolia 3-col Showcase Grid) */}
        {activeTab === 'articles' && (
          sortedArticles.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#D0D5DD] bg-[#F9FAFB] p-12 text-center space-y-2">
              <p className="text-sm font-semibold text-[#101828]">Belum ada artikel yang diterbitkan</p>
              <p className="text-xs text-[#667085]">
                Artikel yang diterbitkan oleh {profile.name} akan tampil di sini.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-8">
              {sortedArticles.map((art) => (
                <a
                  key={art.id}
                  href={`/${art.slug}/`}
                  onClick={(e) => {
                    if (!e.ctrlKey && !e.metaKey && !e.shiftKey) {
                      e.preventDefault();
                      onSelectArticle(art.slug);
                    }
                  }}
                  className="group block space-y-3 cursor-pointer"
                >
                  <div className="relative aspect-[16/10] rounded-2xl overflow-hidden bg-[#F2F4F7] border border-[#EAECF0]">
                    <img
                      src={art.coverImage}
                      alt={art.coverAlt || art.title}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                    <span className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-white/90 backdrop-blur-xs text-[11px] font-bold text-[#101828] shadow-2xs">
                      {art.category}
                    </span>
                  </div>

                  <div className="flex items-start justify-between gap-3 px-0.5">
                    <div className="min-w-0">
                      <h3 className="text-[15px] font-bold text-[#101828] group-hover:underline line-clamp-1">
                        {art.title}
                      </h3>
                      <p className="text-xs text-[#667085] mt-0.5 truncate">
                        {art.readTime} •{' '}
                        {new Date(art.publishedAt).toLocaleDateString('id-ID', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5 text-xs font-semibold text-[#475467] shrink-0 pt-0.5">
                      <span className="inline-flex items-center gap-1">
                        <Heart className="w-3.5 h-3.5 text-[#667085]" />
                        {art.likes || 0}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Eye className="w-3.5 h-3.5 text-[#667085]" />
                        {art.views || 0}
                      </span>
                    </div>
                  </div>
                </a>
              ))}
            </div>
          )
        )}

        {/* Tab Content: Reels */}
        {activeTab === 'reels' && (
          reels.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#D0D5DD] bg-[#F9FAFB] p-12 text-center space-y-2">
              <p className="text-sm font-semibold text-[#101828]">Belum ada Reels</p>
              <p className="text-xs text-[#667085]">
                Video pendek yang diterbitkan oleh {profile.name} akan tampil di sini.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
              {reels.map((reel) => {
                const canDelete =
                  !!currentUser &&
                  (reel.authorId === currentUser.id || isAdminRole(currentUser.role));
                return (
                  <div
                    key={reel.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => onSelectReel?.(reel.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectReel?.(reel.id);
                      }
                    }}
                    className="group relative aspect-[9/16] rounded-2xl overflow-hidden bg-[#0C111D] border border-[#EAECF0] text-left cursor-pointer shadow-xs hover:shadow-md transition-all"
                  >
                    <div className="absolute inset-0 bg-gradient-to-b from-black/25 via-transparent to-black/85" />
                    {reel.status && reel.status !== 'published' && (
                      <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full bg-amber-500/90 text-white text-[10px] font-bold">
                        {reel.status === 'pending' ? 'Menunggu Review' : 'Ditolak'}
                      </span>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteConfirmReel(reel);
                        }}
                        title="Hapus Reels"
                        aria-label="Hapus Reels"
                        className="absolute top-2.5 right-2.5 z-10 w-8 h-8 rounded-full bg-black/55 hover:bg-rose-600 text-white flex items-center justify-center backdrop-blur-xs transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <span className="w-11 h-11 rounded-full bg-white/20 backdrop-blur-sm group-hover:bg-[var(--brand-accent)] text-white flex items-center justify-center transition-colors">
                        <Play className="w-5 h-5 fill-current ml-0.5" />
                      </span>
                    </div>
                    <div className="absolute inset-x-0 bottom-0 p-3 space-y-1 text-white">
                      <div className="text-xs font-normal line-clamp-2 leading-snug">
                        {reel.caption || reel.title}
                      </div>
                      <div className="flex items-center gap-3 text-[11px] text-white/80">
                        <span className="inline-flex items-center gap-1">
                          <Heart className="w-3 h-3" /> {reel.likes}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Eye className="w-3 h-3" /> {reel.views}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        )}

        {/* Tab Content: Saved Reels (hanya terlihat oleh pemilik profil) */}
        {activeTab === 'saved-reels' && profile.isSelf && (
          <div className="space-y-4">
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F2F4F7] text-xs font-medium text-[#475467]">
              <Lock className="w-3.5 h-3.5 text-[#667085]" />
              <span>Hanya Anda yang dapat melihat daftar Reels tersimpan ini.</span>
            </div>
            {savedReels.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#D0D5DD] bg-[#F9FAFB] p-12 text-center space-y-2">
                <p className="text-sm font-semibold text-[#101828]">Belum ada Reels tersimpan</p>
                <p className="text-xs text-[#667085]">
                  Klik tombol Simpan pada Reels yang ingin Anda tonton ulang nanti.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                {savedReels.map((reel) => (
                  <button
                    key={reel.id}
                    type="button"
                    onClick={() => onSelectReel?.(reel.id)}
                    className="group relative aspect-[9/16] rounded-2xl overflow-hidden bg-[#0C111D] border border-[#EAECF0] text-left cursor-pointer shadow-xs hover:shadow-md transition-all"
                  >
                    <div className="absolute inset-0 bg-gradient-to-b from-black/20 via-transparent to-black/85" />
                    <div className="absolute inset-0 flex items-center justify-center">
                      <span className="w-11 h-11 rounded-full bg-white/20 backdrop-blur-sm group-hover:bg-[var(--brand-accent)] text-white flex items-center justify-center transition-colors">
                        <Play className="w-5 h-5 fill-current ml-0.5" />
                      </span>
                    </div>
                    <div className="absolute inset-x-0 bottom-0 p-3 space-y-1 text-white">
                      <div className="text-xs font-semibold line-clamp-2 leading-snug">
                        {reel.caption || reel.title}
                      </div>
                      <div className="flex items-center gap-3 text-[11px] text-white/80">
                        <span className="inline-flex items-center gap-1">
                          <Heart className="w-3 h-3" /> {reel.likes}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Eye className="w-3 h-3" /> {reel.views}
                        </span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab Content: Followers / Following */}
        {(activeTab === 'followers' || activeTab === 'following') && (
          listLoading ? (
            <div className="py-10 text-center text-xs text-[#667085]">Memuat daftar akun...</div>
          ) : (activeTab === 'followers' ? followersList : followingList).length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#D0D5DD] bg-[#F9FAFB] p-12 text-center text-sm text-[#667085]">
              {activeTab === 'followers' ? 'Belum ada pengikut.' : 'Belum mengikuti akun mana pun.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {(activeTab === 'followers' ? followersList : followingList).map((u) => (
                <div
                  key={u.id}
                  className="flex items-center justify-between gap-3 p-4 rounded-2xl border border-[#EAECF0] bg-white hover:border-[#D0D5DD] transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => onSelectProfile(u.username || u.id)}
                    className="flex items-center gap-3 min-w-0 text-left cursor-pointer"
                  >
                    <img
                      src={
                        u.avatar ||
                        `https://ui-avatars.com/api/?name=${encodeURIComponent(u.name)}&background=0044ff&color=fff`
                      }
                      alt={u.name}
                      className="w-11 h-11 rounded-full object-cover bg-slate-100 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#101828] truncate">{u.name}</div>
                      <div className="text-xs font-mono text-[#667085] truncate">@{u.username}</div>
                      {u.location && (
                        <div className="text-[11px] text-[#667085] truncate">{u.location}</div>
                      )}
                    </div>
                  </button>

                  {currentUser?.id !== u.id && (
                    <button
                      type="button"
                      onClick={() => void handleToggleListFollow(u)}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold shrink-0 cursor-pointer transition-colors ${
                        u.isFollowing
                          ? 'bg-[#F2F4F7] text-[#344054] hover:bg-rose-50 hover:text-rose-700'
                          : 'bg-[#101828] text-white hover:bg-[#1D2939]'
                      }`}
                    >
                      {u.isFollowing ? 'Mengikuti' : 'Ikuti'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )
        )}

        {/* Tab Content: Saved Reels (hanya terlihat oleh pemilik profil) */}
        {activeTab === 'saved-reels' && profile.isSelf && (
          <div className="space-y-4">
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F2F4F7] text-xs font-medium text-[#475467]">
              <Lock className="w-3.5 h-3.5 text-[#667085]" />
              <span>Hanya Anda yang dapat melihat daftar Reels tersimpan ini.</span>
            </div>
            {savedReels.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#D0D5DD] bg-[#F9FAFB] p-12 text-center space-y-2">
                <p className="text-sm font-semibold text-[#101828]">Belum ada Reels tersimpan</p>
                <p className="text-xs text-[#667085]">
                  Klik tombol Simpan pada Reels yang ingin Anda tonton ulang nanti.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                {savedReels.map((reel) => (
                  <button
                    key={reel.id}
                    type="button"
                    onClick={() => onSelectReel?.(reel.id)}
                    className="group relative aspect-[9/16] rounded-2xl overflow-hidden bg-[#0C111D] border border-[#EAECF0] text-left cursor-pointer shadow-xs hover:shadow-md transition-all"
                  >
                    <div className="absolute inset-0 bg-gradient-to-b from-black/20 via-transparent to-black/85" />
                    <div className="absolute inset-0 flex items-center justify-center">
                      <span className="w-11 h-11 rounded-full bg-white/20 backdrop-blur-sm group-hover:bg-[var(--brand-accent)] text-white flex items-center justify-center transition-colors">
                        <Play className="w-5 h-5 fill-current ml-0.5" />
                      </span>
                    </div>
                    <div className="absolute inset-x-0 bottom-0 p-3 space-y-1 text-white">
                      <div className="text-xs font-semibold line-clamp-2 leading-snug">
                        {reel.caption || reel.title}
                      </div>
                      <div className="flex items-center gap-3 text-[11px] text-white/80">
                        <span className="inline-flex items-center gap-1">
                          <Heart className="w-3 h-3" /> {reel.likes}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Eye className="w-3 h-3" /> {reel.views}
                        </span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab Content: About */}
        {activeTab === 'about' && (
          <div className="max-w-2xl rounded-2xl border border-[#EAECF0] bg-[#F9FAFB] p-6 space-y-4">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#667085] mb-1.5">
                Tentang {profile.name}
              </h3>
              <p className="text-sm text-[#344054] leading-relaxed whitespace-pre-line">
                {profile.bio || 'Pengguna ini belum menambahkan deskripsi bio.'}
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-[#EAECF0] text-xs text-[#475467]">
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[#4F46E5]" />
                <span>{profile.location || 'Lokasi belum diatur'}</span>
              </div>
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#4F46E5]" />
                <span>
                  Bergabung{' '}
                  {profile.createdAt
                    ? new Date(profile.createdAt).toLocaleDateString('id-ID', {
                        month: 'long',
                        year: 'numeric',
                      })
                    : '-'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Eye className="w-4 h-4 text-[#4F46E5]" />
                <span>{profile.totalViews.toLocaleString('id-ID')} total pembacaan</span>
              </div>
              {profile.website && (
                <a
                  href={profile.website}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 text-[var(--brand-accent)] font-semibold hover:underline"
                >
                  <Link2 className="w-4 h-4" />
                  <span className="truncate">{profile.website.replace(/^https?:\/\//, '')}</span>
                </a>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Edit Profile Modal */}
      {editOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#EAECF0] shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#EAECF0]">
              <h2 className="text-base font-bold text-[#101828]">Edit Profil</h2>
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProfile} className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
              {editError && (
                <div className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
                  {editError}
                </div>
              )}

              <div className="space-y-2">
                <label className="block text-xs font-semibold text-[#344054]">Foto Sampul Belakang (Cover)</label>
                <div
                  style={editCoverImage ? { backgroundImage: `url(${editCoverImage})` } : undefined}
                  className={`relative h-24 rounded-xl bg-cover bg-center border border-[#EAECF0] overflow-hidden flex items-center justify-center ${
                    editCoverImage
                      ? ''
                      : 'bg-gradient-to-r from-[#EEF4FF] via-[#E8EEFF] to-[#F5F7FA]'
                  }`}
                >
                  <div className="relative z-10 flex items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white text-[#101828] text-xs font-semibold cursor-pointer shadow-xs">
                      <Upload className="w-3.5 h-3.5" />
                      {coverUploading ? 'Mengunggah...' : 'Unggah Sampul (WebP)'}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleCoverFile(f);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    {editCoverImage && (
                      <button
                        type="button"
                        onClick={() => setEditCoverImage('')}
                        className="px-2.5 py-1.5 rounded-full bg-black/60 text-white text-xs font-semibold cursor-pointer"
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-4">
                <img
                  src={
                    editAvatar ||
                    `https://ui-avatars.com/api/?name=${encodeURIComponent(editName || 'U')}&background=0044ff&color=fff`
                  }
                  alt={editName}
                  className="w-16 h-16 rounded-full object-cover border border-[#EAECF0]"
                />
                <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#344054] cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  {avatarUploading ? 'Mengunggah...' : 'Ganti Foto (WebP)'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleAvatarFile(f);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#344054] mb-1">Nama Tampilan</label>
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#D0D5DD] rounded-xl focus:outline-none focus:border-[var(--brand-accent)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#344054] mb-1">Username (@handle)</label>
                  <input
                    type="text"
                    value={editUsername}
                    onChange={(e) =>
                      setEditUsername(
                        e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, '')
                      )
                    }
                    placeholder="mis. sardekawriter"
                    className="w-full px-3 py-2 text-sm font-mono border border-[#D0D5DD] rounded-xl focus:outline-none focus:border-[var(--brand-accent)]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#344054] mb-1">Domisili / Kota</label>
                <input
                  type="text"
                  value={editLocation}
                  onChange={(e) => setEditLocation(e.target.value)}
                  placeholder="mis. Indramayu, Jawa Barat"
                  className="w-full px-3 py-2 text-sm border border-[#D0D5DD] rounded-xl focus:outline-none focus:border-[var(--brand-accent)]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#344054] mb-1">Bio Singkat</label>
                <textarea
                  rows={3}
                  value={editBio}
                  onChange={(e) => setEditBio(e.target.value)}
                  placeholder="Ceritakan minat atau topik yang Anda tulis..."
                  className="w-full px-3 py-2 text-sm border border-[#D0D5DD] rounded-xl focus:outline-none focus:border-[var(--brand-accent)]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#344054] mb-1">Tautan Website / Sosial</label>
                <input
                  type="text"
                  value={editWebsite}
                  onChange={(e) => setEditWebsite(e.target.value)}
                  placeholder="https://linktr.ee/username"
                  className="w-full px-3 py-2 text-sm border border-[#D0D5DD] rounded-xl focus:outline-none focus:border-[var(--brand-accent)]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#EAECF0]">
                <button
                  type="button"
                  onClick={() => setEditOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-[#475467] hover:bg-slate-100"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={editSaving}
                  className="px-5 py-2 rounded-xl bg-[#101828] text-white text-xs font-semibold hover:bg-[#1D2939] disabled:opacity-50"
                >
                  {editSaving ? 'Menyimpan...' : 'Simpan Profil'}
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
                onClick={async () => {
                  if (!authToken) {
                    onRequireLogin();
                    return;
                  }
                  setDeletingReel(true);
                  try {
                    const res = await fetch(
                      `/api/reels/${encodeURIComponent(deleteConfirmReel.id)}`,
                      {
                        method: 'DELETE',
                        headers: { Authorization: `Bearer ${authToken}` },
                      }
                    );
                    if (res.ok) {
                      const removedId = deleteConfirmReel.id;
                      setReels((prev) => prev.filter((r) => r.id !== removedId));
                      setSavedReels((prev) => prev.filter((r) => r.id !== removedId));
                      setDeleteConfirmReel(null);
                    }
                  } finally {
                    setDeletingReel(false);
                  }
                }}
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
