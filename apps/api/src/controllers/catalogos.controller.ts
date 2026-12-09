import type { Request, Response, NextFunction } from "express";
import { z } from "zod";
import { prisma } from "../config/database.js";
import { Prisma } from "@prisma/client";
import {
  SUBCATEGORIAS_POR_CATEGORIA,
  validarGeometriaArea,
  cajaDeVertices,
  esRectangulo,
  MAX_VERTICES_AREA,
} from "@stf/shared";
import { sirhFetch } from "../services/sirhAuth.service.js";
import { elegirEmpleadoSirh } from "../services/sirh.service.js";
import type { AuthRequest } from "../types/index.js";
import {
  ROLES_RESPONSABLE,
  esResponsable,
  alcanceGlobal,
  obtenerAreaSoporteUsuario,
} from "../services/alcance.service.js";

export const categorias = (_req: Request, res: Response) => {
  res.json({
    data: Object.entries(SUBCATEGORIAS_POR_CATEGORIA).map(([cat, subs]) => ({
      categoria: cat,
      subcategorias: subs,
    })),
  });
};

// Mapeo categoría → roles habilitados para esa categoría.
// TECNICO_SERVICIOS es deprecated (Phase 3) — se excluye de estas listas de
// asignación a propósito; se mantiene solo por retrocompatibilidad con filas
// existentes (ver schema.prisma).
const CATEGORIA_ROLES: Record<string, string[]> = {
  TECNOLOGIAS: ["TECNICO_TI", "TECNICO_SISTEMAS", "TECNICO_REDES"],
  SERVICIOS: ["TECNICO_ELECTRICISTA", "TECNICO_PLOMERO", "TECNICO_MOVILIDAD"],
  RECURSOS_MATERIALES: [
    "GESTOR_RECURSOS_MATERIALES",
    "GESTOR_SALAS_JUNTA",
    "GESTOR_RECURSOS",
    "GESTOR_INVENTARIO",
  ],
};

