import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

/**
 * Pure Node.js generator for valid PNG images & PDF documents used by prisma/seed.ts.
 * Produces real binary files that pass magic-byte validation, render natively in browsers,
 * and persist to both local disk (storage/uploads/documents) and MariaDB document_blobs.
 */

// ---------------------------------------------------------------------------
// CRC32 + PNG Encoder (zero external dependencies)
// ---------------------------------------------------------------------------
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodeRgbPng(width: number, height: number, rgb: Uint8Array): Buffer {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB color type
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter type None
    raw.set(rgb.subarray(y * stride, (y + 1) * stride), rowStart + 1);
  }

  const compressed = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

type RGB = [number, number, number];

function fillRect(
  rgb: Uint8Array,
  w: number,
  h: number,
  x0: number,
  y0: number,
  rw: number,
  rh: number,
  color: RGB,
) {
  const xStart = Math.max(0, Math.floor(x0));
  const yStart = Math.max(0, Math.floor(y0));
  const xEnd = Math.min(w, Math.floor(x0 + rw));
  const yEnd = Math.min(h, Math.floor(y0 + rh));
  for (let y = yStart; y < yEnd; y++) {
    for (let x = xStart; x < xEnd; x++) {
      const idx = (y * w + x) * 3;
      rgb[idx] = color[0];
      rgb[idx + 1] = color[1];
      rgb[idx + 2] = color[2];
    }
  }
}

function fillCircle(
  rgb: Uint8Array,
  w: number,
  h: number,
  cx: number,
  cy: number,
  r: number,
  color: RGB,
) {
  const r2 = r * r;
  const xStart = Math.max(0, Math.floor(cx - r));
  const yStart = Math.max(0, Math.floor(cy - r));
  const xEnd = Math.min(w - 1, Math.ceil(cx + r));
  const yEnd = Math.min(h - 1, Math.ceil(cy + r));
  for (let y = yStart; y <= yEnd; y++) {
    for (let x = xStart; x <= xEnd; x++) {
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy <= r2) {
        const idx = (y * w + x) * 3;
        rgb[idx] = color[0];
        rgb[idx + 1] = color[1];
        rgb[idx + 2] = color[2];
      }
    }
  }
}

function drawThickLine(
  rgb: Uint8Array,
  w: number,
  h: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  radius: number,
  color: RGB,
) {
  const dist = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(1, Math.ceil(dist));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    fillCircle(rgb, w, h, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, radius, color);
  }
}

export type SampleImageKind =
  | 'VEHICLE'
  | 'PART_BOLT'
  | 'PART_BRAKE'
  | 'PART_FILTER'
  | 'PART_BATTERY'
  | 'PART_OIL'
  | 'PART_BELT'
  | 'WO_BEFORE'
  | 'WO_AFTER'
  | 'GRN_INSPECTION';

/**
 * Generates a crisp 420x280 PNG visual representing a sparepart, vehicle unit,
 * or timestamped Workshop BEFORE/AFTER camera evidence photo.
 */
