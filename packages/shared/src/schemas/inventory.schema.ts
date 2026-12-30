import { z } from 'zod';
import { PaginationQuerySchema } from './common.schema';
import { ItemUnitStatusEnum } from './master.schema';

export const StockMovementTypeEnum = z.enum([
  'IN',
  'OUT',
  'TRANSFER_IN',
  'TRANSFER_OUT',
  'ADJUST_IN',
  'ADJUST_OUT',
  'RESERVE',
  'RELEASE',
]);
export type StockMovementTypeValue = z.infer<typeof StockMovementTypeEnum>;

export const StockBalanceQuerySchema = PaginationQuerySchema.extend({
  itemId: z.string().uuid().optional(),
  binId: z.string().uuid().optional(),
  warehouseId: z.string().uuid().optional(),
  batchNo: z.string().trim().optional(),
  vinNo: z.string().trim().optional(),
});

export type StockBalanceQuery = z.infer<typeof StockBalanceQuerySchema>;

export const StockLedgerQuerySchema = PaginationQuerySchema.extend({
  itemId: z.string().uuid().optional(),
  binId: z.string().uuid().optional(),
  warehouseId: z.string().uuid().optional(),
  movementType: StockMovementTypeEnum.optional(),
  referenceType: z.string().trim().optional(),
  referenceId: z.string().trim().optional(),
  batchNo: z.string().trim().optional(),
  vinNo: z.string().trim().optional(),
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
});

export type StockLedgerQuery = z.infer<typeof StockLedgerQuerySchema>;

export const StockMovementSchema = z.object({
  itemId: z.string().uuid('Item ID harus berupa UUID yang valid'),
  binId: z.string().uuid('Bin ID harus berupa UUID yang valid'),
  direction: z.enum(['IN', 'OUT']),
  qty: z.coerce.number().positive('Kuantitas harus lebih besar dari nol'),
  batchNo: z.string().trim().max(80).optional().nullable(),
  expiryDate: z.coerce.date().optional().nullable(),
  unitCost: z.coerce.number().min(0).optional().nullable(),
  vinNo: z.string().trim().max(64).optional().nullable(),
  referenceType: z.string().trim().min(1, 'Reference type wajib diisi').max(50),
  referenceId: z.string().trim().min(1, 'Reference ID wajib diisi').max(100),
  notes: z.string().trim().optional(),
  outboundUnitStatus: ItemUnitStatusEnum.optional(),
});

export type StockMovementInput = z.infer<typeof StockMovementSchema>;

export const StockTransferSchema = z.object({
  itemId: z.string().uuid('Item ID harus berupa UUID yang valid'),
  fromBinId: z.string().uuid('Source Bin ID harus berupa UUID yang valid'),
  toBinId: z.string().uuid('Destination Bin ID harus berupa UUID yang valid'),
  qty: z.coerce.number().positive('Kuantitas harus lebih besar dari nol'),
  batchNo: z.string().trim().max(80).optional().nullable(),
  expiryDate: z.coerce.date().optional().nullable(),
  unitCost: z.coerce.number().min(0).optional().nullable(),
  vinNo: z.string().trim().max(64).optional().nullable(),
  referenceType: z.string().trim().min(1, 'Reference type wajib diisi').max(50),
  referenceId: z.string().trim().min(1, 'Reference ID wajib diisi').max(100),
  notes: z.string().trim().optional(),
});

export type StockTransferInput = z.infer<typeof StockTransferSchema>;

export const StockAdjustSchema = z.object({
  itemId: z.string().uuid('Item ID harus berupa UUID yang valid'),
  binId: z.string().uuid('Bin ID harus berupa UUID yang valid'),
  qtyDelta: z.coerce
    .number()
    .refine((v) => v !== 0, { message: 'Adjustment delta tidak boleh nol' }),
  batchNo: z.string().trim().max(80).optional().nullable(),
  expiryDate: z.coerce.date().optional().nullable(),
  unitCost: z.coerce.number().min(0).optional().nullable(),
  vinNo: z.string().trim().max(64).optional().nullable(),
  referenceType: z.string().trim().min(1, 'Reference type wajib diisi').max(50),
  referenceId: z.string().trim().min(1, 'Reference ID wajib diisi').max(100),
  notes: z.string().trim().optional(),
});

export type StockAdjustInput = z.infer<typeof StockAdjustSchema>;

export const StockReserveSchema = z.object({
  itemId: z.string().uuid('Item ID harus berupa UUID yang valid'),
  binId: z.string().uuid('Bin ID harus berupa UUID yang valid'),
  qty: z.coerce.number().positive('Kuantitas harus lebih besar dari nol'),
  batchNo: z.string().trim().max(80).optional().nullable(),
  expiryDate: z.coerce.date().optional().nullable(),
  unitCost: z.coerce.number().min(0).optional().nullable(),
  vinNo: z.string().trim().max(64).optional().nullable(),
  referenceType: z.string().trim().min(1, 'Reference type wajib diisi').max(50),
  referenceId: z.string().trim().min(1, 'Reference ID wajib diisi').max(100),
  notes: z.string().trim().optional(),
});

export type StockReserveInput = z.infer<typeof StockReserveSchema>;
