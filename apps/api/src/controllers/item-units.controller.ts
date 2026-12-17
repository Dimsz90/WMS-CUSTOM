import { NextFunction, Request, Response } from 'express';
import { ItemUnitStatus, Prisma, TrackingMode } from '@prisma/client';
import { CreateItemUnitInput, ItemUnitQuery, UpdateItemUnitInput } from '@wms/shared';
import { prisma } from '../lib/prisma';
import { AppError } from '../middlewares/error.middleware';
import { buildPaginationMeta, sendSuccess } from '../utils/response';

const UNIT_INCLUDE = {
  item: { select: { id: true, sku: true, name: true, itemType: true, trackingMode: true } },
  currentBin: {
    select: {
      id: true,
      code: true,
      warehouse: { select: { id: true, code: true, name: true } },
    },
  },
  customer: { select: { id: true, code: true, name: true } },
  _count: { select: { workOrders: true } },
} satisfies Prisma.ItemUnitInclude;

interface RawUnitProfileRow {
  unit_id: string;
  plate_number: string | null;
  site_location: string | null;
  operator_pic: string | null;
  odometer_km: Prisma.Decimal | string | number | null;
  hour_meter: Prisma.Decimal | string | number | null;
  initial_condition: string | null;
  condition_notes: string | null;
}

let unitProfilesTableReady = false;