export const tecnicos = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const user = req.user!;
    const categoria = req.query["categoria"] as string | undefined;
    const subcategoria = req.query["subcategoria"] as string | undefined;

    // Solo quien asigna técnicos (ADMIN, MESA_AYUDA, RESPONSABLE_*) necesita este
    // catálogo. Para el resto se devuelve lista vacía (no 403) porque
    // SolicitudDetailPage lo pide para cualquier rol junto con la solicitud.
    // Permiso extra de asignar (solicitudes o pasos) = mismo catálogo que Mesa de Ayuda
    const asignaGlobal =
      alcanceGlobal(user, "solicitudes.asignar") || alcanceGlobal(user, "pasos.asignar");
    if (!asignaGlobal && !esResponsable(user.rol)) {
      res.json({ data: [] });
      return;
    }

    // Si se pasa ?categoria=, filtrar solo los roles correspondientes;
    // si no, devolver técnicos y gestores (excluye ADMIN, MESA_AYUDA, EMPLEADO)
    const rolesPermitidos =
      categoria && CATEGORIA_ROLES[categoria]
        ? (CATEGORIA_ROLES[categoria] as import("@prisma/client").Rol[])
        : ([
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
          ] as import("@prisma/client").Rol[]);

    // RESPONSABLE_*: solo técnicos de su área de soporte (rolesIncluidos). Antes un
    // RESPONSABLE_SISTEMAS veía también a los técnicos de TI y Redes.
    let rolesVisibles = rolesPermitidos;
    const areaPropia = esResponsable(user.rol) ? await obtenerAreaSoporteUsuario(user.id) : null;
    if (esResponsable(user.rol) && !asignaGlobal) {
      const rolesArea = areaPropia?.rolesIncluidos ?? [];
      rolesVisibles = rolesPermitidos.filter((r) => rolesArea.includes(r));
    }

    // Admin / Mesa de Ayuda también pueden asignar solicitudes a los administradores
    // (sirven para cualquier categoría). Los responsables no los ven.
    if (asignaGlobal) {
      rolesVisibles = [...rolesVisibles, "ADMIN"];
    }

    const tecnicosDb =
      rolesVisibles.length === 0
        ? []
        : await prisma.usuario.findMany({
            where: {
              activo: true,
              rol: { in: rolesVisibles },
            },
            select: {
              id: true,
              nombre: true,
              apellidos: true,
              rol: true,
              esEmpleadoEstructura: true,
              empleadoId: true,
            },
            orderBy: { nombre: "asc" },
          });

    // El responsable del área también puede atender la solicitud él mismo.
    //  - RESPONSABLE_*: los responsables de su propia área (incluido él).
    //  - Admin / Mesa: los del área que cubre la subcategoría (o la categoría); sin
    //    filtro ("ver todas las áreas") todos los responsables.
    let areaIds: number[] | null = null;
    if (areaPropia) {
      areaIds = [areaPropia.id];
    } else if (esResponsable(user.rol)) {
      areaIds = [];
    } else if (subcategoria || categoria) {
      const subs = subcategoria
        ? [subcategoria]
        : ((SUBCATEGORIAS_POR_CATEGORIA as Record<string, string[]>)[categoria!] ?? []);
      const areas = await prisma.areaSoporte.findMany({ where: { activo: true } });
      areaIds = areas
        .filter((a) => ((a.subcategorias as string[]) ?? []).some((x) => subs.includes(x)))
        .map((a) => a.id);
    }
    const responsablesDb =
      areaIds && areaIds.length === 0
        ? []
        : await prisma.usuario.findMany({
            where: {
              activo: true,
              rol: { in: [...ROLES_RESPONSABLE] as import("@prisma/client").Rol[] },
              ...(areaIds ? { areaSoporteId: { in: areaIds } } : {}),
            },
            select: {
              id: true,
              nombre: true,
              apellidos: true,
              rol: true,
              esEmpleadoEstructura: true,
              empleadoId: true,
              areaSoporte: { select: { nombre: true, rolesIncluidos: true } },
            },
            orderBy: { nombre: "asc" },
          });

    const data = [
      ...responsablesDb.map(({ areaSoporte, ...r }) => ({
        ...r,
        esResponsable: true,
        areaSoporte: areaSoporte?.nombre ?? null,
        // Roles técnicos de su área: define qué pasos de un flujo puede atender
        rolesArea: (areaSoporte?.rolesIncluidos as string[]) ?? [],
      })),
      ...tecnicosDb,
    ];

    // Carga de trabajo actual — tickets activos por técnico (feedback staff P3-7:
    // mostrar cuántas solicitudes tiene ya cada técnico al momento de asignar).
    const conteos = await prisma.ticket.groupBy({
      by: ["tecnicoId"],
      where: {
        tecnicoId: { in: data.map((t) => t.id) },
        activo: true,
        estado: { in: ["ABIERTO", "ASIGNADO", "EN_PROGRESO"] },
      },
      _count: { _all: true },
    });
    const conteoPorTecnico = new Map(conteos.map((c) => [c.tecnicoId, c._count._all]));

    res.json({
      data: data.map((t) => ({ ...t, ticketsActivos: conteoPorTecnico.get(t.id) ?? 0 })),
    });
  } catch (err) {
    next(err);
  }
};

// ── Paleta de colores institucional (misma que AreaGridEditor.jsx) ─────────────
const PH = 342,
  PS = 62,
  PL = 38;
const PALETTE_DELTAS = [
  [0, 0, 0],
  [-20, -15, 18],
  [20, 10, -10],
  [-40, -20, 28],
  [15, -5, 12],
  [-60, -8, 20],
  [30, 15, -8],
  [0, 18, 22],
  [-80, -15, 30],
  [40, -5, -5],
  [-10, -8, 38],
  [25, 20, 8],
];

function hslToHex(h: number, s: number, l: number): string {
  s /= 100;
  l /= 100;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1)))
      .toString(16)
      .padStart(2, "0");
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

