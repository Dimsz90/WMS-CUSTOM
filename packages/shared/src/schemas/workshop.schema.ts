import { z } from 'zod';
import { PaginationQuerySchema } from './common.schema';

export const WorkOrderStatusEnum = z.enum(['OPEN', 'IN_PROGRESS', 'WAITING_PARTS', 'COMPLETED']);
export type WorkOrderStatusValue = z.infer<typeof WorkOrderStatusEnum>;

export const CreateWorkOrderSchema = z.object({
  woNumber: z.string().trim().min(1).max(60).optional(),
  itemUnitId: z.string().uuid('Item Unit ID harus berupa UUID yang valid').optional().nullable(),
  customerId: z.string().uuid('Customer ID harus berupa UUID yang valid').optional(),
  mechanicId: z.string().uuid('Mechanic ID harus berupa UUID yang valid').optional().nullable(),
  complaintNotes: z.string().trim().optional().nullable(),
  suggestedParts: z
    .array(
      z.object({
        itemId: z.string().uuid('Item ID harus berupa UUID yang valid'),
        qtyRequested: z.coerce.number().positive('Qty harus lebih dari 0'),
        notes: z.string().trim().max(250).optional().nullable(),
      }),
    )
    .max(50)
    .optional(),
});
export type CreateWorkOrderInput = z.infer<typeof CreateWorkOrderSchema>;

export const AddWorkOrderItemSchema = z.object({
  itemId: z.string().uuid('Item ID harus berupa UUID yang valid'),
  binId: z.string().uuid('Bin ID harus berupa UUID yang valid').optional().nullable(),
  batchNo: z.string().trim().max(80).optional().default(''),
  qtyUsed: z.coerce.number().positive('Kuantitas pemakaian harus lebih besar dari nol'),
  unitPrice: z.coerce.number().min(0, 'Harga satuan tidak boleh negatif'),
});
export type AddWorkOrderItemInput = z.infer<typeof AddWorkOrderItemSchema>;

export const AddWorkOrderItemsBatchSchema = z.object({
  items: z.array(AddWorkOrderItemSchema).min(1, 'Minimal 1 item/jasa wajib diisi').max(50),
});

export const AddWorkOrderItemsPayloadSchema = z.union([
  AddWorkOrderItemsBatchSchema,
  AddWorkOrderItemSchema,
]);
export type AddWorkOrderItemsPayload = z.infer<typeof AddWorkOrderItemsPayloadSchema>;

export const UpdateWorkOrderStatusSchema = z.object({
  status: WorkOrderStatusEnum,
  mechanicId: z.string().uuid().optional().nullable(),
});
export type UpdateWorkOrderStatusInput = z.infer<typeof UpdateWorkOrderStatusSchema>;

export const WorkOrderQuerySchema = PaginationQuerySchema.extend({
  customerId: z.string().uuid().optional(),
  mechanicId: z.string().uuid().optional(),
  status: WorkOrderStatusEnum.optional(),
});
export type WorkOrderQuery = z.infer<typeof WorkOrderQuerySchema>;
