import React from 'react';
import { X, Megaphone } from 'lucide-react';
import { SponsorAdManagerPanel } from '../ads/SponsorAdManagerPanel';

interface AdminAdManagerModalProps {
  isOpen: boolean;
  token: string;
  onClose: () => void;
  onChanged?: () => void;
  onOpenReport?: (secretToken: string) => void;
}

export const AdminAdManagerModal: React.FC<AdminAdManagerModalProps> = ({
  isOpen,
  token,
  onClose,
  onChanged,
  onOpenReport,
}) => {
  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Kelola Iklan dan Pembayaran Midtrans"
      className="fixed inset-0 z-[92] flex items-center justify-center p-3 sm:p-5 bg-[#101828]/65 backdrop-blur-xs overflow-y-auto"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl bg-[#FFFFFF] rounded-3xl border border-[#EAECF0] shadow-2xl overflow-hidden my-auto max-h-[92dvh] flex flex-col"
      >
        <div className="px-5 sm:px-7 py-4 bg-white border-b border-[#EAECF0] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white flex items-center justify-center shrink-0">
              <Megaphone className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-[#101828]">
                Kelola Iklan Sponsor &amp; Pembayaran Midtrans
              </h2>
              <p className="text-xs text-[#667085]">
                Persetujuan pengiklan masuk, bobot rotasi, dan kredensial Midtrans di database
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengelola iklan"
            className="p-2 rounded-xl text-[#667085] hover:text-[#101828] hover:bg-[#F2F4F7] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-7 overflow-y-auto flex-1">
          <SponsorAdManagerPanel
            token={token}
            onChanged={onChanged}
            onOpenReport={onOpenReport}
          />
        </div>
      </div>
    </div>
  );
};
