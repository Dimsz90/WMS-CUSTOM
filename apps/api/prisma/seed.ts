import 'dotenv/config';
import crypto from 'node:crypto';
import {
  ClearanceStatus,
  CustomsLane,
  DeliveryOrderStatus,
  DocumentCategory,
  DocumentReferenceType,
  InspectionStatus,
  InvoiceMatchStatus,
  ItemType,
  ItemUnitStatus,
  PaymentStatus,
  PoType,
  Prisma,
  PurchaseStatus,
  SalesOrderStatus,
  StocktakeStatus,
  TrackingMode,
  WarehouseType,
  WorkOrderStatus,
} from '@prisma/client';
import bcrypt from 'bcryptjs';
import { prisma, runWithAuditUser } from '../src/lib/prisma';
import { inventoryService } from '../src/services/inventory.service';

interface RoleSeed {
  code: string;
  name: string;
  description: string;
  isSystem: boolean;
}

interface PermissionSeed {
  module: string;
  action: string;
  description: string;
}

interface UserSeed {
  username: string;
  email: string;
  fullName: string;
  roleCode: string;
}

interface WarehouseBinSeed {
  code: string;
  name: string;
  zone: string;
  isFrozen?: boolean;
}

interface WarehouseSeed {
  code: string;
  name: string;
  warehouseType: WarehouseType;
  address: string;
  bins: WarehouseBinSeed[];
}

interface ApprovalMatrixSeed {
  id: string;
  moduleName: string;
  minAmount: string;
  maxAmount: string | null;
  requiredRoleCode: string;
}

interface VendorSeed {
  code: string;
  name: string;
  taxId: string;
  phone: string;
  email: string;
  address: string;
  isImport: boolean;
}

interface CustomerSeed {
  code: string;
  name: string;
  taxId: string;
  phone: string;
  email: string;
  address: string;
}

interface ItemSeed {
  sku: string;
  barcode: string | null;
  name: string;
  description: string;
  categoryCode: string;
  uomCode: string;
  itemType: ItemType;
  trackingMode: TrackingMode;
  minStock: number;
}

interface ItemUnitSeed {
  sku: string;
  vinNo: string;
  engineNo: string;
  color: string;
  productionYear: number;
}

const ROLES: RoleSeed[] = [
  {
    code: 'SUPER_ADMIN',
    name: 'Super Administrator',
    description: 'Full system access across all WMS modules and settings.',
    isSystem: true,
  },
  {
    code: 'WAREHOUSE_MANAGER',
    name: 'Warehouse Manager',
    description: 'Manages warehouse operations, stocktakes, transfers, and approvals.',
    isSystem: true,
  },
  {
    code: 'WAREHOUSE_STAFF',
    name: 'Warehouse Staff',
    description: 'Handles daily receiving, putaway, picking, and stock movements.',
    isSystem: true,
  },
  {
    code: 'PURCHASING',
    name: 'Purchasing',
    description: 'Manages vendors, purchase orders, and import clearance documents.',
    isSystem: true,
  },
  {
    code: 'FINANCE',
    name: 'Finance',
    description: 'Manages 3-way invoice matching, overrides, and financial approvals.',
    isSystem: true,
  },
  {
    code: 'MECHANIC',
    name: 'Mechanic',
    description: 'Handles workshop work orders, unit assembly, and service parts.',
    isSystem: true,
  },
  {
    code: 'BARRACK_PIC',
    name: 'PIC Barak / Satuan',
    description: 'Mengajukan Work Order dan memantau progres unit khusus untuk barak/satuan terkait.',
    isSystem: true,
  },
];

const PERMISSIONS: PermissionSeed[] = [
  // auth
  { module: 'auth', action: 'read', description: 'View own authentication profile and session' },
  { module: 'auth', action: 'update', description: 'Update own password or profile' },

  // rbac
  { module: 'rbac', action: 'read', description: 'View roles, permissions, and user assignments' },
  { module: 'rbac', action: 'create', description: 'Create roles and users' },
  { module: 'rbac', action: 'update', description: 'Update roles, permissions, and user access' },
  { module: 'rbac', action: 'delete', description: 'Deactivate or remove roles and users' },

  // master.item
  { module: 'master.item', action: 'read', description: 'View items, categories, UOMs, and VIN units' },
  { module: 'master.item', action: 'create', description: 'Create items, categories, UOMs, and VIN units' },
  { module: 'master.item', action: 'update', description: 'Update items, categories, UOMs, and VIN units' },
  { module: 'master.item', action: 'delete', description: 'Deactivate or delete items' },

  // master.warehouse
  { module: 'master.warehouse', action: 'read', description: 'View warehouses and storage bins' },
  { module: 'master.warehouse', action: 'create', description: 'Create warehouses and storage bins' },
  { module: 'master.warehouse', action: 'update', description: 'Update warehouses, bins, and freeze status' },
  { module: 'master.warehouse', action: 'delete', description: 'Deactivate or delete warehouses and bins' },

  // master.vendor
  { module: 'master.vendor', action: 'read', description: 'View vendors' },
  { module: 'master.vendor', action: 'create', description: 'Create vendors' },
  { module: 'master.vendor', action: 'update', description: 'Update vendors' },
  { module: 'master.vendor', action: 'delete', description: 'Deactivate or delete vendors' },

  // master.customer
  { module: 'master.customer', action: 'read', description: 'View customers' },
  { module: 'master.customer', action: 'create', description: 'Create customers' },
  { module: 'master.customer', action: 'update', description: 'Update customers' },
  { module: 'master.customer', action: 'delete', description: 'Deactivate or delete customers' },

  // inventory
  { module: 'inventory', action: 'read', description: 'View stock balances and stock ledger' },
  { module: 'inventory', action: 'create', description: 'Record inbound and outbound stock movements' },
  { module: 'inventory', action: 'update', description: 'Reserve, release, transfer, and adjust stock' },
  { module: 'inventory', action: 'delete', description: 'Cancel or reverse draft inventory operations' },

  // approval_matrix
  { module: 'approval_matrix', action: 'read', description: 'View approval matrix rules' },
  { module: 'approval_matrix', action: 'create', description: 'Create approval matrix rules' },
  { module: 'approval_matrix', action: 'update', description: 'Update approval matrix rules' },
  { module: 'approval_matrix', action: 'delete', description: 'Delete approval matrix rules' },

  // purchasing & import clearance
  { module: 'purchasing', action: 'read', description: 'View purchase orders and import clearances' },
  { module: 'purchasing', action: 'create', description: 'Create purchase orders' },
  { module: 'purchasing', action: 'update', description: 'Update, approve PO and update import clearance' },
  { module: 'purchasing', action: 'delete', description: 'Cancel draft purchase orders' },

  // receiving (GRN)
  { module: 'receiving', action: 'read', description: 'View goods receipts (GRN)' },
  { module: 'receiving', action: 'create', description: 'Create draft goods receipts (GRN)' },
  { module: 'receiving', action: 'update', description: 'Inspect and approve goods receipts' },

  // stocktake
  { module: 'stocktake', action: 'read', description: 'View stocktake sessions' },
  { module: 'stocktake', action: 'create', description: 'Create stocktake sessions' },
  { module: 'stocktake', action: 'update', description: 'Submit counts and approve stocktakes' },

  // outbound (SO & DO)
  { module: 'outbound', action: 'read', description: 'View sales orders and delivery orders' },
  { module: 'outbound', action: 'create', description: 'Create sales orders and delivery orders' },
  { module: 'outbound', action: 'update', description: 'Reserve stock, dispatch, and deliver orders' },
  { module: 'outbound', action: 'delete', description: 'Cancel sales orders' },

  // workshop (Work Order)
  { module: 'workshop', action: 'read', description: 'View workshop work orders' },
  { module: 'workshop', action: 'create', description: 'Create work orders and add parts/services' },
  { module: 'workshop', action: 'update', description: 'Update work order status' },

  // finance (3-Way Match Invoices)
  { module: 'finance.invoice', action: 'read', description: 'View supplier invoices and 3-way match status' },
  { module: 'finance.invoice', action: 'create', description: 'Record supplier invoices' },
  { module: 'finance.invoice', action: 'update', description: 'Override discrepancy and update payment status' },
];

const ROLE_PERMISSION_MAP: Record<string, string[]> = {
  WAREHOUSE_MANAGER: [
    'auth:read',
    'auth:update',
    'master.item:read',
    'master.item:create',
    'master.item:update',
    'master.warehouse:read',
    'master.warehouse:create',
    'master.warehouse:update',
    'master.vendor:read',
    'master.customer:read',
    'inventory:read',
    'inventory:create',
    'inventory:update',
    'purchasing:read',
    'purchasing:update',
    'receiving:read',
    'receiving:create',
    'receiving:update',
    'stocktake:read',
    'stocktake:create',
    'stocktake:update',
    'outbound:read',
    'outbound:create',
    'outbound:update',
    'outbound:delete',
    'workshop:read',
    'workshop:update',
    'approval_matrix:read',
  ],
  WAREHOUSE_STAFF: [
    'auth:read',
    'auth:update',
    'master.item:read',
    'master.warehouse:read',
    'master.customer:read',
    'inventory:read',
    'inventory:create',
    'inventory:update',
    'receiving:read',
    'receiving:create',
    'stocktake:read',
    'stocktake:update',
    'outbound:read',
    'outbound:create',
    'outbound:update',
    'workshop:read',
    'workshop:update',
  ],
  PURCHASING: [
    'auth:read',
    'auth:update',
    'master.item:read',
    'master.item:create',
    'master.item:update',
    'master.vendor:read',
    'master.vendor:create',
    'master.vendor:update',
    'inventory:read',
    'purchasing:read',
    'purchasing:create',
    'purchasing:update',
    'purchasing:delete',
    'receiving:read',
  ],
  FINANCE: [
    'auth:read',
    'auth:update',
    'master.vendor:read',
    'master.customer:read',
    'purchasing:read',
    'purchasing:update',
    'receiving:read',
    'finance.invoice:read',
    'finance.invoice:create',
    'finance.invoice:update',
    'approval_matrix:read',
    'approval_matrix:update',
  ],
  MECHANIC: [
    'auth:read',
    'auth:update',
    'master.item:read',
    'master.warehouse:read',
    'master.customer:read',
    'inventory:read',
    'workshop:read',
    'workshop:create',
    'workshop:update',
  ],
  BARRACK_PIC: [
    'auth:read',
    'auth:update',
    'master.item:read',
    'workshop:read',
    'workshop:create',
  ],
};

const USERS: UserSeed[] = [
  {
    username: 'admin',
    email: 'admin@wms-mti.local',
    fullName: 'Super Administrator',
    roleCode: 'SUPER_ADMIN',
  },
  {
    username: 'wh.manager',
    email: 'manager.gudang@wms-mti.local',
    fullName: 'Budi Santoso',
    roleCode: 'WAREHOUSE_MANAGER',
  },
  {
    username: 'wh.staff',
    email: 'staff.gudang@wms-mti.local',
    fullName: 'Andi Pratama',
    roleCode: 'WAREHOUSE_STAFF',
  },
  {
    username: 'purchasing',
    email: 'purchasing@wms-mti.local',
    fullName: 'Siti Rahayu',
    roleCode: 'PURCHASING',
  },
  {
    username: 'finance',
    email: 'finance@wms-mti.local',
    fullName: 'Dewi Lestari',
    roleCode: 'FINANCE',
  },
  {
    username: 'mechanic',
    email: 'mekanik@wms-mti.local',
    fullName: 'Hendra Wijaya',
    roleCode: 'MECHANIC',
  },
];