export async function ensureUnitProfilesTable(): Promise<void> {
  if (unitProfilesTableReady) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS item_unit_profiles (
      unit_id CHAR(36) NOT NULL PRIMARY KEY,
      plate_number VARCHAR(32) NULL,
      site_location VARCHAR(160) NULL,
      operator_pic VARCHAR(120) NULL,
      odometer_km DECIMAL(14, 2) NULL,
      hour_meter DECIMAL(14, 2) NULL,
      initial_condition VARCHAR(30) NULL,
      condition_notes TEXT NULL,
      updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      INDEX idx_unit_profile_site (site_location),
      INDEX idx_unit_profile_plate (plate_number)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  // Ensure plate_number column exists on pre-existing tables (MariaDB/MySQL compatible)
  const colCheck = await prisma.$queryRaw<Array<{ cnt: bigint | number }>>`
    SELECT COUNT(*) AS cnt
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'item_unit_profiles'
      AND COLUMN_NAME = 'plate_number'
  `;
  if (Number(colCheck[0]?.cnt ?? 0) === 0) {
    await prisma.$executeRawUnsafe(`
      ALTER TABLE item_unit_profiles
      ADD COLUMN plate_number VARCHAR(32) NULL AFTER unit_id,
      ADD INDEX idx_unit_profile_plate (plate_number)
    `);
  }
  unitProfilesTableReady = true;
}

function formatProfile(row?: RawUnitProfileRow) {
  return {
    plateNumber: row?.plate_number ?? null,
    siteLocation: row?.site_location ?? null,
    operatorPic: row?.operator_pic ?? null,
    odometerKm: row?.odometer_km !== null && row?.odometer_km !== undefined ? Number(row.odometer_km) : null,
    hourMeter: row?.hour_meter !== null && row?.hour_meter !== undefined ? Number(row.hour_meter) : null,
    initialCondition: row?.initial_condition ?? null,
    conditionNotes: row?.condition_notes ?? null,
  };
}

async function upsertUnitProfile(
  unitId: string,
  data: {
    plateNumber?: string | null;
    siteLocation?: string | null;
    operatorPic?: string | null;
    odometerKm?: number | null;
    hourMeter?: number | null;
    initialCondition?: string | null;
    conditionNotes?: string | null;
  },
): Promise<void> {
  await ensureUnitProfilesTable();
  const existingRows = await prisma.$queryRaw<RawUnitProfileRow[]>`
    SELECT unit_id, plate_number, site_location, operator_pic, odometer_km, hour_meter, initial_condition, condition_notes
    FROM item_unit_profiles
    WHERE unit_id = ${unitId}
    LIMIT 1
  `;
  const prev = existingRows[0];
  const plateNumber =
    data.plateNumber !== undefined ? (data.plateNumber?.trim().toUpperCase() || null) : (prev?.plate_number ?? null);
  const siteLocation = data.siteLocation !== undefined ? (data.siteLocation?.trim() || null) : (prev?.site_location ?? null);
  const operatorPic = data.operatorPic !== undefined ? (data.operatorPic?.trim() || null) : (prev?.operator_pic ?? null);
  const odometerKm = data.odometerKm !== undefined ? data.odometerKm : (prev?.odometer_km !== null && prev?.odometer_km !== undefined ? Number(prev.odometer_km) : null);
  const hourMeter = data.hourMeter !== undefined ? data.hourMeter : (prev?.hour_meter !== null && prev?.hour_meter !== undefined ? Number(prev.hour_meter) : null);
  const initialCondition = data.initialCondition !== undefined ? (data.initialCondition || null) : (prev?.initial_condition ?? null);
  const conditionNotes = data.conditionNotes !== undefined ? (data.conditionNotes?.trim() || null) : (prev?.condition_notes ?? null);

  await prisma.$executeRaw`
    INSERT INTO item_unit_profiles (unit_id, plate_number, site_location, operator_pic, odometer_km, hour_meter, initial_condition, condition_notes, updated_at)
    VALUES (${unitId}, ${plateNumber}, ${siteLocation}, ${operatorPic}, ${odometerKm}, ${hourMeter}, ${initialCondition}, ${conditionNotes}, NOW(3))
    ON DUPLICATE KEY UPDATE
      plate_number = ${plateNumber},
      site_location = ${siteLocation},
      operator_pic = ${operatorPic},
      odometer_km = ${odometerKm},
      hour_meter = ${hourMeter},
      initial_condition = ${initialCondition},
      condition_notes = ${conditionNotes},
      updated_at = NOW(3)
  `;
}

export async function listItemUnits(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { page, limit, search, sortBy, sortOrder, itemId, currentStatus, customerId, siteLocation } =
      req.query as unknown as ItemUnitQuery;
    const skip = (page - 1) * limit;

    await ensureUnitProfilesTable();

    let siteFilteredIds: string[] | null = null;
    if (siteLocation && siteLocation.trim().length > 0) {
      const likePattern = `%${siteLocation.trim()}%`;
      const matched = await prisma.$queryRaw<Array<{ unit_id: string }>>`
        SELECT unit_id FROM item_unit_profiles WHERE site_location LIKE ${likePattern}
      `;
      siteFilteredIds = matched.map((m) => m.unit_id);
    }

    let searchMatchedProfileIds: string[] = [];
    if (search && search.trim().length > 0) {
      const likePattern = `%${search.trim()}%`;
      const matched = await prisma.$queryRaw<Array<{ unit_id: string }>>`
        SELECT unit_id FROM item_unit_profiles
        WHERE plate_number LIKE ${likePattern} OR site_location LIKE ${likePattern} OR operator_pic LIKE ${likePattern}
      `;
      searchMatchedProfileIds = matched.map((m) => m.unit_id);
    }

    const isBarrackPic = req.user?.role.code === 'BARRACK_PIC';
    const effectiveCustomerId = isBarrackPic ? (req.user?.customerId ?? '__UNBOUND__') : customerId;

    const where: Prisma.ItemUnitWhereInput = {
      ...(itemId ? { itemId } : {}),
      ...(currentStatus
        ? currentStatus === ItemUnitStatus.IN_SERVICE
          ? { currentStatus: ItemUnitStatus.IN_SERVICE }
          : { currentStatus: { not: ItemUnitStatus.IN_SERVICE } }
        : {}),
      ...(effectiveCustomerId ? { customerId: effectiveCustomerId } : {}),
      ...(siteFilteredIds !== null ? { id: { in: siteFilteredIds } } : {}),
      ...(search
        ? {
            OR: [
              { vinNo: { contains: search } },
              { engineNo: { contains: search } },
              { color: { contains: search } },
              { item: { sku: { contains: search } } },
              { item: { name: { contains: search } } },
              { customer: { name: { contains: search } } },
              ...(searchMatchedProfileIds.length > 0 ? [{ id: { in: searchMatchedProfileIds } }] : []),
            ],
          }
        : {}),
    };

    const allowedSortFields = new Set(['vinNo', 'currentStatus', 'productionYear', 'createdAt']);
    const orderField = sortBy && allowedSortFields.has(sortBy) ? sortBy : 'createdAt';

    const [items, total] = await Promise.all([
      prisma.itemUnit.findMany({
        where,
        include: UNIT_INCLUDE,
        skip,
        take: limit,
        orderBy: { [orderField]: sortOrder },
      }),
      prisma.itemUnit.count({ where }),
    ]);

    const profileMap = new Map<string, RawUnitProfileRow>();
    if (items.length > 0) {
      const unitIds = items.map((u) => u.id);
      const profileRows = await prisma.$queryRaw<RawUnitProfileRow[]>`
        SELECT unit_id, plate_number, site_location, operator_pic, odometer_km, hour_meter, initial_condition, condition_notes
        FROM item_unit_profiles
        WHERE unit_id IN (${Prisma.join(unitIds)})
      `;
      for (const r of profileRows) profileMap.set(r.unit_id, r);
    }

    const enriched = items.map((u) => ({
      ...u,
      ...formatProfile(profileMap.get(u.id)),
    }));

    sendSuccess(res, enriched, { meta: buildPaginationMeta(page, limit, total) });
  } catch (error) {
    next(error);
  }
}

