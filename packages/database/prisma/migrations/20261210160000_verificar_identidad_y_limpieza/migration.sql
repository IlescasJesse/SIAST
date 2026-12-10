-- 1) Restablecer contraseña de dominio (Redes) y verificación en 2 pasos del correo (TI):
--    el técnico confirma la identidad del solicitante antes de hacerlo (decisión de Jesse, 2026-12-10).
UPDATE `pasos_definicion` d
JOIN `procesos_definicion` p ON p.`id` = d.`proceso_id`
SET d.`descripcion` = 'Antes de restablecer, confirma que quien lo pide es el titular de la cuenta (llamada a su extensión o credencial).',
    d.`nombre` = CASE p.`subcategoria`
      WHEN 'CUENTAS_DOMINIO' THEN 'Confirmar identidad del titular y restablecer contraseña de dominio'
      ELSE 'Confirmar identidad del titular y restablecer verificación en 2 pasos'
    END
WHERE (p.`subcategoria` = 'CUENTAS_DOMINIO' AND p.`sub_tipo` = 'RESTABLECER_CONTRASENA_DOMINIO')
   OR (p.`subcategoria` = 'CORREO_OUTLOOK' AND p.`sub_tipo` = 'RESTABLECER_2FA_CORREO');

-- 2) "Desarrollo de aplicación" creado en Equipos sin tipo: duplicado del de Sistemas
--    Institucionales. Se desactiva (no se borra; se puede reactivar desde Procesos).
UPDATE `procesos_definicion`
SET `activo` = false
WHERE `subcategoria` = 'EQUIPOS_DISPOSITIVOS'
  AND `sub_tipo` IS NULL
  AND `nombre` LIKE '%esarrollo%aplicaci%';
