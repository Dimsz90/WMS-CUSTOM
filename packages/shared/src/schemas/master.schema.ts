import { z } from 'zod';
import { PaginationQuerySchema } from './common.schema';

// ============================================================================
// ENUMS (Mirroring Prisma Schema)
// ============================================================================

export const ItemTypeEnum = z.enum(['SPAREPART', 'CBU_UNIT', 'CKD_SKD', 'CONSUMABLE', 'SERVICE_LTS']);
export type ItemTypeValue = z.infer<typeof ItemTypeEnum>;

export const TrackingModeEnum = z.enum(['NONE', 'BATCH', 'SERIAL_VIN']);
export type TrackingModeValue = z.infer<typeof TrackingModeEnum>;

export const MovementClassEnum = z.enum(['AUTO', 'FAST_MOVING', 'SLOW_MOVING', 'NON_MOVING']);
export type MovementClassValue = z.infer<typeof MovementClassEnum>;

export const ItemUnitStatusEnum = z.enum(['IN_TRANSIT', 'IN_STOCK', 'RESERVED', 'SOLD', 'IN_SERVICE']);
export type ItemUnitStatusValue = z.infer<typeof ItemUnitStatusEnum>;

export const WarehouseTypeEnum = z.enum(['MAIN', 'CKD_SKD', 'WORKSHOP', 'QUARANTINE']);
export type WarehouseTypeValue = z.infer<typeof WarehouseTypeEnum>;

export const WarehouseModeEnum = z.enum(['FIXED', 'MOBILE']);
export type WarehouseModeValue = z.infer<typeof WarehouseModeEnum>;

// ============================================================================
// ITEM CATEGORIES
// ============================================================================

export const ItemCategorySchema = z.object({
  code: z.string().trim().min(1, 'Kode kategori wajib diisi').max(50),
  name: z.string().trim().min(1, 'Nama kategori wajib diisi').max(120),
  description: z.string().trim().optional().nullable(),
});

export type ItemCategoryInput = z.infer<typeof ItemCategorySchema>;

export const UpdateItemCategorySchema = ItemCategorySchema.partial();
export type UpdateItemCategoryInput = z.infer<typeof UpdateItemCategorySchema>;

// ============================================================================
// UOMS
// ============================================================================

export const UomSchema = z.object({
  code: z.string().trim().min(1, 'Kode satuan wajib diisi').max(20),
  name: z.string().trim().min(1, 'Nama satuan wajib diisi').max(60),
});

export type UomInput = z.infer<typeof UomSchema>;

export const UpdateUomSchema = UomSchema.partial();
export type UpdateUomInput = z.infer<typeof UpdateUomSchema>;

// ============================================================================
// ITEMS
// ============================================================================

export const ItemSpecificationSchema = z.object({
  label: z.string().trim().min(1, 'Nama spesifikasi wajib diisi').max(80),
  value: z.string().trim().min(1, 'Nilai spesifikasi wajib diisi').max(200),
});

export type ItemSpecification = z.infer<typeof ItemSpecificationSchema>;

export const ItemCompatibilityInputSchema = z.object({
  parentItemId: z.string().uuid('Parent Item ID harus berupa UUID yang valid'),
  qtyPerUnit: z.coerce.number().positive('Qty per unit harus lebih dari 0').optional().nullable(),
  positionNotes: z.string().trim().max(160).optional().nullable(),
});

export type ItemCompatibilityInput = z.infer<typeof ItemCompatibilityInputSchema>;

export const CreateItemSchema = z.object({
  sku: z.string().trim().min(1, 'SKU wajib diisi').max(80),
  barcode: z.string().trim().max(100).optional().nullable(),
  name: z.string().trim().min(1, 'Nama item wajib diisi').max(200),
  description: z.string().trim().optional().nullable(),
  specifications: z.array(ItemSpecificationSchema).optional().nullable(),
  compatibilities: z.array(ItemCompatibilityInputSchema).optional(),
  categoryId: z.string().uuid('Category ID harus berupa UUID yang valid'),
  uomId: z.string().uuid('UOM ID harus berupa UUID yang valid'),
  itemType: ItemTypeEnum,
  trackingMode: TrackingModeEnum.default('NONE'),
  movementClass: MovementClassEnum.optional().default('AUTO'),
  minStock: z.coerce.number().min(0, 'Stok minimum tidak boleh negatif').default(0),
  maxStock: z.coerce.number().min(0, 'Stok maksimum tidak boleh negatif').optional().default(0),
  reorderQty: z.coerce.number().min(0, 'Qty reorder tidak boleh negatif').optional().default(0),
  pickStrategy: z.enum(['FEFO', 'FIFO', 'NONE']).optional().default('FEFO'),
  preferredZone: z.string().trim().max(50).optional().nullable(),
  weightKg: z.coerce.number().min(0).optional().nullable(),
  lengthCm: z.coerce.number().min(0).optional().nullable(),
  widthCm: z.coerce.number().min(0).optional().nullable(),
  heightCm: z.coerce.number().min(0).optional().nullable(),
  defaultPrice: z.coerce.number().min(0, 'Harga default tidak boleh negatif').optional().nullable(),
  isActive: z.boolean().optional().default(true),
});

