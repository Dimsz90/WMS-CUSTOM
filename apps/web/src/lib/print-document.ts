import { formatCurrencyIDR, formatDateTimeID, formatNumberID } from '@/lib/utils';

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildDocumentShell(params: {
  docTitle: string;
  docNumber: string;
  statusLabel?: string;
  metaLeft: Array<[string, string]>;
  metaRight: Array<[string, string]>;
  bodyHtml: string;
  notesTitle?: string;
  notesText?: string | null;
  signatures?: Array<{ role: string; subtitle?: string }>;
}): string {
  const printedAt = formatDateTimeID(new Date().toISOString());

  const renderMetaRows = (rows: Array<[string, string]>) =>
    rows
      .map(
        ([label, val]) => `
        <tr>
          <td class="meta-label">${escapeHtml(label)}</td>
          <td class="meta-sep">:</td>
          <td class="meta-val">${escapeHtml(val || '-')}</td>
        </tr>`,
      )
      .join('');

  const notesHtml = params.notesText
    ? `
      <div class="notes-box">
        <div class="notes-title">${escapeHtml(params.notesTitle || 'Catatan')}</div>
        <div class="notes-body">${escapeHtml(params.notesText)}</div>
      </div>`
    : '';

  const sigHtml =
    params.signatures && params.signatures.length > 0
      ? `
      <div class="sig-grid">
        ${params.signatures
          .map(
            (sig) => `
          <div class="sig-cell">
            <div class="sig-role">${escapeHtml(sig.role)}</div>
            <div class="sig-space"></div>
            <div class="sig-line"></div>
            <div class="sig-sub">${escapeHtml(sig.subtitle || '( Nama & Tanda Tangan )')}</div>
          </div>`,
          )
          .join('')}
      </div>`
      : '';

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(params.docTitle)} - ${escapeHtml(params.docNumber)}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 14mm 15mm 16mm 15mm;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: 'Segoe UI', Arial, Helvetica, sans-serif;
      font-size: 9.5pt;
      line-height: 1.45;
      color: #111827;
      background: #ffffff;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .mono {
      font-family: Consolas, 'Courier New', monospace;
      font-variant-numeric: tabular-nums;
      font-feature-settings: "tnum" 1, "zero" 0;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      padding-bottom: 10px;
      border-bottom: 2px solid #111827;
      margin-bottom: 14px;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .brand-mark {
      width: 34px;
      height: 34px;
      background: #111827;
      color: #ffffff;
      font-weight: 700;
      font-size: 11px;
      letter-spacing: 0.08em;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .brand-name {
      font-size: 12pt;
      font-weight: 700;
      color: #111827;
      letter-spacing: 0.01em;
    }
    .brand-sub {
      font-size: 8.5pt;
      color: #4b5563;
    }
    .doc-heading {
      text-align: right;
    }
    .doc-title {
      font-size: 13pt;
      font-weight: 700;
      letter-spacing: 0.03em;
      text-transform: uppercase;
      color: #111827;
    }
    .doc-number {
      font-size: 10.5pt;
      font-weight: 700;
      margin-top: 2px;
      color: #111827;
    }
    .doc-status {
      display: inline-block;
      margin-top: 4px;
      padding: 2px 8px;
      font-size: 8pt;
      font-weight: 700;
      letter-spacing: 0.04em;
      border: 1px solid #374151;
      color: #111827;
      text-transform: uppercase;
    }
    .meta-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 16px;
      margin-bottom: 14px;
      padding-bottom: 10px;
      border-bottom: 1px solid #d1d5db;
    }
    .meta-table {
      width: 100%;
      border-collapse: collapse;
    }
    .meta-table td {
      padding: 2.5px 0;
      vertical-align: top;
      font-size: 9pt;
    }
    .meta-label {
      width: 115px;
      color: #4b5563;
      font-weight: 600;
    }
    .meta-sep {
      width: 12px;
      color: #6b7280;
    }
    .meta-val {
      color: #111827;
      font-weight: 500;
    }
    .section-title {
      font-size: 9.5pt;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #111827;
      margin: 14px 0 6px 0;
      padding-bottom: 3px;
      border-bottom: 1px solid #9ca3af;
    }
    table.data-table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 4px;
      font-size: 8.8pt;
    }
    table.data-table th {
      background: #f3f4f6;
      color: #111827;
      font-weight: 700;
      text-align: left;
      padding: 6px 7px;
      border-top: 1.5px solid #111827;
      border-bottom: 1.5px solid #111827;
      font-size: 8.2pt;
      text-transform: uppercase;
      letter-spacing: 0.02em;
    }
    table.data-table td {
      padding: 6px 7px;
      border-bottom: 1px solid #e5e7eb;
      vertical-align: top;
    }
    table.data-table tr.total-row td {
      border-top: 1.5px solid #111827;
      border-bottom: 1.5px solid #111827;
      font-weight: 700;
      background: #f9fafb;
    }
    .num {
      text-align: right;
      white-space: nowrap;
    }
    .center {
      text-align: center;
    }
    .subtext {
      display: block;
      font-size: 8pt;
      color: #4b5563;
      margin-top: 1px;
    }
    .notes-box {
      margin-top: 14px;
      border: 1px solid #d1d5db;
      padding: 8px 10px;
      page-break-inside: avoid;
    }
    .notes-title {
      font-size: 8.2pt;
      font-weight: 700;
      text-transform: uppercase;
      color: #374151;
      margin-bottom: 3px;
    }
    .notes-body {
      font-size: 9pt;
      color: #111827;
      white-space: pre-wrap;
    }
    .sig-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 24px;
      margin-top: 28px;
      page-break-inside: avoid;
    }
    .sig-cell {
      text-align: center;
    }
    .sig-role {
      font-size: 8.8pt;
      font-weight: 600;
      color: #111827;
    }
    .sig-space {
      height: 54px;
    }
    .sig-line {
      border-bottom: 1px solid #374151;
      margin: 0 12px 4px 12px;
    }
    .sig-sub {
      font-size: 8pt;
      color: #4b5563;
    }
    .kpi-strip {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 8px;
      margin-bottom: 14px;
    }
    .kpi-box {
      border: 1px solid #d1d5db;
      padding: 7px 9px;
    }
    .kpi-label {
      font-size: 7.8pt;
      text-transform: uppercase;
      color: #4b5563;
      font-weight: 600;
    }
    .kpi-val {
      font-size: 13pt;
      font-weight: 700;
      color: #111827;
      margin-top: 2px;
    }
    .doc-footer {
      margin-top: 20px;
      padding-top: 6px;
      border-top: 1px solid #e5e7eb;
      display: flex;
      justify-content: space-between;
      font-size: 7.8pt;
      color: #6b7280;
    }
    .empty-row {
      text-align: center;
      color: #6b7280;
      padding: 12px 0;
    }
  </style>
