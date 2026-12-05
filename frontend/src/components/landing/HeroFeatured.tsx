import React from 'react';
import type { Article } from '../../types';
import { ArrowUpRight } from 'lucide-react';
import { AuthorAvatar } from '../profile/AuthorAvatar';

interface HeroFeaturedProps {
  article: Article;
  onSelectArticle: (slug: string) => void;
}

export const HeroFeatured: React.FC<HeroFeaturedProps> = ({
  article,
  onSelectArticle,
}) => {
  const formattedDate = new Date(article.publishedAt).toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  return (
    <div 
      onClick={() => onSelectArticle(article.slug)}
      className="group grid grid-cols-1 lg:grid-cols-12 gap-8 items-center mb-12 sm:mb-16 cursor-pointer"
    >
      {/* Left Column: Cover Image */}
      <div className="lg:col-span-7 relative rounded-2xl overflow-hidden aspect-[16/10] bg-gray-100 shadow-xs">
        <img 
          src={article.coverImage} 
          alt={article.title}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 ease-out" 
        />
      </div>

      {/* Right Column: Content */}
      <div className="lg:col-span-5 flex flex-col justify-center space-y-4">
        {/* Category & Read time */}
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-[#6941C6] tracking-wide">
            {article.category}
          </span>
          <span className="text-xs text-[#98A2B3]">•</span>
          <span className="text-sm font-medium text-[#475467]">
            {article.readTime}
          </span>
        </div>

        {/* Title */}
        <div className="flex items-start justify-between gap-3 group/title">
          <h2 className="text-2xl sm:text-3xl font-bold text-[#101828] group-hover:text-[#6941C6] transition-colors leading-tight">
            {article.title}
          </h2>
          <ArrowUpRight className="w-6 h-6 text-[#101828] group-hover:text-[#6941C6] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all flex-shrink-0 mt-1 opacity-80 group-hover:opacity-100" />
        </div>

        {/* Summary */}
        <p className="text-base text-[#475467] leading-relaxed line-clamp-3 font-normal">
          {article.summary}
        </p>

        {/* Author info */}
        <div className="flex items-center gap-3 pt-4">
          <AuthorAvatar
            src={article.author.avatar}
            name={article.author.name}
            sizeClass="w-11 h-11"
          />
          <div>
            <p className="text-sm font-semibold text-[#101828] leading-tight">
              {article.author.name}
            </p>
            <p className="text-xs text-[#475467] leading-tight mt-1">
              {formattedDate}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