export function generateSamplePng(kind: SampleImageKind): Buffer {
  const w = 420;
  const h = 280;
  const rgb = new Uint8Array(w * h * 3);

  // Base clean light-slate canvas
  fillRect(rgb, w, h, 0, 0, w, h, [241, 245, 249]);

  // Subtle card frame
  fillRect(rgb, w, h, 14, 14, w - 28, h - 28, [255, 255, 255]);

  const headerColors: Record<SampleImageKind, RGB> = {
    VEHICLE: [37, 99, 235],       // Corporate Blue
    PART_BOLT: [51, 65, 85],      // Steel Slate
    PART_BRAKE: [220, 38, 38],    // Brake Red
    PART_FILTER: [14, 116, 144],  // Industrial Cyan
    PART_BATTERY: [217, 119, 6],  // Battery Amber
    PART_OIL: [21, 128, 61],      // Lubricant Green
    PART_BELT: [79, 70, 229],     // Indigo
    WO_BEFORE: [217, 119, 6],     // Amber Before
    WO_AFTER: [5, 150, 105],      // Emerald After
    GRN_INSPECTION: [37, 99, 235],
  };

  const accent = headerColors[kind];

  // Top accent bar
  fillRect(rgb, w, h, 14, 14, w - 28, 34, accent);
  // Subtle accent dots on header (resembles camera/catalog tag)
  fillCircle(rgb, w, h, 32, 31, 6, [255, 255, 255]);
  fillRect(rgb, w, h, 46, 27, 110, 8, [255, 255, 255]);
  fillRect(rgb, w, h, w - 92, 26, 62, 10, [255, 255, 255]);

  const cx = Math.floor(w / 2);
  const cy = 148;

  if (kind === 'VEHICLE') {
    // Stylized truck / commercial EV silhouette
    fillRect(rgb, w, h, 92, 105, 155, 68, [37, 99, 235]);
    fillRect(rgb, w, h, 247, 122, 74, 51, [30, 64, 175]);
    fillRect(rgb, w, h, 260, 130, 46, 22, [219, 234, 254]); // windshield
    fillRect(rgb, w, h, 86, 173, 244, 10, [51, 65, 85]); // chassis
    fillCircle(rgb, w, h, 132, 185, 22, [15, 23, 42]);
    fillCircle(rgb, w, h, 132, 185, 10, [203, 213, 225]);
    fillCircle(rgb, w, h, 286, 185, 22, [15, 23, 42]);
    fillCircle(rgb, w, h, 286, 185, 10, [203, 213, 225]);
  } else if (kind === 'PART_BOLT') {
    // Hex nut / hub bolt visual
    fillCircle(rgb, w, h, cx, cy, 56, [71, 85, 105]);
    fillCircle(rgb, w, h, cx, cy, 42, [148, 163, 184]);
    fillCircle(rgb, w, h, cx, cy, 24, [241, 245, 249]);
    for (let a = 0; a < 6; a++) {
      const ang = (a * Math.PI) / 3;
      fillCircle(rgb, w, h, cx + Math.cos(ang) * 48, cy + Math.sin(ang) * 48, 8, [30, 41, 59]);
    }
  } else if (kind === 'PART_BRAKE') {
    // Ventilated disc brake + caliper
    fillCircle(rgb, w, h, cx - 10, cy, 58, [100, 116, 139]);
    fillCircle(rgb, w, h, cx - 10, cy, 46, [203, 213, 225]);
    fillCircle(rgb, w, h, cx - 10, cy, 18, [51, 65, 85]);
    fillRect(rgb, w, h, cx + 22, cy - 36, 36, 72, [220, 38, 38]);
  } else if (kind === 'PART_FILTER') {
    // Cylindrical oil filter canister
    fillRect(rgb, w, h, cx - 42, cy - 52, 84, 104, [14, 116, 144]);
    fillRect(rgb, w, h, cx - 42, cy - 52, 84, 16, [15, 23, 42]);
    fillRect(rgb, w, h, cx - 32, cy - 20, 64, 34, [224, 242, 254]);
    fillRect(rgb, w, h, cx - 22, cy - 10, 44, 6, [14, 116, 144]);
    fillRect(rgb, w, h, cx - 16, cy + 2, 32, 5, [14, 116, 144]);
  } else if (kind === 'PART_BATTERY') {
    // Heavy duty battery block + terminals
    fillRect(rgb, w, h, cx - 64, cy - 36, 128, 82, [30, 41, 59]);
    fillRect(rgb, w, h, cx - 48, cy - 50, 20, 14, [220, 38, 38]);
    fillRect(rgb, w, h, cx + 28, cy - 50, 20, 14, [37, 99, 235]);
    fillRect(rgb, w, h, cx - 50, cy - 16, 100, 42, [245, 158, 11]);
    fillRect(rgb, w, h, cx - 12, cy - 4, 24, 6, [30, 41, 59]);
    fillRect(rgb, w, h, cx - 3, cy - 13, 6, 24, [30, 41, 59]);
  } else if (kind === 'PART_OIL') {
    // Oil jerrycan
    fillRect(rgb, w, h, cx - 46, cy - 40, 92, 96, [21, 128, 61]);
    fillRect(rgb, w, h, cx - 34, cy - 54, 28, 14, [15, 23, 42]);
    fillRect(rgb, w, h, cx + 10, cy - 30, 22, 30, [255, 255, 255]);
    fillRect(rgb, w, h, cx - 32, cy + 2, 64, 36, [254, 240, 138]);
  } else if (kind === 'PART_BELT') {
    // Serpentine belt loop + pulleys
    drawThickLine(rgb, w, h, cx - 60, cy, cx + 60, cy - 28, 9, [30, 41, 59]);
    drawThickLine(rgb, w, h, cx - 60, cy, cx + 60, cy + 28, 9, [30, 41, 59]);
    drawThickLine(rgb, w, h, cx + 60, cy - 28, cx + 60, cy + 28, 9, [30, 41, 59]);
    fillCircle(rgb, w, h, cx - 60, cy, 24, [79, 70, 229]);
    fillCircle(rgb, w, h, cx - 60, cy, 10, [255, 255, 255]);
    fillCircle(rgb, w, h, cx + 60, cy - 24, 18, [100, 116, 139]);
    fillCircle(rgb, w, h, cx + 60, cy + 24, 18, [100, 116, 139]);
  } else if (kind === 'WO_BEFORE' || kind === 'WO_AFTER') {
    // Workshop camera evidence photo (engine bay / wheel hub + dark camera watermark strip)
    fillRect(rgb, w, h, 24, 56, w - 48, 166, kind === 'WO_BEFORE' ? [254, 243, 199] : [209, 250, 229]);
    // Mechanical assembly diagram inside photo frame
    fillCircle(rgb, w, h, cx - 45, 136, 40, [71, 85, 105]);
    fillCircle(rgb, w, h, cx - 45, 136, 18, [226, 232, 240]);
    fillRect(rgb, w, h, cx + 10, 104, 88, 64, [51, 65, 85]);
    fillCircle(rgb, w, h, cx + 54, 136, 20, kind === 'WO_BEFORE' ? [217, 119, 6] : [16, 185, 129]);
    if (kind === 'WO_AFTER') {
      // Checkmark overlay on AFTER photo
      drawThickLine(rgb, w, h, cx + 44, 136, cx + 52, 144, 3, [255, 255, 255]);
      drawThickLine(rgb, w, h, cx + 52, 144, cx + 66, 128, 3, [255, 255, 255]);
    }
    // Dark camera watermark footer bar
    fillRect(rgb, w, h, 14, h - 52, w - 28, 38, [15, 23, 42]);
    fillRect(rgb, w, h, 26, h - 41, 76, 16, accent);
    fillRect(rgb, w, h, 114, h - 38, 160, 5, [248, 250, 252]);
    fillRect(rgb, w, h, 114, h - 28, 120, 4, [148, 163, 184]);
    return encodeRgbPng(w, h, rgb);
  } else {
    // GRN Inspection pallet boxes
    fillRect(rgb, w, h, cx - 72, cy - 34, 62, 62, [217, 119, 6]);
    fillRect(rgb, w, h, cx - 2, cy - 34, 62, 62, [180, 83, 9]);
    fillRect(rgb, w, h, cx - 42, cy - 72, 62, 42, [245, 158, 11]);
    fillRect(rgb, w, h, cx - 80, cy + 32, 152, 14, [71, 85, 105]);
  }

  // Clean bottom metadata strip
  fillRect(rgb, w, h, 14, h - 42, w - 28, 28, [248, 250, 252]);
  fillRect(rgb, w, h, 28, h - 31, 96, 6, [148, 163, 184]);
  fillRect(rgb, w, h, w - 106, h - 31, 78, 6, accent);

  return encodeRgbPng(w, h, rgb);
}

