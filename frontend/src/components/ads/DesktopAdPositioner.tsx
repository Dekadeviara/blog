import React, { useRef, useState } from 'react';
import {
  Laptop,
  Smartphone,
  Maximize2,
  MousePointerClick,
  Crosshair,
  X,
  ExternalLink,
  PanelTop,
  FileText,
  LayoutGrid,
} from 'lucide-react';
import { parseFrequencyMinutes, type AdAlignment, type AdFrequency, type AdPlacement, type Article } from '../../types';
import { CustomSelect } from '../ui/CustomSelect';

export type AspectRatioOption = 'free' | '1:1' | '16:9' | '4:3' | '9:16';

export interface DesktopPositionerValue {
  imageUrl: string;
  mobileImageUrl?: string;
  title: string;
  targetUrl: string;
  ctaText: string;
  openNewTab: boolean;
  openOnClose: boolean;
  placements: AdPlacement[];
  desktopWidth: string;
  desktopHeight: string;
  useCustomPosition: boolean;
  canvasX: number;
  canvasY: number;
  aspectRatio: AspectRatioOption;
  popupBackdrop: boolean;
  alignment: AdAlignment;
  objectFit: 'cover' | 'contain';
  frequency: AdFrequency;
  middleAfterParagraph: number;
  targetCategory: string;
  targetArticleSlugs: string[];
}

interface DesktopAdPositionerProps {
  value: DesktopPositionerValue;
  categories: string[];
  articles?: Article[];
  onChange: (patch: Partial<DesktopPositionerValue>) => void;
}

const REF_W = 1440;
const REF_H = 810;

function parseCssToRefPx(
  raw: string,
  axisMax: number,
  fallback: number,
  containerPx?: number
): number {
  const s = (raw || '').trim().toLowerCase();
  if (!s || s === 'auto') return fallback;
  const num = parseFloat(s);
  if (!Number.isFinite(num) || num <= 0) return fallback;
  if (s.endsWith('%')) {
    return Math.round((num / 100) * (containerPx || axisMax));
  }
  if (s.endsWith('vw')) {
    return Math.round((num / 100) * REF_W);
  }
  if (s.endsWith('vh')) {
    return Math.round((num / 100) * REF_H);
  }
  return Math.round(Math.min(num, containerPx || axisMax));
}

function normalizeUnitOnBlur(raw: string, fallback: string): string {
  const s = (raw || '').trim();
  if (!s) return fallback;
  if (/^\d+(\.\d+)?$/.test(s)) return `${s}px`;
  return s;
}

function getRatioMultiplier(ratio: AspectRatioOption): number | null {
  switch (ratio) {
    case '1:1':
      return 1;
    case '16:9':
      return 9 / 16;
    case '4:3':
      return 3 / 4;
    case '9:16':
      return 16 / 9;
    default:
      return null;
  }
}

interface DropZoneDef {
  key: AdPlacement;
  label: string;
  boxClass: string;
  centerX: number;
  centerY: number;
  minX: number;
  maxX: number;
}

const LANDING_ZONES: DropZoneDef[] = [
  {
    key: 'landing_top_leaderboard',
    label: 'Atas Halaman (Leaderboard)',
    boxClass: 'top-[13%] left-[6%] right-[6%] h-[9%]',
    centerX: 50,
    centerY: 17,
    minX: 6,
    maxX: 94,
  },
  {
    key: 'landing_below_hero',
    label: 'Bawah Banner Utama',
    boxClass: 'top-[47%] left-[6%] right-[6%] h-[8%]',
    centerX: 50,
    centerY: 51,
    minX: 6,
    maxX: 94,
  },
  {
    key: 'landing_below_categories',
    label: 'Bawah Navigasi Kategori (Leaderboard)',
    boxClass: 'top-[57%] left-[6%] right-[6%] h-[9%]',
    centerX: 50,
    centerY: 61,
    minX: 6,
    maxX: 94,
  },
  {
    key: 'landing_between_grid',
    label: 'Tengah Daftar Kategori',
    boxClass: 'top-[69%] left-[6%] right-[6%] h-[8%]',
    centerX: 50,
    centerY: 73,
    minX: 6,
    maxX: 94,
  },
  {
    key: 'landing_after_categories',
    label: 'Setelah Kategori Terakhir (Leaderboard)',
    boxClass: 'top-[80%] left-[6%] right-[6%] h-[9%]',
    centerX: 50,
    centerY: 84,
    minX: 6,
    maxX: 94,
  },
  {
    key: 'bottom_sticky',
    label: 'Sticky Bawah Layar (Ala Kompas)',
    boxClass: 'bottom-[2%] left-[12%] right-[12%] h-[9%]',
    centerX: 50,
    centerY: 94,
    minX: 12,
    maxX: 88,
  },
];

const ARTICLE_ZONES: DropZoneDef[] = [
  {
    key: 'article_top',
    label: 'Atas Artikel',
    boxClass: 'top-[38%] left-[6%] w-[56%] h-[10%]',
    centerX: 34,
    centerY: 43,
    minX: 6,
    maxX: 62,
  },
  {
    key: 'article_middle',
    label: 'Tengah Paragraf',
    boxClass: 'top-[55%] left-[6%] w-[56%] h-[10%]',
    centerX: 34,
    centerY: 60,
    minX: 6,
    maxX: 62,
  },
  {
    key: 'article_bottom',
    label: 'Bawah Artikel',
    boxClass: 'top-[72%] left-[6%] w-[56%] h-[10%]',
    centerX: 34,
    centerY: 77,
    minX: 6,
    maxX: 62,
  },
  {
    key: 'article_sidebar_top',
    label: 'Sidebar Kanan Atas',
    boxClass: 'top-[16%] left-[65%] w-[29%] h-[15%]',
    centerX: 79,
    centerY: 23,
    minX: 65,
    maxX: 94,
  },
  {
    key: 'article_sidebar_middle',
    label: 'Sidebar Kanan Tengah',
    boxClass: 'top-[39%] left-[65%] w-[29%] h-[15%]',
    centerX: 79,
    centerY: 46,
    minX: 65,
    maxX: 94,
  },
  {
    key: 'article_sidebar_bottom',
    label: 'Sidebar Kanan Bawah',
    boxClass: 'top-[62%] left-[65%] w-[29%] h-[16%]',
    centerX: 79,
    centerY: 70,
    minX: 65,
    maxX: 94,
  },
  {
    key: 'bottom_sticky',
    label: 'Sticky Bawah Layar (Ala Kompas)',
    boxClass: 'bottom-[2%] left-[12%] right-[12%] h-[10%]',
    centerX: 50,
    centerY: 94,
    minX: 12,
    maxX: 88,
  },
];

type TargetDestination = 'popup' | 'article' | 'landing';

function isSlotInDestination(slot: AdPlacement, dest: TargetDestination): boolean {
  if (dest === 'article') {
    return slot.startsWith('article_') || slot === 'bottom_sticky';
  }
  if (dest === 'landing') {
    return (slot.startsWith('landing_') && slot !== 'landing_popup') || slot === 'bottom_sticky';
  }
  return slot === 'landing_popup';
}

function inferDestination(placements: AdPlacement[]): TargetDestination {
  if (placements.some((p) => p.startsWith('article_'))) return 'article';
  if (
    placements.some(
      (p) =>
        p === 'landing_top_leaderboard' ||
        p === 'landing_below_hero' ||
        p === 'landing_below_categories' ||
        p === 'landing_between_grid' ||
        p === 'landing_after_categories' ||
        p === 'bottom_sticky'
    )
  ) {
    return 'landing';
  }
  return 'popup';
}

