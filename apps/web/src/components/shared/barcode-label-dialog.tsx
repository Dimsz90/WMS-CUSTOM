'use client';

import * as React from 'react';
import QRCode from 'qrcode';
import { Layers, Loader2, Printer, QrCode, ScanBarcode, Trash2 } from 'lucide-react';
import { AsyncSearchableSelect } from '@/components/ui/async-searchable-select';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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

export type LabelFormat = 'qr' | 'barcode';
export type LabelPaperSize = 'thermal_50x30' | 'thermal_100x50' | 'label_103' | 'a4_grid';

export interface BatchLabelItem {
  code: string;
  title: string;
  subtitle?: string;
  copies: number;
}

const PAPER_SIZE_META: Record<LabelPaperSize, { label: string; hint: string }> = {
  thermal_50x30: { label: 'Thermal 50×30 mm', hint: 'Stiker kecil kotak sparepart' },
  thermal_100x50: { label: 'Thermal 100×50 mm', hint: 'Stiker dus / rak bin / unit' },
  label_103: { label: 'Label No. 103', hint: '64×32 mm · 3×4 (12/lembar)' },
  a4_grid: { label: 'A4 Grid (3 Kolom)', hint: 'Printer kantor + kertas stiker A4' },
};

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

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

function buildCode128SvgMarkup(code: string): string {
  const { bars, totalWidth } = encodeCode128B(code);
  const rects = bars
    .map((b) => `<rect x="${b.x}" y="4" width="${b.w}" height="64" fill="#09090b" />`)
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalWidth} 72" preserveAspectRatio="none"><rect x="0" y="0" width="${totalWidth}" height="72" fill="#ffffff" />${rects}</svg>`;
}

/**
 * Print 1 or many labels across Thermal 50x30mm, Thermal 100x50mm, or A4 3-column grid.
 */
