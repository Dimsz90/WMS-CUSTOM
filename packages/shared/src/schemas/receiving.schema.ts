import { z } from 'zod';
import { PaginationQuerySchema } from './common.schema';

export const InspectionStatusEnum = z.enum(['PENDING', 'PASSED', 'PARTIAL_REJECT', 'REJECTED']);
export type InspectionStatusValue = z.infer<typeof InspectionStatusEnum>;

export const CreateGrnItemSchema = z.object({
  purchaseItemId: z.string().uuid('Purchase Item ID harus berupa UUID yang valid'),
  qtyTally: z.coerce.number().positive('Qty tally harus lebih besar dari nol'),
  batchNo: z.string().trim().max(80).optional().default(''),
  expiryDate: z.coerce.date().optional().nullable(),
  vinNo: z.string().trim().max(64).optional().default(''),
  targetBinId: z.string().uuid('Target Bin ID harus berupa UUID yang valid'),
});
export type CreateGrnItemInput = z.infer<typeof CreateGrnItemSchema>;

export const CreateGrnSchema = z.object({
  grnNumber: z.string().trim().min(1).max(60).optional(),
  purchaseId: z.string().uuid('Purchase ID harus berupa UUID yang valid'),
  warehouseId: z.string().uuid('Warehouse ID harus berupa UUID yang valid'),
  notes: z.string().trim().optional().nullable(),
  items: z.array(CreateGrnItemSchema).min(1, 'GRN minimal harus memiliki 1 item'),
});
export type CreateGrnInput = z.infer<typeof CreateGrnSchema>;

export const InspectGrnItemDecisionSchema = z.object({
  grnItemId: z.string().uuid('GRN Item ID harus berupa UUID yang valid'),
  qtyAccepted: z.coerce.number().min(0, 'Qty diterima tidak boleh negatif'),
  qtyRejected: z.coerce.number().min(0, 'Qty ditolak tidak boleh negatif'),
  targetBinId: z.string().uuid('Target Bin ID harus berupa UUID yang valid').optional(),
});
export type InspectGrnItemDecision = z.infer<typeof InspectGrnItemDecisionSchema>;

export const InspectGrnSchema = z.object({
  notes: z.string().trim().optional().nullable(),
  items: z.array(InspectGrnItemDecisionSchema).min(1, 'Minimal 1 item inspeksi wajib diisi'),
});
export type InspectGrnInput = z.infer<typeof InspectGrnSchema>;

export const GrnQuerySchema = PaginationQuerySchema.extend({
  purchaseId: z.string().uuid().optional(),
  supplierId: z.string().uuid().optional(),
  warehouseId: z.string().uuid().optional(),
  inspectionStatus: InspectionStatusEnum.optional(),
});
export type GrnQuery = z.infer<typeof GrnQuerySchema>;
