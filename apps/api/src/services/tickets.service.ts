import { prisma } from "../config/database.js";
import { SubcategoriaTicket, CategoriaTicket } from "@prisma/client";
import type { JwtPayload } from "../types/index.js";
import * as notif from "./notificaciones.service.js";
import { enviarNotifTicketCreado } from "./whatsapp.service.js";
import {
  FOLIO_PREFIX,
  HoraSchema,
  LABEL_SUBCATEGORIA,
  limiteTicketsEmpleado,
  SUB_TIPOS_POR_SUBCATEGORIA,
  SUBCATEGORIAS_SUBTIPO_OBLIGATORIO,
  CATEGORIAS_ACTIVAS,
  SUBCATEGORIAS_ACTIVAS,
  PREGUNTAS_GUIA,
  ASISTENTE_EQUIPOS,
  type NodoAsistente,
} from "@stf/shared";
import {
  esResponsable,
  esTecnico,
  esGestor,
  esStaffGlobal,
  obtenerAreaSoporteUsuario,
  alcanceLecturaTickets,
  verificarLecturaTicket,
  alcanceGlobal,
  tiene,
  subcategoriasGestor,
} from "./alcance.service.js";
import { adjuntoSelect, datosAdjuntos, validarFirmas } from "./adjuntos.service.js";

const SUBCATEGORIAS_VALIDAS = new Set(Object.values(SubcategoriaTicket));
const CATEGORIAS_VALIDAS = new Set(Object.values(CategoriaTicket));

function computeAutoPriority(ticket: { createdAt: Date | string; estado: string }): string {
  if (["RESUELTO", "CANCELADO"].includes(ticket.estado)) return "BAJA";
  const hours = (Date.now() - new Date(ticket.createdAt).getTime()) / 3_600_000;
  if (hours > 24) return "URGENTE";
  if (hours > 6) return "MEDIA";
  return "BAJA";
}

/** Prioridad efectiva: el override manual (Mesa de Ayuda / Responsable) gana sobre el cálculo automático. */
function resolvePrioridad(ticket: {
  createdAt: Date | string;
  estado: string;
  prioridadManual?: string | null;
}): string {
  return ticket.prioridadManual ?? computeAutoPriority(ticket);
}

const PRIORIDADES_VALIDAS = new Set(["BAJA", "MEDIA", "ALTA", "URGENTE"]);
const ROLES_PRIORIDAD_MANUAL = [
  "ADMIN",
  "MESA_AYUDA",
  "RESPONSABLE_TI",
  "RESPONSABLE_SISTEMAS",
  "RESPONSABLE_REDES",
  "RESPONSABLE_MANTENIMIENTO",
  "RESPONSABLE_RECURSOS_MATERIALES",
] as const;

const PRIORIDAD_ORDER: Record<string, number> = { URGENTE: 0, ALTA: 1, MEDIA: 2, BAJA: 3 };

/**
 * Siguiente folio de la categoría: MAX(consecutivo) + 1 del prefijo (no COUNT, que
 * repetiría folios si alguna vez faltara una fila). Incluye tickets con activo=false
 * porque el folio es único a nivel tabla. No es atómico por sí solo — la unicidad la
 * garantiza el índice único + reintento en `crearConFolioUnico`.
 */
async function generarFolio(categoria: string, subcategoria: string): Promise<string> {
  const key = `${categoria}-${subcategoria}`;
  const prefix = FOLIO_PREFIX[key] ?? "TIC";
  const patron = `${prefix}-%`;
  const inicioConsecutivo = prefix.length + 2; // SUBSTRING es 1-based; salta "PREFIX-"
  const rows = await prisma.$queryRaw<{ maximo: bigint | number | null }[]>`
    SELECT MAX(CAST(SUBSTRING(folio, ${inicioConsecutivo}) AS UNSIGNED)) AS maximo
    FROM tickets
    WHERE folio LIKE ${patron}
  `;
  const maximo = Number(rows[0]?.maximo ?? 0);
  const num = String(maximo + 1).padStart(4, "0");
  return `${prefix}-${num}`;
}

const esChoqueFolio = (err: unknown): boolean => {
  const e = err as { code?: string; meta?: { target?: unknown } };
  if (e?.code !== "P2002") return false;
  const target = e.meta?.target;
  const texto = Array.isArray(target) ? target.join(",") : String(target ?? "");
  // Sin target conocido se asume folio: es el único unique que puede chocar en un alta.
  return texto === "" || texto.includes("folio");
};

const MAX_REINTENTOS_FOLIO = 5;

/**
 * Crea el registro generando el folio justo antes del INSERT. Si dos altas simultáneas
 * de la misma categoría calculan el mismo consecutivo, el índice único `folio` rechaza
 * la segunda (P2002) y aquí se recalcula el folio y se reintenta con backoff corto.
 */
async function crearConFolioUnico<T>(
  categoria: string,
  subcategoria: string,
  crear: (folio: string) => Promise<T>,
): Promise<T> {
  for (let intento = 1; ; intento++) {
    const folio = await generarFolio(categoria, subcategoria);
    try {
      return await crear(folio);
    } catch (err) {
      if (!esChoqueFolio(err) || intento >= MAX_REINTENTOS_FOLIO) throw err;
      const espera = 20 * intento + Math.floor(Math.random() * 30);
      await new Promise((r) => setTimeout(r, espera));
    }
  }
}

async function generarPasosParaTicket(
  ticketId: number,
  categoria: string,
  subcategoria: string,
  subTipo: string | null,
): Promise<void> {
  if (!["TECNOLOGIAS", "SERVICIOS"].includes(categoria)) return;
  const proceso = await prisma.procesoDefinicion.findFirst({
    where: { subcategoria: subcategoria as never, subTipo, activo: true },
    include: { pasos: { orderBy: { orden: "asc" } } },
  });
  if (proceso && proceso.tipoFlujo !== "PENDIENTE" && proceso.pasos.length > 0) {
    await prisma.pasoTicket.createMany({
      data: proceso.pasos.map((paso) => ({
        ticketId,
        orden: paso.orden,
        rolRequerido: paso.rolRequerido,
        nombre: paso.nombre,
        labelUnidades: paso.labelUnidades ?? null,
        estado: "PENDIENTE",
      })),
    });
  }
}

// ABIERTO/ASIGNADO → RESUELTO directo: permite a Mesa de Ayuda/Responsables resolver
// sin pasar por técnico (feedback staff 2026-08-12). Restringido por rol en cambiarEstado —
// los técnicos siguen el flujo normal vía EN_PROGRESO.
const TRANSICIONES: Record<string, string[]> = {
  ABIERTO: ["ASIGNADO", "CANCELADO", "RESUELTO"],
  ASIGNADO: ["EN_PROGRESO", "CANCELADO", "RESUELTO"],
  EN_PROGRESO: ["RESUELTO", "CANCELADO"],
  RESUELTO: [],
  CANCELADO: [],
};

const ESTADOS_FINALES: string[] = ["RESUELTO", "CANCELADO"];

// Estado de un PasoTicket que no llegó a completarse porque la solicitud se cerró
// antes (cancelación o resolución directa por Mesa de Ayuda/Responsable).
const PASO_OMITIDO = "OMITIDO";
const PASO_CERRADO = ["COMPLETADO", PASO_OMITIDO];

// El empleado solicitante no debe ver los comentarios internos del personal
// ni los adjuntos que van dentro de ellos.
type ConComentarios = {
  comentarios?: { id: number; esInterno: boolean }[];
  adjuntos?: { comentarioId: number | null }[];
};
const ocultarInternos = <T extends ConComentarios>(ticket: T, user: JwtPayload): T => {
  if (user.rol !== "EMPLEADO" || !ticket.comentarios) return ticket;
  const internos = new Set(ticket.comentarios.filter((c) => c.esInterno).map((c) => c.id));
  return {
    ...ticket,
    comentarios: ticket.comentarios.filter((c) => !c.esInterno),
    adjuntos: ticket.adjuntos?.filter(
      (a) => a.comentarioId == null || !internos.has(a.comentarioId),
    ),
  };
};

// Autor del comentario: staff (usuario) o empleado/honorarios (empleado, por RFC)
const comentarioAutorInclude = {
  usuario: { select: { nombre: true, apellidos: true, rol: true } },
  empleado: { select: { rfc: true, nombreCompleto: true } },
};

const ticketInclude = {
  area: true,
  empleado: { select: { rfc: true, nombreCompleto: true, areaId: true } },
  tecnico: { select: { id: true, nombre: true, apellidos: true } },
  creadoPor: { select: { id: true, nombre: true, rol: true } },
  aceptadoPor: { select: { id: true, nombre: true, apellidos: true, rol: true } },
  historial: { orderBy: { createdAt: "asc" as const } },
  comentarios: {
    orderBy: { createdAt: "asc" as const },
    include: comentarioAutorInclude,
  },
  // Todos los adjuntos de la solicitud; el frontend los agrupa por comentarioId
  adjuntos: { orderBy: { id: "asc" as const }, select: adjuntoSelect },
  pasos: {
    orderBy: { orden: "asc" as const },
    include: { tecnico: { select: { id: true, nombre: true, apellidos: true, rol: true } } },
  },
};

const ESTADOS_TICKET = new Set(["ABIERTO", "ASIGNADO", "EN_PROGRESO", "RESUELTO", "CANCELADO"]);

