import { z } from "zod";

// ============================================================
// ENUMS
// ============================================================

export const RolSchema = z.enum([
  "ADMIN",
  "MESA_AYUDA",
  "EMPLEADO",
  // Área TI
  "RESPONSABLE_TI",
  "TECNICO_TI",
  // Área Sistemas
  "RESPONSABLE_SISTEMAS",
  "TECNICO_SISTEMAS",
  // Área Redes
  "RESPONSABLE_REDES",
  "TECNICO_REDES",
  // Área Mantenimiento
  "RESPONSABLE_MANTENIMIENTO",
  "TECNICO_ELECTRICISTA",
  "TECNICO_PLOMERO",
  "TECNICO_MOVILIDAD",
  // Área Recursos Materiales
  "RESPONSABLE_RECURSOS_MATERIALES",
  "GESTOR_RECURSOS_MATERIALES",
  "GESTOR_SALAS_JUNTA",
  "GESTOR_RECURSOS",
  "GESTOR_INVENTARIO",
]);

export const CategoriaTicketSchema = z.enum(["TECNOLOGIAS", "SERVICIOS", "RECURSOS_MATERIALES"]);

export const SubcategoriaTicketSchema = z.enum([
  // Tecnologías
  "SISTEMAS_INSTITUCIONALES",
  "EQUIPOS_DISPOSITIVOS",
  "RED_INTERNET",
  "CUENTAS_DOMINIO",
  "CORREO_OUTLOOK",
  "PORTALES_WEB",
  "TELEFONIA_CONMUTADOR",
  // Servicios Generales
  "SANITARIOS",
  "ILUMINACION",
  "MOVILIDAD",
  // Recursos Materiales
  "SALA_JUNTAS",
  "EQUIPO_AUDIOVISUAL",
  "PRESTAMO_EQUIPO",
  "MOBILIARIO",
  "PAPELERIA",
]);

export const EstadoTicketSchema = z.enum([
  "ABIERTO",
  "ASIGNADO",
  "EN_PROGRESO",
  "RESUELTO",
  "CANCELADO",
]);

export const PrioridadTicketSchema = z.enum(["BAJA", "MEDIA", "ALTA", "URGENTE"]);

export const PisoEdificioSchema = z.enum(["PB", "NIVEL_1", "NIVEL_2", "NIVEL_3"]);

export const TipoAreaComunSchema = z.enum([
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
]);

export const TipoNotificacionSchema = z.enum([
  "TICKET_CREADO",
  "TICKET_ASIGNADO",
  "TICKET_ACTUALIZADO",
  "TICKET_RESUELTO",
  "TICKET_CANCELADO",
  "TICKET_URGENTE",
]);

// ============================================================
// AUTENTICACIÓN
// ============================================================

// Login para staff (usuario + contraseña)
export const LoginSchema = z.object({
  usuario: z.string().min(3),
  password: z.string().min(4),
});

// Login para empleados (solo RFC)
export const LoginEmpleadoSchema = z.object({
  rfc: z.string().length(13),
});

// ============================================================
// ÁREAS DEL EDIFICIO
// ============================================================

export const AreaEdificioSchema = z.object({
  id: z.string(),
  label: z.string(),
  piso: PisoEdificioSchema,
  floor: z.number().int().min(0).max(3),
  gridX1: z.number().int().nullable().optional(),
  gridY1: z.number().int().nullable().optional(),
  gridX2: z.number().int().nullable().optional(),
  gridY2: z.number().int().nullable().optional(),
  // Polígono de 3 a 12 vértices [col, fila]; null = rectángulo gridX1..gridY2
  vertices: z
    .array(z.tuple([z.number().int(), z.number().int()]))
    .min(3)
    .max(12)
    .nullable()
    .optional(),
  // @deprecated — usar esComun + tipoComun = "SALA_JUNTAS"
  esSalaJuntas: z.boolean().optional(),
  esComun: z.boolean().optional(),
  tipoComun: TipoAreaComunSchema.nullable().optional(),
  nombrePropio: z.string().nullable().optional(),
  activo: z.boolean(),
});

// ============================================================
// MUEBLES (cubículos, escritorios, salas dentro de un área)
// ============================================================

export const MuebleSchema = z.object({
  id: z.number().int(),
  areaId: z.string(),
  label: z.string(),
  tipo: z.string(),
  gridX: z.number(),
  gridY: z.number(),
  ancho: z.number(),
  alto: z.number(),
  activo: z.boolean(),
  createdAt: z.string(),
});

export const MuebleCreateSchema = z.object({
  areaId: z.string().min(1),
  label: z.string().min(1).max(100),
  tipo: z.string().min(1).max(50),
  gridX: z.number(),
  gridY: z.number(),
  ancho: z.number().positive().optional().default(1.0),
  alto: z.number().positive().optional().default(1.0),
});

// ============================================================
// EMPLEADOS
// ============================================================

export const EmpleadoSchema = z.object({
  id: z.number().int(),
  rfc: z.string(),
  nombre: z.string(),
  apellidos: z.string(),
  nombreCompleto: z.string(),
  email: z.string().nullable().optional(),
  departamento: z.string().nullable().optional(),
  puesto: z.string().nullable().optional(),
  correoInstitucional: z.string().nullable().optional(),
  emailPersonal: z.string().nullable().optional(),
  extension: z.string().nullable().optional(),
  perfilCompleto: z.boolean().optional(),
  esHonorarios: z.boolean().optional(),
  areaId: z.string(),
  piso: PisoEdificioSchema,
  activo: z.boolean(),
  sincronizadoSIRH: z.boolean(),
});

// ============================================================
// TICKETS
// ============================================================

export const AdjuntoSchema = z.object({
  id: z.number().int(),
  ticketId: z.number().int(),
  comentarioId: z.number().int().nullable(),
  nombreOriginal: z.string(),
  mimeType: z.string(),
  tamano: z.number().int(),
  createdAt: z.string(),
});

