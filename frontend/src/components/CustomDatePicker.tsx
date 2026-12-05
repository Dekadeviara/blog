import React, { useMemo, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, Clock, X } from 'lucide-react';
import { PickerPortal } from './PickerPortal';

export type CustomDateMode = 'date' | 'datetime' | 'month';

interface CustomDatePickerProps {
  mode?: CustomDateMode;
  value: string;
  onChange: (value: string) => void;
  min?: string;
  placeholder?: string;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
  clearable?: boolean;
}

const MONTHS_FULL = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const WEEKDAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function parseDateValue(value: string, mode: CustomDateMode): {
  year: number;
  month: number; // 0-indexed
  day: number;
  hour: number;
  minute: number;
  valid: boolean;
} {
  const now = new Date();
  if (!value) {
    return {
      year: now.getFullYear(),
      month: now.getMonth(),
      day: now.getDate(),
      hour: now.getHours(),
      minute: now.getMinutes(),
      valid: false,
    };
  }

  if (mode === 'month') {
    const m = /^(\d{4})-(\d{2})$/.exec(value.trim());
    if (m) {
      return {
        year: Number(m[1]),
        month: Math.max(0, Math.min(11, Number(m[2]) - 1)),
        day: 1,
        hour: 0,
        minute: 0,
        valid: true,
      };
    }
  }

  const dt = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(value.trim());
  if (dt) {
    return {
      year: Number(dt[1]),
      month: Math.max(0, Math.min(11, Number(dt[2]) - 1)),
      day: Math.max(1, Math.min(31, Number(dt[3]))),
      hour: dt[4] ? Math.max(0, Math.min(23, Number(dt[4]))) : 9,
      minute: dt[5] ? Math.max(0, Math.min(59, Number(dt[5]))) : 0,
      valid: true,
    };
  }

  return {
    year: now.getFullYear(),
    month: now.getMonth(),
    day: now.getDate(),
    hour: 9,
    minute: 0,
    valid: false,
  };
}

function formatDisplay(value: string, mode: CustomDateMode, placeholder: string): string {
  const parsed = parseDateValue(value, mode);
  if (!parsed.valid) return placeholder;
  if (mode === 'month') {
    return `${MONTHS_FULL[parsed.month]} ${parsed.year}`;
  }
  const datePart = `${parsed.day} ${MONTHS_SHORT[parsed.month]} ${parsed.year}`;
  if (mode === 'datetime') {
    return `${datePart}, ${pad2(parsed.hour)}:${pad2(parsed.minute)}`;
  }
  return datePart;
}

