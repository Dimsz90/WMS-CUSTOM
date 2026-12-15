-- AlterTable
ALTER TABLE `items`
  ADD COLUMN `movement_class` ENUM('AUTO', 'FAST_MOVING', 'SLOW_MOVING', 'NON_MOVING') NOT NULL DEFAULT 'AUTO',
  ADD INDEX `items_movement_class_idx`(`movement_class`);
