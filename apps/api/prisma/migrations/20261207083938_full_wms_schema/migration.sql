-- AlterTable
ALTER TABLE `approval_matrices` ADD COLUMN `sequence_order` INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE `audit_logs` MODIFY `action` ENUM('CREATE', 'UPDATE', 'DELETE', 'APPROVE') NOT NULL;

-- AlterTable
ALTER TABLE `item_units` ADD COLUMN `customer_id` CHAR(36) NULL;

-- CreateTable
CREATE TABLE `purchases` (
    `id` CHAR(36) NOT NULL,
    `po_number` VARCHAR(60) NOT NULL,
    `supplier_id` CHAR(36) NOT NULL,
    `po_type` ENUM('LOCAL', 'IMPORT', 'CKD_SKD') NOT NULL,
    `currency` VARCHAR(10) NOT NULL DEFAULT 'IDR',
    `status` ENUM('DRAFT', 'APPROVED', 'PARTIAL_RECEIVED', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'DRAFT',
    `notes` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `purchases_po_number_key`(`po_number`),
    INDEX `purchases_supplier_id_idx`(`supplier_id`),
    INDEX `purchases_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `purchase_items` (
    `id` CHAR(36) NOT NULL,
    `purchase_id` CHAR(36) NOT NULL,
    `item_id` CHAR(36) NOT NULL,
    `qty_ordered` DECIMAL(18, 4) NOT NULL,
    `qty_received` DECIMAL(18, 4) NOT NULL DEFAULT 0,
    `unit_price` DECIMAL(18, 2) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `purchase_items_purchase_id_idx`(`purchase_id`),
    INDEX `purchase_items_item_id_idx`(`item_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `import_clearances` (
    `id` CHAR(36) NOT NULL,
    `purchase_id` CHAR(36) NOT NULL,
    `bl_no` VARCHAR(80) NULL,
    `pib_no` VARCHAR(80) NULL,
    `customs_lane` ENUM('GREEN', 'YELLOW', 'RED') NULL,
    `sppb_no` VARCHAR(80) NULL,
    `clearance_status` ENUM('DOCS_PENDING', 'PIB_SUBMITTED', 'SPPB_RELEASED') NOT NULL DEFAULT 'DOCS_PENDING',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `import_clearances_purchase_id_key`(`purchase_id`),
    INDEX `import_clearances_clearance_status_idx`(`clearance_status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `document_attachments` (
    `id` CHAR(36) NOT NULL,
    `reference_type` ENUM('CLEARANCE', 'GRN_INSPECTION', 'INVOICE', 'WORK_ORDER') NOT NULL,
    `reference_id` CHAR(36) NOT NULL,
    `doc_category` ENUM('PI', 'CI', 'BL', 'PL', 'PIB', 'BILLING_DJBC', 'SPPB', 'PHOTO') NOT NULL,
    `original_name` VARCHAR(255) NOT NULL,
    `mime_type` VARCHAR(120) NOT NULL,
    `file_size` INTEGER NOT NULL,
    `file_path` VARCHAR(500) NOT NULL,
    `uploaded_by` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `document_attachments_reference_type_reference_id_idx`(`reference_type`, `reference_id`),
    INDEX `document_attachments_doc_category_idx`(`doc_category`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `goods_receipts` (
    `id` CHAR(36) NOT NULL,
    `grn_number` VARCHAR(60) NOT NULL,
    `purchase_id` CHAR(36) NOT NULL,
    `warehouse_id` CHAR(36) NOT NULL,
    `inspection_status` ENUM('PENDING', 'PASSED', 'PARTIAL_REJECT', 'REJECTED') NOT NULL DEFAULT 'PENDING',
    `inspected_by` CHAR(36) NULL,
    `approved_by` CHAR(36) NULL,
    `notes` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `goods_receipts_grn_number_key`(`grn_number`),
    INDEX `goods_receipts_purchase_id_idx`(`purchase_id`),
    INDEX `goods_receipts_warehouse_id_idx`(`warehouse_id`),
    INDEX `goods_receipts_inspection_status_idx`(`inspection_status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `grn_items` (
    `id` CHAR(36) NOT NULL,
    `grn_id` CHAR(36) NOT NULL,
    `purchase_item_id` CHAR(36) NOT NULL,
    `item_id` CHAR(36) NOT NULL,
    `qty_tally` DECIMAL(18, 4) NOT NULL,
    `qty_accepted` DECIMAL(18, 4) NOT NULL DEFAULT 0,
    `qty_rejected` DECIMAL(18, 4) NOT NULL DEFAULT 0,
    `batch_no` VARCHAR(80) NOT NULL DEFAULT '',
    `vin_no` VARCHAR(64) NOT NULL DEFAULT '',
    `target_bin_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `grn_items_grn_id_idx`(`grn_id`),
    INDEX `grn_items_purchase_item_id_idx`(`purchase_item_id`),
    INDEX `grn_items_item_id_idx`(`item_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `stocktakes` (
    `id` CHAR(36) NOT NULL,
    `st_number` VARCHAR(60) NOT NULL,
    `warehouse_id` CHAR(36) NOT NULL,
    `freeze_bins` BOOLEAN NOT NULL DEFAULT true,
    `status` ENUM('DRAFT', 'COUNTING', 'REVIEW', 'APPROVED') NOT NULL DEFAULT 'DRAFT',
    `notes` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `stocktakes_st_number_key`(`st_number`),
    INDEX `stocktakes_warehouse_id_idx`(`warehouse_id`),
    INDEX `stocktakes_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `stocktake_items` (
    `id` CHAR(36) NOT NULL,
    `stocktake_id` CHAR(36) NOT NULL,
    `bin_id` CHAR(36) NOT NULL,
    `item_id` CHAR(36) NOT NULL,
    `batch_no` VARCHAR(80) NOT NULL DEFAULT '',
    `vin_no` VARCHAR(64) NOT NULL DEFAULT '',
    `system_qty` DECIMAL(18, 4) NOT NULL,
    `physical_qty` DECIMAL(18, 4) NULL,
    `variance_qty` DECIMAL(18, 4) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `stocktake_items_stocktake_id_idx`(`stocktake_id`),
    UNIQUE INDEX `uq_stocktake_item_key`(`stocktake_id`, `bin_id`, `item_id`, `batch_no`, `vin_no`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `sales_orders` (
    `id` CHAR(36) NOT NULL,
    `so_number` VARCHAR(60) NOT NULL,
    `customer_id` CHAR(36) NOT NULL,
    `status` ENUM('OPEN', 'RESERVED', 'PICKING', 'PACKED', 'SHIPPED', 'CANCELLED') NOT NULL DEFAULT 'OPEN',
    `notes` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `sales_orders_so_number_key`(`so_number`),
    INDEX `sales_orders_customer_id_idx`(`customer_id`),
    INDEX `sales_orders_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `so_items` (
    `id` CHAR(36) NOT NULL,
    `so_id` CHAR(36) NOT NULL,
    `item_id` CHAR(36) NOT NULL,
    `qty_ordered` DECIMAL(18, 4) NOT NULL,
    `qty_reserved` DECIMAL(18, 4) NOT NULL DEFAULT 0,
    `qty_picked` DECIMAL(18, 4) NOT NULL DEFAULT 0,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `so_items_so_id_idx`(`so_id`),
    INDEX `so_items_item_id_idx`(`item_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `delivery_orders` (
    `id` CHAR(36) NOT NULL,
    `do_number` VARCHAR(60) NOT NULL,
    `so_id` CHAR(36) NOT NULL,
    `shipping_date` DATE NOT NULL,
    `driver_info` VARCHAR(200) NULL,
    `status` ENUM('DRAFT', 'DISPATCHED', 'DELIVERED') NOT NULL DEFAULT 'DRAFT',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `delivery_orders_do_number_key`(`do_number`),
    INDEX `delivery_orders_so_id_idx`(`so_id`),
    INDEX `delivery_orders_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `work_orders` (
    `id` CHAR(36) NOT NULL,
    `wo_number` VARCHAR(60) NOT NULL,
    `item_unit_id` CHAR(36) NULL,
    `customer_id` CHAR(36) NOT NULL,
    `mechanic_id` CHAR(36) NULL,
    `complaint_notes` TEXT NULL,
    `status` ENUM('OPEN', 'IN_PROGRESS', 'WAITING_PARTS', 'COMPLETED') NOT NULL DEFAULT 'OPEN',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `work_orders_wo_number_key`(`wo_number`),
    INDEX `work_orders_customer_id_idx`(`customer_id`),
    INDEX `work_orders_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `wo_items` (
    `id` CHAR(36) NOT NULL,
    `wo_id` CHAR(36) NOT NULL,
    `item_id` CHAR(36) NOT NULL,
    `batch_no` VARCHAR(80) NOT NULL DEFAULT '',
    `bin_id` CHAR(36) NULL,
    `qty_used` DECIMAL(18, 4) NOT NULL,
    `unit_price` DECIMAL(18, 2) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `wo_items_wo_id_idx`(`wo_id`),
    INDEX `wo_items_item_id_idx`(`item_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `supplier_invoices` (
    `id` CHAR(36) NOT NULL,
    `invoice_number` VARCHAR(60) NOT NULL,
    `purchase_id` CHAR(36) NOT NULL,
    `grn_id` CHAR(36) NOT NULL,
    `invoice_amount` DECIMAL(18, 2) NOT NULL,
    `match_status` ENUM('MATCHED', 'DISCREPANCY', 'APPROVED_OVERRIDE') NOT NULL DEFAULT 'MATCHED',
    `payment_status` ENUM('UNPAID', 'PARTIAL', 'PAID') NOT NULL DEFAULT 'UNPAID',
    `notes` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `supplier_invoices_invoice_number_key`(`invoice_number`),
    INDEX `supplier_invoices_purchase_id_idx`(`purchase_id`),
    INDEX `supplier_invoices_grn_id_idx`(`grn_id`),
    INDEX `supplier_invoices_match_status_idx`(`match_status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `item_units` ADD CONSTRAINT `item_units_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchases` ADD CONSTRAINT `purchases_supplier_id_fkey` FOREIGN KEY (`supplier_id`) REFERENCES `vendors`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchase_items` ADD CONSTRAINT `purchase_items_purchase_id_fkey` FOREIGN KEY (`purchase_id`) REFERENCES `purchases`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchase_items` ADD CONSTRAINT `purchase_items_item_id_fkey` FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `import_clearances` ADD CONSTRAINT `import_clearances_purchase_id_fkey` FOREIGN KEY (`purchase_id`) REFERENCES `purchases`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `document_attachments` ADD CONSTRAINT `document_attachments_uploaded_by_fkey` FOREIGN KEY (`uploaded_by`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `goods_receipts` ADD CONSTRAINT `goods_receipts_purchase_id_fkey` FOREIGN KEY (`purchase_id`) REFERENCES `purchases`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `goods_receipts` ADD CONSTRAINT `goods_receipts_warehouse_id_fkey` FOREIGN KEY (`warehouse_id`) REFERENCES `warehouses`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `goods_receipts` ADD CONSTRAINT `goods_receipts_inspected_by_fkey` FOREIGN KEY (`inspected_by`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `goods_receipts` ADD CONSTRAINT `goods_receipts_approved_by_fkey` FOREIGN KEY (`approved_by`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `grn_items` ADD CONSTRAINT `grn_items_grn_id_fkey` FOREIGN KEY (`grn_id`) REFERENCES `goods_receipts`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `grn_items` ADD CONSTRAINT `grn_items_purchase_item_id_fkey` FOREIGN KEY (`purchase_item_id`) REFERENCES `purchase_items`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `grn_items` ADD CONSTRAINT `grn_items_item_id_fkey` FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `grn_items` ADD CONSTRAINT `grn_items_target_bin_id_fkey` FOREIGN KEY (`target_bin_id`) REFERENCES `warehouse_bins`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stocktakes` ADD CONSTRAINT `stocktakes_warehouse_id_fkey` FOREIGN KEY (`warehouse_id`) REFERENCES `warehouses`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stocktake_items` ADD CONSTRAINT `stocktake_items_stocktake_id_fkey` FOREIGN KEY (`stocktake_id`) REFERENCES `stocktakes`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stocktake_items` ADD CONSTRAINT `stocktake_items_bin_id_fkey` FOREIGN KEY (`bin_id`) REFERENCES `warehouse_bins`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stocktake_items` ADD CONSTRAINT `stocktake_items_item_id_fkey` FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sales_orders` ADD CONSTRAINT `sales_orders_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `so_items` ADD CONSTRAINT `so_items_so_id_fkey` FOREIGN KEY (`so_id`) REFERENCES `sales_orders`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `so_items` ADD CONSTRAINT `so_items_item_id_fkey` FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `delivery_orders` ADD CONSTRAINT `delivery_orders_so_id_fkey` FOREIGN KEY (`so_id`) REFERENCES `sales_orders`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `work_orders` ADD CONSTRAINT `work_orders_item_unit_id_fkey` FOREIGN KEY (`item_unit_id`) REFERENCES `item_units`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `work_orders` ADD CONSTRAINT `work_orders_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `work_orders` ADD CONSTRAINT `work_orders_mechanic_id_fkey` FOREIGN KEY (`mechanic_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `wo_items` ADD CONSTRAINT `wo_items_wo_id_fkey` FOREIGN KEY (`wo_id`) REFERENCES `work_orders`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `wo_items` ADD CONSTRAINT `wo_items_item_id_fkey` FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `wo_items` ADD CONSTRAINT `wo_items_bin_id_fkey` FOREIGN KEY (`bin_id`) REFERENCES `warehouse_bins`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `supplier_invoices` ADD CONSTRAINT `supplier_invoices_purchase_id_fkey` FOREIGN KEY (`purchase_id`) REFERENCES `purchases`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `supplier_invoices` ADD CONSTRAINT `supplier_invoices_grn_id_fkey` FOREIGN KEY (`grn_id`) REFERENCES `goods_receipts`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