export const CustomDatePicker: React.FC<CustomDatePickerProps> = ({
  mode = 'date',
  value,
  onChange,
  min,
  placeholder,
  disabled = false,
  ariaLabel,
  className = '',
  clearable = true,
}) => {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

  const parsed = useMemo(() => parseDateValue(value, mode), [value, mode]);
  const [viewYear, setViewYear] = useState(parsed.year);
  const [viewMonth, setViewMonth] = useState(parsed.month);
  const [todayIso, setTodayIso] = useState(() => {
    const n = new Date();
    return `${n.getFullYear()}-${pad2(n.getMonth() + 1)}-${pad2(n.getDate())}`;
  });

  const defaultPlaceholder =
    placeholder ||
    (mode === 'month'
      ? 'Pilih bulan'
      : mode === 'datetime'
      ? 'Pilih tanggal & jam'
      : 'Pilih tanggal');

  const handleOpenToggle = () => {
    if (disabled) return;
    if (!open) {
      const n = new Date();
      setTodayIso(`${n.getFullYear()}-${pad2(n.getMonth() + 1)}-${pad2(n.getDate())}`);
      setViewYear(parsed.year);
      setViewMonth(parsed.month);
    }
    setOpen((prev) => !prev);
  };

  const emitDate = (y: number, mZero: number, d: number, h: number, minVal: number) => {
    const dateStr = `${y}-${pad2(mZero + 1)}-${pad2(d)}`;
    if (mode === 'date') {
      onChange(dateStr);
      setOpen(false);
    } else if (mode === 'datetime') {
      onChange(`${dateStr}T${pad2(h)}:${pad2(minVal)}`);
    } else {
      onChange(`${y}-${pad2(mZero + 1)}`);
      setOpen(false);
    }
  };

  const shiftMonth = (delta: number) => {
    let m = viewMonth + delta;
    let y = viewYear;
    while (m < 0) {
      m += 12;
      y -= 1;
    }
    while (m > 11) {
      m -= 12;
      y += 1;
    }
    setViewYear(y);
    setViewMonth(m);
  };

  const calendarDays = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1).getDay(); // 0=Sun..6=Sat
    const startOffset = (firstDay + 6) % 7; // Mon=0..Sun=6
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ day: number | null; iso: string }> = [];
    for (let i = 0; i < startOffset; i++) {
      cells.push({ day: null, iso: '' });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        day: d,
        iso: `${viewYear}-${pad2(viewMonth + 1)}-${pad2(d)}`,
      });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const minDatePart = min ? min.slice(0, 10) : '';
  const selectedIso = parsed.valid
    ? `${parsed.year}-${pad2(parsed.month + 1)}-${pad2(parsed.day)}`
    : '';

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={ariaLabel || defaultPlaceholder}
        disabled={disabled}
        onClick={handleOpenToggle}
        className={`inline-flex items-center justify-between gap-2 text-left bg-white cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${className}`}
      >
        <span className={`truncate min-w-0 ${parsed.valid ? 'text-[#101828]' : 'text-[#98A2B3]'}`}>
          {formatDisplay(value, mode, defaultPlaceholder)}
        </span>
        <Calendar className="w-4 h-4 text-[#667085] shrink-0" />
      </button>

      <PickerPortal
        open={open}
        anchorRef={triggerRef}
        onClose={() => setOpen(false)}
        title={ariaLabel || defaultPlaceholder}
        minWidth={mode === 'month' ? 250 : 296}
        maxWidth={340}
      >
        <div className="p-3.5 space-y-3 select-none">
          {mode === 'month' ? (
            <>
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setViewYear((y) => y - 1)}
                  aria-label="Tahun sebelumnya"
                  className="w-8 h-8 rounded-lg border border-[#EAECF0] hover:bg-[#F2F4F7] flex items-center justify-center text-[#344054] cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-sm font-bold text-[#101828]">{viewYear}</span>
                <button
                  type="button"
                  onClick={() => setViewYear((y) => y + 1)}
                  aria-label="Tahun berikutnya"
                  className="w-8 h-8 rounded-lg border border-[#EAECF0] hover:bg-[#F2F4F7] flex items-center justify-center text-[#344054] cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {MONTHS_SHORT.map((mLabel, idx) => {
                  const isSelected = parsed.valid && parsed.year === viewYear && parsed.month === idx;
                  return (
                    <button
                      key={mLabel}
                      type="button"
                      onClick={() => emitDate(viewYear, idx, 1, 0, 0)}
                      className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[var(--brand-accent,#EA580C)] text-white'
                          : 'bg-[#F9FAFB] hover:bg-[#F2F4F7] text-[#344054]'
                      }`}
                    >
                      {mLabel}
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <>
              {/* Calendar Header */}
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  aria-label="Bulan sebelumnya"
                  className="w-8 h-8 rounded-lg border border-[#EAECF0] hover:bg-[#F2F4F7] flex items-center justify-center text-[#344054] cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-sm font-bold text-[#101828]">
                  {MONTHS_FULL[viewMonth]} {viewYear}
                </span>
                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  aria-label="Bulan berikutnya"
                  className="w-8 h-8 rounded-lg border border-[#EAECF0] hover:bg-[#F2F4F7] flex items-center justify-center text-[#344054] cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {/* Weekday Headers */}
              <div className="grid grid-cols-7 gap-1 text-center">
                {WEEKDAYS.map((wd) => (
                  <span key={wd} className="text-[11px] font-semibold text-[#667085] py-1">
                    {wd}
                  </span>
                ))}
              </div>

              {/* Days Grid */}
              <div className="grid grid-cols-7 gap-1">
                {calendarDays.map((cell, idx) => {
                  if (!cell.day) {
                    return <span key={`empty-${idx}`} className="h-9" />;
                  }
                  const isDisabled = Boolean(minDatePart && cell.iso < minDatePart);
                  const isSelected = cell.iso === selectedIso;
                  const isToday = cell.iso === todayIso;
                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      disabled={isDisabled}
                      onClick={() => emitDate(viewYear, viewMonth, cell.day!, parsed.hour, parsed.minute)}
                      className={`h-9 rounded-lg text-xs font-medium transition-colors ${
                        isDisabled
                          ? 'text-[#D0D5DD] cursor-not-allowed'
                          : isSelected
                          ? 'bg-[var(--brand-accent,#EA580C)] text-white font-bold cursor-pointer'
                          : isToday
                          ? 'border border-[var(--brand-accent,#EA580C)] text-[var(--brand-accent-hover,#C2410C)] font-semibold hover:bg-[#FFF7ED] cursor-pointer'
                          : 'text-[#344054] hover:bg-[#F2F4F7] cursor-pointer'
                      }`}
                    >
                      {cell.day}
                    </button>
                  );
                })}
              </div>

              {/* Time Selector for datetime mode */}
              {mode === 'datetime' && (
                <div className="pt-2.5 border-t border-[#EAECF0] flex items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#344054]">
                    <Clock className="w-3.5 h-3.5 text-[#667085]" />
                    <span>Jam (WIB)</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <div className="inline-flex items-center border border-[#D0D5DD] rounded-lg overflow-hidden bg-[#F9FAFB]">
                      <button
                        type="button"
                        onClick={() =>
                          emitDate(
                            parsed.year,
                            parsed.month,
                            parsed.day,
                            (parsed.hour + 23) % 24,
                            parsed.minute
                          )
                        }
                        className="px-2 py-1 text-xs font-bold text-[#344054] hover:bg-[#EAECF0] cursor-pointer"
                      >
                        -
                      </button>
                      <span className="px-2 py-1 text-xs font-mono font-bold text-[#101828] min-w-[28px] text-center">
                        {pad2(parsed.hour)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          emitDate(
                            parsed.year,
                            parsed.month,
                            parsed.day,
                            (parsed.hour + 1) % 24,
                            parsed.minute
                          )
                        }
                        className="px-2 py-1 text-xs font-bold text-[#344054] hover:bg-[#EAECF0] cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                    <span className="text-xs font-bold text-[#667085]">:</span>
                    <div className="inline-flex items-center border border-[#D0D5DD] rounded-lg overflow-hidden bg-[#F9FAFB]">
                      <button
                        type="button"
                        onClick={() =>
                          emitDate(
                            parsed.year,
                            parsed.month,
                            parsed.day,
                            parsed.hour,
                            (parsed.minute + 55) % 60
                          )
                        }
                        className="px-2 py-1 text-xs font-bold text-[#344054] hover:bg-[#EAECF0] cursor-pointer"
                      >
                        -
                      </button>
                      <span className="px-2 py-1 text-xs font-mono font-bold text-[#101828] min-w-[28px] text-center">
                        {pad2(parsed.minute)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          emitDate(
                            parsed.year,
                            parsed.month,
                            parsed.day,
                            parsed.hour,
                            (parsed.minute + 5) % 60
                          )
                        }
                        className="px-2 py-1 text-xs font-bold text-[#344054] hover:bg-[#EAECF0] cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Footer Actions */}
              <div className="pt-2 border-t border-[#EAECF0] flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const n = new Date();
                    setViewYear(n.getFullYear());
                    setViewMonth(n.getMonth());
                    emitDate(n.getFullYear(), n.getMonth(), n.getDate(), n.getHours(), n.getMinutes());
                  }}
                  className="text-xs font-semibold text-[var(--brand-accent-hover,#C2410C)] hover:underline cursor-pointer"
                >
                  Hari ini
                </button>
                <div className="flex items-center gap-2">
                  {clearable && value && (
                    <button
                      type="button"
                      onClick={() => {
                        onChange('');
                        setOpen(false);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#667085] hover:text-[#101828] cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                      <span>Kosongkan</span>
                    </button>
                  )}
                  {mode === 'datetime' && (
                    <button
                      type="button"
                      onClick={() => setOpen(false)}
                      className="px-3 py-1 rounded-lg bg-[#101828] text-white text-xs font-semibold cursor-pointer"
                    >
                      Selesai
                    </button>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </PickerPortal>
    </>
  );
};
