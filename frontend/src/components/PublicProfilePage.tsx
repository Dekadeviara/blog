import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Check,
  Edit3,
  ExternalLink,
  Link2,
  MapPin,
  Share2,
  UserCheck,
  UserPlus,
  Users,
  FileText,
  Upload,
  X,
} from 'lucide-react';
import type {
  Article,
  FollowUserSummary,
  PublicProfileData,
  User,
  UserRole,
} from '../types';
import { ROLE_LABELS } from '../types';
import { ArticleCard } from './ArticleCard';
import { uploadImageAsWebP } from '../utils/imageUpload';

interface PublicProfilePageProps {
  identifier: string;
  currentUser: User | null;
  authToken: string;
  onBack: () => void;
  onSelectArticle: (slug: string) => void;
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
  onSelectProfile,
  onRequireLogin,
  onProfileUpdated,
}) => {
  const [profile, setProfile] = useState<PublicProfileData | null>(null);
  const [articles, setArticles] = useState<Article[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [activeTab, setActiveTab] = useState<'articles' | 'followers' | 'following'>('articles');
  const [articleSort, setArticleSort] = useState<'latest' | 'popular'>('latest');
  const [articleQuery, setArticleQuery] = useState('');
  const [followersList, setFollowersList] = useState<FollowUserSummary[]>([]);
  const [followingList, setFollowingList] = useState<FollowUserSummary[]>([]);
  const [listLoading, setListLoading] = useState(false);

  const [followBusy, setFollowBusy] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);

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
    setLoading(true);
    setError('');
    setActiveTab('articles');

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
        setProfile(data.profile || null);
        setArticles(Array.isArray(data.articles) ? data.articles : []);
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
  }, [identifier, authToken]);

  useEffect(() => {
    if (!profile?.id || !profile.followable) return;
    if (activeTab === 'articles') return;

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
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              isFollowing: Boolean(json.isFollowing),
              followersCount:
                typeof json.followersCount === 'number' ? json.followersCount : prev.followersCount,
            }
          : prev
      );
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
      const uploaded = await uploadImageAsWebP(file, { authToken });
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
      const uploaded = await uploadImageAsWebP(file, { authToken });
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
      const updatedUser: User = json.user;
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
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="rounded-3xl border border-[#EAECF0] bg-white p-8 animate-pulse space-y-4">
          <div className="h-24 rounded-2xl bg-slate-100" />
          <div className="flex items-center gap-4">
            <div className="w-24 h-24 rounded-full bg-slate-200" />
            <div className="space-y-2 flex-1">
              <div className="h-5 w-48 bg-slate-200 rounded" />
              <div className="h-4 w-32 bg-slate-100 rounded" />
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
    `https://ui-avatars.com/api/?name=${encodeURIComponent(profile.name)}&background=0044ff&color=fff&size=200`;
  const coverBgStyle = profile.coverImage
    ? { backgroundImage: `url(${profile.coverImage})` }
    : undefined;

  const filteredAuthorArticles = [...articles]
    .filter((a) => {
      const q = articleQuery.trim().toLowerCase();
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      if (articleSort === 'popular') {
        return (b.views || 0) + (b.likes || 0) * 5 - ((a.views || 0) + (a.likes || 0) * 5);
      }
      return new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();
    });

  return (
    <div className="max-w-6xl mx-auto px-0 sm:px-6 lg:px-8 pb-10 sm:py-8 space-y-6">
      {/* Desktop Back Button */}
      <div className="hidden sm:block">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#475467] hover:text-[#101828] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Kembali
        </button>
      </div>

      {/* Profile Header Card with Cover Backdrop */}
      <section className="sm:rounded-3xl border-b sm:border border-[#EAECF0] bg-white overflow-hidden shadow-2xs">
        {/* Cover Banner (Mobile compact storefront overlay + Desktop full banner) */}
        <div
          style={coverBgStyle}
          className={`relative bg-cover bg-center ${
            profile.coverImage
              ? ''
              : 'bg-gradient-to-r from-[#0C111D] via-[#1D2939] to-[#0044ff]'
          }`}
        >
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-900/45 to-slate-950/35" />

          {/* Mobile Cover Header Content */}
          <div className="relative z-10 sm:hidden px-4 pt-4 pb-5 space-y-5 text-white">
            {/* Top bar: Back + Search + Share */}
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={onBack}
                className="w-9 h-9 rounded-full bg-black/35 backdrop-blur-sm flex items-center justify-center text-white"
                aria-label="Kembali"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div className="flex-1 max-w-[200px]">
                <input
                  type="text"
                  value={articleQuery}
                  onChange={(e) => setArticleQuery(e.target.value)}
                  placeholder="Cari di profil ini..."
                  className="w-full px-3.5 py-1.5 rounded-full bg-white/20 backdrop-blur-md text-xs text-white placeholder:text-white/75 border border-white/25 focus:outline-none focus:bg-white/30"
                />
              </div>
              <button
                type="button"
                onClick={handleShareProfile}
                className="w-9 h-9 rounded-full bg-black/35 backdrop-blur-sm flex items-center justify-center text-white"
                aria-label="Bagikan profil"
              >
                {copiedShare ? <Check className="w-4 h-4 text-emerald-300" /> : <Share2 className="w-4 h-4" />}
              </button>
            </div>

            {/* Avatar + Name + Follow CTA overlaid inside cover */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={avatarSrc}
                  alt={profile.name}
                  className="w-16 h-16 rounded-full object-cover ring-2 ring-white/90 shadow-md shrink-0 bg-slate-200"
                />
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    <h1 className="text-base font-extrabold text-white truncate">{profile.name}</h1>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white/20 backdrop-blur-xs text-white shrink-0">
                      {roleLabel}
                    </span>
                  </div>
                  <p className="text-[11px] font-mono text-white/80 truncate">@{profile.username}</p>
                  <div className="flex items-center gap-2.5 text-[11px] text-white/90 pt-0.5">
                    <span>
                      <strong>{profile.followersCount}</strong> Pengikut
                    </span>
                    <span>•</span>
                    <span>
                      <strong>{profile.totalArticles}</strong> Artikel
                    </span>
                  </div>
                </div>
              </div>

              {profile.isSelf ? (
                <button
                  type="button"
                  onClick={openEditModal}
                  className="px-3.5 py-1.5 rounded-full bg-white text-[#101828] text-xs font-bold shrink-0 shadow-xs"
                >
                  Edit
                </button>
              ) : (
                profile.followable && (
                  <button
                    type="button"
                    disabled={followBusy}
                    onClick={() => void handleToggleFollow()}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-bold shrink-0 shadow-xs ${
                      profile.isFollowing
                        ? 'bg-white/20 backdrop-blur-sm text-white border border-white/40'
                        : 'bg-[#0044ff] text-white'
                    }`}
                  >
                    {profile.isFollowing ? 'Mengikuti' : '+ Ikuti'}
                  </button>
                )
              )}
            </div>
          </div>

          {/* Desktop Cover Banner */}
          <div className="hidden sm:block h-44 relative z-10">
            {profile.isSelf && (
              <button
                type="button"
                onClick={openEditModal}
                className="absolute top-4 right-5 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-black/40 hover:bg-black/60 backdrop-blur-sm text-white text-xs font-semibold cursor-pointer transition-colors"
              >
                <Edit3 className="w-3.5 h-3.5" />
                Ubah Sampul &amp; Profil
              </button>
            )}
          </div>
        </div>

        {/* Desktop Header Info + Mobile Bio/Stats Details */}
        <div className="px-4 sm:px-8 py-4 sm:pb-7 sm:pt-0">
          <div className="hidden sm:flex items-end justify-between gap-4 -mt-14 relative z-20">
            <div className="flex items-end gap-5">
              <img
                src={avatarSrc}
                alt={profile.name}
                className="w-28 h-28 rounded-full object-cover ring-4 ring-white bg-slate-100 shadow-md shrink-0"
              />
              <div className="pb-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-2xl font-extrabold text-[#101828] tracking-tight">
                    {profile.name}
                  </h1>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-[#0044ff] border border-blue-100">
                    {roleLabel}
                  </span>
                </div>
                <p className="text-sm font-mono text-[#667085]">@{profile.username}</p>
              </div>
            </div>

            {/* Desktop Action Buttons */}
            <div className="flex items-center gap-2.5">
              {profile.isSelf && (
                <button
                  type="button"
                  onClick={openEditModal}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-sm font-semibold text-[#101828] transition-colors cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Edit Profil
                </button>
              )}

              {profile.followable && !profile.isSelf && (
                <button
                  type="button"
                  disabled={followBusy}
                  onClick={() => void handleToggleFollow()}
                  className={`inline-flex items-center gap-1.5 px-5 py-2 rounded-full text-sm font-semibold transition-all cursor-pointer disabled:opacity-60 ${
                    profile.isFollowing
                      ? 'bg-[#F2F4F7] text-[#101828] hover:bg-rose-50 hover:text-rose-700 border border-[#EAECF0]'
                      : 'bg-[#0044ff] text-white hover:bg-blue-700 shadow-xs'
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
              )}

              <button
                type="button"
                onClick={handleShareProfile}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[#EAECF0] bg-[#F9FAFB] hover:bg-[#F2F4F7] text-sm font-semibold text-[#344054] transition-colors cursor-pointer"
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

          {/* Stats Strip */}
          <div className="sm:mt-5 flex flex-wrap items-center gap-5 sm:gap-7 pb-3 sm:py-3 border-b sm:border-y border-[#F2F4F7] text-xs sm:text-sm">
            <button
              type="button"
              onClick={() => profile.followable && setActiveTab('following')}
              className="inline-flex items-center gap-1.5 text-[#475467] hover:text-[#101828] cursor-pointer"
            >
              <strong className="text-[#101828] font-bold">{profile.followingCount}</strong>
              <span>Mengikuti</span>
            </button>
            <button
              type="button"
              onClick={() => profile.followable && setActiveTab('followers')}
              className="inline-flex items-center gap-1.5 text-[#475467] hover:text-[#101828] cursor-pointer"
            >
              <strong className="text-[#101828] font-bold">{profile.followersCount}</strong>
              <span>Pengikut</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('articles')}
              className="inline-flex items-center gap-1.5 text-[#475467] hover:text-[#101828] cursor-pointer"
            >
              <strong className="text-[#101828] font-bold">{profile.totalArticles}</strong>
              <span>Artikel</span>
            </button>
            <div className="inline-flex items-center gap-1.5 text-[#475467]">
              <strong className="text-[#101828] font-bold">{profile.totalLikes}</strong>
              <span>Suka</span>
            </div>
          </div>

          {/* Bio, Location, Website */}
          <div className="mt-3 sm:mt-4 space-y-2">
            {profile.bio ? (
              <p className="text-xs sm:text-sm text-[#344054] leading-relaxed max-w-2xl whitespace-pre-line">
                {profile.bio}
              </p>
            ) : (
              <p className="text-xs text-[#98A2B3] italic">Belum ada bio yang ditambahkan.</p>
            )}

            <div className="flex flex-wrap items-center gap-3 sm:gap-4 text-xs text-[#667085] pt-0.5">
              {profile.location && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#0044ff]" />
                  {profile.location}
                </span>
              )}
              {profile.website && (
                <a
                  href={profile.website}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#0044ff] font-medium hover:underline"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  {profile.website.replace(/^https?:\/\//, '')}
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
              {profile.createdAt && (
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5" />
                  Bergabung {new Date(profile.createdAt).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })}
                </span>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Tabs: Artikel / Pengikut / Mengikuti */}
      <div className="px-4 sm:px-0 space-y-5">
        <div className="flex items-center gap-2 border-b border-[#EAECF0] overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('articles')}
            className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'articles'
                ? 'border-[#101828] text-[#101828]'
                : 'border-transparent text-[#667085] hover:text-[#101828]'
            }`}
          >
            <FileText className="w-4 h-4" />
            Artikel ({articles.length})
          </button>

          {profile.followable && (
            <>
              <button
                type="button"
                onClick={() => setActiveTab('followers')}
                className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === 'followers'
                    ? 'border-[#101828] text-[#101828]'
                    : 'border-transparent text-[#667085] hover:text-[#101828]'
                }`}
              >
                <Users className="w-4 h-4" />
                Pengikut ({profile.followersCount})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('following')}
                className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === 'following'
                    ? 'border-[#101828] text-[#101828]'
                    : 'border-transparent text-[#667085] hover:text-[#101828]'
                }`}
              >
                <UserCheck className="w-4 h-4" />
                Mengikuti ({profile.followingCount})
              </button>
            </>
          )}
        </div>

        {/* Tab Panel: Articles */}
        {activeTab === 'articles' && (
          <div className="space-y-4">
            {articles.length > 0 && (
              <div className="flex items-center justify-between gap-3">
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setArticleSort('latest')}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-colors ${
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
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-colors ${
                      articleSort === 'popular'
                        ? 'bg-[#101828] text-white'
                        : 'bg-[#F2F4F7] text-[#475467] hover:text-[#101828]'
                    }`}
                  >
                    Populer
                  </button>
                </div>
                <input
                  type="text"
                  value={articleQuery}
                  onChange={(e) => setArticleQuery(e.target.value)}
                  placeholder="Cari artikel..."
                  className="hidden sm:block w-56 px-3.5 py-1.5 rounded-full border border-[#EAECF0] bg-white text-xs focus:outline-none focus:border-[#0044ff]"
                />
              </div>
            )}

            {filteredAuthorArticles.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#D0D5DD] bg-white p-12 text-center space-y-2">
                <p className="text-sm font-semibold text-[#101828]">Belum ada artikel yang cocok</p>
                <p className="text-xs text-[#667085]">
                  Artikel yang diterbitkan oleh {profile.name} akan muncul di sini.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6">
                {filteredAuthorArticles.map((art) => (
                  <ArticleCard
                    key={art.id}
                    article={art}
                    onSelectArticle={(slug) => onSelectArticle(slug)}
                    onSelectAuthor={(ident) => onSelectProfile(ident)}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab Panel: Followers / Following */}
        {(activeTab === 'followers' || activeTab === 'following') && (
          listLoading ? (
            <div className="py-10 text-center text-xs text-[#667085]">Memuat daftar akun...</div>
          ) : (activeTab === 'followers' ? followersList : followingList).length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#D0D5DD] bg-white p-12 text-center text-sm text-[#667085]">
              {activeTab === 'followers' ? 'Belum ada pengikut.' : 'Belum mengikuti akun mana pun.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                      className={`px-3.5 py-1.5 rounded-full text-xs font-semibold shrink-0 cursor-pointer transition-colors ${
                        u.isFollowing
                          ? 'bg-[#F2F4F7] text-[#344054] hover:bg-rose-50 hover:text-rose-700'
                          : 'bg-[#0044ff] text-white hover:bg-blue-700'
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

              {/* Cover Image Upload */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-[#344054]">Foto Sampul Belakang (Cover)</label>
                <div
                  style={editCoverImage ? { backgroundImage: `url(${editCoverImage})` } : undefined}
                  className={`relative h-24 rounded-xl bg-cover bg-center border border-[#EAECF0] overflow-hidden flex items-center justify-center ${
                    editCoverImage ? '' : 'bg-gradient-to-r from-[#0C111D] via-[#1D2939] to-[#0044ff]'
                  }`}
                >
                  <div className="absolute inset-0 bg-black/35" />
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
                    className="w-full px-3 py-2 text-sm border border-[#D0D5DD] rounded-xl focus:outline-none focus:border-[#0044ff]"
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
                    className="w-full px-3 py-2 text-sm font-mono border border-[#D0D5DD] rounded-xl focus:outline-none focus:border-[#0044ff]"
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
                  className="w-full px-3 py-2 text-sm border border-[#D0D5DD] rounded-xl focus:outline-none focus:border-[#0044ff]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#344054] mb-1">Bio Singkat</label>
                <textarea
                  rows={3}
                  value={editBio}
                  onChange={(e) => setEditBio(e.target.value)}
                  placeholder="Ceritakan minat atau topik yang Anda tulis..."
                  className="w-full px-3 py-2 text-sm border border-[#D0D5DD] rounded-xl focus:outline-none focus:border-[#0044ff]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#344054] mb-1">Tautan Website / Sosial</label>
                <input
                  type="text"
                  value={editWebsite}
                  onChange={(e) => setEditWebsite(e.target.value)}
                  placeholder="https://linktr.ee/username"
                  className="w-full px-3 py-2 text-sm border border-[#D0D5DD] rounded-xl focus:outline-none focus:border-[#0044ff]"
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
                  className="px-5 py-2 rounded-xl bg-[#0044ff] text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50"
                >
                  {editSaving ? 'Menyimpan...' : 'Simpan Profil'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