function areaColorHex(index: number): string {
  const [dH, dS, dL] = PALETTE_DELTAS[index % PALETTE_DELTAS.length];
  const h = (((PH + dH) % 360) + 360) % 360;
  const s = Math.max(0, Math.min(100, PS + dS));
  const l = Math.max(0, Math.min(100, PL + dL));
  return hslToHex(h, s, l);
}

export const areas = async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const raw = await prisma.areaEdificio.findMany({
      where: { activo: true },
      orderBy: [{ floor: "asc" }, { label: "asc" }],
      include: {
        _count: { select: { muebles: { where: { activo: true } } } },
      },
    });
    // Agregar colorHex determinístico por índice (mismo algoritmo que el editor 2D)
    const data = raw.map((area, i) => ({ ...area, colorHex: areaColorHex(i) }));
    res.json({ data });
  } catch (err) {
    next(err);
  }
};

export const pisos = (_req: Request, res: Response) => {
  res.json({
    data: [
      { piso: "PB", floor: 0, label: "Planta Baja" },
      { piso: "NIVEL_1", floor: 1, label: "Nivel 2" },
      { piso: "NIVEL_2", floor: 2, label: "Nivel 3" },
      { piso: "NIVEL_3", floor: 3, label: "Nivel 4" },
    ],
  });
};

// ─── Adscripciones SIRH ──────────────────────────────────────────────────────

interface SirhAdscripcion {
  nombre: string;
  nivel: number;
  clave: string;
  proyectos: unknown[];
}

interface SirhInternalInfoResponse {
  adscripciones?: Record<string, SirhAdscripcion[]>;
  [key: string]: unknown;
}

/**
 * GET /api/catalogos/sirh-adscripciones
 * Proxy al endpoint de SIRH. Requiere authMiddleware (JWT de SIAST).
 * Retorna las adscripciones agrupadas por nivel 1-5.
 */
export const sirhAdscripciones = async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const resp = await sirhFetch("/api/personal/getInternalInformation");

    if (!resp.ok) {
      res.status(502).json({
        error: `SIRH respondió ${resp.status} ${resp.statusText}`,
      });
      return;
    }

    const body = (await resp.json()) as SirhInternalInfoResponse;
    const adscripciones = body.adscripciones ?? {};

    const data = {
      nivel1: adscripciones["1"] ?? [],
      nivel2: adscripciones["2"] ?? [],
      nivel3: adscripciones["3"] ?? [],
      nivel4: adscripciones["4"] ?? [],
      nivel5: adscripciones["5"] ?? [],
    };

    res.json({ data });
  } catch (err) {
    next(err);
  }
};

// ─── Área CRUD ───────────────────────────────────────────────────────────────

// Polígono del área: 3 a MAX_VERTICES_AREA vértices [col, fila]. null = volver a rectángulo.
const VerticesSchema = z
  .array(z.tuple([z.number().int().min(0), z.number().int().min(0)]))
  .min(3)
  .max(MAX_VERTICES_AREA)
  .nullable()
  .optional();

type Vertices = [number, number][];

/**
 * Normaliza la geometría que se va a guardar: con vértices, gridX1..gridY2 se
 * recalcula como su caja envolvente (no se confía en la que mande el cliente);
 * un polígono que resulta ser un rectángulo se guarda sin vértices.
 */
const normalizarGeometria = (
  coords: { gridX1: number; gridY1: number; gridX2: number; gridY2: number },
  vertices: Vertices | null | undefined,
): {
  gridX1: number;
  gridY1: number;
  gridX2: number;
  gridY2: number;
  vertices: Vertices | null;
} => {
  if (!vertices) return { ...coords, vertices: null };
  const caja = cajaDeVertices(vertices);
  return {
    gridX1: caja.x1,
    gridY1: caja.y1,
    gridX2: caja.x2,
    gridY2: caja.y2,
    vertices: esRectangulo(vertices) ? null : vertices,
  };
};

