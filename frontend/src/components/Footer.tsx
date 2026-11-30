import React, { useState } from 'react';
import { PenSquare } from 'lucide-react';
import { INFO_PAGES } from './InfoPage';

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
  const [email, setEmail] = useState('');
  const [subscribed, setSubscribed] = useState(false);

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) return;
    try {
      await fetch('/api/subscribers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, source: 'footer' }),
      });
    } catch {
      // keep UX smooth
    }
    setSubscribed(true);
    setTimeout(() => {
      setEmail('');
      setSubscribed(false);
    }, 4000);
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
    const page = INFO_PAGES[slug];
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
    <footer className="bg-[#F9FAFB] border-t border-[#EAECF0] pt-12 sm:pt-20 pb-10 sm:pb-12 mt-12 sm:mt-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Newsletter strip */}
        <div
          id="footer-cta"
          className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6 sm:gap-8 pb-10 sm:pb-16 border-b border-[#EAECF0] scroll-mt-24"
        >
          <div className="max-w-xl">
            <h2 className="text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-[#101828]">
              Artikel terbaru, langsung ke email kamu
            </h2>
            <p className="text-sm sm:text-lg text-[#475467] mt-2 font-normal">
              Dapatkan notifikasi gratis setiap ada artikel terbaru dari Polindra. Bisa berhenti kapan saja.
            </p>
          </div>

          <div className="w-full lg:w-auto">
            <form
              onSubmit={handleSubscribe}
              className="flex items-center w-full max-w-md bg-white border border-[#D0D5DD] rounded-full p-1.5 pl-4 shadow-xs focus-within:ring-2 focus-within:ring-[#101828]/10 focus-within:border-[#101828] transition-all"
            >
              <label htmlFor="footer-newsletter-email" className="sr-only">
                Alamat email
              </label>
              <input
                id="footer-newsletter-email"
                type="email"
                placeholder="Alamat email kamu"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full min-w-0 text-base sm:text-sm text-[#101828] placeholder-[#667085] bg-transparent outline-none pr-2 sm:pr-3"
                required
              />
              <button
                type="submit"
                className="min-h-[40px] sm:min-h-[44px] bg-[#0C111D] hover:bg-[#1D2939] text-white text-sm font-semibold px-4 sm:px-5 py-2 sm:py-2.5 rounded-full transition-all flex-shrink-0 cursor-pointer active:scale-95 shadow-xs"
              >
                Ikuti Update
              </button>
            </form>
            {subscribed && (
              <p className="text-xs text-emerald-600 font-medium mt-2 pl-4" role="status">
                ✓ Terima kasih! Kamu akan menerima notifikasi artikel terbaru.
              </p>
            )}
          </div>
        </div>

        {/* Links: Brand + Kanal + Jelajahi + Perusahaan + Kebijakan */}
        <div className="pt-10 sm:pt-16 pb-10 sm:pb-12 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-x-6 gap-y-8 sm:gap-10">
          {/* Brand Info */}
          <div className="col-span-2 sm:col-span-4 lg:col-span-2 space-y-4 lg:pr-8">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 flex items-center justify-center flex-shrink-0">
                <img src="/polindra.png" alt="Polindra" className="w-full h-full object-contain" />
              </div>
              <span className="font-bold text-[18px] text-[#101828] tracking-tight">Polindra</span>
            </div>
            <p className="text-sm text-[#475467] leading-relaxed max-w-sm font-normal">
              Kanal berita, riset, dan tulisan dari redaksi serta pembaca Polindra. Setiap tulisan kiriman
              pembaca diperiksa redaksi sebelum tayang.
            </p>
            <button
              type="button"
              onClick={onOpenCreate}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-full border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-sm font-semibold text-[#101828] transition-colors cursor-pointer"
            >
              <PenSquare className="w-3.5 h-3.5" />
              <span>Kirim Tulisan</span>
            </button>
          </div>

          {/* Kanal */}
          <div>
            <h4 className={headingClass}>Kanal</h4>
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
            <h4 className={headingClass}>Jelajahi</h4>
            <ul className={listClass}>
              <li>
                <a {...routeLink('/', onGoHome)} className={linkClass}>
                  Beranda
                </a>
              </li>
              <li>
                <a {...routeLink('/', onSelectPopular)} className={linkClass}>
                  Terpopuler
                </a>
              </li>
              <li>
                <a {...routeLink('/write', onOpenCreate)} className={linkClass}>
                  Tulis Artikel
                </a>
              </li>
              {!isLoggedIn && (
                <>
                  <li>
                    <a {...routeLink('/login', () => onNavigate('/login'))} className={linkClass}>
                      Masuk
                    </a>
                  </li>
                  <li>
                    <a {...routeLink('/register', () => onNavigate('/register'))} className={linkClass}>
                      Daftar
                    </a>
                  </li>
                </>
              )}
            </ul>
          </div>

          {/* Perusahaan */}
          <div>
            <h4 className={headingClass}>Perusahaan</h4>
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
            <h4 className={headingClass}>Kebijakan</h4>
            <ul className={listClass}>{KEBIJAKAN.map(pageLink)}</ul>
          </div>
        </div>

        {/* Bottom Bar: Copyright + Social Icon Buttons */}
        <div className="pt-6 sm:pt-8 mt-2 sm:mt-4 border-t border-[#EAECF0] flex flex-col-reverse sm:flex-row items-center justify-between gap-5 text-center sm:text-left">
          <p className="text-sm sm:text-[15px] text-[#667085] font-normal">
            © {year} Polindra. Hak cipta dilindungi undang-undang.
          </p>

          <div className="flex items-center gap-2">
            {/* Twitter / X */}
            <a
              href="https://twitter.com"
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

            {/* GitHub */}
            <a
              href="https://github.com"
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

            {/* Peace / AngelList */}
            <a
              href="#angellist"
              onClick={(e) => e.preventDefault()}
              className="w-10 h-10 rounded-lg border border-[#EAECF0] bg-white text-[#667085] hover:text-[#101828] hover:border-gray-300 flex items-center justify-center transition-all shadow-2xs"
              title="AngelList"
              aria-label="AngelList"
            >
              <svg className="w-4 h-4 fill-none stroke-current stroke-2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M14.828 14.828a4 4 0 01-5.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </a>

            {/* Dribbble */}
            <a
              href="https://dribbble.com"
              target="_blank"
              rel="noreferrer"
              className="w-10 h-10 rounded-lg border border-[#EAECF0] bg-white text-[#667085] hover:text-[#101828] hover:border-gray-300 flex items-center justify-center transition-all shadow-2xs"
              title="Dribbble"
              aria-label="Dribbble"
            >
              <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                <path fillRule="evenodd" clipRule="evenodd" d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10c5.51 0 10-4.48 10-10S17.51 2 12 2zm6.605 4.61a8.502 8.502 0 011.93 5.314c-.281-.054-3.101-.629-5.943-.271-.065-.141-.12-.293-.184-.445a25.416 25.416 0 00-.565-1.238c3.67-1.477 4.662-3.238 4.762-3.36zm-6.605-3.11c2.18 0 4.17.82 5.69 2.18-.12.18-1.07 1.83-4.63 3.23-1.73-3.16-3.66-5.18-3.79-5.32 1.48-.68 3.14-1.09 4.73-1.09zm-6.48 2.21c.14.13 2.05 2.12 3.79 5.23-2.37.7-4.99.74-6.31.72a8.53 8.53 0 012.52-5.95zm-2.02 7.79c1.19.01 3.96-.02 6.49-.81.27.56.52 1.14.74 1.71-3.63 1.15-5.32 3.66-5.46 3.86a8.504 8.504 0 01-1.77-4.76zm9.03 8c-2.02 0-3.89-.72-5.36-1.92.14-.22 1.63-2.45 5.25-3.64.83 2.19 1.25 4.31 1.34 4.8-.4.48-.82.76-1.23.76zm3.32-1.34c-.11-.47-.53-2.48-1.32-4.61 2.65-.4 4.96.28 5.25.37a8.532 8.532 0 01-3.93 4.24z" />
              </svg>
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
};
