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
    for (const w of widgets) {
      if (!seen.has(w.id) && !hiddenSet.has(w.id) && w.visible) {
        seen.add(w.id);
        result.push(w);
      }
    }
    return result;
  }, [layout.order, layout.hidden, widgetMap, widgets]);

  const capturePositions = React.useCallback(() => {
    const nextMap = new Map<string, DOMRect>();
    itemRefs.current.forEach((el, id) => {
      nextMap.set(id, el.getBoundingClientRect());
    });
    prevRectsRef.current = nextMap;
  }, []);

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
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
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
                'rounded-lg border border-dashed border-slate-300 p-1.5 transition-opacity duration-150',
              isDragging && 'z-20 border-blue-600 opacity-60',
              isDragOver && 'border-blue-600',
            )}
          >
            {isEditing ? (
              <div className="mb-2 flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5">
                <div className="flex min-w-0 cursor-grab items-center gap-2 active:cursor-grabbing">
                  <GripVertical className="h-4 w-4 shrink-0 text-slate-400" />
                  <span className="truncate text-xs font-medium text-slate-700">
                    {widget.label}
                  </span>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => nudgeWidget(widget.id, -1)}
                    disabled={idx === 0}
                    title="Pindah ke atas"
                    aria-label="Pindah ke atas"
                    className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-35"
                  >
                    <ArrowUp className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => nudgeWidget(widget.id, 1)}
                    disabled={idx === orderedVisibleWidgets.length - 1}
                    title="Pindah ke bawah"
                    aria-label="Pindah ke bawah"
                    className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-35"
                  >
                    <ArrowDown className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleWide(widget.id)}
                    title={isWide ? 'Lebar standar' : 'Lebar penuh'}
                    aria-label={isWide ? 'Lebar standar' : 'Lebar penuh'}
                    className={cn(
                      'hidden h-6 w-6 cursor-pointer items-center justify-center rounded-md border transition-colors lg:flex',
                      isWide
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900',
                    )}
                  >
                    {isWide ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleHide(widget.id)}
                    title="Sembunyikan"
                    aria-label="Sembunyikan"
                    className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-rose-600"
                  >
                    <EyeOff className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ) : null}

            <div className={cn('h-full', isEditing && 'pointer-events-none select-none')}>
              {widget.render()}
            </div>
          </div>
        );
      })}
    </div>
  );
}
