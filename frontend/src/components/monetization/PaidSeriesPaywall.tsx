import React from 'react';
import { Crown, LogIn, UserPlus } from 'lucide-react';
import type { SeriesPartSummary, User } from '../../types';

interface PaidSeriesPaywallProps {
  seriesTitle?: string;
  seriesOrder?: number;
  currentUser?: User | null;
  parts?: SeriesPartSummary[];
  onLoginClick: () => void;
  onRegisterClick: () => void;
  onSelectSlug?: (slug: string) => void;
  onUpgradeClick?: () => void;
}

export const PaidSeriesPaywall: React.FC<PaidSeriesPaywallProps> = ({
  seriesTitle,
  seriesOrder,
  currentUser,
  parts = [],
  onLoginClick,
  onRegisterClick,
  onSelectSlug,
  onUpgradeClick,
}) => {
  const firstFreePart = parts.find((p) => !p.isPaid);

  return (
    <div className="relative -mt-20 pt-24 pb-4">
      {/* Smooth white fade over truncated preview */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-transparent via-white/90 to-white"
      />

      <div className="relative rounded-2xl border border-[#EAECF0] bg-[#FFFFFF] p-6 sm:p-8 shadow-xs text-center space-y-3.5">
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#475467]">
          <Crown className="w-3.5 h-3.5 text-[#101828]" />
          <span>
            Edisi Member{seriesOrder ? ` • Part ${seriesOrder}` : ''}
          </span>
        </div>

        <h3 className="text-xl sm:text-2xl font-bold text-[#101828] tracking-tight">
          {currentUser
            ? 'Aktifkan Paket Premium untuk Lanjut Membaca'
            : 'Lanjutkan Membaca Chapter Lengkap Bersama Member'}
        </h3>

        {seriesTitle && (
          <p className="text-xs font-semibold text-[#475467]">
            Series: {seriesTitle}
          </p>
        )}

        <p className="text-sm text-[#475467] max-w-xl mx-auto leading-relaxed">
          {currentUser ? (
            <>
              Akun <strong>{currentUser.name}</strong> saat ini aktif sebagai{' '}
              <span className="font-semibold text-[#101828]">Member Free</span>. Upgrade ke{' '}
              <strong>Member Premium</strong> untuk membuka seluruh part lanjutan series ini serta membaca artikel bebas iklan.
            </>
          ) : (
            <>
              Chapter pembuka series ini bisa dinikmati secara gratis. Masuk dengan akun{' '}
              <strong>Member Premium</strong> atau daftar terlebih dahulu untuk melanjutkan ke pembahasan lengkapnya.
            </>
          )}
        </p>

        {!currentUser ? (
          <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              type="button"
              onClick={onLoginClick}
              className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              <span>Masuk Akun Member</span>
            </button>
            <button
              type="button"
              onClick={onRegisterClick}
              className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-[#101828] text-sm font-semibold transition-colors cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              <span>Daftar Akun Baru</span>
            </button>
          </div>
        ) : (
          <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
            {onUpgradeClick && (
              <button
                type="button"
                onClick={onUpgradeClick}
                className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                <Crown className="w-4 h-4 text-amber-400" />
                <span>Upgrade ke Member Premium</span>
              </button>
            )}
            {firstFreePart && onSelectSlug && (
              <button
                type="button"
                onClick={() => onSelectSlug(firstFreePart.slug)}
                className="w-full sm:w-auto min-h-[44px] px-4 py-2 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-xs sm:text-sm font-semibold text-[#101828] cursor-pointer"
              >
                Baca Part {firstFreePart.seriesOrder} (Gratis)
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
