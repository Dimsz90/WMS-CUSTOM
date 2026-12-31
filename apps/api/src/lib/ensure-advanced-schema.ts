import { prisma } from './prisma';

const ALTER_COLUMNS: Array<{ table: string; column: string; definition: string }> = [
  // items
  { table: 'items', column: 'abc_class', definition: "ENUM('A', 'B', 'C') NULL" },
  { table: 'items', column: 'avg_cost', definition: 'DECIMAL(18, 2) NOT NULL DEFAULT 0' },
  { table: 'items', column: 'height_cm', definition: 'DECIMAL(10, 2) NULL' },
  { table: 'items', column: 'last_counted_at', definition: 'DATETIME(3) NULL' },
  { table: 'items', column: 'length_cm', definition: 'DECIMAL(10, 2) NULL' },
  { table: 'items', column: 'max_stock', definition: 'DECIMAL(18, 4) NOT NULL DEFAULT 0' },
  { table: 'items', column: 'pick_strategy', definition: "ENUM('FEFO', 'FIFO', 'NONE') NOT NULL DEFAULT 'FEFO'" },
  { table: 'items', column: 'preferred_zone', definition: 'VARCHAR(50) NULL' },
  { table: 'items', column: 'reorder_qty', definition: 'DECIMAL(18, 4) NOT NULL DEFAULT 0' },
  { table: 'items', column: 'weight_kg', definition: 'DECIMAL(12, 4) NULL' },
  { table: 'items', column: 'width_cm', definition: 'DECIMAL(10, 2) NULL' },
  // warehouse_bins
  { table: 'warehouse_bins', column: 'allow_mixed_items', definition: 'BOOLEAN NOT NULL DEFAULT true' },
  { table: 'warehouse_bins', column: 'max_qty', definition: 'DECIMAL(18, 4) NULL' },
  { table: 'warehouse_bins', column: 'pick_sequence', definition: 'INTEGER NOT NULL DEFAULT 0' },
  // stock_balances
  { table: 'stock_balances', column: 'expiry_date', definition: 'DATE NULL' },
  { table: 'stock_balances', column: 'received_at', definition: 'DATETIME(3) NULL' },
  // stock_ledger
  { table: 'stock_ledger', column: 'total_cost', definition: 'DECIMAL(18, 2) NULL' },
  { table: 'stock_ledger', column: 'unit_cost', definition: 'DECIMAL(18, 2) NULL' },
  // grn_items
  { table: 'grn_items', column: 'expiry_date', definition: 'DATE NULL' },
  // stocktakes
  { table: 'stocktakes', column: 'stocktake_type', definition: "ENUM('FULL', 'CYCLE') NOT NULL DEFAULT 'FULL'" },
  // sales_orders
  { table: 'sales_orders', column: 'reservation_expires_at', definition: 'DATETIME(3) NULL' },
  // pick_lists & pick_list_items (Work Order support)
  { table: 'pick_lists', column: 'wo_id', definition: 'CHAR(36) NULL' },
  { table: 'pick_list_items', column: 'wo_part_request_id', definition: 'CHAR(36) NULL' },
];

