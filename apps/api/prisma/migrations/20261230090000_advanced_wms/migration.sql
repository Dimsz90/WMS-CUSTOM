-- AlterTable
ALTER TABLE `items` ADD COLUMN `abc_class` ENUM('A', 'B', 'C') NULL,
    ADD COLUMN `avg_cost` DECIMAL(18, 2) NOT NULL DEFAULT 0,
    ADD COLUMN `height_cm` DECIMAL(10, 2) NULL,
    ADD COLUMN `last_counted_at` DATETIME(3) NULL,
    ADD COLUMN `length_cm` DECIMAL(10, 2) NULL,
    ADD COLUMN `max_stock` DECIMAL(18, 4) NOT NULL DEFAULT 0,
    ADD COLUMN `pick_strategy` ENUM('FEFO', 'FIFO', 'NONE') NOT NULL DEFAULT 'FEFO',
    ADD COLUMN `preferred_zone` VARCHAR(50) NULL,
    ADD COLUMN `reorder_qty` DECIMAL(18, 4) NOT NULL DEFAULT 0,
    ADD COLUMN `weight_kg` DECIMAL(12, 4) NULL,
    ADD COLUMN `width_cm` DECIMAL(10, 2) NULL;

-- AlterTable
ALTER TABLE `warehouse_bins` ADD COLUMN `allow_mixed_items` BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN `max_qty` DECIMAL(18, 4) NULL,
    ADD COLUMN `pick_sequence` INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE `stock_balances` ADD COLUMN `expiry_date` DATE NULL,
    ADD COLUMN `received_at` DATETIME(3) NULL;

-- AlterTable
ALTER TABLE `stock_ledger` ADD COLUMN `total_cost` DECIMAL(18, 2) NULL,
    ADD COLUMN `unit_cost` DECIMAL(18, 2) NULL;

-- AlterTable
ALTER TABLE `grn_items` ADD COLUMN `expiry_date` DATE NULL;

-- AlterTable
ALTER TABLE `stocktakes` ADD COLUMN `stocktake_type` ENUM('FULL', 'CYCLE') NOT NULL DEFAULT 'FULL';

-- AlterTable
ALTER TABLE `sales_orders` ADD COLUMN `reservation_expires_at` DATETIME(3) NULL;

