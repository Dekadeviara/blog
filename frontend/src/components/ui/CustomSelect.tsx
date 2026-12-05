import React, { useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { PickerPortal } from './PickerPortal';

export interface CustomSelectOption {
  value: string;
  label: React.ReactNode;
  disabled?: boolean;
  searchText?: string;
}

interface CustomSelectProps {
  value: string | number;
  onChange: (value: string) => void;
  options: CustomSelectOption[];
  placeholder?: string;
  disabled?: boolean;
  ariaLabel?: string;
  title?: string;
  className?: string;
  align?: 'left' | 'right';
  searchable?: boolean;
  id?: string;
}

function getOptionText(opt: CustomSelectOption): string {
  if (opt.searchText) return opt.searchText;
  if (typeof opt.label === 'string' || typeof opt.label === 'number') {
    return String(opt.label);
  }
  return opt.value;
}

export const CustomSelect: React.FC<CustomSelectProps> = ({
  value,
  onChange,
  options,
  placeholder = 'Pilih...',
  disabled = false,
  ariaLabel,
  title,
  className = '',
  align = 'left',
  searchable,
  id,
}) => {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(-1);

  const normalizedValue = String(value ?? '');
  const selectedOption = useMemo(
    () => options.find((opt) => String(opt.value) === normalizedValue),
    [options, normalizedValue]
  );

  const showSearch = searchable ?? options.length >= 12;

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) => getOptionText(opt).toLowerCase().includes(q));
  }, [options, query]);

  const handleClose = () => {
    setOpen(false);
    setQuery('');
    setActiveIndex(-1);
  };

  const handleToggle = () => {
    if (disabled) return;
    if (open) {
      handleClose();
      return;
    }
    const idx = options.findIndex((opt) => String(opt.value) === normalizedValue && !opt.disabled);
    setActiveIndex(idx >= 0 ? idx : 0);
    setOpen(true);
  };

  const handleSelect = (opt: CustomSelectOption) => {
    if (opt.disabled) return;
    onChange(String(opt.value));
    handleClose();
    triggerRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) {
        handleToggle();
        return;
      }
      const step = e.key === 'ArrowDown' ? 1 : -1;
      const len = filteredOptions.length;
      if (len === 0) return;
      let next = activeIndex;
      for (let i = 0; i < len; i++) {
        next = (next + step + len) % len;
        if (!filteredOptions[next]?.disabled) {
          setActiveIndex(next);
          break;
        }
      }
    } else if ((e.key === 'Enter' || e.key === ' ') && open) {
      e.preventDefault();
      const target = filteredOptions[activeIndex];
      if (target && !target.disabled) {
        handleSelect(target);
      }
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel || title}
        disabled={disabled}
        onClick={handleToggle}
        onKeyDown={handleKeyDown}
        className={`inline-flex items-center justify-between gap-2 text-left cursor-pointer disabled:cursor-not-allowed ${className}`}
      >
        <span className="truncate min-w-0 flex-1">
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-[#667085] shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180 text-[#101828]' : ''
          }`}
        />
      </button>

      <PickerPortal
        open={open}
        anchorRef={triggerRef}
        onClose={handleClose}
        title={ariaLabel || title || 'Pilih Opsi'}
        align={align}
        minWidth={190}
        maxWidth={380}
        matchAnchorWidth
      >
        {showSearch && (
          <div className="p-2 border-b border-[#EAECF0] sticky top-0 bg-white z-10">
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 text-[#667085] absolute left-2.5 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIndex(0);
                }}
                placeholder="Cari pilihan..."
                autoFocus
                className="w-full h-9 pl-8 pr-2.5 text-xs bg-[#F9FAFB] border border-[#EAECF0] rounded-lg outline-none focus:border-[#101828] text-[#101828]"
              />
            </div>
          </div>
        )}

        <div role="listbox" aria-label={ariaLabel || title} className="p-1.5 space-y-0.5">
          {filteredOptions.length === 0 ? (
            <div className="px-3 py-4 text-center text-xs text-[#667085]">
              Pilihan tidak ditemukan
            </div>
          ) : (
            filteredOptions.map((opt, idx) => {
              const isSelected = String(opt.value) === normalizedValue;
              const isHighlighted = idx === activeIndex;
              return (
                <button
                  key={`${String(opt.value)}-${idx}`}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  disabled={opt.disabled}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => handleSelect(opt)}
                  className={`w-full min-h-[42px] sm:min-h-[36px] px-3 py-2 sm:py-1.5 rounded-lg flex items-center justify-between gap-2.5 text-left text-xs sm:text-[13px] transition-colors ${
                    opt.disabled
                      ? 'text-[#98A2B3] opacity-60 cursor-not-allowed'
                      : isSelected
                      ? 'bg-[#FFF7ED] text-[var(--brand-accent-hover,#C2410C)] font-semibold cursor-pointer'
                      : isHighlighted
                      ? 'bg-[#F2F4F7] text-[#101828] cursor-pointer'
                      : 'text-[#344054] hover:bg-[#F9FAFB] hover:text-[#101828] cursor-pointer'
                  }`}
                >
                  <span className="break-words min-w-0 flex-1 leading-snug">{opt.label}</span>
                  {isSelected && (
                    <Check className="w-4 h-4 text-[var(--brand-accent,#EA580C)] shrink-0" />
                  )}
                </button>
              );
            })
          )}
        </div>
      </PickerPortal>
    </>
  );
};