export async function printBatchLabels(
  items: BatchLabelItem[],
  options: {
    format: LabelFormat;
    paperSize: LabelPaperSize;
    showSequence?: boolean;
    /** Khusus Label No. 103: mulai cetak dari posisi stiker ke-N (1..12) untuk memanfaatkan lembar sisa */
    startPosition?: number;
    /** Kalibrasi geser (mm) khusus Label No. 103 */
    offsetTopMm?: number;
    offsetLeftMm?: number;
  },
): Promise<void> {
  const validItems = items.filter((it) => it.code.trim() && it.copies > 0);
  if (validItems.length === 0) return;

  // Pre-generate QR data URLs per unique code
  const qrMap = new Map<string, string>();
  if (options.format === 'qr') {
    const uniqueCodes = Array.from(new Set(validItems.map((it) => it.code)));
    await Promise.all(
      uniqueCodes.map(async (code) => {
        try {
          const url = await QRCode.toDataURL(code, { width: 240, margin: 1 });
          qrMap.set(code, url);
        } catch {
          qrMap.set(code, '');
        }
      }),
    );
  }

  const stickerHtmlList: string[] = [];
  if (options.paperSize === 'label_103' && options.startPosition && options.startPosition > 1) {
    const skipCount = Math.min(11, Math.max(0, Math.floor(options.startPosition) - 1));
    for (let s = 0; s < skipCount; s++) {
      stickerHtmlList.push('<div class="sticker sticker-empty"></div>');
    }
  }
  for (const item of validItems) {
    const count = Math.min(200, Math.max(1, Math.floor(item.copies)));
    const qrSrc = qrMap.get(item.code) ?? '';
    const barcodeSvg = options.format === 'barcode' ? buildCode128SvgMarkup(item.code) : '';

    for (let i = 1; i <= count; i++) {
      const seqBadge =
        options.showSequence && count > 1
          ? `<span class="seq">${i}/${count}</span>`
          : '';

      if (
        (options.paperSize === 'thermal_50x30' || options.paperSize === 'label_103') &&
        options.format === 'qr'
      ) {
        // Horizontal compact layout tailored for 50x30mm and Label No. 103 (64x32mm) stickers
        stickerHtmlList.push(`
          <div class="sticker sticker-50x30-qr">
            <img class="qr-sm" src="${qrSrc}" alt="QR ${escapeHtml(item.code)}" />
            <div class="meta-sm">
              <div class="code-sm">${escapeHtml(item.code)} ${seqBadge}</div>
              <div class="title-sm">${escapeHtml(item.title)}</div>
              ${item.subtitle ? `<div class="sub-sm">${escapeHtml(item.subtitle)}</div>` : ''}
            </div>
          </div>
        `);
      } else {
        const visualHtml =
          options.format === 'qr'
            ? `<img class="qr-img" src="${qrSrc}" alt="QR ${escapeHtml(item.code)}" />`
            : `<div class="bc-wrap">${barcodeSvg}</div>`;

        stickerHtmlList.push(`
          <div class="sticker">
            <div class="top-row">
              <span class="title">${escapeHtml(item.title)}</span>
              ${seqBadge}
            </div>
            ${item.subtitle ? `<div class="sub">${escapeHtml(item.subtitle)}</div>` : ''}
            ${visualHtml}
            <div class="code">${escapeHtml(item.code)}</div>
          </div>
        `);
      }
    }
  }

  const padTop103 = Math.max(0, 8 + (options.offsetTopMm ?? 0));
  const padLeft103 = Math.max(0, 5 + (options.offsetLeftMm ?? 0));

  const cssByPaper: Record<LabelPaperSize, string> = {
    thermal_50x30: `
      @page { size: 50mm 30mm; margin: 0; }
      body { margin: 0; padding: 0; font-family: Arial, sans-serif; }
      .sheet { display: block; }
      .sticker {
        width: 50mm; height: 30mm; box-sizing: border-box;
        padding: 2mm 2.5mm; overflow: hidden;
        page-break-after: always; break-after: page;
        display: flex; flex-direction: column; justify-content: center; text-align: center;
      }
      .sticker:last-child { page-break-after: auto; break-after: auto; }
      .sticker-50x30-qr {
        flex-direction: row; align-items: center; text-align: left; gap: 2mm;
      }
      .qr-sm { width: 22mm; height: 22mm; flex-shrink: 0; }
      .meta-sm { min-width: 0; flex: 1; overflow: hidden; }
      .code-sm { font-size: 8.5pt; font-weight: 800; color: #09090b; line-height: 1.15; word-break: break-all; }
      .title-sm { font-size: 7pt; font-weight: 700; color: #18181b; margin-top: 1mm; line-height: 1.2; max-height: 7.5mm; overflow: hidden; }
      .sub-sm { font-size: 6pt; color: #52525b; margin-top: 0.8mm; line-height: 1.15; max-height: 5mm; overflow: hidden; }
      .top-row { display: flex; justify-content: space-between; align-items: center; gap: 2px; }
      .title { font-size: 7pt; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; flex: 1; }
      .sub { font-size: 6pt; color: #52525b; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-bottom: 1mm; }
      .bc-wrap svg { width: 100%; height: 11mm; display: block; }
      .code { font-size: 8pt; font-weight: 800; letter-spacing: 0.05em; margin-top: 0.8mm; }
      .seq { font-size: 6.5pt; font-weight: 700; border: 0.5px solid #09090b; padding: 0 2px; border-radius: 2px; }
    `,
    thermal_100x50: `
      @page { size: 100mm 50mm; margin: 0; }
      body { margin: 0; padding: 0; font-family: Arial, sans-serif; }
      .sheet { display: block; }
      .sticker {
        width: 100mm; height: 50mm; box-sizing: border-box;
        padding: 3.5mm 5mm; overflow: hidden;
        page-break-after: always; break-after: page;
        display: flex; flex-direction: column; justify-content: center; text-align: center;
      }
      .sticker:last-child { page-break-after: auto; break-after: auto; }
      .top-row { display: flex; justify-content: center; align-items: center; gap: 6px; }
      .title { font-size: 11pt; font-weight: 800; color: #09090b; line-height: 1.2; }
      .sub { font-size: 8.5pt; color: #3f3f46; margin: 1mm 0 2mm; }
      .qr-img { width: 26mm; height: 26mm; margin: 0 auto; display: block; }
      .bc-wrap svg { width: 100%; height: 18mm; display: block; margin: 1mm 0; }
      .code { font-size: 11pt; font-weight: 800; letter-spacing: 0.07em; margin-top: 1.5mm; }
      .seq { font-size: 8pt; font-weight: 700; border: 1px solid #09090b; padding: 1px 4px; border-radius: 3px; }
    `,
    label_103: `
      /* Kertas Stiker Adhesive Labels No. 103 pada tray A4 Portrait (anti auto-rotate 90°):
         Stiker 64mm x 32mm (3x4 = 12/lembar), margin kiri 5mm, kanan 8mm, atas 8mm, bawah 6mm, gap 3mm.
         Masukkan kertas No. 103 melebar kiri-kanan (~210mm, sama lebar A4 Portrait), sisi atas masuk duluan. */
      @page { size: A4 portrait; margin: 0; }
      body { margin: 0; padding: 0; font-family: Arial, sans-serif; color: #09090b; }
      .sheet {
        display: grid;
        grid-template-columns: repeat(3, 64mm);
        grid-auto-rows: 32mm;
        column-gap: 3mm;
        row-gap: 3mm;
        padding: ${padTop103}mm 7mm 6mm ${padLeft103}mm;
        width: 210mm;
        box-sizing: border-box;
      }
      .sticker {
        width: 64mm;
        height: 32mm;
        box-sizing: border-box;
        padding: 2mm 3mm;
        overflow: hidden;
        break-inside: avoid;
        page-break-inside: avoid;
        display: flex;
        flex-direction: column;
        justify-content: center;
        text-align: center;
      }
      .sticker-empty { visibility: hidden; }
      .sticker:nth-child(12n) { page-break-after: always; break-after: page; }
      .sticker:last-child { page-break-after: auto; break-after: auto; }
      .sticker-50x30-qr {
        flex-direction: row;
        align-items: center;
        text-align: left;
        gap: 2.5mm;
      }
      .qr-sm { width: 24mm; height: 24mm; flex-shrink: 0; }
      .meta-sm { min-width: 0; flex: 1; overflow: hidden; }
      .code-sm { font-size: 9pt; font-weight: 800; color: #09090b; line-height: 1.15; word-break: break-all; }
      .title-sm { font-size: 7.5pt; font-weight: 700; color: #18181b; margin-top: 1mm; line-height: 1.2; max-height: 8.5mm; overflow: hidden; }
      .sub-sm { font-size: 6.5pt; color: #52525b; margin-top: 0.8mm; line-height: 1.15; max-height: 5.5mm; overflow: hidden; }
      .top-row { display: flex; justify-content: space-between; align-items: center; gap: 3px; }
      .title { font-size: 7.5pt; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; flex: 1; }
      .sub { font-size: 6.5pt; color: #52525b; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-bottom: 1mm; }
      .bc-wrap svg { width: 100%; height: 13mm; display: block; }
      .code { font-size: 8.5pt; font-weight: 800; letter-spacing: 0.05em; margin-top: 1mm; }
      .seq { font-size: 6.5pt; font-weight: 700; border: 0.5px solid #09090b; padding: 0 2px; border-radius: 2px; }
    `,
    a4_grid: `
      @page { size: A4; margin: 8mm; }
      body { margin: 0; padding: 0; font-family: Arial, sans-serif; color: #09090b; }
      .sheet {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 4mm;
      }
      .sticker {
        border: 1px dashed #94a3b8;
        border-radius: 4px;
        padding: 3.5mm 3mm;
        text-align: center;
        break-inside: avoid;
        page-break-inside: avoid;
        display: flex; flex-direction: column; justify-content: center;
      }
      .top-row { display: flex; justify-content: center; align-items: center; gap: 4px; }
      .title { font-size: 9pt; font-weight: 700; line-height: 1.2; }
      .sub { font-size: 7.5pt; color: #475569; margin: 1mm 0 2mm; }
      .qr-img { width: 28mm; height: 28mm; margin: 1mm auto; display: block; }
      .bc-wrap svg { width: 100%; height: 15mm; display: block; margin: 1mm 0; }
      .code { font-size: 9.5pt; font-weight: 800; letter-spacing: 0.05em; margin-top: 1.5mm; }
      .seq { font-size: 7.5pt; font-weight: 700; border: 1px solid #334155; padding: 0 3px; border-radius: 2px; }
    `,
  };

  const printWin = window.open('', '_blank', 'width=760,height=640');
  if (!printWin) return;
  printWin.document.write(`
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>Cetak Label (${stickerHtmlList.length} stiker) — WMS MTI</title>
        <style>${cssByPaper[options.paperSize]}</style>
      </head>
      <body>
        <div class="sheet">${stickerHtmlList.join('')}</div>
        <script>window.onload = function() { setTimeout(function() { window.print(); window.close(); }, 180); };</script>
      </body>
    </html>
  `);
  printWin.document.close();
}

