'use client';

import * as React from 'react';
import { Download } from 'lucide-react';
import { formatNumberID } from '@/lib/utils';

export interface TrendPoint {
  date: string;
  label: string;
  qty: number;
  orders: number;
}

interface SmoothAreaChartProps {
  title: string;
  subtitle?: string;
  data: TrendPoint[];
  variant: 'orange' | 'blue';
  valueLabel?: string;
  orderLabel?: string;
  loading?: boolean;
  csvFilename?: string;
}

function buildSmoothPaths(
  points: Array<{ x: number; y: number }>,
  baselineY: number,
): { linePath: string; areaPath: string } {
  if (points.length === 0) return { linePath: '', areaPath: '' };
  if (points.length === 1) {
    const p = points[0];
    const linePath = `M ${p.x} ${p.y}`;
    const areaPath = `M ${p.x} ${baselineY} L ${p.x} ${p.y} L ${p.x} ${baselineY} Z`;
    return { linePath, areaPath };
  }

  let line = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = Math.min(baselineY, Math.max(0, p1.y + (p2.y - p0.y) / 6));
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = Math.min(baselineY, Math.max(0, p2.y - (p3.y - p1.y) / 6));

    line += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }

  const last = points[points.length - 1];
  const first = points[0];
  const area = `${line} L ${last.x.toFixed(2)} ${baselineY.toFixed(2)} L ${first.x.toFixed(2)} ${baselineY.toFixed(2)} Z`;

  return { linePath: line, areaPath: area };
}

function computeNiceTicks(maxVal: number): { maxTick: number; ticks: number[] } {
  if (maxVal <= 0) {
    return { maxTick: 20, ticks: [0, 5, 10, 15, 20] };
  }
  const rawStep = maxVal / 4;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const normalized = rawStep / magnitude;
  let niceStep = magnitude;
  if (normalized <= 1) niceStep = 1 * magnitude;
  else if (normalized <= 2) niceStep = 2 * magnitude;
  else if (normalized <= 5) niceStep = 5 * magnitude;
  else niceStep = 10 * magnitude;

  const maxTick = niceStep * 4;
  return {
    maxTick,
    ticks: [0, niceStep, niceStep * 2, niceStep * 3, maxTick],
  };
}

