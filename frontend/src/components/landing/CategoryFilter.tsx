import React from 'react';
import type { Category } from '../../types';
import { useSiteCMS } from '../../context/SiteCMSContext';
import { CustomSelect } from '../ui/CustomSelect';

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

      <div className="pb-1.5 shrink-0 flex items-center">
        <CustomSelect
          value={sortBy}
          onChange={(val) => onChangeSort(val as ArticleSortOption)}
          ariaLabel="Urutkan artikel"
          align="right"
          className="h-8 pl-2.5 pr-2 text-xs font-medium text-[#344054] bg-white border border-[#D0D5DD] hover:border-[#98A2B3] rounded-lg outline-none focus:border-[#101828] transition-colors"
          options={[
            { value: 'latest', label: 'Terbaru' },
            { value: 'most_liked', label: 'Terbanyak Disukai' },
            { value: 'most_viewed', label: 'Terbanyak Dilihat' },
            { value: 'shortest', label: 'Bacaan Singkat' },
            { value: 'oldest', label: 'Terlama' },
            { value: 'title_asc', label: 'Judul A–Z' },
          ]}
        />
      </div>
    </div>
  );
};