const WAREHOUSES: WarehouseSeed[] = [
  {
    code: 'MAIN',
    name: 'Main Warehouse',
    warehouseType: WarehouseType.MAIN,
    address: 'Jl. Industri Raya Blok A1, Cikarang Barat, Bekasi',
    bins: [
      { code: 'MAIN-A1', name: 'Main Rack A1 (Fast Moving)', zone: 'ZONE-A' },
      { code: 'MAIN-A2', name: 'Main Rack A2 (Batch Parts)', zone: 'ZONE-A' },
      { code: 'MAIN-B1', name: 'CBU Unit Yard B1', zone: 'ZONE-CBU' },
      { code: 'MAIN-ST01', name: 'Audit Cycle Count Rack (Frozen)', zone: 'ZONE-AUDIT', isFrozen: true },
    ],
  },
  {
    code: 'CKD_SKD',
    name: 'CKD/SKD Warehouse',
    warehouseType: WarehouseType.CKD_SKD,
    address: 'Kawasan Assembly Line 2, Cikarang Barat, Bekasi',
    bins: [
      { code: 'CKD-A1', name: 'CKD Staging A1', zone: 'ZONE-CKD' },
      { code: 'CKD-A2', name: 'SKD Body Kit Rack A2', zone: 'ZONE-CKD' },
    ],
  },
  {
    code: 'WORKSHOP',
    name: 'Workshop Warehouse',
    warehouseType: WarehouseType.WORKSHOP,
    address: 'Service & Workshop Bay, Jl. MT Haryono Kav. 12, Jakarta',
    bins: [
      { code: 'WS-A1', name: 'Workshop Sparepart Bin A1', zone: 'ZONE-WS' },
      { code: 'WS-BAY1', name: 'Workshop Service Bay 1', zone: 'ZONE-BAY' },
    ],
  },
  {
    code: 'QUARANTINE',
    name: 'Quarantine Warehouse',
    warehouseType: WarehouseType.QUARANTINE,
    address: 'QC Hold & Quarantine Area, Cikarang Barat, Bekasi',
    bins: [
      { code: 'QRT-A1', name: 'Quarantine Hold A1', zone: 'ZONE-QRT' },
      { code: 'QRT-DMG', name: 'Damaged / Reject Staging', zone: 'ZONE-QRT' },
    ],
  },
];

const UOMS = [
  { code: 'PCS', name: 'Pieces' },
  { code: 'UNIT', name: 'Unit' },
  { code: 'BOX', name: 'Box' },
  { code: 'SET', name: 'Set' },
  { code: 'LITER', name: 'Liter' },
];

const ITEM_CATEGORIES = [
  {
    code: 'SPAREPART',
    name: 'Sparepart',
    description: 'OEM and aftermarket spare parts',
  },
  {
    code: 'CBU_UNIT',
    name: 'CBU Unit',
    description: 'Completely Built-Up vehicle/equipment units tracked by VIN',
  },
  {
    code: 'CKD_SKD',
    name: 'CKD / SKD',
    description: 'Completely/Semi Knocked-Down assembly kits and components',
  },
  {
    code: 'CONSUMABLE',
    name: 'Consumable',
    description: 'Oils, lubricants, fasteners, and workshop consumables',
  },
  {
    code: 'SERVICE_LTS',
    name: 'Service / LTS',
    description: 'Non-stockable labor, repair, and service items',
  },
];

const VENDORS: VendorSeed[] = [
  {
    code: 'VND-IMP-01',
    name: 'MTI Global Automotive Co., Ltd',
    taxId: 'CN-91310000MA1FL3',
    phone: '+86-553-5955001',
    email: 'export@mtiglobal-auto.com',
    address: 'No. 8 Changchun Road, Wuhu, Anhui, China',
    isImport: true,
  },
  {
    code: 'VND-IMP-02',
    name: 'Shenzhen Powertrain & EV Parts Ltd',
    taxId: 'CN-44030058129011',
    phone: '+86-755-82991002',
    email: 'sales@sz-evparts.com',
    address: 'Nanshan Hi-Tech Park, Shenzhen, Guangdong, China',
    isImport: true,
  },
  {
    code: 'VND-LOC-01',
    name: 'PT Astra Otoparts Tbk',
    taxId: '01.302.456.8-007.000',
    phone: '021-4603550',
    email: 'order@component.astra.co.id',
    address: 'Jl. Raya Pegangsaan Dua Km 2.2, Kelapa Gading, Jakarta Utara',
    isImport: false,
  },
  {
    code: 'VND-LOC-02',
    name: 'PT Pertamina Lubricants',
    taxId: '01.001.664.2-093.000',
    phone: '021-31907190',
    email: 'b2b.sales@pertaminalubricants.com',
    address: 'Gedung Oil Centre Lt. 6, Jl. MH Thamrin Kav. 55, Jakarta Pusat',
    isImport: false,
  },
];

const CUSTOMERS: CustomerSeed[] = [
  {
    code: 'CST-DLR-01',
    name: 'PT Nusantara Auto Dealer Jakarta',
    taxId: '02.411.882.1-012.000',
    phone: '021-57901234',
    email: 'procurement@nusantara-dealer.co.id',
    address: 'Jl. Jend. Sudirman Kav. 45, Jakarta Selatan',
  },
  {
    code: 'CST-DLR-02',
    name: 'PT Surya Motor Surabaya',
    taxId: '02.771.903.4-609.000',
    phone: '031-5342100',
    email: 'purchasing@suryamotor-sby.co.id',
    address: 'Jl. Ahmad Yani No. 188, Surabaya, Jawa Timur',
  },
  {
    code: 'CST-FLT-01',
    name: 'PT Trans Logistik Nusantara (Fleet)',
    taxId: '03.112.509.7-413.000',
    phone: '021-89904567',
    email: 'fleet.ops@translogistik.co.id',
    address: 'Kawasan Industri Jababeka Tahap II, Cikarang, Bekasi',
  },
  {
    code: 'CST-WALKIN',
    name: 'Pelanggan Umum / Walk-In Bengkel',
    taxId: '',
    phone: '-',
    email: 'walkin@wms-mti.local',
    address: 'Counter Service Bengkel MTI',
  },
];

const ITEMS: ItemSeed[] = [
  {
    sku: 'SP-FLT-001',
    barcode: '8990001000011',
    name: 'Filter Oli Mesin OEM MTI',
    description: 'Oil filter cartridge untuk unit bensin & hybrid MTI',
    categoryCode: 'SPAREPART',
    uomCode: 'PCS',
    itemType: ItemType.SPAREPART,
    trackingMode: TrackingMode.NONE,
    minStock: 25,
  },
  {
    sku: 'SP-BRK-002',
    barcode: '8990001000028',
    name: 'Kampas Rem Depan Set (Front Brake Pad)',
    description: 'Set kampas rem depan keramik OEM',
    categoryCode: 'SPAREPART',
    uomCode: 'SET',
    itemType: ItemType.SPAREPART,
    trackingMode: TrackingMode.NONE,
    minStock: 15,
  },
  {
    sku: 'SP-BAT-003',
    barcode: '8990001000035',
    name: 'Modul Baterai LiFePO4 12V Auxiliary',
    description: 'Baterai auxiliary 12V untuk sistem kelistrikan EV',
    categoryCode: 'SPAREPART',
    uomCode: 'UNIT',
    itemType: ItemType.SPAREPART,
    trackingMode: TrackingMode.BATCH,
    minStock: 10,
  },
  {
    sku: 'SP-ECU-004',
    barcode: '8990001000042',
    name: 'Sensor Kecepatan Roda ABS Depan',
    description: 'Wheel speed sensor ABS dengan pelacakan batch produksi',
    categoryCode: 'SPAREPART',
    uomCode: 'PCS',
    itemType: ItemType.SPAREPART,
    trackingMode: TrackingMode.BATCH,
    minStock: 12,
  },
  {
    sku: 'SP-WPR-005',
    barcode: '8990001000059',
    name: 'Wiper Blade Depan Set OEM',
    description: 'Set karet wiper kaca depan (stok sengaja dibuat di bawah minimum untuk demo alert)',
    categoryCode: 'SPAREPART',
    uomCode: 'SET',
    itemType: ItemType.SPAREPART,
    trackingMode: TrackingMode.NONE,
    minStock: 25,
  },
  {
    sku: 'CON-OIL-001',
    barcode: '8990002000018',
    name: 'Oli Mesin Full Synthetic 5W-30 (1L)',
    description: 'Pelumas mesin kemasan botol 1 liter',
    categoryCode: 'CONSUMABLE',
    uomCode: 'LITER',
    itemType: ItemType.CONSUMABLE,
    trackingMode: TrackingMode.BATCH,
    minStock: 50,
  },
  {
    sku: 'CON-RAG-002',
    barcode: '8990002000025',
    name: 'Brake Cleaner & Degreaser 500ml',
    description: 'Cairan pembersih rem dan komponen mekanikal bengkel',
    categoryCode: 'CONSUMABLE',
    uomCode: 'PCS',
    itemType: ItemType.CONSUMABLE,
    trackingMode: TrackingMode.NONE,
    minStock: 20,
  },
  {
    sku: 'CKD-CHAS-01',
    barcode: '8990003000015',
    name: 'Kit Sasis & Subframe Assembly SKD',
    description: 'Paket perakitan sasis depan-belakang lini SKD',
    categoryCode: 'CKD_SKD',
    uomCode: 'SET',
    itemType: ItemType.CKD_SKD,
    trackingMode: TrackingMode.BATCH,
    minStock: 5,
  },
  {
    sku: 'CKD-BODY-02',
    barcode: '8990003000022',
    name: 'Kit Panel Bodi & Pintu SKD',
    description: 'Set panel bodi lengkap untuk perakitan SKD',
    categoryCode: 'CKD_SKD',
    uomCode: 'SET',
    itemType: ItemType.CKD_SKD,
    trackingMode: TrackingMode.BATCH,
    minStock: 5,
  },
  {
    sku: 'CBU-MTI-EV1',
    barcode: '8990004000012',
    name: 'MTI EV-1 Crossover CBU',
    description: 'Kendaraan listrik CBU Crossover 5-seater',
    categoryCode: 'CBU_UNIT',
    uomCode: 'UNIT',
    itemType: ItemType.CBU_UNIT,
    trackingMode: TrackingMode.SERIAL_VIN,
    minStock: 2,
  },
  {
    sku: 'CBU-MTI-TRK',
    barcode: '8990004000029',
    name: 'MTI Light Truck 4x2 CBU',
    description: 'Kendaraan niaga ringan CBU 4x2',
    categoryCode: 'CBU_UNIT',
    uomCode: 'UNIT',
    itemType: ItemType.CBU_UNIT,
    trackingMode: TrackingMode.SERIAL_VIN,
    minStock: 1,
  },
  {
    sku: 'SVC-10000KM',
    barcode: null,
    name: 'Jasa Servis Berkala 10.000 KM (LTS)',
    description: 'Item jasa tenaga kerja mekanik (non-stok)',
    categoryCode: 'SERVICE_LTS',
    uomCode: 'SET',
    itemType: ItemType.SERVICE_LTS,
    trackingMode: TrackingMode.NONE,
    minStock: 0,
  },
];

