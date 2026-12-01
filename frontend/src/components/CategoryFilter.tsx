import React from 'react';
import { ChevronDown } from 'lucide-react';
import type { Category } from '../types';
import { useSiteCMS } from '../context/SiteCMSContext';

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
  const cms = useSiteCMS();
  // If categories from API exist, map them; otherwise use default categories
  const categoryList = categories.length > 0
    ? categories.map(c => c.name)
    : DEFAULT_CATEGORIES;

  return (
    <div className="border-b border-[#E7E2D8] mb-6 sm:mb-8 w-full flex items-center justify-between gap-3">
      <div className="flex items-center gap-4 sm:gap-6 overflow-x-auto scrollbar-none -mb-px flex-1 min-w-0">
        {categoryList.map((catName) => {
          const isSelected = 
            selectedCategory.toLowerCase() === catName.toLowerCase() ||
            (selectedCategory === 'semua' && catName.toLowerCase() === 'view all');
          const displayLabel =
            catName.toLowerCase() === 'view all'
              ? cms.landing.viewAllLabel || catName
              : catName;

          return (
            <button
              key={catName}
              type="button"
              onClick={() => onSelectCategory(catName)}
              className={`inline-flex items-center py-2.5 text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors border-b-2 cursor-pointer shrink-0 ${
                isSelected
                  ? 'border-[#101828] text-[#101828]'
                  : 'border-transparent text-[#475467] hover:text-[#101828] hover:border-[#D0D5DD]'
              }`}
            >
              {displayLabel}
            </button>
          );
        })}
      </div>

      <div className="pb-1.5 shrink-0 relative flex items-center">
        <select
          value={sortBy}
          onChange={(e) => onChangeSort(e.target.value as ArticleSortOption)}
          aria-label="Urutkan artikel"
          className="appearance-none h-8 pl-2.5 pr-7 text-xs font-medium text-[#344054] bg-white border border-[#D0D5DD] hover:border-[#98A2B3] rounded-lg outline-none focus:border-[#101828] cursor-pointer transition-colors"
        >
          <option value="latest">Terbaru</option>
          <option value="most_liked">Terbanyak Disukai</option>
          <option value="most_viewed">Terbanyak Dilihat</option>
          <option value="shortest">Bacaan Singkat</option>
          <option value="oldest">Terlama</option>
          <option value="title_asc">Judul A–Z</option>
        </select>
        <ChevronDown className="w-3.5 h-3.5 text-[#667085] pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 -mt-0.5" />
      </div>
    </div>
  );
};
