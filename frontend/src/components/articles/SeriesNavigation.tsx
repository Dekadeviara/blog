import React, { useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import type { SeriesPartSummary } from '../../types';

interface SeriesNavigationProps {
  seriesTitle: string;
  currentSlug: string;
  parts: SeriesPartSummary[];
  hasPaidAccess: boolean;
  onSelectSlug: (slug: string) => void;
  mode?: 'toc' | 'pager';
}

export const SeriesNavigation: React.FC<SeriesNavigationProps> = ({
  seriesTitle,
  currentSlug,
  parts,
  hasPaidAccess,
  onSelectSlug,
}) => {
  const [showAllParts, setShowAllParts] = useState(false);

  if (!parts || parts.length === 0) return null;

  const sortedParts = [...parts].sort((a, b) => (a.seriesOrder || 0) - (b.seriesOrder || 0));
  const currentIndex = sortedParts.findIndex((p) => p.slug === currentSlug);
  const currentPart = currentIndex >= 0 ? sortedParts[currentIndex] : undefined;
  const prevPart = currentIndex > 0 ? sortedParts[currentIndex - 1] : undefined;
  const nextPart =
    currentIndex >= 0 && currentIndex < sortedParts.length - 1
      ? sortedParts[currentIndex + 1]
      : undefined;

  if (!prevPart && !nextPart && sortedParts.length <= 1) return null;

  return (
    <section
      aria-label="Navigasi lanjutan series"
      className="mt-10 pt-7 border-t border-[#EAECF0]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#667085]">
            Lanjutan Series
          </p>
          <h3 className="text-sm sm:text-base font-bold text-[#101828] mt-0.5 leading-snug">
            {seriesTitle}
          </h3>
        </div>

        <button
          type="button"
          onClick={() => setShowAllParts((prev) => !prev)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full bg-[#F9FAFB] hover:bg-[#F2F4F7] text-[#344054] border border-[#EAECF0] transition-colors cursor-pointer shrink-0"
        >
          <span>
            Part {currentPart?.seriesOrder || 1} dari {sortedParts.length}
          </span>
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform duration-200 ${
              showAllParts ? 'rotate-180' : ''
            }`}
          />
        </button>
      </div>

      {showAllParts && (
        <div className="mb-4 rounded-2xl border border-[#EAECF0] bg-[#F9FAFB] p-2.5 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {sortedParts.map((part) => {
            const isActive = part.slug === currentSlug;
            const isMemberOnly = part.isPaid && !hasPaidAccess;
            return (
              <button
                key={part.id || part.slug}
                type="button"
                onClick={() => {
                  setShowAllParts(false);
                  onSelectSlug(part.slug);
                }}
                className={`text-left px-3 py-2 rounded-xl text-xs transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                  isActive
                    ? 'bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white font-semibold'
                    : 'bg-white hover:bg-[#F2F4F7] text-[#101828]'
                }`}
              >
                <span className="truncate">
                  <strong className="mr-1.5">{part.seriesOrder}.</strong>
                  {part.title}
                </span>
                {isMemberOnly ? (
                  <span
                    className={`inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded-full shrink-0 ${
                      isActive ? 'bg-white/15 text-white' : 'bg-[#F2F4F7] text-[#475467]'
                    }`}
                  >
                    <Sparkles className="w-2.5 h-2.5" />
                    <span>Member</span>
                  </span>
                ) : (
                  <span
                    className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full shrink-0 ${
                      isActive ? 'bg-white/15 text-white' : 'bg-[#F2F4F7] text-[#344054]'
                    }`}
                  >
                    Gratis
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {prevPart ? (
          <button
            type="button"
            onClick={() => onSelectSlug(prevPart.slug)}
            className="group text-left px-4 py-3.5 rounded-xl border border-[#EAECF0] bg-white hover:bg-[#F9FAFB] hover:border-[#D0D5DD] transition-colors cursor-pointer flex flex-col justify-center gap-1"
          >
            <span className="inline-flex items-center gap-1 text-xs font-medium text-[#667085] group-hover:text-[#101828]">
              <ChevronLeft className="w-3.5 h-3.5 transition-transform group-hover:-translate-x-0.5" />
              <span>Sebelumnya • Part {prevPart.seriesOrder}</span>
            </span>
            <p className="text-sm font-semibold text-[#101828] line-clamp-1">
              {prevPart.title}
            </p>
          </button>
        ) : (
          <div className="hidden sm:block" />
        )}

        {nextPart && (
          <button
            type="button"
            onClick={() => onSelectSlug(nextPart.slug)}
            className="group text-left sm:text-right px-4 py-3.5 rounded-xl border border-[#EAECF0] bg-white hover:bg-[#F9FAFB] hover:border-[#101828]/40 transition-colors cursor-pointer flex flex-col justify-center gap-1"
          >
            <span className="inline-flex items-center sm:justify-end gap-1 text-xs font-medium text-[#101828]">
              <span>
                Selanjutnya • Part {nextPart.seriesOrder}
                {nextPart.isPaid && !hasPaidAccess ? ' (Member)' : ''}
              </span>
              <ChevronRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
            </span>
            <p className="text-sm font-semibold text-[#101828] line-clamp-1">
              {nextPart.title}
            </p>
          </button>
        )}
      </div>
    </section>
  );
};
