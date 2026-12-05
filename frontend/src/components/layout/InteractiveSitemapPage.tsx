import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  ExternalLink,
  FileText,
  FolderTree,
  Scale,
  Search,
  User,
} from 'lucide-react';
import type { Article, Category } from '../../types';
import { INFO_PAGES } from './InfoPage';
import { useSiteCMS } from '../../context/SiteCMSContext';

interface InteractiveSitemapPageProps {
  articles: Article[];
  categories: Category[];
  onBack: () => void;
  onSelectArticle: (slug: string) => void;
  onSelectCategory: (cat: string) => void;
  onSelectAuthor: (identifier: string) => void;
  onNavigate: (path: string) => void;
}

const COMPANY_SLUGS = ['tentang-kami', 'redaksi', 'kontak', 'panduan-kontributor'];
const LEGAL_SLUGS = ['pedoman-media-siber', 'kebijakan-privasi', 'syarat-ketentuan', 'disclaimer'];

export const InteractiveSitemapPage: React.FC<InteractiveSitemapPageProps> = ({
  articles,
  categories,
  onBack,
  onSelectArticle,
  onSelectCategory,
  onSelectAuthor,
  onNavigate,
}) => {
  const cms = useSiteCMS();
  const [query, setQuery] = useState('');

  const publishedArticles = useMemo(
    () => articles.filter((a) => !a.status || a.status === 'published'),
    [articles]
  );

  const q = query.trim().toLowerCase();

  const filteredArticles = useMemo(() => {
    if (!q) return publishedArticles;
    return publishedArticles.filter(
      (a) =>
        a.title.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q) ||
        a.author.name.toLowerCase().includes(q) ||
        a.slug.toLowerCase().includes(q)
    );
  }, [publishedArticles, q]);

  const groupedByCategory = useMemo(() => {
    const map = new Map<string, Article[]>();
    for (const art of filteredArticles) {
      const cat = art.category || 'Lainnya';
      const arr = map.get(cat) || [];
      arr.push(art);
      map.set(cat, arr);
    }
    return Array.from(map.entries());
  }, [filteredArticles]);

  const authors = useMemo(() => {
    const seen = new Map<string, { ident: string; name: string; count: number }>();
    for (const a of publishedArticles) {
      const ident = (a.submittedBy || a.author.name || '').trim();
      if (!ident) continue;
      const key = ident.toLowerCase();
      const prev = seen.get(key);
      if (prev) {
        prev.count += 1;
      } else {
        seen.set(key, { ident, name: a.author.name, count: 1 });
      }
    }
    return Array.from(seen.values()).filter(
      (au) => !q || au.name.toLowerCase().includes(q)
    );
  }, [publishedArticles, q]);

  const pageTitle = (slug: string) =>
    cms.infoPages?.[slug]?.title || INFO_PAGES[slug]?.title || slug;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#475467] hover:text-[#101828] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Kembali ke Beranda
        </button>

        <a
          href="/sitemap.xml"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs font-mono font-semibold text-[#344054]"
        >
          XML Sitemap Index
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>

      {/* Header & Search */}
      <div className="rounded-3xl border border-[#EAECF0] bg-white p-6 sm:p-8 space-y-5">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-blue-50 text-[var(--brand-accent)] flex items-center justify-center shrink-0">
            <FolderTree className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#101828] tracking-tight">
              Peta Situs Interaktif
            </h1>
            <p className="text-sm text-[#475467] mt-1">
              Direktori lengkap seluruh halaman, kategori, artikel, penulis, dan informasi resmi {cms.brand.siteName}.
            </p>
          </div>
        </div>

        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-[#667085] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari judul artikel, kategori, atau penulis..."
            className="w-full pl-10 pr-4 py-2.5 text-sm bg-[#F9FAFB] border border-[#EAECF0] rounded-xl focus:outline-none focus:border-[var(--brand-accent)] focus:bg-white"
          />
        </div>
      </div>

      {/* Directory Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Halaman Utama & Perusahaan */}
        <section className="rounded-2xl border border-[#EAECF0] bg-white p-5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#101828]">
            <FileText className="w-4 h-4 text-[var(--brand-accent)]" />
            Halaman Utama &amp; Perusahaan
          </div>
          <ul className="space-y-2 text-sm text-[#344054]">
            <li>
              <button
                type="button"
                onClick={onBack}
                className="hover:text-[var(--brand-accent)] hover:underline font-medium cursor-pointer text-left"
              >
                Beranda Utama
              </button>
            </li>
            {COMPANY_SLUGS.map((slug) => (
              <li key={slug}>
                <button
                  type="button"
                  onClick={() => onNavigate(`/halaman/${slug}`)}
                  className="hover:text-[var(--brand-accent)] hover:underline font-medium cursor-pointer text-left"
                >
                  {pageTitle(slug)}
                </button>
              </li>
            ))}
          </ul>
        </section>

        {/* Legal & Kebijakan */}
        <section className="rounded-2xl border border-[#EAECF0] bg-white p-5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#101828]">
            <Scale className="w-4 h-4 text-[var(--brand-accent)]" />
            Kebijakan &amp; Legal
          </div>
          <ul className="space-y-2 text-sm text-[#344054]">
            {LEGAL_SLUGS.map((slug) => (
              <li key={slug}>
                <button
                  type="button"
                  onClick={() => onNavigate(`/halaman/${slug}`)}
                  className="hover:text-[var(--brand-accent)] hover:underline font-medium cursor-pointer text-left"
                >
                  {pageTitle(slug)}
                </button>
              </li>
            ))}
          </ul>
        </section>

        {/* Profil Penulis */}
        <section className="rounded-2xl border border-[#EAECF0] bg-white p-5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#101828]">
            <User className="w-4 h-4 text-[var(--brand-accent)]" />
            Profil Penulis ({authors.length})
          </div>
          <ul className="space-y-2 text-sm text-[#344054] max-h-48 overflow-y-auto pr-1">
            {authors.map((au) => (
              <li key={au.ident} className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onSelectAuthor(au.ident)}
                  className="hover:text-[var(--brand-accent)] hover:underline font-medium truncate cursor-pointer text-left"
                >
                  {au.name}
                </button>
                <span className="text-xs text-[#667085] shrink-0">{au.count} artikel</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {/* Kategori & Artikel */}
      <section className="rounded-2xl border border-[#EAECF0] bg-white p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-[#101828]">
            <BookOpen className="w-4 h-4 text-[var(--brand-accent)]" />
            Artikel Berdasarkan Kategori ({filteredArticles.length})
          </div>
          <span className="text-xs text-[#667085]">
            {categories.length} kategori terdaftar
          </span>
        </div>

        {groupedByCategory.length === 0 ? (
          <p className="text-sm text-[#667085]">Tidak ada artikel yang cocok dengan pencarian.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {groupedByCategory.map(([catName, catArticles]) => (
              <div key={catName} className="p-4 rounded-xl bg-[#F9FAFB] border border-[#EAECF0] space-y-2.5">
                <button
                  type="button"
                  onClick={() => onSelectCategory(catName)}
                  className="text-sm font-bold text-[#101828] hover:text-[var(--brand-accent)] cursor-pointer"
                >
                  {catName} ({catArticles.length})
                </button>
                <ul className="space-y-1.5 text-xs sm:text-sm text-[#344054]">
                  {catArticles.map((art) => (
                    <li key={art.id}>
                      <a
                        href={`/${art.slug}/`}
                        onClick={(e) => {
                          if (!e.ctrlKey && !e.metaKey && !e.shiftKey) {
                            e.preventDefault();
                            onSelectArticle(art.slug);
                          }
                        }}
                        className="hover:text-[var(--brand-accent)] hover:underline block truncate"
                      >
                        • {art.title}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