const ITEM_UNITS: ItemUnitSeed[] = [
  {
    sku: 'CBU-MTI-EV1',
    vinNo: 'MHRMTIEV126000001',
    engineNo: 'EV1MTR260001',
    color: 'Pearl White',
    productionYear: 2026,
  },
  {
    sku: 'CBU-MTI-EV1',
    vinNo: 'MHRMTIEV126000002',
    engineNo: 'EV1MTR260002',
    color: 'Midnight Black',
    productionYear: 2026,
  },
  {
    sku: 'CBU-MTI-EV1',
    vinNo: 'MHRMTIEV126000003',
    engineNo: 'EV1MTR260003',
    color: 'Emerald Silver',
    productionYear: 2026,
  },
  {
    sku: 'CBU-MTI-TRK',
    vinNo: 'MHRMTITRK26000001',
    engineNo: 'TRKDSL260001',
    color: 'Fleet White',
    productionYear: 2026,
  },
  {
    sku: 'CBU-MTI-TRK',
    vinNo: 'MHRMTITRK26000002',
    engineNo: 'TRKDSL260002',
    color: 'Fleet White',
    productionYear: 2026,
  },
];

const APPROVAL_MATRICES: ApprovalMatrixSeed[] = [
  {
    id: '00000000-0000-4000-8000-000000000101',
    moduleName: 'PO',
    minAmount: '0.00',
    maxAmount: '50000000.00',
    requiredRoleCode: 'WAREHOUSE_MANAGER',
  },
  {
    id: '00000000-0000-4000-8000-000000000102',
    moduleName: 'PO',
    minAmount: '50000000.01',
    maxAmount: null,
    requiredRoleCode: 'FINANCE',
  },
  {
    id: '00000000-0000-4000-8000-000000000201',
    moduleName: 'GRN_INSPECTION',
    minAmount: '0.00',
    maxAmount: null,
    requiredRoleCode: 'WAREHOUSE_MANAGER',
  },
  {
    id: '00000000-0000-4000-8000-000000000301',
    moduleName: 'STOCK_ADJUSTMENT',
    minAmount: '0.00',
    maxAmount: '10000000.00',
    requiredRoleCode: 'WAREHOUSE_MANAGER',
  },
  {
    id: '00000000-0000-4000-8000-000000000302',
    moduleName: 'STOCK_ADJUSTMENT',
    minAmount: '10000000.01',
    maxAmount: null,
    requiredRoleCode: 'SUPER_ADMIN',
  },
  {
    id: '00000000-0000-4000-8000-000000000401',
    moduleName: 'INVOICE_OVERRIDE',
    minAmount: '0.00',
    maxAmount: null,
    requiredRoleCode: 'FINANCE',
  },
];

async function hasSeedMovement(referenceId: string): Promise<boolean> {
  const existing = await prisma.stockLedger.findFirst({
    where: { referenceId },
    select: { id: true },
  });
  return Boolean(existing);
}

async function resetDatabaseIfRequested(): Promise<void> {
  const shouldReset = process.env.RESET_DB === 'true' || process.argv.includes('--reset');
  if (!shouldReset) return;

  console.log('RESET_DB=true detected — cleaning existing database records before seeding...');

  const coreTables = [
    'supplier_invoices',
    'wo_items',
    'work_orders',
    'delivery_orders',
    'so_items',
    'sales_orders',
    'stocktake_items',
    'stocktakes',
    'grn_items',
    'goods_receipts',
    'import_clearances',
    'purchase_items',
    'purchases',
    'stock_ledger',
    'stock_balances',
    'document_attachments',
    'item_units',
    'items',
    'item_categories',
    'uoms',
    'warehouse_bins',
    'warehouses',
    'vendors',
    'customers',
    'approval_matrices',
    'audit_logs',
    'role_permissions',
    'users',
    'permissions',
    'roles',
  ];

  const optionalTables = ['item_compatibilities', 'document_blobs', 'user_dashboard_layouts'];

  await prisma.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 0');
  try {
    for (const tbl of coreTables) {
      await prisma.$executeRawUnsafe(`DELETE FROM \`${tbl}\``);
    }
    for (const tbl of optionalTables) {
      try {
        await prisma.$executeRawUnsafe(`DELETE FROM \`${tbl}\``);
      } catch {
        // Optional table may not exist yet — safe to skip
      }
    }
  } finally {
    await prisma.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 1');
  }

  console.log('Database cleaned successfully.');
}

