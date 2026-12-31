import { z } from 'zod';
import { PaginationQuerySchema } from './common.schema';

// ============================================================================
// ENUMS
// ============================================================================

export const PickStrategyEnum = z.enum(['FEFO', 'FIFO', 'NONE']);
export type PickStrategyValue = z.infer<typeof PickStrategyEnum>;

export const AbcClassEnum = z.enum(['A', 'B', 'C']);
export type AbcClassValue = z.infer<typeof AbcClassEnum>;

export const StocktakeTypeEnum = z.enum(['FULL', 'CYCLE']);
export type StocktakeTypeValue = z.infer<typeof StocktakeTypeEnum>;

export const AsnStatusEnum = z.enum([
  'DRAFT',
  'SCHEDULED',
  'ARRIVED',
  'RECEIVING',
  'COMPLETED',
  'CANCELLED',
]);
export type AsnStatusValue = z.infer<typeof AsnStatusEnum>;

export const PickWaveStatusEnum = z.enum(['OPEN', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']);
export type PickWaveStatusValue = z.infer<typeof PickWaveStatusEnum>;

export const PickListStatusEnum = z.enum(['OPEN', 'PICKING', 'PICKED', 'PACKED', 'CANCELLED']);
export type PickListStatusValue = z.infer<typeof PickListStatusEnum>;

export const VendorRmaStatusEnum = z.enum(['DRAFT', 'APPROVED', 'SHIPPED', 'CREDITED', 'CANCELLED']);
export type VendorRmaStatusValue = z.infer<typeof VendorRmaStatusEnum>;

// ============================================================================
// FEFO / PUTAWAY / EXPIRING QUERIES (#1, #2)
// ============================================================================

export const AllocationSuggestQuerySchema = z.object({
  itemId: z.string().uuid('Item ID harus UUID valid'),
  qty: z.coerce.number().positive('Qty harus > 0'),
  warehouseId: z.string().uuid().optional(),
  strategy: PickStrategyEnum.optional(),
});
export type AllocationSuggestQuery = z.infer<typeof AllocationSuggestQuerySchema>;

export const PutawaySuggestQuerySchema = z.object({
  itemId: z.string().uuid('Item ID harus UUID valid'),
  warehouseId: z.string().uuid('Warehouse ID harus UUID valid'),
  qty: z.coerce.number().positive('Qty harus > 0').default(1),
});
export type PutawaySuggestQuery = z.infer<typeof PutawaySuggestQuerySchema>;

export const ExpiringStockQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(3650).default(30),
  warehouseId: z.string().uuid().optional(),
  includeExpired: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional()
    .default('true'),
});
export type ExpiringStockQuery = z.infer<typeof ExpiringStockQuerySchema>;

// ============================================================================
// ASN & DOCK SCHEDULING (#5)
// ============================================================================

export const CreateAsnItemSchema = z.object({
  purchaseItemId: z.string().uuid('Purchase Item ID harus UUID valid'),
  qtyExpected: z.coerce.number().positive('Qty harus > 0'),
  batchNo: z.string().trim().max(80).optional().default(''),
  expiryDate: z.coerce.date().optional().nullable(),
  vinNo: z.string().trim().max(64).optional().default(''),
});
export type CreateAsnItemInput = z.infer<typeof CreateAsnItemSchema>;

export const CreateAsnSchema = z.object({
  asnNumber: z.string().trim().min(1).max(60).optional(),
  purchaseId: z.string().uuid('Purchase ID harus UUID valid'),
  warehouseId: z.string().uuid('Warehouse ID harus UUID valid'),
  expectedArrival: z.coerce.date(),
  dockDoor: z.string().trim().max(40).optional().nullable(),
  carrierName: z.string().trim().max(120).optional().nullable(),
  vehiclePlate: z.string().trim().max(40).optional().nullable(),
  notes: z.string().trim().optional().nullable(),
  items: z.array(CreateAsnItemSchema).min(1, 'Minimal 1 item ASN'),
});
export type CreateAsnInput = z.infer<typeof CreateAsnSchema>;

export const UpdateAsnStatusSchema = z.object({
  status: AsnStatusEnum,
  dockDoor: z.string().trim().max(40).optional().nullable(),
  notes: z.string().trim().optional().nullable(),
});
export type UpdateAsnStatusInput = z.infer<typeof UpdateAsnStatusSchema>;

