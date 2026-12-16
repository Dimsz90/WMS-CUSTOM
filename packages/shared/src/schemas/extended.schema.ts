import { z } from 'zod';
import { PaginationQuerySchema } from './common.schema';
import { ItemUnitStatusEnum } from './master.schema';

export const DocumentReferenceTypeEnum = z.enum([
  'CLEARANCE',
  'GRN_INSPECTION',
  'INVOICE',
  'WORK_ORDER',
  'ITEM',
]);
export type DocumentReferenceTypeValue = z.infer<typeof DocumentReferenceTypeEnum>;

export const DocumentCategoryEnum = z.enum([
  'PI',
  'CI',
  'BL',
  'PL',
  'PIB',
  'BILLING_DJBC',
  'SPPB',
  'PHOTO',
  'SPEC_SHEET',
  'MANUAL',
]);
export type DocumentCategoryValue = z.infer<typeof DocumentCategoryEnum>;

export const DocumentQuerySchema = z.object({
  referenceType: DocumentReferenceTypeEnum,
  referenceId: z.string().uuid('Reference ID harus berupa UUID yang valid'),
});
export type DocumentQuery = z.infer<typeof DocumentQuerySchema>;

export const UnitConditionEnum = z.enum(['GOOD', 'FAIR', 'NEEDS_REPAIR', 'DAMAGED']);
export type UnitConditionValue = z.infer<typeof UnitConditionEnum>;

export const CreateItemUnitSchema = z.object({
  itemId: z.string().uuid('Item ID harus berupa UUID yang valid'),
  vinNo: z.string().trim().min(5, 'Nomor VIN minimal 5 karakter').max(64),
  plateNumber: z.string().trim().max(32).optional().nullable(),
  engineNo: z.string().trim().max(64).optional().nullable(),
  color: z.string().trim().max(50).optional().nullable(),
  productionYear: z.coerce.number().int().min(1990).max(2100).optional().nullable(),
  customerId: z.string().uuid().optional().nullable(),
  siteLocation: z.string().trim().max(160).optional().nullable(),
  operatorPic: z.string().trim().max(120).optional().nullable(),
  odometerKm: z.coerce.number().min(0, 'Kilometer tidak boleh negatif').optional().nullable(),
  hourMeter: z.coerce.number().min(0, 'Jam operasi (HM) tidak boleh negatif').optional().nullable(),
  initialCondition: UnitConditionEnum.optional().nullable(),
  conditionNotes: z.string().trim().max(500).optional().nullable(),
});
export type CreateItemUnitInput = z.infer<typeof CreateItemUnitSchema>;

export const UpdateItemUnitSchema = z.object({
  plateNumber: z.string().trim().max(32).optional().nullable(),
  engineNo: z.string().trim().max(64).optional().nullable(),
  color: z.string().trim().max(50).optional().nullable(),
  productionYear: z.coerce.number().int().min(1990).max(2100).optional().nullable(),
  customerId: z.string().uuid().optional().nullable(),
  siteLocation: z.string().trim().max(160).optional().nullable(),
  operatorPic: z.string().trim().max(120).optional().nullable(),
  odometerKm: z.coerce.number().min(0, 'Kilometer tidak boleh negatif').optional().nullable(),
  hourMeter: z.coerce.number().min(0, 'Jam operasi (HM) tidak boleh negatif').optional().nullable(),
  initialCondition: UnitConditionEnum.optional().nullable(),
  conditionNotes: z.string().trim().max(500).optional().nullable(),
});
export type UpdateItemUnitInput = z.infer<typeof UpdateItemUnitSchema>;

export const ItemUnitQuerySchema = PaginationQuerySchema.extend({
  itemId: z.string().uuid().optional(),
  currentStatus: ItemUnitStatusEnum.optional(),
  customerId: z.string().uuid().optional(),
  siteLocation: z.string().trim().optional(),
});
export type ItemUnitQuery = z.infer<typeof ItemUnitQuerySchema>;

export const AuditActionEnum = z.enum(['CREATE', 'UPDATE', 'DELETE', 'APPROVE']);
export type AuditActionValue = z.infer<typeof AuditActionEnum>;

export const AuditLogQuerySchema = PaginationQuerySchema.extend({
  tableName: z.string().trim().optional(),
  action: AuditActionEnum.optional(),
  userId: z.string().uuid().optional(),
});
export type AuditLogQuery = z.infer<typeof AuditLogQuerySchema>;