-- CreateTable
CREATE TABLE `item_batches` (
    `id` CHAR(36) NOT NULL,
    `item_id` CHAR(36) NOT NULL,
    `batch_no` VARCHAR(80) NOT NULL,
    `expiry_date` DATE NULL,
    `manufactured_at` DATE NULL,
    `received_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `unit_cost` DECIMAL(18, 2) NULL,
    `notes` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `item_batches_expiry_date_idx`(`expiry_date`),
    UNIQUE INDEX `uq_item_batch`(`item_id`, `batch_no`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `item_uom_conversions` (
    `id` CHAR(36) NOT NULL,
    `item_id` CHAR(36) NOT NULL,
    `uom_id` CHAR(36) NOT NULL,
    `factor_to_base` DECIMAL(18, 6) NOT NULL,
    `barcode` VARCHAR(100) NULL,
    `is_default_purchase` BOOLEAN NOT NULL DEFAULT false,
    `is_default_sales` BOOLEAN NOT NULL DEFAULT false,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `item_uom_conversions_barcode_idx`(`barcode`),
    UNIQUE INDEX `uq_item_uom_conversion`(`item_id`, `uom_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `bom_components` (
    `id` CHAR(36) NOT NULL,
    `kit_item_id` CHAR(36) NOT NULL,
    `component_item_id` CHAR(36) NOT NULL,
    `qty_per_kit` DECIMAL(18, 4) NOT NULL,
    `notes` VARCHAR(200) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `bom_components_component_item_id_idx`(`component_item_id`),
    UNIQUE INDEX `uq_bom_kit_component`(`kit_item_id`, `component_item_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `kit_assemblies` (
    `id` CHAR(36) NOT NULL,
    `assembly_number` VARCHAR(60) NOT NULL,
    `kit_item_id` CHAR(36) NOT NULL,
    `target_bin_id` CHAR(36) NOT NULL,
    `qty_assembled` DECIMAL(18, 4) NOT NULL,
    `unit_cost` DECIMAL(18, 2) NOT NULL DEFAULT 0,
    `notes` TEXT NULL,
    `created_by` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `kit_assemblies_assembly_number_key`(`assembly_number`),
    INDEX `kit_assemblies_kit_item_id_idx`(`kit_item_id`),
    INDEX `kit_assemblies_created_at_idx`(`created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `asns` (
    `id` CHAR(36) NOT NULL,
    `asn_number` VARCHAR(60) NOT NULL,
    `purchase_id` CHAR(36) NOT NULL,
    `warehouse_id` CHAR(36) NOT NULL,
    `expected_arrival` DATETIME(3) NOT NULL,
    `dock_door` VARCHAR(40) NULL,
    `carrier_name` VARCHAR(120) NULL,
    `vehicle_plate` VARCHAR(40) NULL,
    `status` ENUM('DRAFT', 'SCHEDULED', 'ARRIVED', 'RECEIVING', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'SCHEDULED',
    `arrived_at` DATETIME(3) NULL,
    `notes` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `asns_asn_number_key`(`asn_number`),
    INDEX `asns_purchase_id_idx`(`purchase_id`),
    INDEX `asns_warehouse_id_idx`(`warehouse_id`),
    INDEX `asns_status_idx`(`status`),
    INDEX `asns_expected_arrival_idx`(`expected_arrival`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `asn_items` (
    `id` CHAR(36) NOT NULL,
    `asn_id` CHAR(36) NOT NULL,
    `purchase_item_id` CHAR(36) NOT NULL,
    `item_id` CHAR(36) NOT NULL,
    `qty_expected` DECIMAL(18, 4) NOT NULL,
    `batch_no` VARCHAR(80) NOT NULL DEFAULT '',
    `expiry_date` DATE NULL,
    `vin_no` VARCHAR(64) NOT NULL DEFAULT '',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `asn_items_asn_id_idx`(`asn_id`),
    INDEX `asn_items_purchase_item_id_idx`(`purchase_item_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pick_waves` (
    `id` CHAR(36) NOT NULL,
    `wave_number` VARCHAR(60) NOT NULL,
    `status` ENUM('OPEN', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'OPEN',
    `notes` TEXT NULL,
    `created_by` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `pick_waves_wave_number_key`(`wave_number`),
    INDEX `pick_waves_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pick_lists` (
    `id` CHAR(36) NOT NULL,
    `pick_number` VARCHAR(60) NOT NULL,
    `wave_id` CHAR(36) NULL,
    `so_id` CHAR(36) NOT NULL,
    `status` ENUM('OPEN', 'PICKING', 'PICKED', 'PACKED', 'CANCELLED') NOT NULL DEFAULT 'OPEN',
    `assigned_to` CHAR(36) NULL,
    `packed_at` DATETIME(3) NULL,
    `package_count` INTEGER NULL,
    `total_weight_kg` DECIMAL(12, 3) NULL,
    `notes` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `pick_lists_pick_number_key`(`pick_number`),
    INDEX `pick_lists_wave_id_idx`(`wave_id`),
    INDEX `pick_lists_so_id_idx`(`so_id`),
    INDEX `pick_lists_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pick_list_items` (
    `id` CHAR(36) NOT NULL,
    `pick_list_id` CHAR(36) NOT NULL,
    `so_item_id` CHAR(36) NOT NULL,
    `item_id` CHAR(36) NOT NULL,
    `bin_id` CHAR(36) NOT NULL,
    `batch_no` VARCHAR(80) NOT NULL DEFAULT '',
    `vin_no` VARCHAR(64) NOT NULL DEFAULT '',
    `qty_target` DECIMAL(18, 4) NOT NULL,
    `qty_picked` DECIMAL(18, 4) NOT NULL DEFAULT 0,
    `verified_scan` BOOLEAN NOT NULL DEFAULT false,
    `picked_at` DATETIME(3) NULL,

    INDEX `pick_list_items_pick_list_id_idx`(`pick_list_id`),
    INDEX `pick_list_items_bin_id_idx`(`bin_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `vendor_rmas` (
    `id` CHAR(36) NOT NULL,
    `rma_number` VARCHAR(60) NOT NULL,
    `vendor_id` CHAR(36) NOT NULL,
    `purchase_id` CHAR(36) NULL,
    `grn_id` CHAR(36) NULL,
    `status` ENUM('DRAFT', 'APPROVED', 'SHIPPED', 'CREDITED', 'CANCELLED') NOT NULL DEFAULT 'DRAFT',
    `reason` VARCHAR(255) NOT NULL,
    `credit_note_number` VARCHAR(80) NULL,
    `credit_amount` DECIMAL(18, 2) NULL,
    `notes` TEXT NULL,
    `created_by` CHAR(36) NOT NULL,
    `shipped_at` DATETIME(3) NULL,
    `credited_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `vendor_rmas_rma_number_key`(`rma_number`),
    INDEX `vendor_rmas_vendor_id_idx`(`vendor_id`),
    INDEX `vendor_rmas_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `vendor_rma_items` (
    `id` CHAR(36) NOT NULL,
    `rma_id` CHAR(36) NOT NULL,
    `item_id` CHAR(36) NOT NULL,
    `bin_id` CHAR(36) NOT NULL,
    `batch_no` VARCHAR(80) NOT NULL DEFAULT '',
    `vin_no` VARCHAR(64) NOT NULL DEFAULT '',
    `qty` DECIMAL(18, 4) NOT NULL,
    `unit_cost` DECIMAL(18, 2) NOT NULL DEFAULT 0,
    `reason` VARCHAR(200) NULL,

    INDEX `vendor_rma_items_rma_id_idx`(`rma_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `app_settings` (
    `key` VARCHAR(80) NOT NULL,
    `value` JSON NOT NULL,
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `idempotency_keys` (
    `id` CHAR(36) NOT NULL,
    `key` VARCHAR(120) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `method` VARCHAR(10) NOT NULL,
    `path` VARCHAR(255) NOT NULL,
    `status_code` INTEGER NOT NULL,
    `response_body` JSON NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `expires_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `idempotency_keys_key_key`(`key`),
    INDEX `idempotency_keys_user_id_idx`(`user_id`),
    INDEX `idempotency_keys_expires_at_idx`(`expires_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `items_abc_class_idx` ON `items`(`abc_class`);

-- CreateIndex
CREATE INDEX `stock_balances_expiry_date_idx` ON `stock_balances`(`expiry_date`);

-- CreateIndex
CREATE INDEX `sales_orders_reservation_expires_at_idx` ON `sales_orders`(`reservation_expires_at`);

-- AddForeignKey
ALTER TABLE `item_batches` ADD CONSTRAINT `item_batches_item_id_fkey` FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `item_uom_conversions` ADD CONSTRAINT `item_uom_conversions_item_id_fkey` FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `item_uom_conversions` ADD CONSTRAINT `item_uom_conversions_uom_id_fkey` FOREIGN KEY (`uom_id`) REFERENCES `uoms`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `bom_components` ADD CONSTRAINT `bom_components_kit_item_id_fkey` FOREIGN KEY (`kit_item_id`) REFERENCES `items`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `bom_components` ADD CONSTRAINT `bom_components_component_item_id_fkey` FOREIGN KEY (`component_item_id`) REFERENCES `items`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `kit_assemblies` ADD CONSTRAINT `kit_assemblies_kit_item_id_fkey` FOREIGN KEY (`kit_item_id`) REFERENCES `items`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `kit_assemblies` ADD CONSTRAINT `kit_assemblies_target_bin_id_fkey` FOREIGN KEY (`target_bin_id`) REFERENCES `warehouse_bins`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `asns` ADD CONSTRAINT `asns_purchase_id_fkey` FOREIGN KEY (`purchase_id`) REFERENCES `purchases`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `asns` ADD CONSTRAINT `asns_warehouse_id_fkey` FOREIGN KEY (`warehouse_id`) REFERENCES `warehouses`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `asn_items` ADD CONSTRAINT `asn_items_asn_id_fkey` FOREIGN KEY (`asn_id`) REFERENCES `asns`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `asn_items` ADD CONSTRAINT `asn_items_purchase_item_id_fkey` FOREIGN KEY (`purchase_item_id`) REFERENCES `purchase_items`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `asn_items` ADD CONSTRAINT `asn_items_item_id_fkey` FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pick_lists` ADD CONSTRAINT `pick_lists_wave_id_fkey` FOREIGN KEY (`wave_id`) REFERENCES `pick_waves`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pick_lists` ADD CONSTRAINT `pick_lists_so_id_fkey` FOREIGN KEY (`so_id`) REFERENCES `sales_orders`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pick_list_items` ADD CONSTRAINT `pick_list_items_pick_list_id_fkey` FOREIGN KEY (`pick_list_id`) REFERENCES `pick_lists`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pick_list_items` ADD CONSTRAINT `pick_list_items_so_item_id_fkey` FOREIGN KEY (`so_item_id`) REFERENCES `so_items`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pick_list_items` ADD CONSTRAINT `pick_list_items_item_id_fkey` FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pick_list_items` ADD CONSTRAINT `pick_list_items_bin_id_fkey` FOREIGN KEY (`bin_id`) REFERENCES `warehouse_bins`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `vendor_rmas` ADD CONSTRAINT `vendor_rmas_vendor_id_fkey` FOREIGN KEY (`vendor_id`) REFERENCES `vendors`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `vendor_rmas` ADD CONSTRAINT `vendor_rmas_purchase_id_fkey` FOREIGN KEY (`purchase_id`) REFERENCES `purchases`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `vendor_rmas` ADD CONSTRAINT `vendor_rmas_grn_id_fkey` FOREIGN KEY (`grn_id`) REFERENCES `goods_receipts`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `vendor_rma_items` ADD CONSTRAINT `vendor_rma_items_rma_id_fkey` FOREIGN KEY (`rma_id`) REFERENCES `vendor_rmas`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `vendor_rma_items` ADD CONSTRAINT `vendor_rma_items_item_id_fkey` FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `vendor_rma_items` ADD CONSTRAINT `vendor_rma_items_bin_id_fkey` FOREIGN KEY (`bin_id`) REFERENCES `warehouse_bins`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

