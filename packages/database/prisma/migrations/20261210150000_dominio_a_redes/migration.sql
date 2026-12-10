-- Cuenta de dominio (CUENTAS_DOMINIO) la atiende Redes (decisión de Jesse, 2026-12-10):
-- se quita del área TI y se agrega al área REDES. Sus procesos ya piden TECNICO_REDES.
UPDATE `areas_soporte`
SET `subcategorias` = JSON_REMOVE(`subcategorias`, JSON_UNQUOTE(JSON_SEARCH(`subcategorias`, 'one', 'CUENTAS_DOMINIO')))
WHERE `nombre` = 'TI'
  AND JSON_SEARCH(`subcategorias`, 'one', 'CUENTAS_DOMINIO') IS NOT NULL;

UPDATE `areas_soporte`
SET `subcategorias` = JSON_ARRAY_APPEND(`subcategorias`, '$', 'CUENTAS_DOMINIO')
WHERE `nombre` = 'REDES'
  AND NOT JSON_CONTAINS(`subcategorias`, '"CUENTAS_DOMINIO"');
