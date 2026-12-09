import { tienePermiso } from "@stf/shared";

/**
 * ¿El usuario tiene el permiso? Por default de su rol o como permiso extra asignado en
 * Administración → Usuarios. El empleado nunca tiene permisos de staff.
 * El API valida lo mismo en cada petición; esto solo decide qué mostrar.
 */
export const puede = (user, perm) =>
  Boolean(user && user.rol !== "EMPLEADO" && tienePermiso(user.rol, user.permisos ?? [], perm));

/** Acceso por rol (lista) o por cualquiera de los permisos indicados. */
export const accesoPor = (user, roles = [], permisos = []) =>
  Boolean(user) && (roles.includes(user.rol) || permisos.some((p) => puede(user, p)));
