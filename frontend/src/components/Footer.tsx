import React from 'react';
import { PenSquare } from 'lucide-react';
import { INFO_PAGES } from './InfoPage';
import { useSiteCMS } from '../context/SiteCMSContext';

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
const headingClass = 'text-xs sm:text-sm font-semibold text-[#98A2B3] tracking-wider mb-4';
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
    <footer className="bg-[#F9FAFB] border-t border-[#EAECF0] pt-12 sm:pt-16 pb-10 sm:pb-12 mt-12 sm:mt-20">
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
                    className={
                      cms.brand.logoMode === 'wide'
                        ? 'h-11 sm:h-12 w-auto max-w-[240px] object-contain'
                        : 'h-8 w-auto max-w-[120px] object-contain'
                    }
                  />
                ) : (
                  <div className="w-7 h-7 rounded-lg bg-[#F2F4F7]" />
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
            <h4 className={headingClass}>{cms.footer.col1Title}</h4>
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
            <h4 className={headingClass}>{cms.footer.col2Title}</h4>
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
            <h4 className={headingClass}>{cms.footer.col3Title}</h4>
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
            <h4 className={headingClass}>{cms.footer.col4Title}</h4>
            <ul className={listClass}>{KEBIJAKAN.map(pageLink)}</ul>
          </div>
        </div>

        {/* Bottom Bar: Copyright + Social Icon Buttons */}
        <div className="pt-6 sm:pt-8 mt-2 sm:mt-4 border-t border-[#EAECF0] flex flex-col-reverse sm:flex-row items-center justify-between gap-5 text-center sm:text-left">
          <p className="text-sm sm:text-[15px] text-[#667085] font-normal">
            © {year} {cms.brand.siteName}. {cms.footer.copyrightText}
          </p>

          <div className="flex items-center gap-2">
            {/* Twitter / X */}
            {cms.footer.twitterUrl && (
              <a
                href={cms.footer.twitterUrl}
                target="_blank"
                rel="noreferrer"
                className="w-10 h-10 rounded-lg border border-[#EAECF0] bg-white text-[#667085] hover:text-[#101828] hover:border-gray-300 flex items-center justify-center transition-all shadow-2xs"
                title="Twitter"
                aria-label="Twitter"
              >
                <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                </svg>
              </a>
            )}

            {/* GitHub */}
            {cms.footer.githubUrl && (
              <a
                href={cms.footer.githubUrl}
                target="_blank"
                rel="noreferrer"
                className="w-10 h-10 rounded-lg border border-[#EAECF0] bg-white text-[#667085] hover:text-[#101828] hover:border-gray-300 flex items-center justify-center transition-all shadow-2xs"
                title="GitHub"
                aria-label="GitHub"
              >
                <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                  <path fillRule="evenodd" clipRule="evenodd" d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" />
                </svg>
              </a>
            )}

            {/* LinkedIn */}
            {cms.footer.linkedinUrl && (
              <a
                href={cms.footer.linkedinUrl}
                target="_blank"
                rel="noreferrer"
                className="w-10 h-10 rounded-lg border border-[#EAECF0] bg-white text-[#667085] hover:text-[#101828] hover:border-gray-300 flex items-center justify-center transition-all shadow-2xs"
                title="LinkedIn"
                aria-label="LinkedIn"
              >
                <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                  <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" />
                </svg>
              </a>
            )}
          </div>
        </div>
      </div>
    </footer>
  );
};
