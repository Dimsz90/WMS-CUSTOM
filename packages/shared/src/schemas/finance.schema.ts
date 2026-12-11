import { z } from 'zod';
import { PaginationQuerySchema } from './common.schema';

export const InvoiceMatchStatusEnum = z.enum(['MATCHED', 'DISCREPANCY', 'APPROVED_OVERRIDE']);
export type InvoiceMatchStatusValue = z.infer<typeof InvoiceMatchStatusEnum>;

export const PaymentStatusEnum = z.enum(['UNPAID', 'PARTIAL', 'PAID']);
export type PaymentStatusValue = z.infer<typeof PaymentStatusEnum>;

export const CreateSupplierInvoiceSchema = z.object({
  invoiceNumber: z.string().trim().min(1, 'Nomor invoice wajib diisi').max(60),
  purchaseId: z.string().uuid('Purchase ID harus berupa UUID yang valid'),
  grnId: z.string().uuid('GRN ID harus berupa UUID yang valid'),
  invoiceAmount: z.coerce.number().positive('Nominal invoice harus lebih besar dari nol'),
  notes: z.string().trim().optional().nullable(),
});
export type CreateSupplierInvoiceInput = z.infer<typeof CreateSupplierInvoiceSchema>;

export const OverrideSupplierInvoiceSchema = z.object({
  notes: z.string().trim().min(1, 'Alasan override wajib diisi'),
});
export type OverrideSupplierInvoiceInput = z.infer<typeof OverrideSupplierInvoiceSchema>;

export const UpdateInvoicePaymentSchema = z.object({
  paymentStatus: PaymentStatusEnum,
});
export type UpdateInvoicePaymentInput = z.infer<typeof UpdateInvoicePaymentSchema>;

export const SupplierInvoiceQuerySchema = PaginationQuerySchema.extend({
  purchaseId: z.string().uuid().optional(),
  grnId: z.string().uuid().optional(),
  matchStatus: InvoiceMatchStatusEnum.optional(),
  paymentStatus: PaymentStatusEnum.optional(),
});
export type SupplierInvoiceQuery = z.infer<typeof SupplierInvoiceQuerySchema>;