export async function getItemUnitById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    await ensureUnitProfilesTable();

    const [unit, profileRows] = await Promise.all([
      prisma.itemUnit.findUnique({
        where: { id },
        include: {
          ...UNIT_INCLUDE,
          workOrders: {
            orderBy: { createdAt: 'desc' },
            include: {
              customer: { select: { id: true, code: true, name: true } },
              mechanic: { select: { id: true, fullName: true } },
              items: {
                include: {
                  item: { select: { sku: true, name: true, itemType: true } },
                },
              },
            },
          },
        },
      }),
      prisma.$queryRaw<RawUnitProfileRow[]>`
        SELECT unit_id, plate_number, site_location, operator_pic, odometer_km, hour_meter, initial_condition, condition_notes
        FROM item_unit_profiles
        WHERE unit_id = ${id}
        LIMIT 1
      `,
    ]);

    if (!unit) {
      throw new AppError(404, 'Unit VIN tidak ditemukan.');
    }

    if (req.user?.role.code === 'BARRACK_PIC' && unit.customerId !== req.user.customerId) {
      throw new AppError(403, 'Anda hanya dapat melihat unit CBU milik barak/satuan Anda.');
    }

    sendSuccess(res, { ...unit, ...formatProfile(profileRows[0]) });
  } catch (error) {
    next(error);
  }
}

export async function createItemUnit(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = req.body as CreateItemUnitInput;

    const item = await prisma.item.findUnique({
      where: { id: body.itemId },
      select: { id: true, trackingMode: true, sku: true },
    });
    if (!item) {
      throw new AppError(404, 'Item tidak ditemukan.');
    }
    if (item.trackingMode !== TrackingMode.SERIAL_VIN) {
      throw new AppError(400, `Item ${item.sku} tidak menggunakan mode pelacakan SERIAL_VIN.`);
    }

    const unit = await prisma.itemUnit.create({
      data: {
        itemId: body.itemId,
        vinNo: body.vinNo,
        engineNo: body.engineNo ?? null,
        color: body.color ?? null,
        productionYear: body.productionYear ?? null,
        customerId: body.customerId ?? null,
        currentStatus: ItemUnitStatus.IN_STOCK,
      },
      include: UNIT_INCLUDE,
    });

    await upsertUnitProfile(unit.id, {
      plateNumber: body.plateNumber,
      siteLocation: body.siteLocation,
      operatorPic: body.operatorPic,
      odometerKm: body.odometerKm,
      hourMeter: body.hourMeter,
      initialCondition: body.initialCondition,
      conditionNotes: body.conditionNotes,
    });

    sendSuccess(
      res,
      {
        ...unit,
        plateNumber: body.plateNumber?.trim().toUpperCase() || null,
        siteLocation: body.siteLocation ?? null,
        operatorPic: body.operatorPic ?? null,
        odometerKm: body.odometerKm ?? null,
        hourMeter: body.hourMeter ?? null,
        initialCondition: body.initialCondition ?? null,
        conditionNotes: body.conditionNotes ?? null,
      },
      { statusCode: 201, message: 'Unit CBU (VIN) berhasil didaftarkan.' },
    );
  } catch (error) {
    next(error);
  }
}

export async function updateItemUnit(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const body = req.body as UpdateItemUnitInput;

    const unit = await prisma.itemUnit.update({
      where: { id },
      data: {
        ...(body.engineNo !== undefined ? { engineNo: body.engineNo } : {}),
        ...(body.color !== undefined ? { color: body.color } : {}),
        ...(body.productionYear !== undefined ? { productionYear: body.productionYear } : {}),
        ...(body.customerId !== undefined
          ? body.customerId
            ? { customer: { connect: { id: body.customerId } } }
            : { customer: { disconnect: true } }
          : {}),
      },
      include: UNIT_INCLUDE,
    });

    await upsertUnitProfile(id, {
      plateNumber: body.plateNumber,
      siteLocation: body.siteLocation,
      operatorPic: body.operatorPic,
      odometerKm: body.odometerKm,
      hourMeter: body.hourMeter,
      initialCondition: body.initialCondition,
      conditionNotes: body.conditionNotes,
    });

    const profileRows = await prisma.$queryRaw<RawUnitProfileRow[]>`
      SELECT unit_id, plate_number, site_location, operator_pic, odometer_km, hour_meter, initial_condition, condition_notes
      FROM item_unit_profiles
      WHERE unit_id = ${id}
      LIMIT 1
    `;

    sendSuccess(res, { ...unit, ...formatProfile(profileRows[0]) }, { message: 'Data unit VIN berhasil diperbarui.' });
  } catch (error) {
    next(error);
  }
}
