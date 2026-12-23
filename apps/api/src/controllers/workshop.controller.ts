import crypto from 'node:crypto';
import { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { ItemType, ItemUnitStatus, Prisma, WorkOrderStatus } from '@prisma/client';
import {
  AddWorkOrderItemInput,
  AddWorkOrderItemsPayload,
  CreateWorkOrderInput,
  UpdateWorkOrderStatusInput,
  WorkOrderQuery,
} from '@wms/shared';
import { getItemPricesBatch } from '../lib/barrack-settings';
import { prisma } from '../lib/prisma';
import { AppError } from '../middlewares/error.middleware';
import { inventoryService } from '../services/inventory.service';
import { buildPaginationMeta, sendSuccess } from '../utils/response';
import { ensureUnitProfilesTable } from './item-units.controller';

const WO_INCLUDE = {
  customer: { select: { id: true, code: true, name: true } },
  itemUnit: {
    select: {
      id: true,
      vinNo: true,
      engineNo: true,
      color: true,
      currentStatus: true,
      item: { select: { id: true, sku: true, name: true } },
    },
  },
  mechanic: { select: { id: true, username: true, fullName: true } },
  items: {
    include: {
      item: { select: { id: true, sku: true, name: true, itemType: true, trackingMode: true } },
      bin: { select: { id: true, code: true, name: true } },
    },
  },
} satisfies Prisma.WorkOrderInclude;

function generateWoNumber(): string {
  const now = new Date();
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `WO-${stamp}-${rand}`;
}

export async function listWorkOrderAssignees(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 25) || 25));
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const skip = (page - 1) * limit;

    const where: Prisma.UserWhereInput = {
      isActive: true,
      role: { code: { not: 'BARRACK_PIC' } },
      ...(search
        ? {
            OR: [
              { fullName: { contains: search } },
              { username: { contains: search } },
              { role: { name: { contains: search } } },
            ],
          }
        : {}),
    };

    const [users, total] = await Promise.all([
      prisma.user.findMany({
        where,
        select: {
          id: true,
          username: true,
          fullName: true,
          role: { select: { code: true, name: true } },
        },
        skip,
        take: limit,
        orderBy: { fullName: 'asc' },
      }),
      prisma.user.count({ where }),
    ]);

    // Prioritize MECHANIC role first so mechanics appear at the top of the assignment picker
    users.sort((a, b) => {
      const aMech = a.role.code === 'MECHANIC' ? 1 : 0;
      const bMech = b.role.code === 'MECHANIC' ? 1 : 0;
      if (bMech !== aMech) return bMech - aMech;
      return a.fullName.localeCompare(b.fullName);
    });

    sendSuccess(res, users, { meta: buildPaginationMeta(page, limit, total) });
  } catch (error) {
    next(error);
  }
}

let woWorkflowTablesReady = false;

