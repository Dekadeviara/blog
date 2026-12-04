import React from 'react';

interface VerifiedAuthorBadgeProps {
  verified?: boolean;
  size?: 'sm' | 'md';
  tooltipAlign?: 'left' | 'center';
}

export const VerifiedAuthorBadge: React.FC<VerifiedAuthorBadgeProps> = ({
  verified,
  size = 'sm',
  tooltipAlign = 'center',
}) => {
  if (!verified) return null;

  const iconSize = size === 'md' ? 'w-4 h-4' : 'w-3.5 h-3.5';
  const posClass =
    tooltipAlign === 'left'
      ? 'left-0 translate-x-0'
      : 'left-1/2 -translate-x-1/2';

  return (
    <span
      className="relative inline-flex items-center shrink-0 group/verified"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <button
        type="button"
        aria-label="Penulis Terpercaya — Lihat syarat centang biru"
        className="inline-flex items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 cursor-help"
      >
        <svg
          viewBox="0 0 24 24"
          className={`${iconSize} text-[#1D9BF0] drop-shadow-[0_1px_1px_rgba(0,0,0,0.12)]`}
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M22.5 12.5c0-1.58-.875-2.95-2.148-3.6.154-.435.238-.905.238-1.4 0-2.21-1.71-3.998-3.818-3.998-.47 0-.92.084-1.336.25C14.818 2.415 13.51 1.5 12 1.5s-2.816.917-3.437 2.25c-.415-.165-.866-.25-1.336-.25-2.11 0-3.818 1.79-3.818 4 0 .494.083.964.237 1.4-1.272.65-2.147 2.018-2.147 3.6 0 1.495.782 2.798 1.942 3.486-.02.17-.032.34-.032.514 0 2.21 1.708 4 3.818 4 .47 0 .92-.086 1.335-.25.62 1.334 1.926 2.25 3.437 2.25 1.512 0 2.818-.916 3.437-2.25.415.163.865.248 1.336.248 2.11 0 3.818-1.79 3.818-4 0-.174-.012-.344-.033-.513 1.158-.687 1.943-1.99 1.943-3.484zm-6.616-3.334l-4.334 6.5a.75.75 0 01-1.158.114l-2.833-2.833a.75.75 0 111.06-1.06l2.192 2.19 3.803-5.706a.75.75 0 111.248.832l.022-.037z" />
        </svg>
      </button>

      <span
        role="tooltip"
        className={`pointer-events-none opacity-0 invisible group-hover/verified:opacity-100 group-hover/verified:visible group-focus-within/verified:opacity-100 group-focus-within/verified:visible transition-all duration-150 absolute bottom-full mb-2 ${posClass} z-50 w-64 p-3 rounded-xl bg-[#101828] text-white text-left shadow-xl border border-white/10`}
      >
        <span className="block text-[11px] font-bold text-sky-300 mb-1">
          Penulis Terpercaya
        </span>
        <span className="block text-[11px] leading-relaxed text-slate-200 font-normal whitespace-normal">
          Diberikan kepada penulis aktif yang telah melengkapi profil (foto, bio, username) &amp; menerbitkan minimal 5 artikel terkurasi, atau diverifikasi langsung oleh Redaksi.
        </span>
      </span>
    </span>
  );
};
