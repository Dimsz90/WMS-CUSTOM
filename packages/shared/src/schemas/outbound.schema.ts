import { z } from 'zod';
import { PaginationQuerySchema } from './common.schema';

export const SalesOrderStatusEnum = z.enum([
  'OPEN',
  'RESERVED',
  'PICKING',
  'PACKED',
  'SHIPPED',
  'CANCELLED',
]);
export type SalesOrderStatusValue = z.infer<typeof SalesOrderStatusEnum>;

export const DeliveryOrderStatusEnum = z.enum(['DRAFT', 'DISPATCHED', 'DELIVERED']);
export type DeliveryOrderStatusValue = z.infer<typeof DeliveryOrderStatusEnum>;

export const SoItemInputSchema = z.object({
  itemId: z.string().uuid('Item ID harus berupa UUID yang valid'),
  qtyOrdered: z.coerce.number().positive('Kuantitas order harus lebih besar dari nol'),
});
export type SoItemInput = z.infer<typeof SoItemInputSchema>;

export const CreateSalesOrderSchema = z.object({
  soNumber: z.string().trim().min(1).max(60).optional(),
  customerId: z.string().uuid('Customer ID harus berupa UUID yang valid'),
  notes: z.string().trim().optional().nullable(),
  items: z.array(SoItemInputSchema).min(1, 'Sales Order minimal memiliki 1 item'),
});
export type CreateSalesOrderInput = z.infer<typeof CreateSalesOrderSchema>;

export const ReserveSoAllocationSchema = z.object({
  soItemId: z.string().uuid('SO Item ID harus berupa UUID yang valid'),
  binId: z.string().uuid('Bin ID harus berupa UUID yang valid'),
  qty: z.coerce.number().positive('Kuantitas reservasi harus lebih besar dari nol'),
  batchNo: z.string().trim().max(80).optional().nullable(),
  vinNo: z.string().trim().max(64).optional().nullable(),
});
export type ReserveSoAllocation = z.infer<typeof ReserveSoAllocationSchema>;

export const ReserveSalesOrderSchema = z.object({
  allocations: z.array(ReserveSoAllocationSchema).min(1, 'Minimal 1 alokasi stok wajib diisi'),
  reservationExpiresAt: z.coerce.date().optional().nullable(),
});
export type ReserveSalesOrderInput = z.infer<typeof ReserveSalesOrderSchema>;

export const CancelSalesOrderSchema = z.object({
  allocationsToRelease: z.array(ReserveSoAllocationSchema).optional().default([]),
});
export type CancelSalesOrderInput = z.infer<typeof CancelSalesOrderSchema>;

export const SalesOrderQuerySchema = PaginationQuerySchema.extend({
  customerId: z.string().uuid().optional(),
  status: SalesOrderStatusEnum.optional(),
});
export type SalesOrderQuery = z.infer<typeof SalesOrderQuerySchema>;

export const CreateDeliveryOrderSchema = z.object({
  doNumber: z.string().trim().min(1).max(60).optional(),
  soId: z.string().uuid('Sales Order ID harus berupa UUID yang valid'),
  shippingDate: z.coerce.date(),
  driverInfo: z.string().trim().max(200).optional().nullable(),
});
export type CreateDeliveryOrderInput = z.infer<typeof CreateDeliveryOrderSchema>;

export const DispatchDeliveryOrderSchema = z.object({
  allocations: z.array(ReserveSoAllocationSchema).min(1, 'Minimal 1 item picking wajib diisi'),
});
export type DispatchDeliveryOrderInput = z.infer<typeof DispatchDeliveryOrderSchema>;

export const DeliveryOrderQuerySchema = PaginationQuerySchema.extend({
  soId: z.string().uuid().optional(),
  status: DeliveryOrderStatusEnum.optional(),
});
export type DeliveryOrderQuery = z.infer<typeof DeliveryOrderQuerySchema>;