const CreateAreaSchema = z.object({
  id: z
    .string()
    .min(1)
    .max(100)
    .regex(/^[a-z0-9_]+$/, "El id solo puede contener letras minúsculas, números y guiones bajos"),
  label: z.string().min(1).max(200),
  piso: z.enum(["PB", "NIVEL_1", "NIVEL_2", "NIVEL_3"]),
  floor: z.number().int().min(0).max(3),
  gridX1: z.number().int().min(0).optional(),
  gridY1: z.number().int().min(0).optional(),
  gridX2: z.number().int().min(0).optional(),
  gridY2: z.number().int().min(0).optional(),
  vertices: VerticesSchema,
  esSalaJuntas: z.boolean().optional(),
  esComun: z.boolean().optional(),
  tipoComun: z
    .enum([
      "SALA_JUNTAS",
      "SALA_CONFERENCIAS",
      "BANO",
      "LACTANCIA",
      "COPIADO",
      "COMEDOR",
      "RECEPCION",
      "ARCHIVO",
      "BODEGA",
      "OTRO",
    ])
    .nullable()
    .optional(),
  nombrePropio: z.string().max(150).nullable().optional(),
  adscripcionNombre: z.string().max(200).nullable().optional(),
  adscripcionNivel: z.number().int().nullable().optional(),
});

const UpdateAreaSchema = z.object({
  // label puede venir del nombre SIRH seleccionado (subsecretaría/dirección/coordinación/departamento)
  label: z.string().min(1).max(200).optional(),
  floor: z.number().int().min(0).max(3).optional(),
  gridX1: z.number().int().min(0).optional(),
  gridY1: z.number().int().min(0).optional(),
  gridX2: z.number().int().min(0).optional(),
  gridY2: z.number().int().min(0).optional(),
  vertices: VerticesSchema,
  esSalaJuntas: z.boolean().optional(),
  esComun: z.boolean().optional(),
  tipoComun: z
    .enum([
      "SALA_JUNTAS",
      "SALA_CONFERENCIAS",
      "BANO",
      "LACTANCIA",
      "COPIADO",
      "COMEDOR",
      "RECEPCION",
      "ARCHIVO",
      "BODEGA",
      "OTRO",
    ])
    .nullable()
    .optional(),
  nombrePropio: z.string().max(150).nullable().optional(),
  adscripcionNombre: z.string().max(200).nullable().optional(),
  adscripcionNivel: z.number().int().nullable().optional(),
});

/**
 * Valida la geometría de un área (huella del edificio + solape) contra las
 * demás áreas activas del mismo piso. Devuelve mensaje de error o null.
 */
const validarGeometriaContraDB = async (
  id: string,
  floor: number,
  coords: {
    gridX1: number;
    gridY1: number;
    gridX2: number;
    gridY2: number;
    vertices?: Vertices | null;
  },
): Promise<string | null> => {
  const otras = await prisma.areaEdificio.findMany({
    where: {
      activo: true,
      floor,
      id: { not: id },
      gridX1: { not: null },
      gridY1: { not: null },
      gridX2: { not: null },
      gridY2: { not: null },
    },
    select: {
      id: true,
      label: true,
      floor: true,
      gridX1: true,
      gridY1: true,
      gridX2: true,
      gridY2: true,
      vertices: true,
    },
  });
  return validarGeometriaArea(
    {
      id,
      floor,
      x1: coords.gridX1,
      y1: coords.gridY1,
      x2: coords.gridX2,
      y2: coords.gridY2,
      vertices: coords.vertices ?? null,
    },
    otras.map((o) => ({
      id: o.id,
      label: o.label,
      floor: o.floor,
      x1: o.gridX1 as number,
      y1: o.gridY1 as number,
      x2: o.gridX2 as number,
      y2: o.gridY2 as number,
      vertices: o.vertices as Vertices | null,
    })),
  );
};

/**
 * POST /api/catalogos/areas
 * Crea un área nueva. Requiere ADMIN.
 */
