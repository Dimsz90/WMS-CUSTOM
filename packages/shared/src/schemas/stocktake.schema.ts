import { z } from 'zod';
import { PaginationQuerySchema } from './common.schema';

export const StocktakeStatusEnum = z.enum(['DRAFT', 'COUNTING', 'REVIEW', 'APPROVED']);
export type StocktakeStatusValue = z.infer<typeof StocktakeStatusEnum>;

export const CreateStocktakeSchema = z.object({
  stNumber: z.string().trim().min(1).max(60).optional(),
  warehouseId: z.string().uuid('Warehouse ID harus berupa UUID yang valid'),
  binIds: z.array(z.string().uuid()).optional(),
  freezeBins: z.boolean().optional().default(true),
  notes: z.string().trim().optional().nullable(),
});
export type CreateStocktakeInput = z.infer<typeof CreateStocktakeSchema>;

export const StocktakeCountEntrySchema = z.object({
  stocktakeItemId: z.string().uuid('Stocktake Item ID harus berupa UUID yang valid'),
  physicalQty: z.coerce.number().min(0, 'Qty fisik tidak boleh negatif'),
});
export type StocktakeCountEntry = z.infer<typeof StocktakeCountEntrySchema>;

export const UpdateStocktakeCountsSchema = z.object({
  items: z.array(StocktakeCountEntrySchema).min(1, 'Minimal 1 baris hitungan wajib diisi'),
  markReadyForReview: z.boolean().optional().default(false),
});
export type UpdateStocktakeCountsInput = z.infer<typeof UpdateStocktakeCountsSchema>;

export const StocktakeQuerySchema = PaginationQuerySchema.extend({
  warehouseId: z.string().uuid().optional(),
  status: StocktakeStatusEnum.optional(),
});
export type StocktakeQuery = z.infer<typeof StocktakeQuerySchema>;
