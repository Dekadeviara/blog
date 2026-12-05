import React, { useMemo } from 'react';
import { BookOpen, Eye } from 'lucide-react';
import type { Article } from '../types';
import { formatRelativeTimeID } from '../utils/dateFormat';

interface LandingLatestNewsGridProps {
  articles: Article[];
  seriesCountMap?: Map<string, number>;
  onSelectArticle: (slug: string) => void;
}

export const LandingLatestNewsGrid: React.FC<LandingLatestNewsGridProps> = ({
  articles,
  seriesCountMap,
  onSelectArticle,
}) => {
  const sortedArticles = useMemo(() => {
    if (articles.length === 0) return [];
    return [...articles].sort(
      (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()
    );
  }, [articles]);

  if (sortedArticles.length === 0) return null;

  return (
    <section
      aria-labelledby="landing-latest-news-heading"
      className="w-full bg-[#FFFFFF] text-[#101828] border-t border-[#EAECF0] py-10 sm:py-12"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between gap-4 mb-6 sm:mb-7">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              aria-hidden="true"
              className="w-2.5 h-2.5 rounded-[2px] bg-[var(--brand-accent,#EA580C)] shrink-0"
            />
            <h2
              id="landing-latest-news-heading"
              className="text-xl sm:text-[26px] font-bold tracking-tight text-[#101828]"
            >
              Artikel Terbaru
            </h2>
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#F2F4F7] border border-[#EAECF0] text-[11px] font-medium text-[#475467]">
              {sortedArticles.length} artikel
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-8">
          {sortedArticles.map((art) => {
            const sCount = art.seriesSlug
              ? seriesCountMap?.get(art.seriesSlug.toLowerCase())
              : undefined;

            return (
              <a
                key={art.id}
                href={`/${art.slug}/`}
                onClick={(e) => {
                  if (!e.ctrlKey && !e.metaKey && !e.shiftKey) {
                    e.preventDefault();
                    onSelectArticle(art.slug);
                  }
                }}
                className="group block cursor-pointer"
              >
                <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl bg-[#F2F4F7] mb-3">
                  {art.coverImage ? (
                    <img
                      src={art.coverImage}
                      alt={art.coverAlt || art.title}
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300 ease-out"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-xs font-medium text-[#98A2B3]">
                      {art.category}
                    </div>
                  )}

                  {art.seriesSlug && (
                    <div className="absolute top-2.5 left-2.5 z-10">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#14083F]/90 backdrop-blur-sm text-white text-[10px] font-bold shadow-xs">
                        <BookOpen className="w-2.5 h-2.5" />
                        <span>
                          {sCount && sCount > 1
                            ? `Series • ${sCount} Part`
                            : `Part ${art.seriesOrder || 1}`}
                        </span>
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs mb-1.5 min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-semibold text-[var(--brand-accent-hover,#C2410C)] truncate">
                      {art.category}
                    </span>
                    <span className="text-[#D0D5DD] shrink-0">|</span>
                    <span className="text-[#667085] whitespace-nowrap">
                      {formatRelativeTimeID(art.publishedAt)}
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] text-[#667085] shrink-0">
                    <Eye className="w-3 h-3 text-[#98A2B3]" />
                    {(art.views || 0).toLocaleString('id-ID')}
                  </span>
                </div>

                <h3 className="text-sm sm:text-[15px] font-bold text-[#101828] leading-snug line-clamp-2 group-hover:underline">
                  {art.title}
                </h3>
              </a>
            );
          })}
        </div>
      </div>
    </section>
  );
};
