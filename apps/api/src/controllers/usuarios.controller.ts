import type { Request, Response, NextFunction } from "express";
import bcrypt from "bcrypt";
import { prisma } from "../config/database.js";
import { PERMISOS_LIST } from "@stf/shared";
import type { AuthRequest } from "../types/index.js";

const PERMISOS_VALIDOS = new Set<string>(PERMISOS_LIST);

/**
 * Roles que puede asignar/administrar quien gestiona usuarios por permiso extra
 * ("usuarios.gestionar") sin ser ADMIN: solo personal operativo (técnicos y gestores).
 * Admin, Mesa de Ayuda y Responsables tienen alcance amplio: solo los toca un ADMIN.
 */
const ROLES_GESTIONABLES_NO_ADMIN = new Set([
  "TECNICO_TI",
  "TECNICO_SISTEMAS",
  "TECNICO_REDES",
  "TECNICO_ELECTRICISTA",
  "TECNICO_PLOMERO",
  "TECNICO_MOVILIDAD",
  "GESTOR_RECURSOS_MATERIALES",
  "GESTOR_SALAS_JUNTA",
  "GESTOR_RECURSOS",
  "GESTOR_INVENTARIO",
]);

/**
 * Candados para quien gestiona usuarios sin ser ADMIN (evita escalar privilegios o tomar
 * cuentas con más alcance): solo roles operativos, sin asignar permisos, sin editarse a
 * sí mismo y sin tocar usuarios con rol amplio o con permisos extra. Devuelve el mensaje
 * de error o null si puede continuar.
 */
async function candadoNoAdmin(
  req: AuthRequest,
  opciones: { objetivoId?: number; rolNuevo?: unknown; permisos?: unknown },
): Promise<string | null> {
  if (req.user?.rol === "ADMIN") return null;
  if (opciones.permisos !== undefined) return "Solo un administrador puede asignar permisos";
  if (opciones.rolNuevo !== undefined && !ROLES_GESTIONABLES_NO_ADMIN.has(String(opciones.rolNuevo))) {
    return "Solo un administrador puede asignar ese rol";
  }
  if (opciones.objetivoId !== undefined) {
    if (opciones.objetivoId === req.user?.id) return "No puedes modificar tu propio usuario aquí";
    const objetivo = await prisma.usuario.findUnique({
      where: { id: opciones.objetivoId },
      select: { rol: true, permisos: true },
    });
    if (!objetivo) return null; // el 404 lo da la operación
    const conPermisos = Array.isArray(objetivo.permisos) && objetivo.permisos.length > 0;
    if (!ROLES_GESTIONABLES_NO_ADMIN.has(objetivo.rol) || conPermisos) {
      return "Solo un administrador puede modificar a este usuario";
    }
  }
  return null;
}

/** Permisos válidos y sin repetir (descarta lo que no esté en PERMISOS_LIST). */
const limpiarPermisos = (permisos: unknown): string[] =>
  Array.isArray(permisos)
    ? [...new Set(permisos.filter((p): p is string => typeof p === "string" && PERMISOS_VALIDOS.has(p)))]
    : [];

const ROL_AREA_MAP: Record<string, string> = {
  RESPONSABLE_TI: "TI",
  TECNICO_TI: "TI",
  RESPONSABLE_SISTEMAS: "SISTEMAS",
  TECNICO_SISTEMAS: "SISTEMAS",
  RESPONSABLE_REDES: "REDES",
  TECNICO_REDES: "REDES",
  RESPONSABLE_MANTENIMIENTO: "MANTENIMIENTO",
  TECNICO_ELECTRICISTA: "MANTENIMIENTO",
  TECNICO_PLOMERO: "MANTENIMIENTO",
  TECNICO_MOVILIDAD: "MANTENIMIENTO",
  RESPONSABLE_RECURSOS_MATERIALES: "RECURSOS_MATERIALES",
  GESTOR_RECURSOS_MATERIALES: "RECURSOS_MATERIALES",
  GESTOR_SALAS_JUNTA: "RECURSOS_MATERIALES",
  GESTOR_RECURSOS: "RECURSOS_MATERIALES",
  GESTOR_INVENTARIO: "RECURSOS_MATERIALES",
};

async function resolveAreaId(rol: string): Promise<number | null> {
  const areaNombre = ROL_AREA_MAP[rol] ?? null;
  if (!areaNombre) return null;
  const area = await prisma.areaSoporte.findUnique({ where: { nombre: areaNombre } });
  return area?.id ?? null;
}

