import React from 'react';
import { Lock, LogIn, UserPlus } from 'lucide-react';

interface MeteredPaywallModalProps {
  freeLimit: number;
  onLoginClick: () => void;
  onRegisterClick: () => void;
  onBackClick?: () => void;
}

export const MeteredPaywallModal: React.FC<MeteredPaywallModalProps> = ({
  freeLimit,
  onLoginClick,
  onRegisterClick,
  onBackClick,
}) => {
  return (
    <div className="relative -mt-16 pt-20 pb-4">
      {/* Smooth white fade directly over the truncated 2-paragraph preview */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-transparent via-white/90 to-white"
      />

      <div className="relative rounded-2xl border border-[#EAECF0] bg-white p-6 sm:p-8 shadow-xs text-center space-y-4">
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#475467]">
          <Lock className="w-3.5 h-3.5 text-[#101828]" />
          <span>
            {freeLimit <= 0
              ? 'Artikel Khusus Pembaca Terdaftar'
              : `Batas ${freeLimit} Artikel Gratis Tercapai`}
          </span>
        </div>

        <h2 className="text-xl sm:text-2xl font-bold text-[#101828] tracking-tight">
          Masuk untuk Lanjut Membaca
        </h2>

        <p className="text-sm text-[#475467] max-w-md mx-auto leading-relaxed">
          {freeLimit <= 0
            ? 'Silakan masuk atau buat akun gratis terlebih dahulu untuk membaca isi artikel selengkapnya.'
            : `Anda sudah membaca ${freeLimit} artikel gratis tanpa login. Masuk ke akun Anda atau daftar gratis untuk membuka seluruh artikel.`}
        </p>

        <div className="pt-1 flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            type="button"
            onClick={onLoginClick}
            className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            <span>Masuk ke Akun</span>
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

        {onBackClick && (
          <div className="pt-1">
            <button
              type="button"
              onClick={onBackClick}
              className="text-xs font-medium text-[#667085] hover:text-[#101828] transition-colors cursor-pointer"
            >
              Kembali ke Beranda
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
