import crypto from 'node:crypto';
import { NextFunction, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { AppError } from '../middlewares/error.middleware';
import { inventoryService } from '../services/inventory.service';
import { buildPaginationMeta, sendSuccess } from '../utils/response';

let outboundTablesReady = false;

async function ensureOutboundMovementTables(): Promise<void> {
  if (outboundTablesReady) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS outbound_movements (
      id CHAR(36) NOT NULL PRIMARY KEY,
      movement_number VARCHAR(60) NOT NULL UNIQUE,
      movement_kind VARCHAR(30) NOT NULL,
      destination_type VARCHAR(30) NOT NULL,
      destination_ref VARCHAR(120) NULL,
      vendor_id CHAR(36) NULL,
      customer_id CHAR(36) NULL,
      shipped_date DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      notes TEXT NULL,
      created_by CHAR(36) NOT NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      INDEX idx_om_kind (movement_kind),
      INDEX idx_om_created (created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS outbound_movement_items (
      id CHAR(36) NOT NULL PRIMARY KEY,
      movement_id CHAR(36) NOT NULL,
      item_id CHAR(36) NOT NULL,
      bin_id CHAR(36) NOT NULL,
      batch_no VARCHAR(80) NOT NULL DEFAULT '',
      qty DECIMAL(18, 4) NOT NULL,
      reason VARCHAR(60) NULL,
      notes VARCHAR(255) NULL,
      INDEX idx_omi_movement (movement_id),
      INDEX idx_omi_item (item_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  outboundTablesReady = true;
}

interface RawOutboundMovementRow {
  id: string;
  movement_number: string;
  movement_kind: 'DIRECT_OUTBOUND' | 'RETURN';
  destination_type: string;
  destination_ref: string | null;
  vendor_id: string | null;
  customer_id: string | null;
  shipped_date: Date;
  notes: string | null;
  created_by: string;
  created_at: Date;
}

interface RawOutboundItemRow {
  id: string;
  movement_id: string;
  item_id: string;
  bin_id: string;
  batch_no: string;
  qty: Prisma.Decimal | string | number;
  reason: string | null;
  notes: string | null;
}

const CreateOutboundMovementBodySchema = z.object({
  movementKind: z.enum(['DIRECT_OUTBOUND', 'RETURN']),
  destinationType: z.enum(['BARRACK', 'VENDOR', 'KEMENHAN', 'OTHER']),
  destinationRef: z.string().trim().max(120).optional().nullable(),
  vendorId: z.string().uuid().optional().nullable(),
  customerId: z.string().uuid().optional().nullable(),
  shippedDate: z.string().optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
  items: z
    .array(
      z.object({
        itemId: z.string().uuid('Item ID wajib dipilih'),
        binId: z.string().uuid('Bin sumber wajib dipilih'),
        batchNo: z.string().trim().max(80).optional().default(''),
        qty: z.coerce.number().positive('Qty harus lebih dari 0'),
        reason: z.string().trim().max(60).optional().nullable(),
        notes: z.string().trim().max(255).optional().nullable(),
      }),
    )
    .min(1, 'Minimal 1 baris barang wajib diisi')
    .max(100),
});

function generateOutboundNumber(kind: 'DIRECT_OUTBOUND' | 'RETURN'): string {
  const now = new Date();
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${kind === 'RETURN' ? 'RTO' : 'OUT'}-${stamp}-${rand}`;
}

async function enrichOutboundMovements(rows: RawOutboundMovementRow[]) {
  if (rows.length === 0) return [];
  const movementIds = rows.map((r) => r.id);

  const itemRows = await prisma.$queryRaw<RawOutboundItemRow[]>`
    SELECT id, movement_id, item_id, bin_id, batch_no, qty, reason, notes
    FROM outbound_movement_items
    WHERE movement_id IN (${Prisma.join(movementIds)})
  `;

  const itemIds = Array.from(new Set(itemRows.map((i) => i.item_id)));
  const binIds = Array.from(new Set(itemRows.map((i) => i.bin_id)));
  const userIds = Array.from(new Set(rows.map((r) => r.created_by)));
  const vendorIds = Array.from(new Set(rows.map((r) => r.vendor_id).filter((x): x is string => Boolean(x))));
  const customerIds = Array.from(new Set(rows.map((r) => r.customer_id).filter((x): x is string => Boolean(x))));

  const [items, bins, users, vendors, customers] = await Promise.all([
    itemIds.length > 0
      ? prisma.item.findMany({
          where: { id: { in: itemIds } },
          select: { id: true, sku: true, name: true, itemType: true, uom: { select: { code: true } } },
        })
      : Promise.resolve([]),
    binIds.length > 0
      ? prisma.warehouseBin.findMany({
          where: { id: { in: binIds } },
          select: { id: true, code: true, warehouse: { select: { id: true, code: true, name: true } } },
        })
      : Promise.resolve([]),
    userIds.length > 0
      ? prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, fullName: true },
        })
      : Promise.resolve([]),
    vendorIds.length > 0
      ? prisma.vendor.findMany({
          where: { id: { in: vendorIds } },
          select: { id: true, code: true, name: true },
        })
      : Promise.resolve([]),
    customerIds.length > 0
      ? prisma.customer.findMany({
          where: { id: { in: customerIds } },
          select: { id: true, code: true, name: true },
        })
      : Promise.resolve([]),
  ]);

  const itemById = new Map(items.map((i) => [i.id, i]));
  const binById = new Map(bins.map((b) => [b.id, b]));
  const userById = new Map(users.map((u) => [u.id, u]));
  const vendorById = new Map(vendors.map((v) => [v.id, v]));
  const customerById = new Map(customers.map((c) => [c.id, c]));

  const itemsByMovement = new Map<string, Array<Record<string, unknown>>>();
  for (const ir of itemRows) {
    const it = itemById.get(ir.item_id);
    const bin = binById.get(ir.bin_id);
    const list = itemsByMovement.get(ir.movement_id) ?? [];
    list.push({
      id: ir.id,
      itemId: ir.item_id,
      binId: ir.bin_id,
      batchNo: ir.batch_no,
      qty: Number(ir.qty),
      reason: ir.reason,
      notes: ir.notes,
      item: it
        ? { id: it.id, sku: it.sku, name: it.name, itemType: it.itemType, uomCode: it.uom.code }
        : null,
      bin: bin ? { id: bin.id, code: bin.code, warehouse: bin.warehouse } : null,
    });
    itemsByMovement.set(ir.movement_id, list);
  }

  return rows.map((r) => {
    const lineItems = itemsByMovement.get(r.id) ?? [];
    const totalQty = lineItems.reduce((s, li) => s + Number(li.qty ?? 0), 0);
    return {
      id: r.id,
      movementNumber: r.movement_number,
      movementKind: r.movement_kind,
      destinationType: r.destination_type,
      destinationRef: r.destination_ref,
      shippedDate: r.shipped_date,
      notes: r.notes,
      createdAt: r.created_at,
      createdByName: userById.get(r.created_by)?.fullName ?? '-',
      vendor: r.vendor_id ? (vendorById.get(r.vendor_id) ?? null) : null,
      customer: r.customer_id ? (customerById.get(r.customer_id) ?? null) : null,
      itemCount: lineItems.length,
      totalQty,
      items: lineItems,
    };
  });
}

export async function listOutboundMovements(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await ensureOutboundMovementTables();
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 20) || 20));
    const skip = (page - 1) * limit;
    const movementKind =
      req.query.movementKind === 'DIRECT_OUTBOUND' || req.query.movementKind === 'RETURN'
        ? req.query.movementKind
        : null;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    const conditions: Prisma.Sql[] = [Prisma.sql`1 = 1`];
    if (movementKind) {
      conditions.push(Prisma.sql`movement_kind = ${movementKind}`);
    }
    if (search) {
      const like = `%${search}%`;
      conditions.push(
        Prisma.sql`(movement_number LIKE ${like} OR destination_ref LIKE ${like} OR notes LIKE ${like})`,
      );
    }

    const whereSql = Prisma.join(conditions, ' AND ');

    const [rows, countRows] = await Promise.all([
      prisma.$queryRaw<RawOutboundMovementRow[]>`
        SELECT id, movement_number, movement_kind, destination_type, destination_ref, vendor_id, customer_id, shipped_date, notes, created_by, created_at
        FROM outbound_movements
        WHERE ${whereSql}
        ORDER BY created_at DESC
        LIMIT ${limit} OFFSET ${skip}
      `,
      prisma.$queryRaw<Array<{ cnt: bigint | number }>>`
        SELECT COUNT(*) AS cnt FROM outbound_movements WHERE ${whereSql}
      `,
    ]);

    const total = Number(countRows[0]?.cnt ?? 0);
    const enriched = await enrichOutboundMovements(rows);
    sendSuccess(res, enriched, { meta: buildPaginationMeta(page, limit, total) });
  } catch (error) {
    next(error);
  }
}

export async function getOutboundMovementById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await ensureOutboundMovementTables();
    const { id } = req.params as { id: string };
    const rows = await prisma.$queryRaw<RawOutboundMovementRow[]>`
      SELECT id, movement_number, movement_kind, destination_type, destination_ref, vendor_id, customer_id, shipped_date, notes, created_by, created_at
      FROM outbound_movements
      WHERE id = ${id}
      LIMIT 1
    `;
    if (rows.length === 0) {
      throw new AppError(404, 'Dokumen Barang Keluar tidak ditemukan.');
    }
    const [enriched] = await enrichOutboundMovements(rows);
    sendSuccess(res, enriched);
  } catch (error) {
    next(error);
  }
}

export async function createOutboundMovement(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await ensureOutboundMovementTables();
    const parsed = CreateOutboundMovementBodySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, parsed.error.errors[0]?.message || 'Data barang keluar tidak valid.');
    }

    const body = parsed.data;
    const movementId = crypto.randomUUID();
    const movementNumber = generateOutboundNumber(body.movementKind);
    const shippedDate = body.shippedDate ? new Date(body.shippedDate) : new Date();
    const userId = req.user!.id;
    const isReturn = body.movementKind === 'RETURN';

    const referenceType = isReturn ? 'OUTBOUND_RETURN' : 'OUTBOUND_MOVEMENT';

    // Deduct stock via central inventoryService (allow QUARANTINE bin ONLY for RETURN to Vendor/Kemenhan)
    for (const line of body.items) {
      await inventoryService.recordMovement({
        itemId: line.itemId,
        binId: line.binId,
        direction: 'OUT',
        qty: line.qty,
        batchNo: line.batchNo || null,
        referenceType,
        referenceId: movementNumber,
        userId,
        allowQuarantineBin: isReturn,
        notes: isReturn
          ? `Retur Keluar (${line.reason || 'RETURN'}) ${movementNumber}${line.notes ? ` — ${line.notes}` : ''}`
          : `Barang Keluar (${body.destinationType}) ${movementNumber}${body.destinationRef ? ` · Ref: ${body.destinationRef}` : ''}`,
      });
    }

    await prisma.$executeRaw`
      INSERT INTO outbound_movements (
        id, movement_number, movement_kind, destination_type, destination_ref,
        vendor_id, customer_id, shipped_date, notes, created_by, created_at
      )
      VALUES (
        ${movementId}, ${movementNumber}, ${body.movementKind}, ${body.destinationType}, ${body.destinationRef ?? null},
        ${body.vendorId ?? null}, ${body.customerId ?? null}, ${shippedDate}, ${body.notes ?? null}, ${userId}, NOW(3)
      )
    `;

    for (const line of body.items) {
      const lineId = crypto.randomUUID();
      await prisma.$executeRaw`
        INSERT INTO outbound_movement_items (
          id, movement_id, item_id, bin_id, batch_no, qty, reason, notes
        )
        VALUES (
          ${lineId}, ${movementId}, ${line.itemId}, ${line.binId}, ${line.batchNo ?? ''},
          ${line.qty}, ${line.reason ?? null}, ${line.notes ?? null}
        )
      `;
    }

    const rows = await prisma.$queryRaw<RawOutboundMovementRow[]>`
      SELECT id, movement_number, movement_kind, destination_type, destination_ref, vendor_id, customer_id, shipped_date, notes, created_by, created_at
      FROM outbound_movements
      WHERE id = ${movementId}
      LIMIT 1
    `;
    const [enriched] = await enrichOutboundMovements(rows);

    sendSuccess(res, enriched, {
      statusCode: 201,
      message: isReturn
        ? `Retur Keluar ${movementNumber} berhasil dicatat dan stok telah dipotong.`
        : `Barang Keluar ${movementNumber} berhasil dicatat dan stok telah dipotong.`,
    });
  } catch (error) {
    next(error);
  }
}
