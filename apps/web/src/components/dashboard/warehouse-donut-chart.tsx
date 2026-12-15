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

// Palette matching the reference Mologiz dashboard donut
const SLICE_COLORS = [
  '#18181B', // Deep Charcoal
  '#EF4444', // Red
  '#F97316', // Orange
  '#3B82F6', // Blue
  '#FACC15', // Warm Yellow
  '#94A3B8', // Neutral Gray (Lainnya)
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
  const strokeWidth = 28;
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
    <div className="flex h-full flex-col justify-between rounded-2xl border border-slate-100 bg-white p-5 shadow-[0_2px_12px_rgba(15,23,42,0.04)]">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-[14px] font-bold tracking-tight text-slate-900">{title}</h3>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {formatNumberID(occupiedBins)} dari {formatNumberID(totalBins)} rak/bin terisi stok aktif
          </p>
        </div>
      </div>

      {loading ? (
        <div className="my-6 flex h-[180px] items-center justify-center rounded-xl bg-slate-50/70 text-xs text-slate-400">
          Memuat distribusi gudang...
        </div>
      ) : (
        <div className="my-auto flex flex-col items-center gap-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          {/* Donut SVG */}
          <div className="relative flex shrink-0 items-center justify-center">
            <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
              {/* Background Track */}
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
                    strokeWidth={isHovered ? strokeWidth + 4 : strokeWidth}
                    strokeDasharray={seg.dashArray}
                    strokeDashoffset={seg.dashOffset}
                    className="transition-all duration-200 cursor-pointer"
                    onMouseEnter={() => setHoveredId(seg.id)}
                    onMouseLeave={() => setHoveredId(null)}
                  />
                );
              })}
            </svg>

            {/* Center Label */}
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="font-mono text-2xl font-extrabold tracking-tight text-slate-900">
                {hoveredSlice ? `${hoveredSlice.percentage}%` : `${occupancyPercent}%`}
              </span>
              <span className="mt-0.5 max-w-[92px] truncate text-[10px] font-medium text-slate-500">
                {hoveredSlice ? hoveredSlice.name : 'Lokasi Terpakai'}
              </span>
            </div>
          </div>

          {/* Right Legend */}
          <div className="w-full flex-1 space-y-2.5">
            {segments.length === 0 ? (
              <p className="text-center text-xs text-slate-400 sm:text-left">
                Belum ada stok tersimpan di bin.
              </p>
            ) : (
              segments.map((seg) => {
                const isHovered = hoveredId === seg.id;
                return (
                  <div
                    key={seg.id}
                    onMouseEnter={() => setHoveredId(seg.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    className={`flex items-center justify-between gap-2 rounded-lg px-2 py-1 transition-colors cursor-pointer ${
                      isHovered ? 'bg-slate-50' : ''
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: seg.color }}
                      />
                      <span className="truncate text-xs font-medium text-slate-700">
                        {seg.name}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="hidden font-mono text-[10px] text-slate-400 xl:inline">
                        ({formatNumberID(seg.qty)})
                      </span>
                      <span className="w-9 text-right font-mono text-xs font-bold text-slate-800">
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

      {/* Subtle footer bar showing total stock unit */}
      <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-[11px] text-slate-500">
        <span>Total Unit Tersimpan</span>
        <span className="font-mono font-bold text-slate-900">{formatNumberID(totalQty)} unit</span>
      </div>
    </div>
  );
}
