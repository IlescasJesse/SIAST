-- Procesos de Sistemas Institucionales: SEFIP y Correspondencia (1 paso, TECNICO_SISTEMAS).
-- INSERT IGNORE: no toca procesos ya existentes (unique subcategoria + sub_tipo).
INSERT IGNORE INTO `procesos_definicion` (`subcategoria`, `sub_tipo`, `tipo_flujo`, `nombre`, `descripcion`, `activo`)
VALUES
  ('SISTEMAS_INSTITUCIONALES', 'SEFIP', 'DIRECTO', 'Soporte SEFIP', 'Atención de soporte técnico para el sistema SEFIP.', true),
  ('SISTEMAS_INSTITUCIONALES', 'CORRESPONDENCIA', 'DIRECTO', 'Soporte Correspondencia', 'Atención de soporte técnico para el sistema Correspondencia.', true);

INSERT INTO `pasos_definicion` (`proceso_id`, `orden`, `rol_requerido`, `nombre`, `descripcion`, `registra_unidades`)
SELECT p.`id`, 1, 'TECNICO_SISTEMAS', 'Atención por Soporte de Sistemas',
       CONCAT('Atención directa por técnico de Sistemas al usuario de ', SUBSTRING(p.`nombre`, 9), '.'), false
FROM `procesos_definicion` p
WHERE p.`subcategoria` = 'SISTEMAS_INSTITUCIONALES'
  AND p.`sub_tipo` IN ('SEFIP', 'CORRESPONDENCIA')
  AND NOT EXISTS (SELECT 1 FROM `pasos_definicion` d WHERE d.`proceso_id` = p.`id`);
