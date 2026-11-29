import React from 'react';
import type { Category } from '../types';

export type ArticleSortOption = 'latest' | 'most_liked' | 'most_viewed' | 'shortest' | 'oldest' | 'title_asc';

interface CategoryFilterProps {
  categories: Category[];
  selectedCategory: string;
  onSelectCategory: (name: string) => void;
  sortBy: ArticleSortOption;
  onChangeSort: (sort: ArticleSortOption) => void;
}

// Fallback category names in exact order if API is still loading
const DEFAULT_CATEGORIES = [
  'View all',
  'Design',
  'Product',
  'Development',
  'Business Growth',
  'Customer Support',
  'Leadership',
  'Management',
  'Interviews',
];

export const CategoryFilter: React.FC<CategoryFilterProps> = ({
  categories,
  selectedCategory,
  onSelectCategory,
  sortBy,
  onChangeSort,
}) => {
  // If categories from API exist, map them; otherwise use default categories
  const categoryList = categories.length > 0
    ? categories.map(c => c.name)
    : DEFAULT_CATEGORIES;

  return (
    <div className="border-b border-[#E7E2D8] mb-7 sm:mb-10 w-full flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-center gap-5 sm:gap-7 overflow-x-auto scrollbar-none -mb-px flex-1 min-w-0">
        {categoryList.map((catName) => {
          const isSelected = 
            selectedCategory.toLowerCase() === catName.toLowerCase() ||
            (selectedCategory === 'semua' && catName.toLowerCase() === 'view all');

          return (
            <button
              key={catName}
              type="button"
              onClick={() => onSelectCategory(catName)}
              className={`min-h-[44px] inline-flex items-center pb-3 pt-1 text-sm sm:text-[15px] font-semibold whitespace-nowrap transition-colors border-b-2 cursor-pointer shrink-0 ${
                isSelected
                  ? 'border-[#101828] text-[#101828]'
                  : 'border-transparent text-[#475467] hover:text-[#101828] hover:border-[#D0D5DD]'
              }`}
            >
              {catName}
            </button>
          );
        })}
      </div>

      <div className="pb-2 sm:pb-2.5 shrink-0 flex items-center justify-end">
        <select
          value={sortBy}
          onChange={(e) => onChangeSort(e.target.value as ArticleSortOption)}
          aria-label="Urutkan artikel"
          className="min-h-[38px] px-3 py-1.5 text-xs sm:text-sm font-semibold text-[#344054] bg-white border border-[#D0D5DD] hover:border-[#98A2B3] rounded-xl outline-none focus:border-[#101828] cursor-pointer transition-colors"
        >
          <option value="latest">Terbaru</option>
          <option value="most_liked">Paling Banyak Disukai</option>
          <option value="most_viewed">Paling Banyak Dilihat</option>
          <option value="shortest">Bacaan Singkat</option>
          <option value="oldest">Terlama</option>
          <option value="title_asc">Judul A–Z</option>
        </select>
      </div>
    </div>
  );
};