export const crearArea = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parse = CreateAreaSchema.safeParse(req.body);
    if (!parse.success) {
      res.status(400).json({ error: "Datos inválidos", detalles: parse.error.flatten() });
      return;
    }

    const {
      id,
      label,
      piso,
      floor,
      gridX1,
      gridY1,
      gridX2,
      gridY2,
      vertices,
      esSalaJuntas,
      esComun,
      tipoComun,
      nombrePropio,
      adscripcionNombre,
      adscripcionNivel,
    } = parse.data;

    const existente = await prisma.areaEdificio.findUnique({ where: { id } });
    if (existente) {
      res.status(409).json({ error: `Ya existe un área con id "${id}"` });
      return;
    }

    let geometria: ReturnType<typeof normalizarGeometria> | null = null;
    if (vertices || (gridX1 != null && gridY1 != null && gridX2 != null && gridY2 != null)) {
      geometria = normalizarGeometria(
        { gridX1: gridX1 ?? 0, gridY1: gridY1 ?? 0, gridX2: gridX2 ?? 0, gridY2: gridY2 ?? 0 },
        vertices,
      );
      const errorGeometria = await validarGeometriaContraDB(id, floor, geometria);
      if (errorGeometria) {
        res.status(400).json({ error: errorGeometria });
        return;
      }
    }

    const area = await prisma.areaEdificio.create({
      data: {
        id,
        label,
        piso: piso as import("@prisma/client").PisoEdificio,
        floor,
        gridX1: geometria?.gridX1 ?? gridX1 ?? null,
        gridY1: geometria?.gridY1 ?? gridY1 ?? null,
        gridX2: geometria?.gridX2 ?? gridX2 ?? null,
        gridY2: geometria?.gridY2 ?? gridY2 ?? null,
        vertices: geometria?.vertices ?? Prisma.DbNull,
        esSalaJuntas: esSalaJuntas ?? false,
        esComun: esComun ?? false,
        tipoComun: (tipoComun ?? null) as import("@prisma/client").TipoAreaComun | null,
        nombrePropio: nombrePropio ?? null,
        adscripcionNombre: adscripcionNombre ?? null,
        adscripcionNivel: adscripcionNivel ?? null,
        activo: true,
      },
    });

    res.status(201).json({ data: area });
  } catch (err) {
    next(err);
  }
};

/**
 * PUT /api/catalogos/areas/:id
 * Actualiza un área existente. Requiere ADMIN.
 */
