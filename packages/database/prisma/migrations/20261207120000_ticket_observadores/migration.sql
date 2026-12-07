-- CreateTable
CREATE TABLE `ticket_observadores` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `ticket_id` INTEGER NOT NULL,
    `empleado_rfc` VARCHAR(13) NOT NULL,
    `agregado_por_id` INTEGER NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ticket_observadores_empleado_rfc_idx`(`empleado_rfc`),
    UNIQUE INDEX `ticket_observadores_ticket_id_empleado_rfc_key`(`ticket_id`, `empleado_rfc`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `ticket_observadores` ADD CONSTRAINT `ticket_observadores_ticket_id_fkey` FOREIGN KEY (`ticket_id`) REFERENCES `tickets`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ticket_observadores` ADD CONSTRAINT `ticket_observadores_empleado_rfc_fkey` FOREIGN KEY (`empleado_rfc`) REFERENCES `empleados`(`rfc`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ticket_observadores` ADD CONSTRAINT `ticket_observadores_agregado_por_id_fkey` FOREIGN KEY (`agregado_por_id`) REFERENCES `usuarios`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

