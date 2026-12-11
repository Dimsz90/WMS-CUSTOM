'use client';

import * as React from 'react';
import { useMutation } from '@tanstack/react-query';
import { Download, Loader2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { apiClient, ApiError } from '@/lib/api-client';

const TEMPLATES: Record<'items' | 'vendors' | 'customers', string> = {
  items: 'sku,name,barcode,categoryCode,uomCode,itemType,trackingMode,minStock\nSP-NEW-001,Busi Iridium OEM,,SPAREPART,PCS,SPAREPART,NONE,20',
  vendors: 'code,name,phone,email,address,isImport\nVND-LOC-99,PT Suku Cadang Sejahtera,021-5551234,sales@scs.co.id,Jakarta,false',
  customers: 'code,name,phone,email,address\nCST-WALK-01,Bengkel Harapan Baru,08123456789,hb@mail.com,Bekasi',
};

interface ImportResult {
  totalRows: number;
  imported: number;
  failed: number;
  errors: Array<{ row: number; message: string }>;
}

export default function MasterImportPage() {
  const [entity, setEntity] = React.useState<'items' | 'vendors' | 'customers'>('items');
  const [csvText, setCsvText] = React.useState(TEMPLATES.items);
  const [result, setResult] = React.useState<ImportResult | null>(null);

  const importMutation = useMutation({
    mutationFn: () => apiClient.post<ImportResult>(`/import/${entity}`, { csv: csvText }),
    onSuccess: (res) => {
      setResult(res);
      toast.success(`Import selesai: ${res.imported} berhasil, ${res.failed} gagal.`);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal menjalankan import CSV.'),
  });

  const downloadTemplate = () => {
    const blob = new Blob([TEMPLATES[entity]], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `template-${entity}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-zinc-950">Import Data Master (CSV)</h1>
          <p className="text-xs text-zinc-600">
            Unggah file CSV atau tempel data langsung untuk import massal Master Item, Vendor, dan Customer dengan validasi per baris.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={downloadTemplate}>
          <Download className="h-3.5 w-3.5" />
          Download Template CSV
        </Button>
      </div>

      <div className="rounded-md border border-zinc-300 bg-white p-4 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label>Target Data Master</Label>
            <Select
              value={entity}
              onChange={(e) => {
                const next = e.target.value as 'items' | 'vendors' | 'customers';
                setEntity(next);
                setCsvText(TEMPLATES[next]);
                setResult(null);
              }}
            >
              <option value="items">Master Items / SKU</option>
              <option value="vendors">Master Vendors</option>
              <option value="customers">Master Customers</option>
            </Select>
          </div>
          <div>
            <Label>Pilih File CSV (Opsional)</Label>
            <input
              type="file"
              accept=".csv,text/csv"
              className="block w-full rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-xs text-zinc-900"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (file) {
                  const text = await file.text();
                  setCsvText(text);
                }
              }}
            />
          </div>
        </div>

        <div>
          <Label>Preview / Isi CSV</Label>
          <Textarea
            rows={8}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            className="font-mono text-xs"
          />
        </div>

        <div className="flex justify-end">
          <Button onClick={() => importMutation.mutate()} disabled={importMutation.isPending}>
            {importMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            Jalankan Import
          </Button>
        </div>

        {result ? (
          <div className="rounded-md border border-zinc-200 bg-zinc-50 p-3 text-xs space-y-2">
            <p className="font-bold text-zinc-950">
              Hasil Import: {result.imported} berhasil / {result.failed} gagal (dari {result.totalRows} baris)
            </p>
            {result.errors.length > 0 ? (
              <div className="space-y-1 text-red-700">
                {result.errors.map((e, i) => (
                  <p key={i}>
                    • Baris {e.row}: {e.message}
                  </p>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
