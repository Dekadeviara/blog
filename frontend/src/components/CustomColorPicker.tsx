import React, { useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { PickerPortal } from './PickerPortal';

interface CustomColorPickerProps {
  value: string;
  onChange: (hex: string) => void;
  ariaLabel?: string;
  className?: string;
}

const PRESET_COLORS = [
  '#EA580C',
  '#C2410C',
  '#DC2626',
  '#E11D48',
  '#DB2777',
  '#9333EA',
  '#4F46E5',
  '#2563EB',
  '#0284C7',
  '#0D9488',
  '#059669',
  '#16A34A',
  '#CA8A04',
  '#D97706',
  '#101828',
  '#344054',
  '#475467',
  '#667085',
];

function normalizeHex(raw: string): string {
  const cleaned = raw.trim().toUpperCase();
  if (/^#[0-9A-F]{6}$/.test(cleaned)) return cleaned;
  return '#EA580C';
}

export const CustomColorPicker: React.FC<CustomColorPickerProps> = ({
  value,
  onChange,
  ariaLabel = 'Pilih warna',
  className = '',
}) => {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const normalized = normalizeHex(value);
  const [hexDraft, setHexDraft] = useState(normalized);

  const applyHex = (next: string) => {
    const up = next.trim().toUpperCase();
    setHexDraft(up);
    if (/^#[0-9A-F]{6}$/.test(up)) {
      onChange(up);
    }
  };

  const handleToggle = () => {
    if (!open) {
      setHexDraft(normalized);
    }
    setOpen((p) => !p);
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-expanded={open}
        onClick={handleToggle}
        className={`w-9 h-9 rounded-lg border border-[#D0D5DD] bg-white p-1 cursor-pointer shrink-0 hover:border-[#98A2B3] transition-colors ${className}`}
      >
        <span
          className="block w-full h-full rounded-[4px] border border-black/10"
          style={{ backgroundColor: normalized }}
        />
      </button>

      <PickerPortal
        open={open}
        anchorRef={triggerRef}
        onClose={() => setOpen(false)}
        title={ariaLabel}
        minWidth={248}
        maxWidth={290}
      >
        <div className="p-3.5 space-y-3">
          <div className="grid grid-cols-6 gap-2">
            {PRESET_COLORS.map((hex) => {
              const selected = hex === normalized;
              return (
                <button
                  key={hex}
                  type="button"
                  aria-label={`Warna ${hex}`}
                  onClick={() => {
                    onChange(hex);
                    setHexDraft(hex);
                    setOpen(false);
                  }}
                  style={{ backgroundColor: hex }}
                  className={`w-8 h-8 rounded-lg flex items-center justify-center transition-transform hover:scale-105 cursor-pointer ${
                    selected ? 'ring-2 ring-offset-1 ring-[#101828]' : 'border border-black/10'
                  }`}
                >
                  {selected && <Check className="w-3.5 h-3.5 text-white drop-shadow" />}
                </button>
              );
            })}
          </div>

          <div className="pt-2 border-t border-[#EAECF0] flex items-center gap-2">
            <span
              className="w-7 h-7 rounded-md border border-black/10 shrink-0"
              style={{
                backgroundColor: /^#[0-9A-F]{6}$/.test(hexDraft) ? hexDraft : normalized,
              }}
            />
            <input
              type="text"
              value={hexDraft}
              onChange={(e) => applyHex(e.target.value)}
              placeholder="#EA580C"
              maxLength={7}
              className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono border border-[#D0D5DD] rounded-lg outline-none focus:border-[#101828]"
            />
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="px-2.5 py-1.5 rounded-lg bg-[#101828] text-white text-xs font-semibold cursor-pointer"
            >
              OK
            </button>
          </div>
        </div>
      </PickerPortal>
    </>
  );
};
