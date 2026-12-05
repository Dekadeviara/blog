import React, { useState, useEffect, useRef, useMemo } from 'react';
import { ChevronLeft, ChevronRight, ArrowUpRight } from 'lucide-react';
import type { Article, Category, HeroBannerSettings } from '../../types';
import { AuthorAvatar } from '../profile/AuthorAvatar';
import { optimizeImageUrl, buildImageSrcSet } from '../../utils/imageOptimize';

const DEFAULT_HERO_SETTINGS: HeroBannerSettings = {
  maxSlides: 5,
  sortBy: 'latest',
  selectionMode: 'auto_category',
  selectedSlugs: [],
};

interface CategoryBannerSlide {
  category: string;
  article: Article;
}

interface HeroBannerSliderProps {
  articles: Article[];
  categories: Category[];
  settings?: HeroBannerSettings;
  loading?: boolean;
  onSelectArticle: (slug: string) => void;
  onSelectCategory: (category: string) => void;
}

export const HeroBannerSlider: React.FC<HeroBannerSliderProps> = ({
  articles,
  categories,
  settings = DEFAULT_HERO_SETTINGS,
  loading = false,
  onSelectArticle,
  onSelectCategory,
}) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [adjacentReady, setAdjacentReady] = useState(false);
  const touchStartX = useRef<number | null>(null);

  const maxSlides = Math.min(15, Math.max(1, settings.maxSlides || 5));
  const sortBy = settings.sortBy === 'most_viewed' ? 'most_viewed' : 'latest';
  const selectionMode = settings.selectionMode || 'auto_category';

  const slides = useMemo<CategoryBannerSlide[]>(() => {
    if (articles.length === 0) return [];

    const sortedArticles = [...articles].sort((a, b) => {
      if (sortBy === 'most_viewed') {
        const diff = (b.views || 0) - (a.views || 0);
        if (diff !== 0) return diff;
      }
      return new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();
    });

    const categoryNameMap = new Map<string, string>();
    for (const cat of categories) {
      if (cat.id !== 'all' && cat.name.toLowerCase() !== 'view all') {
        categoryNameMap.set(cat.name.toLowerCase(), cat.name);
      }
    }

    if (selectionMode === 'manual' && settings.selectedSlugs?.length > 0) {
      const bySlug = new Map(articles.map((art) => [art.slug, art]));
      const chosen = settings.selectedSlugs
        .map((slug) => bySlug.get(slug))
        .filter((art): art is Article => Boolean(art))
        .slice(0, maxSlides);
      if (chosen.length > 0) {
        return chosen.map((art) => ({
          category: categoryNameMap.get(art.category.toLowerCase()) || art.category,
          article: art,
        }));
      }
    }

    if (selectionMode === 'auto_all') {
      return sortedArticles.slice(0, maxSlides).map((art) => ({
        category: categoryNameMap.get(art.category.toLowerCase()) || art.category,
        article: art,
      }));
    }

    const picked: CategoryBannerSlide[] = [];
    const seenCategories = new Set<string>();

    for (const art of sortedArticles) {
      if (picked.length >= maxSlides) break;
      const key = art.category.toLowerCase();
      if (!seenCategories.has(key)) {
        seenCategories.add(key);
        picked.push({
          category: categoryNameMap.get(key) || art.category,
          article: art,
        });
      }
    }

    return picked;
  }, [articles, categories, maxSlides, sortBy, selectionMode, settings.selectedSlugs]);

  const totalSlides = slides.length;
  const safeIndex = totalSlides > 0 ? activeIndex % totalSlides : 0;

  useEffect(() => {
    if (activeIndex >= totalSlides && totalSlides > 0) {
      setActiveIndex(0);
    }
  }, [activeIndex, totalSlides]);

  useEffect(() => {
    if (adjacentReady || totalSlides <= 1) return;
    const timer = window.setTimeout(() => setAdjacentReady(true), 5200);
    return () => window.clearTimeout(timer);
  }, [adjacentReady, totalSlides]);

  const goToPrev = () => {
    if (totalSlides <= 1) return;
    setAdjacentReady(true);
    setActiveIndex((prev) => (prev - 1 + totalSlides) % totalSlides);
  };

  const goToNext = () => {
    if (totalSlides <= 1) return;
    setAdjacentReady(true);
    setActiveIndex((prev) => (prev + 1) % totalSlides);
  };

  useEffect(() => {
    if (isPaused || totalSlides <= 1) return;

    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % totalSlides);
    }, 6000);

    return () => clearInterval(timer);
  }, [isPaused, totalSlides]);

  const handleTouchStart = (e: React.TouchEvent) => {
    setAdjacentReady(true);
    touchStartX.current = e.touches[0].clientX;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const delta = e.changedTouches[0].clientX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(delta) < 40) return;
    if (delta > 0) {
      goToPrev();
    } else {
      goToNext();
    }
  };

  if (loading && totalSlides === 0) {
    return (
      <div
        aria-busy="true"
        aria-label="Memuat banner artikel terbaru"
        className="h-[320px] sm:h-[370px] rounded-2xl sm:rounded-3xl skeleton mb-7 sm:mb-10"
      />
    );
  }

  if (totalSlides === 0) {
    return null;
  }

  const activeSlide = slides[safeIndex];

  return (
    <section
      aria-label="Sorotan artikel terbaru per kategori"
      onMouseEnter={() => {
        setAdjacentReady(true);
        setIsPaused(true);
      }}
      onMouseLeave={() => setIsPaused(false)}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className="relative overflow-hidden rounded-2xl sm:rounded-3xl bg-[#0C111D] text-white mb-7 sm:mb-10 shadow-sm border border-[#EAECF0]"
    >
      {/* Sliding Banner Track (1 latest article per category, up to 5 categories) */}
      <div
        className={`flex transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          adjacentReady ? 'will-change-transform' : ''
        }`}
        style={{ transform: `translateX(-${safeIndex * 100}%)` }}
      >
        {slides.map((slide, idx) => {
          const formattedDate = new Date(slide.article.publishedAt).toLocaleDateString(
            'id-ID',
            {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            }
          );
          const isPrimarySlide = idx === 0;
          const shouldRenderImg =
            idx === safeIndex ||
            (adjacentReady &&
              (idx === (safeIndex + 1) % totalSlides ||
                idx === (safeIndex - 1 + totalSlides) % totalSlides));

          return (
            <div
              key={`${slide.article.slug}-${slide.category}`}
              className="w-full shrink-0 relative min-h-[340px] sm:min-h-[380px] flex flex-col justify-between px-5 pt-5 pb-20 sm:px-10 sm:pt-9 sm:pb-24 lg:px-12 lg:pt-11"
            >
              {/* Slide Background Image + Clear Gradient Scrim */}
              <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
                {shouldRenderImg && slide.article.coverImage && (
                  <img
                    src={optimizeImageUrl(slide.article.coverImage, 680, 68)}
                    srcSet={buildImageSrcSet(slide.article.coverImage, [420, 680, 1000], 68)}
                    sizes="(max-width: 768px) 380px, 1000px"
                    alt={slide.article.title}
                    width={680}
                    height={425}
                    loading={isPrimarySlide ? 'eager' : 'lazy'}
                    decoding={isPrimarySlide ? 'sync' : 'async'}
                    fetchPriority={isPrimarySlide ? 'high' : 'low'}
                    className="w-full h-full object-cover object-center"
                  />
                )}
                <div
                  className="absolute inset-0"
                  style={{
                    background:
                      'linear-gradient(90deg, rgba(12, 17, 29, 0.84) 0%, rgba(12, 17, 29, 0.56) 58%, rgba(12, 17, 29, 0.22) 100%)',
                  }}
                />
              </div>

              {/* Slide Foreground Content */}
              <div className="relative z-10 max-w-3xl space-y-3 sm:space-y-4">
                <div className="flex items-center flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectCategory(slide.category)}
                    className="inline-flex items-center gap-1.5 min-h-[28px] px-3 py-1 rounded-full bg-white text-[#101828] hover:bg-slate-100 text-xs font-bold tracking-tight transition-colors cursor-pointer"
                  >
                    <span>{slide.category}</span>
                  </button>
                  <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-black/45 border border-white/20 text-[11px] font-semibold text-white">
                    {selectionMode === 'manual'
                      ? 'Pilihan Editor'
                      : sortBy === 'most_viewed'
                        ? `Terbanyak Dibaca • ${(slide.article.views || 0).toLocaleString('id-ID')}x`
                        : 'Terbaru'}
                  </span>
                  <span className="text-xs text-white/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]">
                    {formattedDate} • {slide.article.readTime}
                  </span>
                </div>

                <h2 className="text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-white leading-snug line-clamp-2 drop-shadow-[0_2px_4px_rgba(0,0,0,0.45)]">
                  <a
                    href={`/${slide.article.slug}/`}
                    onClick={(e) => {
                      if (!e.ctrlKey && !e.metaKey && !e.shiftKey) {
                        e.preventDefault();
                        onSelectArticle(slide.article.slug);
                      }
                    }}
                    className="hover:underline"
                  >
                    {slide.article.title}
                  </a>
                </h2>

                <p className="text-sm sm:text-base text-white/90 leading-relaxed line-clamp-2 max-w-2xl drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]">
                  {slide.article.summary}
                </p>

                <div className="pt-2 flex items-center flex-wrap gap-3.5 sm:gap-4">
                  <button
                    type="button"
                    onClick={() => onSelectArticle(slide.article.slug)}
                    className="min-h-[40px] sm:min-h-[42px] inline-flex items-center gap-1.5 px-4 sm:px-5 py-2 rounded-full bg-white hover:bg-slate-100 text-[#101828] text-xs sm:text-sm font-bold transition-all cursor-pointer active:scale-95 shadow-sm shrink-0"
                  >
                    <span>Baca Artikel</span>
                    <ArrowUpRight className="w-4 h-4" />
                  </button>

                  <div className="flex items-center gap-2 text-xs text-slate-100 min-w-0">
                    <AuthorAvatar
                      src={slide.article.author.avatar}
                      name={slide.article.author.name}
                      sizeClass="w-7 h-7"
                      darkSurface
                    />
                    <span className="font-medium truncate">{slide.article.author.name}</span>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Bottom Slider Controls pinned cleanly near bottom */}
      <div className="absolute inset-x-0 bottom-0 z-20 px-4 py-2.5 sm:px-10 sm:py-3.5 lg:px-12 border-t border-white/15 bg-[#0C111D]/75 flex items-center justify-between gap-4">
        <div className="flex items-center gap-1 min-w-0" role="group" aria-label="Pilih banner kategori">
          {slides.map((slide, idx) => {
            const isActive = idx === safeIndex;
            return (
              <button
                key={`${slide.article.slug}-${idx}`}
                type="button"
                aria-pressed={isActive}
                aria-label={`Banner ${idx + 1}: ${slide.category}`}
                onClick={() => {
                  setAdjacentReady(true);
                  setActiveIndex(idx);
                }}
                className="min-w-[24px] min-h-[24px] px-0.5 cursor-pointer flex items-center justify-center shrink-0"
              >
                <span
                  className={`block h-1.5 rounded-full transition-all duration-300 ${isActive ? 'w-5 sm:w-7 bg-white' : 'w-2 sm:w-2.5 bg-white/40 hover:bg-white/75'
                    }`}
                />
              </button>
            );
          })}
          <span className="ml-2.5 sm:ml-3 text-[11px] sm:text-xs font-medium text-white/85 whitespace-nowrap truncate tabular-nums">
            {String(safeIndex + 1).padStart(2, '0')} / {String(totalSlides).padStart(2, '0')}
            <span className="hidden sm:inline"> — {activeSlide.category}</span>
          </span>
        </div>

        {totalSlides > 1 && (
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={goToPrev}
              aria-label="Banner sebelumnya"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={goToNext}
              aria-label="Banner berikutnya"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </section>
  );
};