export function SmoothAreaChart({
  title,
  subtitle,
  data,
  variant,
  valueLabel = 'Qty',
  orderLabel = 'Dokumen',
  loading = false,
  csvFilename = 'trend-data.csv',
}: SmoothAreaChartProps) {
  const [hoveredIdx, setHoveredIdx] = React.useState<number | null>(null);
  const gradientId = React.useId();

  const totalQty = React.useMemo(() => data.reduce((s, d) => s + d.qty, 0), [data]);
  const totalOrders = React.useMemo(() => data.reduce((s, d) => s + d.orders, 0), [data]);

  const width = 560;
  const height = 220;
  const padLeft = 40;
  const padRight = 14;
  const padTop = 14;
  const padBottom = 28;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const baselineY = padTop + plotH;

  const maxVal = React.useMemo(() => Math.max(0, ...data.map((d) => d.qty)), [data]);
  const { maxTick, ticks } = React.useMemo(() => computeNiceTicks(maxVal), [maxVal]);

  const coords = React.useMemo(() => {
    if (data.length === 0) return [];
    const stepX = data.length > 1 ? plotW / (data.length - 1) : 0;
    return data.map((d, idx) => ({
      x: data.length === 1 ? padLeft + plotW / 2 : padLeft + idx * stepX,
      y: baselineY - (d.qty / maxTick) * plotH,
    }));
  }, [data, plotW, padLeft, baselineY, maxTick, plotH]);

  const { linePath, areaPath } = React.useMemo(
    () => buildSmoothPaths(coords, baselineY),
    [coords, baselineY],
  );

  // Pick evenly spaced X-axis labels (around 6-7 labels like 1, 5, 10, 15, 20, 25, 30)
  const xTickIndices = React.useMemo(() => {
    if (data.length <= 7) return data.map((_, i) => i);
    const step = Math.max(1, Math.round((data.length - 1) / 6));
    const indices: number[] = [];
    for (let i = 0; i < data.length; i += step) {
      indices.push(i);
    }
    if (indices[indices.length - 1] !== data.length - 1) {
      indices.push(data.length - 1);
    }
    return indices;
  }, [data]);

  const handleExportCsv = () => {
    const header = `Tanggal,${valueLabel},${orderLabel}\n`;
    const rows = data.map((d) => `${d.date},${d.qty},${d.orders}`).join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = csvFilename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const isOrange = variant === 'orange';
  const strokeColor = isOrange ? '#EA580C' : '#2563EB';
  const dotFill = isOrange ? '#F97316' : '#2563EB';
  const hoveredPoint = hoveredIdx !== null ? data[hoveredIdx] : null;
  const hoveredCoord = hoveredIdx !== null ? coords[hoveredIdx] : null;

  return (
    <div className="flex h-full flex-col rounded-2xl border border-slate-100 bg-white p-5 shadow-[0_2px_12px_rgba(15,23,42,0.04)]">
      <div className="mb-3 flex items-start justify-between gap-2">
        <div>
          <h3 className="text-[15px] font-bold tracking-tight text-slate-900">{title}</h3>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {subtitle ?? (
              <>
                Total{' '}
                <span className="font-mono font-semibold text-slate-800">
                  {formatNumberID(totalQty)}
                </span>{' '}
                unit ·{' '}
                <span className="font-mono font-semibold text-slate-800">
                  {formatNumberID(totalOrders)}
                </span>{' '}
                {orderLabel.toLowerCase()}
              </>
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          disabled={data.length === 0}
          title="Unduh data CSV"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40 cursor-pointer"
        >
          <Download className="h-4 w-4" />
        </button>
      </div>

      <div className="relative flex-1">
        {loading ? (
          <div className="flex h-[220px] items-center justify-center rounded-xl bg-slate-50/70 text-xs text-slate-400">
            Memuat grafik {title.toLowerCase()}...
          </div>
        ) : data.length === 0 ? (
          <div className="flex h-[220px] items-center justify-center rounded-xl bg-slate-50/70 text-xs text-slate-400">
            Belum ada data pada periode ini.
          </div>
        ) : (
          <div className="relative w-full">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              className="h-[220px] w-full overflow-visible"
              onMouseLeave={() => setHoveredIdx(null)}
            >
              <defs>
                {isOrange ? (
                  <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#FB923C" stopOpacity="0.95" />
                    <stop offset="55%" stopColor="#F97316" stopOpacity="0.92" />
                    <stop offset="100%" stopColor="#DC2626" stopOpacity="0.95" />
                  </linearGradient>
                ) : (
                  <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.95" />
                    <stop offset="55%" stopColor="#2563EB" stopOpacity="0.92" />
                    <stop offset="100%" stopColor="#1E40AF" stopOpacity="0.95" />
                  </linearGradient>
                )}
              </defs>

              {/* Horizontal Gridlines & Y-axis labels */}
              {ticks.map((tick) => {
                const y = baselineY - (tick / maxTick) * plotH;
                return (
                  <g key={tick}>
                    <line
                      x1={padLeft}
                      y1={y}
                      x2={width - padRight}
                      y2={y}
                      stroke="#E2E8F0"
                      strokeWidth="1"
                      strokeDasharray={tick === 0 ? undefined : '2 3'}
                    />
                    <text
                      x={padLeft - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      className="fill-slate-400 text-[10px] font-medium"
                    >
                      {tick >= 1000 ? `${(tick / 1000).toFixed(1)}k` : tick}
                    </text>
                  </g>
                );
              })}

              {/* Area Fill */}
              {areaPath ? <path d={areaPath} fill={`url(#${gradientId})`} /> : null}

              {/* Top Curve Line */}
              {linePath ? (
                <path
                  d={linePath}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              ) : null}

              {/* X-Axis Labels */}
              {xTickIndices.map((idx) => {
                const coord = coords[idx];
                const pt = data[idx];
                if (!coord || !pt) return null;
                return (
                  <text
                    key={pt.date}
                    x={coord.x}
                    y={height - 6}
                    textAnchor="middle"
                    className="fill-slate-400 text-[10px] font-medium"
                  >
                    {pt.label}
                  </text>
                );
              })}

              {/* Hover Indicator */}
              {hoveredCoord ? (
                <g>
                  <line
                    x1={hoveredCoord.x}
                    y1={padTop}
                    x2={hoveredCoord.x}
                    y2={baselineY}
                    stroke="#94A3B8"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                  />
                  <circle
                    cx={hoveredCoord.x}
                    cy={hoveredCoord.y}
                    r="5"
                    fill="#FFFFFF"
                    stroke={dotFill}
                    strokeWidth="2.5"
                  />
                </g>
              ) : null}

              {/* Invisible Hit Areas for smooth hover */}
              {coords.map((c, idx) => {
                const sliceW = data.length > 1 ? plotW / (data.length - 1) : plotW;
                return (
                  <rect
                    key={data[idx].date}
                    x={Math.max(padLeft, c.x - sliceW / 2)}
                    y={padTop}
                    width={sliceW}
                    height={plotH}
                    fill="transparent"
                    onMouseEnter={() => setHoveredIdx(idx)}
                  />
                );
              })}
            </svg>

            {/* Floating Tooltip */}
            {hoveredPoint && hoveredCoord ? (
              <div
                className="pointer-events-none absolute top-2 z-20 rounded-xl border border-slate-200 bg-slate-900/95 px-3 py-2 text-[11px] text-white shadow-lg"
                style={{
                  left: `${Math.min(72, Math.max(8, (hoveredCoord.x / width) * 100))}%`,
                  transform: 'translateX(-50%)',
                }}
              >
                <p className="font-semibold text-slate-200">{hoveredPoint.date}</p>
                <p className="mt-0.5 font-mono font-bold text-white">
                  {formatNumberID(hoveredPoint.qty)} unit
                </p>
                <p className="text-[10px] text-slate-300">
                  {formatNumberID(hoveredPoint.orders)} {orderLabel.toLowerCase()}
                </p>
              </div>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
