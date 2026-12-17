'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { ArrowUpRight, Loader2 } from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import { cn } from '@/lib/utils';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ReferenceLinkProps {
  referenceId?: string | null;
  referenceType?: string | null;
  /** Optional direct entity UUID if already known (skips lookup). */
  targetId?: string | null;
  /** Optional display label; defaults to referenceId. */
  label?: string;
  className?: string;
  showIcon?: boolean;
}

type ResolvedKind =
  | 'WORK_ORDER'
  | 'PURCHASE'
  | 'GRN'
  | 'OUTBOUND_SO'
  | 'STOCKTAKE'
  | 'INBOUND_MOVEMENT'
  | 'OUTBOUND_MOVEMENT'
  | 'INVOICE'
  | 'INVENTORY'
  | 'UNKNOWN';

function detectKind(referenceType?: string | null, referenceId?: string | null): ResolvedKind {
  const t = (referenceType ?? '').toUpperCase().trim();
  const id = (referenceId ?? '').toUpperCase().trim();

  if (t.includes('WORK_ORDER') || t === 'WO' || id.startsWith('WO-')) return 'WORK_ORDER';
  if (t.includes('GOODS_RECEIPT') || t === 'GRN' || id.startsWith('GRN-')) return 'GRN';
  if (t.includes('PURCHASE') || t === 'PO' || id.startsWith('PO-')) return 'PURCHASE';
  if (t.includes('SALES_ORDER') || t.includes('DELIVERY_ORDER') || id.startsWith('SO-') || id.startsWith('DO-')) {
    return 'OUTBOUND_SO';
  }
  if (t.includes('STOCKTAKE') || id.startsWith('ST-')) return 'STOCKTAKE';
  if (t.includes('INBOUND') || id.startsWith('INB-') || id.startsWith('RTN-')) return 'INBOUND_MOVEMENT';
  if (t.includes('OUTBOUND') || id.startsWith('OUT-') || id.startsWith('RTO-')) return 'OUTBOUND_MOVEMENT';
  if (t.includes('INVOICE') || id.startsWith('INV-')) return 'INVOICE';
  if (t.includes('TRANSFER') || t.includes('ADJUST')) return 'INVENTORY';
  return 'UNKNOWN';
}

/**
 * Universal clickable document reference link.
 * Automatically routes WO-*, PO-*, GRN-*, SO-*, DO-*, ST-*, INB-*, RTN-*, OUT-*, RTO-*, INV-*
 * directly to their dedicated detail page (or filtered module list).
 */
export function ReferenceLink({
  referenceId,
  referenceType,
  targetId,
  label,
  className,
  showIcon = true,
}: ReferenceLinkProps) {
  const router = useRouter();
  const [resolving, setResolving] = React.useState(false);

  const cleanRef = (referenceId ?? '').trim();
  const displayLabel = label ?? (cleanRef || '-');

  if (!cleanRef && !targetId) {
    return <span className={cn('text-slate-400', className)}>-</span>;
  }

  const kind = detectKind(referenceType, cleanRef);
  if (kind === 'UNKNOWN') {
    return <span className={cn('font-mono text-slate-700', className)}>{displayLabel}</span>;
  }

  const handleClick = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (resolving) return;

    const encoded = encodeURIComponent(cleanRef);

    // Direct UUID available or referenceId itself is a UUID
    const knownUuid = targetId || (UUID_REGEX.test(cleanRef) ? cleanRef : null);

    if (kind === 'WORK_ORDER') {
      if (knownUuid) {
        router.push(`/workshop/detail?id=${knownUuid}`);
        return;
      }
      setResolving(true);
      try {
        const res = await apiClient.getPaginated<{ id: string; woNumber: string }>('/work-orders', {
          page: 1,
          limit: 5,
          search: cleanRef,
        });
        const exact =
          res.data.find((w) => w.woNumber.toLowerCase() === cleanRef.toLowerCase()) ?? res.data[0];
        if (exact) {
          router.push(`/workshop/detail?id=${exact.id}`);
          return;
        }
      } catch {
        // fall through to filtered list
      } finally {
        setResolving(false);
      }
      router.push(`/workshop?search=${encoded}`);
      return;
    }

    if (kind === 'PURCHASE') {
      if (knownUuid) {
        router.push(`/purchasing/detail?id=${knownUuid}`);
        return;
      }
      setResolving(true);
      try {
        const res = await apiClient.getPaginated<{ id: string; poNumber: string }>('/purchases', {
          page: 1,
          limit: 5,
          search: cleanRef,
        });
        const exact =
          res.data.find((p) => p.poNumber.toLowerCase() === cleanRef.toLowerCase()) ?? res.data[0];
        if (exact) {
          router.push(`/purchasing/detail?id=${exact.id}`);
          return;
        }
      } catch {
        // fall through
      } finally {
        setResolving(false);
      }
      router.push(`/purchasing?search=${encoded}`);
      return;
    }

    if (kind === 'GRN') {
      if (knownUuid) {
        router.push(`/receiving/detail?id=${knownUuid}`);
        return;
      }
      setResolving(true);
      try {
        const res = await apiClient.getPaginated<{ id: string; grnNumber: string }>('/goods-receipts', {
          page: 1,
          limit: 5,
          search: cleanRef,
        });
        const exact =
          res.data.find((g) => g.grnNumber.toLowerCase() === cleanRef.toLowerCase()) ?? res.data[0];
        if (exact) {
          router.push(`/receiving/detail?id=${exact.id}`);
          return;
        }
      } catch {
        // fall through
      } finally {
        setResolving(false);
      }
      router.push(`/receiving?search=${encoded}`);
      return;
    }

    if (kind === 'OUTBOUND_SO') {
      router.push(`/outbound?search=${encoded}`);
      return;
    }
    if (kind === 'STOCKTAKE') {
      router.push(`/stocktake?search=${encoded}`);
      return;
    }
    if (kind === 'INBOUND_MOVEMENT') {
      router.push(`/inbound/list?search=${encoded}`);
      return;
    }
    if (kind === 'OUTBOUND_MOVEMENT') {
      router.push(`/outbound/list?search=${encoded}`);
      return;
    }
    if (kind === 'INVOICE') {
      router.push(`/finance/invoices?search=${encoded}`);
      return;
    }
    if (kind === 'INVENTORY') {
      router.push(`/inventory?search=${encoded}`);
    }
  };

  return (
    <button
      type="button"
      onClick={(e) => void handleClick(e)}
      className={cn(
        'inline-flex items-center gap-1 font-mono font-semibold text-orange-600 transition-colors hover:text-orange-700 hover:underline cursor-pointer text-left',
        className,
      )}
      title={`Buka referensi ${displayLabel}`}
    >
      <span>{displayLabel}</span>
      {resolving ? (
        <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
      ) : showIcon ? (
        <ArrowUpRight className="h-3 w-3 shrink-0 opacity-75" />
      ) : null}
    </button>
  );
}