async function main() {
  await resetDatabaseIfRequested();
  console.log('Seeding full operational WMS MTI database...');

  // 1. Roles
  const roleMap = new Map<string, string>();
  for (const role of ROLES) {
    const upsertedRole = await prisma.role.upsert({
      where: { code: role.code },
      update: {
        name: role.name,
        description: role.description,
        isSystem: role.isSystem,
      },
      create: {
        code: role.code,
        name: role.name,
        description: role.description,
        isSystem: role.isSystem,
      },
    });
    roleMap.set(role.code, upsertedRole.id);
  }

  // 2. Permissions & Role-Permission Assignments
  const superAdminRoleId = roleMap.get('SUPER_ADMIN');
  if (!superAdminRoleId) {
    throw new Error('SUPER_ADMIN role not found after seeding roles.');
  }

  const permissionMap = new Map<string, string>();
  for (const perm of PERMISSIONS) {
    const code = `${perm.module}:${perm.action}`;
    const upsertedPerm = await prisma.permission.upsert({
      where: { code },
      update: {
        module: perm.module,
        action: perm.action,
        description: perm.description,
      },
      create: {
        code,
        module: perm.module,
        action: perm.action,
        description: perm.description,
      },
    });
    permissionMap.set(code, upsertedPerm.id);

    await prisma.rolePermission.upsert({
      where: {
        roleId_permissionId: {
          roleId: superAdminRoleId,
          permissionId: upsertedPerm.id,
        },
      },
      update: {},
      create: {
        roleId: superAdminRoleId,
        permissionId: upsertedPerm.id,
      },
    });
  }

  for (const [roleCode, permCodes] of Object.entries(ROLE_PERMISSION_MAP)) {
    const roleId = roleMap.get(roleCode);
    if (!roleId) continue;

    // Sync exact permission set for each operational role
    await prisma.rolePermission.deleteMany({ where: { roleId } });

    for (const permCode of permCodes) {
      const permissionId = permissionMap.get(permCode);
      if (!permissionId) continue;

      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: {
            roleId,
            permissionId,
          },
        },
        update: {},
        create: {
          roleId,
          permissionId,
        },
      });
    }
  }

  // 3. Users (Super Admin + Operational Staff)
  const rawDefaultPassword = process.env.SEED_ADMIN_PASSWORD || 'Admin123!';
  const passwordHash = await bcrypt.hash(rawDefaultPassword, 10);
  const userMap = new Map<string, string>();

  for (const u of USERS) {
    const roleId = roleMap.get(u.roleCode);
    if (!roleId) {
      throw new Error(`Role ${u.roleCode} not found for user ${u.username}.`);
    }

    const upsertedUser = await prisma.user.upsert({
      where: { username: u.username },
      update: {
        email: u.email,
        fullName: u.fullName,
        roleId,
        isActive: true,
        passwordHash,
      },
      create: {
        username: u.username,
        email: u.email,
        fullName: u.fullName,
        passwordHash,
        roleId,
        isActive: true,
      },
    });
    userMap.set(u.username, upsertedUser.id);
  }

  const adminUserId = userMap.get('admin')!;
  const whManagerId = userMap.get('wh.manager')!;
  const whStaffId = userMap.get('wh.staff')!;

  // 4. Warehouses & Bins
  const binMap = new Map<string, string>();
  for (const wh of WAREHOUSES) {
    const upsertedWarehouse = await prisma.warehouse.upsert({
      where: { code: wh.code },
      update: {
        name: wh.name,
        warehouseType: wh.warehouseType,
        address: wh.address,
        isActive: true,
      },
      create: {
        code: wh.code,
        name: wh.name,
        warehouseType: wh.warehouseType,
        address: wh.address,
        isActive: true,
      },
    });

    for (const bin of wh.bins) {
      const upsertedBin = await prisma.warehouseBin.upsert({
        where: {
          warehouseId_code: {
            warehouseId: upsertedWarehouse.id,
            code: bin.code,
          },
        },
        update: {
          name: bin.name,
          zone: bin.zone,
          isFrozen: bin.isFrozen ?? false,
          isActive: true,
        },
        create: {
          warehouseId: upsertedWarehouse.id,
          code: bin.code,
          name: bin.name,
          zone: bin.zone,
          isFrozen: bin.isFrozen ?? false,
          isActive: true,
        },
      });
      binMap.set(bin.code, upsertedBin.id);
    }
  }

  // 5. Master UOMs
  const uomMap = new Map<string, string>();
  for (const uom of UOMS) {
    const upsertedUom = await prisma.uom.upsert({
      where: { code: uom.code },
      update: { name: uom.name },
      create: { code: uom.code, name: uom.name },
    });
    uomMap.set(uom.code, upsertedUom.id);
  }

  // 6. Master Item Categories
  const categoryMap = new Map<string, string>();
  for (const cat of ITEM_CATEGORIES) {
    const upsertedCat = await prisma.itemCategory.upsert({
      where: { code: cat.code },
      update: {
        name: cat.name,
        description: cat.description,
      },
      create: {
        code: cat.code,
        name: cat.name,
        description: cat.description,
      },
    });
    categoryMap.set(cat.code, upsertedCat.id);
  }

  // 7. Vendors & Customers
  for (const v of VENDORS) {
    await prisma.vendor.upsert({
      where: { code: v.code },
      update: {
        name: v.name,
        taxId: v.taxId,
        phone: v.phone,
        email: v.email,
        address: v.address,
        isImport: v.isImport,
        isActive: true,
      },
      create: {
        code: v.code,
        name: v.name,
        taxId: v.taxId,
        phone: v.phone,
        email: v.email,
        address: v.address,
        isImport: v.isImport,
        isActive: true,
      },
    });
  }

  for (const c of CUSTOMERS) {
    await prisma.customer.upsert({
      where: { code: c.code },
      update: {
        name: c.name,
        taxId: c.taxId,
        phone: c.phone,
        email: c.email,
        address: c.address,
        isActive: true,
      },
      create: {
        code: c.code,
        name: c.name,
        taxId: c.taxId,
        phone: c.phone,
        email: c.email,
        address: c.address,
        isActive: true,
      },
    });
  }

  // 8. Master Items
  const itemMap = new Map<string, string>();
  for (const item of ITEMS) {
    const categoryId = categoryMap.get(item.categoryCode);
    const uomId = uomMap.get(item.uomCode);
    if (!categoryId || !uomId) {
      throw new Error(`Missing category/UOM for item ${item.sku}`);
    }

    const upsertedItem = await prisma.item.upsert({
      where: { sku: item.sku },
      update: {
        barcode: item.barcode,
        name: item.name,
        description: item.description,
        categoryId,
        uomId,
        itemType: item.itemType,
        trackingMode: item.trackingMode,
        minStock: new Prisma.Decimal(item.minStock),
        isActive: true,
      },
      create: {
        sku: item.sku,
        barcode: item.barcode,
        name: item.name,
        description: item.description,
        categoryId,
        uomId,
        itemType: item.itemType,
        trackingMode: item.trackingMode,
        minStock: new Prisma.Decimal(item.minStock),
        isActive: true,
      },
    });
    itemMap.set(item.sku, upsertedItem.id);
  }

  // 9. Item Units (CBU VIN Registry) - create only if missing so currentStatus from live operations is preserved
  for (const unit of ITEM_UNITS) {
    const itemId = itemMap.get(unit.sku);
    if (!itemId) continue;

    const existingUnit = await prisma.itemUnit.findUnique({ where: { vinNo: unit.vinNo } });
    if (!existingUnit) {
      await prisma.itemUnit.create({
        data: {
          itemId,
          vinNo: unit.vinNo,
          engineNo: unit.engineNo,
          color: unit.color,
          productionYear: unit.productionYear,
          currentStatus: ItemUnitStatus.IN_TRANSIT,
          currentBinId: null,
        },
      });
    }
  }

  // 10. Approval Matrices
  for (const matrix of APPROVAL_MATRICES) {
    const requiredRoleId = roleMap.get(matrix.requiredRoleCode);
    if (!requiredRoleId) {
      throw new Error(`Role ${matrix.requiredRoleCode} not found for approval matrix ${matrix.moduleName}.`);
    }

    await prisma.approvalMatrix.upsert({
      where: { id: matrix.id },
      update: {
        moduleName: matrix.moduleName,
        minAmount: new Prisma.Decimal(matrix.minAmount),
        maxAmount: matrix.maxAmount ? new Prisma.Decimal(matrix.maxAmount) : null,
        requiredRoleId,
        isActive: true,
      },
      create: {
        id: matrix.id,
        moduleName: matrix.moduleName,
        minAmount: new Prisma.Decimal(matrix.minAmount),
        maxAmount: matrix.maxAmount ? new Prisma.Decimal(matrix.maxAmount) : null,
        requiredRoleId,
        isActive: true,
      },
    });
  }

  // 11. Operational Inventory History & Opening Balances (via InventoryService, idempotent by referenceId)
  await runWithAuditUser(adminUserId, async () => {
    const mainA1 = binMap.get('MAIN-A1')!;
    const mainA2 = binMap.get('MAIN-A2')!;
    const mainB1 = binMap.get('MAIN-B1')!;
    const ckdA1 = binMap.get('CKD-A1')!;
    const ckdA2 = binMap.get('CKD-A2')!;
    const wsA1 = binMap.get('WS-A1')!;
    const qrtA1 = binMap.get('QRT-A1')!;

    // 11a. GRN Sparepart NONE
    if (!(await hasSeedMovement('SEED-GRN-2026-0001'))) {
      await inventoryService.recordMovement({
        itemId: itemMap.get('SP-FLT-001')!,
        binId: mainA1,
        direction: 'IN',
        qty: 120,
        referenceType: 'GRN',
        referenceId: 'SEED-GRN-2026-0001',
        userId: whStaffId,
        notes: 'Penerimaan awal Filter Oli Mesin dari PT Astra Otoparts',
      });
    }

    if (!(await hasSeedMovement('SEED-GRN-2026-0002'))) {
      await inventoryService.recordMovement({
        itemId: itemMap.get('SP-BRK-002')!,
        binId: mainA1,
        direction: 'IN',
        qty: 45,
        referenceType: 'GRN',
        referenceId: 'SEED-GRN-2026-0002',
        userId: whStaffId,
        notes: 'Penerimaan Kampas Rem Depan OEM',
      });
    }

    if (!(await hasSeedMovement('SEED-GRN-2026-0010'))) {
      await inventoryService.recordMovement({
        itemId: itemMap.get('SP-WPR-005')!,
        binId: mainA1,
        direction: 'IN',
        qty: 5,
        referenceType: 'GRN',
        referenceId: 'SEED-GRN-2026-0010',
        userId: whStaffId,
        notes: 'Stok awal Wiper Blade (di bawah minStock 25 untuk demo notifikasi & laporan stok kritis)',
      });
    }

    // 11b. GRN Consumable NONE + Adjustment
    if (!(await hasSeedMovement('SEED-GRN-2026-0003'))) {
      await inventoryService.recordMovement({
        itemId: itemMap.get('CON-RAG-002')!,
        binId: wsA1,
        direction: 'IN',
        qty: 60,
        referenceType: 'GRN',
        referenceId: 'SEED-GRN-2026-0003',
        userId: whStaffId,
        notes: 'Stok awal Brake Cleaner di Workshop',
      });
    }

    if (!(await hasSeedMovement('SEED-ADJ-2026-0001'))) {
      await inventoryService.adjustStock({
        itemId: itemMap.get('CON-RAG-002')!,
        binId: wsA1,
        qtyDelta: -2,
        referenceType: 'STOCK_ADJUSTMENT',
        referenceId: 'SEED-ADJ-2026-0001',
        userId: whManagerId,
        notes: 'Penyesuaian selisih 2 kaleng rusak saat handling',
      });
    }

    // 11c. GRN BATCH items (multiple batches)
    if (!(await hasSeedMovement('SEED-GRN-2026-0004'))) {
      await inventoryService.recordMovement({
        itemId: itemMap.get('SP-BAT-003')!,
        binId: mainA2,
        direction: 'IN',
        qty: 18,
        batchNo: 'BATCH-BAT-2601',
        referenceType: 'GRN',
        referenceId: 'SEED-GRN-2026-0004',
        userId: whStaffId,
        notes: 'Penerimaan Modul Baterai LiFePO4 Batch Jan 2026',
      });
    }

    if (!(await hasSeedMovement('SEED-GRN-2026-0005'))) {
      await inventoryService.recordMovement({
        itemId: itemMap.get('SP-BAT-003')!,
        binId: mainA2,
        direction: 'IN',
        qty: 12,
        batchNo: 'BATCH-BAT-2602',
        referenceType: 'GRN',
        referenceId: 'SEED-GRN-2026-0005',
        userId: whStaffId,
        notes: 'Penerimaan Modul Baterai LiFePO4 Batch Feb 2026',
      });
    }

    if (!(await hasSeedMovement('SEED-GRN-2026-0006'))) {
      await inventoryService.recordMovement({
        itemId: itemMap.get('SP-ECU-004')!,
        binId: mainA2,
        direction: 'IN',
        qty: 30,
        batchNo: 'BATCH-ABS-2601',
        referenceType: 'GRN',
        referenceId: 'SEED-GRN-2026-0006',
        userId: whStaffId,
        notes: 'Penerimaan Sensor ABS Roda Depan',
      });
    }

    if (!(await hasSeedMovement('SEED-GRN-2026-0007'))) {
      await inventoryService.recordMovement({
        itemId: itemMap.get('CON-OIL-001')!,
        binId: wsA1,
        direction: 'IN',
        qty: 200,
        batchNo: 'LOT-OIL-2601',
        referenceType: 'GRN',
        referenceId: 'SEED-GRN-2026-0007',
        userId: whStaffId,
        notes: 'Penerimaan Oli Sintetik Pertamina 5W-30',
      });
    }

    // 11d. GRN CKD/SKD Kits
    if (!(await hasSeedMovement('SEED-GRN-2026-0008'))) {
      await inventoryService.recordMovement({
        itemId: itemMap.get('CKD-CHAS-01')!,
        binId: ckdA1,
        direction: 'IN',
        qty: 10,
        batchNo: 'CKD-LOT-2601',
        referenceType: 'GRN',
        referenceId: 'SEED-GRN-2026-0008',
        userId: whStaffId,
        notes: 'Kedatangan Kontainer Kit Sasis SKD',
      });
    }

    if (!(await hasSeedMovement('SEED-GRN-2026-0009'))) {
      await inventoryService.recordMovement({
        itemId: itemMap.get('CKD-BODY-02')!,
        binId: ckdA2,
        direction: 'IN',
        qty: 8,
        batchNo: 'CKD-LOT-2601',
        referenceType: 'GRN',
        referenceId: 'SEED-GRN-2026-0009',
        userId: whStaffId,
        notes: 'Kedatangan Kontainer Kit Panel Bodi SKD',
      });
    }

    // 11e. Transfer antar bin (MAIN-A1 -> WS-A1) + Quarantine Hold
    if (!(await hasSeedMovement('SEED-TRF-2026-0001'))) {
      await inventoryService.transferStock({
        itemId: itemMap.get('SP-FLT-001')!,
        fromBinId: mainA1,
        toBinId: wsA1,
        qty: 20,
        referenceType: 'TRANSFER',
        referenceId: 'SEED-TRF-2026-0001',
        userId: whStaffId,
        notes: 'Replenishment Filter Oli ke Workshop',
      });
    }

    if (!(await hasSeedMovement('SEED-TRF-2026-0002'))) {
      await inventoryService.transferStock({
        itemId: itemMap.get('SP-ECU-004')!,
        fromBinId: mainA2,
        toBinId: qrtA1,
        qty: 3,
        batchNo: 'BATCH-ABS-2601',
        referenceType: 'QC_HOLD',
        referenceId: 'SEED-TRF-2026-0002',
        userId: whManagerId,
        notes: 'Karantina 3 pcs sensor ABS untuk pengecekan QC',
      });
    }

    // 11f. Reserve & Outbound Spareparts
    if (!(await hasSeedMovement('SEED-RSV-2026-0001'))) {
      await inventoryService.reserveStock({
        itemId: itemMap.get('SP-BRK-002')!,
        binId: mainA1,
        qty: 10,
        referenceType: 'SALES_ORDER',
        referenceId: 'SEED-RSV-2026-0001',
        userId: whStaffId,
        notes: 'Alokasi SO PT Nusantara Auto Dealer',
      });
    }

    if (!(await hasSeedMovement('SEED-WO-2026-0001'))) {
      await inventoryService.recordMovement({
        itemId: itemMap.get('CON-OIL-001')!,
        binId: wsA1,
        direction: 'OUT',
        qty: 16,
        batchNo: 'LOT-OIL-2601',
        referenceType: 'WORK_ORDER',
        referenceId: 'SEED-WO-2026-0001',
        userId: whStaffId,
        notes: 'Pemakaian oli servis berkala 4 unit fleet',
      });
    }

    // 11g. CBU SERIAL_VIN Lifecycle (IN -> RESERVE -> SOLD)
    if (!(await hasSeedMovement('SEED-GRN-VIN-0001'))) {
      await inventoryService.recordMovement({
        itemId: itemMap.get('CBU-MTI-EV1')!,
        binId: mainB1,
        direction: 'IN',
        qty: 1,
        vinNo: 'MHRMTIEV126000001',
        referenceType: 'GRN',
        referenceId: 'SEED-GRN-VIN-0001',
        userId: whStaffId,
        notes: 'Penerimaan CBU EV-1 Pearl White',
      });
      await inventoryService.recordMovement({
        itemId: itemMap.get('CBU-MTI-EV1')!,
        binId: mainB1,
        direction: 'IN',
        qty: 1,
        vinNo: 'MHRMTIEV126000002',
        referenceType: 'GRN',
        referenceId: 'SEED-GRN-VIN-0002',
        userId: whStaffId,
        notes: 'Penerimaan CBU EV-1 Midnight Black',
      });
      await inventoryService.recordMovement({
        itemId: itemMap.get('CBU-MTI-EV1')!,
        binId: mainB1,
        direction: 'IN',
        qty: 1,
        vinNo: 'MHRMTIEV126000003',
        referenceType: 'GRN',
        referenceId: 'SEED-GRN-VIN-0003',
        userId: whStaffId,
        notes: 'Penerimaan CBU EV-1 Emerald Silver',
      });
      await inventoryService.recordMovement({
        itemId: itemMap.get('CBU-MTI-TRK')!,
        binId: mainB1,
        direction: 'IN',
        qty: 1,
        vinNo: 'MHRMTITRK26000001',
        referenceType: 'GRN',
        referenceId: 'SEED-GRN-VIN-0004',
        userId: whStaffId,
        notes: 'Penerimaan CBU Light Truck #1',
      });
      // Unit 5 (MHRMTITRK26000002) sengaja tetap IN_TRANSIT untuk simulasi kedatangan kapal
    }

    if (!(await hasSeedMovement('SEED-RSV-VIN-0001'))) {
      await inventoryService.reserveStock({
        itemId: itemMap.get('CBU-MTI-EV1')!,
        binId: mainB1,
        qty: 1,
        vinNo: 'MHRMTIEV126000002',
        referenceType: 'SALES_ORDER',
        referenceId: 'SEED-RSV-VIN-0001',
        userId: whStaffId,
        notes: 'Unit EV-1 direservasi untuk PT Nusantara Auto Dealer',
      });
    }

    if (!(await hasSeedMovement('SEED-DO-VIN-0001'))) {
      await inventoryService.reserveStock({
        itemId: itemMap.get('CBU-MTI-EV1')!,
        binId: mainB1,
        qty: 1,
        vinNo: 'MHRMTIEV126000003',
        referenceType: 'SALES_ORDER',
        referenceId: 'SEED-RSV-VIN-0002',
        userId: whStaffId,
        notes: 'Reservasi sebelum Delivery Order',
      });
      await inventoryService.consumeReserved({
        itemId: itemMap.get('CBU-MTI-EV1')!,
        binId: mainB1,
        qty: 1,
        vinNo: 'MHRMTIEV126000003',
        referenceType: 'DELIVERY_ORDER',
        referenceId: 'SEED-DO-VIN-0001',
        userId: whStaffId,
        outboundUnitStatus: ItemUnitStatus.SOLD,
        notes: 'Pengiriman unit CBU ke PT Surya Motor Surabaya',
      });
    }
  });

  // 12. Full Transactional Documents (PO, Import Clearance, GRN, Stocktake, SO/DO, WO, 3-Way Invoice)
  const vendorImp1 = await prisma.vendor.findUniqueOrThrow({ where: { code: 'VND-IMP-01' } });
  const vendorLoc1 = await prisma.vendor.findUniqueOrThrow({ where: { code: 'VND-LOC-01' } });
  const custDlr1 = await prisma.customer.findUniqueOrThrow({ where: { code: 'CST-DLR-01' } });
  const custDlr2 = await prisma.customer.findUniqueOrThrow({ where: { code: 'CST-DLR-02' } });
  const custFlt1 = await prisma.customer.findUniqueOrThrow({ where: { code: 'CST-FLT-01' } });
  const mainWh = await prisma.warehouse.findUniqueOrThrow({ where: { code: 'MAIN' } });
  const mechanicId = userMap.get('mechanic')!;

  const mainA1 = binMap.get('MAIN-A1')!;
  const mainB1 = binMap.get('MAIN-B1')!;
  const mainSt01 = binMap.get('MAIN-ST01')!;
  const wsA1 = binMap.get('WS-A1')!;

  // 12a. Purchases & Import Clearance
  let poImport = await prisma.purchase.findUnique({
    where: { poNumber: 'PO-2026-0001' },
    include: { items: true },
  });
  if (!poImport) {
    poImport = await prisma.purchase.create({
      data: {
        poNumber: 'PO-2026-0001',
        supplierId: vendorImp1.id,
        poType: PoType.IMPORT,
        currency: 'IDR',
        status: PurchaseStatus.COMPLETED,
        notes: 'Import CBU EV-1 Batch Q1 2026',
        items: {
          create: [
            {
              itemId: itemMap.get('CBU-MTI-EV1')!,
              qtyOrdered: new Prisma.Decimal(3),
              qtyReceived: new Prisma.Decimal(3),
              unitPrice: new Prisma.Decimal(325000000),
            },
          ],
        },
        importClearance: {
          create: {
            blNo: 'BL-CNSHA-20260115',
            pibNo: 'PIB-040200-2026-001122',
            customsLane: CustomsLane.GREEN,
            sppbNo: 'SPPB-2026-88901',
            clearanceStatus: ClearanceStatus.SPPB_RELEASED,
          },
        },
      },
      include: { items: true },
    });

    const clearance = await prisma.importClearance.findUniqueOrThrow({ where: { purchaseId: poImport.id } });
    await prisma.documentAttachment.createMany({
      data: [
        {
          referenceType: DocumentReferenceType.CLEARANCE,
          referenceId: clearance.id,
          docCategory: DocumentCategory.BL,
          originalName: 'BL-CNSHA-20260115.pdf',
          mimeType: 'application/pdf',
          fileSize: 245120,
          filePath: 'storage/uploads/clearance/BL-CNSHA-20260115.pdf',
          uploadedBy: userMap.get('purchasing')!,
        },
        {
          referenceType: DocumentReferenceType.CLEARANCE,
          referenceId: clearance.id,
          docCategory: DocumentCategory.SPPB,
          originalName: 'SPPB-2026-88901.pdf',
          mimeType: 'application/pdf',
          fileSize: 184320,
          filePath: 'storage/uploads/clearance/SPPB-2026-88901.pdf',
          uploadedBy: userMap.get('purchasing')!,
        },
      ],
    });
  }

  let poLocal = await prisma.purchase.findUnique({
    where: { poNumber: 'PO-2026-0002' },
    include: { items: true },
  });
  if (!poLocal) {
    poLocal = await prisma.purchase.create({
      data: {
        poNumber: 'PO-2026-0002',
        supplierId: vendorLoc1.id,
        poType: PoType.LOCAL,
        currency: 'IDR',
        status: PurchaseStatus.PARTIAL_RECEIVED,
        notes: 'Pengadaan rutin sparepart fast moving',
        items: {
          create: [
            {
              itemId: itemMap.get('SP-FLT-001')!,
              qtyOrdered: new Prisma.Decimal(150),
              qtyReceived: new Prisma.Decimal(120),
              unitPrice: new Prisma.Decimal(65000),
            },
            {
              itemId: itemMap.get('SP-BRK-002')!,
              qtyOrdered: new Prisma.Decimal(50),
              qtyReceived: new Prisma.Decimal(45),
              unitPrice: new Prisma.Decimal(420000),
            },
          ],
        },
      },
      include: { items: true },
    });
  }

  // 12b. Goods Receipts (GRN)
  let grn1 = await prisma.goodsReceipt.findUnique({ where: { grnNumber: 'GRN-2026-0001' } });
  if (!grn1 && poImport.items.length > 0) {
    grn1 = await prisma.goodsReceipt.create({
      data: {
        grnNumber: 'GRN-2026-0001',
        purchaseId: poImport.id,
        warehouseId: mainWh.id,
        inspectionStatus: InspectionStatus.PASSED,
        inspectedBy: whStaffId,
        approvedBy: whManagerId,
        notes: 'Inspeksi CBU EV-1 lengkap, kondisi mulus',
        items: {
          create: [
            {
              purchaseItemId: poImport.items[0].id,
              itemId: itemMap.get('CBU-MTI-EV1')!,
              qtyTally: new Prisma.Decimal(1),
              qtyAccepted: new Prisma.Decimal(1),
              qtyRejected: new Prisma.Decimal(0),
              vinNo: 'MHRMTIEV126000001',
              targetBinId: mainB1,
            },
            {
              purchaseItemId: poImport.items[0].id,
              itemId: itemMap.get('CBU-MTI-EV1')!,
              qtyTally: new Prisma.Decimal(1),
              qtyAccepted: new Prisma.Decimal(1),
              qtyRejected: new Prisma.Decimal(0),
              vinNo: 'MHRMTIEV126000002',
              targetBinId: mainB1,
            },
            {
              purchaseItemId: poImport.items[0].id,
              itemId: itemMap.get('CBU-MTI-EV1')!,
              qtyTally: new Prisma.Decimal(1),
              qtyAccepted: new Prisma.Decimal(1),
              qtyRejected: new Prisma.Decimal(0),
              vinNo: 'MHRMTIEV126000003',
              targetBinId: mainB1,
            },
          ],
        },
      },
    });
  }

  let grn2 = await prisma.goodsReceipt.findUnique({ where: { grnNumber: 'GRN-2026-0002' } });
  if (!grn2 && poLocal.items.length >= 2) {
    grn2 = await prisma.goodsReceipt.create({
      data: {
        grnNumber: 'GRN-2026-0002',
        purchaseId: poLocal.id,
        warehouseId: mainWh.id,
        inspectionStatus: InspectionStatus.PARTIAL_REJECT,
        inspectedBy: whStaffId,
        approvedBy: whManagerId,
        notes: '5 set kampas rem kemasan penyok ditolak',
        items: {
          create: [
            {
              purchaseItemId: poLocal.items[0].id,
              itemId: itemMap.get('SP-FLT-001')!,
              qtyTally: new Prisma.Decimal(120),
              qtyAccepted: new Prisma.Decimal(120),
              qtyRejected: new Prisma.Decimal(0),
              targetBinId: mainA1,
            },
            {
              purchaseItemId: poLocal.items[1].id,
              itemId: itemMap.get('SP-BRK-002')!,
              qtyTally: new Prisma.Decimal(50),
              qtyAccepted: new Prisma.Decimal(45),
              qtyRejected: new Prisma.Decimal(5),
              targetBinId: mainA1,
            },
          ],
        },
      },
    });
  }

  // 12c. Stocktake (Cycle Count aktif di MAIN-ST01)
  const existingSt = await prisma.stocktake.findUnique({ where: { stNumber: 'ST-2026-0001' } });
  if (!existingSt) {
    await prisma.stocktake.create({
      data: {
        stNumber: 'ST-2026-0001',
        warehouseId: mainWh.id,
        freezeBins: true,
        status: StocktakeStatus.COUNTING,
        notes: 'Cycle count bulanan rack MAIN-ST01',
        items: {
          create: [
            {
              binId: mainSt01,
              itemId: itemMap.get('SP-FLT-001')!,
              systemQty: new Prisma.Decimal(0),
              physicalQty: new Prisma.Decimal(0),
              varianceQty: new Prisma.Decimal(0),
            },
          ],
        },
      },
    });
  }

  // 12d. Sales Orders & Delivery Orders
  const existingSo1 = await prisma.salesOrder.findUnique({ where: { soNumber: 'SO-2026-0001' } });
  if (!existingSo1) {
    await prisma.salesOrder.create({
      data: {
        soNumber: 'SO-2026-0001',
        customerId: custDlr1.id,
        status: SalesOrderStatus.RESERVED,
        notes: 'Order dealer Jakarta (1 unit EV-1 + 10 set kampas rem)',
        items: {
          create: [
            {
              itemId: itemMap.get('CBU-MTI-EV1')!,
              qtyOrdered: new Prisma.Decimal(1),
              qtyReserved: new Prisma.Decimal(1),
              qtyPicked: new Prisma.Decimal(0),
            },
            {
              itemId: itemMap.get('SP-BRK-002')!,
              qtyOrdered: new Prisma.Decimal(10),
              qtyReserved: new Prisma.Decimal(10),
              qtyPicked: new Prisma.Decimal(0),
            },
          ],
        },
      },
    });
  }

  const existingSo2 = await prisma.salesOrder.findUnique({ where: { soNumber: 'SO-2026-0002' } });
  if (!existingSo2) {
    await prisma.salesOrder.create({
      data: {
        soNumber: 'SO-2026-0002',
        customerId: custDlr2.id,
        status: SalesOrderStatus.SHIPPED,
        notes: 'Pengiriman unit EV-1 ke Surabaya',
        items: {
          create: [
            {
              itemId: itemMap.get('CBU-MTI-EV1')!,
              qtyOrdered: new Prisma.Decimal(1),
              qtyReserved: new Prisma.Decimal(0),
              qtyPicked: new Prisma.Decimal(1),
            },
          ],
        },
        deliveryOrders: {
          create: [
            {
              doNumber: 'DO-2026-0001',
              shippingDate: new Date('2026-12-05'),
              driverInfo: 'Towing Ekspres B 9912 MTI (Pak Slamet)',
              status: DeliveryOrderStatus.DELIVERED,
            },
          ],
        },
      },
    });
  }

  // 12e. Work Order Bengkel
  const existingWo = await prisma.workOrder.findUnique({ where: { woNumber: 'WO-2026-0001' } });
  if (!existingWo) {
    const truckUnit = await prisma.itemUnit.findUnique({ where: { vinNo: 'MHRMTITRK26000001' } });
    await prisma.workOrder.create({
      data: {
        woNumber: 'WO-2026-0001',
        itemUnitId: truckUnit?.id ?? null,
        customerId: custFlt1.id,
        mechanicId,
        complaintNotes: 'Servis berkala 10.000 KM & ganti oli mesin fleet',
        status: WorkOrderStatus.IN_PROGRESS,
        items: {
          create: [
            {
              itemId: itemMap.get('CON-OIL-001')!,
              batchNo: 'LOT-OIL-2601',
              binId: wsA1,
              qtyUsed: new Prisma.Decimal(16),
              unitPrice: new Prisma.Decimal(115000),
            },
            {
              itemId: itemMap.get('SVC-10000KM')!,
              batchNo: '',
              binId: null,
              qtyUsed: new Prisma.Decimal(1),
              unitPrice: new Prisma.Decimal(750000),
            },
          ],
        },
      },
    });
  }

  // 12f. Supplier Invoices (Three-Way Matching)
  const existingInv1 = await prisma.supplierInvoice.findUnique({ where: { invoiceNumber: 'INV-MTI-2026-001' } });
  if (!existingInv1 && grn1) {
    await prisma.supplierInvoice.create({
      data: {
        invoiceNumber: 'INV-MTI-2026-001',
        purchaseId: poImport.id,
        grnId: grn1.id,
        invoiceAmount: new Prisma.Decimal(975000000),
        matchStatus: InvoiceMatchStatus.MATCHED,
        paymentStatus: PaymentStatus.PAID,
        notes: '3-Way Match sesuai (3 unit EV-1 @ Rp 325.000.000)',
      },
    });
  }

  const existingInv2 = await prisma.supplierInvoice.findUnique({ where: { invoiceNumber: 'INV-AOP-2026-002' } });
  if (!existingInv2 && grn2) {
    await prisma.supplierInvoice.create({
      data: {
        invoiceNumber: 'INV-AOP-2026-002',
        purchaseId: poLocal.id,
        grnId: grn2.id,
        invoiceAmount: new Prisma.Decimal(28800000),
        matchStatus: InvoiceMatchStatus.DISCREPANCY,
        paymentStatus: PaymentStatus.UNPAID,
        notes: 'Tagihan vendor mencakup 5 set kampas rem yang di-reject di GRN-2026-0002',
      },
    });
  }

  // 13. Additional Interactive Testing Scenarios (Ready to Try in UI)
  const vendorImp2 = await prisma.vendor.findUniqueOrThrow({ where: { code: 'VND-IMP-02' } });
  const vendorLoc2 = await prisma.vendor.findUniqueOrThrow({ where: { code: 'VND-LOC-02' } });
  const wsWh = await prisma.warehouse.findUniqueOrThrow({ where: { code: 'WORKSHOP' } });
  const mainA2 = binMap.get('MAIN-A2')!;

  // 13a. PO DRAFT <= 50jt (untuk coba Approve PO oleh WAREHOUSE_MANAGER / admin)
  const existingPo3 = await prisma.purchase.findUnique({ where: { poNumber: 'PO-2026-0003' } });
  if (!existingPo3) {
    await prisma.purchase.create({
      data: {
        poNumber: 'PO-2026-0003',
        supplierId: vendorLoc2.id,
        poType: PoType.LOCAL,
        currency: 'IDR',
        status: PurchaseStatus.DRAFT,
        notes: 'Demo Approval PO <= Rp 50 jt (bisa di-approve Warehouse Manager)',
        items: {
          create: [
            {
              itemId: itemMap.get('CON-OIL-001')!,
              qtyOrdered: new Prisma.Decimal(100),
              qtyReceived: new Prisma.Decimal(0),
              unitPrice: new Prisma.Decimal(95000),
            },
            {
              itemId: itemMap.get('SP-WPR-005')!,
              qtyOrdered: new Prisma.Decimal(30),
              qtyReceived: new Prisma.Decimal(0),
              unitPrice: new Prisma.Decimal(100000),
            },
          ],
        },
      },
    });
  }

  // 13b. PO DRAFT > 50jt (untuk coba Approval Matrix PO > 50jt oleh FINANCE / admin)
  const existingPo4 = await prisma.purchase.findUnique({ where: { poNumber: 'PO-2026-0004' } });
  if (!existingPo4) {
    await prisma.purchase.create({
      data: {
        poNumber: 'PO-2026-0004',
        supplierId: vendorImp1.id,
        poType: PoType.IMPORT,
        currency: 'IDR',
        status: PurchaseStatus.DRAFT,
        notes: 'Demo Approval PO > Rp 50 jt (membutuhkan persetujuan Finance / Super Admin)',
        items: {
          create: [
            {
              itemId: itemMap.get('CBU-MTI-TRK')!,
              qtyOrdered: new Prisma.Decimal(1),
              qtyReceived: new Prisma.Decimal(0),
              unitPrice: new Prisma.Decimal(340000000),
            },
          ],
        },
      },
    });
  }

  // 13c. PO CKD_SKD APPROVED dengan Import Clearance PIB_SUBMITTED (Jalur Kuning - siap test update SPPB + Upload Dokumen)
  const existingPo5 = await prisma.purchase.findUnique({ where: { poNumber: 'PO-2026-0005' } });
  if (!existingPo5) {
    await prisma.purchase.create({
      data: {
        poNumber: 'PO-2026-0005',
        supplierId: vendorImp2.id,
        poType: PoType.CKD_SKD,
        currency: 'IDR',
        status: PurchaseStatus.APPROVED,
        notes: 'Demo Import Clearance: ubah PIB_SUBMITTED -> SPPB_RELEASED & upload dokumen Bea Cukai',
        items: {
          create: [
            {
              itemId: itemMap.get('CKD-CHAS-01')!,
              qtyOrdered: new Prisma.Decimal(4),
              qtyReceived: new Prisma.Decimal(0),
              unitPrice: new Prisma.Decimal(45000000),
            },
          ],
        },
        importClearance: {
          create: {
            blNo: 'BL-CNSZX-20260301',
            pibNo: 'PIB-040200-2026-004455',
            customsLane: CustomsLane.YELLOW,
            sppbNo: null,
            clearanceStatus: ClearanceStatus.PIB_SUBMITTED,
          },
        },
      },
    });
  }

  // 13d. PO LOCAL APPROVED + GRN PENDING (siap coba Inspeksi QC, Partial Reject, Upload Foto & Cetak QR)
  let po6 = await prisma.purchase.findUnique({
    where: { poNumber: 'PO-2026-0006' },
    include: { items: true },
  });
  if (!po6) {
    po6 = await prisma.purchase.create({
      data: {
        poNumber: 'PO-2026-0006',
        supplierId: vendorLoc1.id,
        poType: PoType.LOCAL,
        currency: 'IDR',
        status: PurchaseStatus.APPROVED,
        notes: 'Demo Receiving: sudah ada GRN-2026-0003 berstatus PENDING QC',
        items: {
          create: [
            {
              itemId: itemMap.get('SP-BAT-003')!,
              qtyOrdered: new Prisma.Decimal(20),
              qtyReceived: new Prisma.Decimal(0),
              unitPrice: new Prisma.Decimal(1450000),
            },
            {
              itemId: itemMap.get('CON-RAG-002')!,
              qtyOrdered: new Prisma.Decimal(25),
              qtyReceived: new Prisma.Decimal(0),
              unitPrice: new Prisma.Decimal(45000),
            },
          ],
        },
      },
      include: { items: true },
    });
  }

  const existingGrn3 = await prisma.goodsReceipt.findUnique({ where: { grnNumber: 'GRN-2026-0003' } });
  if (!existingGrn3 && po6.items.length >= 2) {
    await prisma.goodsReceipt.create({
      data: {
        grnNumber: 'GRN-2026-0003',
        purchaseId: po6.id,
        warehouseId: mainWh.id,
        inspectionStatus: InspectionStatus.PENDING,
        inspectedBy: whStaffId,
        notes: 'Menunggu inspeksi QC (siap dicoba Approve / Partial Reject + Upload Foto)',
        items: {
          create: [
            {
              purchaseItemId: po6.items[0].id,
              itemId: itemMap.get('SP-BAT-003')!,
              qtyTally: new Prisma.Decimal(10),
              batchNo: 'BATCH-BAT-2603',
              targetBinId: mainA2,
            },
            {
              purchaseItemId: po6.items[1].id,
              itemId: itemMap.get('CON-RAG-002')!,
              qtyTally: new Prisma.Decimal(15),
              targetBinId: mainA1,
            },
          ],
        },
      },
    });
  }

  // 13e. Stocktake COUNTING di Workshop (siap dicoba scan barcode +1 & Approve)
  const existingSt2 = await prisma.stocktake.findUnique({ where: { stNumber: 'ST-2026-0002' } });
  if (!existingSt2) {
    await prisma.stocktake.create({
      data: {
        stNumber: 'ST-2026-0002',
        warehouseId: wsWh.id,
        freezeBins: false,
        status: StocktakeStatus.COUNTING,
        notes: 'Demo Stocktake Workshop (siap input hitung fisik / scan barcode & approve)',
        items: {
          create: [
            {
              binId: wsA1,
              itemId: itemMap.get('CON-OIL-001')!,
              batchNo: 'LOT-OIL-2601',
              systemQty: new Prisma.Decimal(184),
            },
            {
              binId: wsA1,
              itemId: itemMap.get('CON-RAG-002')!,
              systemQty: new Prisma.Decimal(58),
            },
          ],
        },
      },
    });
  }

  // 13f. Sales Orders OPEN (cukup stok & kurang stok) + Delivery Order DRAFT (siap Dispatch)
  const existingSo3 = await prisma.salesOrder.findUnique({ where: { soNumber: 'SO-2026-0003' } });
  if (!existingSo3) {
    await prisma.salesOrder.create({
      data: {
        soNumber: 'SO-2026-0003',
        customerId: custDlr1.id,
        status: SalesOrderStatus.OPEN,
        notes: 'Demo Reservasi Stok: stok mencukupi (20 Filter Oli + 1 Unit EV-1)',
        items: {
          create: [
            {
              itemId: itemMap.get('SP-FLT-001')!,
              qtyOrdered: new Prisma.Decimal(20),
            },
            {
              itemId: itemMap.get('CBU-MTI-EV1')!,
              qtyOrdered: new Prisma.Decimal(1),
            },
          ],
        },
      },
    });
  }

  const existingSo4 = await prisma.salesOrder.findUnique({ where: { soNumber: 'SO-2026-0004' } });
  if (!existingSo4) {
    await prisma.salesOrder.create({
      data: {
        soNumber: 'SO-2026-0004',
        customerId: custDlr2.id,
        status: SalesOrderStatus.OPEN,
        notes: 'Demo Stok Kurang: order 500 Kampas Rem melebihi stok tersedia',
        items: {
          create: [
            {
              itemId: itemMap.get('SP-BRK-002')!,
              qtyOrdered: new Prisma.Decimal(500),
            },
          ],
        },
      },
    });
  }

  const so1Record = await prisma.salesOrder.findUnique({ where: { soNumber: 'SO-2026-0001' } });
  const existingDo2 = await prisma.deliveryOrder.findUnique({ where: { doNumber: 'DO-2026-0002' } });
  if (!existingDo2 && so1Record) {
    await prisma.deliveryOrder.create({
      data: {
        doNumber: 'DO-2026-0002',
        soId: so1Record.id,
        shippingDate: new Date('2026-12-12'),
        driverInfo: 'Box Ekspres B 8821 MTI (Pak Agus)',
        status: DeliveryOrderStatus.DRAFT,
      },
    });
  }

  // 13g. Work Order OPEN pada unit VIN EV-1 (siap tambah part/jasa & ubah status)
  const existingWo2 = await prisma.workOrder.findUnique({ where: { woNumber: 'WO-2026-0002' } });
  if (!existingWo2) {
    const evUnit1 = await prisma.itemUnit.findUnique({ where: { vinNo: 'MHRMTIEV126000001' } });
    await prisma.workOrder.create({
      data: {
        woNumber: 'WO-2026-0002',
        itemUnitId: evUnit1?.id ?? null,
        customerId: custDlr1.id,
        mechanicId,
        complaintNotes: 'PDI & pengecekan rem depan sebelum serah terima unit EV-1',
        status: WorkOrderStatus.OPEN,
      },
    });
  }

  // 13h. Supplier Invoice MATCHED UNPAID (siap coba tombol Tandai Lunas)
  const existingInv3 = await prisma.supplierInvoice.findUnique({ where: { invoiceNumber: 'INV-MTI-2026-003' } });
  if (!existingInv3 && grn1) {
    await prisma.supplierInvoice.create({
      data: {
        invoiceNumber: 'INV-MTI-2026-003',
        purchaseId: poImport.id,
        grnId: grn1.id,
        invoiceAmount: new Prisma.Decimal(975000000),
        matchStatus: InvoiceMatchStatus.MATCHED,
        paymentStatus: PaymentStatus.UNPAID,
        notes: 'Demo 3-Way Match sesuai & siap ditandai lunas (PAID)',
      },
    });
  }

  // ==========================================================================
  // 14. FULL LIVE-OPERATION SHOWCASE (ISUZU COMPATIBILITY, MULTI-DAY CHARTS, ALL STATUSES)
  // ==========================================================================
  const catSparepart = await prisma.itemCategory.findUniqueOrThrow({ where: { code: 'SPAREPART' } });
  const catCbu = await prisma.itemCategory.findUniqueOrThrow({ where: { code: 'CBU_UNIT' } });
  const uomPcs = await prisma.uom.findUniqueOrThrow({ where: { code: 'PCS' } });
  const uomUnit = await prisma.uom.findUniqueOrThrow({ where: { code: 'UNIT' } });

  const showcaseItems: Array<{
    sku: string;
    barcode: string;
    name: string;
    description: string;
    categoryId: string;
    uomId: string;
    itemType: ItemType;
    trackingMode: TrackingMode;
    minStock: number;
  }> = [
    {
      sku: 'CBU-ISZ-TIPEA',
      barcode: '8990009000011',
      name: 'Isuzu Elf NMR 71 (Tipe A)',
      description: 'Truk ringan Isuzu Elf NMR 71 — Unit Induk CBU Tipe A',
      categoryId: catCbu.id,
      uomId: uomUnit.id,
      itemType: ItemType.CBU_UNIT,
      trackingMode: TrackingMode.SERIAL_VIN,
      minStock: 2,
    },
    {
      sku: 'CBU-ISZ-TIPEB',
      barcode: '8990009000028',
      name: 'Isuzu Giga FVR 34 (Tipe B)',
      description: 'Truk medium Isuzu Giga FVR 34 — Unit Induk CBU Tipe B',
      categoryId: catCbu.id,
      uomId: uomUnit.id,
      itemType: ItemType.CBU_UNIT,
      trackingMode: TrackingMode.SERIAL_VIN,
      minStock: 1,
    },
    {
      sku: 'SP-MUR-001',
      barcode: '8990009000035',
      name: 'Mur Roda M20 Baja (Mur A)',
      description: 'Mur roda heavy duty kompatibel dengan Isuzu Tipe A & Tipe B',
      categoryId: catSparepart.id,
      uomId: uomPcs.id,
      itemType: ItemType.SPAREPART,
      trackingMode: TrackingMode.NONE,
      minStock: 40,
    },
    {
      sku: 'SP-FAN-001',
      barcode: '8990009000042',
      name: 'Fan Belt Heavy Duty Isuzu',
      description: 'V-Belt kipas radiator khusus mesin diesel Isuzu Tipe A (stok kritis)',
      categoryId: catSparepart.id,
      uomId: uomPcs.id,
      itemType: ItemType.SPAREPART,
      trackingMode: TrackingMode.NONE,
      minStock: 20,
    },
    {
      sku: 'SP-DEAD-001',
      barcode: '8990009000059',
      name: 'Kaca Spion Kabin Model Lama',
      description: 'Stok mengendap (Non-Moving / Dead Stock) untuk uji analitik FSN',
      categoryId: catSparepart.id,
      uomId: uomPcs.id,
      itemType: ItemType.SPAREPART,
      trackingMode: TrackingMode.NONE,
      minStock: 2,
    },
  ];

  for (const sItem of showcaseItems) {
    const upserted = await prisma.item.upsert({
      where: { sku: sItem.sku },
      update: { name: sItem.name, description: sItem.description, minStock: sItem.minStock },
      create: sItem,
    });
    itemMap.set(sItem.sku, upserted.id);
  }

  // Seed physical VIN units for Isuzu Tipe A & Tipe B
  const isuzuUnits = [
    {
      sku: 'CBU-ISZ-TIPEA',
      vinNo: 'MHCNMR710TK000101',
      engineNo: '4HG1-T-88101',
      color: 'Putih',
      productionYear: 2026,
      status: ItemUnitStatus.IN_SERVICE,
      binId: mainA1,
      customerId: custDlr1.id,
    },
    {
      sku: 'CBU-ISZ-TIPEA',
      vinNo: 'MHCNMR710TK000102',
      engineNo: '4HG1-T-88102',
      color: 'Putih',
      productionYear: 2026,
      status: ItemUnitStatus.IN_STOCK,
      binId: mainA1,
      customerId: null,
    },
    {
      sku: 'CBU-ISZ-TIPEB',
      vinNo: 'MHCFVR340TK000201',
      engineNo: '6HK1-T-99201',
      color: 'Silver',
      productionYear: 2026,
      status: ItemUnitStatus.IN_TRANSIT,
      binId: null,
      customerId: null,
    },
  ];

  for (const u of isuzuUnits) {
    await prisma.itemUnit.upsert({
      where: { vinNo: u.vinNo },
      update: {},
      create: {
        itemId: itemMap.get(u.sku)!,
        vinNo: u.vinNo,
        engineNo: u.engineNo,
        color: u.color,
        productionYear: u.productionYear,
        currentStatus: u.status,
        currentBinId: u.binId,
        customerId: u.customerId,
      },
    });
  }

  // Ensure item_compatibilities table & seed Many-to-Many Part-to-Parent relations
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS item_compatibilities (
      id CHAR(36) NOT NULL PRIMARY KEY,
      parent_item_id CHAR(36) NOT NULL,
      child_item_id CHAR(36) NOT NULL,
      qty_per_unit DECIMAL(18, 4) NULL,
      position_notes VARCHAR(160) NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      UNIQUE KEY uq_item_compat_pair (parent_item_id, child_item_id),
      INDEX idx_item_compat_parent (parent_item_id),
      INDEX idx_item_compat_child (child_item_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  const compatPairs: Array<{
    parentSku: string;
    childSku: string;
    qtyPerUnit: number;
    positionNotes: string;
  }> = [
    { parentSku: 'CBU-ISZ-TIPEA', childSku: 'SP-MUR-001', qtyPerUnit: 6, positionNotes: 'Roda Depan & Belakang' },
    { parentSku: 'CBU-ISZ-TIPEB', childSku: 'SP-MUR-001', qtyPerUnit: 8, positionNotes: 'Roda Belakang Double' },
    { parentSku: 'CBU-ISZ-TIPEA', childSku: 'SP-FAN-001', qtyPerUnit: 1, positionNotes: 'Mesin Depan / Radiator' },
    { parentSku: 'CBU-ISZ-TIPEA', childSku: 'SP-FLT-001', qtyPerUnit: 1, positionNotes: 'Mesin Samping Kiri' },
    { parentSku: 'CBU-ISZ-TIPEB', childSku: 'SP-FLT-001', qtyPerUnit: 2, positionNotes: 'Dual Oil Filter' },
    { parentSku: 'CBU-ISZ-TIPEA', childSku: 'SP-BRK-002', qtyPerUnit: 2, positionNotes: 'Rem Depan Kiri/Kanan' },
    { parentSku: 'CBU-MTI-EV1', childSku: 'SP-BRK-002', qtyPerUnit: 2, positionNotes: 'Cakram Depan EV-1' },
    { parentSku: 'CBU-MTI-EV1', childSku: 'SP-BAT-003', qtyPerUnit: 1, positionNotes: 'Aki Auxiliary 12V' },
    { parentSku: 'CBU-ISZ-TIPEA', childSku: 'CON-OIL-001', qtyPerUnit: 8, positionNotes: 'Oli Mesin Servis Berkala' },
    { parentSku: 'CBU-ISZ-TIPEB', childSku: 'CON-OIL-001', qtyPerUnit: 12, positionNotes: 'Oli Mesin Heavy Duty' },
  ];

  for (const cp of compatPairs) {
    const parentId = itemMap.get(cp.parentSku);
    const childId = itemMap.get(cp.childSku);
    if (!parentId || !childId) continue;
    const compatId = crypto.randomUUID();
    await prisma.$executeRaw`
      INSERT IGNORE INTO item_compatibilities (id, parent_item_id, child_item_id, qty_per_unit, position_notes, created_at)
      VALUES (${compatId}, ${parentId}, ${childId}, ${cp.qtyPerUnit}, ${cp.positionNotes}, NOW(3))
    `;
  }

  // Ensure showcase items have stock balances (idempotent check via StockBalance)
  const ensureStock = async (sku: string, binId: string, qty: number, refId: string) => {
    const itemId = itemMap.get(sku);
    if (!itemId) return;
    const existing = await prisma.stockBalance.findFirst({
      where: { itemId, binId, batchNo: '', vinNo: '' },
    });
    if (!existing) {
      await runWithAuditUser(whStaffId, () =>
        inventoryService.recordMovement({
          itemId,
          binId,
          direction: 'IN',
          qty,
          referenceType: 'SEED_LIVE',
          referenceId: refId,
          userId: whStaffId,
          notes: 'Initial showcase stock balance',
        }),
      );
    }
  };

  await ensureStock('SP-MUR-001', mainA1, 320, 'SEED-MUR-001');
  await ensureStock('SP-FAN-001', mainA2, 6, 'SEED-FAN-001'); // Low stock (< minStock 20)
  await ensureStock('SP-DEAD-001', mainA2, 18, 'SEED-DEAD-001'); // Non-moving / dead stock

  // Seed multi-day Purchases, Sales Orders, Delivery Orders & Ledger waves across current month & last month
  const now = new Date();
  const daysAgo = (d: number) => new Date(now.getFullYear(), now.getMonth(), Math.max(1, now.getDate() - d), 10, 30, 0);
  const lastMonthDay = (day: number) => new Date(now.getFullYear(), now.getMonth() - 1, Math.min(28, day), 11, 0, 0);

  const livePurchases: Array<{
    poNumber: string;
    supplierId: string;
    poType: PoType;
    status: PurchaseStatus;
    sku: string;
    qty: number;
    received: number;
    price: number;
    createdAt: Date;
  }> = [
    { poNumber: 'PO-LIVE-001', supplierId: vendorLoc1.id, poType: PoType.LOCAL, status: PurchaseStatus.COMPLETED, sku: 'SP-MUR-001', qty: 240, received: 240, price: 18500, createdAt: daysAgo(12) },
    { poNumber: 'PO-LIVE-002', supplierId: vendorLoc1.id, poType: PoType.LOCAL, status: PurchaseStatus.COMPLETED, sku: 'SP-FLT-001', qty: 180, received: 180, price: 85000, createdAt: daysAgo(9) },
    { poNumber: 'PO-LIVE-003', supplierId: vendorLoc2.id, poType: PoType.LOCAL, status: PurchaseStatus.PARTIAL_RECEIVED, sku: 'CON-OIL-001', qty: 140, received: 90, price: 115000, createdAt: daysAgo(6) },
    { poNumber: 'PO-LIVE-004', supplierId: vendorLoc1.id, poType: PoType.LOCAL, status: PurchaseStatus.APPROVED, sku: 'SP-BRK-002', qty: 110, received: 0, price: 245000, createdAt: daysAgo(3) },
    { poNumber: 'PO-LIVE-005', supplierId: vendorLoc1.id, poType: PoType.LOCAL, status: PurchaseStatus.DRAFT, sku: 'SP-FAN-001', qty: 60, received: 0, price: 165000, createdAt: daysAgo(1) },
    { poNumber: 'PO-LIVE-006', supplierId: vendorLoc1.id, poType: PoType.LOCAL, status: PurchaseStatus.COMPLETED, sku: 'SP-MUR-001', qty: 190, received: 190, price: 18500, createdAt: lastMonthDay(8) },
    { poNumber: 'PO-LIVE-007', supplierId: vendorLoc2.id, poType: PoType.LOCAL, status: PurchaseStatus.COMPLETED, sku: 'CON-OIL-001', qty: 120, received: 120, price: 115000, createdAt: lastMonthDay(19) },
  ];

  for (const lp of livePurchases) {
    const exists = await prisma.purchase.findUnique({ where: { poNumber: lp.poNumber } });
    if (exists) continue;
    const itemId = itemMap.get(lp.sku);
    if (!itemId) continue;
    await prisma.purchase.create({
      data: {
        poNumber: lp.poNumber,
        supplierId: lp.supplierId,
        poType: lp.poType,
        currency: 'IDR',
        status: lp.status,
        notes: 'Transaksi operasional pembelian (live showcase)',
        createdAt: lp.createdAt,
        items: {
          create: [
            {
              itemId,
              qtyOrdered: new Prisma.Decimal(lp.qty),
              qtyReceived: new Prisma.Decimal(lp.received),
              unitPrice: new Prisma.Decimal(lp.price),
              createdAt: lp.createdAt,
            },
          ],
        },
      },
    });
  }

  const liveSales: Array<{
    soNumber: string;
    doNumber?: string;
    doStatus?: DeliveryOrderStatus;
    customerId: string;
    status: SalesOrderStatus;
    sku: string;
    qty: number;
    createdAt: Date;
  }> = [
    { soNumber: 'SO-LIVE-001', doNumber: 'DO-LIVE-001', doStatus: DeliveryOrderStatus.DELIVERED, customerId: custDlr1.id, status: SalesOrderStatus.SHIPPED, sku: 'SP-MUR-001', qty: 120, createdAt: daysAgo(13) },
    { soNumber: 'SO-LIVE-002', doNumber: 'DO-LIVE-002', doStatus: DeliveryOrderStatus.DELIVERED, customerId: custDlr2.id, status: SalesOrderStatus.SHIPPED, sku: 'SP-FLT-001', qty: 95, createdAt: daysAgo(10) },
    { soNumber: 'SO-LIVE-003', doNumber: 'DO-LIVE-003', doStatus: DeliveryOrderStatus.DISPATCHED, customerId: custDlr1.id, status: SalesOrderStatus.SHIPPED, sku: 'SP-BRK-002', qty: 75, createdAt: daysAgo(7) },
    { soNumber: 'SO-LIVE-004', customerId: custDlr2.id, status: SalesOrderStatus.PACKED, sku: 'CON-OIL-001', qty: 64, createdAt: daysAgo(5) },
    { soNumber: 'SO-LIVE-005', customerId: custDlr1.id, status: SalesOrderStatus.PICKING, sku: 'SP-MUR-001', qty: 80, createdAt: daysAgo(4) },
    { soNumber: 'SO-LIVE-006', customerId: custDlr2.id, status: SalesOrderStatus.RESERVED, sku: 'SP-BAT-003', qty: 28, createdAt: daysAgo(2) },
    { soNumber: 'SO-LIVE-007', customerId: custDlr1.id, status: SalesOrderStatus.OPEN, sku: 'SP-FAN-001', qty: 12, createdAt: daysAgo(0) },
    { soNumber: 'SO-LIVE-008', doNumber: 'DO-LIVE-008', doStatus: DeliveryOrderStatus.DELIVERED, customerId: custDlr1.id, status: SalesOrderStatus.SHIPPED, sku: 'SP-MUR-001', qty: 150, createdAt: lastMonthDay(6) },
    { soNumber: 'SO-LIVE-009', doNumber: 'DO-LIVE-009', doStatus: DeliveryOrderStatus.DELIVERED, customerId: custDlr2.id, status: SalesOrderStatus.SHIPPED, sku: 'SP-FLT-001', qty: 110, createdAt: lastMonthDay(16) },
    { soNumber: 'SO-LIVE-010', doNumber: 'DO-LIVE-010', doStatus: DeliveryOrderStatus.DELIVERED, customerId: custDlr1.id, status: SalesOrderStatus.SHIPPED, sku: 'SP-BRK-002', qty: 88, createdAt: lastMonthDay(24) },
  ];

  for (const ls of liveSales) {
    const exists = await prisma.salesOrder.findUnique({ where: { soNumber: ls.soNumber } });
    if (exists) continue;
    const itemId = itemMap.get(ls.sku);
    if (!itemId) continue;
    const createdSo = await prisma.salesOrder.create({
      data: {
        soNumber: ls.soNumber,
        customerId: ls.customerId,
        status: ls.status,
        notes: 'Transaksi penjualan dealer / fleet (live showcase)',
        createdAt: ls.createdAt,
        items: {
          create: [
            {
              itemId,
              qtyOrdered: new Prisma.Decimal(ls.qty),
              qtyReserved: new Prisma.Decimal(ls.status === SalesOrderStatus.OPEN ? 0 : ls.qty),
              qtyPicked: new Prisma.Decimal(
                ls.status === SalesOrderStatus.PACKED || ls.status === SalesOrderStatus.SHIPPED ? ls.qty : 0,
              ),
              createdAt: ls.createdAt,
            },
          ],
        },
      },
    });

    if (ls.doNumber && ls.doStatus) {
      await prisma.deliveryOrder.create({
        data: {
          doNumber: ls.doNumber,
          soId: createdSo.id,
          shippingDate: ls.createdAt,
          driverInfo: 'Armada MTI Express · B 9421 KXA',
          status: ls.doStatus,
          createdAt: ls.createdAt,
        },
      });
    }
  }

  // Seed additional Workshop Work Orders covering IN_PROGRESS, WAITING_PARTS, COMPLETED (with Isuzu Tipe A!)
  const isuzuUnit1 = await prisma.itemUnit.findUnique({ where: { vinNo: 'MHCNMR710TK000101' } });
  const liveWos: Array<{
    woNumber: string;
    status: WorkOrderStatus;
    itemUnitId: string | null;
    notes: string;
  }> = [
    {
      woNumber: 'WO-LIVE-001',
      status: WorkOrderStatus.IN_PROGRESS,
      itemUnitId: isuzuUnit1?.id ?? null,
      notes: 'Servis berkala 20.000 km Isuzu Tipe A — ganti mur roda & filter oli (cek rekomendasi part cocok!)',
    },
    {
      woNumber: 'WO-LIVE-002',
      status: WorkOrderStatus.WAITING_PARTS,
      itemUnitId: isuzuUnit1?.id ?? null,
      notes: 'Menunggu stok Fan Belt Heavy Duty Isuzu (SP-FAN-001)',
    },
    {
      woNumber: 'WO-LIVE-003',
      status: WorkOrderStatus.COMPLETED,
      itemUnitId: null,
      notes: 'Servis umum & penggantian oli mesin pelanggan fleet',
    },
  ];

  for (const lwo of liveWos) {
    const exists = await prisma.workOrder.findUnique({ where: { woNumber: lwo.woNumber } });
    if (exists) continue;
    await prisma.workOrder.create({
      data: {
        woNumber: lwo.woNumber,
        itemUnitId: lwo.itemUnitId,
        customerId: custDlr1.id,
        mechanicId,
        complaintNotes: lwo.notes,
        status: lwo.status,
      },
    });
  }

  console.log('Full operational WMS MTI database seed completed successfully.');
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