/**
 * Generates a realistic handwritten-style signature PNG encoded as data:image/png;base64,...
 * for Work Order BAST dual signatures (Mechanic & PIC Lokasi).
 */
export function generateSignatureDataUrl(variant: 'mechanic' | 'pic'): string {
  const w = 320;
  const h = 110;
  const rgb = new Uint8Array(w * h * 3);
  fillRect(rgb, w, h, 0, 0, w, h, [255, 255, 255]);

  const ink: RGB = [15, 23, 42];
  const points: Array<[number, number]> =
    variant === 'mechanic'
      ? [
          [42, 74],
          [66, 26],
          [82, 76],
          [104, 42],
          [122, 68],
          [148, 44],
          [166, 66],
          [194, 48],
          [228, 62],
          [272, 54],
        ]
      : [
          [48, 68],
          [78, 30],
          [94, 72],
          [126, 36],
          [154, 70],
          [184, 38],
          [206, 66],
          [242, 52],
          [278, 64],
        ];

  for (let i = 0; i < points.length - 1; i++) {
    drawThickLine(
      rgb,
      w,
      h,
      points[i][0],
      points[i][1],
      points[i + 1][0],
      points[i + 1][1],
      2.2,
      ink,
    );
  }
  // Signature flourish underline
  drawThickLine(rgb, w, h, 52, 86, 264, 80, 1.5, [37, 99, 235]);

  const pngBuf = encodeRgbPng(w, h, rgb);
  return `data:image/png;base64,${pngBuf.toString('base64')}`;
}

