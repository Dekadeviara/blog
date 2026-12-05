import React from 'react';
import { ArrowLeft, Mail, ShieldCheck, FileText, Building2, PenSquare } from 'lucide-react';
import { useSiteCMS } from '../../context/SiteCMSContext';
import { INFO_PAGES } from '../../data/infoPages';

export { INFO_PAGES, type InfoPageData, type InfoPageSection } from '../../data/infoPages';

interface InfoPageProps {
  slug: string;
  onBack: () => void;
  onNavigate: (path: string) => void;
  onOpenCreate: () => void;
}

export const InfoPage: React.FC<InfoPageProps> = ({
  slug,
  onBack,
  onNavigate,
  onOpenCreate,
}) => {
  const cms = useSiteCMS();
  const page = cms.infoPages?.[slug] || INFO_PAGES[slug];

  if (!page) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16 text-center space-y-4">
        <h1 className="text-2xl font-bold text-[#101828]">Halaman Tidak Ditemukan</h1>
        <p className="text-sm text-[#475467]">Halaman informasi yang Anda cari tidak tersedia.</p>
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] px-6 py-2 rounded-full bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-sm font-semibold cursor-pointer"
        >
          Kembali ke Beranda
        </button>
      </div>
    );
  }

  const Icon =
    page.slug === 'redaksi' || page.slug === 'tentang-kami'
      ? Building2
      : page.slug === 'panduan-kontributor'
        ? PenSquare
        : page.slug === 'kontak'
          ? Mail
          : page.slug === 'pedoman-media-siber' || page.slug === 'kebijakan-privasi'
            ? ShieldCheck
            : FileText;

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[40px] inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-[#EAECF0] bg-white hover:bg-[#F9FAFB] text-xs sm:text-sm font-semibold text-[#344054] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Kembali ke Beranda</span>
        </button>

        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F2F4F7] text-[#344054] text-xs font-semibold">
          <Icon className="w-3.5 h-3.5" />
          <span>{page.categoryLabel}</span>
        </span>
      </div>

      <header className="space-y-2.5 border-b border-[#EAECF0] pb-6">
        <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-[#101828]">
          {page.title}
        </h1>
        <p className="text-sm sm:text-base text-[#475467] leading-relaxed max-w-2xl">
          {page.subtitle}
        </p>
      </header>

      <div className="space-y-6">
        {page.sections.map((sec) => (
          <section
            key={sec.heading}
            className="bg-white rounded-2xl border border-[#EAECF0] p-5 sm:p-7 space-y-3"
          >
            <h2 className="text-base sm:text-lg font-bold text-[#101828]">{sec.heading}</h2>
            {sec.paragraphs.map((p, idx) => (
              <p key={idx} className="text-sm sm:text-[15px] text-[#475467] leading-relaxed">
                {p}
              </p>
            ))}
            {sec.bullets && sec.bullets.length > 0 && (
              <ul className="space-y-2 pt-1">
                {sec.bullets.map((item, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-2.5 text-sm sm:text-[15px] text-[#344054]"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-[#101828] mt-2 shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>

      {/* Bottom quick link box */}
      <div className="bg-[#F9FAFB] rounded-2xl border border-[#EAECF0] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-sm font-bold text-[#101828]">Ingin berkontribusi tulisan?</div>
          <div className="text-xs text-[#475467]">
            Kirim artikel langsung melalui menu Tulis Artikel dan pantau status moderasinya.
          </div>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenCreate}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs sm:text-sm font-semibold cursor-pointer"
          >
            <PenSquare className="w-3.5 h-3.5" />
            <span>Tulis Artikel</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/halaman/syarat-ketentuan')}
            className="min-h-[40px] px-4 py-2 rounded-full border border-[#D0D5DD] bg-white hover:bg-[#F2F4F7] text-xs sm:text-sm font-semibold text-[#344054] cursor-pointer"
          >
            Syarat Penulis
          </button>
        </div>
      </div>
    </div>
  );
};
