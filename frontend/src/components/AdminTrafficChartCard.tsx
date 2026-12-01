import React, { useMemo, useRef, useState } from 'react';
import { BarChart3, Eye, Megaphone, MousePointerClick, Percent } from 'lucide-react';
import type { TrafficAnalyticsSummary, TrafficDayPoint } from '../types';

type TrafficMetricKey = 'views' | 'impressions' | 'clicks' | 'ctr';

interface AdminTrafficChartCardProps {
  traffic: TrafficAnalyticsSummary | null;
  days: 7 | 28 | 90;
  loading: boolean;
}

const MONTH_SHORT_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

function formatDateShort(dateKey: string): string {
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  const monthIdx = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  const monthLabel = MONTH_SHORT_ID[monthIdx] ?? parts[1];
  return `${day} ${monthLabel}`;
}

function formatDateFull(dateKey: string): string {
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  const monthIdx = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  const monthLabel = MONTH_SHORT_ID[monthIdx] ?? parts[1];
  return `${day} ${monthLabel} ${parts[0]}`;
}

function formatAxisCompact(value: number, isPercent: boolean): string {
  if (isPercent) {
    if (value === 0) return '0%';
    return value >= 10 ? `${Math.round(value)}%` : `${value.toFixed(1)}%`;
  }
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(value >= 10_000 ? 0 : 1)}k`;
  return String(Math.round(value));
}

function getMetricValue(point: TrafficDayPoint | undefined, metric: TrafficMetricKey): number {
  if (!point) return 0;
  if (metric === 'views') return point.views;
  if (metric === 'impressions') return point.adImpressions;
  if (metric === 'clicks') return point.adClicks;
  if (point.adImpressions <= 0) return 0;
  return Number(((point.adClicks / point.adImpressions) * 100).toFixed(2));
}

function buildSmoothPath(points: Array<{ x: number; y: number }>, minY: number, maxY: number): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  const clampY = (y: number) => Math.max(minY, Math.min(maxY, y));
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    const tension = 0.22;
    const cp1x = p1.x + (p2.x - p0.x) * tension;
    const cp1y = clampY(p1.y + (p2.y - p0.y) * tension);
    const cp2x = p2.x - (p3.x - p1.x) * tension;
    const cp2y = clampY(p2.y - (p3.y - p1.y) * tension);
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

function calcDelta(current: number, prev: number): { label: string; positive: boolean } | null {
  if (current === 0 && prev === 0) return null;
  if (prev <= 0) return { label: '+100%', positive: true };
  const pct = ((current - prev) / prev) * 100;
  const rounded = Math.abs(pct) >= 10 ? Math.round(pct) : Number(pct.toFixed(1));
  if (pct >= 0) return { label: `+${rounded}%`, positive: true };
  return { label: `${rounded}%`, positive: false };
}

const METRIC_META: Record<
  TrafficMetricKey,
  {
    label: string;
    shortLabel: string;
    stroke: string;
    dotBg: string;
    badgeBg: string;
    badgeText: string;
    unitSuffix: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  views: {
    label: 'Views Artikel',
    shortLabel: 'Views',
    stroke: '#101828',
    dotBg: 'bg-[#101828]',
    badgeBg: 'bg-[#F2F4F7]',
    badgeText: 'text-[#101828]',
    unitSuffix: 'views',
    icon: Eye,
  },
  impressions: {
    label: 'Impresi Iklan',
    shortLabel: 'Impresi',
    stroke: '#2563EB',
    dotBg: 'bg-[#2563EB]',
    badgeBg: 'bg-[#EFF6FF]',
    badgeText: 'text-[#1D4ED8]',
    unitSuffix: 'impresi',
    icon: Megaphone,
  },
  clicks: {
    label: 'Klik Iklan',
    shortLabel: 'Klik Iklan',
    stroke: '#059669',
    dotBg: 'bg-[#059669]',
    badgeBg: 'bg-[#ECFDF5]',
    badgeText: 'text-[#047857]',
    unitSuffix: 'klik',
    icon: MousePointerClick,
  },
  ctr: {
    label: 'CTR Iklan',
    shortLabel: 'CTR',
    stroke: '#D97706',
    dotBg: 'bg-[#D97706]',
    badgeBg: 'bg-[#FFFBEB]',
    badgeText: 'text-[#B45309]',
    unitSuffix: '%',
    icon: Percent,
  },
};

export const AdminTrafficChartCard: React.FC<AdminTrafficChartCardProps> = ({
  traffic,
  days,
  loading,
}) => {
  const [activeMetric, setActiveMetric] = useState<TrafficMetricKey>('views');
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const series = traffic?.series ?? [];
  const prevSeries = traffic?.prevSeries ?? [];

  const currCtr = useMemo(() => {
    if (!traffic || traffic.adImpressions <= 0) return 0;
    return Number(((traffic.adClicks / traffic.adImpressions) * 100).toFixed(2));
  }, [traffic]);

  const prevCtr = useMemo(() => {
    if (!traffic || traffic.prevImpressions <= 0) return 0;
    return Number(((traffic.prevClicks / traffic.prevImpressions) * 100).toFixed(2));
  }, [traffic]);

  const metricCards = useMemo(() => {
    const v = traffic?.views ?? 0;
    const pv = traffic?.prevViews ?? 0;
    const imp = traffic?.adImpressions ?? 0;
    const pImp = traffic?.prevImpressions ?? 0;
    const clk = traffic?.adClicks ?? 0;
    const pClk = traffic?.prevClicks ?? 0;

    return [
      {
        key: 'views' as const,
        valueText: v.toLocaleString('id-ID'),
        delta: calcDelta(v, pv),
      },
      {
        key: 'impressions' as const,
        valueText: imp.toLocaleString('id-ID'),
        delta: calcDelta(imp, pImp),
      },
      {
        key: 'clicks' as const,
        valueText: clk.toLocaleString('id-ID'),
        delta: calcDelta(clk, pClk),
      },
      {
        key: 'ctr' as const,
        valueText: `${currCtr}%`,
        delta: calcDelta(currCtr, prevCtr),
      },
    ];
  }, [traffic, currCtr, prevCtr]);

  // SVG dimensions & geometry
  const width = 720;
  const height = 224;
  const padLeft = 44;
  const padRight = 14;
  const padTop = 16;
  const padBottom = 32;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const baselineY = padTop + plotH;

  const chartGeometry = useMemo(() => {
    const count = series.length;
    if (count === 0) {
      return {
        maxVal: activeMetric === 'ctr' ? 5 : 10,
        currPts: [] as Array<{ x: number; y: number; val: number; date: string }>,
        prevPts: [] as Array<{ x: number; y: number; val: number; date: string }>,
        currPath: '',
        areaPath: '',
        prevPath: '',
        hasAnyTraffic: false,
        xTickIndices: [] as number[],
      };
    }

    const currVals = series.map((pt) => getMetricValue(pt, activeMetric));
    const prevVals = series.map((_, i) => getMetricValue(prevSeries[i], activeMetric));
    const peak = Math.max(0, ...currVals, ...prevVals);
    const hasAnyTraffic = peak > 0;
    const rawMax = peak > 0 ? peak * 1.18 : activeMetric === 'ctr' ? 4 : 10;
    const maxVal = activeMetric === 'ctr' ? Math.max(1, Number(rawMax.toFixed(1))) : Math.max(4, Math.ceil(rawMax));

    const toX = (i: number) => (count === 1 ? padLeft + plotW / 2 : padLeft + (i / (count - 1)) * plotW);
    const toY = (val: number) => baselineY - (val / maxVal) * plotH;

    const currPts = series.map((pt, i) => ({
      x: toX(i),
      y: toY(currVals[i]),
      val: currVals[i],
      date: pt.date,
    }));

    const prevPts = series.map((_, i) => ({
      x: toX(i),
      y: toY(prevVals[i]),
      val: prevVals[i],
      date: prevSeries[i]?.date ?? '',
    }));

    const currPath = buildSmoothPath(currPts, padTop, baselineY);
    const prevPath = buildSmoothPath(prevPts, padTop, baselineY);
    const areaPath =
      currPts.length > 0
        ? `${currPath} L ${currPts[currPts.length - 1].x.toFixed(1)} ${baselineY.toFixed(1)} L ${currPts[0].x.toFixed(1)} ${baselineY.toFixed(1)} Z`
        : '';

    const tickCount = Math.min(6, count);
    const tickSet = new Set<number>();
    if (count === 1) {
      tickSet.add(0);
    } else {
      for (let t = 0; t < tickCount; t++) {
        tickSet.add(Math.round((t * (count - 1)) / (tickCount - 1)));
      }
    }

    return {
      maxVal,
      currPts,
      prevPts,
      currPath,
      areaPath,
      prevPath,
      hasAnyTraffic,
      xTickIndices: Array.from(tickSet).sort((a, b) => a - b),
    };
  }, [series, prevSeries, activeMetric, plotW, plotH, baselineY]);

  const handlePointerMove = (clientX: number) => {
    const svg = svgRef.current;
    if (!svg || chartGeometry.currPts.length === 0) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgX = ((clientX - rect.left) / rect.width) * width;
    const clampedX = Math.max(padLeft, Math.min(width - padRight, svgX));
    const ratio = plotW > 0 ? (clampedX - padLeft) / plotW : 0;
    const idx = Math.round(ratio * (chartGeometry.currPts.length - 1));
    setHoverIndex(Math.max(0, Math.min(chartGeometry.currPts.length - 1, idx)));
  };

  const activeMeta = METRIC_META[activeMetric];
  const hoveredCurr = hoverIndex !== null ? chartGeometry.currPts[hoverIndex] : null;
  const hoveredPrev = hoverIndex !== null ? chartGeometry.prevPts[hoverIndex] : null;

  const formatMetricReadout = (val: number) =>
    activeMetric === 'ctr' ? `${val}%` : `${val.toLocaleString('id-ID')} ${activeMeta.unitSuffix}`;

  const dateRangeSubtitle = useMemo(() => {
    if (series.length < 2) return `${days} hari terakhir`;
    return `${formatDateShort(series[0].date)} – ${formatDateFull(series[series.length - 1].date)}`;
  }, [series, days]);

  return (
    <div className="bg-white rounded-2xl border border-[#EAECF0] p-6 shadow-xs flex flex-col">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#667085] mb-1">
            <BarChart3 className="w-3.5 h-3.5 text-[#101828]" />
            Performa &amp; Trafik Portal
          </div>
          <h3 className="text-[16px] font-bold text-[#101828] leading-snug">
            Grafik Kunjungan &amp; Interaksi Iklan
          </h3>
          <p className="text-[12px] text-[#667085] mt-0.5">
            {dateRangeSubtitle} dibandingkan {days} hari sebelumnya
          </p>
        </div>

        <div className="flex items-center gap-3 text-[11.5px] font-medium text-[#667085] pt-1">
          <span className="inline-flex items-center gap-1.5">
            <span className={`w-3 h-0.5 rounded-full ${activeMeta.dotBg}`} />
            Periode ini
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 border-t-2 border-dashed border-[#98A2B3]" />
            Periode lalu
          </span>
        </div>
      </div>

      {/* 4 Selectable Metric Pills */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-4">
        {metricCards.map((item) => {
          const meta = METRIC_META[item.key];
          const Icon = meta.icon;
          const isActive = activeMetric === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setActiveMetric(item.key)}
              className={`text-left rounded-xl p-3 border transition-all ${
                isActive
                  ? 'border-[#101828] bg-[#F9FAFB] shadow-xs'
                  : 'border-[#EAECF0] bg-white hover:border-[#D0D5DD] hover:bg-[#F9FAFB]/60'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5 mb-1.5">
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#667085] truncate">
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  {meta.label}
                </span>
                {item.delta && (
                  <span
                    className={`text-[10.5px] font-bold px-1.5 py-0.5 rounded-md leading-none ${
                      item.delta.positive
                        ? 'bg-[#ECFDF5] text-[#047857]'
                        : 'bg-[#FEF2F2] text-[#B91C1C]'
                    }`}
                  >
                    {item.delta.label}
                  </span>
                )}
              </div>
              <div className="text-[18px] font-bold text-[#101828] tracking-tight leading-none">
                {loading && !traffic ? '—' : item.valueText}
              </div>
            </button>
          );
        })}
      </div>

      {/* Interactive SVG Line Chart */}
      <div className="relative flex-1 min-h-[224px]">
        {loading && !traffic ? (
          <div className="h-[224px] rounded-xl bg-[#F9FAFB] border border-[#EAECF0] animate-pulse flex items-center justify-center text-[12px] text-[#667085]">
            Memuat grafik trafik...
          </div>
        ) : (
          <>
            <svg
              ref={svgRef}
              viewBox={`0 0 ${width} ${height}`}
              className="w-full h-[224px] select-none overflow-visible touch-none"
              onMouseMove={(e) => handlePointerMove(e.clientX)}
              onMouseLeave={() => setHoverIndex(null)}
              onTouchStart={(e) => {
                if (e.touches[0]) handlePointerMove(e.touches[0].clientX);
              }}
              onTouchMove={(e) => {
                if (e.touches[0]) handlePointerMove(e.touches[0].clientX);
              }}
              onTouchEnd={() => setHoverIndex(null)}
              role="img"
              aria-label={`Grafik ${activeMeta.label} ${days} hari terakhir`}
            >
              <defs>
                <linearGradient id={`traffic-area-${activeMetric}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={activeMeta.stroke} stopOpacity="0.16" />
                  <stop offset="100%" stopColor={activeMeta.stroke} stopOpacity="0.0" />
                </linearGradient>
              </defs>

              {/* Horizontal Grid + Y Axis Labels */}
              {[0, 0.33, 0.66, 1].map((ratio, idx) => {
                const y = baselineY - ratio * plotH;
                const tickVal = chartGeometry.maxVal * ratio;
                return (
                  <g key={idx}>
                    <line
                      x1={padLeft}
                      y1={y}
                      x2={width - padRight}
                      y2={y}
                      stroke="#EAECF0"
                      strokeWidth={idx === 0 ? 1.2 : 1}
                    />
                    <text
                      x={padLeft - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      fontSize="10.5"
                      fill="#98A2B3"
                      fontFamily="Inter, system-ui, sans-serif"
                    >
                      {formatAxisCompact(tickVal, activeMetric === 'ctr')}
                    </text>
                  </g>
                );
              })}

              {/* Area fill */}
              {chartGeometry.areaPath && (
                <path d={chartGeometry.areaPath} fill={`url(#traffic-area-${activeMetric})`} />
              )}

              {/* Previous Period Dashed Line */}
              {chartGeometry.prevPath && (
                <path
                  d={chartGeometry.prevPath}
                  fill="none"
                  stroke="#98A2B3"
                  strokeWidth="1.75"
                  strokeDasharray="5 5"
                  strokeLinecap="round"
                />
              )}

              {/* Current Period Solid Line */}
              {chartGeometry.currPath && (
                <path
                  d={chartGeometry.currPath}
                  fill="none"
                  stroke={activeMeta.stroke}
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
              )}

              {/* Points visible directly on 7-day view */}
              {days <= 10 &&
                chartGeometry.currPts.map((pt, i) => (
                  <circle
                    key={pt.date || i}
                    cx={pt.x}
                    cy={pt.y}
                    r={hoverIndex === i ? 5 : 3}
                    fill="#FFFFFF"
                    stroke={activeMeta.stroke}
                    strokeWidth="2"
                  />
                ))}

              {/* X Axis Labels */}
              {chartGeometry.xTickIndices.map((idx) => {
                const pt = chartGeometry.currPts[idx];
                if (!pt) return null;
                return (
                  <text
                    key={idx}
                    x={pt.x}
                    y={height - 8}
                    textAnchor={idx === 0 ? 'start' : idx === chartGeometry.currPts.length - 1 ? 'end' : 'middle'}
                    fontSize="10.5"
                    fill="#667085"
                    fontFamily="Inter, system-ui, sans-serif"
                  >
                    {formatDateShort(pt.date)}
                  </text>
                );
              })}

              {/* Hover Crosshair + Active Dots */}
              {hoveredCurr && (
                <g>
                  <line
                    x1={hoveredCurr.x}
                    y1={padTop}
                    x2={hoveredCurr.x}
                    y2={baselineY}
                    stroke="#D0D5DD"
                    strokeWidth="1.25"
                    strokeDasharray="3 3"
                  />
                  {hoveredPrev && (
                    <circle
                      cx={hoveredPrev.x}
                      cy={hoveredPrev.y}
                      r="4"
                      fill="#FFFFFF"
                      stroke="#98A2B3"
                      strokeWidth="2"
                    />
                  )}
                  <circle
                    cx={hoveredCurr.x}
                    cy={hoveredCurr.y}
                    r="5.5"
                    fill={activeMeta.stroke}
                    stroke="#FFFFFF"
                    strokeWidth="2.5"
                  />
                </g>
              )}
            </svg>

            {/* Floating Hover Tooltip */}
            {hoveredCurr && hoverIndex !== null && (
              <div
                className="pointer-events-none absolute top-2 z-10 rounded-xl bg-[#101828] text-white px-3 py-2 shadow-lg text-[11.5px] min-w-[168px]"
                style={{
                  left:
                    hoveredCurr.x > width * 0.62
                      ? undefined
                      : `${Math.min(72, Math.max(8, (hoveredCurr.x / width) * 100))}%`,
                  right:
                    hoveredCurr.x > width * 0.62
                      ? `${Math.max(4, ((width - hoveredCurr.x) / width) * 100)}%`
                      : undefined,
                }}
              >
                <div className="font-semibold text-white/90 mb-1">
                  {formatDateFull(hoveredCurr.date)}
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-white/70">Periode ini</span>
                  <span className="font-bold">{formatMetricReadout(hoveredCurr.val)}</span>
                </div>
                {hoveredPrev && (
                  <div className="flex items-center justify-between gap-4 mt-0.5 text-white/70">
                    <span>{hoveredPrev.date ? formatDateShort(hoveredPrev.date) : 'Periode lalu'}</span>
                    <span className="font-semibold text-white/90">{formatMetricReadout(hoveredPrev.val)}</span>
                  </div>
                )}
              </div>
            )}

            {!chartGeometry.hasAnyTraffic && (
              <div className="mt-1 text-[11.5px] text-[#667085] text-center">
                Belum ada lonjakan trafik harian yang terekam pada rentang {days} hari ini — angka akan terisi otomatis saat pembaca membuka artikel atau melihat/mengklik iklan.
              </div>
            )}
          </>
        )}
      </div>

      {/* Footer footnote */}
      <div className="mt-3 pt-3 border-t border-[#EAECF0] flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[#667085]">
        <span>Dihitung otomatis per hari (WIB) dari pembukaan artikel &amp; event slot iklan.</span>
        {traffic && (
          <span className="font-semibold text-[#344054]">
            Akumulasi seluruh waktu: {traffic.totalViewsAll.toLocaleString('id-ID')} views
          </span>
        )}
      </div>
    </div>
  );
};
