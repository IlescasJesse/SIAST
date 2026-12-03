-- Los empleados (y personal por honorarios) se autentican por RFC y no tienen fila en
-- `usuarios`: el autor del comentario puede ser staff (usuarioId) o empleado (empleadoRfc).
ALTER TABLE `comentarios` DROP FOREIGN KEY `comentarios_usuarioId_fkey`;
ALTER TABLE `comentarios`
    MODIFY `usuarioId` INTEGER NULL,
    ADD COLUMN `empleadoRfc` VARCHAR(13) NULL;

ALTER TABLE `comentarios` ADD CONSTRAINT `comentarios_usuarioId_fkey` FOREIGN KEY (`usuarioId`) REFERENCES `usuarios`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `comentarios` ADD CONSTRAINT `comentarios_empleadoRfc_fkey` FOREIGN KEY (`empleadoRfc`) REFERENCES `empleados`(`rfc`) ON DELETE SET NULL ON UPDATE CASCADE;