async function ensureWoWorkflowTables(): Promise<void> {
  if (woWorkflowTablesReady) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS wo_part_requests (
      id CHAR(36) NOT NULL PRIMARY KEY,
      wo_id CHAR(36) NOT NULL,
      item_id CHAR(36) NOT NULL,
      qty_requested DECIMAL(18, 4) NOT NULL,
      notes VARCHAR(255) NULL,
      status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
      requested_by CHAR(36) NOT NULL,
      issued_by CHAR(36) NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      issued_at DATETIME(3) NULL,
      INDEX idx_wo_pr_wo (wo_id),
      INDEX idx_wo_pr_status (status)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS wo_evidences (
      id CHAR(36) NOT NULL PRIMARY KEY,
      wo_id CHAR(36) NOT NULL,
      document_id CHAR(36) NOT NULL,
      stage VARCHAR(20) NOT NULL,
      caption VARCHAR(255) NULL,
      uploaded_by CHAR(36) NOT NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      INDEX idx_wo_ev_wo (wo_id),
      INDEX idx_wo_ev_stage (wo_id, stage)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS wo_suggested_parts (
      id CHAR(36) NOT NULL PRIMARY KEY,
      wo_id CHAR(36) NOT NULL,
      item_id CHAR(36) NOT NULL,
      qty_requested DECIMAL(18, 4) NOT NULL,
      notes VARCHAR(255) NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      INDEX idx_wo_sp_wo (wo_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS wo_signatures (
      wo_id CHAR(36) NOT NULL PRIMARY KEY,
      mechanic_signer_name VARCHAR(160) NULL,
      mechanic_signature LONGTEXT NULL,
      mechanic_signed_at DATETIME(3) NULL,
      barrack_signer_name VARCHAR(160) NULL,
      barrack_signature LONGTEXT NULL,
      barrack_signed_at DATETIME(3) NULL,
      updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  woWorkflowTablesReady = true;
}

interface RawSuggestedPartRow {
  id: string;
  wo_id: string;
  item_id: string;
  qty_requested: Prisma.Decimal | string | number;
  notes: string | null;
  created_at: Date;
}

interface RawSignatureRow {
  wo_id: string;
  mechanic_signer_name: string | null;
  mechanic_signature: string | null;
  mechanic_signed_at: Date | null;
  barrack_signer_name: string | null;
  barrack_signature: string | null;
  barrack_signed_at: Date | null;
}

interface RawPartRequestRow {
  id: string;
  wo_id: string;
  item_id: string;
  qty_requested: Prisma.Decimal | string | number;
  notes: string | null;
  status: string;
  requested_by: string;
  issued_by: string | null;
  created_at: Date;
  issued_at: Date | null;
}

interface RawEvidenceRow {
  id: string;
  wo_id: string;
  document_id: string;
  stage: string;
  caption: string | null;
  uploaded_by: string;
  created_at: Date;
}

const WAREHOUSE_ROLES = new Set(['SUPER_ADMIN', 'WAREHOUSE_MANAGER', 'WAREHOUSE_STAFF']);
const MECHANIC_ROLES = new Set(['SUPER_ADMIN', 'MECHANIC', 'WAREHOUSE_MANAGER']);

const RequestPartsBodySchema = z.object({
  items: z
    .array(
      z.object({
        itemId: z.string().uuid('Item ID harus valid'),
        qtyRequested: z.coerce.number().positive('Qty permintaan harus > 0'),
        notes: z.string().trim().max(255).optional().nullable(),
      }),
    )
    .min(1, 'Minimal 1 part wajib diajukan')
    .max(50),
});

const IssuePartsBodySchema = z.object({
  items: z
    .array(
      z.object({
        requestId: z.string().uuid('Request ID harus valid'),
        binId: z.string().uuid('Bin ID wajib dipilih').optional().nullable(),
        batchNo: z.string().trim().max(80).optional().default(''),
        qtyIssued: z.coerce.number().positive('Qty serah terima harus > 0'),
        unitPrice: z.coerce.number().min(0, 'Harga satuan tidak boleh negatif').default(0),
      }),
    )
    .min(1, 'Minimal 1 permintaan part wajib diproses'),
});

const AddEvidenceBodySchema = z.object({
  documentId: z.string().uuid('Document ID harus valid'),
  stage: z.enum(['BEFORE', 'AFTER']),
  caption: z.string().trim().max(255).optional().nullable(),
});

const SaveSignaturesBodySchema = z.object({
  mechanicSignerName: z.string().trim().min(1, 'Nama Mekanik / PIC WO wajib diisi').max(160),
  mechanicSignature: z
    .string()
    .min(20, 'Tanda tangan Mekanik wajib diisi')
    .max(500_000)
    .refine((v) => v.startsWith('data:image/'), 'Format tanda tangan Mekanik harus berupa gambar'),
  barrackSignerName: z.string().trim().min(1, 'Nama PIC Lokasi penerima wajib diisi').max(160),
  barrackSignature: z
    .string()
    .min(20, 'Tanda tangan PIC Lokasi wajib diisi')
    .max(500_000)
    .refine((v) => v.startsWith('data:image/'), 'Format tanda tangan PIC Lokasi harus berupa gambar'),
});

async function enrichWorkOrders<
  T extends {
    id: string;
    itemUnit?: { id: string } | null;
    items?: Array<{ unitPrice?: Prisma.Decimal | string | number | null } & Record<string, unknown>>;
  },
>(wos: T[], reqUser?: Request['user']) {
  await Promise.all([ensureWoWorkflowTables(), ensureUnitProfilesTable()]);
  if (wos.length === 0) return [];

  const hidePrice = reqUser?.role.code === 'BARRACK_PIC' && !reqUser.barrackShowPrice;
  const woIds = wos.map((w) => w.id);
  const unitIds = Array.from(new Set(wos.map((w) => w.itemUnit?.id).filter((x): x is string => Boolean(x))));

  const [reqRows, evRows, suggestedRows, sigRows, plateRows] = await Promise.all([
    prisma.$queryRaw<RawPartRequestRow[]>`
      SELECT id, wo_id, item_id, qty_requested, notes, status, requested_by, issued_by, created_at, issued_at
      FROM wo_part_requests
      WHERE wo_id IN (${Prisma.join(woIds)})
      ORDER BY created_at ASC
    `,
    prisma.$queryRaw<RawEvidenceRow[]>`
      SELECT id, wo_id, document_id, stage, caption, uploaded_by, created_at
      FROM wo_evidences
      WHERE wo_id IN (${Prisma.join(woIds)})
      ORDER BY created_at ASC
    `,
    prisma.$queryRaw<RawSuggestedPartRow[]>`
      SELECT id, wo_id, item_id, qty_requested, notes, created_at
      FROM wo_suggested_parts
      WHERE wo_id IN (${Prisma.join(woIds)})
      ORDER BY created_at ASC
    `,
    prisma.$queryRaw<RawSignatureRow[]>`
      SELECT wo_id, mechanic_signer_name, mechanic_signature, mechanic_signed_at, barrack_signer_name, barrack_signature, barrack_signed_at
      FROM wo_signatures
      WHERE wo_id IN (${Prisma.join(woIds)})
    `,
    unitIds.length > 0
      ? prisma.$queryRaw<Array<{ unit_id: string; plate_number: string | null }>>`
          SELECT unit_id, plate_number FROM item_unit_profiles WHERE unit_id IN (${Prisma.join(unitIds)})
        `
      : Promise.resolve([]),
  ]);

  const itemIds = Array.from(
    new Set([...reqRows.map((r) => r.item_id), ...suggestedRows.map((s) => s.item_id)]),
  );
  const docIds = Array.from(new Set(evRows.map((e) => e.document_id)));
  const userIds = Array.from(
    new Set([
      ...reqRows.map((r) => r.requested_by),
      ...reqRows.map((r) => r.issued_by).filter((x): x is string => Boolean(x)),
      ...evRows.map((e) => e.uploaded_by),
    ]),
  );

  const [items, docs, users, priceMap] = await Promise.all([
    itemIds.length > 0
      ? prisma.item.findMany({
          where: { id: { in: itemIds } },
          select: { id: true, sku: true, barcode: true, name: true, itemType: true, uom: { select: { code: true } } },
        })
      : Promise.resolve([]),
    docIds.length > 0
      ? prisma.documentAttachment.findMany({
          where: { id: { in: docIds } },
          select: { id: true, originalName: true, mimeType: true, fileSize: true },
        })
      : Promise.resolve([]),
    userIds.length > 0
      ? prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, fullName: true },
        })
      : Promise.resolve([]),
    hidePrice ? Promise.resolve(new Map<string, number>()) : getItemPricesBatch(itemIds),
  ]);

  const itemById = new Map(items.map((i) => [i.id, i]));
  const docById = new Map(docs.map((d) => [d.id, d]));
  const userById = new Map(users.map((u) => [u.id, u]));
  const plateByUnit = new Map(plateRows.map((p) => [p.unit_id, p.plate_number]));
  const sigByWo = new Map(sigRows.map((s) => [s.wo_id, s]));

  const reqByWo = new Map<string, Array<Record<string, unknown>>>();
  for (const r of reqRows) {
    const it = itemById.get(r.item_id);
    if (!it) continue;
    const list = reqByWo.get(r.wo_id) ?? [];
    list.push({
      id: r.id,
      itemId: r.item_id,
      qtyRequested: Number(r.qty_requested),
      notes: r.notes,
      status: r.status,
      requestedByName: userById.get(r.requested_by)?.fullName ?? '-',
      issuedByName: r.issued_by ? (userById.get(r.issued_by)?.fullName ?? '-') : null,
      createdAt: r.created_at,
      issuedAt: r.issued_at,
      item: {
        id: it.id,
        sku: it.sku,
        barcode: it.barcode ?? null,
        name: it.name,
        itemType: it.itemType,
        uomCode: it.uom.code,
        defaultPrice: hidePrice || it.itemType === 'CBU_UNIT' ? null : (priceMap.get(it.id) ?? 0),
      },
    });
    reqByWo.set(r.wo_id, list);
  }

  const suggestedByWo = new Map<string, Array<Record<string, unknown>>>();
  for (const s of suggestedRows) {
    const it = itemById.get(s.item_id);
    if (!it) continue;
    const list = suggestedByWo.get(s.wo_id) ?? [];
    list.push({
      id: s.id,
      itemId: s.item_id,
      qtyRequested: Number(s.qty_requested),
      notes: s.notes,
      createdAt: s.created_at,
      item: {
        id: it.id,
        sku: it.sku,
        barcode: it.barcode ?? null,
        name: it.name,
        itemType: it.itemType,
        uomCode: it.uom.code,
        defaultPrice: hidePrice || it.itemType === 'CBU_UNIT' ? null : (priceMap.get(it.id) ?? 0),
      },
    });
    suggestedByWo.set(s.wo_id, list);
  }

  const evByWo = new Map<string, Array<Record<string, unknown>>>();
  for (const e of evRows) {
    const doc = docById.get(e.document_id);
    const list = evByWo.get(e.wo_id) ?? [];
    list.push({
      id: e.id,
      documentId: e.document_id,
      stage: e.stage as 'BEFORE' | 'AFTER',
      caption: e.caption,
      uploadedByName: userById.get(e.uploaded_by)?.fullName ?? '-',
      createdAt: e.created_at,
      originalName: doc?.originalName ?? 'foto.jpg',
      mimeType: doc?.mimeType ?? 'image/jpeg',
    });
    evByWo.set(e.wo_id, list);
  }

  return wos.map((w) => {
    const sig = sigByWo.get(w.id);
    const enrichedUnit = w.itemUnit
      ? { ...w.itemUnit, plateNumber: plateByUnit.get(w.itemUnit.id) ?? null }
      : w.itemUnit;
    const maskedItems = hidePrice && Array.isArray(w.items)
      ? w.items.map((it) => ({ ...it, unitPrice: null }))
      : w.items;

    return {
      ...w,
      itemUnit: enrichedUnit,
      ...(maskedItems !== undefined ? { items: maskedItems } : {}),
      partRequests: reqByWo.get(w.id) ?? [],
      suggestedParts: suggestedByWo.get(w.id) ?? [],
      evidences: evByWo.get(w.id) ?? [],
      signatures: sig
        ? {
            mechanicSignerName: sig.mechanic_signer_name,
            mechanicSignature: sig.mechanic_signature,
            mechanicSignedAt: sig.mechanic_signed_at,
            barrackSignerName: sig.barrack_signer_name,
            barrackSignature: sig.barrack_signature,
            barrackSignedAt: sig.barrack_signed_at,
          }
        : null,
      pricesHidden: hidePrice,
    };
  });
}

export async function listWorkOrders(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { page, limit, search, sortBy, sortOrder, customerId, mechanicId, status } =
      req.query as unknown as WorkOrderQuery;
    const skip = (page - 1) * limit;

    await ensureUnitProfilesTable();
    let plateMatchedUnitIds: string[] = [];
    if (search && search.trim().length > 0) {
      const likePattern = `%${search.trim()}%`;
      const matched = await prisma.$queryRaw<Array<{ unit_id: string }>>`
        SELECT unit_id FROM item_unit_profiles WHERE plate_number LIKE ${likePattern}
      `;
      plateMatchedUnitIds = matched.map((m) => m.unit_id);
    }

    const isBarrackPic = req.user?.role.code === 'BARRACK_PIC';
    const effectiveCustomerId = isBarrackPic ? (req.user?.customerId ?? '__UNBOUND__') : customerId;

    const where: Prisma.WorkOrderWhereInput = {
      ...(effectiveCustomerId ? { customerId: effectiveCustomerId } : {}),
      ...(mechanicId ? { mechanicId } : {}),
      ...(status ? { status } : {}),
      ...(search
        ? {
            OR: [
              { woNumber: { contains: search } },
              { customer: { name: { contains: search } } },
              { itemUnit: { vinNo: { contains: search } } },
              ...(plateMatchedUnitIds.length > 0 ? [{ itemUnitId: { in: plateMatchedUnitIds } }] : []),
            ],
          }
        : {}),
    };

    const allowedSortFields = new Set(['woNumber', 'status', 'createdAt']);
    const orderField = sortBy && allowedSortFields.has(sortBy) ? sortBy : 'createdAt';

    const [items, total] = await Promise.all([
      prisma.workOrder.findMany({
        where,
        include: WO_INCLUDE,
        skip,
        take: limit,
        orderBy: { [orderField]: sortOrder },
      }),
      prisma.workOrder.count({ where }),
    ]);

    const enriched = await enrichWorkOrders(items, req.user);
    sendSuccess(res, enriched, { meta: buildPaginationMeta(page, limit, total) });
  } catch (error) {
    next(error);
  }
}

export async function getWorkOrderById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const wo = await prisma.workOrder.findUnique({ where: { id }, include: WO_INCLUDE });
    if (!wo) {
      throw new AppError(404, 'Work Order tidak ditemukan.');
    }
    if (req.user?.role.code === 'BARRACK_PIC' && wo.customerId !== req.user.customerId) {
      throw new AppError(403, 'Anda hanya dapat melihat Work Order milik lokasi/site Anda.');
    }
    const [enriched] = await enrichWorkOrders([wo], req.user);
    sendSuccess(res, enriched);
  } catch (error) {
    next(error);
  }
}