// ---------------------------------------------------------------------------
// Valid Multi-Line PDF 1.4 Generator (opens natively in all PDF viewers)
// ---------------------------------------------------------------------------
function escapePdfText(text: string): string {
  return text
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

export function generateSamplePdf(title: string, subtitle: string, lines: string[]): Buffer {
  const contentLines: string[] = [
    'BT',
    '/F1 16 Tf',
    '48 770 Td',
    `(${escapePdfText(title)}) Tj`,
    '/F1 10 Tf',
    '0 -22 Td',
    `(${escapePdfText(subtitle)}) Tj`,
    '0 -18 Td',
    '(--------------------------------------------------------------------------------) Tj',
    '/F1 10 Tf',
  ];

  for (const line of lines) {
    contentLines.push('0 -16 Td');
    contentLines.push(`(${escapePdfText(line)}) Tj`);
  }

  contentLines.push('0 -28 Td');
  contentLines.push('(Dokumen digital resmi generated oleh WMS MTI · Warehouse Management System.) Tj');
  contentLines.push('ET');

  const streamBody = contentLines.join('\n');
  const streamLen = Buffer.byteLength(streamBody, 'ascii');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    `5 0 obj\n<< /Length ${streamLen} >>\nstream\n${streamBody}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'ascii'));
    pdf += obj;
  }

  const xrefPos = Buffer.byteLength(pdf, 'ascii');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;

  return Buffer.from(pdf, 'ascii');
}

export function getSeedStorageRoot(): string {
  if (process.env.STORAGE_DIR) {
    return path.resolve(process.env.STORAGE_DIR);
  }
  // Works whether seed.ts is invoked from repo root or apps/api
  const cwd = process.cwd();
  if (fs.existsSync(path.join(cwd, 'apps', 'api', 'storage', 'uploads'))) {
    return path.resolve(cwd, 'apps', 'api', 'storage', 'uploads');
  }
  return path.resolve(cwd, 'storage', 'uploads');
}

export function writeSeedFileToDisk(
  ext: '.png' | '.pdf',
  buffer: Buffer,
  existingRelativePath?: string,
): string {
  const root = getSeedStorageRoot();
  const relativePath =
    existingRelativePath && existingRelativePath.startsWith('documents/')
      ? existingRelativePath
      : `documents/${crypto.randomUUID()}${ext}`;
  const fullPath = path.resolve(root, relativePath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, buffer);
  return relativePath;
}
