-- 1) Tema nuevo Telefonía / Conmutador (TELEFONIA_CONMUTADOR, categoría TECNOLOGIAS, área REDES)
ALTER TABLE `tickets` MODIFY COLUMN `subcategoria` ENUM('SISTEMAS_INSTITUCIONALES', 'EQUIPOS_DISPOSITIVOS', 'RED_INTERNET', 'CUENTAS_DOMINIO', 'CORREO_OUTLOOK', 'PORTALES_WEB', 'TELEFONIA_CONMUTADOR', 'SANITARIOS', 'ILUMINACION', 'MOVILIDAD', 'SALA_JUNTAS', 'EQUIPO_AUDIOVISUAL', 'PRESTAMO_EQUIPO', 'MOBILIARIO', 'PAPELERIA') NOT NULL;

ALTER TABLE `tickets` MODIFY COLUMN `subcategoria_original` ENUM('SISTEMAS_INSTITUCIONALES', 'EQUIPOS_DISPOSITIVOS', 'RED_INTERNET', 'CUENTAS_DOMINIO', 'CORREO_OUTLOOK', 'PORTALES_WEB', 'TELEFONIA_CONMUTADOR', 'SANITARIOS', 'ILUMINACION', 'MOVILIDAD', 'SALA_JUNTAS', 'EQUIPO_AUDIOVISUAL', 'PRESTAMO_EQUIPO', 'MOBILIARIO', 'PAPELERIA') NULL;

ALTER TABLE `procesos_definicion` MODIFY COLUMN `subcategoria` ENUM('SISTEMAS_INSTITUCIONALES', 'EQUIPOS_DISPOSITIVOS', 'RED_INTERNET', 'CUENTAS_DOMINIO', 'CORREO_OUTLOOK', 'PORTALES_WEB', 'TELEFONIA_CONMUTADOR', 'SANITARIOS', 'ILUMINACION', 'MOVILIDAD', 'SALA_JUNTAS', 'EQUIPO_AUDIOVISUAL', 'PRESTAMO_EQUIPO', 'MOBILIARIO', 'PAPELERIA') NOT NULL;

UPDATE `areas_soporte`
SET `subcategorias` = JSON_ARRAY_APPEND(`subcategorias`, '$', 'TELEFONIA_CONMUTADOR')
WHERE `nombre` = 'REDES'
  AND NOT JSON_CONTAINS(`subcategorias`, '"TELEFONIA_CONMUTADOR"');

-- 2) Procesos nuevos (INSERT IGNORE: no toca los que ya existan)
INSERT IGNORE INTO `procesos_definicion` (`subcategoria`, `sub_tipo`, `tipo_flujo`, `nombre`, `descripcion`, `activo`)
VALUES
  ('TELEFONIA_CONMUTADOR', 'SOLICITUD_EXTENSION', 'DIRECTO', 'Solicitud de extensión nueva', 'Alta de una extensión telefónica nueva en el conmutador.', true),
  ('TELEFONIA_CONMUTADOR', 'CAMBIO_TITULAR_EXTENSION', 'DIRECTO', 'Cambio de titular de extensión', 'Cambio del nombre del titular de una extensión existente.', true),
  ('TELEFONIA_CONMUTADOR', 'FALLA_EXTENSION', 'DIRECTO', 'Falla en extensión o teléfono', 'Diagnóstico y reparación de fallas en la extensión o el aparato telefónico.', true),
  ('TELEFONIA_CONMUTADOR', 'CAMBIO_PRIVILEGIOS_MARCACION', 'DIRECTO', 'Cambio de privilegios de marcación', 'Cambio de los permisos de marcación de una extensión (celular, larga distancia, etc.).', true),
  ('CUENTAS_DOMINIO', 'RESTABLECER_CONTRASENA_DOMINIO', 'DIRECTO', 'Restablecer contraseña de dominio', 'Restablecimiento de la contraseña de la cuenta de dominio con la que se inicia sesión en la computadora.', true),
  ('CUENTAS_DOMINIO', 'ERROR_INICIO_SESION_DOMINIO', 'DIRECTO', 'Error al iniciar sesión con cuenta de dominio', 'Diagnóstico del error al iniciar sesión en la computadora con la cuenta de dominio.', true),
  ('EQUIPOS_DISPOSITIVOS', 'REVISION_IMPRESORA', 'DIRECTO', 'Revisión de impresora', 'El solicitante no sabe qué necesita: Soporte TI evalúa en sitio y cambia al proceso correcto.', true),
  ('EQUIPOS_DISPOSITIVOS', 'REVISION_EQUIPO', 'DIRECTO', 'Revisión de computadora', 'El solicitante no sabe qué necesita: Soporte TI evalúa en sitio y cambia al proceso correcto.', true);

-- Telefonía: 1 paso, Redes
INSERT INTO `pasos_definicion` (`proceso_id`, `orden`, `rol_requerido`, `nombre`, `descripcion`, `registra_unidades`)
SELECT p.`id`, 1, 'TECNICO_REDES', 'Atención de telefonía por Redes', p.`descripcion`, false
FROM `procesos_definicion` p
WHERE p.`subcategoria` = 'TELEFONIA_CONMUTADOR'
  AND NOT EXISTS (SELECT 1 FROM `pasos_definicion` d WHERE d.`proceso_id` = p.`id`);

-- Dominio: 1 paso con el mismo rol que ya usa el proceso de alta de usuario de dominio
INSERT INTO `pasos_definicion` (`proceso_id`, `orden`, `rol_requerido`, `nombre`, `descripcion`, `registra_unidades`)
SELECT p.`id`, 1,
       COALESCE((SELECT d2.`rol_requerido` FROM `pasos_definicion` d2
                 JOIN `procesos_definicion` p2 ON p2.`id` = d2.`proceso_id`
                 WHERE p2.`subcategoria` = 'CUENTAS_DOMINIO' AND p2.`sub_tipo` = 'CREACION_USUARIO'
                 ORDER BY d2.`orden` LIMIT 1), 'TECNICO_REDES'),
       'Atención de cuenta de dominio', p.`descripcion`, false
FROM `procesos_definicion` p
WHERE p.`subcategoria` = 'CUENTAS_DOMINIO'
  AND p.`sub_tipo` IN ('RESTABLECER_CONTRASENA_DOMINIO', 'ERROR_INICIO_SESION_DOMINIO')
  AND NOT EXISTS (SELECT 1 FROM `pasos_definicion` d WHERE d.`proceso_id` = p.`id`);

-- Revisiones (respuesta "No sé"): 1 paso, Soporte TI
INSERT INTO `pasos_definicion` (`proceso_id`, `orden`, `rol_requerido`, `nombre`, `descripcion`, `registra_unidades`)
SELECT p.`id`, 1, 'TECNICO_TI', 'Revisión en sitio por Soporte TI', p.`descripcion`, false
FROM `procesos_definicion` p
WHERE p.`subcategoria` = 'EQUIPOS_DISPOSITIVOS'
  AND p.`sub_tipo` IN ('REVISION_IMPRESORA', 'REVISION_EQUIPO')
  AND NOT EXISTS (SELECT 1 FROM `pasos_definicion` d WHERE d.`proceso_id` = p.`id`);

-- 3) Nombre más claro para el alta de usuario de dominio
UPDATE `procesos_definicion`
SET `nombre` = 'Alta de usuario de dominio (personal de nuevo ingreso)'
WHERE `subcategoria` = 'CUENTAS_DOMINIO' AND `sub_tipo` = 'CREACION_USUARIO';