export const actualizarArea = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = req.params["id"] as string;

    const existente = await prisma.areaEdificio.findUnique({ where: { id } });
    if (!existente) {
      res.status(404).json({ error: `Área "${id}" no encontrada` });
      return;
    }

    const parse = UpdateAreaSchema.safeParse(req.body);
    if (!parse.success) {
      res.status(400).json({ error: "Datos inválidos", detalles: parse.error.flatten() });
      return;
    }

    const {
      label,
      floor,
      gridX1,
      gridY1,
      gridX2,
      gridY2,
      vertices,
      esSalaJuntas,
      esComun,
      tipoComun,
      nombrePropio,
      adscripcionNombre,
      adscripcionNivel,
    } = parse.data;

    // piso (enum) siempre se deriva de floor para evitar inconsistencias
    const FLOOR_TO_PISO = ["PB", "NIVEL_1", "NIVEL_2", "NIVEL_3"] as const;

    // Geometría efectiva = valores nuevos con fallback a los existentes
    const efX1 = gridX1 ?? existente.gridX1;
    const efY1 = gridY1 ?? existente.gridY1;
    const efX2 = gridX2 ?? existente.gridX2;
    const efY2 = gridY2 ?? existente.gridY2;
    const efFloor = floor ?? existente.floor;

    // Vértices efectivos: los que vengan; si no vienen pero cambió el rectángulo,
    // el polígono anterior ya no aplica (se vuelve rectángulo); si no cambió
    // nada de geometría se conservan los guardados.
    const cambioRect = [gridX1, gridY1, gridX2, gridY2].some((v) => v !== undefined);
    const efVertices =
      vertices !== undefined
        ? vertices
        : cambioRect
          ? null
          : (existente.vertices as Vertices | null);
    const tocaGeometria = vertices !== undefined || cambioRect;

    let geometria: ReturnType<typeof normalizarGeometria> | null = null;
    if (efVertices || (efX1 != null && efY1 != null && efX2 != null && efY2 != null)) {
      geometria = normalizarGeometria(
        { gridX1: efX1 ?? 0, gridY1: efY1 ?? 0, gridX2: efX2 ?? 0, gridY2: efY2 ?? 0 },
        efVertices,
      );
      const errorGeometria = await validarGeometriaContraDB(id, efFloor, geometria);
      if (errorGeometria) {
        res.status(400).json({ error: errorGeometria });
        return;
      }
    }

    const area = await prisma.areaEdificio.update({
      where: { id },
      data: {
        ...(label !== undefined && { label }),
        ...(floor !== undefined && { floor, piso: FLOOR_TO_PISO[floor] }),
        ...(tocaGeometria &&
          geometria && {
            gridX1: geometria.gridX1,
            gridY1: geometria.gridY1,
            gridX2: geometria.gridX2,
            gridY2: geometria.gridY2,
            vertices: geometria.vertices ?? Prisma.DbNull,
          }),
        ...(esSalaJuntas !== undefined && { esSalaJuntas }),
        ...(esComun !== undefined && { esComun }),
        // tipoComun y nombrePropio admiten null explícito para borrar el valor
        ...(tipoComun !== undefined && {
          tipoComun: tipoComun as import("@prisma/client").TipoAreaComun | null,
        }),
        ...(nombrePropio !== undefined && { nombrePropio }),
        ...(adscripcionNombre !== undefined && { adscripcionNombre }),
        ...(adscripcionNivel !== undefined && { adscripcionNivel }),
      },
    });

    res.json({ data: area });
  } catch (err) {
    next(err);
  }
};

// ─── Búsqueda de empleado SIRH por RFC ───────────────────────────────────────

interface SirhEmpleado {
  _id: string;
  NOMBRES: string;
  APE_PAT: string;
  APE_MAT: string;
  RFC: string;
  EMAIL?: string;
  ADSCRIPCION?: string;
  ID_CTRL_ASIST?: string;
}

/**
 * GET /api/catalogos/sirh-empleado?rfc=XXXX
 *
 * Estrategia:
 *   1. Busca el empleado en la DB local (ya sincronizada con SIRH).
 *   2. Si existe, devuelve sus datos directamente (rápido, sin llamar a SIRH).
 *   3. Si no está en DB local, intenta el endpoint individual de SIRH.
 *   4. Si SIRH tampoco lo tiene, devuelve 404.
 *
 * Devuelve: { _id, nombre, apellidos, rfc, email, adscripcion }
 */