const parseId = (param: string | string[]): number =>
  parseInt(Array.isArray(param) ? param[0] : param, 10);

const userSelect = {
  id: true,
  nombre: true,
  apellidos: true,
  usuario: true,
  email: true,
  telefono: true,
  rol: true,
  activo: true,
  permisos: true,
  esEmpleadoEstructura: true,
  empleadoId: true,
  rfc: true,
  createdAt: true,
  areaSoporteId: true,
  areaSoporte: { select: { nombre: true } },
};

export const listar = async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const usuarios = await prisma.usuario.findMany({
      select: userSelect,
      orderBy: { nombre: "asc" },
    });
    res.json({ data: usuarios, total: usuarios.length });
  } catch (err) {
    next(err);
  }
};

// ── Organigrama (P4-11) ────────────────────────────────────────────────────
// Jerarquía pedida por Jesse: Administradores > Mesa de Ayuda > Responsables
// de área > Técnicos > el resto (gestores). Se usan los usuarios reales de la
// DB (activo=true) agrupados por este orden de rol, no un mockup estático.
// EMPLEADO no aparece aquí: los empleados de estructura no tienen fila en
// Usuario (se autentican por RFC directo contra el modelo Empleado del SIRH),
// así que ese nivel del organigrama queda naturalmente vacío para el personal
// de base y solo se pobla si algún día se crea un Usuario con ese rol.
const NIVEL_ROL: Record<string, number> = {
  ADMIN: 1,
  MESA_AYUDA: 2,
  RESPONSABLE_TI: 3,
  RESPONSABLE_REDES: 3,
  RESPONSABLE_MANTENIMIENTO: 3,
  RESPONSABLE_RECURSOS_MATERIALES: 3,
  RESPONSABLE_SISTEMAS: 3,
  TECNICO_TI: 4,
  TECNICO_REDES: 4,
  TECNICO_SERVICIOS: 4, // deprecated — se mantiene por si hay filas existentes
  TECNICO_ELECTRICISTA: 4,
  TECNICO_PLOMERO: 4,
  TECNICO_MOVILIDAD: 4,
  TECNICO_SISTEMAS: 4,
  GESTOR_RECURSOS_MATERIALES: 5,
  GESTOR_SALAS_JUNTA: 5,
  GESTOR_RECURSOS: 5,
  GESTOR_INVENTARIO: 5,
  EMPLEADO: 5,
};

const NOMBRE_NIVEL: Record<number, string> = {
  1: "Administradores",
  2: "Mesa de Ayuda",
  3: "Responsables de Área",
  4: "Técnicos",
  5: "Gestores y otros",
};

export const organigrama = async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const usuarios = await prisma.usuario.findMany({
      where: { activo: true },
      select: {
        id: true,
        nombre: true,
        apellidos: true,
        rol: true,
        email: true,
        areaSoporte: { select: { nombre: true } },
      },
      orderBy: [{ nombre: "asc" }, { apellidos: "asc" }],
    });

    const niveles = new Map<number, { nivel: number; nombre: string; usuarios: typeof usuarios }>();
    for (const usuario of usuarios) {
      const nivel = NIVEL_ROL[usuario.rol] ?? 5;
      if (!niveles.has(nivel)) {
        niveles.set(nivel, { nivel, nombre: NOMBRE_NIVEL[nivel] ?? "Otros", usuarios: [] });
      }
      niveles.get(nivel)!.usuarios.push(usuario);
    }

    const data = Array.from(niveles.values()).sort((a, b) => a.nivel - b.nivel);
    res.json({ data });
  } catch (err) {
    next(err);
  }
};

