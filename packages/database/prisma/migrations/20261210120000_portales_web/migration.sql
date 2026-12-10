-- Portales Web (subcategoría PORTALES_WEB, categoría TECNOLOGIAS, la atiende el área TI):
-- tipos Secretaría de Finanzas y Transparencia, cada uno con un proceso de 1 paso (TECNICO_TI).

-- 1) Nuevo valor del enum en todas las columnas que lo usan
ALTER TABLE `tickets` MODIFY COLUMN `subcategoria` ENUM('SISTEMAS_INSTITUCIONALES', 'EQUIPOS_DISPOSITIVOS', 'RED_INTERNET', 'CUENTAS_DOMINIO', 'CORREO_OUTLOOK', 'PORTALES_WEB', 'SANITARIOS', 'ILUMINACION', 'MOVILIDAD', 'SALA_JUNTAS', 'EQUIPO_AUDIOVISUAL', 'PRESTAMO_EQUIPO', 'MOBILIARIO', 'PAPELERIA') NOT NULL;

ALTER TABLE `tickets` MODIFY COLUMN `subcategoria_original` ENUM('SISTEMAS_INSTITUCIONALES', 'EQUIPOS_DISPOSITIVOS', 'RED_INTERNET', 'CUENTAS_DOMINIO', 'CORREO_OUTLOOK', 'PORTALES_WEB', 'SANITARIOS', 'ILUMINACION', 'MOVILIDAD', 'SALA_JUNTAS', 'EQUIPO_AUDIOVISUAL', 'PRESTAMO_EQUIPO', 'MOBILIARIO', 'PAPELERIA') NULL;

ALTER TABLE `procesos_definicion` MODIFY COLUMN `subcategoria` ENUM('SISTEMAS_INSTITUCIONALES', 'EQUIPOS_DISPOSITIVOS', 'RED_INTERNET', 'CUENTAS_DOMINIO', 'CORREO_OUTLOOK', 'PORTALES_WEB', 'SANITARIOS', 'ILUMINACION', 'MOVILIDAD', 'SALA_JUNTAS', 'EQUIPO_AUDIOVISUAL', 'PRESTAMO_EQUIPO', 'MOBILIARIO', 'PAPELERIA') NOT NULL;

-- 2) El área TI atiende Portales Web
UPDATE `areas_soporte`
SET `subcategorias` = JSON_ARRAY_APPEND(`subcategorias`, '$', 'PORTALES_WEB')
WHERE `nombre` = 'TI'
  AND NOT JSON_CONTAINS(`subcategorias`, '"PORTALES_WEB"');

-- 3) Procesos (INSERT IGNORE: no toca los que ya existan)
INSERT IGNORE INTO `procesos_definicion` (`subcategoria`, `sub_tipo`, `tipo_flujo`, `nombre`, `descripcion`, `activo`)
VALUES
  ('PORTALES_WEB', 'PORTAL_SECRETARIA_FINANZAS', 'DIRECTO', 'Portal web de la Secretaría de Finanzas', 'Soporte y actualización del portal web de la Secretaría de Finanzas.', true),
  ('PORTALES_WEB', 'PORTAL_TRANSPARENCIA', 'DIRECTO', 'Portal de Transparencia', 'Soporte y actualización del portal de Transparencia.', true);

INSERT INTO `pasos_definicion` (`proceso_id`, `orden`, `rol_requerido`, `nombre`, `descripcion`, `registra_unidades`)
SELECT p.`id`, 1, 'TECNICO_TI', 'Atención del portal web por Soporte TI', p.`descripcion`, false
FROM `procesos_definicion` p
WHERE p.`subcategoria` = 'PORTALES_WEB'
  AND p.`sub_tipo` IN ('PORTAL_SECRETARIA_FINANZAS', 'PORTAL_TRANSPARENCIA')
  AND NOT EXISTS (SELECT 1 FROM `pasos_definicion` d WHERE d.`proceso_id` = p.`id`);
