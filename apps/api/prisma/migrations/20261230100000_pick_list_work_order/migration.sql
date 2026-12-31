-- AlterTable
ALTER TABLE `pick_lists` MODIFY `so_id` CHAR(36) NULL,
    ADD COLUMN `wo_id` CHAR(36) NULL;

-- AlterTable
ALTER TABLE `pick_list_items` MODIFY `so_item_id` CHAR(36) NULL,
    ADD COLUMN `wo_part_request_id` CHAR(36) NULL;

-- CreateIndex
CREATE INDEX `pick_lists_wo_id_idx` ON `pick_lists`(`wo_id`);

-- AddForeignKey
ALTER TABLE `pick_lists` ADD CONSTRAINT `pick_lists_wo_id_fkey` FOREIGN KEY (`wo_id`) REFERENCES `work_orders`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