export const DesktopAdPositioner: React.FC<DesktopAdPositionerProps> = ({
  value,
  categories,
  articles = [],
  onChange,
}) => {
  const screenRef = useRef<HTMLDivElement>(null);
  const zoneRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const [dest, setDest] = useState<TargetDestination>(() => inferDestination(value.placements));
  const [povMode, setPovMode] = useState<'laptop' | 'mobile'>('laptop');
  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const [hoveredDropZone, setHoveredDropZone] = useState<AdPlacement | null>(null);

  const dragOriginRef = useRef<{
    startClientX: number;
    startClientY: number;
    startCanvasX: number;
    startCanvasY: number;
    startW: number;
    startH: number;
  } | null>(null);

  const findZoneCoords = (slotKey: AdPlacement): { x: number; y: number } | null => {
    const allZones = [...LANDING_ZONES, ...ARTICLE_ZONES];
    const found = allZones.find((z) => z.key === slotKey);
    return found ? { x: found.centerX, y: found.centerY } : null;
  };

  const activeZoneKey =
    dest === 'article'
      ? value.placements.find((p) => isSlotInDestination(p, 'article'))
      : dest === 'landing'
        ? value.placements.find((p) => isSlotInDestination(p, 'landing'))
        : undefined;
  const activeZoneDef = [...LANDING_ZONES, ...ARTICLE_ZONES].find((z) => z.key === activeZoneKey);
  const activeZoneCoords = activeZoneKey ? findZoneCoords(activeZoneKey) : null;

  const isInlineSlot = dest !== 'popup' && !value.useCustomPosition;
  const supportsAlignment =
    isInlineSlot &&
    value.desktopWidth !== '100%' &&
    !activeZoneKey?.startsWith('article_sidebar_') &&
    activeZoneKey !== 'bottom_sticky';

  const slotContainerWidthPx = !isInlineSlot
    ? REF_W - 40
    : activeZoneKey?.startsWith('article_sidebar_')
      ? Math.round(REF_W * 0.29)
      : activeZoneKey === 'bottom_sticky'
        ? Math.round(REF_W * 0.76)
        : activeZoneKey?.startsWith('article_')
          ? Math.round(REF_W * 0.56)
          : Math.round(REF_W * 0.88);

  const widthPx = parseCssToRefPx(
    value.desktopWidth,
    REF_W - 40,
    dest === 'popup' ? 920 : 440,
    slotContainerWidthPx
  );
  const rawHeightPx =
    value.desktopHeight === 'auto'
      ? Math.round(widthPx * (9 / 16))
      : parseCssToRefPx(value.desktopHeight, REF_H - 40, dest === 'popup' ? 440 : 200);

  const widthPct = Math.min(96, Math.max(8, (widthPx / REF_W) * 100));
  const heightPct = Math.min(92, Math.max(4, (rawHeightPx / REF_H) * 100));

  const computeInlineAlignedX = (): number | null => {
    if (!activeZoneDef) return activeZoneCoords?.x ?? null;
    if (!supportsAlignment || widthPct >= activeZoneDef.maxX - activeZoneDef.minX) {
      return activeZoneDef.centerX;
    }
    const denom = Math.max(1, 100 - widthPct);
    const targetLeftEdge =
      value.alignment === 'left'
        ? activeZoneDef.minX
        : value.alignment === 'right'
          ? activeZoneDef.maxX - widthPct
          : (activeZoneDef.minX + activeZoneDef.maxX - widthPct) / 2;
    return Math.round(Math.min(100, Math.max(0, (targetLeftEdge / denom) * 100)));
  };

  const inlineAlignedX = computeInlineAlignedX();

  const cx =
    dest !== 'popup' && !value.useCustomPosition && !isDragging && inlineAlignedX !== null
      ? inlineAlignedX
      : Math.min(100, Math.max(0, value.canvasX ?? 50));
  const cy =
    dest !== 'popup' && !value.useCustomPosition && !isDragging && activeZoneCoords
      ? activeZoneCoords.y
      : Math.min(100, Math.max(0, value.canvasY ?? 50));

  const switchDestination = (next: TargetDestination) => {
    setDest(next);
    if (next === 'popup') {
      onChange({
        useCustomPosition: true,
        placements: ['landing_popup'],
      });
    } else if (next === 'article') {
      const existingArticle = value.placements.filter((p) => isSlotInDestination(p, 'article'));
      const nextPlacements: AdPlacement[] =
        existingArticle.length > 0 ? existingArticle : ['article_middle', 'article_sidebar_middle'];
      const coords = findZoneCoords(nextPlacements[0]);
      onChange({
        useCustomPosition: false,
        popupBackdrop: false,
        desktopWidth: '100%',
        desktopHeight: 'auto',
        aspectRatio: 'free',
        placements: nextPlacements,
        ...(coords ? { canvasX: coords.x, canvasY: coords.y } : {}),
      });
    } else {
      const existingLanding = value.placements.filter((p) => isSlotInDestination(p, 'landing'));
      const nextPlacements: AdPlacement[] =
        existingLanding.length > 0 ? existingLanding : ['landing_below_hero'];
      const coords = findZoneCoords(nextPlacements[0]);
      onChange({
        useCustomPosition: false,
        popupBackdrop: false,
        placements: nextPlacements,
        ...(coords ? { canvasX: coords.x, canvasY: coords.y } : {}),
      });
    }
  };

  const applyRatio = (ratio: AspectRatioOption) => {
    const mult = getRatioMultiplier(ratio);
    if (!mult) {
      onChange({ aspectRatio: 'free' });
      return;
    }
    const baseW = Math.max(
      200,
      Math.min(920, ratio === '1:1' ? Math.min(440, widthPx) : widthPx)
    );
    const nextH = Math.round(baseW * mult);
    onChange({
      aspectRatio: ratio,
      desktopWidth: `${baseW}px`,
      desktopHeight: `${nextH}px`,
    });
  };

  const applyQuickPreset = (preset: 'sticky' | 'billboard' | 'wide' | 'box') => {
    if (preset === 'sticky') {
      const stickyCoords = findZoneCoords('bottom_sticky');
      onChange({
        aspectRatio: 'free',
        desktopWidth: '728px',
        desktopHeight: '90px',
        ...(dest !== 'popup'
          ? {
              useCustomPosition: false,
              placements: ['bottom_sticky'],
              ...(stickyCoords ? { canvasX: stickyCoords.x, canvasY: stickyCoords.y } : {}),
            }
          : {}),
      });
      return;
    }
    const fallbackZone = activeZones[0]?.key;
    const coords = fallbackZone ? findZoneCoords(fallbackZone) : null;
    const dims =
      preset === 'billboard'
        ? { w: '970px', h: '250px' }
        : preset === 'box'
          ? { w: '300px', h: '250px' }
          : { w: '100%', h: '200px' };
    onChange({
      aspectRatio: 'free',
      desktopWidth: dims.w,
      desktopHeight: dims.h,
      ...(dest !== 'popup' && value.useCustomPosition && preset === 'wide'
        ? {
            useCustomPosition: false,
            ...(coords ? { canvasX: coords.x, canvasY: coords.y } : {}),
          }
        : {}),
    });
  };

  const detectDropZoneAtPointer = (clientX: number, clientY: number): AdPlacement | null => {
    const zones = dest === 'landing' ? LANDING_ZONES : dest === 'article' ? ARTICLE_ZONES : [];
    for (const z of zones) {
      const el = zoneRefs.current[z.key];
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
        return z.key;
      }
    }
    return null;
  };

  const handleBoxPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).dataset.resizeHandle === 'true') return;
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setIsDragging(true);
    dragOriginRef.current = {
      startClientX: e.clientX,
      startClientY: e.clientY,
      startCanvasX: cx,
      startCanvasY: cy,
      startW: widthPx,
      startH: rawHeightPx,
    };
  };

  const handleBoxPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || !dragOriginRef.current || !screenRef.current) return;
    const rect = screenRef.current.getBoundingClientRect();
    const dxPct = ((e.clientX - dragOriginRef.current.startClientX) / rect.width) * 100;
    const dyPct = ((e.clientY - dragOriginRef.current.startClientY) / rect.height) * 100;
    const nextX = Math.round(Math.min(100, Math.max(0, dragOriginRef.current.startCanvasX + dxPct)));
    const nextY = Math.round(Math.min(100, Math.max(0, dragOriginRef.current.startCanvasY + dyPct)));

    if (dest !== 'popup' && !value.useCustomPosition) {
      setHoveredDropZone(detectDropZoneAtPointer(e.clientX, e.clientY));
    } else if (hoveredDropZone) {
      setHoveredDropZone(null);
    }

    onChange({
      useCustomPosition: dest === 'popup' ? true : value.useCustomPosition,
      canvasX: nextX,
      canvasY: nextY,
    });
  };

  const handleBoxPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    setIsDragging(false);
    if (dest !== 'popup' && !value.useCustomPosition) {
      const hit = detectDropZoneAtPointer(e.clientX, e.clientY);
      setHoveredDropZone(null);
      if (hit) {
        selectSlot(hit, true);
      }
    }
    dragOriginRef.current = null;
  };

  const handleResizePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setIsResizing(true);
    dragOriginRef.current = {
      startClientX: e.clientX,
      startClientY: e.clientY,
      startCanvasX: cx,
      startCanvasY: cy,
      startW: widthPx,
      startH: rawHeightPx,
    };
  };

  const handleResizePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isResizing || !dragOriginRef.current || !screenRef.current) return;
    const rect = screenRef.current.getBoundingClientRect();
    const scaleX = REF_W / rect.width;
    const scaleY = REF_H / rect.height;
    const deltaW = (e.clientX - dragOriginRef.current.startClientX) * scaleX;
    const deltaH = (e.clientY - dragOriginRef.current.startClientY) * scaleY;

    const nextW = Math.round(Math.min(1320, Math.max(180, dragOriginRef.current.startW + deltaW)));
    const mult = getRatioMultiplier(value.aspectRatio);
    const nextH = mult
      ? Math.round(Math.min(760, Math.max(60, nextW * mult)))
      : Math.round(Math.min(760, Math.max(50, dragOriginRef.current.startH + deltaH)));

    onChange({
      desktopWidth: `${nextW}px`,
      desktopHeight: `${nextH}px`,
    });
  };

  const handleResizePointerUp = () => {
    setIsResizing(false);
    dragOriginRef.current = null;
  };

  const selectSlot = (slotKey: AdPlacement, exclusiveDrop = false) => {
    const currentGroupSlots = value.placements.filter((p) => isSlotInDestination(p, dest));
    const exists = currentGroupSlots.includes(slotKey);
    const coords = findZoneCoords(slotKey);
    const slimStickyPatch =
      slotKey === 'bottom_sticky' && rawHeightPx > 140
        ? { desktopWidth: '728px', desktopHeight: '90px', aspectRatio: 'free' as AspectRatioOption }
        : slotKey === 'landing_top_leaderboard' ||
            slotKey === 'landing_below_categories' ||
            slotKey === 'landing_after_categories'
          ? { desktopWidth: '100%', desktopHeight: '120px', aspectRatio: 'free' as AspectRatioOption }
          : {};

    if (exclusiveDrop || slotKey === 'bottom_sticky') {
      onChange({
        useCustomPosition: false,
        placements: [slotKey],
        ...slimStickyPatch,
        ...(coords ? { canvasX: coords.x, canvasY: coords.y } : {}),
      });
      return;
    }
    const next = exists
      ? currentGroupSlots.filter((p) => p !== slotKey)
      : [...currentGroupSlots.filter((p) => p !== 'bottom_sticky'), slotKey];
    if (next.length === 0) return;
    const focusCoords = findZoneCoords(exists ? next[0] : slotKey);
    onChange({
      useCustomPosition: false,
      placements: next,
      ...(focusCoords ? { canvasX: focusCoords.x, canvasY: focusCoords.y } : {}),
    });
  };

  const activeZones = dest === 'article' ? ARTICLE_ZONES : dest === 'landing' ? LANDING_ZONES : [];

  const toggleTargetArticle = (slug: string) => {
    const current = value.targetArticleSlugs || [];
    const next = current.includes(slug)
      ? current.filter((s) => s !== slug)
      : [...current, slug];
    onChange({ targetArticleSlugs: next });
  };

  const renderCategoryAndArticleTargeting = () => {
    if (dest !== 'article') return null;
    const categoryArticles = value.targetCategory
      ? articles.filter((a) => a.category === value.targetCategory)
      : [];
    const selectedSlugs = value.targetArticleSlugs || [];

    return (
      <div className="space-y-2.5">
        <div className="inline-flex items-center gap-2 text-xs text-[#344054] font-semibold">
          <span>Kategori:</span>
          <CustomSelect
            value={value.targetCategory}
            onChange={(val) =>
              onChange({
                targetCategory: val,
                targetArticleSlugs: [],
              })
            }
            ariaLabel="Filter kategori target iklan"
            className="min-h-[34px] px-2.5 py-1 text-xs border border-[#D0D5DD] rounded-lg bg-white text-[#344054]"
            options={[
              { value: '', label: 'Semua Kategori Artikel' },
              ...categories.map((cat) => ({ value: cat, label: `Khusus: ${cat}` })),
            ]}
          />
        </div>

        {value.targetCategory && (
          <div className="rounded-xl border border-[#EAECF0] bg-[#F9FAFB] p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[#344054]">
                Pilih artikel di kategori {value.targetCategory} (bisa pilih 1, beberapa, atau semua):
              </span>
              <span className="text-[11px] text-[#667085]">
                {selectedSlugs.length === 0
                  ? `Semua (${categoryArticles.length} artikel)`
                  : `${selectedSlugs.length} artikel dipilih`}
              </span>
            </div>

            {categoryArticles.length === 0 ? (
              <p className="text-[11px] text-[#667085]">
                Belum ada artikel pada kategori ini.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => onChange({ targetArticleSlugs: [] })}
                  className={`px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                    selectedSlugs.length === 0
                      ? 'bg-[#101828] text-white border-[#101828]'
                      : 'bg-white text-[#344054] border-[#D0D5DD] hover:bg-[#F2F4F7]'
                  }`}
                >
                  {selectedSlugs.length === 0 ? '✓ ' : ''}Semua Artikel ({categoryArticles.length})
                </button>
                {categoryArticles.map((art) => {
                  const active = selectedSlugs.includes(art.slug);
                  return (
                    <button
                      key={art.slug}
                      type="button"
                      onClick={() => toggleTargetArticle(art.slug)}
                      title={art.title}
                      className={`max-w-[260px] truncate px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#14083F] text-white border-[#14083F]'
                          : 'bg-white text-[#344054] border-[#D0D5DD] hover:border-[#101828]'
                      }`}
                    >
                      {active ? `✓ ${art.title}` : art.title}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  let targetHost = 'aplikasidagang.co.id';
  try {
    if (value.targetUrl) {
      targetHost = new URL(value.targetUrl).hostname.replace(/^www\./, '');
    }
  } catch {
    // keep default
  }

  return (
    <div className="bg-white rounded-2xl border border-[#EAECF0] p-4 sm:p-5 space-y-4">
      <div className="border-b border-[#EAECF0] pb-3.5 space-y-3">
        <div>
          <h3 className="text-sm font-bold text-[#101828] flex items-center gap-2">
            <Laptop className="w-4 h-4 text-[#101828]" />
            <span>
              {dest === 'article'
                ? '2. Pilih Tempat Tampil (Mode Simpel Artikel)'
                : '2. Pilih Tempat Tampil & Ukuran (POV Laptop)'}
            </span>
          </h3>
          <p className="text-xs text-[#667085] mt-0.5">
            {dest === 'article'
              ? 'Untuk di artikel, ukuran & tata letak otomatis dibuat rapi tanpa dobel. Untuk Popup & Halaman Depan tetap bisa custom bebas.'
              : 'Pilih iklan mau muncul di mana, lalu geser atau tarik sudut kanan bawah kotak iklan di layar laptop.'}
          </p>
        </div>

        {/* 3 Pilihan Utama yang Super Jelas */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => switchDestination('popup')}
            className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-2.5 ${
              dest === 'popup'
                ? 'border-[#101828] bg-[#101828] text-white shadow-xs'
                : 'border-[#EAECF0] bg-[#F9FAFB] text-[#344054] hover:border-[#D0D5DD]'
            }`}
          >
            <PanelTop className="w-4 h-4 mt-0.5 shrink-0" />
            <div>
              <div className="text-xs font-bold">Popup Awal Web (Custom)</div>
              <div className={`text-[11px] mt-0.5 ${dest === 'popup' ? 'text-slate-300' : 'text-[#667085]'}`}>
                Bebas atur ukuran &amp; posisi saat web dibuka
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => switchDestination('article')}
            className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-2.5 ${
              dest === 'article'
                ? 'border-[#101828] bg-[#101828] text-white shadow-xs'
                : 'border-[#EAECF0] bg-[#F9FAFB] text-[#344054] hover:border-[#D0D5DD]'
            }`}
          >
            <FileText className="w-4 h-4 mt-0.5 shrink-0" />
            <div>
              <div className="text-xs font-bold">Di Dalam Artikel (Otomatis)</div>
              <div className={`text-[11px] mt-0.5 ${dest === 'article' ? 'text-slate-300' : 'text-[#667085]'}`}>
                Rapi otomatis saat pembaca membaca artikel
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => switchDestination('landing')}
            className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-2.5 ${
              dest === 'landing'
                ? 'border-[#101828] bg-[#101828] text-white shadow-xs'
                : 'border-[#EAECF0] bg-[#F9FAFB] text-[#344054] hover:border-[#D0D5DD]'
            }`}
          >
            <LayoutGrid className="w-4 h-4 mt-0.5 shrink-0" />
            <div>
              <div className="text-xs font-bold">Di Halaman Depan (Custom)</div>
              <div className={`text-[11px] mt-0.5 ${dest === 'landing' ? 'text-slate-300' : 'text-[#667085]'}`}>
                Bebas atur di antara banner &amp; daftar artikel
              </div>
            </div>
          </button>
        </div>
      </div>

      {dest === 'article' ? (
        (() => {
          const hasTop = value.placements.includes('article_top');
          const hasMid = value.placements.includes('article_middle');
          const hasBottom = value.placements.includes('article_bottom');
          const hasSideTop = value.placements.includes('article_sidebar_top');
          const hasSide = value.placements.includes('article_sidebar_middle');
          const hasSideBottom = value.placements.includes('article_sidebar_bottom');
          const hasSticky = value.placements.includes('bottom_sticky');
          const hasCorner = value.placements.includes('desktop_floating_corner');
          const previewImg =
            povMode === 'mobile' && value.mobileImageUrl?.trim()
              ? value.mobileImageUrl
              : value.imageUrl;
          const fitClass = value.objectFit === 'contain' ? 'object-contain' : 'object-cover';

          const ARTICLE_SLOT_OPTIONS: Array<{
            key: AdPlacement;
            label: string;
            group: 'Konten' | 'Sidebar' | 'Sticky & Floating';
          }> = [
            { key: 'article_top', label: 'Atas Artikel (Sebelum Isi)', group: 'Konten' },
            { key: 'article_middle', label: 'Tengah Artikel (Sela Paragraf)', group: 'Konten' },
            { key: 'article_bottom', label: 'Bawah Artikel (Setelah Isi)', group: 'Konten' },
            { key: 'article_sidebar_top', label: 'Sidebar Kanan: Atas', group: 'Sidebar' },
            { key: 'article_sidebar_middle', label: 'Sidebar Kanan: Tengah', group: 'Sidebar' },
            { key: 'article_sidebar_bottom', label: 'Sidebar Kanan: Bawah', group: 'Sidebar' },
            { key: 'bottom_sticky', label: 'Banner Sticky Bawah Layar', group: 'Sticky & Floating' },
            { key: 'desktop_floating_corner', label: 'Pojok Mengambang (Desktop)', group: 'Sticky & Floating' },
          ];

          const toggleArticleSlot = (slot: AdPlacement) => {
            const exists = value.placements.includes(slot);
            const next = exists
              ? value.placements.filter((p) => p !== slot)
              : [...value.placements, slot];
            onChange({
              useCustomPosition: false,
              popupBackdrop: false,
              desktopWidth: '100%',
              desktopHeight: 'auto',
              aspectRatio: 'free',
              placements: next.length > 0 ? next : ['article_middle'],
            });
          };

          return (
            <div className="space-y-4">
              {/* Pilihan Slot Lengkap (Multi-Pilih Semua Area Artikel) */}
              <div className="rounded-xl border border-[#EAECF0] bg-white p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#101828]">
                    Pilih Slot Spesifik di Halaman Artikel (Bisa Pilih Lebih dari 1)
                  </span>
                  <span className="text-[11px] font-semibold text-[#667085]">
                    {value.placements.length} slot dipilih
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                  {ARTICLE_SLOT_OPTIONS.map((slot) => {
                    const checked = value.placements.includes(slot.key);
                    return (
                      <button
                        key={slot.key}
                        type="button"
                        onClick={() => toggleArticleSlot(slot.key)}
                        className={`px-3 py-2 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-2 ${
                          checked
                            ? 'border-[#101828] bg-[#F2F4F7] text-[#101828]'
                            : 'border-[#EAECF0] bg-[#F9FAFB] text-[#475467] hover:border-[#D0D5DD]'
                        }`}
                      >
                        <span
                          className={`mt-0.5 w-3.5 h-3.5 rounded border flex items-center justify-center text-[9px] font-bold shrink-0 ${
                            checked
                              ? 'bg-[#101828] border-[#101828] text-white'
                              : 'bg-white border-[#D0D5DD]'
                          }`}
                        >
                          {checked ? '✓' : ''}
                        </span>
                        <span className="min-w-0">
                          <span className="block text-[10px] uppercase tracking-wider font-semibold text-[#667085]">
                            {slot.group}
                          </span>
                          <span className="block text-[11px] font-semibold leading-snug">
                            {slot.label}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Opsi Paragraf + Filter Kategori/Artikel */}
              <div className="rounded-xl border border-[#EAECF0] bg-[#F9FAFB] p-3.5 space-y-3 text-xs">
                {hasMid && (
                  <div className="flex flex-wrap items-center gap-4">
                    <label className="inline-flex items-center gap-2 font-semibold text-[#344054]">
                      <span>Iklan tengah muncul setelah paragraf ke-</span>
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={value.middleAfterParagraph}
                        onChange={(e) =>
                          onChange({ middleAfterParagraph: Math.max(1, Number(e.target.value) || 2) })
                        }
                        className="w-16 min-h-[34px] px-2 py-1 text-xs bg-white border border-[#D0D5DD] rounded-lg outline-none focus:border-[#101828]"
                      />
                    </label>
                  </div>
                )}

                {renderCategoryAndArticleTargeting()}
              </div>

              {/* Pratinjau POV Laptop / HP di Halaman Artikel */}
              <div className="rounded-2xl bg-[#1D2939] p-2 sm:p-3 shadow-lg border border-[#344054]">
                <div className="flex flex-wrap items-center justify-between gap-2 px-2 pb-2 text-[10px] text-slate-300">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-rose-400/80" />
                    <span className="w-2 h-2 rounded-full bg-amber-400/80" />
                    <span className="w-2 h-2 rounded-full bg-emerald-400/80" />
                    <span className="ml-2 px-2.5 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
                      aplikasidagang.com/contoh-artikel/
                    </span>
                  </div>
                  <div className="inline-flex items-center gap-1 bg-slate-800/90 p-0.5 rounded-lg border border-slate-700">
                    <button
                      type="button"
                      onClick={() => setPovMode('laptop')}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold cursor-pointer transition-colors ${
                        povMode === 'laptop' ? 'bg-white text-[#101828]' : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      <Laptop className="w-3 h-3" />
                      <span>POV Laptop</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPovMode('mobile')}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold cursor-pointer transition-colors ${
                        povMode === 'mobile' ? 'bg-white text-[#101828]' : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      <Smartphone className="w-3 h-3" />
                      <span>POV HP</span>
                    </button>
                  </div>
                </div>

                {povMode === 'mobile' ? (
                  <div className="py-2 flex justify-center">
                    <div className="w-[240px] sm:w-[270px] rounded-[24px] bg-[#0C111D] p-2 border-2 border-slate-700 shadow-xl">
                      <div className="w-14 h-1.5 rounded-full bg-slate-700 mx-auto mb-2" />
                      <div className="relative rounded-[16px] bg-white overflow-hidden p-2.5 flex flex-col gap-2 min-h-[420px] select-none">
                        {/* Mobile Navbar */}
                        <div className="h-6 rounded-full border border-[#EAECF0] px-2.5 flex items-center justify-between shrink-0">
                          <span className="w-2.5 h-2.5 rounded-full bg-[#101828]" />
                          <span className="h-1.5 w-14 rounded bg-slate-200" />
                          <span className="w-3 h-2 rounded bg-slate-300" />
                        </div>

                        {/* Mobile Article Header */}
                        <div className="space-y-1 shrink-0">
                          <div className="h-2.5 w-5/6 rounded bg-slate-800/80" />
                          <div className="h-1.5 w-1/2 rounded bg-slate-300" />
                        </div>

                        {hasTop && (
                          <div className="rounded-lg border-2 border-[#0C111D] bg-white overflow-hidden shrink-0">
                            <div className="h-10 bg-[#0C111D] overflow-hidden flex items-center justify-center">
                              {previewImg ? (
                                <img src={previewImg} alt={value.title || 'Banner Atas'} className={`w-full h-full ${fitClass}`} />
                              ) : (
                                <span className="text-[7px] text-slate-400">Gambar Atas</span>
                              )}
                            </div>
                            <div className="px-2 py-1 flex items-center justify-between gap-1">
                              <span className="text-[8px] font-bold text-[#101828] truncate">
                                {value.title || 'Banner Atas Artikel'}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-[7px] font-semibold shrink-0">
                                {value.ctaText || 'Buka'}
                              </span>
                            </div>
                          </div>
                        )}

                        <div className="h-14 rounded-lg bg-slate-200/80 shrink-0" />
                        <div className="space-y-1 shrink-0">
                          <div className="h-1.5 w-full rounded bg-slate-200" />
                          <div className="h-1.5 w-11/12 rounded bg-slate-200" />
                        </div>

                        {hasMid && (
                          <div className="rounded-lg border-2 border-[#0C111D] bg-white overflow-hidden shadow-xs shrink-0">
                            <div className="h-16 bg-[#0C111D] overflow-hidden flex items-center justify-center">
                              {previewImg ? (
                                <img
                                  src={previewImg}
                                  alt={value.title || 'Preview HP'}
                                  className={`w-full h-full ${fitClass}`}
                                />
                              ) : (
                                <span className="text-[8px] text-slate-400">Gambar</span>
                              )}
                            </div>
                            <div className="p-1.5 space-y-1">
                              <div className="text-[7px] font-bold uppercase text-[#667085]">
                                Tengah Artikel • Sponsored
                              </div>
                              <div className="text-[9px] font-bold text-[#101828] truncate">
                                {value.title || 'Judul promo iklan Anda'}
                              </div>
                              <div className="w-full py-0.5 rounded-full bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-[8px] font-semibold text-center">
                                {value.ctaText || 'Kunjungi Mitra'}
                              </div>
                            </div>
                          </div>
                        )}

                        <div className="space-y-1 shrink-0">
                          <div className="h-1.5 w-full rounded bg-slate-200" />
                          <div className="h-1.5 w-4/5 rounded bg-slate-200" />
                        </div>

                        {hasBottom && (
                          <div className="rounded-lg border-2 border-[#0C111D] bg-white overflow-hidden shrink-0">
                            <div className="h-10 bg-[#0C111D] overflow-hidden flex items-center justify-center">
                              {previewImg ? (
                                <img src={previewImg} alt={value.title || 'Banner Bawah'} className={`w-full h-full ${fitClass}`} />
                              ) : (
                                <span className="text-[7px] text-slate-400">Gambar Bawah</span>
                              )}
                            </div>
                            <div className="px-2 py-1 flex items-center justify-between gap-1">
                              <span className="text-[8px] font-bold text-[#101828] truncate">
                                {value.title || 'Banner Bawah Artikel'}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-[7px] font-semibold shrink-0">
                                {value.ctaText || 'Buka'}
                              </span>
                            </div>
                          </div>
                        )}

                        {/* Sidebar slots stack below content on mobile */}
                        {(hasSideTop || hasSide || hasSideBottom) && (
                          <div className="pt-1 border-t border-dashed border-slate-200 space-y-1.5 shrink-0">
                            <div className="text-[7px] font-semibold text-slate-400 uppercase">
                              Area Sidebar (Di HP turun ke bawah)
                            </div>
                            {hasSideTop && (
                              <div className="rounded-lg border border-[#0C111D] overflow-hidden bg-white">
                                {previewImg && (
                                  <img src={previewImg} alt={value.title || 'Sidebar Atas'} className={`w-full h-10 bg-[#0C111D] ${fitClass}`} />
                                )}
                                <div className="px-2 py-1 text-[8px] font-bold text-[#101828] truncate">
                                  [Sidebar Atas] {value.title || 'Iklan Sidebar Atas'}
                                </div>
                              </div>
                            )}
                            {hasSide && (
                              <div className="rounded-lg border border-[#0C111D] overflow-hidden bg-white">
                                {previewImg && (
                                  <img src={previewImg} alt={value.title || 'Sidebar Tengah'} className={`w-full h-12 bg-[#0C111D] ${fitClass}`} />
                                )}
                                <div className="p-1.5 flex items-center justify-between gap-2">
                                  <span className="text-[8px] font-bold text-[#101828] truncate">
                                    {value.title || 'Iklan Sidebar'}
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-[7px] font-semibold shrink-0">
                                    {value.ctaText || 'Buka'}
                                  </span>
                                </div>
                              </div>
                            )}
                            {hasSideBottom && (
                              <div className="rounded-lg border border-[#0C111D] overflow-hidden bg-white">
                                {previewImg && (
                                  <img src={previewImg} alt={value.title || 'Sidebar Bawah'} className={`w-full h-10 bg-[#0C111D] ${fitClass}`} />
                                )}
                                <div className="px-2 py-1 text-[8px] font-bold text-[#101828] truncate">
                                  [Sidebar Bawah] {value.title || 'Iklan Sidebar Bawah'}
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        {hasCorner && (
                          <div className="rounded bg-amber-50 border border-amber-200 px-2 py-1 text-[8px] text-amber-800">
                            Info: Pojok Mengambang hanya tampil di Laptop/Desktop.
                          </div>
                        )}

                        <div className="flex-1" />

                        {hasSticky && (
                          <div className="rounded-md bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white px-2 py-1 flex items-center justify-between gap-1 shrink-0">
                            <span className="text-[8px] font-semibold truncate">
                              {value.title || 'Banner Sticky Bawah'}
                            </span>
                            <span className="px-1.5 py-0.5 rounded-full bg-white text-[#101828] text-[7px] font-bold shrink-0">
                              {value.ctaText || 'Buka'}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                /* 16:9 Laptop Screen */
                <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-white border border-slate-700/50 p-[3.5%] flex flex-col gap-[2.5%] select-none">
                  {/* Top Navbar Skeleton */}
                  <div className="h-[7%] w-[68%] mx-auto rounded-full border border-[#EAECF0] bg-white shadow-2xs flex items-center justify-between px-3 shrink-0">
                    <div className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-[#101828]" />
                      <span className="h-1.5 w-12 rounded bg-[#101828]/80" />
                    </div>
                    <div className="flex gap-2">
                      <span className="h-1.5 w-8 rounded bg-slate-200" />
                      <span className="h-1.5 w-8 rounded bg-slate-200" />
                      <span className="h-1.5 w-8 rounded bg-slate-200" />
                    </div>
                  </div>

                  {/* Article 2-Column Layout */}
                  <div className="flex-1 min-h-0 grid grid-cols-12 gap-[3.5%]">
                    {/* Left: Article Content Column */}
                    <div className="col-span-8 flex flex-col gap-1 min-h-0 justify-between">
                      <div className="space-y-1 shrink-0">
                        <div className="h-2.5 w-3/4 rounded bg-slate-800/80" />
                        <div className="h-1.5 w-1/3 rounded bg-slate-300" />
                      </div>

                      {hasTop && (
                        <div className="rounded-md border border-[#0C111D] bg-white overflow-hidden flex items-center gap-2 shrink-0">
                          {previewImg && (
                            <img src={previewImg} alt={value.title || 'Atas Artikel'} className={`w-14 h-7 bg-[#0C111D] shrink-0 ${fitClass}`} />
                          )}
                          <span className="text-[8px] font-bold text-[#101828] truncate flex-1 px-1">
                            [Atas Artikel] {value.title || 'Banner Atas Artikel'}
                          </span>
                          <span className="mr-1.5 px-1.5 py-0.5 rounded bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-[7px] font-semibold shrink-0">
                            {value.ctaText || 'Buka'}
                          </span>
                        </div>
                      )}

                      <div className="h-[18%] w-full rounded-lg bg-slate-200/80 shrink-0" />
                      <div className="space-y-1 shrink-0">
                        <div className="h-1.5 w-full rounded bg-slate-200" />
                        <div className="h-1.5 w-11/12 rounded bg-slate-200" />
                      </div>

                      {hasMid ? (
                        <div className="rounded-lg border-2 border-[#0C111D] bg-[#F9FAFB] overflow-hidden flex items-stretch shadow-sm shrink-0">
                          <div className="w-[26%] bg-[#0C111D] shrink-0 overflow-hidden flex items-center justify-center">
                            {previewImg ? (
                              <img
                                src={previewImg}
                                alt={value.title || 'Preview Iklan'}
                                className={`w-full h-full ${fitClass}`}
                              />
                            ) : (
                              <span className="text-[8px] text-slate-400 px-1 text-center">Gambar</span>
                            )}
                          </div>
                          <div className="p-1.5 flex-1 min-w-0 flex flex-col justify-between bg-white">
                            <div>
                              <div className="text-[7px] font-bold uppercase tracking-wider text-[#667085]">
                                Tengah Artikel • Sponsored
                              </div>
                              <div className="text-[10px] font-bold text-[#101828] truncate">
                                {value.title || 'Judul promo iklan Anda'}
                              </div>
                            </div>
                            <div className="flex items-center justify-between gap-1 mt-0.5">
                              <span className="text-[8px] font-mono text-[#98A2B3] truncate">
                                {(value.targetUrl || 'https://mitra.id').replace(/^https?:\/\//, '')}
                              </span>
                              <span className="px-2 py-0.5 rounded-full bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-[8px] font-semibold shrink-0">
                                {value.ctaText || 'Kunjungi Mitra'}
                              </span>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-1">
                          <div className="h-1.5 w-full rounded bg-slate-200" />
                          <div className="h-1.5 w-5/6 rounded bg-slate-200" />
                        </div>
                      )}

                      <div className="space-y-1 shrink-0">
                        <div className="h-1.5 w-full rounded bg-slate-200" />
                        <div className="h-1.5 w-4/5 rounded bg-slate-200" />
                      </div>

                      {hasBottom && (
                        <div className="rounded-md border border-[#0C111D] bg-white overflow-hidden flex items-center gap-2 shrink-0">
                          {previewImg && (
                            <img src={previewImg} alt={value.title || 'Bawah Artikel'} className={`w-14 h-7 bg-[#0C111D] shrink-0 ${fitClass}`} />
                          )}
                          <span className="text-[8px] font-bold text-[#101828] truncate flex-1 px-1">
                            [Bawah Artikel] {value.title || 'Banner Bawah Artikel'}
                          </span>
                          <span className="mr-1.5 px-1.5 py-0.5 rounded bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-[7px] font-semibold shrink-0">
                            {value.ctaText || 'Buka'}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Right: Sidebar Column */}
                    <div className="col-span-4 flex flex-col gap-1.5 min-h-0">
                      {hasSideTop && (
                        <div className="rounded-md border border-[#0C111D] bg-white overflow-hidden shrink-0">
                          {previewImg && (
                            <img src={previewImg} alt={value.title || 'Sidebar Atas'} className={`w-full h-7 bg-[#0C111D] ${fitClass}`} />
                          )}
                          <div className="px-2 py-0.5 text-[8px] font-bold text-[#101828] truncate">
                            [Sidebar Atas] {value.title || 'Iklan Sidebar Atas'}
                          </div>
                        </div>
                      )}

                      {hasSide ? (
                        <div className="rounded-lg border-2 border-[#0C111D] bg-white overflow-hidden shadow-sm shrink-0">
                          <div className="px-2 py-0.5 bg-[#F9FAFB] border-b border-[#EAECF0] text-[7px] font-bold uppercase tracking-wider text-[#667085]">
                            Sidebar Tengah • Sponsored
                          </div>
                          <div className="aspect-[16/9] w-full bg-[#0C111D] overflow-hidden flex items-center justify-center">
                            {previewImg ? (
                              <img
                                src={previewImg}
                                alt={value.title || 'Preview Sidebar'}
                                className={`w-full h-full ${fitClass}`}
                              />
                            ) : (
                              <span className="text-[8px] text-slate-400">Gambar</span>
                            )}
                          </div>
                          <div className="p-1.5 space-y-0.5">
                            <div className="text-[9px] font-bold text-[#101828] truncate">
                              {value.title || 'Judul promo iklan Anda'}
                            </div>
                            <div className="w-full py-0.5 rounded bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-[8px] font-semibold text-center">
                              {value.ctaText || 'Kunjungi Mitra'}
                            </div>
                          </div>
                        </div>
                      ) : (
                        !hasSideTop && !hasSideBottom && (
                          <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/70 p-2 text-[8px] text-slate-400 text-center">
                            Sidebar Artikel
                          </div>
                        )
                      )}

                      <div className="flex-1 rounded-lg bg-slate-100/80 border border-slate-200/70 p-2 space-y-1 min-h-0">
                        <div className="h-1.5 w-1/2 rounded bg-slate-300" />
                        <div className="h-1.5 w-full rounded bg-slate-200" />
                        <div className="h-1.5 w-4/5 rounded bg-slate-200" />
                      </div>

                      {hasSideBottom && (
                        <div className="rounded-md border border-[#0C111D] bg-white overflow-hidden shrink-0">
                          {previewImg && (
                            <img src={previewImg} alt={value.title || 'Sidebar Bawah'} className={`w-full h-7 bg-[#0C111D] ${fitClass}`} />
                          )}
                          <div className="px-2 py-0.5 text-[8px] font-bold text-[#101828] truncate">
                            [Sidebar Bawah] {value.title || 'Iklan Sidebar Bawah'}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Optional Bottom Sticky Bar Preview */}
                  {hasSticky && (
                    <div className="h-[9%] w-full rounded-lg border-2 border-[#0C111D] bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white px-2.5 flex items-center justify-between gap-2 shrink-0">
                      <span className="text-[9px] font-semibold truncate">
                        {value.title || 'Banner Sticky Bawah Layar'}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-white text-[#101828] text-[8px] font-bold shrink-0">
                        {value.ctaText || 'Kunjungi Mitra'}
                      </span>
                    </div>
                  )}

                  {/* Optional Floating Corner Preview */}
                  {hasCorner && (
                    <div className="absolute bottom-3 right-3 w-[24%] rounded-lg border-2 border-[#0C111D] bg-white shadow-md p-1.5 space-y-0.5">
                      <div className="text-[7px] font-bold uppercase text-[#667085]">Floating Pojok</div>
                      <div className="text-[8px] font-bold text-[#101828] truncate">
                        {value.title || 'Iklan Mengambang'}
                      </div>
                    </div>
                  )}
                </div>
                )}
              </div>
            </div>
          );
        })()
      ) : (
        <>

      {/* Controls Bar: Rasio Ukuran & Opsi */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 bg-[#F9FAFB] border border-[#EAECF0] rounded-xl p-2.5 sm:px-3.5">
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-[11px] font-semibold text-[#667085] mr-1">Bentuk / Ukuran:</span>
          {dest !== 'popup' && (
            <>
              <button
                type="button"
                onClick={() => applyQuickPreset('wide')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  value.desktopWidth === '100%'
                    ? 'bg-[#101828] text-white'
                    : 'bg-white border border-[#D0D5DD] text-[#344054] hover:bg-[#F2F4F7]'
                }`}
              >
                Banner Lebar
              </button>
              <button
                type="button"
                onClick={() => applyQuickPreset('sticky')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  value.desktopWidth === '728px' && value.desktopHeight === '90px'
                    ? 'bg-[#101828] text-white'
                    : 'bg-white border border-[#D0D5DD] text-[#344054] hover:bg-[#F2F4F7]'
                }`}
              >
                Sticky 728×90
              </button>
              <button
                type="button"
                onClick={() => applyQuickPreset('box')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  value.desktopWidth === '300px' && value.desktopHeight === '250px'
                    ? 'bg-[#101828] text-white'
                    : 'bg-white border border-[#D0D5DD] text-[#344054] hover:bg-[#F2F4F7]'
                }`}
              >
                Kotak 300×250
              </button>
            </>
          )}
          {(['1:1', '16:9', '4:3', 'free'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => applyRatio(r)}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                value.aspectRatio === r && value.desktopWidth !== '100%'
                  ? 'bg-[#101828] text-white'
                  : 'bg-white border border-[#D0D5DD] text-[#344054] hover:bg-[#F2F4F7]'
              }`}
            >
              {r === 'free' ? 'Bebas' : r === '1:1' ? '1:1 Kotak' : r}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {dest === 'popup' ? (
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#344054] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={value.popupBackdrop}
                onChange={(e) => onChange({ popupBackdrop: e.target.checked })}
                className="w-3.5 h-3.5 rounded accent-[#101828]"
              />
              <span>Latar Gelap Fokus</span>
            </label>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-semibold text-[#667085]">Cara Tampil:</span>
                <div className="inline-flex rounded-lg border border-[#D0D5DD] bg-white p-0.5">
                  <button
                    type="button"
                    title="Iklan menyatu di dalam layout slot artikel atau halaman depan"
                    onClick={() => {
                      const firstSlot = activeZones[0]?.key;
                      const coords = firstSlot ? findZoneCoords(firstSlot) : null;
                      onChange({
                        useCustomPosition: false,
                        ...(coords ? { canvasX: coords.x, canvasY: coords.y } : {}),
                      });
                    }}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                      !value.useCustomPosition
                        ? 'bg-[#101828] text-white'
                        : 'text-[#475467] hover:text-[#101828]'
                    }`}
                  >
                    Slot Halaman
                  </button>
                  <button
                    type="button"
                    title="Iklan melayang di atas layar saat pengunjung membuka halaman ini"
                    onClick={() =>
                      onChange({
                        useCustomPosition: true,
                        popupBackdrop: false,
                        ...(value.desktopWidth === '100%' ? { desktopWidth: '440px', desktopHeight: '440px', aspectRatio: '1:1' } : {}),
                      })
                    }
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                      value.useCustomPosition
                        ? 'bg-[#101828] text-white'
                        : 'text-[#475467] hover:text-[#101828]'
                    }`}
                  >
                    Melayang (Floating)
                  </button>
                </div>
              </div>
              {supportsAlignment && (
                <div className="flex items-center gap-1">
                  <span className="text-[11px] font-semibold text-[#667085] mr-0.5">Perataan:</span>
                  {(['left', 'center', 'right'] as const).map((align) => (
                    <button
                      key={align}
                      type="button"
                      onClick={() => onChange({ alignment: align })}
                      className={`px-2 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                        value.alignment === align
                          ? 'bg-[#101828] text-white'
                          : 'bg-white border border-[#D0D5DD] text-[#344054]'
                      }`}
                    >
                      {align === 'left' ? 'Kiri' : align === 'center' ? 'Tengah' : 'Kanan'}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* LAPTOP POV VIEWPORT FRAME */}
      <div className="rounded-2xl bg-[#1D2939] p-2 sm:p-3 shadow-lg border border-[#344054]">
        <div className="flex items-center justify-between px-2 pb-2 text-[10px] text-slate-300">
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-rose-400/80" />
            <span className="w-2 h-2 rounded-full bg-amber-400/80" />
            <span className="w-2 h-2 rounded-full bg-emerald-400/80" />
            <span className="ml-2 px-2.5 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
              polindrablog.id/
            </span>
          </div>
          <span className="font-mono text-slate-400 hidden sm:inline">
            {value.desktopWidth} × {value.desktopHeight}
          </span>
        </div>

        {/* 16:9 Interactive Desktop Screen Canvas */}
        <div
          ref={screenRef}
          className="relative w-full aspect-video rounded-xl overflow-hidden bg-white select-none touch-none border border-slate-700/50"
        >
          {/* Miniature Site Skeleton */}
          <div className="absolute inset-0 pointer-events-none p-[4%] flex flex-col gap-[3%]">
            <div className="h-[8%] w-[68%] mx-auto rounded-full border border-[#EAECF0] bg-white shadow-2xs flex items-center justify-between px-3">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#101828]" />
                <span className="h-2 w-12 rounded bg-[#101828]/80" />
              </div>
              <div className="flex gap-2">
                <span className="h-1.5 w-8 rounded bg-[#D0D5DD]" />
                <span className="h-1.5 w-8 rounded bg-[#D0D5DD]" />
                <span className="h-1.5 w-8 rounded bg-[#D0D5DD]" />
              </div>
            </div>

            <div className="h-[34%] w-full rounded-xl bg-gradient-to-r from-[#0C111D] via-[#1D2939] to-[#344054] p-[3%] flex flex-col justify-between">
              <div className="flex gap-1.5">
                <span className="h-2.5 w-12 rounded-full bg-white/90" />
                <span className="h-2.5 w-8 rounded-full bg-white/25" />
              </div>
              <div className="space-y-1.5">
                <div className="h-3 w-[55%] rounded bg-white/90" />
                <div className="h-2 w-[38%] rounded bg-white/50" />
              </div>
            </div>

            <div className="flex gap-3 border-b border-[#EAECF0] pb-1.5">
              <span className="h-2 w-10 rounded bg-[#101828]" />
              <span className="h-2 w-10 rounded bg-[#D0D5DD]" />
              <span className="h-2 w-12 rounded bg-[#D0D5DD]" />
            </div>

            <div className="flex-1 grid grid-cols-2 gap-[3%]">
              <div className="rounded-lg border border-[#EAECF0] bg-[#F9FAFB] p-[4%] flex flex-col justify-between">
                <div className="h-[58%] rounded bg-[#EAECF0]" />
                <div className="h-2 w-4/5 rounded bg-[#D0D5DD]" />
              </div>
              <div className="rounded-lg border border-[#EAECF0] bg-[#F9FAFB] p-[4%] flex flex-col justify-between">
                <div className="h-[58%] rounded bg-[#EAECF0]" />
                <div className="h-2 w-4/5 rounded bg-[#D0D5DD]" />
              </div>
            </div>
          </div>

          {/* Optional Dark Backdrop Preview in Popup Mode */}
          {dest === 'popup' && value.popupBackdrop && (
            <div className="absolute inset-0 bg-[#101828]/55 pointer-events-none transition-opacity" />
          )}

          {/* Click / Drop Zones when attached to inline page slots */}
          {!value.useCustomPosition &&
            activeZones.map((zone) => {
            const selected = value.placements.includes(zone.key);
            const hovered = hoveredDropZone === zone.key;
            return (
              <button
                key={zone.key}
                ref={(el) => {
                  zoneRefs.current[zone.key] = el;
                }}
                type="button"
                onClick={() => selectSlot(zone.key)}
                className={`absolute ${zone.boxClass} rounded-lg border-2 border-dashed flex items-center justify-center px-2 text-[10px] sm:text-xs font-bold transition-all cursor-pointer z-10 ${
                  hovered
                    ? 'border-emerald-500 bg-emerald-500/25 text-emerald-950 scale-[1.01]'
                    : selected
                      ? 'border-[#14083F] bg-[#14083F]/15 text-[#14083F]'
                      : 'border-slate-400/70 bg-white/80 text-slate-600 hover:border-[#101828] hover:bg-white'
                }`}
              >
                <span className="truncate">
                  {selected ? `✓ ${zone.label}` : `+ ${zone.label}`}
                </span>
              </button>
            );
          })}

          {/* DRAGGABLE & RESIZABLE AD BOX */}
          <div
            onPointerDown={handleBoxPointerDown}
            onPointerMove={handleBoxPointerMove}
            onPointerUp={handleBoxPointerUp}
            style={{
              left: `${cx}%`,
              top: `${cy}%`,
              transform: `translate(-${cx}%, -${cy}%)`,
              width: `${widthPct}%`,
              height: `${heightPct}%`,
            }}
            className={`absolute z-20 rounded-xl overflow-hidden bg-white border-2 shadow-xl flex flex-col cursor-grab active:cursor-grabbing transition-shadow ${
              isDragging || isResizing
                ? 'border-emerald-500 ring-4 ring-emerald-500/25'
                : 'border-[#14083F] hover:ring-4 hover:ring-[#14083F]/15'
            }`}
          >
            {!isInlineSlot && (
              <div className="px-2 py-1 bg-white border-b border-[#EAECF0] flex items-center justify-between gap-1 shrink-0">
                <span className="text-[8px] sm:text-[9px] font-semibold text-[#344054] truncate">
                  {targetHost}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-[#14083F] text-white text-[7px]">
                    <ExternalLink className="w-2 h-2" />
                  </span>
                  <span className="w-3.5 h-3.5 rounded-full border border-[#D0D5DD] flex items-center justify-center text-[#344054]">
                    <X className="w-2 h-2" />
                  </span>
                </div>
              </div>
            )}

            <div className="relative flex-1 min-h-0 bg-white overflow-hidden">
              {isInlineSlot && (
                <>
                  <span className="absolute top-1 left-1 z-10 px-1 py-0.5 rounded bg-white/90 border border-[#EAECF0] text-[6px] sm:text-[7px] font-semibold uppercase tracking-wider text-[#667085] leading-none pointer-events-none">
                    Iklan
                  </span>
                  {activeZoneKey === 'bottom_sticky' && (
                    <span className="absolute top-1 right-1 z-10 w-3.5 h-3.5 rounded-full bg-white/95 border border-[#D0D5DD] flex items-center justify-center text-[#344054] shadow-sm pointer-events-none">
                      <X className="w-2 h-2" />
                    </span>
                  )}
                </>
              )}
              {value.imageUrl ? (
                <img
                  src={value.imageUrl}
                  alt={value.title || 'Preview Iklan'}
                  draggable={false}
                  className={`w-full h-full pointer-events-none ${
                    value.objectFit === 'contain' ? 'object-contain' : 'object-cover object-top'
                  }`}
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-[10px] text-slate-400">
                  Pilih gambar iklan
                </div>
              )}

              <div className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-[#0C111D]/75 text-white text-[8px] font-mono pointer-events-none">
                {widthPx}×{rawHeightPx}
              </div>
            </div>

            {/* Corner Resize Handle */}
            <div
              data-resize-handle="true"
              onPointerDown={handleResizePointerDown}
              onPointerMove={handleResizePointerMove}
              onPointerUp={handleResizePointerUp}
              title="Tarik untuk ubah ukuran"
              className="absolute bottom-0 right-0 w-5 h-5 bg-[#14083F] hover:bg-[#D2115D] text-white rounded-tl-lg flex items-center justify-center cursor-nwse-resize z-30 shadow-sm"
            >
              <Maximize2 className="w-3 h-3 rotate-90 pointer-events-none" />
            </div>
          </div>
        </div>
      </div>

      {/* Simple Slot Selector / Snap Row Below Screen */}
      {dest === 'popup' || value.useCustomPosition ? (
        <div className="space-y-3 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-[#667085] flex items-center gap-1 mr-1">
                <Crosshair className="w-3.5 h-3.5" /> Snap Cepat:
              </span>
              {[
                { label: 'Kiri Atas', x: 6, y: 12 },
                { label: 'Kanan Atas', x: 94, y: 18 },
                { label: 'Tengah Layar', x: 50, y: 50 },
                { label: 'Kiri Bawah', x: 6, y: 88 },
                { label: 'Kanan Bawah', x: 94, y: 88 },
              ].map((pos) => (
                <button
                  key={pos.label}
                  type="button"
                  onClick={() =>
                    onChange({
                      useCustomPosition: true,
                      canvasX: pos.x,
                      canvasY: pos.y,
                    })
                  }
                  className="px-2.5 py-1 rounded-lg border border-[#D0D5DD] bg-white hover:bg-[#F9FAFB] text-[11px] font-medium text-[#344054] cursor-pointer"
                >
                  {pos.label}
                </button>
              ))}
            </div>

            {(() => {
              const intervalMins = parseFrequencyMinutes(value.frequency);
              const selectValue = intervalMins !== null ? 'every_n_minutes' : value.frequency;
              return (
                <div className="flex flex-wrap items-center gap-2">
                  <CustomSelect
                    value={selectValue}
                    onChange={(v) => {
                      if (v === 'every_n_minutes') {
                        onChange({ frequency: `every_${intervalMins ?? 1}_minutes` });
                      } else {
                        onChange({ frequency: v as AdFrequency });
                      }
                    }}
                    ariaLabel="Frekuensi iklan"
                    className="min-h-[34px] px-2.5 py-1 text-xs border border-[#D0D5DD] rounded-lg bg-white text-[#344054]"
                    options={[
                      { value: 'always', label: 'Selalu Muncul Saat Refresh' },
                      { value: 'every_n_minutes', label: 'Muncul Setiap X Menit' },
                      { value: 'once_per_session', label: '1x Per Sesi Browser' },
                      { value: 'once_per_day', label: '1x Per 24 Jam' },
                    ]}
                  />

                  {intervalMins !== null && (
                    <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#344054] bg-[#F9FAFB] border border-[#D0D5DD] rounded-lg px-2.5 py-1">
                      <span>Tiap</span>
                      <input
                        type="number"
                        min={1}
                        max={1440}
                        value={intervalMins}
                        onChange={(e) => {
                          const n = Math.min(1440, Math.max(1, Number(e.target.value) || 1));
                          onChange({ frequency: `every_${n}_minutes` });
                        }}
                        aria-label="Jeda menit muncul ulang"
                        className="w-14 px-1.5 py-0.5 text-xs font-mono text-center bg-white border border-[#D0D5DD] rounded outline-none focus:border-[#101828]"
                      />
                      <span>menit</span>
                    </label>
                  )}
                </div>
              );
            })()}
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#344054] select-none">
                <input
                  type="checkbox"
                  checked={true}
                  disabled
                  onChange={() => onChange({ openNewTab: true })}
                  className="w-4 h-4 rounded accent-[#101828]"
                />
                <span>Klik link selalu buka di tab baru</span>
              </label>

              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#344054] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={value.openOnClose}
                  onChange={(e) => onChange({ openOnClose: e.target.checked })}
                  className="w-4 h-4 rounded accent-[#101828]"
                />
                <span>Klik Tutup (X) juga pindah tab baru</span>
              </label>
            </div>

            {renderCategoryAndArticleTargeting()}
          </div>
        </div>
      ) : (
        <div className="space-y-3 pt-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-[#667085] flex items-center gap-1 mr-1">
              <MousePointerClick className="w-3.5 h-3.5" /> Posisi Aktif:
            </span>
            {activeZones.map((z) => {
              const selected = value.placements.includes(z.key);
              return (
                <button
                  key={z.key}
                  type="button"
                  onClick={() => selectSlot(z.key)}
                  className={`px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                    selected
                      ? 'bg-[#101828] text-white border-[#101828]'
                      : 'bg-[#F9FAFB] text-[#475467] border-[#EAECF0] hover:border-[#D0D5DD]'
                  }`}
                >
                  {selected ? `✓ ${z.label}` : z.label}
                </button>
              );
            })}
          </div>

          <div className="space-y-2.5 text-xs">
            {value.placements.includes('article_middle') && (
              <label className="inline-flex items-center gap-2 text-[#344054] font-semibold">
                <span>Setelah paragraf ke-</span>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={value.middleAfterParagraph}
                  onChange={(e) =>
                    onChange({ middleAfterParagraph: Math.max(1, Number(e.target.value) || 2) })
                  }
                  className="w-16 min-h-[34px] px-2.5 py-1 text-xs border border-[#D0D5DD] rounded-lg outline-none focus:border-[#101828]"
                />
              </label>
            )}

            {renderCategoryAndArticleTargeting()}
          </div>
        </div>
      )}

      {/* Compact Manual Dimension Override */}
      <div className="pt-2.5 border-t border-[#EAECF0] flex flex-wrap items-center gap-3 text-xs text-[#475467]">
        <label className="inline-flex items-center gap-1.5">
          <span className="font-semibold">Lebar:</span>
          <input
            type="text"
            value={value.desktopWidth}
            onChange={(e) => onChange({ desktopWidth: e.target.value, aspectRatio: 'free' })}
            onBlur={(e) =>
              onChange({
                desktopWidth: normalizeUnitOnBlur(e.target.value, '100%'),
              })
            }
            placeholder="440px / 100%"
            className="w-24 min-h-[32px] px-2 py-1 text-xs font-mono border border-[#D0D5DD] rounded-lg outline-none focus:border-[#101828]"
          />
        </label>
        <label className="inline-flex items-center gap-1.5">
          <span className="font-semibold">Tinggi:</span>
          <input
            type="text"
            value={value.desktopHeight}
            onChange={(e) => onChange({ desktopHeight: e.target.value, aspectRatio: 'free' })}
            onBlur={(e) =>
              onChange({
                desktopHeight: normalizeUnitOnBlur(e.target.value, '200px'),
              })
            }
            placeholder="90px / 220px"
            className="w-24 min-h-[32px] px-2 py-1 text-xs font-mono border border-[#D0D5DD] rounded-lg outline-none focus:border-[#101828]"
          />
        </label>
        <div className="inline-flex items-center gap-1.5">
          <span className="font-semibold">Gambar:</span>
          <CustomSelect
            value={value.objectFit}
            onChange={(val) => onChange({ objectFit: val as 'cover' | 'contain' })}
            ariaLabel="Mode tampilan gambar"
            className="min-h-[32px] px-2 py-1 text-xs border border-[#D0D5DD] rounded-lg bg-white"
            options={[
              { value: 'cover', label: 'Penuh (Cover)' },
              { value: 'contain', label: 'Utuh (Contain)' },
            ]}
          />
        </div>
      </div>
        </>
      )}
    </div>
  );
};
