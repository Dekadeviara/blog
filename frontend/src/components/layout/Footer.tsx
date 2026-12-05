import React, { useState } from 'react';
import { PenSquare, Mail, MessageCircle, Link as LinkIcon, Check } from 'lucide-react';
import { INFO_PAGES } from '../../data/infoPages';
import { useSiteCMS } from '../../context/SiteCMSContext';

interface FooterProps {
  categories: string[];
  onNavigate: (path: string) => void;
  onGoHome: () => void;
  onSelectCategory: (cat: string) => void;
  onSelectPopular: () => void;
  onOpenCreate: () => void;
  onOpenApplyAd?: () => void;
  onOpenAdReport?: () => void;
  isLoggedIn: boolean;
}

const linkClass = 'hover:text-[#101828] transition-colors';
const headingClass = 'text-xs sm:text-sm font-semibold text-[#475467] tracking-wider mb-4';
const listClass = 'space-y-3 text-sm sm:text-[15px] font-semibold text-[#475467]';

const PERUSAHAAN = ['tentang-kami', 'redaksi', 'kontak', 'panduan-kontributor'];
const KEBIJAKAN = ['pedoman-media-siber', 'kebijakan-privasi', 'syarat-ketentuan', 'disclaimer'];

export const Footer: React.FC<FooterProps> = ({
  categories,
  onNavigate,
  onGoHome,
  onSelectCategory,
  onSelectPopular,
  onOpenCreate,
  onOpenApplyAd,
  onOpenAdReport,
  isLoggedIn,
}) => {
  const cms = useSiteCMS();
  const [copiedLink, setCopiedLink] = useState(false);

  const siteUrl = typeof window !== 'undefined' ? window.location.origin : 'https://www.sardeka.my.id';
  const shareText = encodeURIComponent(`${cms.brand.siteName} — ${cms.footer.description}`);
  const encodedSiteUrl = encodeURIComponent(siteUrl);

  const handleCopySiteLink = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(siteUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    }
  };
  // Anchor tetap punya href asli (bisa dibuka di tab baru / dibaca crawler), klik biasa pakai router SPA.
  const routeLink = (href: string, action: () => void) => ({
    href,
    onClick: (e: React.MouseEvent<HTMLAnchorElement>) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      action();
    },
  });

  const pageLink = (slug: string) => {
    const page = cms.infoPages?.[slug] || INFO_PAGES[slug];
    if (!page) return null;
    return (
      <li key={slug}>
        <a {...routeLink(`/halaman/${slug}`, () => onNavigate(`/halaman/${slug}`))} className={linkClass}>
          {page.title}
        </a>
      </li>
    );
  };

  const year = new Date().getFullYear();

  return (
    <footer className="cv-auto bg-[#F9FAFB] border-t border-[#EAECF0] pt-12 sm:pt-16 pb-10 sm:pb-12 mt-12 sm:mt-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Links: Brand + Kanal + Jelajahi + Perusahaan + Kebijakan */}
        <div className="pb-10 sm:pb-12 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-x-6 gap-y-8 sm:gap-10">
          {/* Brand Info */}
          <div className="col-span-2 sm:col-span-4 lg:col-span-2 space-y-4 lg:pr-8">
            <div className="flex items-center gap-2.5">
              <div
                className={`min-w-[32px] flex items-center justify-center flex-shrink-0 ${
                  cms.brand.logoMode === 'wide' ? 'h-11 sm:h-12' : 'h-8'
                }`}
              >
                {cms.brand.logoUrl ? (
                  <img
                    src={cms.brand.logoUrl}
                    alt={cms.brand.siteName}
                    width={cms.brand.logoMode === 'wide' ? 180 : 32}
                    height={cms.brand.logoMode === 'wide' ? 48 : 32}
                    loading="lazy"
                    decoding="async"
                    className={
                      cms.brand.logoMode === 'wide'
                        ? 'h-11 sm:h-12 w-auto max-w-[240px] object-contain'
                        : 'h-8 w-auto max-w-[120px] object-contain'
                    }
                  />
                ) : (
                  <span className="font-bold text-base text-[#101828]">{cms.brand.siteName}</span>
                )}
              </div>
              {cms.brand.logoMode !== 'wide' && (
                <span className="font-bold text-[18px] text-[#101828] tracking-tight">{cms.brand.siteName}</span>
              )}
            </div>
            <p className="text-sm text-[#475467] leading-relaxed max-w-sm font-normal">
              {cms.footer.description}
            </p>
            <button
              type="button"
              onClick={onOpenCreate}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-full border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-sm font-semibold text-[#101828] transition-colors cursor-pointer"
            >
              <PenSquare className="w-3.5 h-3.5" />
              <span>{cms.footer.ctaLabel}</span>
            </button>
          </div>

          {/* Kanal */}
          <div>
            <h2 className={headingClass}>{cms.footer.col1Title}</h2>
            <ul className={listClass}>
              {categories.slice(0, 6).map((cat) => (
                <li key={cat}>
                  <a {...routeLink('/', () => onSelectCategory(cat))} className={`${linkClass} block truncate`} title={cat}>
                    {cat}
                  </a>
                </li>
              ))}
              <li>
                <a {...routeLink('/', () => onSelectCategory('View all'))} className={linkClass}>
                  Semua Artikel
                </a>
              </li>
            </ul>
          </div>

          {/* Jelajahi */}
          <div>
            <h2 className={headingClass}>{cms.footer.col2Title}</h2>
            <ul className={listClass}>
              <li>
                <a {...routeLink('/', onGoHome)} className={linkClass}>
                  {cms.navbar.homeLabel}
                </a>
              </li>
              <li>
                <a {...routeLink('/', onSelectPopular)} className={linkClass}>
                  {cms.navbar.popularLabel}
                </a>
              </li>
              <li>
                <a {...routeLink('/peta-situs', () => onNavigate('/peta-situs'))} className={linkClass}>
                  Peta Situs
                </a>
              </li>
              <li>
                <a {...routeLink('/write', onOpenCreate)} className={linkClass}>
                  {cms.navbar.writeLabel}
                </a>
              </li>
              {!isLoggedIn && (
                <>
                  <li>
                    <a {...routeLink('/login', () => onNavigate('/login'))} className={linkClass}>
                      {cms.navbar.loginLabel}
                    </a>
                  </li>
                  <li>
                    <a {...routeLink('/register', () => onNavigate('/register'))} className={linkClass}>
                      {cms.navbar.registerLabel}
                    </a>
                  </li>
                </>
              )}
            </ul>
          </div>

          {/* Perusahaan */}
          <div>
            <h2 className={headingClass}>{cms.footer.col3Title}</h2>
            <ul className={listClass}>
              {PERUSAHAAN.map(pageLink)}
              {onOpenApplyAd && (
                <li>
                  <button
                    type="button"
                    onClick={onOpenApplyAd}
                    className={`${linkClass} cursor-pointer text-left`}
                  >
                    Pasang Iklan &amp; Sponsor
                  </button>
                </li>
              )}
              {onOpenAdReport && (
                <li>
                  <button
                    type="button"
                    onClick={onOpenAdReport}
                    className={`${linkClass} cursor-pointer text-left`}
                  >
                    Cek Laporan Iklan
                  </button>
                </li>
              )}
            </ul>
          </div>

          {/* Kebijakan */}
          <div>
            <h2 className={headingClass}>{cms.footer.col4Title}</h2>
            <ul className={listClass}>{KEBIJAKAN.map(pageLink)}</ul>
          </div>
        </div>

        {/* Bottom Bar: Copyright + Social Icon Buttons */}
        <div className="pt-6 sm:pt-8 mt-2 sm:mt-4 border-t border-[#EAECF0] flex flex-col-reverse sm:flex-row items-center justify-between gap-5 text-center sm:text-left">
          <p className="text-sm sm:text-[15px] text-[#667085] font-normal">
            © {year} {cms.brand.siteName}. {cms.footer.copyrightText}
          </p>

          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {/* X (Twitter) */}
            <a
              href={cms.footer.twitterUrl || `https://twitter.com/intent/tweet?text=${shareText}&url=${encodedSiteUrl}`}
              target="_blank"
              rel="noreferrer"
              className="w-10 h-10 rounded-full border border-[#EAECF0] bg-white hover:border-black hover:text-black flex items-center justify-center text-[#475467] hover:bg-gray-50 transition-all shadow-2xs"
              title="X (Twitter)"
              aria-label="X (Twitter)"
            >
              <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24">
                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
              </svg>
            </a>

            {/* WhatsApp */}
            <a
              href={`https://wa.me/?text=${shareText}%20${encodedSiteUrl}`}
              target="_blank"
              rel="noreferrer"
              className="w-10 h-10 rounded-full border border-[#EAECF0] bg-white hover:border-emerald-500 hover:text-emerald-600 flex items-center justify-center text-[#475467] hover:bg-emerald-50 transition-all shadow-2xs"
              title="WhatsApp"
              aria-label="Bagikan ke WhatsApp"
            >
              <MessageCircle className="w-4 h-4" />
            </a>

            {/* Threads */}
            <a
              href={`https://www.threads.net/intent/post?text=${shareText}%20${encodedSiteUrl}`}
              target="_blank"
              rel="noreferrer"
              className="w-10 h-10 rounded-full border border-[#EAECF0] bg-white hover:border-black hover:text-black flex items-center justify-center text-[#475467] hover:bg-gray-50 transition-all shadow-2xs"
              title="Threads"
              aria-label="Bagikan ke Threads"
            >
              <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12.186 24h-.007c-3.581-.024-6.334-1.205-8.184-3.509C2.35 18.44 1.5 15.586 1.472 12.01v-.017c.03-3.579.879-6.43 2.525-8.482C5.845 1.205 8.6.024 12.18 0h.014c2.746.02 5.043.725 6.826 2.098 1.677 1.29 2.858 3.13 3.509 5.467l-2.04.569c-1.104-3.96-3.898-5.984-8.304-6.015-2.91.022-5.11.936-6.54 2.717C4.307 6.504 3.616 8.914 3.589 12c.027 3.086.718 5.496 2.057 7.164 1.43 1.781 3.63 2.695 6.54 2.717 2.623-.02 4.358-.631 5.8-2.045 1.647-1.613 1.618-3.593 1.09-4.798-.31-.71-.873-1.3-1.634-1.75-.192 1.352-.622 2.446-1.284 3.272-.886 1.102-2.14 1.704-3.73 1.79-1.202.065-2.361-.218-3.259-.801-1.063-.689-1.685-1.74-1.752-2.964-.065-1.19.408-2.285 1.33-3.082.88-.76 2.119-1.207 3.583-1.291a13.853 13.853 0 0 1 3.02.142c-.126-.742-.375-1.332-.75-1.757-.513-.586-1.308-.883-2.359-.89h-.029c-.844 0-1.992.232-2.721 1.32L7.734 7.847c.98-1.454 2.568-2.256 4.478-2.256h.044c3.194.02 5.097 1.975 5.287 5.388.108.046.216.094.321.142 1.49.7 2.58 1.761 3.154 3.07.797 1.82.871 4.79-1.548 7.158-1.85 1.81-4.094 2.628-7.277 2.65Zm1.003-11.69c-.242 0-.487.007-.739.021-1.836.103-2.98.946-2.916 2.143.067 1.256 1.452 1.839 2.784 1.767 1.224-.065 2.818-.543 3.086-3.71a10.5 10.5 0 0 0-2.215-.221Z" />
              </svg>
            </a>

            {/* Email */}
            <a
              href={`mailto:?subject=${encodeURIComponent(cms.brand.siteName)}&body=${shareText}%20${encodedSiteUrl}`}
              className="w-10 h-10 rounded-full border border-[#EAECF0] bg-white hover:border-amber-500 hover:text-amber-600 flex items-center justify-center text-[#475467] hover:bg-amber-50 transition-all shadow-2xs"
              title="Email"
              aria-label="Bagikan via Email"
            >
              <Mail className="w-4 h-4" />
            </a>

            {/* Facebook */}
            <a
              href={`https://www.facebook.com/sharer/sharer.php?u=${encodedSiteUrl}`}
              target="_blank"
              rel="noreferrer"
              className="w-10 h-10 rounded-full border border-[#EAECF0] bg-white hover:border-[#1877F2] hover:text-[#1877F2] flex items-center justify-center text-[#475467] hover:bg-blue-50 transition-all shadow-2xs"
              title="Facebook"
              aria-label="Bagikan ke Facebook"
            >
              <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M22 12c0-5.523-4.477-10-10-10S2 6.477 2 12c0 4.991 3.657 9.128 8.438 9.878v-6.987h-2.54V12h2.54V9.797c0-2.506 1.492-3.89 3.777-3.89 1.094 0 2.238.195 2.238.195v2.46h-1.26c-1.243 0-1.63.771-1.63 1.562V12h2.773l-.443 2.89h-2.33v6.988C18.343 21.128 22 16.991 22 12Z" />
              </svg>
            </a>

            {/* Copy Link */}
            <button
              type="button"
              onClick={handleCopySiteLink}
              className="w-10 h-10 rounded-full border border-[#EAECF0] bg-white hover:border-[#101828] hover:text-[#101828] flex items-center justify-center text-[#475467] hover:bg-gray-50 transition-all cursor-pointer shadow-2xs"
              title={copiedLink ? 'Tautan disalin' : 'Salin tautan situs'}
              aria-label="Salin tautan situs"
            >
              {copiedLink ? <Check className="w-4 h-4 text-emerald-600" /> : <LinkIcon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
};