</head>
<body>
  <div class="header">
    <div class="brand">
      <div class="brand-mark">MTI</div>
      <div>
        <div class="brand-name">WMS MTI</div>
        <div class="brand-sub">Sistem Manajemen Gudang, Logistik &amp; Bengkel</div>
      </div>
    </div>
    <div class="doc-heading">
      <div class="doc-title">${escapeHtml(params.docTitle)}</div>
      <div class="doc-number mono">${escapeHtml(params.docNumber)}</div>
      ${params.statusLabel ? `<div class="doc-status">${escapeHtml(params.statusLabel)}</div>` : ''}
    </div>
  </div>

  <div class="meta-grid">
    <table class="meta-table">${renderMetaRows(params.metaLeft)}</table>
    <table class="meta-table">${renderMetaRows(params.metaRight)}</table>
  </div>

  ${params.bodyHtml}
  ${notesHtml}
  ${sigHtml}

  <div class="doc-footer">
    <span>Dokumen resmi diterbitkan oleh WMS MTI</span>
    <span>Dicetak: ${escapeHtml(printedAt)}</span>
  </div>
</body>
</html>`;
}

/**
 * Prints clean HTML via a hidden iframe (never triggers popup blockers and never prints app chrome).
 */
export function printHtmlDocument(html: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  const win = iframe.contentWindow;
  const doc = win?.document;
  if (!win || !doc) {
    document.body.removeChild(iframe);
    return;
  }

  doc.open();
  doc.write(html);
  doc.close();

  const cleanup = () => {
    setTimeout(() => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    }, 500);
  };

  win.onafterprint = cleanup;

  setTimeout(() => {
    try {
      win.focus();
      win.print();
    } finally {
      setTimeout(cleanup, 3000);
    }
  }, 150);
}

// ============================================================================
// 1. SURAT JALAN / DELIVERY ORDER
// ============================================================================
export function printDeliveryOrderDocument(params: {
  doNumber: string;
  shippingDate: string;
  driverInfo: string | null;
  status: string;
  soNumber: string;
  customerCode: string;
  customerName: string;
  notes?: string | null;
  items: Array<{
    sku: string;
    name: string;
    qtyOrdered: string | number;
    qtyReserved: string | number;
    qtyPicked: string | number;
  }>;
}): void {
  const totalOrdered = params.items.reduce((s, it) => s + Number(it.qtyOrdered), 0);
  const totalShipped = params.items.reduce(
    (s, it) => s + (Number(it.qtyPicked) > 0 ? Number(it.qtyPicked) : Number(it.qtyReserved)),
    0,
  );

  const rowsHtml =
    params.items.length === 0
      ? `<tr><td colspan="5" class="empty-row">Tidak ada rincian item pada Sales Order ini.</td></tr>`
      : params.items
          .map((it, idx) => {
            const qtyKirim = Number(it.qtyPicked) > 0 ? Number(it.qtyPicked) : Number(it.qtyReserved);
            return `
            <tr>
              <td class="center mono">${idx + 1}</td>
              <td class="mono">${escapeHtml(it.sku)}</td>
              <td>${escapeHtml(it.name)}</td>
              <td class="num mono">${formatNumberID(it.qtyOrdered)}</td>
              <td class="num mono"><strong>${formatNumberID(qtyKirim)}</strong></td>
            </tr>`;
          })
          .join('');

  const bodyHtml = `
    <div class="section-title">Rincian Barang Dikirim</div>
    <table class="data-table">
      <thead>
        <tr>
          <th class="center" style="width:36px;">No</th>
          <th style="width:125px;">Kode SKU</th>
          <th>Nama Barang</th>
          <th class="num" style="width:90px;">Qty Order</th>
          <th class="num" style="width:95px;">Qty Kirim</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
        <tr class="total-row">
          <td colspan="3" class="num">TOTAL KUANTITAS</td>
          <td class="num mono">${formatNumberID(totalOrdered)}</td>
          <td class="num mono">${formatNumberID(totalShipped)}</td>
        </tr>
      </tbody>
    </table>`;

  const html = buildDocumentShell({
    docTitle: 'Surat Jalan / Delivery Order',
    docNumber: params.doNumber,
    statusLabel: params.status,
    metaLeft: [
      ['No. Delivery Order', params.doNumber],
      ['Referensi SO', params.soNumber],
      ['Tanggal Kirim', formatDateTimeID(params.shippingDate)],
    ],
    metaRight: [
      ['Customer / Dealer', params.customerName],
      ['Kode Customer', params.customerCode],
      ['Armada / Driver', params.driverInfo || '-'],
    ],
    bodyHtml,
    notesTitle: 'Catatan Pengiriman',
    notesText: params.notes,
    signatures: [
      { role: 'Bagian Gudang', subtitle: 'Disiapkan & Diperiksa' },
      { role: 'Pengemudi / Ekspedisi', subtitle: params.driverInfo || 'Armada Pengirim' },
      { role: 'Penerima / Customer', subtitle: params.customerName },
    ],
  });

  printHtmlDocument(html);
}

// ============================================================================
// 2. LAPORAN PENERIMAAN BARANG (GRN / LPB)
// ============================================================================
export function printGoodsReceiptDocument(params: {
  grnNumber: string;
  createdAt: string;
  inspectionStatus: string;
  poNumber: string;
  poType: string;
  supplierCode: string;
  supplierName: string;
  warehouseCode: string;
  warehouseName: string;
  notes?: string | null;
  items: Array<{
    sku: string;
    name: string;
    binCode: string;
    batchNo: string;
    vinNo: string;
    qtyTally: string | number;
    qtyAccepted: string | number;
    qtyRejected: string | number;
  }>;
}): void {
  const sumTally = params.items.reduce((s, it) => s + Number(it.qtyTally), 0);
  const sumAcc = params.items.reduce((s, it) => s + Number(it.qtyAccepted), 0);
  const sumRej = params.items.reduce((s, it) => s + Number(it.qtyRejected), 0);

  const rowsHtml =
    params.items.length === 0
      ? `<tr><td colspan="7" class="empty-row">Tidak ada item pada dokumen GRN ini.</td></tr>`
      : params.items
          .map((it, idx) => {
            const track = [it.batchNo ? `Batch: ${it.batchNo}` : '', it.vinNo ? `VIN: ${it.vinNo}` : '']
              .filter(Boolean)
              .join(' · ');
            return `
            <tr>
              <td class="center mono">${idx + 1}</td>
              <td>
                <span class="mono"><strong>${escapeHtml(it.sku)}</strong></span>
                <span class="subtext">${escapeHtml(it.name)}</span>
              </td>
              <td class="mono">${escapeHtml(it.binCode)}</td>
              <td class="mono">${escapeHtml(track || '-')}</td>
              <td class="num mono">${formatNumberID(it.qtyTally)}</td>
              <td class="num mono">${formatNumberID(it.qtyAccepted)}</td>
              <td class="num mono">${formatNumberID(it.qtyRejected)}</td>
            </tr>`;
          })
          .join('');

  const bodyHtml = `
    <div class="section-title">Hasil Tally &amp; Inspeksi QC</div>
    <table class="data-table">
      <thead>
        <tr>
          <th class="center" style="width:32px;">No</th>
          <th>SKU &amp; Nama Barang</th>
          <th style="width:85px;">Bin Tujuan</th>
          <th style="width:125px;">Batch / VIN</th>
          <th class="num" style="width:65px;">Tally</th>
          <th class="num" style="width:72px;">Diterima</th>
          <th class="num" style="width:72px;">Ditolak</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
        <tr class="total-row">
          <td colspan="4" class="num">TOTAL</td>
          <td class="num mono">${formatNumberID(sumTally)}</td>
          <td class="num mono">${formatNumberID(sumAcc)}</td>
          <td class="num mono">${formatNumberID(sumRej)}</td>
        </tr>
      </tbody>
    </table>`;

  const html = buildDocumentShell({
    docTitle: 'Laporan Penerimaan Barang (GRN)',
    docNumber: params.grnNumber,
    statusLabel: params.inspectionStatus,
    metaLeft: [
      ['No. GRN / LPB', params.grnNumber],
      ['Referensi PO', `${params.poNumber} (${params.poType})`],
      ['Tanggal Terima', formatDateTimeID(params.createdAt)],
    ],
    metaRight: [
      ['Vendor / Pemasok', params.supplierName],
      ['Kode Vendor', params.supplierCode],
      ['Gudang Tujuan', `${params.warehouseName} (${params.warehouseCode})`],
    ],
    bodyHtml,
    notesTitle: 'Catatan / Alasan Inspeksi QC',
    notesText: params.notes,
    signatures: [
      { role: 'Penerima Barang', subtitle: 'Warehouse Staff' },
      { role: 'Pemeriksa Mutu (QC)', subtitle: 'Quality Control' },
      { role: 'Disetujui Oleh', subtitle: 'Warehouse Manager' },
    ],
  });

  printHtmlDocument(html);
}

// ============================================================================
// 3. WORK ORDER BENGKEL (WO)
// ============================================================================
export function printWorkOrderDocument(params: {
  woNumber: string;
  createdAt: string;
  status: string;
  customerCode: string;
  customerName: string;
  plateNumber?: string | null;
  vinNo: string | null;
  unitColor: string | null;
  mechanicName: string | null;
  complaintNotes: string | null;
  hidePrices?: boolean;
  signatures?: {
    mechanicSignerName: string | null;
    mechanicSignature: string | null;
    mechanicSignedAt: string | null;
    barrackSignerName: string | null;
    barrackSignature: string | null;
    barrackSignedAt: string | null;
  } | null;
  items: Array<{
    sku: string;
    name: string;
    itemType: string;
    binCode: string | null;
    batchNo: string;
    qtyUsed: string | number;
    unitPrice: string | number | null;
  }>;
}): void {
  const hidePrices = Boolean(params.hidePrices);
  const grandTotal = params.items.reduce(
    (s, it) => s + Number(it.qtyUsed) * Number(it.unitPrice ?? 0),
    0,
  );

  const colCount = hidePrices ? 5 : 7;
  const rowsHtml =
    params.items.length === 0
      ? `<tr><td colspan="${colCount}" class="empty-row">Belum ada pemakaian sparepart atau jasa pada Work Order ini.</td></tr>`
      : params.items
          .map((it, idx) => {
            const sub = Number(it.qtyUsed) * Number(it.unitPrice ?? 0);
            return `
            <tr>
              <td class="center mono">${idx + 1}</td>
              <td>
                <span class="mono"><strong>${escapeHtml(it.sku)}</strong></span>
                <span class="subtext">${escapeHtml(it.name)}</span>
              </td>
              <td class="mono">${escapeHtml(it.itemType)}</td>
              <td class="mono">${escapeHtml(it.binCode || 'Non-Stok')}</td>
              <td class="num mono">${formatNumberID(it.qtyUsed)}</td>
              ${
                hidePrices
                  ? ''
                  : `<td class="num mono">${formatCurrencyIDR(it.unitPrice ?? 0)}</td>
                     <td class="num mono"><strong>${formatCurrencyIDR(sub)}</strong></td>`
              }
            </tr>`;
          })
          .join('');

  const digitalSigHtml =
    params.signatures &&
    (params.signatures.mechanicSignature || params.signatures.barrackSignature)
      ? `
    <div class="section-title">Berita Acara Serah Terima &amp; Pemasangan (TTD Digital)</div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-top:10px;page-break-inside:avoid;">
      <div style="border:1px solid #d1d5db;padding:10px;text-align:center;">
        <div style="font-size:8.5pt;font-weight:700;color:#374151;">Mekanik / PIC Work Order</div>
        ${
          params.signatures.mechanicSignature
            ? `<img src="${params.signatures.mechanicSignature}" alt="TTD Mekanik" style="max-height:72px;margin:8px auto;display:block;" />`
            : `<div style="height:72px;"></div>`
        }
        <div style="border-top:1px solid #9ca3af;padding-top:4px;font-size:8.5pt;font-weight:700;">
          ${escapeHtml(params.signatures.mechanicSignerName || params.mechanicName || '-')}
        </div>
        <div style="font-size:7.5pt;color:#6b7280;">
          ${params.signatures.mechanicSignedAt ? formatDateTimeID(params.signatures.mechanicSignedAt) : '-'}
        </div>
      </div>
      <div style="border:1px solid #d1d5db;padding:10px;text-align:center;">
        <div style="font-size:8.5pt;font-weight:700;color:#374151;">PIC Lokasi / Penerima</div>
        ${
          params.signatures.barrackSignature
            ? `<img src="${params.signatures.barrackSignature}" alt="TTD PIC Lokasi" style="max-height:72px;margin:8px auto;display:block;" />`
            : `<div style="height:72px;"></div>`
        }
        <div style="border-top:1px solid #9ca3af;padding-top:4px;font-size:8.5pt;font-weight:700;">
          ${escapeHtml(params.signatures.barrackSignerName || params.customerName)}
        </div>
        <div style="font-size:7.5pt;color:#6b7280;">
          ${params.signatures.barrackSignedAt ? formatDateTimeID(params.signatures.barrackSignedAt) : '-'}
        </div>
      </div>
    </div>`
      : '';

  const bodyHtml = `
    <div class="section-title">Rincian Pemakaian Sparepart &amp; Jasa Servis</div>
    <table class="data-table">
      <thead>
        <tr>
          <th class="center" style="width:32px;">No</th>
          <th>SKU &amp; Nama Part / Jasa</th>
          <th style="width:88px;">Tipe</th>
          <th style="width:76px;">Bin</th>
          <th class="num" style="width:55px;">Qty</th>
          ${
            hidePrices
              ? ''
              : `<th class="num" style="width:98px;">Harga Satuan</th>
                 <th class="num" style="width:105px;">Subtotal</th>`
          }
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
        ${
          hidePrices
            ? ''
            : `<tr class="total-row">
                 <td colspan="6" class="num">GRAND TOTAL</td>
                 <td class="num mono">${formatCurrencyIDR(grandTotal)}</td>
               </tr>`
        }
      </tbody>
    </table>
    ${digitalSigHtml}`;

  const html = buildDocumentShell({
    docTitle: 'Work Order & Berita Acara Serah Terima (WO/BAST)',
    docNumber: params.woNumber,
    statusLabel: params.status,
    metaLeft: [
      ['No. Work Order', params.woNumber],
      ['Tanggal Dibuat', formatDateTimeID(params.createdAt)],
      ['Mekanik / PIC WO', params.mechanicName || '-'],
    ],
    metaRight: [
      ['Lokasi / Site', `${params.customerName} (${params.customerCode})`],
      ['Nomor Plat / Reg', params.plateNumber || '-'],
      ['Nomor Rangka (VIN)', params.vinNo || 'Tanpa VIN / Servis Umum'],
    ],
    bodyHtml,
    notesTitle: 'Keluhan & Instruksi Servis',
    notesText: params.complaintNotes || 'Tidak ada catatan keluhan khusus.',
    signatures: digitalSigHtml
      ? []
      : [
          { role: 'Admin Gudang Kudus', subtitle: 'Workshop Admin' },
          { role: 'Mekanik Pelaksana', subtitle: params.mechanicName || 'Teknisi Bengkel' },
          { role: 'PIC Lokasi / Penerima', subtitle: params.customerName },
        ],
  });

  printHtmlDocument(html);
}

// ============================================================================
// 4. LAPORAN OPERASIONAL & DISCREPANCY REPORT
// ============================================================================
export function printOperationalReportDocument(params: {
  lowStockItems: Array<{
    sku: string;
    name: string;
    uomCode: string;
    minStock: number;
    totalOnHand: number;
    available: number;
    deficit: number;
  }>;
  rejectedGrns: Array<{
    grnNumber: string;
    inspectionStatus: string;
    notes: string | null;
    poNumber: string;
    supplierName: string;
    rejectedSummary: string;
  }>;
  stocktakeVariances: Array<{
    stNumber: string;
    sku: string;
    name: string;
    binCode: string;
    systemQty: string | number;
    physicalQty: string | number | null;
    varianceQty: string | number | null;
  }>;
  discrepancyInvoices: Array<{
    invoiceNumber: string;
    poNumber: string;
    grnNumber: string;
    supplierName: string;
    invoiceAmount: string | number;
    paymentStatus: string;
    notes: string | null;
  }>;
}): void {
  const reportNo = `RPT-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`;

  const lowStockRows =
    params.lowStockItems.length === 0
      ? `<tr><td colspan="5" class="empty-row">Seluruh item berada di atas batas stok minimum.</td></tr>`
      : params.lowStockItems
          .map(
            (r) => `
          <tr>
            <td><span class="mono"><strong>${escapeHtml(r.sku)}</strong></span><span class="subtext">${escapeHtml(r.name)}</span></td>
            <td class="num mono">${formatNumberID(r.minStock)} ${escapeHtml(r.uomCode)}</td>
            <td class="num mono">${formatNumberID(r.totalOnHand)}</td>
            <td class="num mono">${formatNumberID(r.available)}</td>
            <td class="num mono"><strong>-${formatNumberID(r.deficit)}</strong></td>
          </tr>`,
          )
          .join('');

  const grnRows =
    params.rejectedGrns.length === 0
      ? `<tr><td colspan="4" class="empty-row">Tidak ada dokumen GRN dengan barang ditolak.</td></tr>`
      : params.rejectedGrns
          .map(
            (g) => `
          <tr>
            <td class="mono"><strong>${escapeHtml(g.grnNumber)}</strong><span class="subtext">${escapeHtml(g.poNumber)}</span></td>
            <td>${escapeHtml(g.supplierName)}</td>
            <td class="mono">${escapeHtml(g.rejectedSummary)}</td>
            <td>${escapeHtml(g.notes || '-')}</td>
          </tr>`,
          )
          .join('');

  const stRows =
    params.stocktakeVariances.length === 0
      ? `<tr><td colspan="5" class="empty-row">Tidak ditemukan selisih (variance) pada sesi stocktake.</td></tr>`
      : params.stocktakeVariances
          .map(
            (v) => `
          <tr>
            <td class="mono">${escapeHtml(v.stNumber)}</td>
            <td><span class="mono"><strong>${escapeHtml(v.sku)}</strong></span><span class="subtext">${escapeHtml(v.name)}</span></td>
            <td class="mono">${escapeHtml(v.binCode)}</td>
            <td class="num mono">${formatNumberID(v.systemQty)} / ${v.physicalQty !== null ? formatNumberID(v.physicalQty) : '-'}</td>
            <td class="num mono"><strong>${v.varianceQty !== null ? formatNumberID(v.varianceQty) : '-'}</strong></td>
          </tr>`,
          )
          .join('');

  const invRows =
    params.discrepancyInvoices.length === 0
      ? `<tr><td colspan="4" class="empty-row">Tidak ada invoice berstatus DISCREPANCY.</td></tr>`
      : params.discrepancyInvoices
          .map(
            (inv) => `
          <tr>
            <td class="mono"><strong>${escapeHtml(inv.invoiceNumber)}</strong><span class="subtext">${escapeHtml(inv.poNumber)} / ${escapeHtml(inv.grnNumber)}</span></td>
            <td>${escapeHtml(inv.supplierName)}</td>
            <td class="num mono"><strong>${formatCurrencyIDR(inv.invoiceAmount)}</strong></td>
            <td>${escapeHtml(inv.notes || inv.paymentStatus)}</td>
          </tr>`,
          )
          .join('');

  const bodyHtml = `
    <div class="kpi-strip">
      <div class="kpi-box"><div class="kpi-label">Stok Kritis</div><div class="kpi-val mono">${params.lowStockItems.length}</div></div>
      <div class="kpi-box"><div class="kpi-label">GRN Reject</div><div class="kpi-val mono">${params.rejectedGrns.length}</div></div>
      <div class="kpi-box"><div class="kpi-label">Selisih Stocktake</div><div class="kpi-val mono">${params.stocktakeVariances.length}</div></div>
      <div class="kpi-box"><div class="kpi-label">Selisih Invoice</div><div class="kpi-val mono">${params.discrepancyInvoices.length}</div></div>
    </div>

    <div class="section-title">1. Item Di Bawah Stok Minimum</div>
    <table class="data-table">
      <thead>
        <tr>
          <th>SKU &amp; Nama Item</th>
          <th class="num" style="width:90px;">Min. Stok</th>
          <th class="num" style="width:75px;">On Hand</th>
          <th class="num" style="width:75px;">Tersedia</th>
          <th class="num" style="width:75px;">Defisit</th>
        </tr>
      </thead>
      <tbody>${lowStockRows}</tbody>
    </table>

    <div class="section-title">2. Discrepancy Penerimaan (GRN Reject)</div>
    <table class="data-table">
      <thead>
        <tr>
          <th style="width:130px;">No. GRN / PO</th>
          <th style="width:150px;">Vendor</th>
          <th style="width:155px;">Item Ditolak</th>
          <th>Alasan Penolakan</th>
        </tr>
      </thead>
      <tbody>${grnRows}</tbody>
    </table>

    <div class="section-title">3. Selisih Stocktake (Audit Fisik)</div>
    <table class="data-table">
      <thead>
        <tr>
          <th style="width:115px;">No. Stocktake</th>
          <th>SKU &amp; Nama Item</th>
          <th style="width:75px;">Bin</th>
          <th class="num" style="width:95px;">Sistem / Fisik</th>
          <th class="num" style="width:70px;">Selisih</th>
        </tr>
      </thead>
      <tbody>${stRows}</tbody>
    </table>

    <div class="section-title">4. Discrepancy 3-Way Match Invoice</div>
    <table class="data-table">
      <thead>
        <tr>
          <th style="width:145px;">No. Invoice / PO</th>
          <th style="width:150px;">Vendor</th>
          <th class="num" style="width:105px;">Nominal</th>
          <th>Keterangan</th>
        </tr>
      </thead>
      <tbody>${invRows}</tbody>
    </table>`;

  const html = buildDocumentShell({
    docTitle: 'Laporan Operasional & Discrepancy',
    docNumber: reportNo,
    metaLeft: [
      ['Jenis Laporan', 'Monitoring Stok & Selisih Operasional'],
      ['Periode Snapshot', formatDateTimeID(new Date().toISOString())],
    ],
    metaRight: [
      ['Sumber Data', 'WMS MTI — Live Database'],
      ['Total Temuan', `${params.lowStockItems.length + params.rejectedGrns.length + params.stocktakeVariances.length + params.discrepancyInvoices.length} baris`],
    ],
    bodyHtml,
    signatures: [
      { role: 'Disusun Oleh', subtitle: 'Operasional Gudang' },
      { role: 'Diperiksa Oleh', subtitle: 'Warehouse Manager' },
      { role: 'Diketahui Oleh', subtitle: 'Finance / Manajemen' },
    ],
  });

  printHtmlDocument(html);
}

export function printFormalTableReport(params: {
  title: string;
  reportCode: string;
  periodLabel: string;
  filterSummary: string;
  preparedBy?: string;
  columns: Array<{ label: string; align?: 'left' | 'right' | 'center' }>;
  rows: string[][];
  footerRow?: string[];
}) {
  const theadCells = params.columns
    .map(
      (c) =>
        `<th class="${c.align === 'right' ? 'num' : c.align === 'center' ? 'center' : ''}">${escapeHtml(c.label)}</th>`,
    )
    .join('');

  const tbodyRows =
    params.rows.length > 0
      ? params.rows
          .map(
            (r) =>
              `<tr>${r
                .map((cell, idx) => {
                  const align = params.columns[idx]?.align;
                  const cls = align === 'right' ? 'num mono' : align === 'center' ? 'center' : '';
                  return `<td class="${cls}">${escapeHtml(cell)}</td>`;
                })
                .join('')}</tr>`,
          )
          .join('')
      : `<tr><td colspan="${params.columns.length}" class="center" style="padding:18px;color:#6b7280;">Tidak ada data pada filter &amp; periode terpilih.</td></tr>`;

  const tfootHtml = params.footerRow
    ? `<tr class="total-row">${params.footerRow
        .map((cell, idx) => {
          const align = params.columns[idx]?.align;
          const cls = align === 'right' ? 'num mono' : align === 'center' ? 'center' : '';
          return `<td class="${cls}">${escapeHtml(cell)}</td>`;
        })
        .join('')}</tr>`
    : '';

  const bodyHtml = `
    <table class="data-table">
      <thead><tr>${theadCells}</tr></thead>
      <tbody>${tbodyRows}${tfootHtml}</tbody>
    </table>`;

  const html = buildDocumentShell({
    docTitle: params.title,
    docNumber: `${params.reportCode}-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`,
    metaLeft: [
      ['Periode Laporan', params.periodLabel],
      ['Filter Aktif', params.filterSummary],
    ],
    metaRight: [
      ['Tanggal Cetak', formatDateTimeID(new Date().toISOString())],
      ['Jumlah Baris', `${params.rows.length} baris data`],
    ],
    bodyHtml,
    signatures: [
      { role: 'Disiapkan Oleh', subtitle: params.preparedBy || 'Admin Gudang' },
      { role: 'Diperiksa Oleh', subtitle: 'Warehouse Manager' },
      { role: 'Mengetahui', subtitle: 'Manajemen / Pimpinan' },
    ],
  });

  printHtmlDocument(html);
}