export const CreateGrnFromAsnSchema = z.object({
  notes: z.string().trim().optional().nullable(),
  binOverrides: z.record(z.string().uuid(), z.string().uuid()).optional(),
});
export type CreateGrnFromAsnInput = z.infer<typeof CreateGrnFromAsnSchema>;

export const AsnQuerySchema = PaginationQuerySchema.extend({
  purchaseId: z.string().uuid().optional(),
  warehouseId: z.string().uuid().optional(),
  status: AsnStatusEnum.optional(),
});
export type AsnQuery = z.infer<typeof AsnQuerySchema>;

// ============================================================================
// PICK LIST, WAVE & PACKING (#3)
// ============================================================================

export const CreatePickListSchema = z
  .object({
    soId: z.string().uuid('Sales Order ID harus UUID valid').optional(),
    woId: z.string().uuid('Work Order ID harus UUID valid').optional(),
    assignedTo: z.string().uuid().optional().nullable(),
    notes: z.string().trim().optional().nullable(),
  })
  .refine((v) => Boolean(v.soId || v.woId), {
    message: 'Pilih Work Order atau Sales Order.',
  });
export type CreatePickListInput = z.infer<typeof CreatePickListSchema>;

export const CreatePickWaveSchema = z
  .object({
    soIds: z.array(z.string().uuid()).optional().default([]),
    woIds: z.array(z.string().uuid()).optional().default([]),
    notes: z.string().trim().optional().nullable(),
  })
  .refine((v) => (v.soIds?.length ?? 0) + (v.woIds?.length ?? 0) > 0, {
    message: 'Minimal 1 Work Order atau Sales Order.',
  });
export type CreatePickWaveInput = z.infer<typeof CreatePickWaveSchema>;

export const ScanPickItemSchema = z.object({
  code: z.string().trim().min(1, 'Kode scan wajib diisi'),
  pickListItemId: z.string().uuid().optional(),
  qty: z.coerce.number().positive('Qty harus > 0').default(1),
});
export type ScanPickItemInput = z.infer<typeof ScanPickItemSchema>;

export const PackPickListSchema = z.object({
  packageCount: z.coerce.number().int().positive('Jumlah koli minimal 1'),
  totalWeightKg: z.coerce.number().min(0).optional().nullable(),
  notes: z.string().trim().optional().nullable(),
});
export type PackPickListInput = z.infer<typeof PackPickListSchema>;

export const PickListQuerySchema = PaginationQuerySchema.extend({
  soId: z.string().uuid().optional(),
  woId: z.string().uuid().optional(),
  source: z.enum(['WO', 'SO']).optional(),
  waveId: z.string().uuid().optional(),
  status: PickListStatusEnum.optional(),
});
export type PickListQuery = z.infer<typeof PickListQuerySchema>;

// ============================================================================
// REPLENISHMENT (#6)
// ============================================================================

export const CreateReplenishmentPoItemSchema = z.object({
  itemId: z.string().uuid('Item ID harus UUID valid'),
  supplierId: z.string().uuid('Supplier ID harus UUID valid'),
  qtyOrdered: z.coerce.number().positive('Qty harus > 0'),
  unitPrice: z.coerce.number().min(0).default(0),
});
export type CreateReplenishmentPoItemInput = z.infer<typeof CreateReplenishmentPoItemSchema>;

export const CreateReplenishmentPoSchema = z.object({
  poType: z.enum(['LOCAL', 'IMPORT', 'CKD_SKD']).default('LOCAL'),
  notes: z.string().trim().optional().nullable(),
  items: z.array(CreateReplenishmentPoItemSchema).min(1, 'Minimal 1 item replenishment'),
});
export type CreateReplenishmentPoInput = z.infer<typeof CreateReplenishmentPoSchema>;

// ============================================================================
// CYCLE COUNT & ABC (#10)
// ============================================================================

export const CyclePolicySchema = z.object({
  A: z.coerce.number().int().min(1).max(365).default(30),
  B: z.coerce.number().int().min(1).max(365).default(90),
  C: z.coerce.number().int().min(1).max(730).default(180),
});
export type CyclePolicy = z.infer<typeof CyclePolicySchema>;