const CREATE_TABLES: string[] = [
  `CREATE TABLE IF NOT EXISTS \`item_batches\` (
    \`id\` CHAR(36) NOT NULL,
    \`item_id\` CHAR(36) NOT NULL,
    \`batch_no\` VARCHAR(80) NOT NULL,
    \`expiry_date\` DATE NULL,
    \`manufactured_at\` DATE NULL,
    \`received_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    \`unit_cost\` DECIMAL(18, 2) NULL,
    \`notes\` TEXT NULL,
    \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    \`updated_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    INDEX \`item_batches_expiry_date_idx\`(\`expiry_date\`),
    UNIQUE INDEX \`uq_item_batch\`(\`item_id\`, \`batch_no\`),
    PRIMARY KEY (\`id\`)
  ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS \`item_uom_conversions\` (
    \`id\` CHAR(36) NOT NULL,
    \`item_id\` CHAR(36) NOT NULL,
    \`uom_id\` CHAR(36) NOT NULL,
    \`factor_to_base\` DECIMAL(18, 6) NOT NULL,
    \`barcode\` VARCHAR(100) NULL,
    \`is_default_purchase\` BOOLEAN NOT NULL DEFAULT false,
    \`is_default_sales\` BOOLEAN NOT NULL DEFAULT false,
    \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    \`updated_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    INDEX \`item_uom_conversions_barcode_idx\`(\`barcode\`),
    UNIQUE INDEX \`uq_item_uom_conversion\`(\`item_id\`, \`uom_id\`),
    PRIMARY KEY (\`id\`)
  ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS \`bom_components\` (
    \`id\` CHAR(36) NOT NULL,
    \`kit_item_id\` CHAR(36) NOT NULL,
    \`component_item_id\` CHAR(36) NOT NULL,
    \`qty_per_kit\` DECIMAL(18, 4) NOT NULL,
    \`notes\` VARCHAR(200) NULL,
    \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    \`updated_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    INDEX \`bom_components_component_item_id_idx\`(\`component_item_id\`),
    UNIQUE INDEX \`uq_bom_kit_component\`(\`kit_item_id\`, \`component_item_id\`),
    PRIMARY KEY (\`id\`)
  ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS \`kit_assemblies\` (
    \`id\` CHAR(36) NOT NULL,
    \`assembly_number\` VARCHAR(60) NOT NULL,
    \`kit_item_id\` CHAR(36) NOT NULL,
    \`target_bin_id\` CHAR(36) NOT NULL,
    \`qty_assembled\` DECIMAL(18, 4) NOT NULL,
    \`unit_cost\` DECIMAL(18, 2) NOT NULL DEFAULT 0,
    \`notes\` TEXT NULL,
    \`created_by\` CHAR(36) NOT NULL,
    \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE INDEX \`kit_assemblies_assembly_number_key\`(\`assembly_number\`),
    INDEX \`kit_assemblies_kit_item_id_idx\`(\`kit_item_id\`),
    INDEX \`kit_assemblies_created_at_idx\`(\`created_at\`),
    PRIMARY KEY (\`id\`)
  ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS \`asns\` (
    \`id\` CHAR(36) NOT NULL,
    \`asn_number\` VARCHAR(60) NOT NULL,
    \`purchase_id\` CHAR(36) NOT NULL,
    \`warehouse_id\` CHAR(36) NOT NULL,
    \`expected_arrival\` DATETIME(3) NOT NULL,
    \`dock_door\` VARCHAR(40) NULL,
    \`carrier_name\` VARCHAR(120) NULL,
    \`vehicle_plate\` VARCHAR(40) NULL,
    \`status\` ENUM('DRAFT', 'SCHEDULED', 'ARRIVED', 'RECEIVING', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'SCHEDULED',
    \`arrived_at\` DATETIME(3) NULL,
    \`notes\` TEXT NULL,
    \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    \`updated_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    UNIQUE INDEX \`asns_asn_number_key\`(\`asn_number\`),
    INDEX \`asns_purchase_id_idx\`(\`purchase_id\`),
    INDEX \`asns_warehouse_id_idx\`(\`warehouse_id\`),
    INDEX \`asns_status_idx\`(\`status\`),
    INDEX \`asns_expected_arrival_idx\`(\`expected_arrival\`),
    PRIMARY KEY (\`id\`)
  ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS \`asn_items\` (
    \`id\` CHAR(36) NOT NULL,
    \`asn_id\` CHAR(36) NOT NULL,
    \`purchase_item_id\` CHAR(36) NOT NULL,
    \`item_id\` CHAR(36) NOT NULL,
    \`qty_expected\` DECIMAL(18, 4) NOT NULL,
    \`batch_no\` VARCHAR(80) NOT NULL DEFAULT '',
    \`expiry_date\` DATE NULL,
    \`vin_no\` VARCHAR(64) NOT NULL DEFAULT '',
    \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    INDEX \`asn_items_asn_id_idx\`(\`asn_id\`),
    INDEX \`asn_items_purchase_item_id_idx\`(\`purchase_item_id\`),
    PRIMARY KEY (\`id\`)
  ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS \`pick_waves\` (
    \`id\` CHAR(36) NOT NULL,
    \`wave_number\` VARCHAR(60) NOT NULL,
    \`status\` ENUM('OPEN', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'OPEN',
    \`notes\` TEXT NULL,
    \`created_by\` CHAR(36) NOT NULL,
    \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    \`updated_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    UNIQUE INDEX \`pick_waves_wave_number_key\`(\`wave_number\`),
    INDEX \`pick_waves_status_idx\`(\`status\`),
    PRIMARY KEY (\`id\`)
  ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS \`pick_lists\` (
    \`id\` CHAR(36) NOT NULL,
    \`pick_number\` VARCHAR(60) NOT NULL,
    \`wave_id\` CHAR(36) NULL,
    \`so_id\` CHAR(36) NULL,
    \`wo_id\` CHAR(36) NULL,
    \`status\` ENUM('OPEN', 'PICKING', 'PICKED', 'PACKED', 'CANCELLED') NOT NULL DEFAULT 'OPEN',
    \`assigned_to\` CHAR(36) NULL,
    \`packed_at\` DATETIME(3) NULL,
    \`package_count\` INTEGER NULL,
    \`total_weight_kg\` DECIMAL(12, 3) NULL,
    \`notes\` TEXT NULL,
    \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    \`updated_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    UNIQUE INDEX \`pick_lists_pick_number_key\`(\`pick_number\`),
    INDEX \`pick_lists_wave_id_idx\`(\`wave_id\`),
    INDEX \`pick_lists_so_id_idx\`(\`so_id\`),
    INDEX \`pick_lists_status_idx\`(\`status\`),
    PRIMARY KEY (\`id\`)
  ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS \`pick_list_items\` (
    \`id\` CHAR(36) NOT NULL,
    \`pick_list_id\` CHAR(36) NOT NULL,
    \`so_item_id\` CHAR(36) NULL,
    \`wo_part_request_id\` CHAR(36) NULL,
    \`item_id\` CHAR(36) NOT NULL,
    \`bin_id\` CHAR(36) NOT NULL,
    \`batch_no\` VARCHAR(80) NOT NULL DEFAULT '',
    \`vin_no\` VARCHAR(64) NOT NULL DEFAULT '',
    \`qty_target\` DECIMAL(18, 4) NOT NULL,
    \`qty_picked\` DECIMAL(18, 4) NOT NULL DEFAULT 0,
    \`verified_scan\` BOOLEAN NOT NULL DEFAULT false,
    \`picked_at\` DATETIME(3) NULL,
    INDEX \`pick_list_items_pick_list_id_idx\`(\`pick_list_id\`),
    INDEX \`pick_list_items_bin_id_idx\`(\`bin_id\`),
    PRIMARY KEY (\`id\`)
  ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS \`vendor_rmas\` (
    \`id\` CHAR(36) NOT NULL,
    \`rma_number\` VARCHAR(60) NOT NULL,
    \`vendor_id\` CHAR(36) NOT NULL,
    \`purchase_id\` CHAR(36) NULL,
    \`grn_id\` CHAR(36) NULL,
    \`status\` ENUM('DRAFT', 'APPROVED', 'SHIPPED', 'CREDITED', 'CANCELLED') NOT NULL DEFAULT 'DRAFT',
    \`reason\` VARCHAR(255) NOT NULL,
    \`credit_note_number\` VARCHAR(80) NULL,
    \`credit_amount\` DECIMAL(18, 2) NULL,
    \`notes\` TEXT NULL,
    \`created_by\` CHAR(36) NOT NULL,
    \`shipped_at\` DATETIME(3) NULL,
    \`credited_at\` DATETIME(3) NULL,
    \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    \`updated_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    UNIQUE INDEX \`vendor_rmas_rma_number_key\`(\`rma_number\`),
    INDEX \`vendor_rmas_vendor_id_idx\`(\`vendor_id\`),
    INDEX \`vendor_rmas_status_idx\`(\`status\`),
    PRIMARY KEY (\`id\`)
  ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS \`vendor_rma_items\` (
    \`id\` CHAR(36) NOT NULL,
    \`rma_id\` CHAR(36) NOT NULL,
    \`item_id\` CHAR(36) NOT NULL,
    \`bin_id\` CHAR(36) NOT NULL,
    \`batch_no\` VARCHAR(80) NOT NULL DEFAULT '',
    \`vin_no\` VARCHAR(64) NOT NULL DEFAULT '',
    \`qty\` DECIMAL(18, 4) NOT NULL,
    \`unit_cost\` DECIMAL(18, 2) NOT NULL DEFAULT 0,
    \`reason\` VARCHAR(200) NULL,
    INDEX \`vendor_rma_items_rma_id_idx\`(\`rma_id\`),
    PRIMARY KEY (\`id\`)
  ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS \`app_settings\` (
    \`key\` VARCHAR(80) NOT NULL,
    \`value\` JSON NOT NULL,
    \`updated_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (\`key\`)
  ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS \`idempotency_keys\` (
    \`id\` CHAR(36) NOT NULL,
    \`key\` VARCHAR(120) NOT NULL,
    \`user_id\` CHAR(36) NOT NULL,
    \`method\` VARCHAR(10) NOT NULL,
    \`path\` VARCHAR(255) NOT NULL,
    \`status_code\` INTEGER NOT NULL,
    \`response_body\` JSON NOT NULL,
    \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    \`expires_at\` DATETIME(3) NOT NULL,
    UNIQUE INDEX \`idempotency_keys_key_key\`(\`key\`),
    INDEX \`idempotency_keys_user_id_idx\`(\`user_id\`),
    INDEX \`idempotency_keys_expires_at_idx\`(\`expires_at\`),
    PRIMARY KEY (\`id\`)
  ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
];

let initPromise: Promise<void> | null = null;

/**
 * Idempotently ensures all columns & tables introduced in 20261230090000_advanced_wms
 * exist in MySQL, so shared-hosting auto-deploys (e.g. Hostinger) never 500 with
 * "Unknown column" even when `prisma migrate deploy` has not been executed manually.
 */
export function ensureAdvancedWmsSchema(): Promise<void> {
  if (!initPromise) {
    initPromise = runEnsure().catch((err) => {
      console.error('[ensureAdvancedWmsSchema] failed:', err);
      initPromise = null;
    });
  }
  return initPromise;
}

async function runEnsure(): Promise<void> {
  const existing = await prisma.$queryRaw<Array<{ TABLE_NAME: string; COLUMN_NAME: string }>>`
    SELECT TABLE_NAME, COLUMN_NAME
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME IN ('items', 'warehouse_bins', 'stock_balances', 'stock_ledger', 'grn_items', 'stocktakes', 'sales_orders')
  `;

  const present = new Set(
    existing.map((r) => `${String(r.TABLE_NAME).toLowerCase()}.${String(r.COLUMN_NAME).toLowerCase()}`),
  );

  for (const col of ALTER_COLUMNS) {
    const key = `${col.table}.${col.column}`;
    if (!present.has(key)) {
      await prisma.$executeRawUnsafe(
        `ALTER TABLE \`${col.table}\` ADD COLUMN \`${col.column}\` ${col.definition}`,
      );
    }
  }

  for (const sql of CREATE_TABLES) {
    await prisma.$executeRawUnsafe(sql);
  }

  // Ensure pick_lists.so_id and pick_list_items.so_item_id are nullable for WO pick lists
  await prisma
    .$executeRawUnsafe('ALTER TABLE `pick_lists` MODIFY COLUMN `so_id` CHAR(36) NULL')
    .catch(() => {});
  await prisma
    .$executeRawUnsafe('ALTER TABLE `pick_list_items` MODIFY COLUMN `so_item_id` CHAR(36) NULL')
    .catch(() => {});

  const pickCols = await prisma.$queryRaw<Array<{ TABLE_NAME: string; COLUMN_NAME: string }>>`
    SELECT TABLE_NAME, COLUMN_NAME
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME IN ('pick_lists', 'pick_list_items')
  `;
  const pickPresent = new Set(
    pickCols.map((r) => `${String(r.TABLE_NAME).toLowerCase()}.${String(r.COLUMN_NAME).toLowerCase()}`),
  );
  if (!pickPresent.has('pick_lists.wo_id')) {
    await prisma.$executeRawUnsafe('ALTER TABLE `pick_lists` ADD COLUMN `wo_id` CHAR(36) NULL');
  }
  if (!pickPresent.has('pick_list_items.wo_part_request_id')) {
    await prisma.$executeRawUnsafe(
      'ALTER TABLE `pick_list_items` ADD COLUMN `wo_part_request_id` CHAR(36) NULL',
    );
  }
}
