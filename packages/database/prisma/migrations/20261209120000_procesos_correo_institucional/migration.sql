-- Correo Institucional (subcategoría CORREO_OUTLOOK, la atiende Soporte TI): procesos de un
-- solo paso por tipo. También: tipo CONFIGURAR_IMPRESORA en Equipos y dispositivos.

-- 1) Proceso genérico de correo: nombre sin "Outlook"
UPDATE `procesos_definicion`
SET `nombre` = 'Correo institucional (general)',
    `descripcion` = 'Atención general del correo institucional por Soporte TI.'
WHERE `subcategoria` = 'CORREO_OUTLOOK' AND `sub_tipo` IS NULL;

-- 2) Impresora ya instalada: si se creó desde la pantalla de Procesos sin tipo, se le asigna
UPDATE `procesos_definicion`
SET `sub_tipo` = 'CONFIGURAR_IMPRESORA'
WHERE `subcategoria` = 'EQUIPOS_DISPOSITIVOS' AND `sub_tipo` IS NULL
  AND `nombre` LIKE '%mpresora%instalada%'
LIMIT 1;

-- 3) Procesos nuevos (INSERT IGNORE: no toca los que ya existan)
INSERT IGNORE INTO `procesos_definicion` (`subcategoria`, `sub_tipo`, `tipo_flujo`, `nombre`, `descripcion`, `activo`)
VALUES
  ('CORREO_OUTLOOK', 'CREACION_CORREO', 'DIRECTO', 'Creación de correo institucional', 'Alta de una cuenta de correo institucional.', true),
  ('CORREO_OUTLOOK', 'MODIFICACION_CORREO', 'DIRECTO', 'Modificación de correo institucional', 'Cambios a una cuenta de correo institucional existente.', true),
  ('CORREO_OUTLOOK', 'AUMENTO_CAPACIDAD_CORREO', 'DIRECTO', 'Aumento de capacidad de correo institucional', 'Ampliación del espacio del buzón de correo institucional.', true),
  ('CORREO_OUTLOOK', 'RESTABLECER_2FA_CORREO', 'DIRECTO', 'Restablecimiento de verificación en 2 pasos', 'Restablecer el segundo factor de autenticación del correo institucional.', true),
  ('CORREO_OUTLOOK', 'CONFIGURACION_OUTLOOK', 'DIRECTO', 'Configuración en Outlook', 'Configuración nueva, reparación y respaldo del correo institucional en Outlook.', true),
  ('EQUIPOS_DISPOSITIVOS', 'CONFIGURAR_IMPRESORA', 'DIRECTO', 'Configurar impresora (ya instalada) en equipo', 'Conexión de una impresora ya instalada en red al equipo del usuario.', true);

INSERT INTO `pasos_definicion` (`proceso_id`, `orden`, `rol_requerido`, `nombre`, `descripcion`, `registra_unidades`)
SELECT p.`id`, 1, 'TECNICO_TI',
       IF(p.`subcategoria` = 'CORREO_OUTLOOK', 'Atención de correo institucional por Soporte TI', 'Configuración de impresora en el equipo por Soporte TI'),
       p.`descripcion`, false
FROM `procesos_definicion` p
WHERE ((p.`subcategoria` = 'CORREO_OUTLOOK' AND p.`sub_tipo` IN ('CREACION_CORREO', 'MODIFICACION_CORREO', 'AUMENTO_CAPACIDAD_CORREO', 'RESTABLECER_2FA_CORREO', 'CONFIGURACION_OUTLOOK'))
    OR (p.`subcategoria` = 'EQUIPOS_DISPOSITIVOS' AND p.`sub_tipo` = 'CONFIGURAR_IMPRESORA'))
  AND NOT EXISTS (SELECT 1 FROM `pasos_definicion` d WHERE d.`proceso_id` = p.`id`);