export const GenerateCycleCountSchema = z.object({
  warehouseId: z.string().uuid('Warehouse ID harus UUID valid'),
  abcClasses: z.array(AbcClassEnum).optional(),
  maxItems: z.coerce.number().int().min(1).max(500).default(50),
  freezeBins: z.boolean().optional().default(false),
  notes: z.string().trim().optional().nullable(),
});
export type GenerateCycleCountInput = z.infer<typeof GenerateCycleCountSchema>;

// ============================================================================
// VENDOR RMA (#11)
// ============================================================================

export const VendorRmaItemInputSchema = z.object({
  itemId: z.string().uuid('Item ID harus UUID valid'),
  binId: z.string().uuid('Bin ID harus UUID valid'),
  batchNo: z.string().trim().max(80).optional().default(''),
  vinNo: z.string().trim().max(64).optional().default(''),
  qty: z.coerce.number().positive('Qty harus > 0'),
  unitCost: z.coerce.number().min(0).optional(),
  reason: z.string().trim().max(200).optional().nullable(),
});
export type VendorRmaItemInput = z.infer<typeof VendorRmaItemInputSchema>;

export const CreateVendorRmaSchema = z.object({
  rmaNumber: z.string().trim().min(1).max(60).optional(),
  vendorId: z.string().uuid('Vendor ID harus UUID valid'),
  purchaseId: z.string().uuid().optional().nullable(),
  grnId: z.string().uuid().optional().nullable(),
  reason: z.string().trim().min(1, 'Alasan RMA wajib diisi').max(255),
  notes: z.string().trim().optional().nullable(),
  items: z.array(VendorRmaItemInputSchema).min(1, 'Minimal 1 item RMA'),
});
export type CreateVendorRmaInput = z.infer<typeof CreateVendorRmaSchema>;

export const CreditVendorRmaSchema = z.object({
  creditNoteNumber: z.string().trim().min(1, 'Nomor nota kredit wajib diisi').max(80),
  creditAmount: z.coerce.number().min(0, 'Nominal kredit tidak boleh negatif'),
  notes: z.string().trim().optional().nullable(),
});
export type CreditVendorRmaInput = z.infer<typeof CreditVendorRmaSchema>;

export const VendorRmaQuerySchema = PaginationQuerySchema.extend({
  vendorId: z.string().uuid().optional(),
  status: VendorRmaStatusEnum.optional(),
});
export type VendorRmaQuery = z.infer<typeof VendorRmaQuerySchema>;

// ============================================================================
// UOM CONVERSIONS (#13)
// ============================================================================

export const ItemUomConversionInputSchema = z.object({
  uomId: z.string().uuid('UoM ID harus UUID valid'),
  factorToBase: z.coerce.number().positive('Faktor konversi harus > 0'),
  barcode: z.string().trim().max(100).optional().nullable(),
  isDefaultPurchase: z.boolean().optional().default(false),
  isDefaultSales: z.boolean().optional().default(false),
});
export type ItemUomConversionInput = z.infer<typeof ItemUomConversionInputSchema>;

export const SaveItemUomConversionsSchema = z.object({
  conversions: z.array(ItemUomConversionInputSchema),
});
export type SaveItemUomConversionsInput = z.infer<typeof SaveItemUomConversionsSchema>;

// ============================================================================
// KITTING / BOM (#14)
// ============================================================================

export const BomComponentInputSchema = z.object({
  componentItemId: z.string().uuid('Component Item ID harus UUID valid'),
  qtyPerKit: z.coerce.number().positive('Qty per kit harus > 0'),
  notes: z.string().trim().max(200).optional().nullable(),
});
export type BomComponentInput = z.infer<typeof BomComponentInputSchema>;

export const SaveBomSchema = z.object({
  components: z.array(BomComponentInputSchema),
});
export type SaveBomInput = z.infer<typeof SaveBomSchema>;

export const AssembleKitSchema = z.object({
  kitItemId: z.string().uuid('Kit Item ID harus UUID valid'),
  targetBinId: z.string().uuid('Target Bin ID harus UUID valid'),
  qtyToAssemble: z.coerce.number().positive('Qty rakit harus > 0'),
  warehouseId: z.string().uuid().optional(),
  batchNo: z.string().trim().max(80).optional().nullable(),
  expiryDate: z.coerce.date().optional().nullable(),
  notes: z.string().trim().optional().nullable(),
});
export type AssembleKitInput = z.infer<typeof AssembleKitSchema>;
