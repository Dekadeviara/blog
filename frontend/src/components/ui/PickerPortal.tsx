import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface PickerPortalProps {
  open: boolean;
  anchorRef: React.RefObject<HTMLElement | null>;
  onClose: () => void;
  title?: string;
  align?: 'left' | 'right';
  minWidth?: number;
  maxWidth?: number;
  matchAnchorWidth?: boolean;
  children: React.ReactNode;
}

interface PopoverCoords {
  top?: number;
  bottom?: number;
  left: number;
  width?: number;
  minWidth: number;
  maxWidth: number;
  maxHeight: number;
}

export const PickerPortal: React.FC<PickerPortalProps> = ({
  open,
  anchorRef,
  onClose,
  title,
  align = 'left',
  minWidth = 200,
  maxWidth = 360,
  matchAnchorWidth = false,
  children,
}) => {
  const panelRef = useRef<HTMLDivElement>(null);
  const [isMobile, setIsMobile] = useState(false);
  const [coords, setCoords] = useState<PopoverCoords>({
    top: 0,
    left: 0,
    minWidth,
    maxWidth,
    maxHeight: 320,
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 639px)');
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  useLayoutEffect(() => {
    if (!open || isMobile || typeof window === 'undefined') return;

    const updatePosition = () => {
      const anchor = anchorRef.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const margin = 8;

      const resolvedMinW = matchAnchorWidth ? Math.max(rect.width, minWidth) : minWidth;
      const clampedMaxW = Math.min(Math.max(maxWidth, rect.width), vw - margin * 2);
      const panelW = Math.min(Math.max(rect.width, resolvedMinW), clampedMaxW);

      const spaceBelow = vh - rect.bottom - margin;
      const spaceAbove = rect.top - margin;
      const placeAbove = spaceBelow < 240 && spaceAbove > spaceBelow;
      const availableH = Math.max(160, Math.min(360, (placeAbove ? spaceAbove : spaceBelow) - 6));

      let left = align === 'right' ? rect.right - panelW : rect.left;
      if (left + panelW > vw - margin) {
        left = vw - margin - panelW;
      }
      if (left < margin) {
        left = margin;
      }

      setCoords({
        top: placeAbove ? undefined : rect.bottom + 6,
        bottom: placeAbove ? vh - rect.top + 6 : undefined,
        left,
        width: matchAnchorWidth ? Math.min(Math.max(rect.width, minWidth), clampedMaxW) : undefined,
        minWidth: Math.min(resolvedMinW, vw - margin * 2),
        maxWidth: clampedMaxW,
        maxHeight: availableH,
      });
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, isMobile, anchorRef, align, minWidth, maxWidth, matchAnchorWidth]);

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };

    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (panelRef.current?.contains(target)) return;
      if (anchorRef.current?.contains(target)) return;
      onClose();
    };

    document.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown, { passive: true });
    return () => {
      document.removeEventListener('keydown', handleKeyDown, true);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
    };
  }, [open, anchorRef, onClose]);

  if (!open || typeof document === 'undefined') return null;

  if (isMobile) {
    return createPortal(
      <div
        className="fixed inset-0 z-[10000] bg-black/40 backdrop-blur-[1px] flex items-end justify-center"
        onClick={onClose}
      >
        <div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-label={title || 'Pilihan'}
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-lg bg-white rounded-t-2xl border-t border-[#EAECF0] shadow-2xl overflow-hidden flex flex-col max-h-[75dvh]"
        >
          <div className="pt-2.5 pb-2 px-4 border-b border-[#EAECF0] flex flex-col items-center shrink-0">
            <span className="w-10 h-1 rounded-full bg-[#D0D5DD] mb-2" />
            <div className="w-full flex items-center justify-between gap-2">
              <span className="text-sm font-bold text-[#101828] truncate">
                {title || 'Pilih Opsi'}
              </span>
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup"
                className="w-9 h-9 rounded-lg hover:bg-[#F2F4F7] flex items-center justify-center text-[#667085] hover:text-[#101828] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
          <div className="overflow-y-auto flex-1 overscroll-contain pb-[max(16px,env(safe-area-inset-bottom))]">
            {children}
          </div>
        </div>
      </div>,
      document.body
    );
  }

  return createPortal(
    <div
      ref={panelRef}
      style={{
        position: 'fixed',
        top: coords.top !== undefined ? `${coords.top}px` : undefined,
        bottom: coords.bottom !== undefined ? `${coords.bottom}px` : undefined,
        left: `${coords.left}px`,
        width: coords.width !== undefined ? `${coords.width}px` : undefined,
        minWidth: `${coords.minWidth}px`,
        maxWidth: `${coords.maxWidth}px`,
        maxHeight: `${coords.maxHeight}px`,
      }}
      className="z-[10000] bg-white rounded-xl border border-[#EAECF0] shadow-[0_12px_32px_rgba(16,24,40,0.14)] overflow-y-auto overscroll-contain"
    >
      {children}
    </div>,
    document.body
  );
};
