import React, { useState } from 'react';
import { Lock, BookOpen, X, ArrowRight } from 'lucide-react';

interface ReadingQuotaBadgeProps {
  usedCount: number;
  remaining: number;
  freeLimit: number;
  liftForBottomBar?: boolean;
  onRegister: () => void;
  onLogin: () => void;
}

export const ReadingQuotaBadge: React.FC<ReadingQuotaBadgeProps> = ({
  usedCount,
  remaining,
  freeLimit,
  liftForBottomBar = false,
  onRegister,
  onLogin,
}) => {
  const [dismissed, setDismissed] = useState(false);

  if (dismissed || freeLimit <= 0) return null;

  const isLastFree = remaining <= 0;
  const clampedUsed = Math.min(usedCount, freeLimit);

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed left-3 right-3 sm:left-4 sm:right-auto sm:max-w-md z-40 pointer-events-auto animate-in fade-in slide-in-from-bottom-3 duration-300 ${
        liftForBottomBar ? 'bottom-20 md:bottom-28' : 'bottom-3 sm:bottom-4'
      }`}
    >
      <div className="bg-white/95 backdrop-blur-md border border-[#EAECF0] rounded-xl sm:rounded-2xl shadow-[0_8px_28px_rgba(16,24,40,0.12)] px-3 py-2.5 sm:px-4 sm:py-3.5 flex items-start gap-2.5 sm:gap-3">
        {isLastFree ? (
          <Lock className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#B54708] shrink-0 mt-0.5" />
        ) : (
          <BookOpen className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#101828] shrink-0 mt-0.5" />
        )}

        <div className="min-w-0 flex-1 space-y-1.5 sm:space-y-2">
          <p className="text-[11px] sm:text-xs text-[#344054] leading-snug sm:leading-relaxed">
            <span className="sm:hidden">
              {isLastFree ? (
                <>
                  Bacaan gratis terakhir (<strong>{clampedUsed}/{freeLimit}</strong>). Masuk/daftar untuk lanjut baca.
                </>
              ) : (
                <>
                  Bacaan gratis: <strong>{clampedUsed}/{freeLimit}</strong> • Sisa <strong>{remaining}</strong> artikel.
                </>
              )}
            </span>
            <span className="hidden sm:inline">
              {isLastFree ? (
                <>
                  Ini bacaan gratis terakhir Anda (<strong>{clampedUsed} dari {freeLimit}</strong>). Masuk atau daftar gratis untuk membaca artikel berikutnya.
                </>
              ) : (
                <>
                  Anda telah membaca <strong>{clampedUsed} dari {freeLimit}</strong> artikel gratis (tersisa <strong>{remaining}</strong> lagi sebelum perlu masuk akun).
                </>
              )}
            </span>
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onRegister}
              className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1 rounded-full bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors"
            >
              <span>Daftar Gratis</span>
              <ArrowRight className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={onLogin}
              className="px-2 py-1 rounded-full sm:rounded-none border border-[#EAECF0] sm:border-0 text-[11px] font-semibold text-[#475467] hover:text-[#101828] whitespace-nowrap cursor-pointer"
            >
              <span className="sm:hidden">Masuk</span>
              <span className="hidden sm:inline">Sudah punya akun? Masuk</span>
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Tutup pemberitahuan baca gratis"
          className="p-1 rounded-lg text-[#98A2B3] hover:text-[#344054] hover:bg-[#F2F4F7] cursor-pointer shrink-0 -mr-0.5 -mt-0.5 sm:mr-0 sm:mt-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