export const sirhEmpleado = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rfc = (req.query["rfc"] as string | undefined)?.trim().toUpperCase();

    if (!rfc) {
      res.status(400).json({ error: "El parámetro rfc es requerido" });
      return;
    }

    // ── 1. Buscar en DB local primero ────────────────────────────────────────
    const local = await prisma.empleado.findFirst({
      where: { rfc, activo: true },
      select: {
        sirhId: true,
        rfc: true,
        nombre: true,
        apellidos: true,
        email: true,
        adscripcion: true,
      },
    });

    if (local) {
      res.json({
        data: {
          _id: local.sirhId ?? "",
          nombre: local.nombre,
          apellidos: local.apellidos,
          rfc: local.rfc,
          email: local.email ?? "",
          adscripcion: local.adscripcion ?? "",
        },
      });
      return;
    }

    // ── 2. Fallback: endpoint individual de SIRH ─────────────────────────────
    const resp = await sirhFetch(`/api/personal/getemployee/${encodeURIComponent(rfc)}`);

    if (!resp.ok) {
      res.status(resp.status === 404 ? 404 : 502).json({
        error: resp.status === 404 ? "RFC no encontrado en SIRH" : `SIRH respondió ${resp.status}`,
      });
      return;
    }

    // getemployee regresa un arreglo (búsqueda por prefijo): tomar el RFC exacto
    const emp = elegirEmpleadoSirh(await resp.json(), { rfc }) as SirhEmpleado | null;

    if (!emp?._id) {
      res.status(404).json({ error: "RFC no encontrado en SIRH" });
      return;
    }

    res.json({
      data: {
        _id: String(emp._id),
        nombre: emp.NOMBRES ?? "",
        apellidos: `${emp.APE_PAT ?? ""} ${emp.APE_MAT ?? ""}`.trim(),
        rfc: emp.RFC ?? rfc,
        email: emp.EMAIL ?? "",
        adscripcion: emp.ADSCRIPCION ?? "",
      },
    });
  } catch (err) {
    next(err);
  }
};

// ─── Disponibilidad de técnico (vacaciones SIRH) ─────────────────────────────

interface SirhVacaciones {
  FECHAS?: {
    FECHA_INICIO?: string;
    FECHA_FIN?: string;
  };
}

interface SirhPerfilIncidencia {
  VACACIONES?: SirhVacaciones;
  [key: string]: unknown;
}

/**
 * GET /api/catalogos/disponibilidad-tecnico/:empleadoId
 * Verifica si un técnico está de vacaciones consultando SIRH.
 * Devuelve: { disponible: boolean, motivo?: string }
 */
export const disponibilidadTecnico = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { empleadoId } = req.params as { empleadoId: string };

    if (!empleadoId) {
      res.status(400).json({ error: "empleadoId es requerido" });
      return;
    }

    const resp = await sirhFetch(`/api/control-asistencia/perfil-incidencia/${empleadoId}`);

    if (!resp.ok) {
      // Si SIRH no responde, asumir disponible para no bloquear el flujo
      res.json({ disponible: true });
      return;
    }

    const body = (await resp.json()) as SirhPerfilIncidencia;
    const vacaciones = body?.VACACIONES;

    if (!vacaciones?.FECHAS?.FECHA_INICIO || !vacaciones?.FECHAS?.FECHA_FIN) {
      res.json({ disponible: true });
      return;
    }

    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);

    const inicio = new Date(vacaciones.FECHAS.FECHA_INICIO);
    inicio.setHours(0, 0, 0, 0);

    const fin = new Date(vacaciones.FECHAS.FECHA_FIN);
    fin.setHours(23, 59, 59, 999);

    if (hoy >= inicio && hoy <= fin) {
      const fmt = (d: Date) =>
        d.toLocaleDateString("es-MX", { day: "2-digit", month: "2-digit", year: "numeric" });

      res.json({
        disponible: false,
        motivo: `De vacaciones del ${fmt(inicio)} al ${fmt(fin)}`,
      });
      return;
    }

    res.json({ disponible: true });
  } catch (err) {
    next(err);
  }
};

/**
 * DELETE /api/catalogos/areas/:id
 * Soft-delete: pone activo = false. Requiere ADMIN.
 */
export const eliminarArea = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = req.params["id"] as string;

    const existente = await prisma.areaEdificio.findUnique({ where: { id } });
    if (!existente) {
      res.status(404).json({ error: `Área "${id}" no encontrada` });
      return;
    }

    if (!existente.activo) {
      res.status(409).json({ error: `El área "${id}" ya está eliminada` });
      return;
    }

    const area = await prisma.areaEdificio.update({
      where: { id },
      data: { activo: false },
    });

    res.json({ data: area, mensaje: "Área desactivada correctamente" });
  } catch (err) {
    next(err);
  }
};

// ─── Sugerencia de ubicación por adscripción (feedback staff P3-9, 2026-08-31) ─

