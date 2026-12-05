import React, { useState, useRef, useEffect } from 'react';
import {
  ChevronDown,
  Search,
  X,
  Menu,
  PenSquare,
  BookOpen,
  Cpu,
  BarChart3,
  ShieldCheck,
  LayoutDashboard,
  LogOut,
  TrendingUp,
  Users,
  FileText,
  Megaphone,
  Building2,
  Mail,
  User as UserIcon,
  ClipboardCheck,
  SlidersHorizontal,
  Crown,
  Clapperboard,
} from 'lucide-react';
import type { User } from '../../types';
import {
  hasAdminPanelAccess,
  getUserHomePath,
  hasPermission,
  formatRoleLabel,
} from '../../types';
import { useSiteCMS } from '../../context/SiteCMSContext';
import { NotificationBell } from './NotificationBell';
import { VerifiedAuthorBadge } from '../profile/VerifiedAuthorBadge';

interface NavbarProps {
  /** 'home' | 'popular' | nama kategori aktif | key halaman lain */
  activeKey: string;
  categories: string[];
  currentUser: User | null;
  authToken?: string;
  onLogout: () => void;
  onSearch: (q: string) => void;
  onOpenCreate: () => void;
  onSelectCategory: (cat: string) => void;
  onSelectPopular: () => void;
  onGoHome: () => void;
  searchQuery: string;
  onNavigate: (path: string) => void;
  onOpenPaywallSettings?: () => void;
  onOpenApplyAd?: () => void;
  onOpenAdminAdManager?: () => void;
  isPreview?: boolean;
}

const CATEGORY_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  development: Cpu,
  product: BarChart3,
  'business growth': BarChart3,
  leadership: ShieldCheck,
};

const iconForCategory = (name: string) => CATEGORY_ICONS[name.toLowerCase()] || BookOpen;

