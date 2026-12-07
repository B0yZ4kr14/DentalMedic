-- The lines of a purchase order named the item only by a column, with no
-- relation: nothing stopped an order from naming an item that did not exist.
-- The relation makes the database itself hold that line.

-- CreateIndex
CREATE INDEX `PurchaseOrderItem_itemId_idx` ON `PurchaseOrderItem`(`itemId`);

-- AddForeignKey
ALTER TABLE `PurchaseOrderItem` ADD CONSTRAINT `PurchaseOrderItem_itemId_fkey` FOREIGN KEY (`itemId`) REFERENCES `InventoryItem`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
