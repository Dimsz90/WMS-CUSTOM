-- AlterTable
ALTER TABLE `items` ADD COLUMN `specifications` JSON NULL;

-- AlterTable
ALTER TABLE `document_attachments`
    MODIFY COLUMN `reference_type` ENUM('CLEARANCE', 'GRN_INSPECTION', 'INVOICE', 'WORK_ORDER', 'ITEM') NOT NULL,
    MODIFY COLUMN `doc_category` ENUM('PI', 'CI', 'BL', 'PL', 'PIB', 'BILLING_DJBC', 'SPPB', 'PHOTO', 'SPEC_SHEET', 'MANUAL') NOT NULL;
