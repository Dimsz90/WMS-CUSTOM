'use client';

import * as React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Boxes, Loader2, Snowflake } from 'lucide-react';
import { BarcodeScanInput } from '@/components/shared/barcode-scanner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { useAuth } from '@/hooks/use-auth';
import { apiClient } from '@/lib/api-client';
import { formatNumberID } from '@/lib/utils';

interface QuickBalanceRow {
  id: string;
  batchNo: string;
  vinNo: string;
  qtyOnHand: string | number;
  qtyReserved: string | number;
  item: {
    sku: string;
    name: string;
    trackingMode: string;
    uom: { code: string };
  };
  bin: {
    code: string;
    isFrozen: boolean;
    warehouse: { code: string; name: string };
  };
}

export interface QuickScanModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function QuickScanModal({ open, onOpenChange }: QuickScanModalProps) {
  const { hasPermission } = useAuth();
  const canReadInventory = hasPermission('inventory:read');
  const [scannedCode, setScannedCode] = React.useState('');
  const [recentCodes, setRecentCodes] = React.useState<string[]>([]);

  React.useEffect(() => {
    if (!open) {
      setScannedCode('');
      setRecentCodes([]);
    }
  }, [open]);

  const lookupQuery = useQuery({
    queryKey: ['quick-scan-lookup', scannedCode],
    queryFn: () =>
      apiClient.getPaginated<QuickBalanceRow>('/inventory/balances', {
        page: 1,
        limit: 10,
        search: scannedCode,
      }),
    enabled: open && canReadInventory && scannedCode.length > 0,
  });

  const rows = lookupQuery.data?.data ?? [];
  const scanStatusText = React.useMemo(() => {
    if (!scannedCode) return null;
    if (lookupQuery.isFetching) return `Mencari ${scannedCode}...`;
    if (rows.length === 0) return `Tidak ditemukan: ${scannedCode}`;
    const totalAvail = rows.reduce(
      (sum, r) => sum + Math.max(0, Number(r.qtyOnHand) - Number(r.qtyReserved)),
      0,
    );
    return `${rows[0].item.sku} · Tersedia: ${formatNumberID(totalAvail)} ${rows[0].item.uom.code} (${rows.length} bin)`;
  }, [scannedCode, lookupQuery.isFetching, rows]);

  const handleScan = (rawCode: string) => {
    const code = rawCode.trim();
    if (!code) return;
    setScannedCode(code);
    setRecentCodes((prev) => [code, ...prev.filter((c) => c.toLowerCase() !== code.toLowerCase())].slice(0, 6));
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Quick Scan — Cek Stok, VIN & Lokasi Bin"
      description="Scan barcode SKU, nomor VIN, nomor Batch, atau kode Bin via USB scanner atau kamera."
      maxWidthClassName="max-w-2xl"
    >
      <div className="space-y-4">
        <BarcodeScanInput
          autoFocus
          continuous
          allowSoftKeyboardToggle
          scanStatusText={scanStatusText}
          onScan={handleScan}
          placeholder="Pindai barcode scanner USB atau ketik SKU / VIN / Bin lalu tekan Enter..."
        />

        {recentCodes.length > 1 ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium text-slate-500">Riwayat scan:</span>
            {recentCodes.map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setScannedCode(code)}
                className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold transition-colors cursor-pointer ${
                  scannedCode === code
                    ? 'bg-blue-600 text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-blue-50 hover:text-blue-700'
                }`}
              >
                {code}
              </button>
            ))}
          </div>
        ) : null}

        {!scannedCode ? (
          <div className="rounded-md border border-dashed border-zinc-300 bg-zinc-50 p-6 text-center text-xs text-zinc-600">
            Menunggu hasil scan. Contoh kode yang bisa dicoba: <span className="font-mono font-semibold">SP-FLT-001</span>,{' '}
            <span className="font-mono font-semibold">MHRMTIEV126000001</span>, atau{' '}
            <span className="font-mono font-semibold">MAIN-A1</span>.
          </div>
        ) : lookupQuery.isLoading ? (
          <div className="flex items-center justify-center gap-2 py-8 text-xs text-zinc-600">
            <Loader2 className="h-4 w-4 animate-spin" />
            Mencari data untuk <span className="font-mono font-semibold">{scannedCode}</span>...
          </div>
        ) : (lookupQuery.data?.data ?? []).length === 0 ? (
          <div className="rounded-md border border-amber-200 bg-amber-50 p-4 text-center text-xs text-amber-900">
            Tidak ditemukan saldo stok yang cocok dengan kode{' '}
            <span className="font-mono font-bold">{scannedCode}</span>.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-md border border-zinc-200">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] font-bold uppercase text-zinc-700">
                <tr>
                  <th className="px-3 py-2">SKU &amp; Nama Item</th>
                  <th className="px-3 py-2">Gudang / Bin</th>
                  <th className="px-3 py-2">Batch / VIN</th>
                  <th className="px-3 py-2 text-right">On Hand</th>
                  <th className="px-3 py-2 text-right">Tersedia</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200">
                {(lookupQuery.data?.data ?? []).map((row) => {
                  const onHand = Number(row.qtyOnHand);
                  const reserved = Number(row.qtyReserved);
                  const available = onHand - reserved;
                  return (
                    <tr key={row.id}>
                      <td className="px-3 py-2">
                        <p className="font-mono font-bold text-zinc-950">{row.item.sku}</p>
                        <p className="text-[11px] text-zinc-600">{row.item.name}</p>
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-semibold text-zinc-900">
                            {row.bin.warehouse.code}/{row.bin.code}
                          </span>
                          {row.bin.isFrozen ? (
                            <Badge variant="warning">
                              <Snowflake className="mr-0.5 h-3 w-3" />
                              Frozen
                            </Badge>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px] text-zinc-700">
                        {row.vinNo ? `VIN: ${row.vinNo}` : row.batchNo ? `Batch: ${row.batchNo}` : '-'}
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-semibold">
                        {formatNumberID(onHand)} {row.item.uom.code}
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-bold text-emerald-700">
                        {formatNumberID(available)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex items-center justify-between pt-1">
          <Link href="/inventory" onClick={() => onOpenChange(false)}>
            <Button variant="outline" size="sm">
              <Boxes className="h-3.5 w-3.5" />
              Buka Halaman Saldo Stok
            </Button>
          </Link>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Tutup
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
