'use client';

import * as React from 'react';
import QRCode from 'qrcode';
import { Printer, QrCode, ScanBarcode } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

// Standard Code-128B encoding patterns (11 modules per symbol, stop symbol has 13)
const CODE128_PATTERNS: string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];

function encodeCode128B(text: string): { bars: Array<{ x: number; w: number }>; totalWidth: number } {
  const sanitized = text.replace(/[^\x20-\x7E]/g, '') || 'WMS';
  const codes: number[] = [104]; // Start Code B
  let checksum = 104;

  for (let i = 0; i < sanitized.length; i++) {
    const val = sanitized.charCodeAt(i) - 32;
    codes.push(val);
    checksum += val * (i + 1);
  }
  codes.push(checksum % 103);
  codes.push(106); // Stop

  const bars: Array<{ x: number; w: number }> = [];
  let cursor = 24; // ISO/IEC 15417 quiet zone (>= 10x narrow bar width)
  for (const code of codes) {
    const pattern = CODE128_PATTERNS[code] ?? CODE128_PATTERNS[0];
    for (let i = 0; i < pattern.length; i++) {
      const width = Number(pattern[i]) * 2;
      if (i % 2 === 0) {
        bars.push({ x: cursor, w: width });
      }
      cursor += width;
    }
  }
  return { bars, totalWidth: cursor + 24 };
}

export interface BarcodeLabelDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  code: string;
  title: string;
  subtitle?: string;
  defaultFormat?: 'barcode' | 'qr';
}

export function BarcodeLabelDialog({
  open,
  onOpenChange,
  code,
  title,
  subtitle,
  defaultFormat = 'barcode',
}: BarcodeLabelDialogProps) {
  const svgRef = React.useRef<SVGSVGElement>(null);
  const [format, setFormat] = React.useState<'barcode' | 'qr'>(defaultFormat);
  const [qrDataUrl, setQrDataUrl] = React.useState<string>('');

  React.useEffect(() => {
    if (open) {
      setFormat(defaultFormat);
    }
  }, [open, defaultFormat]);

  React.useEffect(() => {
    if (!open || !code) return;
    let cancelled = false;
    QRCode.toDataURL(code, { width: 220, margin: 1 })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [open, code]);

  const { bars, totalWidth } = React.useMemo(() => encodeCode128B(code), [code]);

  const handlePrint = () => {
    const visualHtml =
      format === 'qr'
        ? `<img src="${qrDataUrl}" alt="QR ${code}" style="width:150px;height:150px;margin:6px auto;display:block;" />`
        : (svgRef.current?.outerHTML ?? '');

    const printWin = window.open('', '_blank', 'width=480,height=380');
    if (!printWin) return;
    printWin.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Label ${format === 'qr' ? 'QR Code' : 'Barcode'} - ${code}</title>
          <style>
            @page { size: auto; margin: 6mm; }
            body { font-family: Arial, sans-serif; margin: 0; padding: 12px; display: flex; justify-content: center; }
            .label { border: 1px solid #18181b; padding: 12px 16px; width: 320px; text-align: center; }
            .title { font-size: 13px; font-weight: 700; margin: 0 0 2px; color: #09090b; }
            .sub { font-size: 11px; color: #3f3f46; margin: 0 0 8px; }
            .code { font-size: 13px; font-weight: 700; letter-spacing: 0.06em; margin-top: 6px; }
            svg { width: 100%; height: 64px; }
          </style>
        </head>
        <body>
          <div class="label">
            <p class="title">${title}</p>
            ${subtitle ? `<p class="sub">${subtitle}</p>` : ''}
            ${visualHtml}
            <div class="code">${code}</div>
          </div>
          <script>window.onload = function() { window.print(); window.close(); };</script>
        </body>
      </html>
    `);
    printWin.document.close();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Generate & Cetak Label (QR Code / Code-128)"
      description="Pilih format QR Code atau Barcode Code-128, lalu cetak melalui printer browser."
    >
      <div className="space-y-4">
        <div className="inline-flex rounded-md border border-zinc-300 bg-zinc-100 p-0.5">
          <button
            type="button"
            onClick={() => setFormat('qr')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
              format === 'qr' ? 'bg-white text-zinc-950 shadow-xs' : 'text-zinc-600 hover:text-zinc-950',
            )}
          >
            <QrCode className="h-3.5 w-3.5" />
            QR Code
          </button>
          <button
            type="button"
            onClick={() => setFormat('barcode')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
              format === 'barcode' ? 'bg-white text-zinc-950 shadow-xs' : 'text-zinc-600 hover:text-zinc-950',
            )}
          >
            <ScanBarcode className="h-3.5 w-3.5" />
            Code-128 Barcode
          </button>
        </div>

        <div className="rounded-md border border-zinc-300 bg-white p-5 text-center">
          <p className="text-sm font-bold text-zinc-950">{title}</p>
          {subtitle ? <p className="mt-0.5 text-xs text-zinc-600">{subtitle}</p> : null}
          <div className="my-3 flex justify-center">
            {format === 'qr' ? (
              qrDataUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={qrDataUrl} alt={`QR ${code}`} className="h-40 w-40 rounded border border-zinc-200 p-1" />
              ) : (
                <div className="flex h-40 w-40 items-center justify-center rounded border border-zinc-200 text-xs text-zinc-500">
                  Generating QR...
                </div>
              )
            ) : (
              <svg
                ref={svgRef}
                viewBox={`0 0 ${totalWidth} 72`}
                className="h-16 w-full max-w-xs"
                role="img"
                aria-label={`Barcode ${code}`}
              >
                <rect x="0" y="0" width={totalWidth} height="72" fill="#ffffff" />
                {bars.map((bar, idx) => (
                  <rect key={idx} x={bar.x} y="4" width={bar.w} height="64" fill="#09090b" />
                ))}
              </svg>
            )}
          </div>
          <p className="font-mono text-sm font-bold tracking-wider text-zinc-950">{code}</p>
        </div>

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Tutup
          </Button>
          <Button onClick={handlePrint}>
            <Printer className="h-4 w-4" />
            Cetak {format === 'qr' ? 'QR Code' : 'Barcode'}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