export async function createWorkOrder(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = req.body as CreateWorkOrderInput;
    const isBarrackPic = req.user?.role.code === 'BARRACK_PIC';

    let resolvedCustomerId = body.customerId;
    if (isBarrackPic) {
      if (!req.user?.customerId) {
        throw new AppError(400, 'Akun PIC Lokasi Anda belum terhubung ke Lokasi/Site manapun. Hubungi Admin.');
      }
      resolvedCustomerId = req.user.customerId;
    } else if (!resolvedCustomerId && body.itemUnitId) {
      const unit = await prisma.itemUnit.findUnique({
        where: { id: body.itemUnitId },
        select: { customerId: true },
      });
      if (unit?.customerId) resolvedCustomerId = unit.customerId;
    }

    if (!resolvedCustomerId) {
      throw new AppError(400, 'Lokasi / Site wajib dipilih.');
    }

    const wo = await prisma.workOrder.create({
      data: {
        woNumber: body.woNumber || generateWoNumber(),
        itemUnitId: body.itemUnitId ?? null,
        customerId: resolvedCustomerId,
        mechanicId: isBarrackPic ? null : (body.mechanicId ?? null),
        complaintNotes: body.complaintNotes ?? null,
        status: WorkOrderStatus.OPEN,
      },
      include: WO_INCLUDE,
    });

    if (body.itemUnitId) {
      await prisma.itemUnit.update({
        where: { id: body.itemUnitId },
        data: { currentStatus: ItemUnitStatus.IN_SERVICE },
      });
    }

    if (body.suggestedParts && body.suggestedParts.length > 0) {
      await ensureWoWorkflowTables();
      for (const sp of body.suggestedParts) {
        const spId = crypto.randomUUID();
        await prisma.$executeRaw`
          INSERT INTO wo_suggested_parts (id, wo_id, item_id, qty_requested, notes, created_at)
          VALUES (${spId}, ${wo.id}, ${sp.itemId}, ${sp.qtyRequested}, ${sp.notes ?? null}, NOW(3))
        `;
      }
    }

    const [enriched] = await enrichWorkOrders([wo], req.user);
    sendSuccess(res, enriched, { statusCode: 201, message: 'Work Order berhasil dibuat.' });
  } catch (error) {
    next(error);
  }
}