export const crear = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { password, usuario, esEmpleadoEstructura, empleadoId, rfc, permisos, ...rest } =
      req.body as {
        nombre: string;
        apellidos: string;
        usuario: string;
        password: string;
        rol: string;
        email?: string;
        telefono?: string;
        esEmpleadoEstructura?: boolean;
        empleadoId?: string;
        rfc?: string;
        permisos?: string[];
      };

    const bloqueo = await candadoNoAdmin(req as AuthRequest, { rolNuevo: rest.rol, permisos });
    if (bloqueo) {
      res.status(403).json({ error: bloqueo });
      return;
    }

    // Validar campos requeridos antes de cualquier operación async
    const camposFaltantes: string[] = [];
    if (!rest.nombre?.trim()) camposFaltantes.push("nombre");
    if (!rest.apellidos?.trim()) camposFaltantes.push("apellidos");
    if (!usuario?.trim()) camposFaltantes.push("usuario");
    if (!rest.rol) camposFaltantes.push("rol");
    if (!password?.trim()) camposFaltantes.push("password");
    if (camposFaltantes.length > 0) {
      res.status(400).json({ error: "Campos requeridos faltantes", campos: camposFaltantes });
      return;
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const areaSoporteId = await resolveAreaId(rest.rol);

    // Solo campos escalares permitidos (sin asignación masiva del body)
    const usuarioCreado = await prisma.usuario.create({
      data: {
        nombre: rest.nombre.trim(),
        apellidos: rest.apellidos.trim(),
        ...(rest.email !== undefined && { email: rest.email || null }),
        ...(rest.telefono !== undefined && { telefono: rest.telefono || null }),
        usuario,
        rol: rest.rol as never,
        password: hashedPassword,
        esEmpleadoEstructura: esEmpleadoEstructura ?? false,
        empleadoId: esEmpleadoEstructura ? (empleadoId ?? null) : null,
        rfc: esEmpleadoEstructura ? (rfc ?? null) : null,
        ...(permisos !== undefined && { permisos: limpiarPermisos(permisos) }),
        areaSoporteId,
      },
      select: userSelect,
    });
    res.status(201).json(usuarioCreado);
  } catch (err) {
    next(err);
  }
};

export const obtener = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const usuario = await prisma.usuario.findUnique({
      where: { id: parseId(req.params.id) },
      select: userSelect,
    });
    if (!usuario) {
      res.status(404).json({ error: "Usuario no encontrado" });
      return;
    }
    res.json(usuario);
  } catch (err) {
    next(err);
  }
};

export const actualizar = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { password, usuario, esEmpleadoEstructura, empleadoId, rfc, permisos, ...rest } =
      req.body;

    const objetivoId = parseId(req.params.id);
    const esAdmin = (req as AuthRequest).user?.rol === "ADMIN";
    // La pantalla de usuarios no envía permisos cuando quien edita no es ADMIN.
    const bloqueo = await candadoNoAdmin(req as AuthRequest, {
      objetivoId,
      rolNuevo: rest.rol,
      permisos,
    });
    if (bloqueo) {
      res.status(403).json({ error: bloqueo });
      return;
    }
    // Quien no es ADMIN solo cambia estos campos (sin asignación masiva del body)
    if (!esAdmin) {
      for (const k of Object.keys(rest)) {
        if (!["nombre", "apellidos", "rol", "email", "telefono", "activo"].includes(k)) {
          delete (rest as Record<string, unknown>)[k];
        }
      }
    }

    // Validar campos que no pueden estar vacíos si vienen en el body
    if (usuario !== undefined && !usuario?.trim()) {
      res.status(400).json({ error: "El campo usuario no puede estar vacío", campos: ["usuario"] });
      return;
    }
    if (rest.nombre !== undefined && !rest.nombre?.trim()) {
      res.status(400).json({ error: "El campo nombre no puede estar vacío", campos: ["nombre"] });
      return;
    }
    if (rest.apellidos !== undefined && !rest.apellidos?.trim()) {
      res
        .status(400)
        .json({ error: "El campo apellidos no puede estar vacío", campos: ["apellidos"] });
      return;
    }

    const data: Record<string, unknown> = { ...rest };
    if (usuario !== undefined) data.usuario = usuario.trim();
    if (password) data.password = await bcrypt.hash(password, 10);
    if (permisos !== undefined) data.permisos = limpiarPermisos(permisos);

    if (esEmpleadoEstructura !== undefined) {
      data.esEmpleadoEstructura = esEmpleadoEstructura;
      data.empleadoId = esEmpleadoEstructura ? (empleadoId ?? null) : null;
      data.rfc = esEmpleadoEstructura ? (rfc ?? null) : null;
    }

    if (rest.rol) {
      data.areaSoporteId = await resolveAreaId(rest.rol as string);
    }

    const usuarioActualizado = await prisma.usuario.update({
      where: { id: objetivoId },
      data,
      select: userSelect,
    });
    res.json(usuarioActualizado);
  } catch (err) {
    next(err);
  }
};

export const desactivar = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const bloqueo = await candadoNoAdmin(req as AuthRequest, { objetivoId: parseId(req.params.id) });
    if (bloqueo) {
      res.status(403).json({ error: bloqueo });
      return;
    }
    await prisma.usuario.update({
      where: { id: parseId(req.params.id) },
      data: { activo: false },
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
};