export interface BarcodeLabelDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  code: string;
  title: string;
  subtitle?: string;
  defaultFormat?: LabelFormat;
  defaultCopies?: number;
}

export function BarcodeLabelDialog({
  open,
  onOpenChange,
  code,
  title,
  subtitle,
  defaultFormat = 'qr',
  defaultCopies = 1,
}: BarcodeLabelDialogProps) {
  const [format, setFormat] = React.useState<LabelFormat>(defaultFormat);
  const [paperSize, setPaperSize] = React.useState<LabelPaperSize>('thermal_50x30');
  const [startPosition, setStartPosition] = React.useState<number>(1);
  const [offsetTopMm, setOffsetTopMm] = React.useState<number>(0);
  const [offsetLeftMm, setOffsetLeftMm] = React.useState<number>(0);

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const saved = window.localStorage.getItem('wms_label_103_offset');
      if (saved) {
        const parsed = JSON.parse(saved) as { top?: number; left?: number };
        if (typeof parsed.top === 'number') setOffsetTopMm(parsed.top);
        if (typeof parsed.left === 'number') setOffsetLeftMm(parsed.left);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const updateOffset103 = (nextTop: number, nextLeft: number) => {
    setOffsetTopMm(nextTop);
    setOffsetLeftMm(nextLeft);
    try {
      window.localStorage.setItem(
        'wms_label_103_offset',
        JSON.stringify({ top: nextTop, left: nextLeft }),
      );
    } catch {
      // ignore
    }
  };
  const [copies, setCopies] = React.useState<number>(defaultCopies);
  const [customSubtitle, setCustomSubtitle] = React.useState<string>(subtitle ?? '');
  const [showSequence, setShowSequence] = React.useState<boolean>(false);
  const [qrDataUrl, setQrDataUrl] = React.useState<string>('');
  const [printing, setPrinting] = React.useState<boolean>(false);

  React.useEffect(() => {
    if (open) {
      setFormat(defaultFormat);
      setCopies(Math.max(1, defaultCopies));
      setCustomSubtitle(subtitle ?? '');
      setShowSequence(defaultCopies > 1);
    }
  }, [open, defaultFormat, defaultCopies, subtitle]);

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

  const handlePrint = async () => {
    setPrinting(true);
    try {
      await printBatchLabels(
        [
          {
            code,
            title,
            subtitle: customSubtitle.trim() || undefined,
            copies: Math.min(200, Math.max(1, Math.floor(copies || 1))),
          },
        ],
        {
          format,
          paperSize,
          showSequence,
          startPosition: paperSize === 'label_103' ? startPosition : 1,
          offsetTopMm: paperSize === 'label_103' ? offsetTopMm : 0,
          offsetLeftMm: paperSize === 'label_103' ? offsetLeftMm : 0,
        },
      );
    } finally {
      setPrinting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Cetak Label"
      maxWidthClassName="max-w-lg"
    >
      <div className="space-y-4">
        {/* Format & Paper Size Controls */}
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label className="text-xs text-slate-500">Format</Label>
            <div className="mt-1 grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setFormat('qr')}
                className={cn(
                  'inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-colors cursor-pointer',
                  format === 'qr'
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900',
                )}
              >
                <QrCode className="h-3.5 w-3.5" />
                QR Code
              </button>
              <button
                type="button"
                onClick={() => setFormat('barcode')}
                className={cn(
                  'inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-colors cursor-pointer',
                  format === 'barcode'
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900',
                )}
              >
                <ScanBarcode className="h-3.5 w-3.5" />
                Code-128
              </button>
            </div>
          </div>

          <div>
            <Label className="text-xs text-slate-500">Jumlah Stiker</Label>
            <div className="mt-1 flex items-center gap-1.5">
              <Input
                type="number"
                noFormat
                min={1}
                max={200}
                value={copies}
                onChange={(e) => {
                  const v = Math.min(200, Math.max(1, Number(e.target.value) || 1));
                  setCopies(v);
                }}
                className="h-9 w-20 text-center font-mono text-xs font-semibold"
              />
              <div className="flex flex-1 gap-1">
                {[1, 5, 10, 20].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setCopies(n)}
                    className={cn(
                      'flex-1 rounded-md border py-1.5 font-mono text-xs font-medium transition-colors cursor-pointer',
                      copies === n
                        ? 'border-blue-600 bg-blue-50 text-blue-700'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50',
                    )}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
          </div>
          {paperSize === 'label_103' ? (
            <div className="mt-2 grid grid-cols-3 gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
              <div>
                <span className="block text-[11px] text-slate-500">Slot awal (1–12)</span>
                <Input
                  type="number"
                  min={1}
                  max={12}
                  value={startPosition}
                  onChange={(e) => setStartPosition(Math.min(12, Math.max(1, Number(e.target.value) || 1)))}
                  className="mt-1 h-7 font-mono text-xs"
                />
              </div>
              <div>
                <span className="block text-[11px] text-slate-500">Geser atas (mm)</span>
                <Input
                  type="number"
                  step="0.5"
                  min={-8}
                  max={15}
                  value={offsetTopMm}
                  onChange={(e) => updateOffset103(Number(e.target.value) || 0, offsetLeftMm)}
                  className="mt-1 h-7 font-mono text-xs"
                />
              </div>
              <div>
                <span className="block text-[11px] text-slate-500">Geser kiri (mm)</span>
                <Input
                  type="number"
                  step="0.5"
                  min={-5}
                  max={15}
                  value={offsetLeftMm}
                  onChange={(e) => updateOffset103(offsetTopMm, Number(e.target.value) || 0)}
                  className="mt-1 h-7 font-mono text-xs"
                />
              </div>
            </div>
          ) : null}
        </div>

        {/* Paper Size Presets */}
        <div>
          <Label className="text-xs text-slate-500">Ukuran Kertas</Label>
          <div className="mt-1 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(Object.keys(PAPER_SIZE_META) as LabelPaperSize[]).map((key) => {
              const meta = PAPER_SIZE_META[key];
              const active = paperSize === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setPaperSize(key)}
                  className={cn(
                    'rounded-lg border p-2 text-left transition-colors cursor-pointer',
                    active
                      ? 'border-blue-600 bg-blue-50/70'
                      : 'border-slate-200 bg-white hover:bg-slate-50',
                  )}
                >
                  <p className={cn('text-xs font-semibold', active ? 'text-blue-700' : 'text-slate-800')}>
                    {meta.label}
                  </p>
                  <p className="mt-0.5 text-[11px] leading-tight text-slate-500">{meta.hint}</p>
                </button>
              );
            })}
          </div>
          {paperSize === 'label_103' ? (
            <div className="mt-2 grid grid-cols-3 gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
              <div>
                <span className="block text-[11px] text-slate-500">Slot awal (1–12)</span>
                <Input
                  type="number"
                  min={1}
                  max={12}
                  value={startPosition}
                  onChange={(e) => setStartPosition(Math.min(12, Math.max(1, Number(e.target.value) || 1)))}
                  className="mt-1 h-7 font-mono text-xs"
                />
              </div>
              <div>
                <span className="block text-[11px] text-slate-500">Geser atas (mm)</span>
                <Input
                  type="number"
                  step="0.5"
                  min={-8}
                  max={15}
                  value={offsetTopMm}
                  onChange={(e) => updateOffset103(Number(e.target.value) || 0, offsetLeftMm)}
                  className="mt-1 h-7 font-mono text-xs"
                />
              </div>
              <div>
                <span className="block text-[11px] text-slate-500">Geser kiri (mm)</span>
                <Input
                  type="number"
                  step="0.5"
                  min={-5}
                  max={15}
                  value={offsetLeftMm}
                  onChange={(e) => updateOffset103(offsetTopMm, Number(e.target.value) || 0)}
                  className="mt-1 h-7 font-mono text-xs"
                />
              </div>
            </div>
          ) : null}
        </div>

        {/* Editable Subtitle + Sequence Toggle */}
        <div className="grid gap-2.5 sm:grid-cols-12 sm:items-end">
          <div className="sm:col-span-7">
            <Label className="text-xs text-slate-500">Catatan Label (Opsional)</Label>
            <Input
              value={customSubtitle}
              onChange={(e) => setCustomSubtitle(e.target.value)}
              placeholder="Contoh: MAIN-A1 · PO-002"
              className="mt-1 h-8 text-xs"
            />
          </div>
          <label className="flex cursor-pointer items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 sm:col-span-5">
            <input
              type="checkbox"
              checked={showSequence}
              onChange={(e) => setShowSequence(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300"
            />
            <span>Nomor urut (1/{copies})</span>
          </label>
        </div>

        {/* Live Label Preview */}
        <div className="rounded-lg border border-dashed border-slate-300 bg-white p-4 text-center">
          <p className="text-xs font-semibold text-slate-900">
            {title}
            {showSequence && copies > 1 ? (
              <span className="ml-1.5 rounded border border-slate-300 px-1 py-0.5 font-mono text-[11px]">
                1/{copies}
              </span>
            ) : null}
          </p>
          {customSubtitle ? <p className="mt-0.5 text-xs text-slate-500">{customSubtitle}</p> : null}
          <div className="my-3 flex justify-center">
            {format === 'qr' ? (
              qrDataUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={qrDataUrl} alt={`QR ${code}`} className="h-32 w-32 rounded-md border border-slate-200 bg-white p-1" />
              ) : (
                <div className="flex h-32 w-32 items-center justify-center rounded-md border border-slate-200 bg-white text-xs text-slate-400">
                  Memuat QR…
                </div>
              )
            ) : (
              <svg
                viewBox={`0 0 ${totalWidth} 72`}
                className="h-14 w-full max-w-xs rounded-md bg-white px-2 py-1"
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
          <p className="font-mono text-xs font-semibold tracking-wider text-slate-900">{code}</p>
        </div>

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Tutup
          </Button>
          <Button onClick={() => void handlePrint()} disabled={printing}>
            {printing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />}
            Cetak {copies > 1 ? `${copies} Stiker` : 'Label'} ({format === 'qr' ? 'QR' : 'Barcode'})
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

export interface BatchGrnLabelRow {
  id: string;
  code: string;
  title: string;
  subtitle: string;
  qtyReceived: number;
}

export function BatchGrnLabelDialog({
  open,
  onOpenChange,
  grnNumber,
  rows,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  grnNumber: string;
  rows: BatchGrnLabelRow[];
}) {
  const [format, setFormat] = React.useState<LabelFormat>('qr');
  const [paperSize, setPaperSize] = React.useState<LabelPaperSize>('thermal_50x30');
  const [startPosition, setStartPosition] = React.useState<number>(1);
  const [offsetTopMm, setOffsetTopMm] = React.useState<number>(0);
  const [offsetLeftMm, setOffsetLeftMm] = React.useState<number>(0);

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const saved = window.localStorage.getItem('wms_label_103_offset');
      if (saved) {
        const parsed = JSON.parse(saved) as { top?: number; left?: number };
        if (typeof parsed.top === 'number') setOffsetTopMm(parsed.top);
        if (typeof parsed.left === 'number') setOffsetLeftMm(parsed.left);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const updateOffset103 = (nextTop: number, nextLeft: number) => {
    setOffsetTopMm(nextTop);
    setOffsetLeftMm(nextLeft);
    try {
      window.localStorage.setItem(
        'wms_label_103_offset',
        JSON.stringify({ top: nextTop, left: nextLeft }),
      );
    } catch {
      // ignore
    }
  };
  const [showSequence, setShowSequence] = React.useState<boolean>(true);
  const [copiesMap, setCopiesMap] = React.useState<Record<string, number>>({});
  const [printing, setPrinting] = React.useState<boolean>(false);

  React.useEffect(() => {
    if (!open) return;
    const initial: Record<string, number> = {};
    for (const r of rows) {
      // Default to 1 sticker per line (safe for bulk fasteners/boxes); user can click "Sesuai Qty"
      initial[r.id] = 1;
    }
    setCopiesMap(initial);
  }, [open, rows]);

  const setAllToOne = () => {
    const next: Record<string, number> = {};
    for (const r of rows) next[r.id] = 1;
    setCopiesMap(next);
  };

  const setAllToQty = () => {
    const next: Record<string, number> = {};
    for (const r of rows) {
      next[r.id] = Math.min(200, Math.max(1, Math.round(r.qtyReceived || 1)));
    }
    setCopiesMap(next);
  };

  const totalStickers = rows.reduce((sum, r) => sum + Math.max(0, copiesMap[r.id] ?? 0), 0);

  const handleBatchPrint = async () => {
    if (totalStickers <= 0) return;
    setPrinting(true);
    try {
      await printBatchLabels(
        rows.map((r) => ({
          code: r.code,
          title: r.title,
          subtitle: r.subtitle,
          copies: Math.max(0, copiesMap[r.id] ?? 0),
        })),
        {
          format,
          paperSize,
          showSequence,
          startPosition: paperSize === 'label_103' ? startPosition : 1,
          offsetTopMm: paperSize === 'label_103' ? offsetTopMm : 0,
          offsetLeftMm: paperSize === 'label_103' ? offsetLeftMm : 0,
        },
      );
    } finally {
      setPrinting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Cetak Label · ${grnNumber}`}
      maxWidthClassName="max-w-2xl"
    >
      <div className="space-y-4">
        {/* Format & Paper Presets */}
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label className="text-xs text-slate-500">Format</Label>
            <div className="mt-1 grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setFormat('qr')}
                className={cn(
                  'inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-colors cursor-pointer',
                  format === 'qr' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600',
                )}
              >
                <QrCode className="h-3.5 w-3.5" />
                QR Code
              </button>
              <button
                type="button"
                onClick={() => setFormat('barcode')}
                className={cn(
                  'inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-colors cursor-pointer',
                  format === 'barcode' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600',
                )}
              >
                <ScanBarcode className="h-3.5 w-3.5" />
                Code-128
              </button>
            </div>
          </div>

          <div>
            <Label className="text-xs text-slate-500">Ukuran Kertas</Label>
            <div className="mt-1 grid grid-cols-3 gap-1">
              {(Object.keys(PAPER_SIZE_META) as LabelPaperSize[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setPaperSize(key)}
                  className={cn(
                    'rounded-md border px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                    paperSize === key
                      ? 'border-blue-600 bg-blue-50 text-blue-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50',
                  )}
                >
                  {key === 'thermal_50x30'
                    ? '50×30mm'
                    : key === 'thermal_100x50'
                      ? '100×50mm'
                      : key === 'label_103'
                        ? 'No. 103'
                        : 'A4 Grid'}
                </button>
              ))}
            </div>
          </div>
          {paperSize === 'label_103' ? (
            <div className="mt-2 grid grid-cols-3 gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
              <div>
                <span className="block text-[11px] text-slate-500">Slot awal (1–12)</span>
                <Input
                  type="number"
                  min={1}
                  max={12}
                  value={startPosition}
                  onChange={(e) => setStartPosition(Math.min(12, Math.max(1, Number(e.target.value) || 1)))}
                  className="mt-1 h-7 font-mono text-xs"
                />
              </div>
              <div>
                <span className="block text-[11px] text-slate-500">Geser atas (mm)</span>
                <Input
                  type="number"
                  step="0.5"
                  min={-8}
                  max={15}
                  value={offsetTopMm}
                  onChange={(e) => updateOffset103(Number(e.target.value) || 0, offsetLeftMm)}
                  className="mt-1 h-7 font-mono text-xs"
                />
              </div>
              <div>
                <span className="block text-[11px] text-slate-500">Geser kiri (mm)</span>
                <Input
                  type="number"
                  step="0.5"
                  min={-5}
                  max={15}
                  value={offsetLeftMm}
                  onChange={(e) => updateOffset103(offsetTopMm, Number(e.target.value) || 0)}
                  className="mt-1 h-7 font-mono text-xs"
                />
              </div>
            </div>
          ) : null}
        </div>

        {/* Quick Fill Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-y border-slate-200 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-medium text-slate-600">Isi cepat:</span>
            <Button type="button" variant="outline" size="sm" className="h-7 px-2.5 text-xs" onClick={setAllToOne}>
              1 / Baris
            </Button>
            <Button type="button" variant="outline" size="sm" className="h-7 px-2.5 text-xs" onClick={setAllToQty}>
              Sesuai Qty
            </Button>
          </div>
          <label className="flex cursor-pointer items-center gap-1.5 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={showSequence}
              onChange={(e) => setShowSequence(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300"
            />
            Nomor urut (1/N)
          </label>
        </div>

        {/* Item List with Editable Sticker Count */}
        <div className="max-h-72 overflow-y-auto rounded-lg border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
              <tr>
                <th className="px-3 py-2">Item</th>
                <th className="px-3 py-2 text-right">Qty Masuk</th>
                <th className="w-28 px-3 py-2 text-right">Jml Stiker</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="px-3 py-2">
                    <p className="font-mono font-semibold text-slate-900">{r.code}</p>
                    <p className="text-xs text-slate-700">{r.title}</p>
                    <p className="text-[11px] text-slate-500">{r.subtitle}</p>
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600">{r.qtyReceived}</td>
                  <td className="px-3 py-2 text-right">
                    <Input
                      type="number"
                      noFormat
                      min={0}
                      max={200}
                      value={copiesMap[r.id] ?? 0}
                      onChange={(e) =>
                        setCopiesMap((prev) => ({
                          ...prev,
                          [r.id]: Math.min(200, Math.max(0, Number(e.target.value) || 0)),
                        }))
                      }
                      className="ml-auto h-8 w-20 text-center font-mono text-xs font-semibold"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <p className="text-xs text-slate-500">
            Total: <strong className="font-mono text-slate-900">{totalStickers} stiker</strong>
          </p>
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Batal
            </Button>
            <Button onClick={() => void handleBatchPrint()} disabled={totalStickers === 0 || printing}>
              {printing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Layers className="h-4 w-4" />}
              Cetak {totalStickers} Stiker
            </Button>
          </div>
          {paperSize === 'label_103' ? (
            <div className="mt-2 grid grid-cols-3 gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
              <div>
                <span className="block text-[11px] text-slate-500">Slot awal (1–12)</span>
                <Input
                  type="number"
                  min={1}
                  max={12}
                  value={startPosition}
                  onChange={(e) => setStartPosition(Math.min(12, Math.max(1, Number(e.target.value) || 1)))}
                  className="mt-1 h-7 font-mono text-xs"
                />
              </div>
              <div>
                <span className="block text-[11px] text-slate-500">Geser atas (mm)</span>
                <Input
                  type="number"
                  step="0.5"
                  min={-8}
                  max={15}
                  value={offsetTopMm}
                  onChange={(e) => updateOffset103(Number(e.target.value) || 0, offsetLeftMm)}
                  className="mt-1 h-7 font-mono text-xs"
                />
              </div>
              <div>
                <span className="block text-[11px] text-slate-500">Geser kiri (mm)</span>
                <Input
                  type="number"
                  step="0.5"
                  min={-5}
                  max={15}
                  value={offsetLeftMm}
                  onChange={(e) => updateOffset103(offsetTopMm, Number(e.target.value) || 0)}
                  className="mt-1 h-7 font-mono text-xs"
                />
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </Dialog>
  );
}

interface SearchItemForLabel {
  id: string;
  sku: string;
  barcode?: string | null;
  name: string;
  category?: { name: string } | null;
}

interface MultiItemLabelRow {
  key: string;
  itemId: string;
  code: string;
  title: string;
  subtitle: string;
  copies: number;
}

export function MultiItemLabelDialog({
  open,
  onOpenChange,
  initialItems = [],
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialItems?: SearchItemForLabel[];
}) {
  const [format, setFormat] = React.useState<LabelFormat>('qr');
  const [paperSize, setPaperSize] = React.useState<LabelPaperSize>('thermal_50x30');
  const [startPosition, setStartPosition] = React.useState<number>(1);
  const [offsetTopMm, setOffsetTopMm] = React.useState<number>(0);
  const [offsetLeftMm, setOffsetLeftMm] = React.useState<number>(0);

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const saved = window.localStorage.getItem('wms_label_103_offset');
      if (saved) {
        const parsed = JSON.parse(saved) as { top?: number; left?: number };
        if (typeof parsed.top === 'number') setOffsetTopMm(parsed.top);
        if (typeof parsed.left === 'number') setOffsetLeftMm(parsed.left);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const updateOffset103 = (nextTop: number, nextLeft: number) => {
    setOffsetTopMm(nextTop);
    setOffsetLeftMm(nextLeft);
    try {
      window.localStorage.setItem(
        'wms_label_103_offset',
        JSON.stringify({ top: nextTop, left: nextLeft }),
      );
    } catch {
      // ignore
    }
  };
  const [showSequence, setShowSequence] = React.useState<boolean>(false);
  const [pickerValue, setPickerValue] = React.useState('');
  const [rows, setRows] = React.useState<MultiItemLabelRow[]>([]);
  const [printing, setPrinting] = React.useState<boolean>(false);

  const initialItemsRef = React.useRef(initialItems);
  initialItemsRef.current = initialItems;

  React.useEffect(() => {
    if (!open) return;
    const seed = initialItemsRef.current;
    if (seed.length > 0) {
      setRows(
        seed.map((it) => ({
          key: it.id,
          itemId: it.id,
          code: it.barcode || it.sku,
          title: it.name,
          subtitle: `SKU: ${it.sku}${it.category?.name ? ` • ${it.category.name}` : ''}`,
          copies: 1,
        })),
      );
    } else {
      setRows([]);
    }
    setPickerValue('');
  }, [open]);

  const handleAddItem = (_itemId: string, chosen?: SearchItemForLabel | null) => {
    if (!chosen) return;
    setPickerValue('');
    setRows((prev) => {
      const existing = prev.find((r) => r.itemId === chosen.id);
      if (existing) {
        return prev.map((r) =>
          r.itemId === chosen.id ? { ...r, copies: Math.min(200, r.copies + 1) } : r,
        );
      }
      return [
        ...prev,
        {
          key: chosen.id,
          itemId: chosen.id,
          code: chosen.barcode || chosen.sku,
          title: chosen.name,
          subtitle: `SKU: ${chosen.sku}${chosen.category?.name ? ` • ${chosen.category.name}` : ''}`,
          copies: 1,
        },
      ];
    });
  };

  const totalStickers = rows.reduce((sum, r) => sum + Math.max(0, r.copies), 0);

  const handlePrint = async () => {
    if (totalStickers <= 0) return;
    setPrinting(true);
    try {
      await printBatchLabels(
        rows.map((r) => ({
          code: r.code,
          title: r.title,
          subtitle: r.subtitle,
          copies: r.copies,
        })),
        {
          format,
          paperSize,
          showSequence,
          startPosition: paperSize === 'label_103' ? startPosition : 1,
          offsetTopMm: paperSize === 'label_103' ? offsetTopMm : 0,
          offsetLeftMm: paperSize === 'label_103' ? offsetLeftMm : 0,
        },
      );
    } finally {
      setPrinting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Cetak Label Massal"
      maxWidthClassName="max-w-2xl"
    >
      <div className="space-y-4">
        {/* Format & Paper Controls */}
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label className="text-xs text-slate-500">Format</Label>
            <div className="mt-1 grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setFormat('qr')}
                className={cn(
                  'inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-colors cursor-pointer',
                  format === 'qr' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600',
                )}
              >
                <QrCode className="h-3.5 w-3.5" />
                QR Code
              </button>
              <button
                type="button"
                onClick={() => setFormat('barcode')}
                className={cn(
                  'inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-colors cursor-pointer',
                  format === 'barcode' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600',
                )}
              >
                <ScanBarcode className="h-3.5 w-3.5" />
                Code-128
              </button>
            </div>
          </div>

          <div>
            <Label className="text-xs text-slate-500">Ukuran Kertas</Label>
            <div className="mt-1 grid grid-cols-3 gap-1">
              {(Object.keys(PAPER_SIZE_META) as LabelPaperSize[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setPaperSize(key)}
                  className={cn(
                    'rounded-md border px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                    paperSize === key
                      ? 'border-blue-600 bg-blue-50 text-blue-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50',
                  )}
                >
                  {key === 'thermal_50x30'
                    ? '50×30mm'
                    : key === 'thermal_100x50'
                      ? '100×50mm'
                      : key === 'label_103'
                        ? 'No. 103'
                        : 'A4 Grid'}
                </button>
              ))}
            </div>
          </div>
          {paperSize === 'label_103' ? (
            <div className="mt-2 grid grid-cols-3 gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
              <div>
                <span className="block text-[11px] text-slate-500">Slot awal (1–12)</span>
                <Input
                  type="number"
                  min={1}
                  max={12}
                  value={startPosition}
                  onChange={(e) => setStartPosition(Math.min(12, Math.max(1, Number(e.target.value) || 1)))}
                  className="mt-1 h-7 font-mono text-xs"
                />
              </div>
              <div>
                <span className="block text-[11px] text-slate-500">Geser atas (mm)</span>
                <Input
                  type="number"
                  step="0.5"
                  min={-8}
                  max={15}
                  value={offsetTopMm}
                  onChange={(e) => updateOffset103(Number(e.target.value) || 0, offsetLeftMm)}
                  className="mt-1 h-7 font-mono text-xs"
                />
              </div>
              <div>
                <span className="block text-[11px] text-slate-500">Geser kiri (mm)</span>
                <Input
                  type="number"
                  step="0.5"
                  min={-5}
                  max={15}
                  value={offsetLeftMm}
                  onChange={(e) => updateOffset103(offsetTopMm, Number(e.target.value) || 0)}
                  className="mt-1 h-7 font-mono text-xs"
                />
              </div>
            </div>
          ) : null}
        </div>

        {/* Search & Add Item */}
        <div className="space-y-1.5">
          <Label className="text-xs text-slate-600">Tambah Item</Label>
          <AsyncSearchableSelect<SearchItemForLabel>
            value={pickerValue}
            onChange={handleAddItem}
            endpoint="/items"
            placeholder="Cari SKU, barcode, atau nama item…"
            searchPlaceholder="Cari SKU atau nama…"
            mapOption={(it) => ({
              value: it.id,
              label: `${it.sku} — ${it.name}`,
              sublabel: it.barcode ?? it.category?.name,
            })}
          />
        </div>

        {/* Queue Table */}
        <div className="max-h-72 overflow-y-auto rounded-lg border border-slate-200">
          {rows.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-slate-500">
              Belum ada item dipilih.
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-3 py-2">Item</th>
                  <th className="w-28 px-3 py-2 text-center">Jml Stiker</th>
                  <th className="w-12 px-2 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={r.key}>
                    <td className="px-3 py-2">
                      <p className="font-mono font-semibold text-slate-900">{r.code}</p>
                      <p className="text-xs text-slate-700">{r.title}</p>
                      <p className="text-[11px] text-slate-500">{r.subtitle}</p>
                    </td>
                    <td className="px-3 py-2 text-center">
                      <Input
                        type="number"
                        noFormat
                        min={1}
                        max={200}
                        value={r.copies}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((row) =>
                              row.key === r.key
                                ? {
                                    ...row,
                                    copies: Math.min(200, Math.max(1, Number(e.target.value) || 1)),
                                  }
                                : row,
                            ),
                          )
                        }
                        className="mx-auto h-8 w-20 text-center font-mono text-xs font-semibold"
                      />
                    </td>
                    <td className="px-2 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => setRows((prev) => prev.filter((row) => row.key !== r.key))}
                        className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                        aria-label={`Hapus ${r.code}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
            <span>
              <strong className="font-mono text-slate-900">{rows.length}</strong> item ·{' '}
              <strong className="font-mono text-slate-900">{totalStickers}</strong> stiker
            </span>
            <label className="flex cursor-pointer items-center gap-1.5 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={showSequence}
                onChange={(e) => setShowSequence(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300"
              />
              Nomor urut (1/N)
            </label>
          </div>
          <div className="flex items-center gap-2">
            {rows.length > 0 ? (
              <Button variant="ghost" size="sm" onClick={() => setRows([])}>
                Kosongkan
              </Button>
            ) : null}
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Batal
            </Button>
            <Button onClick={() => void handlePrint()} disabled={totalStickers === 0 || printing}>
              {printing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />}
              Cetak {totalStickers} Stiker
            </Button>
          </div>
          {paperSize === 'label_103' ? (
            <div className="mt-2 grid grid-cols-3 gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
              <div>
                <span className="block text-[11px] text-slate-500">Slot awal (1–12)</span>
                <Input
                  type="number"
                  min={1}
                  max={12}
                  value={startPosition}
                  onChange={(e) => setStartPosition(Math.min(12, Math.max(1, Number(e.target.value) || 1)))}
                  className="mt-1 h-7 font-mono text-xs"
                />
              </div>
              <div>
                <span className="block text-[11px] text-slate-500">Geser atas (mm)</span>
                <Input
                  type="number"
                  step="0.5"
                  min={-8}
                  max={15}
                  value={offsetTopMm}
                  onChange={(e) => updateOffset103(Number(e.target.value) || 0, offsetLeftMm)}
                  className="mt-1 h-7 font-mono text-xs"
                />
              </div>
              <div>
                <span className="block text-[11px] text-slate-500">Geser kiri (mm)</span>
                <Input
                  type="number"
                  step="0.5"
                  min={-5}
                  max={15}
                  value={offsetLeftMm}
                  onChange={(e) => updateOffset103(offsetTopMm, Number(e.target.value) || 0)}
                  className="mt-1 h-7 font-mono text-xs"
                />
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </Dialog>
  );
}
