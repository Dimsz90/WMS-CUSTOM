import { z } from 'zod';
import { PaginationQuerySchema } from './common.schema';

export const PoTypeEnum = z.enum(['LOCAL', 'IMPORT', 'CKD_SKD']);
export type PoTypeValue = z.infer<typeof PoTypeEnum>;

export const PurchaseStatusEnum = z.enum([
  'DRAFT',
  'APPROVED',
  'PARTIAL_RECEIVED',
  'COMPLETED',
  'CANCELLED',
]);
export type PurchaseStatusValue = z.infer<typeof PurchaseStatusEnum>;

export const CustomsLaneEnum = z.enum(['GREEN', 'YELLOW', 'RED']);
export type CustomsLaneValue = z.infer<typeof CustomsLaneEnum>;

export const ClearanceStatusEnum = z.enum(['DOCS_PENDING', 'PIB_SUBMITTED', 'SPPB_RELEASED']);
export type ClearanceStatusValue = z.infer<typeof ClearanceStatusEnum>;

export const PurchaseItemInputSchema = z.object({
  itemId: z.string().uuid('Item ID harus berupa UUID yang valid'),
  qtyOrdered: z.coerce.number().positive('Kuantitas pesanan harus lebih besar dari nol'),
  unitPrice: z.coerce.number().min(0, 'Harga satuan tidak boleh negatif'),
});
export type PurchaseItemInput = z.infer<typeof PurchaseItemInputSchema>;

export const CreatePurchaseSchema = z.object({
  poNumber: z.string().trim().min(1, 'Nomor PO wajib diisi').max(60).optional(),
  supplierId: z.string().uuid('Supplier ID harus berupa UUID yang valid'),
  poType: PoTypeEnum,
  notes: z.string().trim().optional().nullable(),
  items: z.array(PurchaseItemInputSchema).min(1, 'PO minimal harus memiliki 1 item'),
});
export type CreatePurchaseInput = z.infer<typeof CreatePurchaseSchema>;

export const UpdatePurchaseSchema = z.object({
  supplierId: z.string().uuid('Supplier ID harus berupa UUID yang valid').optional(),
  poType: PoTypeEnum.optional(),
  notes: z.string().trim().optional().nullable(),
  items: z.array(PurchaseItemInputSchema).min(1, 'PO minimal harus memiliki 1 item').optional(),
});
export type UpdatePurchaseInput = z.infer<typeof UpdatePurchaseSchema>;

export const PurchaseQuerySchema = PaginationQuerySchema.extend({
  supplierId: z.string().uuid().optional(),
  poType: PoTypeEnum.optional(),
  status: PurchaseStatusEnum.optional(),
});
export type PurchaseQuery = z.infer<typeof PurchaseQuerySchema>;

export const UpsertImportClearanceSchema = z.object({
  blNo: z.string().trim().max(80).optional().nullable(),
  pibNo: z.string().trim().max(80).optional().nullable(),
  customsLane: CustomsLaneEnum.optional().nullable(),
  sppbNo: z.string().trim().max(80).optional().nullable(),
  clearanceStatus: ClearanceStatusEnum,
});
export type UpsertImportClearanceInput = z.infer<typeof UpsertImportClearanceSchema>;