// Palabras sin valor discriminante en nombres de adscripción/área — se ignoran
// al comparar (si no, dominan el score y todo matchea con todo).
const STOPWORDS = new Set([
  "DE",
  "DEL",
  "LA",
  "LAS",
  "EL",
  "LOS",
  "Y",
  "EN",
  "A",
  "AL",
  "PARA",
  "SECRETARIA",
  "SECRETARÍA",
  "DIRECCION",
  "DIRECCIÓN",
  "DEPARTAMENTO",
  "COORDINACION",
  "COORDINACIÓN",
  "UNIDAD",
  // Palabras genéricas que comparten muchas adscripciones: hacían que cualquier área
  // ("RECURSOS MATERIALES", "… GENERAL") saliera como sugerida por una sola coincidencia
  "GENERAL",
  "SUBSECRETARIA",
  "SUBDIRECCION",
  "JEFATURA",
  "OFICINA",
  "AREA",
  "RECURSOS",
  "FINANZAS",
  "ESTADO",
  "OAXACA",
  "GOBIERNO",
  "ADMINISTRACION",
  "ADMINISTRATIVA",
  "ADMINISTRATIVO",
]);

/** Similitud mínima para marcar un área como "sugerida" (antes bastaba cualquier > 0). */
const UMBRAL_SUGERIDA = 0.5;

const tokenizar = (texto: string): Set<string> =>
  new Set(
    texto
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "") // quita acentos (marcas combinantes tras NFD)
      .toUpperCase()
      .replace(/[^A-Z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length > 1 && !STOPWORDS.has(t)),
  );

// Similitud Jaccard sobre tokens (intersección / unión) — simple, sin
// dependencias, suficiente para nombres cortos de adscripción/área.
const similitud = (a: Set<string>, b: Set<string>): number => {
  if (a.size === 0 || b.size === 0) return 0;
  let interseccion = 0;
  for (const t of a) if (b.has(t)) interseccion++;
  const union = a.size + b.size - interseccion;
  return interseccion / union;
};

/**
 * GET /api/catalogos/areas-sugeridas
 * Para el empleado autenticado: rankea las áreas del edificio por similitud
 * de texto entre su `adscripcion` (SIRH) y `adscripcionNombre`/`label` de
 * cada área, para sugerir dónde ubicarse al completar su perfil. No reemplaza
 * el mapeo exacto de sirh.service.ts (usado en el import automático) — es una
 * ayuda para que el empleado confirme/corrija manualmente.
 */
export const areasSugeridas = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const user = req.user!;
    if (user.rol !== "EMPLEADO") {
      res.status(403).json({ error: "Solo empleados tienen sugerencias de ubicación" });
      return;
    }

    const empleado = await prisma.empleado.findUnique({
      where: { rfc: user.rfc! },
      select: { adscripcion: true, areaId: true },
    });

    const areas = await prisma.areaEdificio.findMany({
      where: { activo: true, esComun: false },
      orderBy: [{ floor: "asc" }, { label: "asc" }],
    });

    if (!empleado?.adscripcion) {
      // Sin adscripción de SIRH no hay con qué comparar — regresar el catálogo
      // completo sin score para que el empleado busque manualmente.
      res.json({ data: areas.map((a) => ({ ...a, score: 0 })) });
      return;
    }

    const tokensEmpleado = tokenizar(empleado.adscripcion);
    const conScore = areas.map((a) => {
      const tokensArea = tokenizar(a.adscripcionNombre ?? a.label);
      return { ...a, score: similitud(tokensEmpleado, tokensArea) };
    });
    // Solo coincidencias fuertes cuentan como sugerencia; el resto conserva el orden por
    // piso/nombre (antes una sola palabra en común subía el área al inicio).
    const data = conScore
      .map((a) => ({ ...a, score: a.score >= UMBRAL_SUGERIDA ? a.score : 0 }))
      .sort((a, b) => b.score - a.score);

    res.json({ data, actual: empleado.areaId });
  } catch (err) {
    next(err);
  }
};
