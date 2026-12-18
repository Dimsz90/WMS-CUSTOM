'use client';

import * as React from 'react';
import {
  ArrowDown,
  ArrowUp,
  EyeOff,
  GripVertical,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { cn } from '@/lib/utils';

export type DashboardWidgetId =
  | 'shortcuts'
  | 'recent_activity'
  | 'activity_kpi'
  | 'warehouse_donut'
  | 'sales_chart'
  | 'top_sales_sku'
  | 'purchase_chart'
  | 'top_purchase_sku'
  | 'fsn_alerts'
  | 'ops_ledger';

export interface DashboardLayoutConfig {
  order: DashboardWidgetId[];
  hidden: DashboardWidgetId[];
  wide: DashboardWidgetId[];
  shortcuts?: string[];
  layoutVersion?: number;
}

export interface DashboardWidgetDefinition {
  id: DashboardWidgetId;
  label: string;
  defaultColSpanClass: string;
  visible: boolean;
  render: () => React.ReactNode;
}

export const DEFAULT_DASHBOARD_LAYOUT: DashboardLayoutConfig = {
  order: [
    'shortcuts',
    'recent_activity',
    'activity_kpi',
    'warehouse_donut',
    'fsn_alerts',
    'ops_ledger',
    'top_sales_sku',
    'top_purchase_sku',
    'sales_chart',
    'purchase_chart',
  ],
  hidden: ['sales_chart', 'purchase_chart'],
  wide: [],
  layoutVersion: 3,
};

interface SortableWidgetGridProps {
  widgets: DashboardWidgetDefinition[];
  layout: DashboardLayoutConfig;
  isEditing: boolean;
  onChangeLayout: (next: DashboardLayoutConfig) => void;
}

export function SortableWidgetGrid({
  widgets,
  layout,
  isEditing,
  onChangeLayout,
}: SortableWidgetGridProps) {
  const itemRefs = React.useRef<Map<string, HTMLDivElement>>(new Map());
  const prevRectsRef = React.useRef<Map<string, DOMRect>>(new Map());
  const lastSwapRef = React.useRef<{ pair: string; at: number }>({ pair: '', at: 0 });
  const [draggingId, setDraggingId] = React.useState<DashboardWidgetId | null>(null);
  const [dragOverId, setDragOverId] = React.useState<DashboardWidgetId | null>(null);

  // Build ordered visible widget list
  const widgetMap = React.useMemo(() => {
    const map = new Map<DashboardWidgetId, DashboardWidgetDefinition>();
    for (const w of widgets) map.set(w.id, w);
    return map;
  }, [widgets]);

  const orderedVisibleWidgets = React.useMemo(() => {
    const hiddenSet = new Set(layout.hidden);
    const seen = new Set<DashboardWidgetId>();
    const result: DashboardWidgetDefinition[] = [];

    for (const id of layout.order) {
      if (seen.has(id) || hiddenSet.has(id)) continue;
      const def = widgetMap.get(id);
      if (def && def.visible) {
        seen.add(id);
        result.push(def);
      }
    }
    // Append any newly added widgets not yet in saved order
    for (const w of widgets) {
      if (!seen.has(w.id) && !hiddenSet.has(w.id) && w.visible) {
        seen.add(w.id);
        result.push(w);
      }
    }
    return result;
  }, [layout.order, layout.hidden, widgetMap, widgets]);

  // Capture current DOM rects right before any layout mutation (FLIP: First)
  const capturePositions = React.useCallback(() => {
    const nextMap = new Map<string, DOMRect>();
    itemRefs.current.forEach((el, id) => {
      nextMap.set(id, el.getBoundingClientRect());
    });
    prevRectsRef.current = nextMap;
  }, []);

  // Animate position deltas smoothly after React re-renders (FLIP: Last -> Invert -> Play)
  React.useLayoutEffect(() => {
    const prevRects = prevRectsRef.current;
    if (prevRects.size === 0) return;

    itemRefs.current.forEach((el, id) => {
      const prev = prevRects.get(id);
      if (!prev) return;
      const next = el.getBoundingClientRect();
      const dx = prev.left - next.left;
      const dy = prev.top - next.top;

      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;

      el.style.transition = 'none';
      el.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
      // Force browser reflow so the inverted transform commits before animating back
      void el.offsetWidth;

      el.style.transition = 'transform 340ms cubic-bezier(0.22, 1, 0.36, 1)';
      el.style.transform = 'translate3d(0, 0, 0)';

      const cleanup = () => {
        el.style.transition = '';
        el.style.transform = '';
      };
      el.addEventListener('transitionend', cleanup, { once: true });
    });

    prevRectsRef.current = new Map();
  }, [layout.order, layout.wide, layout.hidden]);

  const moveWidget = (fromId: DashboardWidgetId, toId: DashboardWidgetId) => {
    if (fromId === toId) return;
    const baseOrder = [...layout.order];
    for (const w of widgets) {
      if (!baseOrder.includes(w.id)) baseOrder.push(w.id);
    }
    const fromIdx = baseOrder.indexOf(fromId);
    const toIdx = baseOrder.indexOf(toId);
    if (fromIdx === -1 || toIdx === -1) return;

    capturePositions();
    baseOrder.splice(fromIdx, 1);
    baseOrder.splice(toIdx, 0, fromId);
    onChangeLayout({ ...layout, order: baseOrder });
  };

  const nudgeWidget = (id: DashboardWidgetId, delta: -1 | 1) => {
    const visibleIds = orderedVisibleWidgets.map((w) => w.id);
    const curVisibleIdx = visibleIds.indexOf(id);
    const targetVisibleIdx = curVisibleIdx + delta;
    if (curVisibleIdx === -1 || targetVisibleIdx < 0 || targetVisibleIdx >= visibleIds.length) {
      return;
    }
    moveWidget(id, visibleIds[targetVisibleIdx]);
  };

  const toggleHide = (id: DashboardWidgetId) => {
    capturePositions();
    const isHidden = layout.hidden.includes(id);
    onChangeLayout({
      ...layout,
      hidden: isHidden ? layout.hidden.filter((h) => h !== id) : [...layout.hidden, id],
    });
  };

  const toggleWide = (id: DashboardWidgetId) => {
    capturePositions();
    const isWide = layout.wide.includes(id);
    onChangeLayout({
      ...layout,
      wide: isWide ? layout.wide.filter((w) => w !== id) : [...layout.wide, id],
    });
  };

  const wideSet = React.useMemo(() => new Set(layout.wide), [layout.wide]);

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {orderedVisibleWidgets.map((widget, idx) => {
        const isDragging = draggingId === widget.id;
        const isDragOver = dragOverId === widget.id && draggingId !== widget.id;
        const isWide = wideSet.has(widget.id);
        const colSpanClass = isWide ? 'lg:col-span-12' : widget.defaultColSpanClass;

        return (
          <div
            key={widget.id}
            ref={(node) => {
              if (node) itemRefs.current.set(widget.id, node);
              else itemRefs.current.delete(widget.id);
            }}
            draggable={isEditing}
            onDragStart={(e) => {
              if (!isEditing) return;
              setDraggingId(widget.id);
              e.dataTransfer.effectAllowed = 'move';
              e.dataTransfer.setData('text/plain', widget.id);
            }}
            onDragOver={(e) => {
              if (!isEditing || !draggingId || draggingId === widget.id) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              setDragOverId(widget.id);

              // Throttle live swaps slightly so widgets slide smoothly without flickering
              const now = Date.now();
              const pairKey = `${draggingId}->${widget.id}`;
              if (lastSwapRef.current.pair !== pairKey || now - lastSwapRef.current.at > 260) {
                lastSwapRef.current = { pair: pairKey, at: now };
                moveWidget(draggingId, widget.id);
              }
            }}
            onDragLeave={() => {
              if (dragOverId === widget.id) setDragOverId(null);
            }}
            onDrop={(e) => {
              if (!isEditing) return;
              e.preventDefault();
              setDragOverId(null);
              setDraggingId(null);
            }}
            onDragEnd={() => {
              setDraggingId(null);
              setDragOverId(null);
            }}
            className={cn(
              colSpanClass,
              'relative will-change-transform',
              isEditing &&
                'rounded-2xl ring-2 ring-dashed ring-orange-300/80 bg-orange-50/20 p-1.5 transition-[box-shadow,opacity,background-color] duration-200',
              isDragging && 'z-20 scale-[0.985] opacity-65 ring-orange-500 shadow-xl shadow-orange-500/15',
              isDragOver && 'ring-orange-500 bg-orange-50/50',
            )}
          >
            {/* Edit Mode Control Handle Bar */}
            {isEditing ? (
              <div className="mb-2 flex items-center justify-between gap-2 rounded-xl bg-gradient-to-r from-orange-50 to-amber-50/80 px-3 py-1.5 border border-orange-200/70">
                <div className="flex min-w-0 items-center gap-2 cursor-grab active:cursor-grabbing">
                  <GripVertical className="h-4 w-4 shrink-0 text-orange-500" />
                  <span className="truncate text-[11px] font-bold text-slate-800">
                    {widget.label}
                  </span>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => nudgeWidget(widget.id, -1)}
                    disabled={idx === 0}
                    title="Pindah ke atas / kiri"
                    className="flex h-6 w-6 items-center justify-center rounded-lg bg-white text-slate-600 shadow-2xs ring-1 ring-slate-200/80 transition-colors hover:bg-orange-500 hover:text-white disabled:opacity-35 cursor-pointer"
                  >
                    <ArrowUp className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => nudgeWidget(widget.id, 1)}
                    disabled={idx === orderedVisibleWidgets.length - 1}
                    title="Pindah ke bawah / kanan"
                    className="flex h-6 w-6 items-center justify-center rounded-lg bg-white text-slate-600 shadow-2xs ring-1 ring-slate-200/80 transition-colors hover:bg-orange-500 hover:text-white disabled:opacity-35 cursor-pointer"
                  >
                    <ArrowDown className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleWide(widget.id)}
                    title={isWide ? 'Kembalikan lebar default' : 'Lebarkan penuh (1 baris)'}
                    className={cn(
                      'hidden h-6 w-6 items-center justify-center rounded-lg shadow-2xs ring-1 transition-colors lg:flex cursor-pointer',
                      isWide
                        ? 'bg-orange-500 text-white ring-orange-500'
                        : 'bg-white text-slate-600 ring-slate-200/80 hover:bg-orange-500 hover:text-white',
                    )}
                  >
                    {isWide ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleHide(widget.id)}
                    title="Sembunyikan widget ini"
                    className="flex h-6 w-6 items-center justify-center rounded-lg bg-white text-slate-500 shadow-2xs ring-1 ring-slate-200/80 transition-colors hover:bg-rose-500 hover:text-white cursor-pointer"
                  >
                    <EyeOff className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ) : null}

            {/* Widget Content */}
            <div className={cn('h-full', isEditing && 'pointer-events-none select-none')}>
              {widget.render()}
            </div>
          </div>
        );
      })}
    </div>
  );
}