export const ComentarioSchema = z.object({
  id: z.number().int(),
  ticketId: z.number().int(),
  texto: z.string(),
  esInterno: z.boolean(),
  usuarioId: z.number().int(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

/** Hora "HH:mm" en formato de 24 h (p. ej. "09:30"). */
export const HoraSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Hora inválida (HH:mm)");

export const TicketSchema = z.object({
  id: z.number().int(),
  folio: z.string(),
  asunto: z.string(),
  descripcion: z.string(),
  categoria: CategoriaTicketSchema,
  subcategoria: SubcategoriaTicketSchema,
  estado: EstadoTicketSchema,
  prioridad: PrioridadTicketSchema,
  empleadoRfc: z.string(),
  areaId: z.string(),
  piso: PisoEdificioSchema,
  muebleId: z.number().int().nullable().optional(),
  creadoPorId: z.number().int().nullable().optional(),
  tecnicoId: z.number().int().nullable().optional(),
  fechaAsignacion: z.string().nullable().optional(),
  fechaInicio: z.string().nullable().optional(),
  fechaResolucion: z.string().nullable().optional(),
  // Horario en que se puede encontrar al solicitante en su área (opcional)
  disponibleDesde: HoraSchema.nullable().optional(),
  disponibleHasta: HoraSchema.nullable().optional(),
  activo: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const TicketCreateSchema = z.object({
  asunto: z.string().min(5).max(100),
  descripcion: z.string().min(10).max(1000),
  categoria: CategoriaTicketSchema,
  subcategoria: SubcategoriaTicketSchema,
  prioridad: PrioridadTicketSchema.optional().default("MEDIA"),
  empleadoRfc: z.string().length(13),
  areaId: z.string().min(1),
  piso: PisoEdificioSchema,
  muebleId: z.number().int().optional(),
  creadoPorId: z.number().int().optional(),
  disponibleDesde: HoraSchema.optional(),
  disponibleHasta: HoraSchema.optional(),
});

export const TicketPatchSchema = z.object({
  estado: EstadoTicketSchema.optional(),
  prioridad: PrioridadTicketSchema.optional(),
  tecnicoId: z.number().int().nullable().optional(),
  fechaAsignacion: z.string().nullable().optional(),
  fechaInicio: z.string().nullable().optional(),
  fechaResolucion: z.string().nullable().optional(),
});

// ============================================================
// USUARIOS (staff)
// ============================================================

export const UsuarioPublicoSchema = z.object({
  id: z.number().int(),
  nombre: z.string(),
  apellidos: z.string(),
  usuario: z.string(),
  email: z.string().nullable().optional(),
  telefono: z.string().nullable().optional(),
  rol: RolSchema,
  activo: z.boolean(),
});

// ============================================================
// NOTIFICACIONES
// ============================================================

export const NotificacionSchema = z.object({
  id: z.number().int(),
  tipo: TipoNotificacionSchema,
  titulo: z.string(),
  mensaje: z.string(),
  leida: z.boolean(),
  usuarioId: z.number().int().nullable().optional(),
  empleadoRfc: z.string().nullable().optional(),
  ticketId: z.number().int().nullable().optional(),
  createdAt: z.string(),
});

// ============================================================
// TIPOS INFERIDOS
// ============================================================

export type Rol = z.infer<typeof RolSchema>;
export type CategoriaTicket = z.infer<typeof CategoriaTicketSchema>;
export type SubcategoriaTicket = z.infer<typeof SubcategoriaTicketSchema>;
export type EstadoTicket = z.infer<typeof EstadoTicketSchema>;
export type PrioridadTicket = z.infer<typeof PrioridadTicketSchema>;
export type PisoEdificio = z.infer<typeof PisoEdificioSchema>;
export type TipoAreaComun = z.infer<typeof TipoAreaComunSchema>;
export type TipoNotificacion = z.infer<typeof TipoNotificacionSchema>;

export type LoginInput = z.infer<typeof LoginSchema>;
export type LoginEmpleadoInput = z.infer<typeof LoginEmpleadoSchema>;
export type AreaEdificio = z.infer<typeof AreaEdificioSchema>;
export type Mueble = z.infer<typeof MuebleSchema>;
export type MuebleCreateInput = z.infer<typeof MuebleCreateSchema>;
export type Empleado = z.infer<typeof EmpleadoSchema>;
export type Ticket = z.infer<typeof TicketSchema>;
export type TicketCreateInput = z.infer<typeof TicketCreateSchema>;
export type TicketPatchInput = z.infer<typeof TicketPatchSchema>;
export type Comentario = z.infer<typeof ComentarioSchema>;
export type Adjunto = z.infer<typeof AdjuntoSchema>;
export type UsuarioPublico = z.infer<typeof UsuarioPublicoSchema>;
export type Notificacion = z.infer<typeof NotificacionSchema>;

// ============================================================
// REGLAS DE NEGOCIO
// ============================================================

/**
 * Máximo de solicitudes activas (fuera de RESUELTO/CANCELADO) que un EMPLEADO
 * (incluye honorarios) puede tener al mismo tiempo. Fuente única: el backend lo
 * valida en tickets.service.ts y el frontend lo usa solo para UX.
 */
export const MAX_TICKETS_ACTIVOS_EMPLEADO = 4;

/** Tope absoluto que un ADMIN puede asignar como límite personal de solicitudes activas. */
export const LIMITE_TICKETS_MAX = 20;

/** Límite efectivo de un empleado: su límite propio (entero >= 1) o el predeterminado. */
export function limiteTicketsEmpleado(limite?: number | null): number {
  return typeof limite === "number" && Number.isInteger(limite) && limite >= 1
    ? limite
    : MAX_TICKETS_ACTIVOS_EMPLEADO;
}

/**
 * Adjuntos de solicitudes y comentarios. La API es la que valida (extensión,
 * tipo y firma del archivo); el frontend usa estas constantes solo para UX.
 */
export const ADJUNTOS_MAX_ARCHIVOS = 5;
export const ADJUNTOS_MAX_BYTES = 20 * 1024 * 1024; // 20 MB por archivo
/** Extensión permitida → tipos MIME aceptados para esa extensión. */
export const ADJUNTOS_TIPOS: Record<string, ReadonlyArray<string>> = {
  png: ["image/png"],
  jpg: ["image/jpeg"],
  jpeg: ["image/jpeg"],
  webp: ["image/webp"],
  gif: ["image/gif"],
  pdf: ["application/pdf"],
  doc: ["application/msword"],
  docx: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  xls: ["application/vnd.ms-excel"],
  xlsx: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
  ppt: ["application/vnd.ms-powerpoint"],
  pptx: ["application/vnd.openxmlformats-officedocument.presentationml.presentation"],
  txt: ["text/plain"],
  csv: ["text/csv", "application/vnd.ms-excel", "text/plain"],
};

// ============================================================
// CONSTANTES — CATÁLOGO DE SUBCATEGORÍAS POR CATEGORÍA
// ============================================================

export const SUBCATEGORIAS_POR_CATEGORIA: Record<CategoriaTicket, SubcategoriaTicket[]> = {
  // Orden en que se muestran en Nueva solicitud (definido por Jesse, 2026-12-10)
  TECNOLOGIAS: [
    "EQUIPOS_DISPOSITIVOS",
    "RED_INTERNET",
    "CORREO_OUTLOOK",
    "CUENTAS_DOMINIO",
    "TELEFONIA_CONMUTADOR",
    "SISTEMAS_INSTITUCIONALES",
    "PORTALES_WEB",
  ],
  SERVICIOS: ["SANITARIOS", "ILUMINACION", "MOVILIDAD"],
  RECURSOS_MATERIALES: [
    "SALA_JUNTAS",
    "EQUIPO_AUDIOVISUAL",
    "PRESTAMO_EQUIPO",
    "MOBILIARIO",
    "PAPELERIA",
  ],
};

// Categorías que reciben solicitudes nuevas (formulario, cambio de proceso y API). Las demás
// quedan desactivadas: sus solicitudes existentes se siguen atendiendo. Para reactivar una
// categoría basta con agregarla aquí.
export const CATEGORIAS_ACTIVAS: CategoriaTicket[] = ["TECNOLOGIAS"];

/** Subcategorías de las categorías activas. */
export const SUBCATEGORIAS_ACTIVAS: SubcategoriaTicket[] = CATEGORIAS_ACTIVAS.flatMap(
  (c) => SUBCATEGORIAS_POR_CATEGORIA[c],
);

export const LABEL_CATEGORIA: Record<CategoriaTicket, string> = {
  TECNOLOGIAS: "Tecnologías de la Información",
  SERVICIOS: "Servicios Generales",
  RECURSOS_MATERIALES: "Recursos Materiales",
};

export const LABEL_SUBCATEGORIA: Record<SubcategoriaTicket, string> = {
  // Tecnologías
  SISTEMAS_INSTITUCIONALES: "Sistemas Institucionales",
  EQUIPOS_DISPOSITIVOS: "Equipos y Dispositivos",
  RED_INTERNET: "Red e Internet",
  CUENTAS_DOMINIO: "Cuenta de dominio (inicio de sesión en tu computadora)",
  CORREO_OUTLOOK: "Correo Institucional",
  PORTALES_WEB: "Portales Web",
  TELEFONIA_CONMUTADOR: "Telefonía / Conmutador",
  // Servicios Generales
  SANITARIOS: "Sanitarios",
  ILUMINACION: "Iluminación",
  MOVILIDAD: "Movilidad",
  // Recursos Materiales
  SALA_JUNTAS: "Sala de Juntas",
  EQUIPO_AUDIOVISUAL: "Equipo Audiovisual",
  PRESTAMO_EQUIPO: "Préstamo de Equipo",
  MOBILIARIO: "Mobiliario",
  PAPELERIA: "Papelería y Suministros",
};

export const DESCRIPCION_SUBCATEGORIA: Record<SubcategoriaTicket, string> = {
  // Tecnologías
  SISTEMAS_INSTITUCIONALES:
    "Problemas o dudas con los sistemas internos de la Secretaría de Finanzas (SIRH, SIAST, SEFIP, Correspondencia, Extractor de datos XML, Testado de Contratos u otros) y solicitudes de desarrollo de aplicaciones.",
  EQUIPOS_DISPOSITIVOS:
    "Solicitudes relacionadas con el equipo de cómputo, impresoras y dispositivos asignados: configuración, mantenimiento preventivo/correctivo, reinstalación y formateo.",
  RED_INTERNET:
    "Sin acceso a Internet, conexión lenta o solicitud para habilitar acceso en tu equipo o área de trabajo.",
  CUENTAS_DOMINIO:
    "Tu usuario para iniciar sesión en la computadora (Windows): restablecer contraseña, error al iniciar sesión o alta de usuario para personal de nuevo ingreso. Para la contraseña del correo, elige Correo Institucional.",
  CORREO_OUTLOOK:
    "Correo oficial de la Secretaría de Finanzas: creación, modificación, aumento de capacidad, verificación en 2 pasos y configuración en Outlook.",
  PORTALES_WEB:
    "Soporte y actualización de los portales web institucionales: portal de la Secretaría de Finanzas y portal de Transparencia.",
  TELEFONIA_CONMUTADOR:
    "Extensiones telefónicas y conmutador: solicitar una extensión, cambio de titular, fallas en la extensión o el teléfono y cambio de privilegios de marcación.",
  // Servicios Generales
  SANITARIOS:
    "Reporte de fallas en sanitarios, lavabos, cisternas u otras instalaciones hidráulicas del edificio.",
  ILUMINACION:
    "Reporte de luminarias fundidas, parpadeos, falta de iluminación o fallas eléctricas en áreas comunes.",
  MOVILIDAD:
    "Solicitudes relacionadas con elevadores, escaleras, rampas u obstáculos que afecten el desplazamiento dentro del edificio.",
  // Recursos Materiales
  SALA_JUNTAS:
    "Reservación de sala de juntas para reuniones de trabajo, capacitaciones o eventos institucionales.",
  EQUIPO_AUDIOVISUAL:
    "Préstamo o reservación de proyectores, pantallas, bocinas o cables HDMI para presentaciones.",
  PRESTAMO_EQUIPO:
    "Solicitud de préstamo temporal de equipos de cómputo, tablets u otros dispositivos tecnológicos.",
  MOBILIARIO:
    "Solicitud de préstamo, reubicación o reparación de sillas, escritorios, archiveros u otros muebles de oficina.",
  PAPELERIA:
    "Solicitud de papelería y suministros de oficina: hojas, folders, tóner, plumas u otros materiales.",
};

export const LABEL_ESTADO: Record<EstadoTicket, string> = {
  ABIERTO: "Abierto",
  ASIGNADO: "Asignado",
  EN_PROGRESO: "En Progreso",
  RESUELTO: "Resuelto",
  CANCELADO: "Cancelado",
};

export const LABEL_PRIORIDAD: Record<PrioridadTicket, string> = {
  BAJA: "Baja",
  MEDIA: "Media",
  ALTA: "Alta",
  URGENTE: "Urgente",
};

export const LABEL_PISO: Record<PisoEdificio, string> = {
  PB: "PLANTA BAJA",
  NIVEL_1: "NIVEL 2",
  NIVEL_2: "NIVEL 3",
  NIVEL_3: "NIVEL 4",
};

export const LABEL_ROL: Record<string, string> = {
  ADMIN: "Administrador",
  MESA_AYUDA: "Mesa de Ayuda",
  EMPLEADO: "Empleado",
  RESPONSABLE_TI: "Responsable de TI",
  TECNICO_TI: "Técnico TI",
  RESPONSABLE_SISTEMAS: "Responsable de Sistemas",
  TECNICO_SISTEMAS: "Técnico de Sistemas",
  RESPONSABLE_REDES: "Responsable de Redes",
  TECNICO_REDES: "Técnico de Redes",
  TECNICO_SERVICIOS: "Técnico de Servicios", // deprecated — se conserva por filas existentes
  RESPONSABLE_MANTENIMIENTO: "Responsable de Mantenimiento",
  TECNICO_ELECTRICISTA: "Técnico Electricista",
  TECNICO_PLOMERO: "Técnico Plomero",
  TECNICO_MOVILIDAD: "Técnico de Movilidad",
  RESPONSABLE_RECURSOS_MATERIALES: "Responsable de Recursos Materiales",
  GESTOR_RECURSOS_MATERIALES: "Gestor de Recursos Materiales",
  GESTOR_SALAS_JUNTA: "Gestor de Salas de Junta",
  GESTOR_RECURSOS: "Gestor de Recursos",
  GESTOR_INVENTARIO: "Gestor de Inventario",
};

// Subtipos para EQUIPOS_DISPOSITIVOS — usados en el formulario de nueva solicitud
export const SUB_TIPO_EQUIPOS = [
  {
    value: "CONFIGURAR_IMPRESORA",
    label: "Impresora, Escáner o Multifuncional: configurarlo en mi equipo (ya funciona en otros)",
  },
  {
    value: "IMPRESORA_NUEVA_EN_RED",
    label: "Impresora, Escáner o Multifuncional nuevo de fábrica: instalación en red",
  },
  {
    value: "FALLA_IMPRESORA",
    label: "Impresora, Escáner o Multifuncional: falla (ya funcionaba y dejó de hacerlo)",
  },
  {
    value: "REVISION_IMPRESORA",
    label: "Impresora, Escáner o Multifuncional: revisión (no sé qué necesita)",
  },
  {
    value: "EQUIPO_NUEVO_CON_RED",
    label: "Computadora nueva: configuración inicial con red de la Secretaría",
  },
  { value: "EQUIPO_NUEVO_SIN_RED", label: "Computadora nueva: configuración inicial sin red" },
  {
    value: "MANTENIMIENTO_CORRECTIVO",
    label: "Computadora: mantenimiento correctivo (falla, lenta o no enciende)",
  },
  { value: "REINSTALACION_FORMATEO", label: "Computadora: formateo y reinstalación" },
  {
    value: "MANTENIMIENTO_PREVENTIVO",
    label: "Computadora: mantenimiento preventivo (revisión periódica, antivirus)",
  },
  { value: "INSTALAR_SOFTWARE", label: "Computadora: instalar un programa" },
  { value: "REVISION_EQUIPO", label: "Computadora: revisión (no sé qué necesita)" },
];

/**
 * Preguntas guía de Equipos y dispositivos: cada respuesta lleva a otra pregunta o elige el
 * tipo (subTipo) y con él el proceso. "No sé" manda a una revisión: el técnico evalúa en
 * sitio y desde el detalle cambia al proceso correcto.
 */
export type NodoAsistente = {
  pregunta: string;
  opciones: { label: string; subTipo?: string; siguiente?: NodoAsistente }[];
};

/** Segunda pregunta de Impresora / Escáner / Multifuncional: solo ofrece las fallas que el equipo puede tener. */
const preguntaDispositivo = (equipo: string, fallas: string[]): NodoAsistente => ({
  pregunta: `¿Qué necesitas con ${equipo}?`,
  opciones: [
    {
      label: "Configurarlo en mi computadora (ya funciona en otros equipos de la oficina)",
      subTipo: "CONFIGURAR_IMPRESORA",
    },
    { label: "Es nuevo de fábrica (recién llegó)", subTipo: "IMPRESORA_NUEVA_EN_RED" },
    ...fallas.map((label) => ({ label, subTipo: "FALLA_IMPRESORA" })),
    ...(fallas.length === 1
      ? [{ label: "Otra falla (atasco, tóner, no enciende)", subTipo: "FALLA_IMPRESORA" }]
      : []),
    { label: "No sé", subTipo: "REVISION_IMPRESORA" },
  ],
});

export const ASISTENTE_EQUIPOS: NodoAsistente = {
  pregunta: "¿Con qué necesitas ayuda?",
  opciones: [
    {
      label: "Impresora (solo imprime)",
      siguiente: preguntaDispositivo("la impresora", ["Dejó de imprimir"]),
    },
    {
      label: "Escáner (solo escanea)",
      siguiente: preguntaDispositivo("el escáner", ["Dejó de escanear"]),
    },
    {
      label: "Multifuncional (imprime, escanea y copia)",
      siguiente: preguntaDispositivo("el multifuncional", [
        "Dejó de imprimir",
        "Dejó de escanear",
        "Dejó de sacar copias",
        "Falla en todo (no enciende, atasco, tóner)",
      ]),
    },
    {
      label: "Computadora",
      siguiente: {
        pregunta: "¿Qué necesitas?",
        opciones: [
          {
            label: "Dejar lista una computadora nueva",
            siguiente: {
              pregunta: "¿Debe conectarse a la red de la Secretaría?",
              opciones: [
                { label: "Sí", subTipo: "EQUIPO_NUEVO_CON_RED" },
                { label: "No", subTipo: "EQUIPO_NUEVO_SIN_RED" },
                { label: "No sé", subTipo: "REVISION_EQUIPO" },
              ],
            },
          },
          {
            label: "Tiene una falla, está lenta o no enciende",
            subTipo: "MANTENIMIENTO_CORRECTIVO",
          },
          { label: "Formatearla o reinstalarla", subTipo: "REINSTALACION_FORMATEO" },
          { label: "Revisión periódica o antivirus", subTipo: "MANTENIMIENTO_PREVENTIVO" },
          { label: "Instalar un programa", subTipo: "INSTALAR_SOFTWARE" },
          { label: "No sé", subTipo: "REVISION_EQUIPO" },
        ],
      },
    },
  ],
};

// ============================================================
// RECURSOS MATERIALES
// ============================================================

export const TipoRecursoSchema = z.enum(["TECNOLOGICO", "INMOBILIARIO"]);
export const EstadoAsignacionSchema = z.enum(["PENDIENTE", "APROBADA", "RECHAZADA", "DEVUELTA"]);

export const RecursoSchema = z.object({
  id: z.number().int(),
  nombre: z.string(),
  descripcion: z.string().nullable().optional(),
  tipo: TipoRecursoSchema,
  numSerie: z.string().nullable().optional(),
  marca: z.string().nullable().optional(),
  capacidad: z.number().int().nullable().optional(),
  requiereHorario: z.boolean().optional().default(false),
  piso: PisoEdificioSchema.nullable().optional(),
  areaId: z.string().nullable().optional(),
  disponible: z.boolean(),
  activo: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const RecursoCreateSchema = z.object({
  nombre: z.string().min(2).max(150),
  descripcion: z.string().optional(),
  tipo: TipoRecursoSchema,
  numSerie: z.string().optional(),
  marca: z.string().optional(),
  capacidad: z.number().int().positive().optional(),
  requiereHorario: z.boolean().optional().default(false),
  piso: PisoEdificioSchema.optional(),
  areaId: z.string().optional(),
  disponible: z.boolean().optional().default(true),
});

export const AsignacionRecursoCreateSchema = z.object({
  recursoId: z.number().int(),
  ticketId: z.number().int().optional(),
  empleadoRfc: z.string().optional(),
  fechaInicio: z.string().optional(),
  fechaFin: z.string().optional(),
  saleDEdificio: z.boolean().optional().default(false),
  propositoSalida: z.string().optional(),
  comentario: z.string().optional(),
});

export type TipoRecurso = z.infer<typeof TipoRecursoSchema>;
export type EstadoAsignacion = z.infer<typeof EstadoAsignacionSchema>;
export type Recurso = z.infer<typeof RecursoSchema>;
export type RecursoCreateInput = z.infer<typeof RecursoCreateSchema>;

export const LABEL_TIPO_RECURSO: Record<TipoRecurso, string> = {
  TECNOLOGICO: "Tecnológico",
  INMOBILIARIO: "Inmobiliario",
};

export const LABEL_ESTADO_ASIGNACION: Record<EstadoAsignacion, string> = {
  PENDIENTE: "Pendiente",
  APROBADA: "Aprobada",
  RECHAZADA: "Rechazada",
  DEVUELTA: "Devuelta",
};

// ============================================================
// CONSTANTES — FOLIO DE TICKETS
// ============================================================

export const FOLIO_PREFIX: Record<string, string> = {
  // Tecnologías — keys corregidos para SubcategoriaTicket actual
  "TECNOLOGIAS-SISTEMAS_INSTITUCIONALES": "TEC-SIS",
  "TECNOLOGIAS-EQUIPOS_DISPOSITIVOS": "TEC-EQP",
  "TECNOLOGIAS-RED_INTERNET": "TEC-RED",
  "TECNOLOGIAS-CUENTAS_DOMINIO": "TEC-DOM",
  "TECNOLOGIAS-CORREO_OUTLOOK": "TEC-COR",
  "TECNOLOGIAS-PORTALES_WEB": "TEC-WEB",
  "TECNOLOGIAS-TELEFONIA_CONMUTADOR": "TEC-TEL",
  // Servicios Generales
  "SERVICIOS-SANITARIOS": "SER-SAN",
  "SERVICIOS-ILUMINACION": "SER-ILU",
  "SERVICIOS-MOVILIDAD": "SER-MOV",
  // Recursos Materiales
  "RECURSOS_MATERIALES-SALA_JUNTAS": "REC-SAL",
  "RECURSOS_MATERIALES-EQUIPO_AUDIOVISUAL": "REC-AUD",
  "RECURSOS_MATERIALES-PRESTAMO_EQUIPO": "REC-PRE",
  "RECURSOS_MATERIALES-MOBILIARIO": "REC-MOB",
  "RECURSOS_MATERIALES-PAPELERIA": "REC-PAP",
};

// ============================================================
// PROCESOS DE FLUJO MULTI-PASO
// ============================================================

// Sub-tipos para EQUIPOS_DISPOSITIVOS
export const SUBTIPO_EQUIPOS = {
  EQUIPO_NUEVO_CON_RED: "EQUIPO_NUEVO_CON_RED",
  EQUIPO_NUEVO_SIN_RED: "EQUIPO_NUEVO_SIN_RED",
  REINSTALACION_FORMATEO: "REINSTALACION_FORMATEO",
  FALLA_IMPRESORA: "FALLA_IMPRESORA",
  INSTALAR_SOFTWARE: "INSTALAR_SOFTWARE",
  IMPRESORA_NUEVA_EN_RED: "IMPRESORA_NUEVA_EN_RED",
  MANTENIMIENTO_PREVENTIVO: "MANTENIMIENTO_PREVENTIVO",
  MANTENIMIENTO_CORRECTIVO: "MANTENIMIENTO_CORRECTIVO",
  CONFIGURAR_IMPRESORA: "CONFIGURAR_IMPRESORA",
  REVISION_IMPRESORA: "REVISION_IMPRESORA",
  REVISION_EQUIPO: "REVISION_EQUIPO",
} as const;

// Sub-tipos para RED_INTERNET
export const SUBTIPO_RED = {
  SIN_ACCESO_INTERNET: "SIN_ACCESO_INTERNET",
  SOLICITUD_ACCESO_INTERNET: "SOLICITUD_ACCESO_INTERNET",
} as const;

// Sub-tipos para CUENTAS_DOMINIO
export const SUBTIPO_CUENTAS = {
  CREACION_USUARIO: "CREACION_USUARIO",
  RESTABLECER_CONTRASENA_DOMINIO: "RESTABLECER_CONTRASENA_DOMINIO",
  ERROR_INICIO_SESION_DOMINIO: "ERROR_INICIO_SESION_DOMINIO",
  SOPORTE_DOMINIO: "SOPORTE_DOMINIO",
} as const;

// Sub-tipos para SISTEMAS_INSTITUCIONALES
export const SUBTIPO_SISTEMAS = {
  SIRH: "SIRH",
  SIAST: "SIAST",
  EXTRACTOR_DATOS_XML: "EXTRACTOR_DATOS_XML",
  TESTADO_CONTRATOS: "TESTADO_CONTRATOS",
  SEFIP: "SEFIP",
  CORRESPONDENCIA: "CORRESPONDENCIA",
  DESARROLLO_APLICACION: "DESARROLLO_APLICACION",
} as const;

// Arrays con labels para el formulario de nueva solicitud
export const SUB_TIPO_SISTEMAS = [
  { value: "SIRH", label: "SIRH — Sistema Integral de Recursos Humanos" },
  { value: "SIAST", label: "SIAST — Sistema de Atención y Seguimiento de Tickets" },
  { value: "EXTRACTOR_DATOS_XML", label: "Extractor de datos XML" },
  { value: "TESTADO_CONTRATOS", label: "Testado de Contratos" },
  { value: "SEFIP", label: "SEFIP" },
  { value: "CORRESPONDENCIA", label: "Correspondencia" },
  { value: "DESARROLLO_APLICACION", label: "Desarrollo de Aplicación" },
];

export const SUB_TIPO_RED = [
  { value: "SIN_ACCESO_INTERNET", label: "Sin acceso a internet" },
  { value: "SOLICITUD_ACCESO_INTERNET", label: "Solicitud de acceso a internet" },
];

// Tipos de CORREO_OUTLOOK (Correo Institucional) — los atiende Soporte TI
export const SUB_TIPO_CORREO = [
  { value: "CREACION_CORREO", label: "Creación de correo institucional" },
  { value: "MODIFICACION_CORREO", label: "Modificación de correo institucional" },
  { value: "AUMENTO_CAPACIDAD_CORREO", label: "Aumento de capacidad del correo institucional" },
  { value: "RESTABLECER_2FA_CORREO", label: "Restablecimiento de verificación en 2 pasos" },
  {
    value: "CONFIGURACION_OUTLOOK",
    label: "Configuración en Outlook (nueva, reparación y respaldo)",
  },
];

// Tipos de PORTALES_WEB — los atiende Soporte TI
export const SUB_TIPO_PORTALES = [
  { value: "PORTAL_SECRETARIA_FINANZAS", label: "Secretaría de Finanzas" },
  { value: "PORTAL_TRANSPARENCIA", label: "Transparencia" },
];

export const SUB_TIPO_CUENTAS = [
  {
    value: "RESTABLECER_CONTRASENA_DOMINIO",
    label: "Restablecer contraseña de dominio (inicio de sesión en tu computadora)",
  },
  { value: "ERROR_INICIO_SESION_DOMINIO", label: "Error al iniciar sesión con cuenta de dominio" },
  { value: "CREACION_USUARIO", label: "Alta de usuario de dominio (personal de nuevo ingreso)" },
  { value: "SOPORTE_DOMINIO", label: "Soporte de dominio" },
];

// Tipos de TELEFONIA_CONMUTADOR — los atiende Redes
export const SUB_TIPO_TELEFONIA = [
  { value: "SOLICITUD_EXTENSION", label: "Extensión: solicitar una extensión nueva" },
  { value: "CAMBIO_TITULAR_EXTENSION", label: "Extensión: cambio de titular" },
  { value: "FALLA_EXTENSION", label: "Extensión o teléfono: falla" },
  {
    value: "CAMBIO_PRIVILEGIOS_MARCACION",
    label: "Extensión: cambio de privilegios de marcación",
  },
];

// Tipos de solicitud (subTipo) por subcategoría: definen qué proceso (ProcesoDefinicion)
// aplica. Lo usan el formulario de nueva solicitud y el cambio de proceso en el detalle.
export const SUB_TIPOS_POR_SUBCATEGORIA: Record<string, { value: string; label: string }[]> = {
  EQUIPOS_DISPOSITIVOS: SUB_TIPO_EQUIPOS,
  SISTEMAS_INSTITUCIONALES: SUB_TIPO_SISTEMAS,
  RED_INTERNET: SUB_TIPO_RED,
  CUENTAS_DOMINIO: SUB_TIPO_CUENTAS,
  CORREO_OUTLOOK: SUB_TIPO_CORREO,
  PORTALES_WEB: SUB_TIPO_PORTALES,
  TELEFONIA_CONMUTADOR: SUB_TIPO_TELEFONIA,
};

// Preguntas guía de la nueva solicitud, por subcategoría: ayudan al técnico (y en el futuro a
// elegir el proceso). Todas son obligatorias. Se guardan en el ticket como [{ pregunta, respuesta }].
export type PreguntaGuia = {
  clave: string;
  pregunta: string;
  opciones: { value: string; label: string }[];
};

export const PREGUNTAS_GUIA: Record<string, PreguntaGuia[]> = {
  RED_INTERNET: [
    {
      clave: "conexion",
      pregunta: "¿Cómo se conecta el equipo a internet?",
      opciones: [
        { value: "CABLE", label: "Por cable" },
        { value: "WIFI", label: "Por WiFi" },
        { value: "NO_SE", label: "No sé" },
      ],
    },
  ],
};

// Subcategorías donde el tipo es obligatorio (las demás admiten "General / Otro" = sin subTipo)
export const SUBCATEGORIAS_SUBTIPO_OBLIGATORIO = [
  "EQUIPOS_DISPOSITIVOS",
  "SISTEMAS_INSTITUCIONALES",
  "PORTALES_WEB",
  "TELEFONIA_CONMUTADOR",
];

// ============================================================
// TIPOS DE RESPUESTA — MÉTRICAS
// ============================================================

export interface MetricasSolicitudesResponse {
  totalSolicitudes: number;
  porCategoria: { categoria: string; total: number }[];
  porSubcategoria: { subcategoria: string; subTipo: string | null; total: number }[];
  porEstado: { estado: string; total: number }[];
  porPiso: { piso: string; total: number }[];
}

export interface MetricaTecnico {
  tecnico: { id: number; nombre: string; apellidos: string; rol: string };
  totalPasosAsignados: number;
  totalPasosCompletados: number;
  unidadesAtendidas: number;
  tiempoPromedioCompletadoHoras: number | null;
}

export interface MetricaProceso {
  proceso: string;
  nombre: string;
  totalSolicitudes: number;
  resueltasATiempo: number;
  tiempoPromedioHoras: number | null;
  unidadesAtendidas: number;
}

// ============================================================
// PERMISOS GRANULARES
// ============================================================

export const PERMISOS_LIST = [
  "solicitudes.ver_todas",
  "solicitudes.crear_empleado",
  "solicitudes.asignar",
  "solicitudes.cancelar",
  "pasos.asignar",
  "pasos.completar_cualquiera",
  "recursos.gestionar",
  "procesos.configurar",
  "usuarios.gestionar",
  "metricas.ver",
  "admin.acceso",
  "reportes.generar",
] as const;

export type Permiso = (typeof PERMISOS_LIST)[number];

export const LABEL_PERMISO: Record<Permiso, string> = {
  "solicitudes.ver_todas": "Ver todas las solicitudes",
  "solicitudes.crear_empleado": "Crear solicitud por empleado",
  "solicitudes.asignar": "Asignar técnico a solicitud",
  "solicitudes.cancelar": "Cancelar cualquier solicitud",
  "pasos.asignar": "Asignar técnico a paso",
  "pasos.completar_cualquiera": "Completar pasos de otros técnicos",
  "recursos.gestionar": "Gestionar recursos materiales",
  "procesos.configurar": "Crear y editar procesos",
  "usuarios.gestionar": "Crear y editar usuarios",
  "metricas.ver": "Ver métricas y estadísticas",
  "admin.acceso": "Acceso al módulo de Administración",
  "reportes.generar": "Generar reportes y documentos",
};

/**
 * Lo que cada rol ya puede hacer de forma GLOBAL (sin el permiso extra). Responsables,
 * técnicos y gestores ya ven/asignan/atienden dentro de su área por su rol; los
 * permisos extra les dan el alcance global (todas las áreas). Antes esta tabla decía
 * "Ver todas" para técnicos y responsables, pero no era cierto en el API.
 */
export const PERMISOS_DEFAULT: Record<Rol, Permiso[]> = {
  ADMIN: [...PERMISOS_LIST],
  MESA_AYUDA: [
    "solicitudes.ver_todas",
    "solicitudes.crear_empleado",
    "solicitudes.asignar",
    "solicitudes.cancelar",
    "pasos.asignar",
    "metricas.ver",
  ],
  EMPLEADO: [],
  RESPONSABLE_TI: ["metricas.ver"],
  TECNICO_TI: ["metricas.ver"],
  RESPONSABLE_SISTEMAS: ["metricas.ver"],
  TECNICO_SISTEMAS: ["metricas.ver"],
  RESPONSABLE_REDES: ["metricas.ver"],
  TECNICO_REDES: ["metricas.ver"],
  RESPONSABLE_MANTENIMIENTO: ["metricas.ver"],
  TECNICO_ELECTRICISTA: ["metricas.ver"],
  TECNICO_PLOMERO: ["metricas.ver"],
  TECNICO_MOVILIDAD: ["metricas.ver"],
  RESPONSABLE_RECURSOS_MATERIALES: ["metricas.ver"],
  GESTOR_RECURSOS_MATERIALES: ["recursos.gestionar"],
  GESTOR_SALAS_JUNTA: ["recursos.gestionar"],
  GESTOR_RECURSOS: ["recursos.gestionar"],
  GESTOR_INVENTARIO: ["recursos.gestionar"],
};

/** Permisos que aún no tienen pantalla/acción que los use (se muestran deshabilitados). */
export const PERMISOS_SIN_USO: Permiso[] = ["reportes.generar"];

/** Qué habilita cada permiso extra (ayuda en la pantalla de usuarios). */
export const AYUDA_PERMISO: Record<Permiso, string> = {
  "solicitudes.ver_todas": "Ve las solicitudes de todas las áreas (solo lectura).",
  "solicitudes.crear_empleado": "Levanta solicitudes a nombre de un empleado (como Mesa de Ayuda).",
  "solicitudes.asignar":
    "Acepta, reasigna de área, cambia proceso/prioridad y asigna técnico en cualquier área.",
  "solicitudes.cancelar": "Cancela solicitudes de cualquier área.",
  "pasos.asignar": "Asigna técnico a los pasos de cualquier área.",
  "pasos.completar_cualquiera": "Completa pasos asignados a otros técnicos.",
  "recursos.gestionar": "Administra el módulo de Recursos Materiales.",
  "procesos.configurar": "Crea y edita procesos de atención (Administración → Procesos).",
  "usuarios.gestionar":
    "Crea y edita técnicos y gestores (no toca Admin, Mesa de Ayuda, Responsables ni asigna permisos).",
  "metricas.ver":
    "Entra a Métricas. Las globales solo las ven Admin y Mesa de Ayuda; responsables ven su área y los demás, solo lo suyo.",
  "admin.acceso": "Entra a Administración: sincronización SIRH y seguridad.",
  "reportes.generar": "Aún no se usa.",
};

export function tienePermiso(
  rol: Rol,
  permisosExtra: Permiso[] | null | undefined,
  perm: Permiso,
): boolean {
  if (PERMISOS_DEFAULT[rol]?.includes(perm)) return true;
  if (permisosExtra?.includes(perm)) return true;
  return false;
}

// ============================================================
// MÉTRICAS OPERACIONALES — Phase 4 (endpoint unificado)
// ============================================================

/** Rango de fechas para filtrado */
export interface MetricasDateRange {
  fechaInicio?: string; // YYYY-MM-DD
  fechaFin?: string; // YYYY-MM-DD
}

/** Parámetros de consulta del endpoint unificado */
export interface MetricasQueryParams extends MetricasDateRange {
  tipo: "area" | "tecnico" | "proceso";
  areaId?: string;
  tecnicoId?: string;
}

/** Un punto de la tendencia diaria (para gráficas de línea) */
export interface TendenciaDia {
  dia: string; // "YYYY-MM-DD"
  creados: number;
  resueltos: number;
}

/** Resumen de eficiencia de un responsable (para tabla Tab Global) */
export interface EficienciaResponsable {
  id: number;
  nombre: string;
  apellidos: string;
  areaNombre: string;
  /** null en filas personales (Admin / Mesa de Ayuda sin área) */
  areaSoporteId: number | null;
  /** true = métricas de la persona (lo que resolvió ella), no de un área */
  personal?: boolean;
  ticketsResueltos: number;
  tiempoPromedioHoras: number | null;
  slaGlobal: number | null; // porcentaje 0-100, null = sin datos en el período
}

/** Rendimiento de un técnico (para tabla Tab Por Responsable) */
export interface RendimientoTecnico {
  id: number;
  nombre: string;
  apellidos: string;
  rol: string;
  ticketsActivos: number;
  ticketsCompletados: number;
  tiempoPromedioHoras: number | null;
  tiemprimeraRespuestaHoras: number | null;
  // Promedio de (duración real / meta SLA de esa subcategoría) por ticket resuelto.
  // 1.0 = a tiempo en promedio, <1.0 = por debajo de la meta, >1.0 = por encima.
  // A diferencia de tiempoPromedioHoras, es comparable entre técnicos con mezclas
  // de subcategoría distintas (ej. redes vs TI) — ver SLA_HORAS_SUBCATEGORIA en metricas.service.ts.
  indiceEficiencia: number | null;
  ratioResueltosCancelados: number | null; // resueltos / (resueltos + cancelados)
}

/** Distribución de tickets por categoría (para gráfica de pastel) */
export interface DistribucionCategoria {
  categoria: string;
  total: number;
  color?: string;
}

/** Respuesta del endpoint unificado cuando tipo=area (Tab Global) */
export interface MetricasGlobalResponse {
  tipo: "area";
  // KPIs tarjetas
  totalTickets: number;
  ticketsActivos: number;
  ticketsResueltos: number;
  ticketsSinAsignar: number;
  slaGlobal: number | null; // %, null = sin datos en el período
  tiempoPromedioHoras: number | null;
  // Charts
  tendenciaDiaria: TendenciaDia[];
  distribucionCategoria: DistribucionCategoria[];
  distribucionEstado: DistribucionCategoria[];
  comparativoPorArea: Array<{
    areaNombre: string;
    areaSoporteId: number;
    total: number;
    resueltos: number;
    sinAsignar: number;
  }>;
  // Tabla
  eficienciaResponsables: EficienciaResponsable[];
}

/** Respuesta cuando tipo=tecnico (Tab Por Responsable) */
export interface MetricasPorAreaResponse {
  tipo: "tecnico";
  areaId: number;
  areaNombre: string;
  // KPIs tarjetas
  ticketsActivos: number;
  ticketsSinAsignar: number;
  tiempoPromedioHoras: number | null;
  slaGlobal: number | null; // null = sin datos en el período
  ticketsReabiertos: number;
  // Charts
  tendenciaDiaria: TendenciaDia[];
  distribucionSubcategoria: DistribucionCategoria[];
  distribucionEstado: DistribucionCategoria[];
  cargaTecnicos: Array<{
    tecnicoNombre: string;
    tecnicoId: number;
    activos: number;
    completados: number;
  }>;
  // Tabla
  rendimientoTecnicos: RendimientoTecnico[];
}

/** Respuesta cuando tipo=proceso (Tab Por Técnico) */
export interface MetricasPorTecnicoResponse {
  tipo: "proceso";
  tecnicoId: number;
  tecnicoNombre: string;
  // KPIs tarjetas
  ticketsCompletados: number;
  tiempoPromedioHoras: number | null;
  tiemprimeraRespuestaHoras: number | null;
  ratioResueltosCancelados: number | null;
  // Charts
  tendenciaProductividad: TendenciaDia[];
  comparativaVsArea: Array<{ label: string; tecnico: number; promedioArea: number }>;
  distribucionResultado: Array<{ name: string; value: number; color: string }>;
  distribucionEstado: DistribucionCategoria[];
}

export type MetricasResponse =
  | MetricasGlobalResponse
  | MetricasPorAreaResponse
  | MetricasPorTecnicoResponse;

// Geometría del edificio (huella, pasillos, validación de áreas)
export * from "./areaGeometry";
export * from "./avisoSistema";