/**
 * Mechanic requests parts from Warehouse -> creates PENDING part requests & moves WO to WAITING_PARTS.
 */
export async function requestWorkOrderParts(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const roleCode = req.user!.role.code;
    if (!MECHANIC_ROLES.has(roleCode)) {
      throw new AppError(403, 'Hanya Mekanik / Supervisor Bengkel yang dapat mengajukan permintaan part.');
    }

    const parsed = RequestPartsBodySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, parsed.error.errors[0]?.message || 'Payload permintaan part tidak valid.');
    }

    const wo = await prisma.workOrder.findUnique({ where: { id } });
    if (!wo) throw new AppError(404, 'Work Order tidak ditemukan.');
    if (wo.status === WorkOrderStatus.COMPLETED) {
      throw new AppError(409, 'Work Order sudah COMPLETED dan tidak dapat meminta part lagi.');
    }

    await ensureWoWorkflowTables();

    const itemIds = Array.from(new Set(parsed.data.items.map((x) => x.itemId)));
    const foundItems = await prisma.item.findMany({
      where: { id: { in: itemIds } },
      select: { id: true, sku: true },
    });
    if (foundItems.length !== itemIds.length) {
      throw new AppError(404, 'Sebagian SKU yang diajukan tidak ditemukan di Master Item.');
    }

    for (const entry of parsed.data.items) {
      const reqId = crypto.randomUUID();
      await prisma.$executeRaw`
        INSERT INTO wo_part_requests (id, wo_id, item_id, qty_requested, notes, status, requested_by, created_at)
        VALUES (${reqId}, ${id}, ${entry.itemId}, ${entry.qtyRequested}, ${entry.notes ?? null}, 'PENDING', ${req.user!.id}, NOW(3))
      `;
    }

    // Automatically transition OPEN or IN_PROGRESS -> WAITING_PARTS so Warehouse Staff gets notified
    const updated = await prisma.workOrder.update({
      where: { id },
      data: { status: WorkOrderStatus.WAITING_PARTS },
      include: WO_INCLUDE,
    });

    const [enriched] = await enrichWorkOrders([updated], req.user);
    sendSuccess(res, enriched, {
      statusCode: 201,
      message: `${parsed.data.items.length} permintaan part dikirim ke Staff Gudang (Status: WAITING_PARTS).`,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Warehouse Staff issues requested parts -> deducts stock via inventoryService, records wo_items,
 * marks requests ISSUED, and transitions WAITING_PARTS -> IN_PROGRESS.
 */
export async function issueWorkOrderPartRequests(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const roleCode = req.user!.role.code;
    if (!WAREHOUSE_ROLES.has(roleCode)) {
      throw new AppError(403, 'Hanya Staff Gudang / Warehouse Manager yang dapat menyerahkan part dari gudang.');
    }

    const parsed = IssuePartsBodySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, parsed.error.errors[0]?.message || 'Payload serah terima part tidak valid.');
    }

    const wo = await prisma.workOrder.findUnique({ where: { id } });
    if (!wo) throw new AppError(404, 'Work Order tidak ditemukan.');
    if (wo.status === WorkOrderStatus.COMPLETED) {
      throw new AppError(409, 'Work Order sudah COMPLETED.');
    }

    await ensureWoWorkflowTables();

    const reqIds = parsed.data.items.map((x) => x.requestId);
    const dbReqs = await prisma.$queryRaw<RawPartRequestRow[]>`
      SELECT id, wo_id, item_id, qty_requested, notes, status, requested_by, issued_by, created_at, issued_at
      FROM wo_part_requests
      WHERE wo_id = ${id} AND id IN (${Prisma.join(reqIds)}) AND status = 'PENDING'
    `;
    const reqMap = new Map(dbReqs.map((r) => [r.id, r]));

    if (dbReqs.length !== parsed.data.items.length) {
      throw new AppError(400, 'Sebagian permintaan part sudah pernah diserahkan atau tidak valid.');
    }

    const itemIds = Array.from(new Set(dbReqs.map((r) => r.item_id)));
    const dbItems = await prisma.item.findMany({
      where: { id: { in: itemIds } },
      select: { id: true, sku: true, itemType: true },
    });
    const itemMap = new Map(dbItems.map((i) => [i.id, i]));

    // Pre-validate binId for all non-service parts
    for (const entry of parsed.data.items) {
      const pr = reqMap.get(entry.requestId)!;
      const it = itemMap.get(pr.item_id);
      if (!it) throw new AppError(404, 'Item tidak ditemukan.');
      if (it.itemType !== ItemType.SERVICE_LTS && !entry.binId) {
        throw new AppError(400, `Bin sumber wajib dipilih untuk part "${it.sku}".`);
      }
    }

    for (const entry of parsed.data.items) {
      const pr = reqMap.get(entry.requestId)!;
      const it = itemMap.get(pr.item_id)!;
      const isService = it.itemType === ItemType.SERVICE_LTS;

      if (!isService) {
        await inventoryService.recordMovement({
          itemId: pr.item_id,
          binId: entry.binId!,
          direction: 'OUT',
          qty: entry.qtyIssued,
          batchNo: entry.batchNo || null,
          referenceType: 'WORK_ORDER',
          referenceId: wo.woNumber,
          userId: req.user!.id,
          outboundUnitStatus: ItemUnitStatus.IN_SERVICE,
          notes: `Serah terima part ke Mekanik (${wo.woNumber})`,
        });
      }

      await prisma.woItem.create({
        data: {
          woId: id,
          itemId: pr.item_id,
          batchNo: isService ? '' : (entry.batchNo ?? ''),
          binId: isService ? null : (entry.binId ?? null),
          qtyUsed: new Prisma.Decimal(entry.qtyIssued),
          unitPrice: new Prisma.Decimal(entry.unitPrice),
        },
      });

      await prisma.$executeRaw`
        UPDATE wo_part_requests
        SET status = 'ISSUED', issued_by = ${req.user!.id}, issued_at = NOW(3)
        WHERE id = ${entry.requestId}
      `;
    }

    // Check if any PENDING requests remain; if all issued, move WO -> IN_PROGRESS
    const remaining = await prisma.$queryRaw<Array<{ cnt: bigint | number }>>`
      SELECT COUNT(*) AS cnt FROM wo_part_requests WHERE wo_id = ${id} AND status = 'PENDING'
    `;
    const pendingLeft = Number(remaining[0]?.cnt ?? 0);

    const updated = await prisma.workOrder.update({
      where: { id },
      data: {
        status: pendingLeft === 0 ? WorkOrderStatus.IN_PROGRESS : WorkOrderStatus.WAITING_PARTS,
      },
      include: WO_INCLUDE,
    });

    const [enriched] = await enrichWorkOrders([updated], req.user);
    sendSuccess(res, enriched, {
      message:
        pendingLeft === 0
          ? 'Seluruh sparepart berhasil diserahkan dan stok dipotong. Status WO kini IN_PROGRESS (Penanggung Jawab: Mekanik).'
          : `Sebagian sparepart diserahkan. Masih ada ${pendingLeft} permintaan part menunggu gudang.`,
    });
  } catch (error) {
    next(error);
  }
}

