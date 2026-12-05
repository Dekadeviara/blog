import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BarChart3, Eye, Megaphone, MousePointerClick, Percent } from 'lucide-react';
import type { TrafficAnalyticsSummary, TrafficDayPoint } from '../../types';

type TrafficMetricKey = 'views' | 'impressions' | 'clicks' | 'ctr';

interface AdminTrafficChartCardProps {
  traffic: TrafficAnalyticsSummary | null;
  days: 7 | 28 | 90;
  loading: boolean;
}

interface ChartPoint {
  x: number;
  y: number;
  val: number;
  date: string;
  raw?: TrafficDayPoint;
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

function resampleValues(values: number[], targetLength: number): number[] {
  if (targetLength <= 0) return [];
  if (values.length === 0) return new Array(targetLength).fill(0);
  if (values.length === targetLength) return [...values];
  if (values.length === 1) return new Array(targetLength).fill(values[0]);
  const out: number[] = new Array(targetLength);
  for (let i = 0; i < targetLength; i++) {
    const pos = (i / (targetLength - 1)) * (values.length - 1);
    const lo = Math.floor(pos);
    const hi = Math.min(values.length - 1, lo + 1);
    const frac = pos - lo;
    out[i] = values[lo] + (values[hi] - values[lo]) * frac;
  }
  return out;
}

function getSegmentControlPoints(
  points: Array<{ x: number; y: number }>,
  i: number,
  minY: number,
  maxY: number
) {
  const clampY = (y: number) => Math.max(minY, Math.min(maxY, y));
  const p0 = points[Math.max(0, i - 1)];
  const p1 = points[i];
  const p2 = points[i + 1];
  const p3 = points[Math.min(points.length - 1, i + 2)];
  const tension = 0.22;
  return {
    p1,
    p2,
    cp1x: p1.x + (p2.x - p0.x) * tension,
    cp1y: clampY(p1.y + (p2.y - p0.y) * tension),
    cp2x: p2.x - (p3.x - p1.x) * tension,
    cp2y: clampY(p2.y - (p3.y - p1.y) * tension),
  };
}

function buildSmoothPath(points: Array<{ x: number; y: number }>, minY: number, maxY: number): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const { cp1x, cp1y, cp2x, cp2y, p2 } = getSegmentControlPoints(points, i, minY, maxY);
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

function sampleSmoothCurveAtRatio(
  points: Array<{ x: number; y: number }>,
  ratio: number,
  minY: number,
  maxY: number
): { x: number; y: number } {
  if (points.length === 0) return { x: 0, y: maxY };
  if (points.length === 1) return { x: points[0].x, y: points[0].y };
  const clampedRatio = Math.max(0, Math.min(1, ratio));
  const scaled = clampedRatio * (points.length - 1);
  const segIdx = Math.min(points.length - 2, Math.floor(scaled));
  const t = scaled - segIdx;
  const { p1, p2, cp1x, cp1y, cp2x, cp2y } = getSegmentControlPoints(points, segIdx, minY, maxY);
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  const x = mt2 * mt * p1.x + 3 * mt2 * t * cp1x + 3 * mt * t2 * cp2x + t2 * t * p2.x;
  const y = mt2 * mt * p1.y + 3 * mt2 * t * cp1y + 3 * mt * t2 * cp2y + t2 * t * p2.y;
  return { x, y };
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
    stroke: string;
    dotBg: string;
    unitSuffix: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  views: {
    label: 'Views Artikel',
    stroke: '#101828',
    dotBg: 'bg-[#101828]',
    unitSuffix: 'views',
    icon: Eye,
  },
  impressions: {
    label: 'Impresi Iklan',
    stroke: '#2563EB',
    dotBg: 'bg-[#2563EB]',
    unitSuffix: 'impresi',
    icon: Megaphone,
  },
  clicks: {
    label: 'Klik Iklan',
    stroke: '#059669',
    dotBg: 'bg-[#059669]',
    unitSuffix: 'klik',
    icon: MousePointerClick,
  },
  ctr: {
    label: 'CTR Iklan',
    stroke: '#D97706',
    dotBg: 'bg-[#D97706]',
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
  const [isHovering, setIsHovering] = useState(false);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const chartContainerRef = useRef<HTMLDivElement | null>(null);
  const crosshairGroupRef = useRef<SVGGElement | null>(null);
  const currDotRef = useRef<SVGCircleElement | null>(null);
  const prevDotRef = useRef<SVGCircleElement | null>(null);
  const tooltipBoxRef = useRef<HTMLDivElement | null>(null);

  // Continuous 60fps pointer scrubbing refs
  const targetRatioRef = useRef(0.5);
  const currentRatioRef = useRef(0.5);
  const isHoveringRef = useRef(false);
  const scrubRafRef = useRef<number>(0);

  const series = traffic?.series ?? [];
  const prevSeries = traffic?.prevSeries ?? [];

  const targetData = useMemo(() => {
    const currVals = series.map((pt) => getMetricValue(pt, activeMetric));
    const prevVals = series.map((_, i) => getMetricValue(prevSeries[i], activeMetric));
    const peak = Math.max(0, ...currVals, ...prevVals);
    const hasAnyTraffic = peak > 0;
    const rawMax = peak > 0 ? peak * 1.18 : activeMetric === 'ctr' ? 4 : 10;
    const maxVal =
      activeMetric === 'ctr' ? Math.max(1, Number(rawMax.toFixed(1))) : Math.max(4, Math.ceil(rawMax));
    return { currVals, prevVals, maxVal, hasAnyTraffic };
  }, [series, prevSeries, activeMetric]);

  const [animatedVals, setAnimatedVals] = useState<{
    curr: number[];
    prev: number[];
    maxVal: number;
  }>(() => ({
    curr: targetData.currVals,
    prev: targetData.prevVals,
    maxVal: targetData.maxVal,
  }));

  const animatedRef = useRef(animatedVals);
  animatedRef.current = animatedVals;

  useEffect(() => {
    const targetCurr = targetData.currVals;
    const targetPrev = targetData.prevVals;
    const targetMax = targetData.maxVal;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion || animatedRef.current.curr.length === 0) {
      setAnimatedVals({ curr: targetCurr, prev: targetPrev, maxVal: targetMax });
      return;
    }

    const fromCurr = resampleValues(animatedRef.current.curr, targetCurr.length);
    const fromPrev = resampleValues(animatedRef.current.prev, targetPrev.length);
    const fromMax = animatedRef.current.maxVal || targetMax;

    let rafId = 0;
    const durationMs = 260;
    const startTime = performance.now();

    const step = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / durationMs);
      const ease = 1 - Math.pow(1 - t, 3);

      const nextCurr = targetCurr.map((val, i) => fromCurr[i] + (val - fromCurr[i]) * ease);
      const nextPrev = targetPrev.map((val, i) => fromPrev[i] + (val - fromPrev[i]) * ease);
      const nextMax = fromMax + (targetMax - fromMax) * ease;

      setAnimatedVals({ curr: nextCurr, prev: nextPrev, maxVal: nextMax });
      if (t < 1) {
        rafId = requestAnimationFrame(step);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [targetData]);

  useEffect(() => {
    setHoverIndex((prev) => {
      if (prev === null || series.length === 0) return null;
      return Math.min(prev, series.length - 1);
    });
  }, [series.length]);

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
    const displayMax = animatedVals.maxVal > 0 ? animatedVals.maxVal : targetData.maxVal;
    if (count === 0) {
      return {
        maxVal: displayMax,
        currPts: [] as ChartPoint[],
        prevPts: [] as ChartPoint[],
        currPath: '',
        areaPath: '',
        prevPath: '',
        xTickIndices: [] as number[],
      };
    }

    const toX = (i: number) => (count === 1 ? padLeft + plotW / 2 : padLeft + (i / (count - 1)) * plotW);
    const toY = (val: number) => baselineY - (Math.max(0, val) / displayMax) * plotH;

    const currAnim =
      animatedVals.curr.length === count
        ? animatedVals.curr
        : animatedVals.curr.length > 0
          ? resampleValues(animatedVals.curr, count)
          : targetData.currVals;
    const prevAnim =
      animatedVals.prev.length === count
        ? animatedVals.prev
        : animatedVals.prev.length > 0
          ? resampleValues(animatedVals.prev, count)
          : targetData.prevVals;

    const currPts: ChartPoint[] = series.map((pt, i) => ({
      x: toX(i),
      y: toY(currAnim[i] ?? 0),
      val: targetData.currVals[i] ?? 0,
      date: pt.date,
      raw: pt,
    }));

    const prevPts: ChartPoint[] = series.map((_, i) => ({
      x: toX(i),
      y: toY(prevAnim[i] ?? 0),
      val: targetData.prevVals[i] ?? 0,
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
      maxVal: displayMax,
      currPts,
      prevPts,
      currPath,
      areaPath,
      prevPath,
      xTickIndices: Array.from(tickSet).sort((a, b) => a - b),
    };
  }, [series, prevSeries, animatedVals, targetData, plotW, plotH, baselineY]);

  const chartGeomRef = useRef(chartGeometry);
  chartGeomRef.current = chartGeometry;

  // Apply continuous GPU transforms directly without waiting for React re-renders
  const applyScrubTransforms = useCallback(
    (ratio: number) => {
      const geom = chartGeomRef.current;
      if (geom.currPts.length === 0) return;

      const clampedRatio = Math.max(0, Math.min(1, ratio));
      const currSample = sampleSmoothCurveAtRatio(geom.currPts, clampedRatio, padTop, baselineY);
      const prevSample = sampleSmoothCurveAtRatio(geom.prevPts, clampedRatio, padTop, baselineY);

      if (crosshairGroupRef.current) {
        crosshairGroupRef.current.style.transform = `translate3d(${currSample.x.toFixed(2)}px, 0, 0)`;
      }
      if (currDotRef.current) {
        currDotRef.current.style.transform = `translate3d(0, ${currSample.y.toFixed(2)}px, 0)`;
      }
      if (prevDotRef.current) {
        prevDotRef.current.style.transform = `translate3d(0, ${prevSample.y.toFixed(2)}px, 0)`;
      }
      if (tooltipBoxRef.current && chartContainerRef.current) {
        const containerW = chartContainerRef.current.clientWidth || 1;
        const tipW = tooltipBoxRef.current.offsetWidth || 190;
        const cursorPx = (currSample.x / width) * containerW;
        const rawLeft = cursorPx - clampedRatio * tipW;
        const maxLeft = Math.max(4, containerW - tipW - 4);
        const clampedLeft = Math.max(4, Math.min(maxLeft, rawLeft));
        tooltipBoxRef.current.style.transform = `translate3d(${clampedLeft.toFixed(1)}px, 0, 0)`;
      }
    },
    [baselineY]
  );

  // Keep continuous dot & tooltip width aligned on curve updates and hover changes
  useEffect(() => {
    if (isHoveringRef.current) {
      applyScrubTransforms(currentRatioRef.current);
    }
  }, [chartGeometry, isHovering, hoverIndex, applyScrubTransforms]);

  useEffect(() => {
    return () => {
      if (scrubRafRef.current) cancelAnimationFrame(scrubRafRef.current);
    };
  }, []);

  const scheduleScrubTick = useCallback(() => {
    if (scrubRafRef.current) return;
    const tick = () => {
      const diff = targetRatioRef.current - currentRatioRef.current;
      if (Math.abs(diff) < 0.0004) {
        currentRatioRef.current = targetRatioRef.current;
        applyScrubTransforms(currentRatioRef.current);
        scrubRafRef.current = 0;
        return;
      }
      currentRatioRef.current += diff * 0.36;
      applyScrubTransforms(currentRatioRef.current);
      scrubRafRef.current = requestAnimationFrame(tick);
    };
    scrubRafRef.current = requestAnimationFrame(tick);
  }, [applyScrubTransforms]);

  const handlePointerMove = (clientX: number) => {
    const svg = svgRef.current;
    if (!svg || chartGeometry.currPts.length === 0) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgX = ((clientX - rect.left) / rect.width) * width;
    const clampedX = Math.max(padLeft, Math.min(width - padRight, svgX));
    const ratio = plotW > 0 ? (clampedX - padLeft) / plotW : 0;

    targetRatioRef.current = ratio;
    if (!isHoveringRef.current) {
      isHoveringRef.current = true;
      currentRatioRef.current = ratio;
      setIsHovering(true);
      applyScrubTransforms(ratio);
    } else {
      scheduleScrubTick();
    }

    const idx = Math.round(ratio * (chartGeometry.currPts.length - 1));
    const safeIdx = Math.max(0, Math.min(chartGeometry.currPts.length - 1, idx));
    setHoverIndex((prev) => (prev === safeIdx ? prev : safeIdx));
  };

  const handlePointerLeave = () => {
    isHoveringRef.current = false;
    setIsHovering(false);
    if (scrubRafRef.current) {
      cancelAnimationFrame(scrubRafRef.current);
      scrubRafRef.current = 0;
    }
  };

  const activeMeta = METRIC_META[activeMetric];
  const safeHoverIdx =
    hoverIndex !== null && hoverIndex < chartGeometry.currPts.length ? hoverIndex : null;
  const hoveredCurr = safeHoverIdx !== null ? chartGeometry.currPts[safeHoverIdx] : null;
  const hoveredPrev = safeHoverIdx !== null ? chartGeometry.prevPts[safeHoverIdx] : null;

  const formatMetricReadout = (val: number) =>
    activeMetric === 'ctr' ? `${val}%` : `${val.toLocaleString('id-ID')} ${activeMeta.unitSuffix}`;

  const dateRangeSubtitle = useMemo(() => {
    if (series.length < 2) return `${days} hari terakhir`;
    return `${formatDateShort(series[0].date)} – ${formatDateFull(series[series.length - 1].date)}`;
  }, [series, days]);

  const emptyNoteText = useMemo(() => {
    if (activeMetric === 'views') {
      return 'Pembacaan artikel harian mulai tercatat per hari ini (WIB) — buka artikel untuk mulai melihat grafik Views Artikel.';
    }
    return `Belum ada data ${activeMeta.label.toLowerCase()} pada rentang ${days} hari ini.`;
  }, [activeMetric, activeMeta.label, days]);

  return (
    <div className="bg-white rounded-2xl border border-[#EAECF0] p-6 shadow-xs flex flex-col">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#667085] mb-1">
            <BarChart3 className="w-3.5 h-3.5 text-[#101828]" />
            <span>Performa &amp; Trafik Portal</span>
            {loading && traffic && (
              <span className="ml-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[#F2F4F7] text-[#475467] normal-case tracking-normal text-[10px] font-medium">
                Menyegarkan…
              </span>
            )}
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
              className={`text-left rounded-xl p-3 border transition-all cursor-pointer ${
                isActive
                  ? 'border-[#101828] bg-[#F9FAFB] shadow-xs'
                  : 'border-[#EAECF0] bg-white hover:border-[#D0D5DD] hover:bg-[#F9FAFB]/60'
              }`}
            >
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#667085] mb-1.5 whitespace-nowrap">
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{meta.label}</span>
              </div>
              <div className="flex items-baseline justify-between gap-1.5 flex-wrap">
                <span className="text-[18px] font-bold text-[#101828] tracking-tight leading-none tabular-nums">
                  {loading && !traffic ? '—' : item.valueText}
                </span>
                {item.delta && (
                  <span
                    className={`text-[10.5px] font-bold px-1.5 py-0.5 rounded-md leading-none tabular-nums shrink-0 ${
                      item.delta.positive
                        ? 'bg-[#ECFDF5] text-[#047857]'
                        : 'bg-[#FEF2F2] text-[#B91C1C]'
                    }`}
                  >
                    {item.delta.label}
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Interactive SVG Line Chart */}
      <div ref={chartContainerRef} className="relative flex-1 min-h-[224px]">
        {loading && !traffic ? (
          <div className="h-[224px] rounded-xl bg-[#F9FAFB] border border-[#EAECF0] animate-pulse flex items-center justify-center text-[12px] text-[#667085]">
            Memuat grafik trafik...
          </div>
        ) : (
          <>
            <svg
              ref={svgRef}
              viewBox={`0 0 ${width} ${height}`}
              className="w-full h-[224px] select-none overflow-visible touch-none cursor-crosshair"
              onMouseMove={(e) => handlePointerMove(e.clientX)}
              onMouseLeave={handlePointerLeave}
              onTouchStart={(e) => {
                if (e.touches[0]) handlePointerMove(e.touches[0].clientX);
              }}
              onTouchMove={(e) => {
                if (e.touches[0]) handlePointerMove(e.touches[0].clientX);
              }}
              onTouchEnd={handlePointerLeave}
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

              {/* Subtle data vertex anchors on 7-day view */}
              {days <= 10 &&
                chartGeometry.currPts.map((pt, i) => (
                  <circle
                    key={pt.date || i}
                    cx={pt.x}
                    cy={pt.y}
                    r={isHovering && safeHoverIdx === i ? 4.5 : 2.75}
                    fill="#FFFFFF"
                    stroke={activeMeta.stroke}
                    strokeWidth="2"
                  />
                ))}

              {/* Subtle highlight ring at the nearest snapped date */}
              {isHovering && hoveredCurr && (
                <circle
                  cx={hoveredCurr.x}
                  cy={hoveredCurr.y}
                  r="7"
                  fill={activeMeta.stroke}
                  fillOpacity="0.12"
                  style={{ pointerEvents: 'none' }}
                />
              )}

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

              {/* Always-mounted 60fps continuous GPU crosshair + curve-riding dots */}
              <g
                ref={crosshairGroupRef}
                style={{
                  opacity: isHovering ? 1 : 0,
                  transition: 'opacity 140ms ease',
                  pointerEvents: 'none',
                  willChange: 'transform',
                }}
              >
                <line
                  x1={0}
                  y1={padTop}
                  x2={0}
                  y2={baselineY}
                  stroke="#CBD5E1"
                  strokeWidth="1.25"
                  strokeDasharray="3 3"
                />
                <circle
                  ref={prevDotRef}
                  cx={0}
                  cy={0}
                  r="4"
                  fill="#FFFFFF"
                  stroke="#98A2B3"
                  strokeWidth="2"
                  style={{ willChange: 'transform' }}
                />
                <circle
                  ref={currDotRef}
                  cx={0}
                  cy={0}
                  r="5.5"
                  fill={activeMeta.stroke}
                  stroke="#FFFFFF"
                  strokeWidth="2.5"
                  style={{ willChange: 'transform' }}
                />
              </g>
            </svg>

            {/* Always-mounted 60fps continuous GPU-positioned Tooltip */}
            <div
              ref={tooltipBoxRef}
              className={`pointer-events-none absolute top-1.5 left-0 z-10 rounded-xl bg-[#101828] text-white px-3.5 py-2.5 shadow-xl text-[11.5px] min-w-[192px] border border-white/10 transition-opacity duration-150 ${
                isHovering && hoveredCurr ? 'opacity-100' : 'opacity-0'
              }`}
              style={{ willChange: 'transform' }}
            >
              {hoveredCurr && (
                <>
                  <div className="font-semibold text-white mb-1.5">
                    {formatDateFull(hoveredCurr.date)}
                  </div>
                  <div className="flex items-center justify-between gap-4 tabular-nums">
                    <span className="text-white/70">Periode ini</span>
                    <span className="font-bold">{formatMetricReadout(hoveredCurr.val)}</span>
                  </div>
                  {hoveredPrev && (
                    <div className="flex items-center justify-between gap-4 mt-0.5 text-white/70 tabular-nums">
                      <span>{hoveredPrev.date ? formatDateShort(hoveredPrev.date) : 'Periode lalu'}</span>
                      <span className="font-semibold text-white/90">
                        {formatMetricReadout(hoveredPrev.val)}
                      </span>
                    </div>
                  )}
                  {hoveredCurr.raw && (
                    <div className="mt-1.5 pt-1.5 border-t border-white/15 grid grid-cols-3 gap-2 text-[10px] text-white/70 tabular-nums">
                      <span>
                        Views: <strong className="text-white">{hoveredCurr.raw.views}</strong>
                      </span>
                      <span>
                        Imp: <strong className="text-white">{hoveredCurr.raw.adImpressions}</strong>
                      </span>
                      <span>
                        Klik: <strong className="text-white">{hoveredCurr.raw.adClicks}</strong>
                      </span>
                    </div>
                  )}
                </>
              )}
            </div>

            {!targetData.hasAnyTraffic && (
              <div className="mt-1 text-[11.5px] text-[#667085] text-center">
                {emptyNoteText}
              </div>
            )}
          </>
        )}
      </div>

      {/* Footer footnote */}
      <div className="mt-3 pt-3 border-t border-[#EAECF0] flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[#667085]">
        <span>Dihitung otomatis per hari (WIB) dari pembukaan artikel &amp; event slot iklan.</span>
        {traffic && (
          <span className="font-semibold text-[#344054] tabular-nums">
            Akumulasi seluruh waktu: {traffic.totalViewsAll.toLocaleString('id-ID')} views
          </span>
        )}
      </div>
    </div>
  );
};