export type CreateItemInput = z.infer<typeof CreateItemSchema>;

export const UpdateItemSchema = CreateItemSchema.partial();
export type UpdateItemInput = z.infer<typeof UpdateItemSchema>;

export const ItemQuerySchema = PaginationQuerySchema.extend({
  categoryId: z.string().uuid().optional(),
  parentItemId: z.string().uuid().optional(),
  itemType: ItemTypeEnum.optional(),
  trackingMode: TrackingModeEnum.optional(),
  movementClass: MovementClassEnum.optional(),
  isActive: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});

export type ItemQuery = z.infer<typeof ItemQuerySchema>;

// ============================================================================
// WAREHOUSES & BINS
// ============================================================================

export const CreateWarehouseSchema = z.object({
  code: z.string().trim().min(1, 'Kode gudang wajib diisi').max(40),
  name: z.string().trim().min(1, 'Nama gudang wajib diisi').max(120),
  warehouseType: WarehouseTypeEnum,
  warehouseMode: WarehouseModeEnum.optional().default('FIXED'),
  mobileUnitInfo: z.string().trim().max(160).optional().nullable(),
  address: z.string().trim().optional().nullable(),
  isActive: z.boolean().optional().default(true),
});

export type CreateWarehouseInput = z.infer<typeof CreateWarehouseSchema>;

export const UpdateWarehouseSchema = CreateWarehouseSchema.partial();
export type UpdateWarehouseInput = z.infer<typeof UpdateWarehouseSchema>;

export const WarehouseQuerySchema = PaginationQuerySchema.extend({
  warehouseType: WarehouseTypeEnum.optional(),
  warehouseMode: WarehouseModeEnum.optional(),
  isActive: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});

export type WarehouseQuery = z.infer<typeof WarehouseQuerySchema>;

export const CreateWarehouseBinSchema = z.object({
  warehouseId: z.string().uuid('Warehouse ID harus berupa UUID yang valid'),
  code: z.string().trim().min(1, 'Kode bin wajib diisi').max(60),
  name: z.string().trim().max(120).optional().nullable(),
  zone: z.string().trim().max(50).optional().nullable(),
  maxQty: z.coerce.number().min(0).optional().nullable(),
  pickSequence: z.coerce.number().int().min(0).optional().default(0),
  allowMixedItems: z.boolean().optional().default(true),
  isFrozen: z.boolean().optional().default(false),
  isActive: z.boolean().optional().default(true),
});

export type CreateWarehouseBinInput = z.infer<typeof CreateWarehouseBinSchema>;

export const UpdateWarehouseBinSchema = CreateWarehouseBinSchema.partial();
export type UpdateWarehouseBinInput = z.infer<typeof UpdateWarehouseBinSchema>;

export const WarehouseBinQuerySchema = PaginationQuerySchema.extend({
  warehouseId: z.string().uuid().optional(),
  isFrozen: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  isActive: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});

export type WarehouseBinQuery = z.infer<typeof WarehouseBinQuerySchema>;

// ============================================================================
// VENDORS & CUSTOMERS
// ============================================================================

export const CreateVendorSchema = z.object({
  code: z.string().trim().min(1, 'Kode vendor wajib diisi').max(50),
  name: z.string().trim().min(1, 'Nama vendor wajib diisi').max(180),
  taxId: z.string().trim().max(50).optional().nullable(),
  phone: z.string().trim().max(40).optional().nullable(),
  email: z.string().trim().email('Format email tidak valid').max(150).optional().nullable(),
  address: z.string().trim().optional().nullable(),
  isImport: z.boolean().optional().default(false),
  isActive: z.boolean().optional().default(true),
});

export type CreateVendorInput = z.infer<typeof CreateVendorSchema>;

export const UpdateVendorSchema = CreateVendorSchema.partial();
export type UpdateVendorInput = z.infer<typeof UpdateVendorSchema>;

export const VendorQuerySchema = PaginationQuerySchema.extend({
  isImport: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  isActive: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});

export type VendorQuery = z.infer<typeof VendorQuerySchema>;

export const CreateCustomerSchema = z.object({
  code: z.string().trim().min(1, 'Kode customer wajib diisi').max(50),
  name: z.string().trim().min(1, 'Nama customer wajib diisi').max(180),
  taxId: z.string().trim().max(50).optional().nullable(),
  phone: z.string().trim().max(40).optional().nullable(),
  email: z.string().trim().email('Format email tidak valid').max(150).optional().nullable(),
  address: z.string().trim().optional().nullable(),
  isActive: z.boolean().optional().default(true),
});

export type CreateCustomerInput = z.infer<typeof CreateCustomerSchema>;

export const UpdateCustomerSchema = CreateCustomerSchema.partial();
export type UpdateCustomerInput = z.infer<typeof UpdateCustomerSchema>;

export const CustomerQuerySchema = PaginationQuerySchema.extend({
  isActive: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});

export type CustomerQuery = z.infer<typeof CustomerQuerySchema>;