export async function addWorkOrderEvidence(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const roleCode = req.user!.role.code;
    if (!MECHANIC_ROLES.has(roleCode)) {
      throw new AppError(403, 'Hanya Mekanik / Supervisor Bengkel yang dapat mengambil foto Before & After.');
    }
    const parsed = AddEvidenceBodySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, parsed.error.errors[0]?.message || 'Data bukti foto tidak valid.');
    }

    const wo = await prisma.workOrder.findUnique({ where: { id } });
    if (!wo) throw new AppError(404, 'Work Order tidak ditemukan.');
    if (wo.status === WorkOrderStatus.COMPLETED) {
      throw new AppError(409, 'Work Order yang sudah COMPLETED tidak dapat diubah dokumentasinya.');
    }

    await ensureWoWorkflowTables();
    const evId = crypto.randomUUID();
    await prisma.$executeRaw`
      INSERT INTO wo_evidences (id, wo_id, document_id, stage, caption, uploaded_by, created_at)
      VALUES (${evId}, ${id}, ${parsed.data.documentId}, ${parsed.data.stage}, ${parsed.data.caption ?? null}, ${req.user!.id}, NOW(3))
    `;

    const refreshed = await prisma.workOrder.findUniqueOrThrow({ where: { id }, include: WO_INCLUDE });
    const [enriched] = await enrichWorkOrders([refreshed], req.user);
    sendSuccess(res, enriched, {
      statusCode: 201,
      message: `Foto ${parsed.data.stage} berhasil dilampirkan ke Work Order.`,
    });
  } catch (error) {
    next(error);
  }
}