/** "YYYY-MM-DD" → Date local (inicio o fin del día); null si no es fecha válida. */
function fechaQuery(valor: string | undefined, finDelDia: boolean): Date | null {
  if (!valor || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return null;
  const d = new Date(`${valor}T${finDelDia ? "23:59:59.999" : "00:00:00"}`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Lista de solicitudes con filtros, orden y paginación en el servidor.
 *
 * Antes traía solo `limit` (máx. 50) filas ordenadas por createdAt ASC y ordenaba en JS:
 * con más de 50 solicitudes las nuevas nunca aparecían en la tabla. Ahora se calcula la
 * prioridad efectiva de TODAS las que pasan los filtros (consulta ligera), se ordena y
 * pagina, y solo la página pedida se carga con todas sus relaciones.
 *
 * Query: estado (ABIERTO… | ACTIVOS | FINALES), prioridad, categoria, subcategoria,
 * q (folio, asunto, RFC, nombre), desde / hasta (YYYY-MM-DD, fecha de creación),
 * orden (urgencia | recientes | antiguos), mios=1 (staff: solo las suyas), page, limit (máx. 200).
 */
export const listarTickets = async (
  user: JwtPayload,
  query: {
    estado?: string;
    prioridad?: string;
    categoria?: string;
    subcategoria?: string;
    tecnicoId?: string;
    rfc?: string;
    q?: string;
    desde?: string;
    hasta?: string;
    orden?: string;
    mios?: string;
    page?: string;
    limit?: string;
  },
) => {
  const page = Math.max(1, parseInt(query.page ?? "1", 10) || 1);
  const limit = Math.min(200, Math.max(1, parseInt(query.limit ?? "20", 10) || 20));

  // El alcance por rol va en un AND separado de los filtros de query: así un filtro
  // (?categoria=, ?rfc=) solo puede ACOTAR el resultado, nunca ampliarlo fuera del
  // alcance del rol (antes ?categoria= sobrescribía el filtro de los GESTOR_*).
  const alcance = await alcanceLecturaTickets(user);
  const filtros: Record<string, unknown>[] = [{ activo: true }];

  if (query.categoria && CATEGORIAS_VALIDAS.has(query.categoria as CategoriaTicket))
    filtros.push({ categoria: query.categoria });
  if (query.subcategoria && SUBCATEGORIAS_VALIDAS.has(query.subcategoria as SubcategoriaTicket))
    filtros.push({ subcategoria: query.subcategoria });
  if (query.tecnicoId && user.rol === "ADMIN")
    filtros.push({ tecnicoId: parseInt(query.tecnicoId, 10) });
  if (query.rfc && user.rol !== "EMPLEADO") filtros.push({ empleadoRfc: query.rfc });
  // "Ver los míos" (staff): las que atiende (directo o algún paso), creó o aceptó
  if (query.mios === "1" && user.rol !== "EMPLEADO") {
    filtros.push({
      OR: [
        { tecnicoId: user.id },
        { pasos: { some: { tecnicoId: user.id } } },
        { creadoPorId: user.id },
        { aceptadoPorId: user.id },
      ],
    });
  }

  const desde = fechaQuery(query.desde, false);
  const hasta = fechaQuery(query.hasta, true);
  if (desde || hasta)
    filtros.push({ createdAt: { ...(desde && { gte: desde }), ...(hasta && { lte: hasta }) } });

  const q = query.q?.trim().slice(0, 100);
  if (q) {
    const id = /^\d+$/.test(q) ? parseInt(q, 10) : null;
    filtros.push({
      OR: [
        { folio: { contains: q } },
        { asunto: { contains: q } },
        { empleadoRfc: { contains: q } },
        { empleado: { nombreCompleto: { contains: q } } },
        ...(id ? [{ id }] : []),
      ],
    });
  }

  // Filtro de estado aparte: los conteos por estado (pestañas) usan todo lo demás
  const whereSinEstado = { AND: [...filtros, alcance] };
  let filtroEstado: Record<string, unknown> | null = null;
  if (query.estado === "ACTIVOS") filtroEstado = { estado: { notIn: ESTADOS_FINALES } };
  else if (query.estado === "FINALES") filtroEstado = { estado: { in: ESTADOS_FINALES } };
  else if (query.estado && ESTADOS_TICKET.has(query.estado))
    filtroEstado = { estado: query.estado };
  const where = filtroEstado ? { AND: [...filtros, filtroEstado, alcance] } : whereSinEstado;

  const [ligeros, porEstado] = await Promise.all([
    prisma.ticket.findMany({
      where: where as never,
      select: {
        id: true,
        estado: true,
        createdAt: true,
        fechaResolucion: true,
        prioridadManual: true,
      },
    }),
    prisma.ticket.groupBy({ by: ["estado"], where: whereSinEstado as never, _count: true }),
  ]);

  const conteos: Record<string, number> = {};
  for (const fila of porEstado) conteos[fila.estado] = fila._count;

  // Prioridad efectiva (override manual o auto-cálculo); se filtra aquí porque no es columna
  let filas = ligeros.map((t) => ({ ...t, prioridad: resolvePrioridad(t) }));
  if (query.prioridad && PRIORIDADES_VALIDAS.has(query.prioridad))
    filas = filas.filter((t) => t.prioridad === query.prioridad);

  const ms = (d: Date | null | undefined) => (d ? new Date(d).getTime() : 0);
  const orden = query.orden ?? "urgencia";
  if (orden === "recientes") {
    filas.sort((a, b) => ms(b.createdAt) - ms(a.createdAt));
  } else if (orden === "antiguos") {
    filas.sort((a, b) => ms(a.createdAt) - ms(b.createdAt));
  } else {
    // Urgencia: activas primero (URGENTE > ALTA > MEDIA > BAJA, más antiguas primero);
    // al final las resueltas/canceladas, las más recientes primero.
    filas.sort((a, b) => {
      const finA = ESTADOS_FINALES.includes(a.estado) ? 1 : 0;
      const finB = ESTADOS_FINALES.includes(b.estado) ? 1 : 0;
      if (finA !== finB) return finA - finB;
      if (finA) return ms(b.fechaResolucion ?? b.createdAt) - ms(a.fechaResolucion ?? a.createdAt);
      const pDiff = (PRIORIDAD_ORDER[a.prioridad] ?? 3) - (PRIORIDAD_ORDER[b.prioridad] ?? 3);
      if (pDiff !== 0) return pDiff;
      return ms(a.createdAt) - ms(b.createdAt);
    });
  }

  const total = filas.length;
  const pagina = filas.slice((page - 1) * limit, page * limit);
  const ids = pagina.map((t) => t.id);

  const completos = ids.length
    ? await prisma.ticket.findMany({ where: { id: { in: ids } }, include: ticketInclude })
    : [];
  const porId = new Map(completos.map((t) => [t.id, t]));
  const tickets = pagina
    .map((f) => porId.get(f.id))
    .filter((t): t is NonNullable<typeof t> => Boolean(t))
    .map((t) => ({
      ...ocultarInternos(t, user),
      prioridad: resolvePrioridad(t) as typeof t.prioridad,
    }));

  return { tickets, total, page, totalPages: Math.max(1, Math.ceil(total / limit)), conteos };
};

export const crearTicket = async (
  user: JwtPayload,
  body: {
    asunto: string;
    descripcion: string;
    categoria: string;
    subcategoria: string;
    prioridad?: string;
    ubicacionAreaId?: string;
    areaId?: string; // alias alternativo
    piso?: string; // opcional — se deriva del área
    rfcSolicitante?: string;
    recursosAdicionales?: string | Record<string, unknown>; // objeto del frontend o JSON string — se serializa antes de persistir
    subTipo?: string; // subtipo dentro de EQUIPOS_DISPOSITIVOS
    disponibleDesde?: string | null; // "HH:mm" — horario en que se encuentra en su área
    disponibleHasta?: string | null;
    extension?: string | null; // extensión telefónica del solicitante
    respuestasGuia?: Record<string, string> | null; // { clave: value } de PREGUNTAS_GUIA
    respuestasAsistente?: { pregunta?: unknown; respuesta?: unknown }[] | null; // preguntas guía de Equipos
  },
) => {
  // Validación en servidor: la API no depende de que el formulario web haya validado
  if (!body.asunto?.toString().trim() || !body.descripcion?.toString().trim()) {
    throw Object.assign(new Error("El asunto y la descripción son obligatorios"), { status: 400 });
  }
  if (body.descripcion.toString().length > 1000) {
    throw Object.assign(new Error("La descripción puede tener máximo 1000 caracteres"), {
      status: 400,
    });
  }

  // EMPLEADO crea por sí mismo; todo el staff debe enviar rfcSolicitante
  const empleadoRfc = user.rol === "EMPLEADO" ? user.rfc! : body.rfcSolicitante;

  if (!empleadoRfc) {
    throw Object.assign(new Error("El RFC del solicitante es obligatorio"), { status: 400 });
  }

  if (user.rol === "EMPLEADO") {
    const activos = await prisma.ticket.count({
      where: {
        empleadoRfc,
        activo: true,
        estado: { notIn: ["RESUELTO", "CANCELADO"] },
      },
    });
    const propio = await prisma.empleado.findUnique({
      where: { rfc: empleadoRfc },
      select: { limiteTicketsActivos: true },
    });
    const limite = limiteTicketsEmpleado(propio?.limiteTicketsActivos);
    if (activos >= limite) {
      throw Object.assign(
        new Error(`Límite de solicitudes activas alcanzado (máximo ${limite})`),
        { status: 403 },
      );
    }
  }

  // Extensión del solicitante: obligatoria si el empleado aún no la tiene registrada.
  // Si se envía, se guarda en su perfil (así ya no se le vuelve a pedir).
  const solicitante = await prisma.empleado.findUnique({
    where: { rfc: empleadoRfc },
    select: { extension: true },
  });
  if (!solicitante) {
    throw Object.assign(new Error("No existe un empleado con ese RFC"), { status: 404 });
  }
  const extensionEnviada = body.extension?.toString().trim() || null;
  if (extensionEnviada && !/^\d{1,10}$/.test(extensionEnviada)) {
    throw Object.assign(new Error("La extensión debe tener solo números (máximo 10)"), {
      status: 400,
    });
  }
  if (!extensionEnviada && !solicitante.extension?.trim()) {
    throw Object.assign(new Error("La extensión telefónica es obligatoria"), { status: 400 });
  }
  if (extensionEnviada && extensionEnviada !== solicitante.extension) {
    await prisma.empleado.update({
      where: { rfc: empleadoRfc },
      data: { extension: extensionEnviada },
    });
  }

  // Horario de disponibilidad (opcional): ambos o ninguno, "HH:mm", desde < hasta
  const disponibleDesde = body.disponibleDesde?.toString().trim() || null;
  const disponibleHasta = body.disponibleHasta?.toString().trim() || null;
  if (disponibleDesde || disponibleHasta) {
    if (!disponibleDesde || !disponibleHasta) {
      throw Object.assign(new Error("Indica la hora de inicio y la de fin del horario"), {
        status: 400,
      });
    }
    if (
      !HoraSchema.safeParse(disponibleDesde).success ||
      !HoraSchema.safeParse(disponibleHasta).success
    ) {
      throw Object.assign(new Error("Horario inválido: usa el formato HH:mm"), { status: 400 });
    }
    if (disponibleDesde >= disponibleHasta) {
      throw Object.assign(new Error("La hora de inicio debe ser anterior a la de fin"), {
        status: 400,
      });
    }
  }

  // Resolver área: puede venir como 'ubicacionAreaId' o 'areaId'
  const areaIdResuelto = body.ubicacionAreaId || body.areaId;
  if (!areaIdResuelto) {
    throw Object.assign(new Error("El campo ubicacionAreaId es obligatorio"), { status: 400 });
  }

  const area = await prisma.areaEdificio.findUnique({ where: { id: areaIdResuelto } });
  if (!area) {
    throw Object.assign(new Error("Área no encontrada"), { status: 404 });
  }

  // El piso se deriva siempre del área para evitar inconsistencias
  const pisoResuelto = area.piso;

  const categoriaVal = (body.categoria ?? "").toString().trim();
  const subcategoriaVal = (body.subcategoria ?? "").toString().trim();

  if (!categoriaVal || !subcategoriaVal) {
    throw Object.assign(new Error("Categoría y subcategoría son obligatorias"), { status: 400 });
  }
  if (!CATEGORIAS_VALIDAS.has(categoriaVal as CategoriaTicket)) {
    throw Object.assign(new Error(`Categoría inválida: "${categoriaVal}"`), { status: 400 });
  }
  if (!SUBCATEGORIAS_VALIDAS.has(subcategoriaVal as SubcategoriaTicket)) {
    throw Object.assign(
      new Error(
        `Subcategoría inválida: "${subcategoriaVal}". Valores aceptados: ${[...SUBCATEGORIAS_VALIDAS].join(", ")}`,
      ),
      { status: 400 },
    );
  }
  if (!CATEGORIAS_ACTIVAS.includes(categoriaVal as CategoriaTicket)) {
    throw Object.assign(new Error("Por ahora no se reciben solicitudes nuevas de esa categoría"), {
      status: 400,
    });
  }

  // Preguntas guía de la subcategoría: todas obligatorias y con una opción válida
  const respuestasGuia: { pregunta: string; respuesta: string }[] = [];
  for (const p of PREGUNTAS_GUIA[subcategoriaVal] ?? []) {
    const valor = body.respuestasGuia?.[p.clave]?.toString().trim();
    const opcion = p.opciones.find((o) => o.value === valor);
    if (!opcion) {
      throw Object.assign(new Error(`Responde: ${p.pregunta}`), { status: 400 });
    }
    respuestasGuia.push({ pregunta: p.pregunta, respuesta: opcion.label });
  }
  // Preguntas guía de Equipos: se guardan solo si siguen el árbol y llevan al tipo elegido
  if (subcategoriaVal === "EQUIPOS_DISPOSITIVOS" && Array.isArray(body.respuestasAsistente)) {
    const camino: { pregunta: string; respuesta: string }[] = [];
    let nodo: NodoAsistente | undefined = ASISTENTE_EQUIPOS;
    let subTipoFinal: string | undefined;
    for (const r of body.respuestasAsistente.slice(0, 5)) {
      if (!nodo || r?.pregunta !== nodo.pregunta) break;
      const opcion: NodoAsistente["opciones"][number] | undefined = nodo.opciones.find(
        (o) => o.label === r?.respuesta,
      );
      if (!opcion) break;
      camino.push({ pregunta: nodo.pregunta, respuesta: opcion.label });
      subTipoFinal = opcion.subTipo;
      nodo = opcion.siguiente;
    }
    if (subTipoFinal && subTipoFinal === body.subTipo) respuestasGuia.push(...camino);
  }

  // Verificar que el usuario staff existe en DB (JWT puede ser stale si se re-seeded)
  let creadoPorId: number | undefined;
  if (user.rol !== "EMPLEADO") {
    const existe = await prisma.usuario.findUnique({
      where: { id: user.id },
      select: { id: true },
    });
    if (!existe) {
      throw Object.assign(
        new Error("Sesión expirada — por favor cierra sesión y vuelve a ingresar"),
        { status: 401 },
      );
    }
    creadoPorId = existe.id;
  }

  // El frontend envía recursosAdicionales como objeto; la columna es JSON string (Text)
  const recursosAdicionales =
    body.recursosAdicionales == null
      ? null
      : typeof body.recursosAdicionales === "string"
        ? body.recursosAdicionales
        : JSON.stringify(body.recursosAdicionales);

  const ticket = await crearConFolioUnico(categoriaVal, subcategoriaVal, (folio) =>
    prisma.ticket.create({
      data: {
        folio,
        asunto: body.asunto,
        descripcion: body.descripcion,
        categoria: categoriaVal as never,
        subcategoria: subcategoriaVal as never,
        categoriaOriginal: categoriaVal as never,
        subcategoriaOriginal: subcategoriaVal as never,
        prioridad: "MEDIA" as never,
        empleadoRfc,
        areaId: areaIdResuelto,
        piso: pisoResuelto,
        creadoPorId,
        recursosAdicionales,
        subTipo: body.subTipo ?? null,
        disponibleDesde,
        disponibleHasta,
        respuestasGuia: respuestasGuia.length > 0 ? respuestasGuia : undefined,
      },
      include: ticketInclude,
    }),
  );

  // Generar pasos del flujo de trabajo según el proceso definido
  await generarPasosParaTicket(ticket.id, categoriaVal, subcategoriaVal, body.subTipo ?? null);

  await prisma.historialTicket.create({
    data: {
      ticketId: ticket.id,
      estadoNuevo: "ABIERTO",
      usuarioId: user.rol !== "EMPLEADO" ? user.id : undefined,
      empleadoRfc: user.rol === "EMPLEADO" ? empleadoRfc : undefined,
      comentario: "Solicitud creada",
    },
  });

  await notif.emitirTicketNuevo({
    id: ticket.id,
    asunto: ticket.asunto,
    categoria: ticket.categoria,
    prioridad: ticket.prioridad,
    empleadoRfc,
    areaLabel: area.label,
  });

  // Enviar WA al empleado con liga directa al ticket (no bloquea la respuesta)
  prisma.empleado
    .findUnique({ where: { rfc: empleadoRfc }, select: { telefono: true, nombreCompleto: true } })
    .then((emp) => {
      if (!emp?.telefono) return;
      const frontendUrl = process.env.FRONTEND_URL ?? "http://localhost:5173";
      return enviarNotifTicketCreado({
        telefono: emp.telefono,
        nombre: emp.nombreCompleto,
        folio: ticket.folio,
        asunto: ticket.asunto,
        prioridad: ticket.prioridad,
        url: `${frontendUrl}/solicitudes/${encodeURIComponent(ticket.folio)}`,
      });
    })
    .catch((err) => console.error("[WhatsApp] Error al notificar ticket creado:", err));

  return ticket;
};

// Detalle: además trae extensión, ubicación y contacto del solicitante para el
// bloque "Solicitante". Solo aquí (no en listados ni en respuestas de acciones)
// para no repartir teléfonos y correos personales de más.
const ticketDetalleInclude = {
  ...ticketInclude,
  observadores: {
    orderBy: { createdAt: "asc" as const },
    select: {
      empleadoRfc: true,
      createdAt: true,
      empleado: { select: { nombreCompleto: true, area: { select: { label: true } } } },
      agregadoPor: { select: { nombre: true, apellidos: true } },
    },
  },
  empleado: {
    select: {
      rfc: true,
      nombreCompleto: true,
      areaId: true,
      puesto: true,
      extension: true,
      piso: true,
      area: { select: { label: true } },
      telefono: true,
      correoInstitucional: true,
      emailPersonal: true,
      email: true,
    },
  },
};

export const obtenerTicket = async (id: number, user: JwtPayload) => {
  const ticket = await prisma.ticket.findFirst({
    where: { id, activo: true },
    include: ticketDetalleInclude,
  });

  if (!ticket) throw Object.assign(new Error("Solicitud no encontrada"), { status: 404 });

  // Scoping por rol (antes solo se restringía a EMPLEADO; cualquier staff leía cualquier id)
  await verificarLecturaTicket(id, user);

  return {
    ...ocultarInternos(ticket, user),
    prioridad: resolvePrioridad(ticket) as typeof ticket.prioridad,
  };
};

// Formato de folio: PREFIJO(S) en mayúsculas separados por guion + consecutivo numérico
// (TEC-SIS-0023, TIC-0001). Se valida antes de tocar Prisma para responder 400 limpio.
const FOLIO_REGEX = /^[A-Z]{2,5}(-[A-Z]{2,5})*-\d{1,10}$/;

/**
 * Detalle por folio (URL legible /solicitudes/TEC-SIS-0023). Mismo scoping de alcance
 * por rol que `obtenerTicket`: resuelve el id y delega, así ambas vías comparten reglas.
 */
export const obtenerTicketPorFolio = async (folioParam: string, user: JwtPayload) => {
  const folio = (folioParam ?? "").trim().toUpperCase();
  if (!FOLIO_REGEX.test(folio) || folio.length > 20) {
    throw Object.assign(new Error("Folio inválido"), { status: 400 });
  }
  const encontrado = await prisma.ticket.findFirst({
    where: { folio, activo: true },
    select: { id: true },
  });
  if (!encontrado) throw Object.assign(new Error("Solicitud no encontrada"), { status: 404 });
  return obtenerTicket(encontrado.id, user);
};

/** Override manual de prioridad — Mesa de Ayuda y Responsables de área (feedback de staff 2026-08-12). */
export const actualizarPrioridad = async (id: number, prioridad: string, user: JwtPayload) => {
  if (
    !ROLES_PRIORIDAD_MANUAL.includes(user.rol as (typeof ROLES_PRIORIDAD_MANUAL)[number]) &&
    !tiene(user, "solicitudes.asignar")
  ) {
    throw Object.assign(new Error("Sin permisos para cambiar la prioridad"), { status: 403 });
  }
  if (!PRIORIDADES_VALIDAS.has(prioridad)) {
    throw Object.assign(new Error(`Prioridad inválida: "${prioridad}"`), { status: 400 });
  }

  const ticket = await prisma.ticket.findFirst({ where: { id, activo: true } });
  if (!ticket) throw Object.assign(new Error("Solicitud no encontrada"), { status: 404 });

  await verificarAccesoAreaTicket(ticket.subcategoria, user);

  await prisma.ticket.update({
    where: { id },
    data: { prioridadManual: prioridad as never },
  });

  await prisma.historialTicket.create({
    data: {
      ticketId: id,
      estadoAnterior: ticket.estado,
      estadoNuevo: ticket.estado,
      usuarioId: user.id,
      comentario: `Prioridad ajustada manualmente a ${prioridad} por ${user.nombre}`,
    },
  });

  const updated = await prisma.ticket.findUniqueOrThrow({ where: { id }, include: ticketInclude });
  return { ...updated, prioridad: resolvePrioridad(updated) as typeof updated.prioridad };
};

const CATEGORIA_ROL_MAP: Record<string, string[]> = {
  TECNOLOGIAS: ["TECNICO_TI", "TECNICO_REDES", "TECNICO_SISTEMAS"],
  SERVICIOS: ["TECNICO_ELECTRICISTA", "TECNICO_PLOMERO", "TECNICO_MOVILIDAD"],
  RECURSOS_MATERIALES: [
    "GESTOR_RECURSOS_MATERIALES",
    "GESTOR_SALAS_JUNTA",
    "GESTOR_RECURSOS",
    "GESTOR_INVENTARIO",
    "RESPONSABLE_RECURSOS_MATERIALES",
  ],
};

// Deriva la categoría a partir de una subcategoría (para reasignaciones de área)
const CATEGORIA_POR_SUBCATEGORIA: Record<string, string> = {
  SISTEMAS_INSTITUCIONALES: "TECNOLOGIAS",
  EQUIPOS_DISPOSITIVOS: "TECNOLOGIAS",
  RED_INTERNET: "TECNOLOGIAS",
  CUENTAS_DOMINIO: "TECNOLOGIAS",
  CORREO_OUTLOOK: "TECNOLOGIAS",
  PORTALES_WEB: "TECNOLOGIAS",
  TELEFONIA_CONMUTADOR: "TECNOLOGIAS",
  SANITARIOS: "SERVICIOS",
  ILUMINACION: "SERVICIOS",
  MOVILIDAD: "SERVICIOS",
  SALA_JUNTAS: "RECURSOS_MATERIALES",
  EQUIPO_AUDIOVISUAL: "RECURSOS_MATERIALES",
  PRESTAMO_EQUIPO: "RECURSOS_MATERIALES",
  MOBILIARIO: "RECURSOS_MATERIALES",
  PAPELERIA: "RECURSOS_MATERIALES",
};

// Verifica que el usuario pueda actuar (aceptar/reasignar) sobre el área actual del ticket:
// ADMIN/MESA_AYUDA (o permiso extra "solicitudes.asignar") sin restricción;
// RESPONSABLE_* solo si el ticket pertenece a su área.
async function verificarAccesoAreaTicket(
  ticketSubcategoria: string,
  user: JwtPayload,
  // false: solo por rol (cambiar estado/resolver no lo abre el permiso de asignar)
  usarPermisoAsignar = true,
) {
  if (esStaffGlobal(user.rol)) return;
  if (usarPermisoAsignar && tiene(user, "solicitudes.asignar")) return;
  if (!esResponsable(user.rol)) {
    throw Object.assign(new Error("Sin permisos para esta acción"), { status: 403 });
  }
  const areaSoporte = await obtenerAreaSoporteUsuario(user.id);
  if (!areaSoporte) {
    throw Object.assign(new Error("Responsable sin área asignada"), { status: 403 });
  }
  if (!areaSoporte.subcategorias.includes(ticketSubcategoria)) {
    throw Object.assign(new Error("Solicitud fuera del área de soporte asignada"), {
      status: 403,
    });
  }
}

// ¿El usuario elegido para atender es un responsable de área que puede hacerlo?
// Con `subcategoria`: su área cubre la solicitud (asignación directa). Con
// `rolRequerido`: su área incluye ese rol técnico (paso de un flujo).
async function responsablePuedeAtender(
  usuarioId: number,
  criterio: { subcategoria?: string; rolRequerido?: string },
): Promise<boolean> {
  const area = await obtenerAreaSoporteUsuario(usuarioId);
  if (!area) return false;
  if (criterio.subcategoria) return area.subcategorias.includes(criterio.subcategoria);
  if (criterio.rolRequerido) return area.rolesIncluidos.includes(criterio.rolRequerido);
  return false;
}

export const aceptarTicket = async (id: number, user: JwtPayload) => {
  const ticket = await prisma.ticket.findFirst({ where: { id, activo: true } });
  if (!ticket) throw Object.assign(new Error("Solicitud no encontrada"), { status: 404 });

  await verificarAccesoAreaTicket(ticket.subcategoria, user);
  if (ESTADOS_FINALES.includes(ticket.estado)) {
    throw Object.assign(new Error(`No se puede aceptar una solicitud ${ticket.estado}`), {
      status: 400,
    });
  }

  // Al aceptarla el área, la solicitud pasa de inmediato a ASIGNADO (asignada al área),
  // aunque todavía no tenga técnico (decisión de Jesse, 2026-12-07).
  const estadoNuevo = ticket.estado === "ABIERTO" ? "ASIGNADO" : ticket.estado;

  const updated = await prisma.ticket.update({
    where: { id },
    data: { aceptadoPorId: user.id, aceptadoEn: new Date(), estado: estadoNuevo as never },
    include: ticketInclude,
  });

  await prisma.historialTicket.create({
    data: {
      ticketId: id,
      estadoAnterior: ticket.estado,
      estadoNuevo: estadoNuevo as never,
      usuarioId: user.id,
      comentario: `Solicitud aceptada por ${user.nombre}`,
    },
  });

  if (estadoNuevo !== ticket.estado) {
    await notif.emitirCambioEstado({
      ticketId: id,
      estadoAnterior: ticket.estado,
      estadoNuevo,
      empleadoRfc: ticket.empleadoRfc,
    });
  }

  return updated;
};

export const reasignarArea = async (id: number, nuevaSubcategoria: string, user: JwtPayload) => {
  const ticket = await prisma.ticket.findFirst({ where: { id, activo: true } });
  if (!ticket) throw Object.assign(new Error("Solicitud no encontrada"), { status: 404 });
  if (nuevaSubcategoria === ticket.subcategoria) {
    throw Object.assign(new Error("El ticket ya pertenece a esa subcategoría"), { status: 400 });
  }
  return cambiarProceso(id, { subcategoria: nuevaSubcategoria, subTipo: null }, user);
};

// Catálogo de procesos activos (con sus pasos) para elegir el correcto en el detalle
// de la solicitud. Lectura para el staff que puede cambiar el proceso.
export const listarProcesosActivos = async () =>
  prisma.procesoDefinicion.findMany({
    where: { activo: true },
    include: { pasos: { orderBy: { orden: "asc" } } },
    orderBy: [{ subcategoria: "asc" }, { subTipo: "asc" }],
  });

/**
 * Cambia el proceso de la solicitud (subcategoría + tipo) cuando el solicitante eligió
 * mal el asunto. El proceso anterior ya no aplica: se retira al técnico, se regeneran los
 * pasos del nuevo proceso y vuelve a ABIERTO (si ya estaba EN_PROGRESO, sigue EN_PROGRESO). Si la nueva subcategoría es de otra área de
 * soporte, además pasa otra vez por triage (aceptación); si es de la misma, conserva la
 * aceptación. Se permite N veces en cualquier etapa activa.
 */
export const cambiarProceso = async (
  id: number,
  body: { subcategoria: string; subTipo?: string | null },
  user: JwtPayload,
) => {
  const ticket = await prisma.ticket.findFirst({ where: { id, activo: true } });
  if (!ticket) throw Object.assign(new Error("Solicitud no encontrada"), { status: 404 });

  const nuevaSubcategoria = (body.subcategoria ?? "").toString().trim();
  const nuevoSubTipo = body.subTipo?.toString().trim() || null;

  if (!SUBCATEGORIAS_VALIDAS.has(nuevaSubcategoria as SubcategoriaTicket)) {
    throw Object.assign(new Error(`Subcategoría inválida: "${nuevaSubcategoria}"`), {
      status: 400,
    });
  }
  if (!SUBCATEGORIAS_ACTIVAS.includes(nuevaSubcategoria as SubcategoriaTicket)) {
    throw Object.assign(new Error("Esa categoría está desactivada por ahora"), { status: 400 });
  }
  const subTiposValidos = SUB_TIPOS_POR_SUBCATEGORIA[nuevaSubcategoria] ?? [];
  if (nuevoSubTipo && !subTiposValidos.some((t) => t.value === nuevoSubTipo)) {
    throw Object.assign(new Error(`Tipo de solicitud inválido para esa subcategoría`), {
      status: 400,
    });
  }
  if (!nuevoSubTipo && SUBCATEGORIAS_SUBTIPO_OBLIGATORIO.includes(nuevaSubcategoria)) {
    throw Object.assign(new Error("Selecciona el tipo de solicitud"), { status: 400 });
  }
  if (nuevaSubcategoria === ticket.subcategoria && nuevoSubTipo === (ticket.subTipo ?? null)) {
    throw Object.assign(new Error("La solicitud ya tiene ese proceso"), { status: 400 });
  }

  // Regla de negocio: se permite N veces y en cualquier etapa activa
  // (ABIERTO / ASIGNADO / EN_PROGRESO). Solo se bloquea en estados finales.
  if (ESTADOS_FINALES.includes(ticket.estado)) {
    throw Object.assign(
      new Error(`No se puede cambiar el proceso de una solicitud ${ticket.estado}`),
      { status: 400 },
    );
  }

  await verificarAccesoAreaTicket(ticket.subcategoria, user);

  const nuevaCategoria = CATEGORIA_POR_SUBCATEGORIA[nuevaSubcategoria];
  if (!nuevaCategoria) {
    throw Object.assign(new Error(`No se pudo derivar la categoría para "${nuevaSubcategoria}"`), {
      status: 400,
    });
  }

  const [areaAnterior, areaNueva] = await Promise.all([
    prisma.areaSoporte.findFirst({
      where: { subcategorias: { array_contains: ticket.subcategoria } },
    }),
    prisma.areaSoporte.findFirst({
      where: { subcategorias: { array_contains: nuevaSubcategoria } },
    }),
  ]);
  if (!areaNueva) {
    throw Object.assign(
      new Error(`Ninguna área de soporte cubre la subcategoría "${nuevaSubcategoria}"`),
      { status: 400 },
    );
  }
  const cambiaDeArea = areaAnterior?.id !== areaNueva.id;
  // Si ya se estaba atendiendo (EN_PROGRESO) sigue EN_PROGRESO aunque cambie de área:
  // no es una solicitud nueva, ya lleva avance (decisión de Jesse, 2026-12-08). La otra
  // área igual debe aceptarla (aceptadoEn se limpia) antes de asignar técnico.
  const estadoTrasCambio =
    ticket.estado === "EN_PROGRESO"
      ? "EN_PROGRESO"
      : !cambiaDeArea && ticket.aceptadoEn
        ? "ASIGNADO"
        : "ABIERTO";

  // Técnicos que estaban atendiendo (asignación directa o paso en curso): se retiran,
  // el área decide de nuevo a quién asignarla.
  const pasosEnCurso = await prisma.pasoTicket.findMany({
    where: { ticketId: id, estado: "EN_PROGRESO", tecnicoId: { not: null } },
    select: { tecnicoId: true },
  });
  const tecnicosRelevados = [
    ...new Set([
      ...(ticket.tecnicoId ? [ticket.tecnicoId] : []),
      ...pasosEnCurso.map((p) => p.tecnicoId!),
    ]),
  ];

  // Los pasos generados por el proceso anterior ya no aplican
  await prisma.pasoTicket.deleteMany({ where: { ticketId: id } });

  await prisma.ticket.update({
    where: { id },
    data: {
      categoria: nuevaCategoria as never,
      subcategoria: nuevaSubcategoria as never,
      subTipo: nuevoSubTipo,
      // Otra área: también debe pasar por triage. Misma área: conserva la aceptación.
      ...(cambiaDeArea ? { aceptadoPorId: null, aceptadoEn: null } : {}),
      // Misma área y ya aceptada: sigue asignada al área (sin técnico). Si no, ABIERTO.
      estado: estadoTrasCambio,
      tecnicoId: null,
      fechaAsignacion: null,
      // El trabajo ya había empezado: se conserva la fecha de inicio
      ...(estadoTrasCambio === "EN_PROGRESO" ? {} : { fechaInicio: null }),
    },
  });

  // Regenerar pasos del flujo según el nuevo proceso (si aplica)
  await generarPasosParaTicket(id, nuevaCategoria, nuevaSubcategoria, nuevoSubTipo);

  const updated = await prisma.ticket.findUniqueOrThrow({ where: { id }, include: ticketInclude });

  const etiqueta = (sub: string, tipo: string | null) => {
    const tipoLabel = tipo
      ? ((SUB_TIPOS_POR_SUBCATEGORIA[sub] ?? []).find((t) => t.value === tipo)?.label ?? tipo)
      : null;
    const subLabel = LABEL_SUBCATEGORIA[sub as keyof typeof LABEL_SUBCATEGORIA] ?? sub;
    return tipoLabel ? `${subLabel} — ${tipoLabel}` : subLabel;
  };
  const textoCambio = cambiaDeArea
    ? `Reasignado de ${areaAnterior?.nombre ?? ticket.subcategoria} a ${areaNueva.nombre}`
    : "Proceso cambiado";

  await prisma.historialTicket.create({
    data: {
      ticketId: id,
      estadoAnterior: ticket.estado,
      estadoNuevo: estadoTrasCambio,
      usuarioId: user.id,
      comentario:
        `${textoCambio} (${etiqueta(ticket.subcategoria, ticket.subTipo ?? null)} → ` +
        `${etiqueta(nuevaSubcategoria, nuevoSubTipo)}) por ${user.nombre}` +
        (tecnicosRelevados.length > 0 ? " — se retiró al técnico asignado" : ""),
    },
  });

  if (tecnicosRelevados.length > 0) {
    await notif.emitirTecnicoRelevado({
      ticketId: id,
      asunto: ticket.asunto,
      tecnicoIds: tecnicosRelevados,
      motivo: cambiaDeArea
        ? `fue reasignada al área ${areaNueva.nombre} por ${user.nombre}`
        : `cambió de proceso por ${user.nombre}`,
    });
  }

  if (cambiaDeArea) {
    await notif.emitirTicketReasignado({
      ticketId: id,
      asunto: ticket.asunto,
      empleadoRfc: ticket.empleadoRfc,
      areaAnteriorNombre: areaAnterior?.nombre ?? ticket.subcategoria,
      areaNuevaNombre: areaNueva.nombre,
      reasignadoPorNombre: user.nombre,
    });
  }

  return updated;
};

/**
 * Reabre una solicitud RESUELTA por error. Solo ADMIN. Vuelve al último estado que tenía
 * antes de resolverse (según el historial); si no se puede saber, a EN_PROGRESO.
 * Los pasos que se cerraron como OMITIDO al resolver se reabren; si se resolvió al
 * completar el último paso, ese paso vuelve a EN_PROGRESO para que el técnico lo cierre.
 */
export const reabrirTicket = async (id: number, body: { motivo?: string }, user: JwtPayload) => {
  if (user.rol !== "ADMIN") {
    throw Object.assign(new Error("Solo un Administrador puede reabrir una solicitud"), {
      status: 403,
    });
  }
  const motivo = body.motivo?.toString().trim() ?? "";
  if (motivo.length < 5) {
    throw Object.assign(new Error("Indica el motivo de la reapertura"), { status: 400 });
  }

  const ticket = await prisma.ticket.findFirst({ where: { id, activo: true } });
  if (!ticket) throw Object.assign(new Error("Solicitud no encontrada"), { status: 404 });
  if (ticket.estado !== "RESUELTO") {
    throw Object.assign(new Error("Solo se pueden reabrir solicitudes resueltas"), {
      status: 400,
    });
  }

  const ultimaResolucion = await prisma.historialTicket.findFirst({
    where: { ticketId: id, estadoNuevo: "RESUELTO" },
    orderBy: { id: "desc" },
  });
  const anterior = ultimaResolucion?.estadoAnterior;
  const estadoRestaurado =
    anterior && !ESTADOS_FINALES.includes(anterior) ? anterior : "EN_PROGRESO";

  // Pasos: reabrir los OMITIDO (en curso si ya tenían técnico); si no había omitidos y
  // todos quedaron completados, reabrir el último completado.
  const pasos = await prisma.pasoTicket.findMany({ where: { ticketId: id } });
  const omitidos = pasos.filter((p) => p.estado === PASO_OMITIDO);
  if (omitidos.length > 0) {
    for (const p of omitidos) {
      await prisma.pasoTicket.update({
        where: { id: p.id },
        data: { estado: p.tecnicoId ? "EN_PROGRESO" : "PENDIENTE", notas: null },
      });
    }
  } else if (pasos.length > 0) {
    const ultimo = [...pasos]
      .filter((p) => p.estado === "COMPLETADO")
      .sort((a, b) => b.orden - a.orden)[0];
    if (ultimo) {
      await prisma.pasoTicket.update({
        where: { id: ultimo.id },
        data: { estado: "EN_PROGRESO", completadoAt: null },
      });
    }
  }

  // ABIERTO no lleva técnico: si al resolver directo se puso a quien resolvió, se quita.
  const sinTecnico =
    estadoRestaurado === "ABIERTO" ? { tecnicoId: null, fechaAsignacion: null } : {};

  const updated = await prisma.ticket.update({
    where: { id },
    data: { estado: estadoRestaurado as never, fechaResolucion: null, ...sinTecnico },
    include: ticketInclude,
  });

  await prisma.historialTicket.create({
    data: {
      ticketId: id,
      estadoAnterior: "RESUELTO",
      estadoNuevo: estadoRestaurado as never,
      usuarioId: user.id,
      comentario: `Reabierta por ${user.nombre}: ${motivo}`,
    },
  });

  await notif.emitirCambioEstado({
    ticketId: id,
    estadoAnterior: "RESUELTO",
    estadoNuevo: estadoRestaurado,
    empleadoRfc: ticket.empleadoRfc,
    tecnicoId: updated.tecnicoId ?? undefined,
  });

  return updated;
};

export const asignarTicket = async (id: number, tecnicoId: number, user: JwtPayload) => {
  const ticket = await prisma.ticket.findFirst({ where: { id, activo: true } });
  if (!ticket) throw Object.assign(new Error("Solicitud no encontrada"), { status: 404 });

  // Guard de alcance: un RESPONSABLE_* solo asigna tickets de su área (antes solo se
  // validaba que el técnico fuera de su área, no que el ticket lo fuera).
  await verificarAccesoAreaTicket(ticket.subcategoria, user);

  if (ESTADOS_FINALES.includes(ticket.estado)) {
    throw Object.assign(new Error(`No se puede asignar una solicitud ${ticket.estado}`), {
      status: 400,
    });
  }

  // Guard: el área receptora debe aceptar el ticket antes de poder asignar técnico
  if (!ticket.aceptadoEn) {
    throw Object.assign(new Error("Debe aceptar el ticket antes de asignar técnico"), {
      status: 400,
    });
  }

  // Guard: tickets con flujo de pasos no se asignan manualmente (D-12)
  const pasosExistentes = await prisma.pasoTicket.findMany({ where: { ticketId: id } });
  if (pasosExistentes.length > 0) {
    throw Object.assign(
      new Error("Este ticket usa flujo de pasos. Asignar técnico desde el panel de pasos."),
      { status: 400 },
    );
  }

  const tecnico = await prisma.usuario.findFirst({
    where: { id: tecnicoId, activo: true },
  });
  if (!tecnico) throw Object.assign(new Error("Técnico no encontrado"), { status: 404 });

  // Reasignación de técnico: se permite N veces mientras la solicitud siga activa.
  const tecnicoAnteriorId = ticket.tecnicoId;
  if (tecnicoAnteriorId === tecnicoId) {
    throw Object.assign(new Error("La solicitud ya está asignada a ese técnico"), {
      status: 400,
    });
  }

  // Admin como asignado: sirve para cualquier categoría, pero solo lo asigna
  // Admin / Mesa de Ayuda (un responsable no puede mandarle trabajo a un admin).
  const asignadoEsAdmin = tecnico.rol === "ADMIN";
  if (asignadoEsAdmin && !alcanceGlobal(user, "solicitudes.asignar")) {
    throw Object.assign(new Error("Solo Admin o Mesa de Ayuda pueden asignar a un administrador"), {
      status: 403,
    });
  }
  // El responsable de área también puede atender (él mismo u otro responsable de su
  // área). Admin / Mesa pueden dársela a un responsable de cualquier área.
  const asignadoEsResponsable = esResponsable(tecnico.rol);
  if (asignadoEsResponsable) {
    const cubre = await responsablePuedeAtender(tecnico.id, { subcategoria: ticket.subcategoria });
    if (!cubre && !alcanceGlobal(user, "solicitudes.asignar")) {
      throw Object.assign(new Error("Ese responsable no pertenece al área de esta solicitud"), {
        status: 403,
      });
    }
  }
  if (
    !asignadoEsAdmin &&
    !asignadoEsResponsable &&
    !esTecnico(tecnico.rol) &&
    !esGestor(tecnico.rol)
  ) {
    throw Object.assign(new Error("El usuario seleccionado no es técnico ni gestor"), {
      status: 400,
    });
  }

  // Validar que el rol del técnico corresponde a la categoría del ticket.
  // Excepción (regla de negocio): Admin / Mesa de Ayuda no pertenecen a un área de
  // soporte y pueden dársela a un técnico de CUALQUIER área (casos aislados).
  const rolesPermitidos = CATEGORIA_ROL_MAP[ticket.categoria] ?? [];
  if (
    !asignadoEsAdmin &&
    !asignadoEsResponsable &&
    !alcanceGlobal(user, "solicitudes.asignar") &&
    rolesPermitidos.length > 0 &&
    !rolesPermitidos.includes(tecnico.rol)
  ) {
    throw Object.assign(
      new Error(
        `El usuario seleccionado no tiene el rol adecuado para solicitudes de ${ticket.categoria}. ` +
          `Se requiere: ${rolesPermitidos.join(", ")}`,
      ),
      { status: 400 },
    );
  }

  // Guard: si el usuario es RESPONSABLE_*, verificar que el técnico pertenece a su área
  if (
    esResponsable(user.rol) &&
    !asignadoEsResponsable &&
    !alcanceGlobal(user, "solicitudes.asignar")
  ) {
    const areaSoporte = await obtenerAreaSoporteUsuario(user.id);
    if (!areaSoporte) {
      throw Object.assign(new Error("Responsable sin área asignada"), { status: 403 });
    }
    if (!areaSoporte.rolesIncluidos.includes(tecnico.rol)) {
      throw Object.assign(new Error("El técnico no pertenece al área de soporte del responsable"), {
        status: 403,
      });
    }
  }

  // Si ya estaba EN_PROGRESO se conserva (el trabajo continúa con otro técnico).
  const estadoNuevo = ticket.estado === "EN_PROGRESO" ? "EN_PROGRESO" : "ASIGNADO";
  const tecnicoAnterior = tecnicoAnteriorId
    ? await prisma.usuario.findUnique({
        where: { id: tecnicoAnteriorId },
        select: { nombre: true, apellidos: true },
      })
    : null;

  const updated = await prisma.ticket.update({
    where: { id },
    data: { tecnicoId, estado: estadoNuevo, fechaAsignacion: new Date() },
    include: ticketInclude,
  });

  await prisma.historialTicket.create({
    data: {
      ticketId: id,
      estadoAnterior: ticket.estado,
      estadoNuevo,
      usuarioId: user.id,
      comentario: tecnicoAnterior
        ? `Técnico reasignado de ${tecnicoAnterior.nombre} ${tecnicoAnterior.apellidos} a ${tecnico.nombre} ${tecnico.apellidos} por ${user.nombre}`
        : `Asignado a ${tecnico.nombre} ${tecnico.apellidos}`,
    },
  });

  if (tecnicoAnteriorId) {
    await notif.emitirTecnicoRelevado({
      ticketId: id,
      asunto: ticket.asunto,
      tecnicoIds: [tecnicoAnteriorId],
      motivo: `fue reasignada a ${tecnico.nombre} ${tecnico.apellidos} por ${user.nombre}`,
    });
  }

  // Obtener datos del empleado para el mensaje WA al técnico
  const empleado = await prisma.empleado.findUnique({
    where: { rfc: ticket.empleadoRfc },
    select: { nombreCompleto: true },
  });

  await notif.emitirTicketAsignado({
    ticketId: id,
    folio: ticket.folio,
    asunto: ticket.asunto,
    prioridad: ticket.prioridad,
    tecnicoId,
    tecnicoNombre: `${tecnico.nombre} ${tecnico.apellidos}`,
    adminNombre: user.nombre,
    empleadoRfc: ticket.empleadoRfc,
    empleadoNombre: empleado?.nombreCompleto ?? ticket.empleadoRfc,
    areaLabel: updated.area?.label ?? "",
  });

  return updated;
};

export const cambiarEstado = async (
  id: number,
  body: { estado: string; comentario?: string },
  user: JwtPayload,
) => {
  const ticket = await prisma.ticket.findFirst({ where: { id, activo: true } });
  if (!ticket) throw Object.assign(new Error("Solicitud no encontrada"), { status: 404 });

  // ── Guards de propiedad / alcance (IDOR) ─────────────────────────────────
  // Permiso extra "Cancelar cualquier solicitud" (staff): cancela sin restricción de área.
  const cancelaGlobal =
    body.estado === "CANCELADO" && user.rol !== "EMPLEADO" && tiene(user, "solicitudes.cancelar");
  if (cancelaGlobal) {
    // sin restricción de alcance para cancelar
  } else if (user.rol === "EMPLEADO") {
    // El empleado solo puede cancelar SU solicitud mientras sigue ABIERTA (mismo
    // criterio que muestra la UI); cualquier otra transición es del staff.
    if (ticket.empleadoRfc !== user.rfc) {
      throw Object.assign(new Error("Sin acceso a esta solicitud"), { status: 403 });
    }
    if (body.estado !== "CANCELADO" || ticket.estado !== "ABIERTO") {
      throw Object.assign(
        new Error("Solo puedes cancelar tu solicitud mientras está en estado ABIERTO"),
        { status: 403 },
      );
    }
  } else if (esTecnico(user.rol)) {
    // El técnico solo opera solicitudes asignadas a él (no las de otros técnicos
    // ni las de su área sin asignar).
    if (ticket.tecnicoId !== user.id) {
      throw Object.assign(new Error("Solo el técnico asignado puede cambiar el estado"), {
        status: 403,
      });
    }
  } else if (esGestor(user.rol)) {
    if (ticket.categoria !== "RECURSOS_MATERIALES") {
      throw Object.assign(new Error("Solicitud fuera del alcance de Recursos Materiales"), {
        status: 403,
      });
    }
    const subcats = subcategoriasGestor(user.rol);
    if (subcats && !subcats.includes(ticket.subcategoria)) {
      throw Object.assign(
        new Error("Solicitud fuera del alcance de tu área de Recursos Materiales"),
        { status: 403 },
      );
    }
  } else {
    // ADMIN / MESA_AYUDA sin restricción; RESPONSABLE_* solo su área (por subcategoría).
    // Cualquier otro rol → 403 dentro de verificarAccesoAreaTicket. El permiso extra de
    // asignar NO abre cambiar estado/resolver en otras áreas (solo cancelar, arriba).
    await verificarAccesoAreaTicket(ticket.subcategoria, user, false);
  }

  const permitidos = TRANSICIONES[ticket.estado] ?? [];
  if (!permitidos.includes(body.estado)) {
    throw Object.assign(new Error(`Transición no permitida: ${ticket.estado} → ${body.estado}`), {
      status: 400,
    });
  }

  const puedeResolverDirecto = esStaffGlobal(user.rol) || esResponsable(user.rol);

  // Aceptar la deja ASIGNADO sin técnico: para iniciar la atención hace falta uno.
  if (body.estado === "EN_PROGRESO" && !ticket.tecnicoId) {
    throw Object.assign(new Error("Asigna un técnico antes de iniciar la atención"), {
      status: 400,
    });
  }

  // Guard: resolver saltando EN_PROGRESO (sin pasar por técnico) es solo para
  // Mesa de Ayuda / Responsables — los técnicos siguen el flujo normal.
  if (body.estado === "RESUELTO" && ticket.estado !== "EN_PROGRESO" && !puedeResolverDirecto) {
    throw Object.assign(
      new Error(
        "Solo Mesa de Ayuda o el Responsable del área pueden resolver sin pasar por técnico",
      ),
      { status: 403 },
    );
  }

  // ── Solicitudes con flujo de pasos (ProcesoDefinicion) ────────────────────
  // ASIGNADO / EN_PROGRESO los fija asignarPaso (con técnico real). Moverlos a mano
  // dejaba el ticket "Asignado"/"En progreso" sin técnico y con pasos PENDIENTE, y
  // después RESUELTO tronaba por "pasos pendientes" (bug reportado con SISTEMAS).
  const pasosAbiertos = await prisma.pasoTicket.findMany({
    where: { ticketId: id, estado: { notIn: PASO_CERRADO } },
  });
  const tieneFlujoPasos = (await prisma.pasoTicket.count({ where: { ticketId: id } })) > 0;

  if (tieneFlujoPasos && (body.estado === "ASIGNADO" || body.estado === "EN_PROGRESO")) {
    throw Object.assign(
      new Error(
        "Esta solicitud usa flujo de pasos: asigna técnico desde el panel «Flujo de atención».",
      ),
      { status: 400 },
    );
  }

  // Guard: no resolver ticket con pasos pendientes (D-10) — salvo resolución directa
  // de Mesa de Ayuda / Responsable (feedback staff 2026-08-12), que cierra los pasos
  // abiertos como OMITIDO para dejar rastro de que no los completó un técnico.
  if (body.estado === "RESUELTO" && pasosAbiertos.length > 0 && !puedeResolverDirecto) {
    throw Object.assign(
      new Error("El ticket tiene pasos pendientes. Completa todos los pasos para resolver."),
      { status: 400 },
    );
  }
  if ((body.estado === "RESUELTO" || body.estado === "CANCELADO") && pasosAbiertos.length > 0) {
    await prisma.pasoTicket.updateMany({
      where: { ticketId: id, estado: { notIn: PASO_CERRADO } },
      data: {
        estado: PASO_OMITIDO,
        notas: `Solicitud ${body.estado === "RESUELTO" ? "resuelta" : "cancelada"} por ${user.nombre} antes de completar el paso`,
      },
    });
  }

  const fechas: Record<string, Date> = {};
  if (body.estado === "EN_PROGRESO") fechas.fechaInicio = new Date();
  if (body.estado === "RESUELTO") fechas.fechaResolucion = new Date();

  // Resolución directa sin técnico (Admin / Mesa de Ayuda / Responsable): quien la
  // resuelve queda como técnico, para que cuente en métricas como cualquier técnico.
  const resolvidoPor =
    body.estado === "RESUELTO" && !ticket.tecnicoId && user.rol !== "EMPLEADO"
      ? { tecnicoId: user.id, fechaAsignacion: ticket.fechaAsignacion ?? new Date() }
      : {};

  const updated = await prisma.ticket.update({
    where: { id },
    data: { estado: body.estado as never, ...fechas, ...resolvidoPor },
    include: ticketInclude,
  });

  await prisma.historialTicket.create({
    data: {
      ticketId: id,
      estadoAnterior: ticket.estado,
      estadoNuevo: body.estado as never,
      usuarioId: user.rol !== "EMPLEADO" ? user.id : undefined,
      empleadoRfc: user.rol === "EMPLEADO" ? user.rfc : undefined,
      comentario: body.comentario,
    },
  });

  await notif.emitirCambioEstado({
    ticketId: id,
    estadoAnterior: ticket.estado,
    estadoNuevo: body.estado,
    empleadoRfc: ticket.empleadoRfc,
    tecnicoId: ticket.tecnicoId ?? undefined,
  });

  return ocultarInternos(updated, user);
};

export const agregarComentario = async (
  ticketId: number,
  // multipart (con adjuntos) manda esInterno como texto; JSON como booleano
  body: { texto?: string; esInterno?: boolean | string },
  user: JwtPayload,
  archivos: Express.Multer.File[] = [],
) => {
  const ticket = await prisma.ticket.findFirst({ where: { id: ticketId, activo: true } });
  if (!ticket) throw Object.assign(new Error("Solicitud no encontrada"), { status: 404 });

  // Mismo alcance que la lectura: no se comenta en solicitudes que el rol no puede ver.
  await verificarLecturaTicket(ticketId, user);

  // El texto es opcional solo si el comentario lleva adjuntos
  const texto = typeof body.texto === "string" ? body.texto.trim() : "";
  if (!texto && archivos.length === 0) {
    throw Object.assign(new Error("El comentario no puede estar vacío"), { status: 400 });
  }
  await validarFirmas(archivos);

  return prisma.$transaction(async (tx) => {
    const comentario = await tx.comentario.create({
      data: {
        ticketId,
        texto,
        // Los comentarios internos son solo para staff: un empleado nunca los crea
        esInterno:
          user.rol !== "EMPLEADO" && (body.esInterno === true || body.esInterno === "true"),
        ...(user.rol === "EMPLEADO" ? { empleadoRfc: user.rfc ?? null } : { usuarioId: user.id }),
      },
    });
    if (archivos.length > 0) {
      await tx.adjunto.createMany({
        data: datosAdjuntos(ticketId, comentario.id, archivos, user),
      });
    }
    return tx.comentario.findUniqueOrThrow({
      where: { id: comentario.id },
      include: {
        ...comentarioAutorInclude,
        adjuntos: { orderBy: { id: "asc" }, select: adjuntoSelect },
      },
    });
  });
};

export const eliminarTicket = async (id: number, user: JwtPayload) => {
  const ticket = await prisma.ticket.findFirst({ where: { id, activo: true } });
  if (!ticket) throw Object.assign(new Error("Solicitud no encontrada"), { status: 404 });

  if (user.rol === "EMPLEADO" && ticket.empleadoRfc !== user.rfc) {
    throw Object.assign(new Error("Sin permisos"), { status: 403 });
  }

  await prisma.ticket.update({ where: { id }, data: { activo: false } });
  return { ok: true };
};

export const completarPaso = async (
  ticketId: number,
  pasoId: number,
  body: { notas?: string; cantidadUnidades?: number },
  user: JwtPayload,
) => {
  const paso = await prisma.pasoTicket.findFirst({
    where: { id: pasoId, ticketId },
  });
  if (!paso) throw Object.assign(new Error("Paso no encontrado"), { status: 404 });
  const ticketActual = await prisma.ticket.findFirst({
    where: { id: ticketId, activo: true },
    select: { estado: true },
  });
  if (!ticketActual) throw Object.assign(new Error("Solicitud no encontrada"), { status: 404 });
  if (ESTADOS_FINALES.includes(ticketActual.estado)) {
    throw Object.assign(
      new Error(`No se puede completar un paso de una solicitud ${ticketActual.estado}`),
      { status: 400 },
    );
  }
  if (paso.estado === "COMPLETADO") {
    throw Object.assign(new Error("El paso ya fue completado"), { status: 400 });
  }
  // Solo pasos ya asignados (EN_PROGRESO) — antes un paso PENDIENTE sin técnico
  // podía completarlo cualquier usuario con el rol, saltándose la asignación y el orden.
  if (paso.estado !== "EN_PROGRESO" || paso.tecnicoId === null) {
    throw Object.assign(new Error("El paso aún no ha sido asignado a un técnico"), {
      status: 400,
    });
  }
  // Validar identidad del técnico, no solo el rol (D-09). Excepción: permiso extra
  // "Completar pasos de otros técnicos".
  const completaCualquiera = tiene(user, "pasos.completar_cualquiera");
  if (paso.tecnicoId !== user.id && !completaCualquiera) {
    throw Object.assign(new Error("Solo el técnico asignado puede completar este paso"), {
      status: 403,
    });
  }
  // Un ADMIN asignado al paso lo completa aunque no tenga el rol técnico requerido.
  // Igual un responsable de área asignado al paso (él lo atendió).
  if (
    paso.rolRequerido !== user.rol &&
    user.rol !== "ADMIN" &&
    !esResponsable(user.rol) &&
    !completaCualquiera
  ) {
    throw Object.assign(new Error("No tienes el rol requerido para completar este paso"), {
      status: 403,
    });
  }

  await prisma.pasoTicket.update({
    where: { id: pasoId },
    data: {
      estado: "COMPLETADO",
      completadoAt: new Date(),
      notas: body.notas ?? null,
      cantidadUnidades: body.cantidadUnidades ?? null,
    },
  });

  // Verificar si hay más pasos pendientes (D-08: buscar por orden > actual, no por orden exacto)
  const siguientePaso = await prisma.pasoTicket.findFirst({
    where: { ticketId, orden: { gt: paso.orden }, estado: { not: "COMPLETADO" } },
    orderBy: { orden: "asc" },
  });

  if (!siguientePaso) {
    // Todos los pasos completados → resolver ticket
    // Leer estado real antes de actualizar (D-13)
    const ticketPreResolve = await prisma.ticket.findUnique({
      where: { id: ticketId },
      select: { estado: true },
    });
    const estadoAnteriorReal = ticketPreResolve?.estado ?? "EN_PROGRESO";

    const ticket = await prisma.ticket.update({
      where: { id: ticketId },
      data: { estado: "RESUELTO", fechaResolucion: new Date() },
      include: ticketInclude,
    });
    await prisma.historialTicket.create({
      data: {
        ticketId,
        estadoAnterior: estadoAnteriorReal,
        estadoNuevo: "RESUELTO",
        usuarioId: user.id,
        comentario: "Todos los pasos completados",
      },
    });
    await notif.emitirCambioEstado({
      ticketId,
      estadoAnterior: estadoAnteriorReal,
      estadoNuevo: "RESUELTO",
      empleadoRfc: ticket.empleadoRfc,
      tecnicoId: ticket.tecnicoId ?? undefined,
    });
    return ticket;
  } else {
    // Hay siguiente paso → notificar a admins y mesa de ayuda para asignar
    const ticket = await prisma.ticket.findUnique({
      where: { id: ticketId },
      include: ticketInclude,
    });
    await notif.emitirPasoListo({
      ticketId,
      pasoOrden: siguientePaso.orden,
      pasoNombre: siguientePaso.nombre ?? `Paso ${siguientePaso.orden}`,
      rolRequerido: siguientePaso.rolRequerido,
      asunto: ticket!.asunto,
      empleadoRfc: ticket!.empleadoRfc,
    });
    return ticket;
  }
};

export const asignarPaso = async (
  ticketId: number,
  pasoId: number,
  tecnicoId: number,
  user: JwtPayload,
) => {
  const paso = await prisma.pasoTicket.findFirst({ where: { id: pasoId, ticketId } });
  if (!paso) throw Object.assign(new Error("Paso no encontrado"), { status: 404 });

  const ticketPrevio = await prisma.ticket.findFirst({
    where: { id: ticketId, activo: true },
    select: { aceptadoEn: true, estado: true, subcategoria: true },
  });
  if (!ticketPrevio) throw Object.assign(new Error("Solicitud no encontrada"), { status: 404 });

  // Guard de área: ADMIN/MESA sin restricción. Un RESPONSABLE_* solo asigna pasos
  // que requieren un rol de SU área (rolesIncluidos) — así en flujos multi-área
  // (p. ej. EQUIPOS_DISPOSITIVOS: TI → Redes) cada responsable asigna a su gente.
  if (!alcanceGlobal(user, "pasos.asignar")) {
    if (!esResponsable(user.rol)) {
      throw Object.assign(new Error("Sin permisos para esta acción"), { status: 403 });
    }
    const areaSoporte = await obtenerAreaSoporteUsuario(user.id);
    if (!areaSoporte) {
      throw Object.assign(new Error("Responsable sin área asignada"), { status: 403 });
    }
    if (!areaSoporte.rolesIncluidos.includes(paso.rolRequerido)) {
      throw Object.assign(
        new Error("Este paso corresponde a otra área de soporte; lo asigna su responsable"),
        { status: 403 },
      );
    }
  }

  if (ESTADOS_FINALES.includes(ticketPrevio.estado)) {
    throw Object.assign(
      new Error(`No se puede asignar un paso de una solicitud ${ticketPrevio.estado}`),
      { status: 400 },
    );
  }

  // Guard: el área receptora debe aceptar el ticket antes de asignar el primer paso
  if (!ticketPrevio.aceptadoEn) {
    throw Object.assign(new Error("Debe aceptar el ticket antes de asignar técnico"), {
      status: 400,
    });
  }

  // Paso PENDIENTE sin técnico → asignación normal. Paso EN_PROGRESO con técnico →
  // reasignación (regla de negocio: se puede delegar a otro técnico N veces).
  const esReasignacion = paso.estado === "EN_PROGRESO" && paso.tecnicoId !== null;
  const esAsignacionNueva = paso.estado === "PENDIENTE" && paso.tecnicoId === null;
  if (!esReasignacion && !esAsignacionNueva) {
    throw Object.assign(new Error("El paso ya fue cerrado"), { status: 400 });
  }
  if (paso.tecnicoId === tecnicoId) {
    throw Object.assign(new Error("El paso ya está asignado a ese técnico"), { status: 400 });
  }

  // Guard de orden: los flujos son DIRECTO (1 paso) o SECUENCIAL. Asignar un paso
  // posterior con uno anterior abierto hacía que completarPaso resolviera el ticket
  // con pasos previos sin atender (busca solo pasos con orden mayor).
  if (esAsignacionNueva) {
    const anteriorAbierto = await prisma.pasoTicket.findFirst({
      where: { ticketId, orden: { lt: paso.orden }, estado: { notIn: PASO_CERRADO } },
    });
    if (anteriorAbierto) {
      throw Object.assign(new Error(`Primero debe completarse el paso ${anteriorAbierto.orden}`), {
        status: 400,
      });
    }
  }

  const tecnico = await prisma.usuario.findFirst({ where: { id: tecnicoId, activo: true } });
  if (!tecnico) throw Object.assign(new Error("Técnico no encontrado"), { status: 404 });
  // Admin como asignado: lo permite solo Admin / Mesa de Ayuda (no los responsables).
  if (tecnico.rol === "ADMIN") {
    if (!alcanceGlobal(user, "pasos.asignar")) {
      throw Object.assign(
        new Error("Solo Admin o Mesa de Ayuda pueden asignar a un administrador"),
        { status: 403 },
      );
    }
  } else if (esResponsable(tecnico.rol)) {
    // Responsable de área atendiendo el paso: su área debe incluir el rol del paso
    // (Admin / Mesa pueden dárselo a cualquier responsable).
    const cubre = await responsablePuedeAtender(tecnico.id, { rolRequerido: paso.rolRequerido });
    if (!cubre && !alcanceGlobal(user, "pasos.asignar")) {
      throw Object.assign(new Error("Ese responsable no pertenece al área de este paso"), {
        status: 403,
      });
    }
  } else if (alcanceGlobal(user, "pasos.asignar")) {
    // Admin / Mesa de Ayuda: técnico de cualquier área (casos aislados).
    if (!esTecnico(tecnico.rol) && !esGestor(tecnico.rol)) {
      throw Object.assign(new Error("El usuario seleccionado no es técnico ni gestor"), {
        status: 400,
      });
    }
  } else if (tecnico.rol !== paso.rolRequerido) {
    throw Object.assign(new Error(`Este paso requiere un ${paso.rolRequerido}`), { status: 400 });
  }

  const estadoAnteriorTicket = ticketPrevio.estado;
  const tecnicoAnterior = esReasignacion
    ? await prisma.usuario.findUnique({
        where: { id: paso.tecnicoId! },
        select: { id: true, nombre: true, apellidos: true },
      })
    : null;

  await prisma.pasoTicket.update({
    where: { id: pasoId },
    data: { tecnicoId, estado: "EN_PROGRESO" },
  });

  // Actualizar tecnicoId del ticket al técnico del paso activo. En reasignación se
  // conserva fechaInicio (el trabajo ya había empezado).
  const ticket = await prisma.ticket.update({
    where: { id: ticketId },
    data: {
      tecnicoId,
      estado: "EN_PROGRESO",
      ...(esReasignacion ? {} : { fechaInicio: new Date() }),
    },
    include: ticketInclude,
  });

  const nombrePaso = `Paso ${paso.orden} — ${paso.nombre ?? `Paso ${paso.orden}`}`;
  // Audit trail — NOT-02: registrar asignación de técnico a paso en historialTicket
  await prisma.historialTicket.create({
    data: {
      ticketId,
      estadoAnterior: estadoAnteriorTicket as never,
      estadoNuevo: "EN_PROGRESO",
      usuarioId: user.id,
      comentario: tecnicoAnterior
        ? `${nombrePaso}: técnico reasignado de ${tecnicoAnterior.nombre} ${tecnicoAnterior.apellidos} a ${tecnico.nombre} ${tecnico.apellidos} por ${user.nombre}`
        : `${nombrePaso}: asignado a ${tecnico.nombre} ${tecnico.apellidos}`,
    },
  });

  if (tecnicoAnterior) {
    await notif.emitirTecnicoRelevado({
      ticketId,
      asunto: ticket.asunto,
      tecnicoIds: [tecnicoAnterior.id],
      motivo: `${nombrePaso} fue reasignado a ${tecnico.nombre} ${tecnico.apellidos} por ${user.nombre}`,
    });
  }

  // Notificar al técnico que tiene un nuevo paso asignado
  await notif.emitirPasoAsignado({
    ticketId,
    pasoId,
    pasoOrden: paso.orden,
    pasoNombre: paso.nombre ?? `Paso ${paso.orden}`,
    tecnicoId,
    tecnicoNombre: `${tecnico.nombre} ${tecnico.apellidos}`,
    asunto: ticket.asunto,
    empleadoRfc: ticket.empleadoRfc,
  });

  // Si el ticket acaba de pasar a EN_PROGRESO, notificar al empleado
  if (estadoAnteriorTicket !== "EN_PROGRESO") {
    await notif.emitirCambioEstado({
      ticketId,
      estadoAnterior: estadoAnteriorTicket,
      estadoNuevo: "EN_PROGRESO",
      empleadoRfc: ticket.empleadoRfc,
      tecnicoId,
    });
  }

  return ticket;
};

export const obtenerMisPasos = async (user: JwtPayload) => {
  return prisma.pasoTicket.findMany({
    where: { tecnicoId: user.id, estado: "EN_PROGRESO" },
    include: {
      ticket: {
        include: {
          area: { select: { id: true, label: true, piso: true } },
          empleado: { select: { rfc: true, nombreCompleto: true } },
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });
};

export const obtenerSolicitante = async (rfc: string) =>
  prisma.empleado.findFirst({
    where: { rfc, activo: true },
    select: {
      rfc: true,
      nombreCompleto: true,
      extension: true,
      puesto: true,
      adscripcion: true,
      departamento: true,
      areaId: true,
      piso: true,
      esHonorarios: true,
    },
  });

// ── Observadores ────────────────────────────────────────────────────────────
// Admin / Mesa de Ayuda agregan por RFC a otro empleado para que siga la solicitud:
// ve el detalle y el flujo y comenta, pero no cancela ni opera (eso exige ser el
// solicitante o staff). El alcance de lectura lo da alcanceLecturaTickets.

const observadorSelect = {
  empleadoRfc: true,
  createdAt: true,
  empleado: { select: { nombreCompleto: true, area: { select: { label: true } } } },
  agregadoPor: { select: { nombre: true, apellidos: true } },
};

function soloStaffGlobal(user: JwtPayload) {
  if (!esStaffGlobal(user.rol)) {
    throw Object.assign(new Error("Solo Admin o Mesa de Ayuda manejan observadores"), {
      status: 403,
    });
  }
}

export const listarObservadores = (ticketId: number) =>
  prisma.ticketObservador.findMany({
    where: { ticketId },
    orderBy: { createdAt: "asc" },
    select: observadorSelect,
  });

export const agregarObservador = async (ticketId: number, rfcParam: string, user: JwtPayload) => {
  soloStaffGlobal(user);
  const rfc = (rfcParam ?? "").toString().trim().toUpperCase();
  if (!/^[A-ZÑ&]{3,4}\d{6}[A-Z\d]{3}$/.test(rfc)) {
    throw Object.assign(new Error("RFC inválido"), { status: 400 });
  }
  const ticket = await prisma.ticket.findFirst({ where: { id: ticketId, activo: true } });
  if (!ticket) throw Object.assign(new Error("Solicitud no encontrada"), { status: 404 });
  if (ticket.empleadoRfc === rfc) {
    throw Object.assign(new Error("Ese empleado es el solicitante"), { status: 400 });
  }
  const empleado = await prisma.empleado.findFirst({
    where: { rfc, activo: true },
    select: { rfc: true, nombreCompleto: true },
  });
  if (!empleado) {
    throw Object.assign(new Error("No existe un empleado activo con ese RFC"), { status: 404 });
  }
  const ya = await prisma.ticketObservador.findUnique({
    where: { ticketId_empleadoRfc: { ticketId, empleadoRfc: rfc } },
  });
  if (ya) throw Object.assign(new Error("Ya es observador de esta solicitud"), { status: 409 });

  await prisma.ticketObservador.create({
    data: { ticketId, empleadoRfc: rfc, agregadoPorId: user.id },
  });
  await prisma.historialTicket.create({
    data: {
      ticketId,
      estadoAnterior: ticket.estado,
      estadoNuevo: ticket.estado,
      usuarioId: user.id,
      comentario: `${empleado.nombreCompleto} agregado como observador por ${user.nombre}`,
    },
  });
  await notif.emitirObservadorAgregado({
    ticketId,
    empleadoRfc: rfc,
    agregadoPorNombre: user.nombre,
  });
  return listarObservadores(ticketId);
};

export const quitarObservador = async (ticketId: number, rfcParam: string, user: JwtPayload) => {
  soloStaffGlobal(user);
  const rfc = (rfcParam ?? "").toString().trim().toUpperCase();
  const obs = await prisma.ticketObservador.findUnique({
    where: { ticketId_empleadoRfc: { ticketId, empleadoRfc: rfc } },
    include: { empleado: { select: { nombreCompleto: true } }, ticket: true },
  });
  if (!obs) throw Object.assign(new Error("No es observador de esta solicitud"), { status: 404 });
  await prisma.ticketObservador.delete({ where: { id: obs.id } });
  await prisma.historialTicket.create({
    data: {
      ticketId,
      estadoAnterior: obs.ticket.estado,
      estadoNuevo: obs.ticket.estado,
      usuarioId: user.id,
      comentario: `${obs.empleado.nombreCompleto} ya no es observador (quitado por ${user.nombre})`,
    },
  });
  return listarObservadores(ticketId);
};
