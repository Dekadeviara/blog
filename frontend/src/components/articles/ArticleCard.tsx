import React from 'react';
import type { Article } from '../../types';
import { ArrowUpRight, BookOpen, Eye, Heart } from 'lucide-react';
import { VerifiedAuthorBadge } from '../profile/VerifiedAuthorBadge';
import { optimizeImageUrl, buildImageSrcSet } from '../../utils/imageOptimize';

interface ArticleCardProps {
  article: Article;
  seriesCount?: number;
  onSelectArticle: (slug: string) => void;
  onSelectAuthor?: (identifier: string) => void;
}

export const ArticleCard: React.FC<ArticleCardProps> = ({
  article,
  seriesCount,
  onSelectArticle,
  onSelectAuthor,
}) => {
  const formattedDate = new Date(article.publishedAt).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  return (
    <a 
      href={`/${article.slug}/`}
      onClick={(e) => {
        if (!e.ctrlKey && !e.metaKey && !e.shiftKey) {
          e.preventDefault();
          onSelectArticle(article.slug);
        }
      }}
      className="group flex flex-col cursor-pointer transition-all duration-200 block"
    >
      {/* Cover image container with frosted glass overlay */}
      <div className="relative aspect-[16/10] overflow-hidden rounded-2xl bg-gray-100 mb-4 sm:mb-5 shadow-xs">
        <img 
          src={optimizeImageUrl(article.coverImage, 560, 68)} 
          srcSet={buildImageSrcSet(article.coverImage, [360, 560, 800], 68)}
          sizes="(max-width: 768px) 360px, 560px"
          alt={article.title}
          width={560}
          height={350}
          loading="lazy"
          decoding="async"
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 ease-out" 
        />

        {article.seriesSlug && (
          <div className="absolute top-3 left-3 flex flex-wrap items-center gap-1.5 z-10">
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#14083F]/90 backdrop-blur-sm text-white text-[11px] font-bold shadow-xs">
              <BookOpen className="w-3 h-3" />
              <span>
                {seriesCount && seriesCount > 1
                  ? `Series • ${seriesCount} Part`
                  : `Series Part ${article.seriesOrder || 1}`}
              </span>
            </span>
          </div>
        )}

        {/* Frosted Glass Overlay Bar at Bottom of Image */}
        <div className="absolute inset-x-0 bottom-0 bg-white/20 backdrop-blur-md border-t border-white/25 px-4 py-3 sm:px-6 sm:py-4 flex items-center justify-between gap-3 text-white">
          <div className="flex flex-col min-w-0">
            <div className="flex items-center gap-0.5 min-w-0">
              {onSelectAuthor ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onSelectAuthor(article.submittedBy || article.author.name);
                  }}
                  className="min-h-[24px] inline-flex items-center text-left text-sm sm:text-[15px] font-semibold text-white hover:underline drop-shadow-[0_1px_2px_rgba(0,0,0,0.4)] leading-tight truncate cursor-pointer"
                >
                  {article.author.name}
                </button>
              ) : (
                <span className="text-sm sm:text-[15px] font-semibold text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.4)] leading-tight truncate">
                  {article.author.name}
                </span>
              )}
              <VerifiedAuthorBadge verified={article.author.verified} size="sm" tooltipAlign="left" />
            </div>
            <span className="text-xs sm:text-[13px] text-white/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.4)] leading-tight mt-0.5">
              {formattedDate}
            </span>
          </div>

          <span className="text-xs sm:text-[15px] font-medium text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.4)] shrink-0 truncate max-w-[45%]">
            {article.category}
          </span>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 flex flex-col justify-between">
        <div>
          {/* Title with hover underline */}
          <h3 className="text-lg sm:text-2xl font-bold text-[#101828] group-hover:underline transition-all leading-snug">
            {article.title}
          </h3>

          {/* Description */}
          <p className="text-sm sm:text-base text-[#475467] line-clamp-2 leading-relaxed mt-2 sm:mt-2.5 mb-4 sm:mb-5 font-normal">
            {article.summary}
          </p>
        </div>

        {/* Read post action + metrics */}
        <div className="flex items-center justify-between gap-3 mt-auto min-h-[32px]">
          <span className="inline-flex items-center gap-1.5 text-sm sm:text-[15px] font-semibold text-[#101828] group-hover:text-black">
            <span>Read post</span>
            <ArrowUpRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </span>

          <span className="inline-flex items-center gap-2.5 text-xs text-[#667085] font-medium shrink-0">
            {article.readTime && <span>{article.readTime}</span>}
            <span className="inline-flex items-center gap-1">
              <Eye className="w-3.5 h-3.5 text-[#98A2B3]" />
              {(article.views || 0).toLocaleString('id-ID')}
            </span>
            <span className="inline-flex items-center gap-1">
              <Heart
                className={`w-3.5 h-3.5 ${
                  article.likedByMe ? 'fill-rose-500 text-rose-500' : 'text-[#98A2B3]'
                }`}
              />
              {(article.likes || 0).toLocaleString('id-ID')}
            </span>
          </span>
        </div>
      </div>
    </a>
  );
};