export async function deleteWorkOrderEvidence(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id, evidenceId } = req.params as { id: string; evidenceId: string };
    const roleCode = req.user!.role.code;
    if (!MECHANIC_ROLES.has(roleCode)) {
      throw new AppError(403, 'Hanya Mekanik / Supervisor Bengkel yang dapat menghapus foto Before & After.');
    }
    const wo = await prisma.workOrder.findUnique({ where: { id } });
    if (!wo) throw new AppError(404, 'Work Order tidak ditemukan.');
    if (wo.status === WorkOrderStatus.COMPLETED) {
      throw new AppError(409, 'Foto pada Work Order COMPLETED tidak dapat dihapus.');
    }

    await ensureWoWorkflowTables();
    await prisma.$executeRaw`
      DELETE FROM wo_evidences WHERE id = ${evidenceId} AND wo_id = ${id}
    `;

    const refreshed = await prisma.workOrder.findUniqueOrThrow({ where: { id }, include: WO_INCLUDE });
    const [enriched] = await enrichWorkOrders([refreshed], req.user);
    sendSuccess(res, enriched, { message: 'Foto bukti berhasil dihapus.' });
  } catch (error) {
    next(error);
  }
}

export async function addWorkOrderItem(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const roleCode = req.user!.role.code;
    if (!MECHANIC_ROLES.has(roleCode) && !WAREHOUSE_ROLES.has(roleCode)) {
      throw new AppError(403, 'Hanya Mekanik atau Staff Gudang yang dapat menambahkan part/jasa ke Work Order.');
    }
    const body = req.body as AddWorkOrderItemsPayload;
    const isBatch = 'items' in body;
    const entries: AddWorkOrderItemInput[] = isBatch ? body.items : [body];

    const wo = await prisma.workOrder.findUnique({ where: { id } });
    if (!wo) {
      throw new AppError(404, 'Work Order tidak ditemukan.');
    }
    if (wo.status === WorkOrderStatus.COMPLETED) {
      throw new AppError(409, 'Work Order yang sudah COMPLETED tidak dapat ditambah item.');
    }

    // Pre-validate all items before mutating stock
    const uniqueItemIds = Array.from(new Set(entries.map((e) => e.itemId)));
    const dbItems = await prisma.item.findMany({
      where: { id: { in: uniqueItemIds } },
      select: { id: true, itemType: true, sku: true, name: true },
    });
    const itemMap = new Map(dbItems.map((it) => [it.id, it]));

    for (let idx = 0; idx < entries.length; idx++) {
      const entry = entries[idx];
      const item = itemMap.get(entry.itemId);
      if (!item) {
        throw new AppError(404, `Item pada baris #${idx + 1} tidak ditemukan.`);
      }
      if (item.itemType !== ItemType.SERVICE_LTS && !entry.binId) {
        throw new AppError(
          400,
          `Bin sumber wajib diisi untuk sparepart/consumable "${item.sku}" (baris #${idx + 1}).`,
        );
      }
    }

    const createdItems = [];
    for (const entry of entries) {
      const item = itemMap.get(entry.itemId)!;
      const isService = item.itemType === ItemType.SERVICE_LTS;

      if (!isService) {
        await inventoryService.recordMovement({
          itemId: entry.itemId,
          binId: entry.binId!,
          direction: 'OUT',
          qty: entry.qtyUsed,
          batchNo: entry.batchNo || null,
          referenceType: 'WORK_ORDER',
          referenceId: wo.woNumber,
          userId: req.user!.id,
          outboundUnitStatus: ItemUnitStatus.IN_SERVICE,
          notes: `Pemakaian Work Order ${wo.woNumber}`,
        });
      }

      const woItem = await prisma.woItem.create({
        data: {
          woId: id,
          itemId: entry.itemId,
          batchNo: isService ? '' : (entry.batchNo ?? ''),
          binId: isService ? null : (entry.binId ?? null),
          qtyUsed: new Prisma.Decimal(entry.qtyUsed),
          unitPrice: new Prisma.Decimal(entry.unitPrice),
        },
        include: {
          item: { select: { id: true, sku: true, name: true, itemType: true } },
          bin: { select: { id: true, code: true, name: true } },
        },
      });
      createdItems.push(woItem);
    }

    sendSuccess(res, isBatch ? createdItems : createdItems[0], {
      statusCode: 201,
      message: isBatch
        ? `${createdItems.length} sparepart/jasa berhasil ditambahkan ke Work Order.`
        : itemMap.get(entries[0].itemId)?.itemType === ItemType.SERVICE_LTS
          ? 'Jasa service (LTS) berhasil ditambahkan ke Work Order.'
          : 'Pemakaian sparepart berhasil dicatat dan stok gudang telah dipotong.',
    });
  } catch (error) {
    next(error);
  }
}

