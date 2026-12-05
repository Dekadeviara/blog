import React, { useState, useRef, useEffect } from 'react';
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  AlertCircle,
  LayoutDashboard,
  PenSquare,
  FileText,
  ShieldCheck,
  Users,
  Megaphone,
  Calendar,
  Clock,
  Save,
  KeyRound,
  LogOut,
  ExternalLink,
  Crown,
} from 'lucide-react';
import type { Article, User, UserRole } from '../../types';
import {
  formatRoleLabel,
  hasAdminPanelAccess,
  getUserHomePath,
  hasPermission,
} from '../../types';
import { uploadImageAsWebP } from '../../utils/imageUpload';
import { VerifiedAuthorBadge } from './VerifiedAuthorBadge';

interface ProfilePageProps {
  currentUser: User | null;
  authToken: string;
  myArticles: Article[];
  onUserUpdated: (user: User) => void;
  onOpenUpgrade?: () => void;
  onNavigate: (path: string) => void;
  onSelectArticle: (slug: string) => void;
  onLogout: () => void;
}

const ROLE_DESCRIPTIONS: Record<
  UserRole,
  {
    subtitle: string;
    badgeClass: string;
    highlights: string[];
  }
> = {
  super_admin: {
    subtitle: 'Kendali penuh atas akun, izin role (RBAC), publikasi artikel, kategori, dan iklan.',
    badgeClass: 'bg-[#101828] text-white border-[#101828]',
    highlights: [
      'Mengatur hak akses setiap role melalui matriks RBAC',
      'Mengelola seluruh akun pengguna, admin, dan penulis',
      'Moderasi, penerbitan artikel, serta pengaturan iklan & banner',
    ],
  },
  admin: {
    subtitle: 'Pengelola redaksi, moderasi kiriman pembaca, dan pengelolaan konten/iklan sesuai RBAC.',
    badgeClass: 'bg-slate-800 text-white border-slate-800',
    highlights: [
      'Meninjau, menyetujui, atau menolak artikel kiriman pembaca',
      'Mengelola artikel tayang, draf, kategori, dan pengaturan banner',
      'Mengakses panel manajemen sesuai izin role Admin',
    ],
  },
  penulis: {
    subtitle: 'Kontributor terverifikasi yang dapat menulis, menyimpan draf, dan menerbitkan artikel.',
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    highlights: [
      'Menulis & menerbitkan artikel langsung ke blog publik',
      'Menyimpan draf tulisan sebelum siap dipublikasikan',
      'Memantau daftar tulisan pribadi & jumlah pembaca',
    ],
  },
  pembaca: {
    subtitle: 'Anggota pembaca yang dapat mengajukan artikel baru maupun menyimpan draf tulisan.',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    highlights: [
      'Mengajukan tulisan baru untuk ditinjau & ditayangkan Admin',
      'Menyimpan draf tulisan pribadi kapan saja',
      'Memantau status moderasi kiriman (Draf, Menunggu, Tayang, Ditolak)',
    ],
  },
};

