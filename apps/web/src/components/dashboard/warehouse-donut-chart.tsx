'use client';

import * as React from 'react';
import { formatNumberID } from '@/lib/utils';

export interface DistributionSlice {
  id: string;
  name: string;
  code: string;
  qty: number;
  percentage: number;
}

interface WarehouseDonutChartProps {
  title: string;
  occupancyPercent: number;
  occupiedBins: number;
  totalBins: number;
  slices: DistributionSlice[];
  loading?: boolean;
}

const SLICE_COLORS = [
  '#18181B',
  '#EF4444',
  '#F97316',
  '#3B82F6',
  '#FACC15',
  '#94A3B8',
];

export function WarehouseDonutChart({
  title,
  occupancyPercent,
  occupiedBins,
  totalBins,
  slices,
  loading = false,
}: WarehouseDonutChartProps) {
  const [hoveredId, setHoveredId] = React.useState<string | null>(null);

  const size = 180;
  const strokeWidth = 26;
  const center = size / 2;
  const radius = (size - strokeWidth) / 2 - 4;
  const circumference = 2 * Math.PI * radius;

  const totalQty = React.useMemo(() => slices.reduce((s, x) => s + x.qty, 0), [slices]);

  const segments = React.useMemo(() => {
    if (totalQty <= 0) return [];
    let accumulated = 0;
    return slices.map((slice, idx) => {
      const fraction = slice.qty / totalQty;
      const dashLength = fraction * circumference;
      const offset = -accumulated;
      accumulated += dashLength;
      return {
        ...slice,
        color: SLICE_COLORS[idx % SLICE_COLORS.length],
        dashArray: `${Math.max(0, dashLength - 1.5)} ${circumference}`,
        dashOffset: offset,
      };
    });
  }, [slices, totalQty, circumference]);

  const hoveredSlice = segments.find((s) => s.id === hoveredId) ?? null;

  return (
    <div className="flex h-full flex-col justify-between rounded-lg border border-slate-200 bg-white p-4">
      <div>
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        <p className="mt-0.5 text-xs text-slate-500">
          {formatNumberID(occupiedBins)} / {formatNumberID(totalBins)} bin terisi
        </p>
      </div>

      {loading ? (
        <div className="my-6 flex h-[180px] items-center justify-center text-xs text-slate-500">
          Memuat…
        </div>
      ) : (
        <div className="my-auto flex flex-col items-center gap-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex shrink-0 items-center justify-center">
            <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
              <circle
                cx={center}
                cy={center}
                r={radius}
                fill="none"
                stroke="#F1F5F9"
                strokeWidth={strokeWidth}
              />

              {segments.map((seg) => {
                const isHovered = hoveredId === seg.id;
                return (
                  <circle
                    key={seg.id}
                    cx={center}
                    cy={center}
                    r={radius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth={isHovered ? strokeWidth + 3 : strokeWidth}
                    strokeDasharray={seg.dashArray}
                    strokeDashoffset={seg.dashOffset}
                    className="cursor-pointer transition-all duration-150"
                    onMouseEnter={() => setHoveredId(seg.id)}
                    onMouseLeave={() => setHoveredId(null)}
                  />
                );
              })}
            </svg>

            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-xl font-semibold tabular-nums tracking-tight text-slate-900">
                {hoveredSlice ? `${hoveredSlice.percentage}%` : `${occupancyPercent}%`}
              </span>
              <span className="mt-0.5 max-w-[96px] truncate text-xs text-slate-500">
                {hoveredSlice ? hoveredSlice.name : 'Terpakai'}
              </span>
            </div>
          </div>

          <div className="w-full flex-1 space-y-1.5">
            {segments.length === 0 ? (
              <p className="text-center text-xs text-slate-500 sm:text-left">
                Belum ada stok di bin.
              </p>
            ) : (
              segments.map((seg) => {
                const isHovered = hoveredId === seg.id;
                return (
                  <div
                    key={seg.id}
                    onMouseEnter={() => setHoveredId(seg.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    className={`flex cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1 transition-colors ${
                      isHovered ? 'bg-slate-50' : ''
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: seg.color }}
                      />
                      <span className="truncate text-xs text-slate-700">{seg.name}</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="hidden text-xs tabular-nums text-slate-500 xl:inline">
                        {formatNumberID(seg.qty)}
                      </span>
                      <span className="w-9 text-right text-xs font-semibold tabular-nums text-slate-900">
                        {seg.percentage}%
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      <div className="flex items-center justify-between border-t border-slate-200 pt-3 text-xs text-slate-500">
        <span>Total stok</span>
        <span className="font-semibold tabular-nums text-slate-900">
          {formatNumberID(totalQty)} unit
        </span>
      </div>
    </div>
  );
}