export async function updateWorkOrderStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const body = req.body as UpdateWorkOrderStatusInput;
    const roleCode = req.user!.role.code;

    const existing = await prisma.workOrder.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError(404, 'Work Order tidak ditemukan.');
    }

    const fromStatus = existing.status;
    const toStatus = body.status;

    // Enforce strict sequential workflow & role ownership when status changes
    if (toStatus !== fromStatus) {
      if (fromStatus === WorkOrderStatus.COMPLETED) {
        throw new AppError(409, 'Work Order yang sudah COMPLETED tidak dapat diubah statusnya.');
      }

      const allowedTransitions: Record<WorkOrderStatus, WorkOrderStatus[]> = {
        [WorkOrderStatus.OPEN]: [WorkOrderStatus.WAITING_PARTS, WorkOrderStatus.IN_PROGRESS],
        [WorkOrderStatus.WAITING_PARTS]: [WorkOrderStatus.IN_PROGRESS],
        [WorkOrderStatus.IN_PROGRESS]: [WorkOrderStatus.WAITING_PARTS, WorkOrderStatus.COMPLETED],
        [WorkOrderStatus.COMPLETED]: [],
      };

      if (!allowedTransitions[fromStatus].includes(toStatus)) {
        throw new AppError(
          400,
          `Transisi status tidak diizinkan: ${fromStatus} → ${toStatus}. Ikuti alur OPEN → WAITING_PARTS → IN_PROGRESS → COMPLETED.`,
        );
      }

      // Role checks per transition
      if (fromStatus === WorkOrderStatus.WAITING_PARTS && toStatus === WorkOrderStatus.IN_PROGRESS) {
        if (!WAREHOUSE_ROLES.has(roleCode)) {
          throw new AppError(
            403,
            'Hanya Staff Gudang / Warehouse Manager yang dapat menyerahkan part dan mengubah status dari WAITING_PARTS ke IN_PROGRESS.',
          );
        }
      } else if (toStatus === WorkOrderStatus.WAITING_PARTS || toStatus === WorkOrderStatus.COMPLETED) {
        if (!MECHANIC_ROLES.has(roleCode)) {
          throw new AppError(
            403,
            'Hanya Mekanik / Supervisor Bengkel yang dapat mengajukan part atau menyelesaikan Work Order.',
          );
        }
      }

      // Strict Before & After photo documentation required before COMPLETED (Opsi 2)
      if (toStatus === WorkOrderStatus.COMPLETED) {
        await ensureWoWorkflowTables();
        const [evCounts, pendingReqs, sigRows] = await Promise.all([
          prisma.$queryRaw<Array<{ stage: string; cnt: bigint | number }>>`
            SELECT stage, COUNT(*) AS cnt FROM wo_evidences WHERE wo_id = ${id} GROUP BY stage
          `,
          prisma.$queryRaw<Array<{ cnt: bigint | number }>>`
            SELECT COUNT(*) AS cnt FROM wo_part_requests WHERE wo_id = ${id} AND status = 'PENDING'
          `,
          prisma.$queryRaw<RawSignatureRow[]>`
            SELECT wo_id, mechanic_signer_name, mechanic_signature, mechanic_signed_at, barrack_signer_name, barrack_signature, barrack_signed_at
            FROM wo_signatures
            WHERE wo_id = ${id}
            LIMIT 1
          `,
        ]);

        const pendingCount = Number(pendingReqs[0]?.cnt ?? 0);
        if (pendingCount > 0) {
          throw new AppError(
            400,
            `Masih ada ${pendingCount} permintaan part yang belum diserahkan Staff Gudang. Selesaikan serah terima dulu sebelum COMPLETED.`,
          );
        }

        const beforeCount = Number(evCounts.find((e) => e.stage === 'BEFORE')?.cnt ?? 0);
        const afterCount = Number(evCounts.find((e) => e.stage === 'AFTER')?.cnt ?? 0);
        if (beforeCount < 1 || afterCount < 1) {
          const missing: string[] = [];
          if (beforeCount < 1) missing.push('Foto BEFORE');
          if (afterCount < 1) missing.push('Foto AFTER');
          throw new AppError(
            400,
            `Dokumentasi belum lengkap! Wajib ambil minimal 1 ${missing.join(' dan 1 ')} dengan kamera langsung sebelum menyelesaikan Work Order.`,
          );
        }

        const sig = sigRows[0];
        if (!sig?.mechanic_signature || !sig?.barrack_signature) {
          throw new AppError(
            400,
            'Berita Acara Serah Terima belum lengkap! Wajib mengisi Tanda Tangan Mekanik/PIC WO dan Tanda Tangan PIC Lokasi sebelum menyelesaikan Work Order.',
          );
        }
      }
    }

    const updated = await prisma.workOrder.update({
      where: { id },
      data: {
        status: toStatus,
        ...(body.mechanicId !== undefined
          ? body.mechanicId
            ? { mechanic: { connect: { id: body.mechanicId } } }
            : { mechanic: { disconnect: true } }
          : {}),
      },
      include: WO_INCLUDE,
    });

    // Auto-sync Unit CBU status: IN_SERVICE while active WO exists, Normal (IN_STOCK) once all WOs completed
    if (updated.itemUnitId) {
      if (toStatus === WorkOrderStatus.COMPLETED) {
        const otherActiveWo = await prisma.workOrder.count({
          where: {
            itemUnitId: updated.itemUnitId,
            status: { not: WorkOrderStatus.COMPLETED },
          },
        });
        if (otherActiveWo === 0) {
          await prisma.itemUnit.update({
            where: { id: updated.itemUnitId },
            data: { currentStatus: ItemUnitStatus.IN_STOCK },
          });
        }
      } else {
        await prisma.itemUnit.update({
          where: { id: updated.itemUnitId },
          data: { currentStatus: ItemUnitStatus.IN_SERVICE },
        });
      }
    }

    const [enriched] = await enrichWorkOrders([updated], req.user);
    sendSuccess(res, enriched, { message: 'Work Order berhasil diperbarui.' });
  } catch (error) {
    next(error);
  }
}