export const ProfilePage: React.FC<ProfilePageProps> = ({
  currentUser,
  authToken,
  myArticles,
  onUserUpdated,
  onOpenUpgrade,
  onNavigate,
  onSelectArticle,
  onLogout,
}) => {
  const [name, setName] = useState(currentUser?.name || '');
  const [email, setEmail] = useState(currentUser?.email || '');
  const [avatar, setAvatar] = useState(currentUser?.avatar || '');
  const [coverImage, setCoverImage] = useState(currentUser?.coverImage || '');
  const [username, setUsername] = useState(currentUser?.username || '');
  const [location, setLocation] = useState(currentUser?.location || '');
  const [bio, setBio] = useState(currentUser?.bio || '');
  const [website, setWebsite] = useState(currentUser?.website || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [avatarBroken, setAvatarBroken] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (currentUser) {
      setName(currentUser.name || '');
      setEmail(currentUser.email || '');
      setAvatar(currentUser.avatar || '');
      setCoverImage(currentUser.coverImage || '');
      setUsername(currentUser.username || '');
      setLocation(currentUser.location || '');
      setBio(currentUser.bio || '');
      setWebsite(currentUser.website || '');
      setAvatarBroken(false);
    }
  }, [currentUser]);

  if (!currentUser) {
    return (
      <div className="max-w-lg mx-auto px-4 py-12">
        <div className="bg-white rounded-3xl border border-[#EAECF0] shadow-sm p-6 sm:p-8 text-center space-y-4">
          <h1 className="text-xl font-bold text-[#101828]">Masuk untuk Melihat Profil</h1>
          <p className="text-sm text-[#475467]">
            Silakan login terlebih dahulu agar profil akun sesuai role kamu dapat ditampilkan.
          </p>
          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => onNavigate('/login')}
              className="min-h-[44px] flex-1 px-5 py-2.5 rounded-full bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-sm font-semibold cursor-pointer"
            >
              Log In
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="min-h-[44px] flex-1 px-5 py-2.5 rounded-full border border-[#D0D5DD] hover:bg-[#F9FAFB] text-sm font-semibold text-[#344054] cursor-pointer"
            >
              Kembali ke Beranda
            </button>
          </div>
        </div>
      </div>
    );
  }

  const roleInfo = ROLE_DESCRIPTIONS[currentUser.role] || ROLE_DESCRIPTIONS.pembaca;
  const roleLabel = formatRoleLabel(currentUser.role);

  const draftCount = myArticles.filter((a) => a.status === 'draft').length;
  const pendingCount = myArticles.filter((a) => a.status === 'pending').length;
  const publishedCount = myArticles.filter((a) => !a.status || a.status === 'published').length;

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    setError('');
    try {
      const uploaded = await uploadImageAsWebP(file, {
        authToken,
        maxWidth: 512,
        maxHeight: 512,
        quality: 0.85,
      });
      if (uploaded.url) {
        setAvatarBroken(false);
        setAvatar(uploaded.url);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal mengunggah foto profil');
    } finally {
      setUploadingAvatar(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingCover(true);
    setError('');
    try {
      const uploaded = await uploadImageAsWebP(file, {
        authToken,
        maxWidth: 1600,
        maxHeight: 600,
        quality: 0.85,
      });
      if (uploaded.url) {
        setCoverImage(uploaded.url);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal mengunggah foto sampul');
    } finally {
      setUploadingCover(false);
      if (coverInputRef.current) coverInputRef.current.value = '';
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSuccessMsg('');
    try {
      const res = await fetch('/api/auth/profile', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          avatar: avatar.trim(),
          coverImage: coverImage.trim(),
          username: username.trim(),
          location: location.trim(),
          bio: bio.trim(),
          website: website.trim(),
          ...(newPassword.trim()
            ? { currentPassword, newPassword: newPassword.trim() }
            : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memperbarui profil');
      if (json.data) {
        onUserUpdated(json.data);
      }
      setCurrentPassword('');
      setNewPassword('');
      setSuccessMsg('Profil akun berhasil diperbarui.');
      setTimeout(() => setSuccessMsg(''), 4000);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan saat menyimpan profil');
    } finally {
      setSaving(false);
    }
  };

  const formatDateTime = (raw?: string) => {
    if (!raw) return '—';
    return new Date(raw).toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-10 space-y-4 sm:space-y-6">
      {/* Top Back Bar */}
      <div className="flex items-center justify-between gap-2.5 sm:gap-3">
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="min-h-[40px] inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-3.5 py-1.5 rounded-xl border border-[#EAECF0] bg-white hover:bg-[#F9FAFB] text-xs sm:text-sm font-semibold text-[#344054] whitespace-nowrap cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span>Kembali ke Beranda</span>
        </button>

        <button
          type="button"
          onClick={onLogout}
          className="min-h-[40px] inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-xl border border-[#EAECF0] bg-white hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 text-xs font-semibold text-[#475467] whitespace-nowrap transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5 shrink-0" />
          <span>Keluar Akun</span>
        </button>
      </div>

      {/* Hero Profile Card */}
      <section className="bg-white rounded-2xl sm:rounded-3xl border border-[#EAECF0] p-4 sm:p-7 shadow-2xs space-y-4 sm:space-y-5">
        <div className="flex items-start sm:items-center gap-3.5 sm:gap-5 min-w-0">
            <div className="relative shrink-0">
              <div
                className={`w-16 h-16 sm:w-20 sm:h-20 rounded-full overflow-hidden bg-[#101828] text-white flex items-center justify-center text-xl sm:text-2xl font-bold ${
                  currentUser.subscriptionTier === 'premium'
                    ? 'ring-2 ring-amber-400'
                    : 'ring-1 ring-black/10'
                }`}
              >
                {avatar && !avatarBroken ? (
                  <img
                    src={avatar}
                    alt={currentUser.name}
                    onError={() => setAvatarBroken(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span>{currentUser.name.charAt(0).toUpperCase()}</span>
                )}
              </div>
              {currentUser.subscriptionTier === 'premium' && (
                <span
                  aria-label="Akun Premium"
                  title="Akun Premium"
                  className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-white border border-amber-300 shadow-xs flex items-center justify-center"
                >
                  <Crown className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />
                </span>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleAvatarUpload}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingAvatar}
                onClick={() => fileInputRef.current?.click()}
                title="Ganti foto profil"
                aria-label="Ganti foto profil"
                className="absolute -bottom-1.5 -right-1.5 w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-[#101828] hover:bg-[#1D2939] text-white border-2 border-white flex items-center justify-center shadow-sm cursor-pointer disabled:opacity-60"
              >
                <Camera className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <h1 className="text-lg sm:text-2xl font-bold text-[#101828] inline-flex items-center gap-1 min-w-0 max-w-full">
                  <span className="truncate">{currentUser.name}</span>
                  <VerifiedAuthorBadge verified={currentUser.verified} size="md" tooltipAlign="left" />
                </h1>
                <span
                  className={`text-[11px] sm:text-xs font-semibold px-2 sm:px-2.5 py-0.5 rounded-full border ${roleInfo.badgeClass}`}
                >
                  {roleLabel}
                </span>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                  {currentUser.status === 'suspended' ? 'Suspended' : 'Aktif'}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-[#475467] truncate">{currentUser.email}</p>
              <div className="flex flex-wrap items-center gap-x-3 sm:gap-x-4 gap-y-1 text-[11px] sm:text-xs text-[#667085] pt-0.5">
                <span className="inline-flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 shrink-0" /> Bergabung {formatDateTime(currentUser.createdAt)}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 shrink-0" /> Login terakhir {formatDateTime(currentUser.lastLoginAt)}
                </span>
              </div>
            </div>
        </div>

        <div className="pt-4 border-t border-[#F2F4F7] grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() =>
                onNavigate(`/u/${encodeURIComponent(currentUser.username || currentUser.id)}`)
              }
              className="w-full sm:w-auto min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-[#101828] text-xs sm:text-sm font-semibold cursor-pointer"
            >
              <ExternalLink className="w-4 h-4 text-[var(--brand-accent)]" />
              <span>Lihat Profil Publik</span>
            </button>
            {hasAdminPanelAccess(currentUser) ? (
              <button
                type="button"
                onClick={() => onNavigate(getUserHomePath(currentUser))}
                className="w-full sm:w-auto min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs sm:text-sm font-semibold cursor-pointer"
              >
                <LayoutDashboard className="w-4 h-4" />
                <span>{currentUser.role === 'super_admin' ? 'Buka Super Admin' : 'Buka Admin Panel'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('/dashboard')}
                className="w-full sm:w-auto min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs sm:text-sm font-semibold cursor-pointer"
              >
                <LayoutDashboard className="w-4 h-4" />
                <span>Dashboard</span>
              </button>
            )}
            {!hasAdminPanelAccess(currentUser) &&
              currentUser.role !== 'penulis' &&
              currentUser.subscriptionTier !== 'premium' &&
              onOpenUpgrade && (
                <button
                  type="button"
                  onClick={onOpenUpgrade}
                  className="w-full sm:w-auto min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs sm:text-sm font-semibold cursor-pointer"
                >
                  <Crown className="w-4 h-4 text-amber-600" />
                  <span>Upgrade Premium</span>
                </button>
              )}
            {hasPermission(currentUser, 'articles:create') && (
              <button
                type="button"
                onClick={() => onNavigate('/write')}
                className="w-full sm:w-auto min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-[#101828] text-xs sm:text-sm font-semibold cursor-pointer"
              >
                <PenSquare className="w-4 h-4" />
                <span>{currentUser.role === 'pembaca' ? 'Ajukan Artikel' : 'Tulis Artikel'}</span>
              </button>
            )}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-start">
        {/* Left: Role-Specific Summary + Permissions / Personal Articles */}
        <div className="lg:col-span-5 order-2 lg:order-1 space-y-4 sm:space-y-5">
          {/* Role Capabilities Card */}
          <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 sm:p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[#101828] flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#101828]" />
                  <span>Peran Akun: {roleLabel}</span>
                </h2>
                <p className="text-xs text-[#667085] mt-1 leading-relaxed">{roleInfo.subtitle}</p>
              </div>
            </div>

            <ul className="space-y-2 border-t border-[#EAECF0] pt-3">
              {roleInfo.highlights.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2 text-xs text-[#344054]">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 mt-0.5 shrink-0" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>

            {hasAdminPanelAccess(currentUser) && (
              <div className="border-t border-[#EAECF0] pt-3.5 space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#667085]">
                  Akses Cepat Panel {roleLabel}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {hasPermission(currentUser, 'articles:manage') && (
                    <button
                      type="button"
                      onClick={() => onNavigate(`${getUserHomePath(currentUser)}/artikel`)}
                      className="flex items-center gap-2 px-3 py-2 rounded-xl border border-[#EAECF0] bg-[#F9FAFB] hover:bg-[#F2F4F7] text-xs font-semibold text-[#101828] cursor-pointer text-left"
                    >
                      <FileText className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">Artikel</span>
                    </button>
                  )}
                  {hasPermission(currentUser, 'users:manage') && (
                    <button
                      type="button"
                      onClick={() => onNavigate(`${getUserHomePath(currentUser)}/akun`)}
                      className="flex items-center gap-2 px-3 py-2 rounded-xl border border-[#EAECF0] bg-[#F9FAFB] hover:bg-[#F2F4F7] text-xs font-semibold text-[#101828] cursor-pointer text-left"
                    >
                      <Users className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">Akun</span>
                    </button>
                  )}
                  {hasPermission(currentUser, 'ads:manage') && (
                    <button
                      type="button"
                      onClick={() => onNavigate(`${getUserHomePath(currentUser)}/iklan`)}
                      className="flex items-center gap-2 px-3 py-2 rounded-xl border border-[#EAECF0] bg-[#F9FAFB] hover:bg-[#F2F4F7] text-xs font-semibold text-[#101828] cursor-pointer text-left"
                    >
                      <Megaphone className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">Iklan &amp; Promo</span>
                    </button>
                  )}
                  {currentUser.role === 'super_admin' && (
                    <button
                      type="button"
                      onClick={() => onNavigate('/super-admin/hak-akses')}
                      className="flex items-center gap-2 px-3 py-2 rounded-xl border border-[#EAECF0] bg-[#F9FAFB] hover:bg-[#F2F4F7] text-xs font-semibold text-[#101828] cursor-pointer text-left"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">Hak Akses RBAC</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {currentUser.permissions && currentUser.permissions.length > 0 && (
              <div className="border-t border-[#EAECF0] pt-3">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#667085] mb-2">
                  Izin Aktif Role Ini
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {currentUser.permissions.map((perm) => (
                    <span
                      key={perm}
                      className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-[#F2F4F7] text-[#344054]"
                    >
                      {perm}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Personal Articles Summary (especially helpful for Penulis & Pembaca) */}
          <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 sm:p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[#101828]">Tulisan Saya ({myArticles.length})</h2>
              <button
                type="button"
                onClick={() => onNavigate('/write')}
                className="text-xs font-semibold text-[#101828] hover:underline cursor-pointer"
              >
                + Tulis Baru
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-[#F9FAFB] border border-[#EAECF0] py-2 px-1">
                <div className="text-base font-bold text-[#101828]">{publishedCount}</div>
                <div className="text-[11px] text-[#667085]">Tayang</div>
              </div>
              <div className="rounded-xl bg-[#F9FAFB] border border-[#EAECF0] py-2 px-1">
                <div className="text-base font-bold text-amber-700">{pendingCount}</div>
                <div className="text-[11px] text-[#667085]">Menunggu</div>
              </div>
              <div className="rounded-xl bg-[#F9FAFB] border border-[#EAECF0] py-2 px-1">
                <div className="text-base font-bold text-slate-600">{draftCount}</div>
                <div className="text-[11px] text-[#667085]">Draf</div>
              </div>
            </div>

            {myArticles.length === 0 ? (
              <p className="text-xs text-[#667085] pt-1">
                Belum ada artikel atau draf yang kamu buat dengan akun ini.
              </p>
            ) : (
              <div className="divide-y divide-[#EAECF0] max-h-64 overflow-y-auto">
                {myArticles.slice(0, 6).map((item) => (
                  <div key={item.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#101828] truncate">
                        {item.title}
                      </div>
                      <div className="text-[11px] text-[#667085] flex items-center gap-1.5 mt-0.5">
                        <span>{item.category}</span>
                        <span>•</span>
                        <span>
                          {item.status === 'draft'
                            ? 'Draf'
                            : item.status === 'pending'
                              ? 'Menunggu'
                              : item.status === 'rejected'
                                ? 'Ditolak'
                                : 'Tayang'}
                        </span>
                      </div>
                    </div>
                    {(!item.status || item.status === 'published') && (
                      <button
                        type="button"
                        onClick={() => onSelectArticle(item.slug)}
                        className="p-1.5 rounded-lg border border-[#EAECF0] hover:bg-[#F9FAFB] text-[#344054] cursor-pointer shrink-0"
                        title="Lihat artikel"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Edit Profile & Password Form */}
        <form
          onSubmit={handleSaveProfile}
          className="lg:col-span-7 order-1 lg:order-2 bg-white rounded-2xl border border-[#EAECF0] p-4 sm:p-6 space-y-4 sm:space-y-5"
        >
          <div className="border-b border-[#EAECF0] pb-3.5">
            <h2 className="text-base font-bold text-[#101828]">Pengaturan Profil Akun</h2>
            <p className="text-xs text-[#667085] mt-0.5">
              Perbarui nama tampilan, email akun, foto profil, atau ubah password login.
            </p>
          </div>

          {error && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs sm:text-sm flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs sm:text-sm flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#344054] mb-1.5">
                Nama Lengkap
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 text-base sm:text-sm border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#344054] mb-1.5">
                Alamat Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 text-base sm:text-sm border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label className="block text-xs font-semibold text-[#344054]">
                  Foto Sampul Profil Publik (Banner Belakang)
                </label>
                <button
                  type="button"
                  onClick={() =>
                    onNavigate(`/u/${encodeURIComponent(currentUser.username || currentUser.id)}`)
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--brand-accent)]/30 bg-[var(--brand-accent)]/10 hover:bg-[var(--brand-accent)]/15 text-xs font-semibold text-[var(--brand-accent)] transition-colors cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Lihat Profil Publik</span>
                </button>
              </div>
              <div
                style={coverImage ? { backgroundImage: `url(${coverImage})` } : undefined}
                className={`relative h-28 rounded-2xl border border-[#EAECF0] bg-cover bg-center overflow-hidden flex items-center justify-center ${
                  coverImage
                    ? ''
                    : 'bg-gradient-to-r from-[#EEF4FF] via-[#E8EEFF] to-[#F5F7FA]'
                }`}
              >
                {!coverImage && (
                  <div className="absolute inset-0 bg-[radial-gradient(circle_at_25%_35%,rgba(0,68,255,0.14),transparent_48%),radial-gradient(circle_at_80%_60%,rgba(20,8,63,0.08),transparent_45%)]" />
                )}
                <input
                  ref={coverInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleCoverUpload}
                />
                <div className="relative z-10 flex items-center gap-2">
                  <button
                    type="button"
                    disabled={uploadingCover}
                    onClick={() => coverInputRef.current?.click()}
                    className="px-3.5 py-1.5 rounded-full bg-white/95 hover:bg-white text-xs font-semibold text-[#101828] shadow-xs border border-[#EAECF0] cursor-pointer disabled:opacity-50"
                  >
                    {uploadingCover ? 'Mengunggah...' : coverImage ? 'Ganti Sampul (WebP)' : 'Unggah Foto Sampul (WebP)'}
                  </button>
                  {coverImage && (
                    <button
                      type="button"
                      onClick={() => setCoverImage('')}
                      className="px-3 py-1.5 rounded-full bg-black/60 hover:bg-black/75 text-xs font-semibold text-white cursor-pointer"
                    >
                      Pakai Warna Default
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#344054] mb-1.5">
                  Username (@handle)
                </label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''))}
                  placeholder="mis. sardekawriter"
                  className="w-full min-h-[44px] px-3.5 py-2 text-base sm:text-sm font-mono border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#344054] mb-1.5">
                  Domisili / Kota
                </label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="mis. Indramayu, Jawa Barat"
                  className="w-full min-h-[44px] px-3.5 py-2 text-base sm:text-sm border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#344054] mb-1.5">
                Bio Singkat
              </label>
              <textarea
                rows={2}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Ceritakan singkat tentang Anda..."
                className="w-full px-3.5 py-2 text-base sm:text-sm border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#344054] mb-1.5">
                Tautan Website / Sosial
              </label>
              <input
                type="text"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://linktr.ee/username"
                className="w-full min-h-[44px] px-3.5 py-2 text-base sm:text-sm border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#344054] mb-1.5">
                URL Foto Profil (atau klik ikon kamera di foto)
              </label>
              <input
                type="text"
                value={avatar}
                onChange={(e) => {
                  setAvatarBroken(false);
                  setAvatar(e.target.value);
                }}
                placeholder="https://... atau /uploads/..."
                className="w-full min-h-[44px] px-3.5 py-2 text-base sm:text-sm border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
              />
            </div>

            <div className="pt-3 border-t border-[#EAECF0] space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-[#101828]">
                <KeyRound className="w-4 h-4 text-[#475467]" />
                <span>
                  {currentUser?.hasPassword === false
                    ? 'Buat Password Login (Opsional)'
                    : 'Ganti Password (Opsional)'}
                </span>
              </div>

              <div className={`grid grid-cols-1 ${currentUser?.hasPassword === false ? '' : 'sm:grid-cols-2'} gap-3`}>
                {currentUser?.hasPassword !== false && (
                  <div>
                    <label className="block text-xs font-semibold text-[#344054] mb-1">
                      Password Saat Ini
                    </label>
                    <input
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Isi jika ingin ubah password"
                      className="w-full min-h-[44px] px-3.5 py-2 text-base sm:text-sm border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-[#344054] mb-1">
                    Password Baru (min. 6 karakter)
                  </label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder={
                      currentUser?.hasPassword === false
                        ? 'Isi jika ingin bisa login dengan email & password'
                        : 'Kosongkan jika tidak diganti'
                    }
                    className="w-full min-h-[44px] px-3.5 py-2 text-base sm:text-sm border border-[#D0D5DD] rounded-xl outline-none focus:border-[#101828]"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={saving}
              className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Menyimpan...' : 'Simpan Profil'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