export const Navbar: React.FC<NavbarProps> = ({
  activeKey,
  categories,
  currentUser,
  authToken = '',
  onLogout,
  onSearch,
  onOpenCreate,
  onSelectCategory,
  onSelectPopular,
  onGoHome,
  searchQuery,
  onNavigate,
  onOpenPaywallSettings,
  onOpenApplyAd,
  onOpenAdminAdManager,
  isPreview = false,
}) => {
  const cms = useSiteCMS();
  const [isScrolled, setIsScrolled] = useState(false);
  const [isScrollingUp, setIsScrollingUp] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [companyOpen, setCompanyOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [avatarError, setAvatarError] = useState(false);

  useEffect(() => {
    setAvatarError(false);
  }, [currentUser?.avatar]);

  useEffect(() => {
    if (activeKey === 'article') {
      setSearchOpen(false);
    }
  }, [activeKey]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileMenuOpen]);

  const lastScrollY = useRef(0);
  const hoverTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const headerRef = useRef<HTMLElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  const companyRef = useRef<HTMLDivElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);

  const isCategoryActive = categories.includes(activeKey);

  // Active state: whether dropdown or search is currently in use
  const isDropdownActive = moreOpen || companyOpen || accountOpen || searchOpen || mobileMenuOpen;

  // Collapse only when scrolled down AND not scrolling up AND not hovered AND no dropdown active
  const isCollapsed = !isPreview && isScrolled && !isScrollingUp && !isHovered && !isDropdownActive;

  const handleMouseEnter = () => {
    if (hoverTimeoutRef.current) {
      clearTimeout(hoverTimeoutRef.current);
      hoverTimeoutRef.current = null;
    }
    setIsHovered(true);
  };

  const handleMouseLeave = () => {
    if (hoverTimeoutRef.current) {
      clearTimeout(hoverTimeoutRef.current);
    }
    hoverTimeoutRef.current = setTimeout(() => {
      setIsHovered(false);
    }, 300);
  };

  // Smart-sticky: track scroll position and direction
  useEffect(() => {
    let ticking = false;
    const handleScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(() => {
          const currentScrollY = window.scrollY;
          const delta = currentScrollY - lastScrollY.current;

          if (currentScrollY <= 60) {
            setIsScrolled(false);
            setIsScrollingUp(false);
          } else {
            setIsScrolled(true);
            if (delta < -6) {
              setIsScrollingUp(true);
            } else if (delta > 8) {
              setIsScrollingUp(false);
              setMobileMenuOpen(false);
              setMoreOpen(false);
              setCompanyOpen(false);
              setAccountOpen(false);
            }
          }

          lastScrollY.current = currentScrollY;
          ticking = false;
        });
        ticking = true;
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (hoverTimeoutRef.current) {
        clearTimeout(hoverTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (searchOpen && searchInputRef.current) {
      searchInputRef.current.focus();
    }
  }, [searchOpen]);

  // Close dropdown and mobile drawer when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(event.target as Node)) {
        setMoreOpen(false);
      }
      if (companyRef.current && !companyRef.current.contains(event.target as Node)) {
        setCompanyOpen(false);
      }
      if (accountRef.current && !accountRef.current.contains(event.target as Node)) {
        setAccountOpen(false);
      }
      if (headerRef.current && !headerRef.current.contains(event.target as Node)) {
        setMobileMenuOpen(false);
        setIsHovered(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handlePillClick = () => {
    if (isCollapsed) {
      setIsHovered(true);
    }
  };

  const navLinkClass = (active: boolean) =>
    `relative py-2 text-[15px] font-semibold whitespace-nowrap transition-colors cursor-pointer group/nav outline-none focus-visible:ring-2 focus-visible:ring-[#101828]/20 rounded-sm ${
      active ? 'text-[#101828]' : 'text-[#475467] hover:text-[#101828]'
    }`;

  const underline = (active: boolean) => (
    <span
      className={`absolute bottom-0.5 left-0 right-0 h-[2px] rounded-full bg-[#101828] origin-center transition-transform duration-200 ease-out ${
        active ? 'scale-x-100' : 'scale-x-0 group-hover/nav:scale-x-100'
      }`}
    />
  );

  return (
    <header
      ref={headerRef}
      className={`${isPreview ? 'relative pt-3 sm:pt-4 pb-2' : 'fixed top-3 sm:top-4 left-0 right-0 z-50'} flex flex-col items-center pointer-events-none px-3 sm:px-4`}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      {/* Dynamic Morphing Pill Container */}
      <div
        onClick={handlePillClick}
        className={`pointer-events-auto relative bg-white/95 backdrop-blur-md border border-[#EAECF0] rounded-full transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          isCollapsed
            ? 'w-[50px] h-[50px] sm:w-[52px] sm:h-[52px] overflow-hidden shadow-[0_8px_30px_rgba(16,24,40,0.14)] hover:shadow-2xl cursor-pointer ring-1 ring-black/5 group'
            : 'w-full max-w-7xl h-[58px] sm:h-[66px] overflow-visible shadow-[0_4px_24px_rgba(16,24,40,0.08)] px-4 sm:px-6'
        }`}
        title={isCollapsed ? 'Arahkan kursor atau klik untuk membuka navigasi' : undefined}
      >
        <div
          className={`w-full h-full flex items-center justify-between gap-4 relative ${
            isCollapsed ? '' : 'md:grid md:grid-cols-[1fr_auto_1fr]'
          }`}
        >
          {/* Left Brand / Logo Group */}
          <div
            className={`flex items-center select-none transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] shrink-0 ${
              isCollapsed
                ? 'absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 cursor-pointer'
                : 'relative left-0 top-0 translate-x-0 translate-y-0 cursor-pointer md:justify-self-start'
            }`}
            onClick={(e) => {
              if (isCollapsed) {
                e.stopPropagation();
                setIsHovered(true);
              } else {
                onGoHome();
              }
            }}
          >
            <div
              className={`relative flex items-center justify-center flex-shrink-0 ${
                isCollapsed
                  ? 'w-8 h-8'
                  : cms.brand.logoMode === 'wide'
                    ? 'h-10 sm:h-12 min-w-[32px]'
                    : 'h-8 min-w-[32px]'
              }`}
            >
              {(isCollapsed ? cms.brand.faviconUrl : cms.brand.logoUrl) ? (
                <img
                  src={isCollapsed ? cms.brand.faviconUrl : cms.brand.logoUrl}
                  alt={`Logo ${cms.brand.siteName}`}
                  width={isCollapsed ? 32 : cms.brand.logoMode === 'wide' ? 180 : 32}
                  height={isCollapsed ? 32 : 48}
                  decoding="async"
                  className={`object-contain drop-shadow-xs transition-transform duration-300 ${
                    isCollapsed
                      ? 'w-full h-full group-hover:rotate-12 group-hover:scale-105'
                      : cms.brand.logoMode === 'wide'
                        ? 'h-10 sm:h-12 w-auto max-w-[205px] sm:max-w-[250px] hover:scale-105'
                        : 'h-8 w-auto max-w-[120px] hover:scale-105'
                  }`}
                />
              ) : (
                <span className="font-extrabold text-sm sm:text-base tracking-tight text-[#101828]">
                  {cms.brand.siteName}
                </span>
              )}
            </div>
            {cms.brand.logoMode !== 'wide' && (
              <div
                className={`transition-all ease-out overflow-hidden whitespace-nowrap ${
                  isCollapsed
                    ? 'opacity-0 max-w-0 ml-0 duration-150 pointer-events-none'
                    : 'opacity-100 max-w-xs ml-2.5 duration-300 delay-100'
                }`}
              >
                <span className="font-bold text-[18px] text-[#101828] tracking-tight hover:text-black transition-colors">
                  {cms.brand.siteName}
                </span>
              </div>
            )}
          </div>

          {/* Desktop Nav: Beranda · Kategori · Terpopuler · Perusahaan (True Center) */}
          <nav
            aria-label="Navigasi utama"
            className={`hidden md:flex md:justify-self-center items-center justify-center gap-5 lg:gap-7 transition-all ease-out ${
              isCollapsed
                ? 'opacity-0 scale-95 duration-150 pointer-events-none'
                : 'opacity-100 scale-100 duration-300 delay-100'
            }`}
          >
            <button type="button" onClick={onGoHome} className={navLinkClass(activeKey === 'home')}>
              <span>{cms.navbar.homeLabel}</span>
              {underline(activeKey === 'home')}
            </button>

            {/* Semua Kategori disatukan dalam satu dropdown Kategori */}
            <div
              ref={moreRef}
              className="relative"
              onMouseEnter={() => setMoreOpen(true)}
              onMouseLeave={() => setMoreOpen(false)}
            >
              <button
                type="button"
                onClick={() => setMoreOpen((prev) => !prev)}
                aria-expanded={moreOpen}
                aria-haspopup="menu"
                className={`${navLinkClass(moreOpen || isCategoryActive)} inline-flex items-center gap-1.5`}
              >
                <span>{isCategoryActive ? activeKey : cms.navbar.categoryLabel}</span>
                <ChevronDown
                  className={`w-4 h-4 text-[#667085] transition-transform duration-200 ${moreOpen ? 'rotate-180' : ''}`}
                />
                {underline(moreOpen || isCategoryActive)}
              </button>

              {moreOpen && (
                <div className="absolute top-full left-1/2 -translate-x-1/2 pt-4 w-64 z-50">
                  <div
                    role="menu"
                    className="bg-white rounded-2xl shadow-[0_12px_32px_rgba(16,24,40,0.08)] border border-[#EAECF0] p-1.5 max-h-[60vh] overflow-y-auto animate-in fade-in slide-in-from-top-1 duration-150"
                  >
                    {categories.map((cat) => {
                      const Icon = iconForCategory(cat);
                      const active = activeKey === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            onSelectCategory(cat);
                            setMoreOpen(false);
                          }}
                          className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition-colors text-left group cursor-pointer ${
                            active ? 'bg-[#F2F4F7]' : 'hover:bg-[#F9FAFB]'
                          }`}
                        >
                          <Icon className="w-4 h-4 text-[#667085] group-hover:text-[#101828] transition-colors shrink-0" />
                          <span className="text-sm font-semibold text-[#101828] truncate">{cat}</span>
                        </button>
                      );
                    })}

                    <div className="my-1 border-t border-[#F2F4F7]" />

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onSelectCategory('View all');
                        setMoreOpen(false);
                      }}
                      className="w-full flex items-start gap-3 px-3 py-2.5 rounded-xl hover:bg-[#F9FAFB] transition-colors text-left group cursor-pointer"
                    >
                      <BookOpen className="w-4 h-4 text-[#667085] group-hover:text-[#101828] transition-colors mt-0.5 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#101828] leading-snug">Semua Artikel</div>
                        <div className="text-xs text-[#667085] mt-0.5 truncate">Indeks seluruh tulisan yang tayang</div>
                      </div>
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button type="button" onClick={onSelectPopular} className={navLinkClass(activeKey === 'popular')}>
              <span>{cms.navbar.popularLabel}</span>
              {underline(activeKey === 'popular')}
            </button>

            <button
              type="button"
              onClick={() => onNavigate('/reels')}
              className={navLinkClass(
                typeof window !== 'undefined' &&
                  (window.location.pathname === '/reels' ||
                    window.location.pathname.startsWith('/reels/'))
              )}
            >
              <span>Reels</span>
              {underline(
                typeof window !== 'undefined' &&
                  (window.location.pathname === '/reels' ||
                    window.location.pathname.startsWith('/reels/'))
              )}
            </button>

            {/* Perusahaan Dropdown */}
            <div
              ref={companyRef}
              className="relative"
              onMouseEnter={() => {
                setCompanyOpen(true);
                setMoreOpen(false);
              }}
              onMouseLeave={() => setCompanyOpen(false)}
            >
              <button
                type="button"
                onClick={() => {
                  setCompanyOpen((prev) => !prev);
                  setMoreOpen(false);
                }}
                aria-expanded={companyOpen}
                aria-haspopup="menu"
                className={`${navLinkClass(companyOpen || activeKey === 'page')} inline-flex items-center gap-1.5`}
              >
                <span>{cms.navbar.companyLabel}</span>
                <ChevronDown
                  className={`w-4 h-4 text-[#667085] transition-transform duration-200 ${companyOpen ? 'rotate-180' : ''}`}
                />
                {underline(companyOpen || activeKey === 'page')}
              </button>

              {companyOpen && (
                <div className="absolute top-full left-1/2 -translate-x-1/2 pt-4 w-64 z-50">
                  <div
                    role="menu"
                    className="bg-white rounded-2xl shadow-[0_12px_32px_rgba(16,24,40,0.08)] border border-[#EAECF0] p-1.5 animate-in fade-in slide-in-from-top-1 duration-150"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onNavigate('/halaman/tentang-kami');
                        setCompanyOpen(false);
                      }}
                      className="w-full flex items-start gap-3 px-3 py-2.5 rounded-xl hover:bg-[#F9FAFB] transition-colors text-left group cursor-pointer"
                    >
                      <Building2 className="w-4 h-4 text-[#667085] group-hover:text-[#101828] transition-colors mt-0.5 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#101828] leading-snug">Tentang Kami</div>
                        <div className="text-xs text-[#667085] mt-0.5 truncate">Profil portal &amp; misi publikasi</div>
                      </div>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onNavigate('/halaman/redaksi');
                        setCompanyOpen(false);
                      }}
                      className="w-full flex items-start gap-3 px-3 py-2.5 rounded-xl hover:bg-[#F9FAFB] transition-colors text-left group cursor-pointer"
                    >
                      <Users className="w-4 h-4 text-[#667085] group-hover:text-[#101828] transition-colors mt-0.5 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#101828] leading-snug">Redaksi</div>
                        <div className="text-xs text-[#667085] mt-0.5 truncate">Tim pengelola &amp; penanggung jawab</div>
                      </div>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onNavigate('/halaman/kontak');
                        setCompanyOpen(false);
                      }}
                      className="w-full flex items-start gap-3 px-3 py-2.5 rounded-xl hover:bg-[#F9FAFB] transition-colors text-left group cursor-pointer"
                    >
                      <Mail className="w-4 h-4 text-[#667085] group-hover:text-[#101828] transition-colors mt-0.5 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#101828] leading-snug">Kotak Pos &amp; Kontak</div>
                        <div className="text-xs text-[#667085] mt-0.5 truncate">Koreksi berita &amp; hak jawab</div>
                      </div>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onNavigate('/halaman/panduan-kontributor');
                        setCompanyOpen(false);
                      }}
                      className="w-full flex items-start gap-3 px-3 py-2.5 rounded-xl hover:bg-[#F9FAFB] transition-colors text-left group cursor-pointer"
                    >
                      <PenSquare className="w-4 h-4 text-[#667085] group-hover:text-[#101828] transition-colors mt-0.5 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#101828] leading-snug">Panduan Kontributor</div>
                        <div className="text-xs text-[#667085] mt-0.5 truncate">Nulis &amp; promo di artikel sendiri</div>
                      </div>
                    </button>

                    {onOpenApplyAd && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setCompanyOpen(false);
                          onOpenApplyAd();
                        }}
                        className="w-full flex items-start gap-3 px-3 py-2.5 rounded-xl hover:bg-[#F9FAFB] transition-colors text-left group cursor-pointer border-t border-[#F2F4F7] mt-1 pt-2.5"
                      >
                        <Megaphone className="w-4 h-4 text-[#667085] group-hover:text-[#101828] transition-colors mt-0.5 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-[#101828] leading-snug">
                            Pasang Iklan &amp; Sponsor
                          </div>
                          <div className="text-xs text-[#667085] mt-0.5 truncate">
                            Promosi brand &amp; laporan performa
                          </div>
                        </div>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </nav>

          {/* Right Action Buttons (Desktop >= md) */}
          <div
            className={`hidden md:flex md:justify-self-end items-center gap-2 lg:gap-2.5 transition-all ease-out shrink-0 ${
              isCollapsed
                ? 'opacity-0 scale-95 duration-150 pointer-events-none'
                : 'opacity-100 scale-100 duration-300 delay-100'
            }`}
          >
            <div className="relative flex items-center">
              {searchOpen ? (
                <div className="flex items-center bg-[#F9FAFB] border border-[#D0D5DD] rounded-full pl-2.5 pr-1.5 py-1 shadow-xs transition-all w-28 lg:w-36 xl:w-40">
                  <Search className="w-3.5 h-3.5 text-[#667085] flex-shrink-0 mr-1.5" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    placeholder="Cari artikel..."
                    value={searchQuery}
                    onChange={(e) => onSearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        setSearchOpen(false);
                        if (searchQuery) onSearch('');
                      }
                    }}
                    className="w-full min-w-0 text-xs sm:text-[13px] bg-transparent border-none outline-none text-[#101828] placeholder-[#98A2B3]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setSearchOpen(false);
                      if (searchQuery) onSearch('');
                    }}
                    className="p-1 hover:bg-gray-200 rounded-full text-gray-500 cursor-pointer"
                    aria-label="Hapus pencarian"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setSearchOpen(true)}
                  className="p-2 text-[#475467] hover:text-[#101828] hover:bg-[#F9FAFB] rounded-full transition-colors cursor-pointer"
                  title="Cari artikel"
                  aria-label="Cari artikel"
                >
                  <Search className="w-4 h-4" />
                </button>
              )}
            </div>

            {currentUser ? (
              <div className="flex items-center gap-2">
                {hasAdminPanelAccess(currentUser) ? (
                  <button
                    type="button"
                    onClick={() => onNavigate(getUserHomePath(currentUser))}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-white bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] px-3.5 lg:px-4 py-2 rounded-full transition-all shadow-xs cursor-pointer active:scale-95 whitespace-nowrap"
                  >
                    <LayoutDashboard className="w-3.5 h-3.5" />
                    <span>{currentUser.role === 'super_admin' ? 'Super Admin' : 'Admin Panel'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onNavigate('/dashboard')}
                    className="inline-flex items-center gap-1.5 text-xs lg:text-sm font-semibold text-white bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] px-3.5 py-2 rounded-full transition-all shadow-xs cursor-pointer active:scale-95 whitespace-nowrap"
                  >
                    <LayoutDashboard className="w-3.5 h-3.5" />
                    <span>Dashboard</span>
                  </button>
                )}
                {!searchOpen && !isPreview && authToken && (
                  <NotificationBell authToken={authToken} onNavigate={onNavigate} />
                )}
                {!searchOpen && (
                  <div
                    ref={accountRef}
                    className="relative"
                    onMouseEnter={() => setAccountOpen(true)}
                    onMouseLeave={() => setAccountOpen(false)}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setAccountOpen(false);
                        onNavigate(getUserHomePath(currentUser));
                      }}
                      aria-expanded={accountOpen}
                      aria-haspopup="menu"
                      title={`${currentUser.name} • ${
                        currentUser.subscriptionTier === 'premium'
                          ? 'Premium'
                          : formatRoleLabel(currentUser.role)
                      } (Klik ke Dashboard)`}
                      aria-label={`${currentUser.name} (${
                        currentUser.subscriptionTier === 'premium'
                          ? 'Premium'
                          : formatRoleLabel(currentUser.role)
                      }) - Buka Dashboard`}
                      className="relative w-8 h-8 rounded-full flex items-center justify-center cursor-pointer shrink-0 group"
                    >
                      <span
                        className={`w-8 h-8 rounded-full overflow-hidden bg-[#101828] text-white flex items-center justify-center text-xs font-bold transition-all ${
                          currentUser.subscriptionTier === 'premium'
                            ? 'ring-2 ring-amber-400 group-hover:ring-amber-500'
                            : 'ring-1 ring-[#D0D5DD] group-hover:ring-[#101828]'
                        }`}
                      >
                        {currentUser.avatar && !avatarError ? (
                          <img
                            src={currentUser.avatar}
                            alt={currentUser.name}
                            onError={() => setAvatarError(true)}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span>{currentUser.name.charAt(0).toUpperCase()}</span>
                        )}
                      </span>
                      {currentUser.subscriptionTier === 'premium' && (
                        <span
                          aria-hidden="true"
                          className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-white border border-amber-300 shadow-xs flex items-center justify-center"
                        >
                          <Crown className="w-2.5 h-2.5 text-amber-500 fill-amber-400" />
                        </span>
                      )}
                    </button>

                    {accountOpen && (
                      <div className="absolute top-full right-0 pt-4 w-72 z-50">
                        <div
                          role="menu"
                          className="bg-white rounded-2xl shadow-[0_12px_32px_rgba(16,24,40,0.08)] border border-[#EAECF0] p-1.5 animate-in fade-in slide-in-from-top-1 duration-150"
                        >
                          <div className="px-3 py-2.5 border-b border-[#F2F4F7] mb-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-semibold text-[#101828] inline-flex items-center gap-0.5 min-w-0">
                                <span className="truncate">{currentUser.name}</span>
                                <VerifiedAuthorBadge verified={currentUser.verified} size="sm" tooltipAlign="left" />
                              </span>
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#475467] bg-[#F2F4F7] px-2 py-0.5 rounded-full shrink-0">
                                {currentUser.subscriptionTier === 'premium' ? (
                                  <>
                                    <Crown className="w-3 h-3 text-amber-500 fill-amber-400 shrink-0" />
                                    <span className="text-[#344054] font-semibold">Premium</span>
                                  </>
                                ) : (
                                  formatRoleLabel(currentUser.role)
                                )}
                              </span>
                            </div>
                            <div className="text-xs text-[#667085] truncate mt-0.5">{currentUser.email}</div>
                          </div>

                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              onNavigate('/profile');
                              setAccountOpen(false);
                            }}
                            className="w-full flex items-start gap-3 px-3 py-2.5 rounded-xl hover:bg-[#F9FAFB] transition-colors text-left group cursor-pointer"
                          >
                            <UserIcon className="w-4 h-4 text-[#667085] group-hover:text-[#101828] transition-colors mt-0.5 shrink-0" />
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-[#101828] leading-snug">
                                Profil Saya
                              </div>
                              <div className="text-xs text-[#667085] mt-0.5 truncate">
                                Akun, peran {formatRoleLabel(currentUser.role)} &amp; password
                              </div>
                            </div>
                          </button>

                          {hasAdminPanelAccess(currentUser) ? (
                            <>
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  onNavigate(getUserHomePath(currentUser));
                                  setAccountOpen(false);
                                }}
                                className="w-full flex items-start gap-3 px-3 py-2.5 rounded-xl hover:bg-[#F9FAFB] transition-colors text-left group cursor-pointer"
                              >
                                <LayoutDashboard className="w-4 h-4 text-[#667085] group-hover:text-[#101828] transition-colors mt-0.5 shrink-0" />
                                <div className="min-w-0">
                                  <div className="text-sm font-semibold text-[#101828] leading-snug">
                                    Ringkasan Panel
                                  </div>
                                  <div className="text-xs text-[#667085] mt-0.5 truncate">
                                    Statistik &amp; ringkasan aktivitas
                                  </div>
                                </div>
                              </button>

                              {hasPermission(currentUser, 'users:manage') && (
                                <button
                                  type="button"
                                  role="menuitem"
                                    onClick={() => {
                                      onNavigate(`${getUserHomePath(currentUser)}/akun`);
                                      setAccountOpen(false);
                                    }}
                                  className="w-full flex items-start gap-3 px-3 py-2.5 rounded-xl hover:bg-[#F9FAFB] transition-colors text-left group cursor-pointer"
                                >
                                  <Users className="w-4 h-4 text-[#667085] group-hover:text-[#101828] transition-colors mt-0.5 shrink-0" />
                                  <div className="min-w-0">
                                    <div className="text-sm font-semibold text-[#101828] leading-snug">
                                      Manajemen Akun
                                    </div>
                                    <div className="text-xs text-[#667085] mt-0.5 truncate">
                                      Kelola role &amp; status pengguna
                                    </div>
                                  </div>
                                </button>
                              )}

                              {hasPermission(currentUser, 'articles:manage') && (
                                <>
                                  <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => {
                                      onNavigate(`${getUserHomePath(currentUser)}/artikel`);
                                      setAccountOpen(false);
                                    }}
                                    className="w-full flex items-start gap-3 px-3 py-2.5 rounded-xl hover:bg-[#F9FAFB] transition-colors text-left group cursor-pointer"
                                  >
                                    <FileText className="w-4 h-4 text-[#667085] group-hover:text-[#101828] transition-colors mt-0.5 shrink-0" />
                                    <div className="min-w-0">
                                      <div className="text-sm font-semibold text-[#101828] leading-snug">
                                        Manajemen Artikel
                                      </div>
                                      <div className="text-xs text-[#667085] mt-0.5 truncate">
                                        Tayang, draf &amp; banner utama
                                      </div>
                                    </div>
                                  </button>

                                  <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => {
                                      onNavigate(`${getUserHomePath(currentUser)}/konfirmasi-artikel`);
                                      setAccountOpen(false);
                                    }}
                                    className="w-full flex items-start gap-3 px-3 py-2.5 rounded-xl hover:bg-[#F9FAFB] transition-colors text-left group cursor-pointer"
                                  >
                                    <ClipboardCheck className="w-4 h-4 text-[#667085] group-hover:text-[#101828] transition-colors mt-0.5 shrink-0" />
                                    <div className="min-w-0">
                                      <div className="text-sm font-semibold text-[#101828] leading-snug">
                                        Konfirmasi Artikel
                                      </div>
                                      <div className="text-xs text-[#667085] mt-0.5 truncate">
                                        Moderasi kiriman artikel pembaca
                                      </div>
                                    </div>
                                  </button>
                                </>
                              )}

                              {hasPermission(currentUser, 'ads:manage') && (
                                <>
                                  <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => {
                                      setAccountOpen(false);
                                      if (onOpenAdminAdManager) {
                                        onOpenAdminAdManager();
                                      } else {
                                        onNavigate(`${getUserHomePath(currentUser)}/iklan`);
                                      }
                                    }}
                                    className="w-full flex items-start gap-3 px-3 py-2.5 rounded-xl hover:bg-[#F9FAFB] transition-colors text-left group cursor-pointer"
                                  >
                                    <Megaphone className="w-4 h-4 text-[#14083F] mt-0.5 shrink-0" />
                                    <div className="min-w-0">
                                      <div className="text-sm font-semibold text-[#101828] leading-snug">
                                        Kelola Iklan &amp; Pembayaran
                                      </div>
                                      <div className="text-xs text-[#667085] mt-0.5 truncate">
                                        Approval sponsor, Midtrans DB &amp; rotasi
                                      </div>
                                    </div>
                                  </button>

                                  <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => {
                                      onNavigate(`${getUserHomePath(currentUser)}/iklan`);
                                      setAccountOpen(false);
                                    }}
                                    className="w-full flex items-start gap-3 px-3 py-2.5 rounded-xl hover:bg-[#F9FAFB] transition-colors text-left group cursor-pointer"
                                  >
                                    <Megaphone className="w-4 h-4 text-[#667085] group-hover:text-[#101828] transition-colors mt-0.5 shrink-0" />
                                    <div className="min-w-0">
                                      <div className="text-sm font-semibold text-[#101828] leading-snug">
                                        Iklan &amp; Promo
                                      </div>
                                      <div className="text-xs text-[#667085] mt-0.5 truncate">
                                        Banner, popup &amp; laporan klik
                                      </div>
                                    </div>
                                  </button>
                                </>
                              )}

                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setAccountOpen(false);
                                  if (onOpenPaywallSettings) {
                                    onOpenPaywallSettings();
                                  } else {
                                    onNavigate(`${getUserHomePath(currentUser)}?open=paywall`);
                                  }
                                }}
                                className="w-full flex items-start gap-3 px-3 py-2.5 rounded-xl hover:bg-[#F9FAFB] transition-colors text-left group cursor-pointer"
                              >
                                <SlidersHorizontal className="w-4 h-4 text-[#667085] group-hover:text-[#101828] transition-colors mt-0.5 shrink-0" />
                                <div className="min-w-0">
                                  <div className="text-sm font-semibold text-[#101828] leading-snug">
                                    Pengaturan Paywall
                                  </div>
                                  <div className="text-xs text-[#667085] mt-0.5 truncate">
                                    Batas baca artikel gratis sebelum login
                                  </div>
                                </div>
                              </button>

                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  onOpenCreate();
                                  setAccountOpen(false);
                                }}
                                className="w-full flex items-start gap-3 px-3 py-2.5 rounded-xl hover:bg-[#F9FAFB] transition-colors text-left group cursor-pointer"
                              >
                                <PenSquare className="w-4 h-4 text-[#667085] group-hover:text-[#101828] transition-colors mt-0.5 shrink-0" />
                                <div className="min-w-0">
                                  <div className="text-sm font-semibold text-[#101828] leading-snug">
                                    Tulis Artikel
                                  </div>
                                  <div className="text-xs text-[#667085] mt-0.5 truncate">
                                    Buat &amp; terbitkan tulisan baru
                                  </div>
                                </div>
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  onNavigate('/dashboard');
                                  setAccountOpen(false);
                                }}
                                className="w-full flex items-start gap-3 px-3 py-2.5 rounded-xl hover:bg-[#F9FAFB] transition-colors text-left group cursor-pointer"
                              >
                                <LayoutDashboard className="w-4 h-4 text-[#667085] group-hover:text-[#101828] transition-colors mt-0.5 shrink-0" />
                                <div className="min-w-0">
                                  <div className="text-sm font-semibold text-[#101828] leading-snug">
                                    Dashboard
                                  </div>
                                  <div className="text-xs text-[#667085] mt-0.5 truncate">
                                    Buat artikel &amp; lihat jumlah pembaca
                                  </div>
                                </div>
                              </button>

                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  onNavigate('/dashboard/tulis');
                                  setAccountOpen(false);
                                }}
                                className="w-full flex items-start gap-3 px-3 py-2.5 rounded-xl hover:bg-[#F9FAFB] transition-colors text-left group cursor-pointer"
                              >
                                <PenSquare className="w-4 h-4 text-[#667085] group-hover:text-[#101828] transition-colors mt-0.5 shrink-0" />
                                <div className="min-w-0">
                                  <div className="text-sm font-semibold text-[#101828] leading-snug">
                                    Tulis Artikel
                                  </div>
                                  <div className="text-xs text-[#667085] mt-0.5 truncate">
                                    Kirim tulisan baru ke redaksi
                                  </div>
                                </div>
                              </button>

                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  onNavigate('/dashboard/artikel');
                                  setAccountOpen(false);
                                }}
                                className="w-full flex items-start gap-3 px-3 py-2.5 rounded-xl hover:bg-[#F9FAFB] transition-colors text-left group cursor-pointer"
                              >
                                <FileText className="w-4 h-4 text-[#667085] group-hover:text-[#101828] transition-colors mt-0.5 shrink-0" />
                                <div className="min-w-0">
                                  <div className="text-sm font-semibold text-[#101828] leading-snug">
                                    Artikel Saya &amp; Views
                                  </div>
                                  <div className="text-xs text-[#667085] mt-0.5 truncate">
                                    Pantau status moderasi &amp; pembaca
                                  </div>
                                </div>
                              </button>
                            </>
                          )}

                          <div className="my-1 border-t border-[#F2F4F7]" />

                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setAccountOpen(false);
                              onLogout();
                            }}
                            className="w-full flex items-start gap-3 px-3 py-2.5 rounded-xl hover:bg-rose-50/70 transition-colors text-left group cursor-pointer"
                          >
                            <LogOut className="w-4 h-4 text-[#667085] group-hover:text-rose-600 transition-colors mt-0.5 shrink-0" />
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-[#101828] group-hover:text-rose-700 leading-snug">
                                Keluar
                              </div>
                              <div className="text-xs text-[#667085] mt-0.5 truncate">
                                Akhiri sesi akun saat ini
                              </div>
                            </div>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
                <button
                  type="button"
                  onClick={onLogout}
                  className="p-2 text-[#475467] hover:text-rose-600 hover:bg-rose-50 rounded-full transition-colors cursor-pointer"
                  title="Keluar dari akun"
                  aria-label="Keluar dari akun"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onNavigate('/login')}
                  className="text-[15px] font-semibold text-[#475467] hover:text-[#101828] px-3 py-2 transition-colors cursor-pointer whitespace-nowrap"
                >
                  Masuk
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/register')}
                  className="text-[15px] font-semibold text-white bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] px-5 py-2.5 rounded-full transition-all duration-150 shadow-xs hover:shadow-sm cursor-pointer active:scale-95 whitespace-nowrap"
                >
                  Daftar
                </button>
              </>
            )}
          </div>

          {/* Mobile & Tablet (< md) Controls */}
          <div
            className={`md:hidden flex items-center gap-1.5 transition-all ease-out ${
              isCollapsed ? 'opacity-0 scale-95 duration-150 pointer-events-none' : 'opacity-100 scale-100 duration-300'
            }`}
          >
            {currentUser && !isPreview && authToken && (
              <NotificationBell
                authToken={authToken}
                onNavigate={onNavigate}
                buttonClassName="relative min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full text-[#101828] hover:bg-[#F9FAFB] active:bg-gray-100 transition-colors cursor-pointer"
              />
            )}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-[#101828] hover:bg-[#F9FAFB] active:bg-gray-100 transition-colors cursor-pointer"
              aria-label={mobileMenuOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile & Tablet Slide-Over Drawer (< md) */}
      {mobileMenuOpen && !isCollapsed && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Menu Navigasi Mobile"
          className="md:hidden fixed inset-0 z-50 flex justify-end pointer-events-auto"
        >
          {/* Dimmed Backdrop */}
          <div
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
            className="fixed inset-0 bg-[#101828]/45 backdrop-blur-xs"
          />

          {/* Compact Right Drawer (75% width) */}
          <aside className="relative z-10 w-[75vw] max-w-[290px] h-dvh bg-white border-l border-[#EAECF0] shadow-2xl flex flex-col">
            {/* Drawer Header */}
            <div className="px-3.5 py-3 border-b border-[#EAECF0] flex items-center justify-between gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  onGoHome();
                  setMobileMenuOpen(false);
                }}
                className="flex items-center gap-2 cursor-pointer"
              >
                <img
                  src={cms.brand.logoUrl || '/logo.png'}
                  alt={cms.brand.siteName}
                  className={
                    cms.brand.logoMode === 'wide'
                      ? 'h-10 w-auto max-w-[210px] object-contain'
                      : 'h-6 w-auto max-w-[100px] object-contain'
                  }
                />
                {cms.brand.logoMode !== 'wide' && (
                  <span className="font-bold text-sm tracking-tight text-[#101828]">
                    {cms.brand.sidebarTitle}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Tutup menu"
                className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg text-[#475467] hover:text-[#101828] hover:bg-[#F2F4F7] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3">
              {/* Compact Search */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#667085]" />
                <input
                  type="text"
                  placeholder="Cari artikel..."
                  value={searchQuery}
                  onChange={(e) => onSearch(e.target.value)}
                  className="w-full min-h-[36px] pl-8.5 pr-7 py-1 text-xs bg-[#F9FAFB] border border-[#EAECF0] focus:border-[#101828] focus:bg-white rounded-xl outline-none text-[#101828] placeholder-[#98A2B3]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => onSearch('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#667085] hover:text-[#101828]"
                    aria-label="Hapus pencarian"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              {/* Logged-in Compact Profile Shortcut */}
              {currentUser && (
                <button
                  type="button"
                  onClick={() => {
                    onNavigate('/profile');
                    setMobileMenuOpen(false);
                  }}
                  className="flex items-center gap-2.5 w-full px-2.5 py-2 rounded-xl bg-[#F9FAFB] hover:bg-[#F2F4F7] border border-[#EAECF0] text-left cursor-pointer transition-colors"
                >
                  <span className="relative shrink-0">
                    <span
                      className={`w-7 h-7 rounded-full overflow-hidden bg-[#101828] text-white flex items-center justify-center text-[11px] font-bold ${
                        currentUser.subscriptionTier === 'premium' ? 'ring-2 ring-amber-400' : ''
                      }`}
                    >
                      {currentUser.avatar && !avatarError ? (
                        <img
                          src={currentUser.avatar}
                          alt={currentUser.name}
                          onError={() => setAvatarError(true)}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        currentUser.name.charAt(0).toUpperCase()
                      )}
                    </span>
                    {currentUser.subscriptionTier === 'premium' && (
                      <span
                        aria-hidden="true"
                        className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-white border border-amber-300 flex items-center justify-center"
                      >
                        <Crown className="w-2 h-2 text-amber-500 fill-amber-400" />
                      </span>
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-[#101828] flex items-center gap-0.5 min-w-0">
                      <span className="truncate">{currentUser.name}</span>
                      <VerifiedAuthorBadge verified={currentUser.verified} size="sm" tooltipAlign="left" />
                    </div>
                    <div className="text-[10px] text-[#667085] truncate">
                      {formatRoleLabel(currentUser.role)} • Profil Saya
                    </div>
                  </div>
                </button>
              )}

              {/* Primary Navigation (3-column quick actions) */}
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onGoHome();
                    setMobileMenuOpen(false);
                  }}
                  className={`min-h-[36px] px-2.5 py-1.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 border cursor-pointer transition-colors ${
                    activeKey === 'home'
                      ? 'bg-[#101828] text-white border-[#101828]'
                      : 'bg-white text-[#344054] border-[#EAECF0] hover:bg-[#F9FAFB]'
                  }`}
                >
                  <span>Beranda</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onSelectPopular();
                    setMobileMenuOpen(false);
                  }}
                  className={`min-h-[36px] px-2.5 py-1.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 border cursor-pointer transition-colors ${
                    activeKey === 'popular'
                      ? 'bg-[#101828] text-white border-[#101828]'
                      : 'bg-white text-[#344054] border-[#EAECF0] hover:bg-[#F9FAFB]'
                  }`}
                >
                  <TrendingUp className="w-3.5 h-3.5" />
                  <span>Terpopuler</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onNavigate('/reels');
                    setMobileMenuOpen(false);
                  }}
                  className={`min-h-[36px] px-2.5 py-1.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 border cursor-pointer transition-colors ${
                    typeof window !== 'undefined' &&
                    (window.location.pathname === '/reels' ||
                      window.location.pathname.startsWith('/reels/'))
                      ? 'bg-[#101828] text-white border-[#101828]'
                      : 'bg-white text-[#344054] border-[#EAECF0] hover:bg-[#F9FAFB]'
                  }`}
                >
                  <Clapperboard className="w-3.5 h-3.5" />
                  <span>Reels</span>
                </button>
              </div>

              {/* Compact Category Chips */}
              <div className="space-y-1.5">
                <div className="text-[10px] font-semibold text-[#667085] uppercase tracking-wider">
                  Kategori
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectCategory('View all');
                      setMobileMenuOpen(false);
                    }}
                    className={`min-h-[28px] px-2.5 py-0.5 rounded-full text-[11px] font-semibold border cursor-pointer transition-colors ${
                      activeKey === 'home' || activeKey === 'View all'
                        ? 'bg-[#101828] text-white border-[#101828]'
                        : 'bg-[#F9FAFB] text-[#344054] border-[#EAECF0] hover:bg-[#F2F4F7]'
                    }`}
                  >
                    Semua
                  </button>
                  {categories.map((cat) => {
                    const active = activeKey === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => {
                          onSelectCategory(cat);
                          setMobileMenuOpen(false);
                        }}
                        className={`min-h-[28px] px-2.5 py-0.5 rounded-full text-[11px] font-medium border cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#101828] text-white border-[#101828] font-semibold'
                            : 'bg-[#F9FAFB] text-[#344054] border-[#EAECF0] hover:bg-[#F2F4F7]'
                        }`}
                      >
                        {cat}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Compact Perusahaan & Sponsor Links (clean 2-column list) */}
              <div className="space-y-2 pt-2 border-t border-[#F2F4F7]">
                <div className="text-[10px] font-semibold text-[#667085] uppercase tracking-wider">
                  Informasi &amp; Layanan
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {[
                    { label: 'Tentang Kami', path: '/halaman/tentang-kami', icon: Building2 },
                    { label: 'Redaksi', path: '/halaman/redaksi', icon: Users },
                    { label: 'Kontak', path: '/halaman/kontak', icon: Mail },
                    { label: 'Kontributor', path: '/halaman/panduan-kontributor', icon: PenSquare },
                  ].map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.path}
                        type="button"
                        onClick={() => {
                          onNavigate(item.path);
                          setMobileMenuOpen(false);
                        }}
                        className="min-h-[32px] flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] font-medium text-[#344054] hover:bg-[#F9FAFB] cursor-pointer text-left"
                      >
                        <Icon className="w-3.5 h-3.5 text-[#667085] shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
                {onOpenApplyAd && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onOpenApplyAd();
                    }}
                    className="w-full min-h-[36px] flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-[#101828] bg-[#F9FAFB] hover:bg-[#F2F4F7] border border-[#EAECF0] cursor-pointer"
                  >
                    <Megaphone className="w-3.5 h-3.5" />
                    <span>Pasang Iklan &amp; Sponsor</span>
                  </button>
                )}
              </div>
            </div>

            {/* Sticky Bottom Auth / Dashboard Bar */}
            <div className="p-3 border-t border-[#EAECF0] bg-[#F9FAFB] shrink-0">
              {currentUser ? (
                <div className="grid grid-cols-2 gap-2">
                  {hasAdminPanelAccess(currentUser) ? (
                    <button
                      type="button"
                      onClick={() => {
                        onNavigate(getUserHomePath(currentUser));
                        setMobileMenuOpen(false);
                      }}
                      className="min-h-[38px] w-full flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold text-white bg-[#0C111D] rounded-xl hover:bg-[#1D2939] cursor-pointer"
                    >
                      <LayoutDashboard className="w-3.5 h-3.5" />
                      <span>{currentUser.role === 'super_admin' ? 'Super Admin' : 'Admin'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        onNavigate('/dashboard');
                        setMobileMenuOpen(false);
                      }}
                      className="min-h-[38px] w-full flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold text-white bg-[#0C111D] rounded-xl hover:bg-[#1D2939] cursor-pointer"
                    >
                      <LayoutDashboard className="w-3.5 h-3.5" />
                      <span>Dashboard</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onLogout();
                      setMobileMenuOpen(false);
                    }}
                    className="min-h-[38px] w-full text-center py-1.5 text-xs font-semibold text-rose-600 bg-white border border-rose-200 rounded-xl hover:bg-rose-50 cursor-pointer"
                  >
                    Keluar
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onNavigate('/login');
                      setMobileMenuOpen(false);
                    }}
                    className="min-h-[38px] w-full text-center py-1.5 text-xs font-semibold text-[#344054] bg-white border border-[#D0D5DD] rounded-xl hover:bg-[#F9FAFB] cursor-pointer"
                  >
                    Masuk
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onNavigate('/register');
                      setMobileMenuOpen(false);
                    }}
                    className="min-h-[38px] w-full text-center py-1.5 text-xs font-semibold text-white bg-[#0C111D] rounded-xl hover:bg-[#1D2939] cursor-pointer"
                  >
                    Daftar
                  </button>
                </div>
              )}
            </div>
          </aside>
        </div>
      )}
    </header>
  );
};