/**
 * Save dual digital signatures (Mechanic/WO PIC + Barrack PIC) captured on Mechanic's device.
 */
export async function saveWorkOrderSignatures(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const roleCode = req.user!.role.code;
    if (!MECHANIC_ROLES.has(roleCode)) {
      throw new AppError(403, 'Hanya Mekanik / Supervisor Bengkel yang dapat menyimpan tanda tangan BAST.');
    }

    const parsed = SaveSignaturesBodySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, parsed.error.errors[0]?.message || 'Data tanda tangan tidak valid.');
    }

    const wo = await prisma.workOrder.findUnique({ where: { id } });
    if (!wo) throw new AppError(404, 'Work Order tidak ditemukan.');
    if (wo.status === WorkOrderStatus.COMPLETED) {
      throw new AppError(409, 'Work Order sudah COMPLETED dan tanda tangan tidak dapat diubah.');
    }

    await ensureWoWorkflowTables();
    await prisma.$executeRaw`
      INSERT INTO wo_signatures (
        wo_id,
        mechanic_signer_name,
        mechanic_signature,
        mechanic_signed_at,
        barrack_signer_name,
        barrack_signature,
        barrack_signed_at,
        updated_at
      )
      VALUES (
        ${id},
        ${parsed.data.mechanicSignerName},
        ${parsed.data.mechanicSignature},
        NOW(3),
        ${parsed.data.barrackSignerName},
        ${parsed.data.barrackSignature},
        NOW(3),
        NOW(3)
      )
      ON DUPLICATE KEY UPDATE
        mechanic_signer_name = ${parsed.data.mechanicSignerName},
        mechanic_signature = ${parsed.data.mechanicSignature},
        mechanic_signed_at = NOW(3),
        barrack_signer_name = ${parsed.data.barrackSignerName},
        barrack_signature = ${parsed.data.barrackSignature},
        barrack_signed_at = NOW(3),
        updated_at = NOW(3)
    `;

    const refreshed = await prisma.workOrder.findUnique({ where: { id }, include: WO_INCLUDE });
    const [enriched] = await enrichWorkOrders([refreshed!], req.user);
    sendSuccess(res, enriched, { message: 'Tanda tangan BAST (Mekanik & PIC Lokasi) berhasil disimpan.' });
  } catch (error) {
    next(error);
  }
}
