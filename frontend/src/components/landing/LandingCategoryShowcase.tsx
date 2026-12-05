import React, { useMemo } from 'react';
import { BookOpen, Eye } from 'lucide-react';
import type { Article, Category } from '../../types';
import { VerifiedAuthorBadge } from '../profile/VerifiedAuthorBadge';
import { AuthorAvatar } from '../profile/AuthorAvatar';
import { formatRelativeTimeID } from '../../utils/dateFormat';
import { optimizeImageUrl, buildImageSrcSet } from '../../utils/imageOptimize';

interface LandingCategoryShowcaseProps {
  articles: Article[];
  categories: Category[];
  seriesCountMap?: Map<string, number>;
  onSelectArticle: (slug: string) => void;
  onSelectCategory: (categoryName: string) => void;
  onSelectAuthor?: (identifier: string) => void;
  betweenFirstAndSecond?: React.ReactNode;
  afterLastCategory?: React.ReactNode;
}

interface CategoryShowcaseGroup {
  key: string;
  categoryName: string;
  featured: Article;
  sideItems: Article[];
}

export const LandingCategoryShowcase: React.FC<LandingCategoryShowcaseProps> = ({
  articles,
  categories,
  seriesCountMap,
  onSelectArticle,
  onSelectCategory,
  onSelectAuthor,
  betweenFirstAndSecond,
  afterLastCategory,
}) => {
  const sections = useMemo<CategoryShowcaseGroup[]>(() => {
    if (articles.length === 0) return [];

    const canonicalNameMap = new Map<string, string>();
    for (const cat of categories) {
      const lower = (cat.name || '').trim().toLowerCase();
      if (cat.id !== 'all' && lower && lower !== 'view all') {
        canonicalNameMap.set(lower, cat.name);
      }
    }

    const sorted = [...articles].sort(
      (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()
    );

    const orderedKeys: string[] = [];
    const grouped = new Map<string, Article[]>();

    for (const art of sorted) {
      const rawCat = (art.category || '').trim() || 'Umum';
      const key = rawCat.toLowerCase();
      let bucket = grouped.get(key);
      if (!bucket) {
        if (orderedKeys.length >= 5) continue;
        bucket = [];
        grouped.set(key, bucket);
        orderedKeys.push(key);
      }
      bucket.push(art);
    }

    return orderedKeys.map((key) => {
      const list = grouped.get(key)!;
      const categoryName = canonicalNameMap.get(key) || list[0].category || 'Umum';
      return {
        key,
        categoryName,
        featured: list[0],
        sideItems: list.slice(1, 6),
      };
    });
  }, [articles, categories]);

  const handleOpenArticle = (e: React.MouseEvent<HTMLAnchorElement>, slug: string) => {
    if (!e.ctrlKey && !e.metaKey && !e.shiftKey) {
      e.preventDefault();
      onSelectArticle(slug);
    }
  };

  const renderArticleMeta = (art: Article, showStats = true) => (
    <div className="flex items-center justify-between gap-2 text-xs mb-2 min-w-0">
      <div className="flex items-center gap-1.5 min-w-0">
        <span className="font-semibold text-[var(--brand-accent-hover,#C2410C)] truncate">
          {art.category}
        </span>
        <span className="text-[#D0D5DD] shrink-0">|</span>
        <span className="text-[#667085] whitespace-nowrap">
          {formatRelativeTimeID(art.publishedAt)}
        </span>
      </div>
      {showStats && (
        <span className="inline-flex items-center gap-2 text-[11px] text-[#667085] font-medium shrink-0">
          {art.readTime && <span>{art.readTime}</span>}
          <span className="inline-flex items-center gap-1">
            <Eye className="w-3.5 h-3.5 text-[#98A2B3]" />
            {(art.views || 0).toLocaleString('id-ID')}
          </span>
        </span>
      )}
    </div>
  );

  const renderAuthor = (art: Article) => (
    <div className="flex items-center gap-2 min-w-0">
      <AuthorAvatar
        src={art.author.avatar}
        name={art.author.name}
        sizeClass="w-6 h-6"
      />
      {onSelectAuthor ? (
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onSelectAuthor(art.submittedBy || art.author.name);
          }}
          className="min-h-[24px] inline-flex items-center text-xs sm:text-[13px] font-semibold text-[#101828] hover:underline truncate cursor-pointer text-left"
        >
          {art.author.name}
        </button>
      ) : (
        <span className="text-xs sm:text-[13px] font-semibold text-[#101828] truncate">
          {art.author.name}
        </span>
      )}
      <VerifiedAuthorBadge verified={art.author.verified} size="sm" tooltipAlign="left" />
    </div>
  );

  const renderFeaturedImage = (art: Article, extraClass = '') => {
    const sCount = art.seriesSlug ? seriesCountMap?.get(art.seriesSlug.toLowerCase()) : undefined;
    return (
      <div className={`relative aspect-[16/10] w-full overflow-hidden rounded-xl bg-[#F2F4F7] ${extraClass}`}>
        {art.coverImage ? (
          <img
            src={optimizeImageUrl(art.coverImage, 600, 65)}
            srcSet={buildImageSrcSet(art.coverImage, [360, 600, 840], 65)}
            sizes="(max-width: 768px) 360px, (max-width: 1024px) 600px, 680px"
            alt={art.coverAlt || art.title}
            width={600}
            height={375}
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500 ease-out"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-xs font-medium text-[#475467]">
            {art.category}
          </div>
        )}
        {art.seriesSlug && (
          <div className="absolute top-3 left-3 z-10">
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#14083F]/90 backdrop-blur-sm text-white text-[11px] font-bold shadow-xs">
              <BookOpen className="w-3 h-3" />
              <span>
                {sCount && sCount > 1 ? `Series • ${sCount} Part` : `Series Part ${art.seriesOrder || 1}`}
              </span>
            </span>
          </div>
        )}
      </div>
    );
  };

  const renderSeeAllButton = (categoryName: string, extraClass = '') => (
    <button
      type="button"
      onClick={() => onSelectCategory(categoryName)}
      className={`min-h-[42px] px-4 py-2.5 rounded-lg border border-[#E4E7EC] hover:border-[var(--brand-accent,#EA580C)] bg-white hover:bg-[#F9FAFB] text-xs sm:text-sm font-semibold text-[var(--brand-accent-hover,#C2410C)] transition-colors cursor-pointer text-center ${extraClass}`}
    >
      Lihat semua {categoryName}
    </button>
  );

  if (sections.length === 0) return null;

  return (
    <div className="space-y-10 sm:space-y-14 mb-12 sm:mb-16">
      {sections.map((section, idx) => {
        const { categoryName, featured, sideItems } = section;
        const hasSideItems = sideItems.length > 0;

        return (
          <React.Fragment key={section.key}>
            <section
              aria-labelledby={`cat-heading-${section.key}`}
              className={idx > 0 ? 'cv-auto pt-8 sm:pt-10 border-t border-[#EAECF0]' : ''}
            >
              {/* Section Heading: square accent marker + category name */}
              <div className="flex items-center justify-between gap-4 mb-5 sm:mb-6">
                <button
                  type="button"
                  onClick={() => onSelectCategory(categoryName)}
                  className="inline-flex items-center gap-2.5 group/cat cursor-pointer text-left min-h-[36px]"
                >
                  <span
                    aria-hidden="true"
                    className="w-2.5 h-2.5 rounded-[2px] bg-[var(--brand-accent,#EA580C)] shrink-0"
                  />
                  <h2
                    id={`cat-heading-${section.key}`}
                    className="text-xl sm:text-[26px] font-bold tracking-tight text-[#101828] group-hover/cat:text-[var(--brand-accent-hover,#C2410C)] transition-colors"
                  >
                    {categoryName}
                  </h2>
                </button>
              </div>

              {hasSideItems ? (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-9 items-start">
                  {/* Left: Lead / Featured Article */}
                  <a
                    href={`/${featured.slug}/`}
                    onClick={(e) => handleOpenArticle(e, featured.slug)}
                    className="lg:col-span-7 group block cursor-pointer"
                  >
                    {renderFeaturedImage(featured, 'mb-3.5')}
                    {renderArticleMeta(featured, true)}
                    <h3 className="text-xl sm:text-[26px] font-bold text-[#101828] leading-[1.22] tracking-tight group-hover:underline mb-2.5">
                      {featured.title}
                    </h3>
                    {featured.summary && (
                      <p className="text-sm sm:text-[15px] text-[#475467] leading-relaxed line-clamp-2 mb-3.5">
                        {featured.summary}
                      </p>
                    )}
                    {renderAuthor(featured)}
                  </a>

                  {/* Right: Up to 5 stacked recent articles + "Lihat semua [Kategori]" */}
                  <div className="lg:col-span-5 flex flex-col">
                    <div className="divide-y divide-[#EAECF0]">
                      {sideItems.map((art) => (
                        <a
                          key={art.id}
                          href={`/${art.slug}/`}
                          onClick={(e) => handleOpenArticle(e, art.slug)}
                          className="group flex items-start gap-3.5 py-3.5 first:pt-0 cursor-pointer"
                        >
                          <div className="w-24 sm:w-[118px] aspect-[16/10] rounded-lg overflow-hidden bg-[#F2F4F7] shrink-0">
                            {art.coverImage ? (
                              <img
                                src={optimizeImageUrl(art.coverImage, 240, 65)}
                                alt={art.coverAlt || art.title}
                                width={240}
                                height={150}
                                loading="lazy"
                                decoding="async"
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-[10px] text-[#475467]">
                                {art.category}
                              </div>
                            )}
                          </div>

                          <div className="flex-1 min-w-0">
                            {renderArticleMeta(art, false)}
                            <h3 className="text-sm sm:text-[15px] font-bold text-[#101828] leading-snug line-clamp-2 group-hover:underline">
                              {art.title}
                            </h3>
                          </div>
                        </a>
                      ))}
                    </div>

                    {renderSeeAllButton(categoryName, 'mt-4 w-full')}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-12 gap-6 lg:gap-8 items-center">
                  <a
                    href={`/${featured.slug}/`}
                    onClick={(e) => handleOpenArticle(e, featured.slug)}
                    className="md:col-span-6 group block cursor-pointer"
                  >
                    {renderFeaturedImage(featured)}
                  </a>
                  <div className="md:col-span-6 flex flex-col justify-between">
                    <a
                      href={`/${featured.slug}/`}
                      onClick={(e) => handleOpenArticle(e, featured.slug)}
                      className="group block cursor-pointer"
                    >
                      {renderArticleMeta(featured, true)}
                      <h3 className="text-xl sm:text-2xl font-bold text-[#101828] leading-[1.25] tracking-tight group-hover:underline mb-2.5">
                        {featured.title}
                      </h3>
                      {featured.summary && (
                        <p className="text-sm sm:text-[15px] text-[#475467] leading-relaxed line-clamp-3 mb-4">
                          {featured.summary}
                        </p>
                      )}
                    </a>
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      {renderAuthor(featured)}
                      {renderSeeAllButton(categoryName)}
                    </div>
                  </div>
                </div>
              )}
            </section>

            {idx === 0 && betweenFirstAndSecond}
          </React.Fragment>
        );
      })}

      {afterLastCategory}
    </div>
  );
};
