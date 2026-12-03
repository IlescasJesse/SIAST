/**
 * sirh.service.ts
 *
 * Servicio de integración con SIRH.
 * Solo actúa cuando SIRH_ENABLED=true en el .env.
 *
 * Funciones exportadas:
 *   syncEmpleados()       — sincronización completa al arrancar la API
 *   fetchEmpleadoByRfc()  — búsqueda/upsert individual al hacer login-rfc
 */

import { PisoEdificio } from "@prisma/client";
import { prisma } from "../config/database.js";
import { sirhFetch } from "./sirhAuth.service.js";

// ============================================================
// Config
// ============================================================

const SIRH_ENABLED = process.env.SIRH_ENABLED === "true";
const SIRH_EMPLOYEES_PATH = "/api/personal/getEmployees";

// Campo `status` (raíz) de PLANTILLA en SIRH: 1 = activo, 2 = baja, 3 = propuesta.
// Regla de negocio (2026-11-30): SIAST solo trae / deja entrar a empleados con status 1.
export const SIRH_STATUS_ACTIVO = 1;

// ============================================================
// Estado de la última sincronización (en memoria)
// ============================================================

export interface SyncStatus {
  ultimaSync: Date | null;
  enProgreso: boolean;
  creados: number;
  actualizados: number;
  errores: number;
  totalRecibidos: number;
  totalValidos: number;
  desactivados: number;
  detalleErrores: { rfc: string; mensaje: string }[];
}

// Tope de detalles guardados para no inflar el status en memoria si falla media plantilla
const MAX_DETALLE_ERRORES = 100;

export const syncStatus: SyncStatus = {
  ultimaSync: null,
  enProgreso: false,
  creados: 0,
  actualizados: 0,
  errores: 0,
  totalRecibidos: 0,
  totalValidos: 0,
  desactivados: 0,
  detalleErrores: [],
};

// ============================================================
// Tipos del payload SIRH
// ============================================================

export interface SirhEmpleado {
  _id: string;
  RFC?: string;
  NOMBRES?: string;
  APE_PAT?: string;
  APE_MAT?: string;
  DEPARTAMENTO?: string;
  ADSCRIPCION?: string;
  NOMCATE?: string;
  EMAIL?: string;
  CURP?: string;
  NUMEMP?: number;
  NUMPLA?: number;
  NIVEL?: string;
  FECHA_INGRESO?: string;
  FECHA_NAC?: string;
  FECHA_NOMBRAMIENTO?: string;
  SANGRE?: string;
  SEXO?: string;
  // Único campo que el sync de SIRH → SIAST tiene permitido escribir sobre un
  // empleado ya existente (regla de negocio confirmada por el dueño del proyecto,
  // 2026-09-22): área, piso, puesto, departamento, etc. son decisiones que se
  // definen y cambian ÚNICAMENTE dentro de SIAST (ej. al editar perfil), nunca
  // desde SIRH.
  TEL_PERSONAL?: string;
  VACACIONES?: {
    PERIODO?: number;
    FECHA_VACACIONES?: string;
  };
  status?: number;
}

// ============================================================
// Mapeo DEPARTAMENTO → { areaId, piso }
// Empleados sin mapeo caen en FALLBACK (n3_secretaria)
// ============================================================

interface AreaMapping {
  areaId: string;
  piso: PisoEdificio;
}

const FALLBACK: AreaMapping = { areaId: "sin_asignar", piso: PisoEdificio.PB };

const DEPT_TO_AREA: Record<string, AreaMapping> = {
  // ─── PLANTA BAJA ────────────────────────────────────────────────────────────
  "DIRECCIÓN ADMINISTRATIVA": { areaId: "pb_unidad_administrativa", piso: PisoEdificio.PB },
  "DIRECCION ADMINISTRATIVA": { areaId: "pb_unidad_administrativa", piso: PisoEdificio.PB },
  "DIRECCIóN ADMINISTRATIVA": { areaId: "pb_unidad_administrativa", piso: PisoEdificio.PB },
  "DIRECCIÓN ADMINISTRATIVA. FISCALIA": {
    areaId: "pb_unidad_administrativa",
    piso: PisoEdificio.PB,
  },
  "UNIDAD ADMINISTRATIVA (ARCHIVO)": { areaId: "pb_archivo_general", piso: PisoEdificio.PB },
  TESORERÍA: { areaId: "pb_caja", piso: PisoEdificio.PB },
  TESORERIA: { areaId: "pb_caja", piso: PisoEdificio.PB },
  "SUBSECRETARÍA DE INGRESOS": { areaId: "pb_ingresos", piso: PisoEdificio.PB },
  "DIRECCIÓN DE INGRESOS Y RECAUDACIÓN": { areaId: "pb_ingresos", piso: PisoEdificio.PB },
  "DEPARTAMENTO DE CONTROL DE INGRESOS": { areaId: "pb_ingresos", piso: PisoEdificio.PB },
  "COORDINACIÓN TÉCNICA DE INGRESOS": { areaId: "pb_ingresos", piso: PisoEdificio.PB },
  "DEPARTAMENTO DE REGISTRO DE CONTRIBUYENTES": { areaId: "pb_ingresos", piso: PisoEdificio.PB },
  "DEPTO. DE CTRL.DE MOV.AL PADRON DE MPIOS": { areaId: "pb_ingresos", piso: PisoEdificio.PB },
  "COORDINACIÓN DE CENTROS INTEGRALES DE ATENCIÓN AL CONTRIBUYENTE": {
    areaId: "pb_atencion_ciudadana",
    piso: PisoEdificio.PB,
  },
  "COORDINACION DE CENTROS INTEGRALES DE ATENCION AL CONTRIBUYENTE": {
    areaId: "pb_atencion_ciudadana",
    piso: PisoEdificio.PB,
  },
  "CENTRO INTEGRAL DE ASESORÍA Y ATENCIÓN": {
    areaId: "pb_atencion_ciudadana",
    piso: PisoEdificio.PB,
  },
  "DEPARTAMENTO DE TRAMITACIÓN DE SOLICITUDES": {
    areaId: "pb_atencion_ciudadana",
    piso: PisoEdificio.PB,
  },
  "MODULO DE ATENCIÓN AL CONTRIBUYENTE DE OAXACA DE JUAREZ": {
    areaId: "pb_atencion_ciudadana",
    piso: PisoEdificio.PB,
  },
  "MóDULO DE ATENCIóN AL CONTRIBUYENTE DE OAXACA DE JUáREZ": {
    areaId: "pb_atencion_ciudadana",
    piso: PisoEdificio.PB,
  },
  "DEPARTAMENTO DE ENLACE Y COMUNICACIÓN": {
    areaId: "pb_atencion_ciudadana",
    piso: PisoEdificio.PB,
  },
  "DEPARTAMENTO DE ENLACE Y VERIFICACIÓN": {
    areaId: "pb_atencion_ciudadana",
    piso: PisoEdificio.PB,
  },

  // ─── NIVEL 1 ────────────────────────────────────────────────────────────────
  "OFICINA DEL SECRETARIO": { areaId: "n3_secretaria", piso: PisoEdificio.NIVEL_3 },
  "SECRETARIO DE FINANZAS": { areaId: "n3_secretaria", piso: PisoEdificio.NIVEL_3 },
  ASESORÍA: { areaId: "n3_secretaria", piso: PisoEdificio.NIVEL_3 },
  "COORDINACIÓN DE GIRAS Y PROTOCOLO": { areaId: "n3_secretaria", piso: PisoEdificio.NIVEL_3 },
  "DEPARTAMENTO DE PLANEACIÓN DE GIRAS": { areaId: "n3_secretaria", piso: PisoEdificio.NIVEL_3 },
  "DEPARTAMENTO DE PROTOCOLO Y LOGÍSTICA": { areaId: "n3_secretaria", piso: PisoEdificio.NIVEL_3 },
  "PERSONAL ADSCRITO A LA SECRETARÍA DE FINANZAS (HANGAR)": {
    areaId: "n3_secretaria",
    piso: PisoEdificio.NIVEL_3,
  },
  "CASA OFICIAL DE GOBIERNO": { areaId: "n3_secretaria", piso: PisoEdificio.NIVEL_3 },
  "SUBSECRETARÍA DE PLANEACIÓN E INVERSIÓN PÚBLICA": {
    areaId: "n1_subsec_planeacion",
    piso: PisoEdificio.NIVEL_1,
  },
  "DIRECCIÓN DE PLANEACIÓN ESTATAL": { areaId: "n1_subsec_planeacion", piso: PisoEdificio.NIVEL_1 },
  "COORDINACIÓN DE APOYO TÉCNICO PARA LA PLANEACIÓN E INVERSIÓN": {
    areaId: "n1_subsec_planeacion",
    piso: PisoEdificio.NIVEL_1,
  },
  "COORDINACIÓN DE PLANEACIÓN Y PROYECTOS DE INVERSIÓN": {
    areaId: "n1_subsec_planeacion",
    piso: PisoEdificio.NIVEL_1,
  },
  "DIRECCIÓN DE PROGRAMACIÓN DE LA INVERSIÓN PÚBLICA": {
    areaId: "n1_subsec_planeacion",
    piso: PisoEdificio.NIVEL_1,
  },
  'COORDINACIÓN DE PROGRAMACIÓN Y CONTROL DE LA INVERSIÓN PÚBLICA "A"': {
    areaId: "n1_subsec_planeacion",
    piso: PisoEdificio.NIVEL_1,
  },
  'COORDINACIÓN DE PROGRAMACIÓN Y CONTROL DE LA INVERSIÓN PÚBLICA "B"': {
    areaId: "n1_subsec_planeacion",
    piso: PisoEdificio.NIVEL_1,
  },
  "DEPARTAMENTO DE ASUNTOS JURÍDICOS": { areaId: "n1_juridico", piso: PisoEdificio.NIVEL_1 },
  "DIRECCIÓN DE NORMATIVIDAD Y ASUNTOS JURÍDICOS": {
    areaId: "n1_juridico",
    piso: PisoEdificio.NIVEL_1,
  },
  "PROCURADURÍA FISCAL": { areaId: "n1_juridico", piso: PisoEdificio.NIVEL_1 },
  "UNIDAD JURÍDICA": { areaId: "n1_juridico", piso: PisoEdificio.NIVEL_1 },
  "DIRECCIÓN DE LO CONTENCIOSO": { areaId: "n1_juridico", piso: PisoEdificio.NIVEL_1 },
  "DEPARTAMENTO DE JUICIOS Y RECURSOS": { areaId: "n1_juridico", piso: PisoEdificio.NIVEL_1 },
  "DEPARTAMENTO DE PROCEDIMIENTOS ADMINISTRATIVOS": {
    areaId: "n1_juridico",
    piso: PisoEdificio.NIVEL_1,
  },
  "DEPARTAMENTO DE NORMATIVIDAD": { areaId: "n1_juridico", piso: PisoEdificio.NIVEL_1 },
  "DEPARTAMENTO DE NORMATIVIDAD Y DESARROLLO METODOLÓGICO": {
    areaId: "n1_juridico",
    piso: PisoEdificio.NIVEL_1,
  },
  "SUBSECRETARÍA DE EGRESOS, CONTABILIDAD Y TESORERÍA": {
    areaId: "n3_secretaria",
    piso: PisoEdificio.NIVEL_3,
  },
  "UNIDAD TÉCNICA": { areaId: "n1_oficina_alterna", piso: PisoEdificio.NIVEL_1 },
  "UNIDAD DE INFORMES SOBRE EL ESTADO DE LA GESTIÓN PÚBLICA": {
    areaId: "n1_oficina_alterna",
    piso: PisoEdificio.NIVEL_1,
  },
  "CENTRO DE IMPLEMENTACIÓN,EVALUACIÓN Y SEGUIMIENTO DEL P.M.A.C": {
    areaId: "n1_oficina_alterna",
    piso: PisoEdificio.NIVEL_1,
  },

  // ─── NIVEL 2 ────────────────────────────────────────────────────────────────
  "OTORGAMIENTO DE SERVICIOS ADMINISTRATIVOS(DIRECCIÓN DE TECNOLOGÍAS DE LA INFORMACIÓN)": {
    areaId: "n2_informatica",
    piso: PisoEdificio.NIVEL_2,
  },
  "DEPARTAMENTO DE ADMINISTRACIÓN TRIBUTARIA": {
    areaId: "n2_recaudacion",
    piso: PisoEdificio.NIVEL_2,
  },
  "DEPARTAMENTO DE ADMINISTRACIóN TRIBUTARIA": {
    areaId: "n2_recaudacion",
    piso: PisoEdificio.NIVEL_2,
  },
  "DEPARTAMENTO DE ADMINISTRACION TRIBUTARIA": {
    areaId: "n2_recaudacion",
    piso: PisoEdificio.NIVEL_2,
  },
  "DEPARTAMENTO DE REGISTRO Y CONTROL DE CRÉDITOS": {
    areaId: "n2_recaudacion",
    piso: PisoEdificio.NIVEL_2,
  },
  "COORDINACIÓN DE COBRO COACTIVO": { areaId: "n2_recaudacion", piso: PisoEdificio.NIVEL_2 },
  "COORDINACIóN DE COBRO COACTIVO": { areaId: "n2_recaudacion", piso: PisoEdificio.NIVEL_2 },
  "COORDINACIÓN DE VISITAS DOMICILIARIAS": { areaId: "n2_recaudacion", piso: PisoEdificio.NIVEL_2 },
  "COORDINACIÓN DE REVISIÓN DE GABINETE Y MASIVA": {
    areaId: "n2_recaudacion",
    piso: PisoEdificio.NIVEL_2,
  },
  "COORDINACIóN DE REVISIÓN DE GABINETE Y MASIVA": {
    areaId: "n2_recaudacion",
    piso: PisoEdificio.NIVEL_2,
  },
  "COORDINACIóN DE REVISIóN DE GABINETE Y MASIVA": {
    areaId: "n2_recaudacion",
    piso: PisoEdificio.NIVEL_2,
  },
  "DEPARTAMENTO DE REVISIÓN DE GABINETE": { areaId: "n2_recaudacion", piso: PisoEdificio.NIVEL_2 },
  "DEPARTAMENTO DE VERIFICACIÓN Y REVISIÓN DE MASIVAS": {
    areaId: "n2_recaudacion",
    piso: PisoEdificio.NIVEL_2,
  },
  "DEPARTAMENTO DE VERIFICACIóN Y REVISIóN DE MASIVAS": {
    areaId: "n2_recaudacion",
    piso: PisoEdificio.NIVEL_2,
  },
  "DEPARTAMENTO DE CONTROL DE OBLIGACIONES": {
    areaId: "n2_recaudacion",
    piso: PisoEdificio.NIVEL_2,
  },
  "DEPARTAMENTO DE REVISIÓN DE DICTÁMENES": {
    areaId: "n2_recaudacion",
    piso: PisoEdificio.NIVEL_2,
  },
  "DEPARTAMENTO DE REVISIóN DE DICTáMENES": {
    areaId: "n2_recaudacion",
    piso: PisoEdificio.NIVEL_2,
  },
  "DEPARTAMENTO DE CONSULTAS, SOLICITUDES Y NOTIFICACIONES": {
    areaId: "n2_recaudacion",
    piso: PisoEdificio.NIVEL_2,
  },
  "DEPARTAMENTO DE CONSULTAS SOLICITUDES Y NOTIFICACIONES": {
    areaId: "n2_recaudacion",
    piso: PisoEdificio.NIVEL_2,
  },
  "DEPARTAMENTO DE REVISIÓN A RENGLONES ESPECÍFICOS": {
    areaId: "n2_recaudacion",
    piso: PisoEdificio.NIVEL_2,
  },
  "DEPARTAMENTO DE REVISIóN A RENGLONES ESPECíFICOS": {
    areaId: "n2_recaudacion",
    piso: PisoEdificio.NIVEL_2,
  },
  "DEPARTAMENTO DE AUDITORÍAS A PERSONAS FÍSICAS": {
    areaId: "n2_recaudacion",
    piso: PisoEdificio.NIVEL_2,
  },
  "DEPARTAMENTO DE AUDITORÍAS A PERSONAS MORALES": {
    areaId: "n2_recaudacion",
    piso: PisoEdificio.NIVEL_2,
  },
  "DEPARTAMENTO DE CONTROL Y EJECUCIÓN DE CRÉDITOS": {
    areaId: "n2_recaudacion",
    piso: PisoEdificio.NIVEL_2,
  },
  "DEPARTAMENTO DE SEGUIMIENTO DE CRÉDITOS": {
    areaId: "n2_recaudacion",
    piso: PisoEdificio.NIVEL_2,
  },
  "DIRECCIÓN DE AUDITORÍA E INSPECCIÓN FISCAL": {
    areaId: "n2_contraloria",
    piso: PisoEdificio.NIVEL_2,
  },
  "COORDINACIÓN DE AUDITORÍAS, ARMONIZACIÓN CONTABLE Y FINANCIERA": {
    areaId: "n2_contraloria",
    piso: PisoEdificio.NIVEL_2,
  },
  "DEPARTAMENTO DE REVISIÓN Y ANÁLISIS DEL SECTOR CENTRAL": {
    areaId: "n2_contraloria",
    piso: PisoEdificio.NIVEL_2,
  },
  "DEPARTAMENTO DE REVISIÓN Y ANÁLISIS DEL SECTOR PARAESTATAL": {
    areaId: "n2_contraloria",
    piso: PisoEdificio.NIVEL_2,
  },
  "DEPARTAMENTO DE ANÁLISIS Y ARMONIZACIÓN CONTABLE": {
    areaId: "n2_contraloria",
    piso: PisoEdificio.NIVEL_2,
  },
  "DEPARTAMENTO DE REVISIÓN Y ANÁLISIS CONTABLE DE LOS INGRESOS": {
    areaId: "n2_contraloria",
    piso: PisoEdificio.NIVEL_2,
  },
  "DEPARTAMENTO DE ATENCIÓN Y SEGUIMIENTO A LOS PROCESOS DE AUDITORÍAS": {
    areaId: "n2_contraloria",
    piso: PisoEdificio.NIVEL_2,
  },
  "DEPARTAMENTO DE REVISIÓN FINANCIERA": { areaId: "n2_contraloria", piso: PisoEdificio.NIVEL_2 },
  "DIRECCIÓN DE CONTABILIDAD GUBERNAMENTAL": { areaId: "n2_egresos", piso: PisoEdificio.NIVEL_2 },
  "DEPARTAMENTO DE RECURSOS FINANCIEROS": { areaId: "n2_egresos", piso: PisoEdificio.NIVEL_2 },
  "DEPARTAMENTO DE CONTROL DE FONDOS": { areaId: "n2_egresos", piso: PisoEdificio.NIVEL_2 },
  "DEPARTAMENTO DE DEUDA PÚBLICA": { areaId: "n2_egresos", piso: PisoEdificio.NIVEL_2 },
  "DEPARTAMENTO DE FIDEICOMISOS PÚBLICOS": { areaId: "n2_egresos", piso: PisoEdificio.NIVEL_2 },
  "DIRECCIÓN DE PRESUPUESTO": { areaId: "n2_egresos", piso: PisoEdificio.NIVEL_2 },
  "DIRECCION DE PRESUPUESTO": { areaId: "n2_egresos", piso: PisoEdificio.NIVEL_2 },
  "COORDINACIÓN DE GESTIÓN PRESUPUESTARIA": { areaId: "n2_egresos", piso: PisoEdificio.NIVEL_2 },
  "COORDINACIÓN DE CONTROL FINANCIERO": { areaId: "n2_egresos", piso: PisoEdificio.NIVEL_2 },
  "COORDINACIÓN DE PROCESAMIENTO DE CUENTAS POR LIQUIDAR CERTIFICADAS Y SEGUIMIENTO PRESUPUESTARIO A GASTO DE OPERACIÓN":
    { areaId: "n2_egresos", piso: PisoEdificio.NIVEL_2 },
  "COORDINACIÓN DE MONITOREO DEL GASTO": { areaId: "n2_egresos", piso: PisoEdificio.NIVEL_2 },
  "DEPARTAMENTO DE SEGUIMIENTO PRESUPUESTARIO A GASTO DE OPERACIÓN": {
    areaId: "n2_egresos",
    piso: PisoEdificio.NIVEL_2,
  },
  'DEPARTAMENTO DE GESTIÓN PRESUPUESTARIA "A"': {
    areaId: "n2_egresos",
    piso: PisoEdificio.NIVEL_2,
  },
  'DEPARTAMENTO DE GESTIÓN PRESUPUESTARIA "B"': {
    areaId: "n2_egresos",
    piso: PisoEdificio.NIVEL_2,
  },
  'DEPARTAMENTO DE PRESUPUESTO "A"': { areaId: "n2_egresos", piso: PisoEdificio.NIVEL_2 },
  'DEPARTAMENTO DE PRESUPUESTO "B"': { areaId: "n2_egresos", piso: PisoEdificio.NIVEL_2 },
  "DEPARTAMENTO DE POLÍTICA PRESUPUESTARIA": { areaId: "n2_egresos", piso: PisoEdificio.NIVEL_2 },
  "DEPARTAMENTO DE PLANEACIÓN Y EVALUACIÓN FINANCIERA": {
    areaId: "n2_egresos",
    piso: PisoEdificio.NIVEL_2,
  },
  "DEPARTAMENTO DE PROGRAMACIÓN DE MINISTRACIONES Y PAGOS": {
    areaId: "n2_egresos",
    piso: PisoEdificio.NIVEL_2,
  },
  "DEPARTAMENTO DE PROGRAMACIÓN FEDERAL Y ESTATAL": {
    areaId: "n2_egresos",
    piso: PisoEdificio.NIVEL_2,
  },
  "DEPARTAMENTO DE PROGRAMACIóN FEDERAL Y ESTATAL": {
    areaId: "n2_egresos",
    piso: PisoEdificio.NIVEL_2,
  },
  "DEPARTAMENTO DE PROGRAMAS FEDERALES": { areaId: "n2_egresos", piso: PisoEdificio.NIVEL_2 },
  'DEPARTAMENTO DE PROCEMIENTO DE CUENTAS POR LIQUIDAR CERTIFICADAS DE GASTO DE OPERACIÓN "A"': {
    areaId: "n2_egresos",
    piso: PisoEdificio.NIVEL_2,
  },
  'DEPARTAMENTO DE PROCESAMIENTO DE CUENTAS POR LIQUIDAR CERTIFICADAS DE GASTO DE OPERACIÓN "B"': {
    areaId: "n2_egresos",
    piso: PisoEdificio.NIVEL_2,
  },
  "DEPARTAMENTO DE PROCESAMIENTO DE CUENTAS POR LIQUIDAR CERTIFICADAS DE INVERSIÓN PÚBLICA": {
    areaId: "n2_egresos",
    piso: PisoEdificio.NIVEL_2,
  },
  "DEPARTAMENTO DE PROCESAMIENTO Y ANÁLISIS DE LA INFORMACIÓN": {
    areaId: "n2_egresos",
    piso: PisoEdificio.NIVEL_2,
  },
  "DEPARTAMENTO DE RECURSOS HUMANOS": { areaId: "n2_nominas", piso: PisoEdificio.NIVEL_2 },
  "DEPARTAMENTO DE CAPACITACIÓN Y ASISTENCIA TÉCNICA": {
    areaId: "n2_nominas",
    piso: PisoEdificio.NIVEL_2,
  },
  "DEPARTAMENTO DE SEGUIMIENTO ADMINISTRATIVO": {
    areaId: "n2_nominas",
    piso: PisoEdificio.NIVEL_2,
  },
  "DEPARTAMENTO DE SERVICIOS GENERALES": { areaId: "n2_almacen", piso: PisoEdificio.NIVEL_2 },
  "DEPARTAMENTO DE RECURSOS MATERIALES": { areaId: "n2_almacen", piso: PisoEdificio.NIVEL_2 },
  "DEPARTAMENTO DE GESTIÓN Y CONTROL DE FORMAS OFICIALES VALORADAS": {
    areaId: "n2_almacen",
    piso: PisoEdificio.NIVEL_2,
  },
};

// ============================================================
// Helpers internos
// ============================================================

export function mapearArea(departamento: string | undefined): AreaMapping {
  if (!departamento) return FALLBACK;
  return DEPT_TO_AREA[departamento] ?? FALLBACK;
}

export function buildEmpleadoData(emp: SirhEmpleado) {
  const rfc = (emp.RFC ?? "").toUpperCase().trim();
  const nombre = (emp.NOMBRES ?? "").trim();
  const apePat = (emp.APE_PAT ?? "").trim();
  const apeMat = (emp.APE_MAT ?? "").trim();
  const apellidos = [apePat, apeMat].filter(Boolean).join(" ");
  const nombreCompleto = [nombre, apellidos].filter(Boolean).join(" ");
  const departamento = (emp.DEPARTAMENTO ?? "").trim() || undefined;
  const puesto = (emp.NOMCATE ?? "").trim() || undefined;
  const email = emp.EMAIL ? emp.EMAIL.trim() || undefined : undefined;
  const { areaId, piso } = mapearArea(emp.DEPARTAMENTO);

  const adscripcion = (emp.ADSCRIPCION ?? "").trim() || undefined;
  const sirhId = emp._id ? String(emp._id).trim() || undefined : undefined;
  const curp = emp.CURP ? emp.CURP.trim() || undefined : undefined;
  const numEmpleado =
    emp.NUMEMP != null ? parseInt(String(emp.NUMEMP), 10) || undefined : undefined;
  const numPlaza = emp.NUMPLA != null ? parseInt(String(emp.NUMPLA), 10) || undefined : undefined;
  const nivel = emp.NIVEL ? emp.NIVEL.trim() || undefined : undefined;
  const fechaIngreso = emp.FECHA_INGRESO ? new Date(emp.FECHA_INGRESO) : undefined;
  const grupoSangre = emp.SANGRE ? emp.SANGRE.trim() || undefined : undefined;
  const sexo = emp.SEXO ? emp.SEXO.trim() || undefined : undefined;
  const vacacionesPeriodo =
    emp.VACACIONES?.PERIODO != null
      ? parseInt(String(emp.VACACIONES.PERIODO), 10) || undefined
      : undefined;
  // VarChar(20) en DB — SIRH a veces manda timestamp completo en vez de fecha corta; truncar
  // en vez de dejar que prisma.empleado.create() truene toda la sincronización de ese registro.
  const vacacionesFecha = emp.VACACIONES?.FECHA_VACACIONES
    ? emp.VACACIONES.FECHA_VACACIONES.trim().slice(0, 20) || undefined
    : undefined;
  const telefono = emp.TEL_PERSONAL ? emp.TEL_PERSONAL.trim() || undefined : undefined;

  return {
    rfc,
    nombre,
    apellidos,
    nombreCompleto,
    departamento,
    adscripcion,
    puesto,
    email,
    areaId,
    piso,
    sirhId,
    curp,
    numEmpleado,
    numPlaza,
    nivel,
    fechaIngreso,
    grupoSangre,
    sexo,
    vacacionesPeriodo,
    vacacionesFecha,
    telefono,
  };
}

// `GET /api/personal/getemployee/:rfc` de SIRH regresa un ARREGLO, no un objeto:
// busca por prefijo (`^RFC`) en RFC o CURP dentro de PLANTILLA, PLANTILLA_FORANEA
// y GAFETES_TEMPO, así que puede traer varios registros. Elegimos el correcto:
// por `_id` exacto si lo tenemos, si no por RFC exacto. Nunca "el primero".
export function elegirEmpleadoSirh(
  data: unknown,
  criterio: { sirhId?: string; rfc?: string },
): SirhEmpleado | null {
  const lista = (Array.isArray(data) ? data : data ? [data] : []) as SirhEmpleado[];
  const conDatos = lista.filter((e) => e && typeof e === "object" && e._id);

  if (criterio.sirhId) {
    return conDatos.find((e) => String(e._id) === criterio.sirhId) ?? null;
  }
  if (criterio.rfc) {
    const rfcUp = criterio.rfc.toUpperCase().trim();
    return conDatos.find((e) => e.RFC?.toUpperCase().trim() === rfcUp) ?? null;
  }
  return null;
}

export async function resolveAreaId(areaId: string): Promise<AreaMapping> {
  const exists = await prisma.areaEdificio.findFirst({ where: { id: areaId, activo: true } });
  if (exists) return { areaId, piso: exists.piso };
  // Área no existe todavía — degradar a fallback
  console.warn(`[SIRH] areaId '${areaId}' no existe en DB → degradando a 'sin_asignar'`);
  return FALLBACK;
}

// Datos que el sync de SIRH → SIAST tiene permitido escribir sobre un empleado
// YA EXISTENTE. Regla de negocio confirmada por el dueño del proyecto
// (2026-09-22): SIRH solo actualiza el teléfono. Nombre, puesto, departamento,
// adscripción, área, piso, etc. son decisiones que se definen y cambian
// ÚNICAMENTE dentro de SIAST (ej. al editar perfil) y jamás deben pisarse desde
// SIRH. `sirhId` se incluye solo para completar el enlace de identidad cuando
// el empleado se encontró por RFC y aún no lo tenía.
function buildUpdateData(safeData: ReturnType<typeof buildEmpleadoData>, incluirSirhId: boolean) {
  const update: Record<string, unknown> = {
    sincronizadoSIRH: true,
    activo: true,
  };
  if (safeData.telefono) update.telefono = safeData.telefono;
  if (incluirSirhId && safeData.sirhId) update.sirhId = safeData.sirhId;
  return update;
}

// El RFC es la identidad del empleado en SIAST (con él entra y a él están ligadas sus
// solicitudes, sesiones y notificaciones), así que el emparejamiento con SIRH es por
// RFC. `sirhId` solo se usa como enlace, y si apunta a otra persona NO se escribe nada:
// antes el sync emparejaba por sirhId y, con enlaces cruzados, dejaba a un empleado con
// el nombre/teléfono de otro (nombres "invertidos" entre dos RFC). Esos casos se
// corrigen con `scripts/reconciliar-sirh.ts`.
async function upsertEmpleado(
  data: ReturnType<typeof buildEmpleadoData>,
): Promise<"created" | "updated" | "conflicto"> {
  const porRfc = await prisma.empleado.findUnique({ where: { rfc: data.rfc } });

  if (porRfc) {
    // ¿El sirhId de SIRH ya lo tiene OTRA fila? Entonces hay identidad cruzada: no tocar.
    const duenoSirhId =
      data.sirhId && data.sirhId !== porRfc.sirhId
        ? await prisma.empleado.findUnique({ where: { sirhId: data.sirhId } })
        : null;
    if (duenoSirhId) {
      console.warn(
        `[SIRH] Identidad cruzada: sirhId=${data.sirhId} (RFC ${data.rfc} en SIRH) está ligado en SIAST al RFC ${duenoSirhId.rfc} — sin cambios, correr reconciliar-sirh`,
      );
      return "conflicto";
    }
    // Mismo RFC: es la misma persona. Se (re)enlaza sirhId (p. ej. reingreso con
    // registro nuevo en SIRH) y se actualiza el teléfono.
    await prisma.empleado.update({
      where: { id: porRfc.id },
      data: buildUpdateData(data, data.sirhId !== porRfc.sirhId),
    });
    return "updated";
  }

  // RFC nuevo en SIAST, pero su sirhId ya lo tiene otra fila con otro RFC (RFC
  // corregido en SIRH o enlace cruzado): no crear duplicado ni pisar al otro.
  if (data.sirhId) {
    const porSirhId = await prisma.empleado.findUnique({ where: { sirhId: data.sirhId } });
    if (porSirhId) {
      console.warn(
        `[SIRH] RFC ${data.rfc} no existe en SIAST pero su sirhId=${data.sirhId} está ligado al RFC ${porSirhId.rfc} — sin cambios, correr reconciliar-sirh`,
      );
      return "conflicto";
    }
  }

  // Alta nueva: verificar que el areaId mapeado existe; si no, degradar a fallback
  const resolved = await resolveAreaId(data.areaId);
  await prisma.empleado.create({
    data: { ...data, areaId: resolved.areaId, piso: resolved.piso, sincronizadoSIRH: true, activo: true },
  });
  return "created";
}

// ============================================================
// Fetch todos los empleados desde SIRH
// ============================================================

export async function fetchAllEmployees(): Promise<SirhEmpleado[]> {
  const resp = await sirhFetch(SIRH_EMPLOYEES_PATH);
  if (!resp.ok) {
    throw new Error(`SIRH respondio ${resp.status} ${resp.statusText}`);
  }
  return resp.json() as Promise<SirhEmpleado[]>;
}

// ============================================================
// Sincronización completa — llamada al arrancar la API
// ============================================================

// Candados para no desactivar en masa por una respuesta incompleta de SIRH: se omite
// la desactivación si SIRH trae muchos menos activos que los que hay en SIAST o si
// saldría una proporción anormal de empleados.
const MIN_PROPORCION_ACTIVOS_SIRH = 0.9;
const MAX_PROPORCION_A_DESACTIVAR = 0.05;

async function desactivarAusentesDeSirh(rfcsActivos: Set<string>): Promise<number> {
  try {
    const where = {
      activo: true,
      sincronizadoSIRH: true,
      esHonorarios: false,
      rfc: { notIn: [...rfcsActivos] },
    };
    const activosSiast = await prisma.empleado.count({
      where: { activo: true, sincronizadoSIRH: true, esHonorarios: false },
    });
    if (rfcsActivos.size < activosSiast * MIN_PROPORCION_ACTIVOS_SIRH) {
      console.warn(
        `[SIRH] Desactivación omitida: SIRH trae ${rfcsActivos.size} activos y SIAST tiene ${activosSiast} (respuesta posiblemente incompleta)`,
      );
      return 0;
    }
    const ausentes = await prisma.empleado.findMany({ where, select: { rfc: true } });
    if (ausentes.length > activosSiast * MAX_PROPORCION_A_DESACTIVAR) {
      console.warn(
        `[SIRH] Desactivación omitida: saldrían ${ausentes.length} de ${activosSiast} empleados (más del ${MAX_PROPORCION_A_DESACTIVAR * 100}%) — revisar SIRH`,
      );
      return 0;
    }
    if (ausentes.length === 0) return 0;
    const r = await prisma.empleado.updateMany({
      where: { ...where, rfc: { in: ausentes.map((a) => a.rfc) } },
      data: { activo: false },
    });
    console.log(
      `[SIRH] Desactivados (ya no activos en PLANTILLA): ${r.count} — ${ausentes.map((a) => a.rfc).join(", ")}`,
    );
    return r.count;
  } catch (err) {
    console.error("[SIRH] Error al desactivar empleados ausentes de SIRH:", err);
    return 0;
  }
}

export async function syncEmpleados(): Promise<void> {
  if (!SIRH_ENABLED) return;
  if (syncStatus.enProgreso) {
    console.log("[SIRH] Sync ya en progreso — omitida");
    return;
  }

  syncStatus.enProgreso = true;
  console.log("[SIRH] Iniciando sincronizacion de empleados...");
  console.log(
    `[SIRH] URL: ${process.env.SIRH_BASE_URL ?? "http://localhost:3000"}${SIRH_EMPLOYEES_PATH}`,
  );

  let todos: SirhEmpleado[];
  try {
    todos = await fetchAllEmployees();
  } catch (err) {
    console.error("[SIRH] No se pudo conectar con SIRH — sync omitida:", (err as Error).message);
    syncStatus.enProgreso = false;
    return;
  }

  console.log(`[SIRH] Registros recibidos: ${todos.length}`);

  const validos = todos.filter(
    (e) => e.RFC && e.RFC.length === 13 && e.status === SIRH_STATUS_ACTIVO,
  );
  console.log(`[SIRH] Validos (RFC=13, status=1): ${validos.length}`);

  let creados = 0;
  let actualizados = 0;
  let errores = 0;
  const detalleErrores: { rfc: string; mensaje: string }[] = [];

  // Procesar en lotes paralelos de 10 para acelerar la sync (~10x más rápido)
  const BATCH_SIZE = 10;
  for (let i = 0; i < validos.length; i += BATCH_SIZE) {
    const lote = validos.slice(i, i + BATCH_SIZE);
    const resultados = await Promise.allSettled(
      lote.map((emp) => upsertEmpleado(buildEmpleadoData(emp))),
    );
    for (let j = 0; j < resultados.length; j++) {
      const r = resultados[j];
      if (r.status === "fulfilled") {
        if (r.value === "created") creados++;
        else if (r.value === "updated") actualizados++;
        else {
          errores++;
          if (detalleErrores.length < MAX_DETALLE_ERRORES) {
            detalleErrores.push({
              rfc: lote[j].RFC ?? "?",
              mensaje: "Identidad cruzada con otro empleado (sirhId) — revisar con reconciliar-sirh",
            });
          }
        }
      } else {
        errores++;
        // Los errores de Prisma vienen en un bloque multilínea con el código fuente
        // citado; la línea útil del motivo real es la última no vacía, no la primera.
        const lineas = (r.reason?.message ?? String(r.reason))
          .split("\n")
          .map((l: string) => l.trim())
          .filter(Boolean);
        const mensaje = lineas[lineas.length - 1] ?? "Error desconocido";
        console.error(`[SIRH] Error con RFC ${lote[j].RFC}:`, r.reason?.message);
        if (detalleErrores.length < MAX_DETALLE_ERRORES) {
          detalleErrores.push({ rfc: lote[j].RFC ?? "?", mensaje });
        }
      }
    }
  }

  // Quien ya no está con status 1 en PLANTILLA se desactiva en SIAST (no puede entrar
  // por RFC): baja (2), propuesta (3) o, el caso común, su plaza quedó VACANTE o la
  // ocupa otra persona y su RFC simplemente ya no aparece. Solo empleados que vinieron
  // de SIRH (sincronizadoSIRH); el personal por honorarios no se toca. Reingreso:
  // si el RFC vuelve con status 1, el upsert de arriba lo reactiva.
  const rfcsActivos = new Set(validos.map((e) => e.RFC!.toUpperCase().trim()));
  const desactivados = await desactivarAusentesDeSirh(rfcsActivos);

  syncStatus.ultimaSync = new Date();
  syncStatus.enProgreso = false;
  syncStatus.desactivados = desactivados;
  syncStatus.creados = creados;
  syncStatus.actualizados = actualizados;
  syncStatus.errores = errores;
  syncStatus.totalRecibidos = todos.length;
  syncStatus.totalValidos = validos.length;
  syncStatus.detalleErrores = detalleErrores;

  console.log(
    `[SIRH] Sync completada — creados: ${creados}, actualizados: ${actualizados}, errores: ${errores}`,
  );
}

// ============================================================
// Búsqueda individual por RFC — llamada en login-rfc
// Usa el endpoint específico para no descargar toda la plantilla
// ============================================================

export async function fetchEmpleadoByRfc(rfc: string): Promise<boolean> {
  if (!SIRH_ENABLED) return false;

  const rfcUp = rfc.toUpperCase().trim();

  let emp: SirhEmpleado | null = null;
  try {
    const resp = await sirhFetch(`/api/personal/getemployee/${encodeURIComponent(rfcUp)}`);
    if (resp.ok) {
      const data = await resp.json();
      // getemployee puede traer varios registros del mismo RFC (p. ej. una baja y un
      // reingreso): preferir el activo.
      const lista = (Array.isArray(data) ? data : data ? [data] : []) as SirhEmpleado[];
      emp =
        lista.find(
          (e) => e?.RFC?.toUpperCase().trim() === rfcUp && e.status === SIRH_STATUS_ACTIVO,
        ) ?? elegirEmpleadoSirh(data, { rfc: rfcUp });
    } else if (resp.status !== 404) {
      console.warn(
        `[SIRH] Error ${resp.status} buscando RFC ${rfcUp} — intentando con plantilla completa`,
      );
    }
  } catch (err) {
    console.warn(
      `[SIRH] Error al buscar RFC ${rfcUp} por endpoint individual:`,
      (err as Error).message,
    );
  }

  // Fallback: buscar en la plantilla completa si el endpoint individual falló
  if (!emp) {
    try {
      const todos = await fetchAllEmployees();
      const delRfc = todos.filter((e) => e.RFC?.toUpperCase().trim() === rfcUp);
      emp = delRfc.find((e) => e.status === SIRH_STATUS_ACTIVO) ?? delRfc[0] ?? null;
    } catch (err) {
      console.warn(`[SIRH] No se pudo consultar SIRH para RFC ${rfcUp}:`, (err as Error).message);
      return false;
    }
  }

  if (!emp) {
    console.log(`[SIRH] RFC ${rfcUp} no encontrado en SIRH`);
    return false;
  }

  // Solo status 1 (activo). Baja / propuesta no se importan ni se reactivan.
  if (emp.status !== SIRH_STATUS_ACTIVO) {
    console.log(
      `[SIRH] RFC ${rfcUp} con status ${emp.status ?? "?"} en SIRH (no activo) — omitido`,
    );
    return false;
  }

  try {
    const result = await upsertEmpleado(buildEmpleadoData(emp));
    if (result === "conflicto") return false;
    console.log(
      `[SIRH] RFC ${rfcUp} ${result === "created" ? "importado desde SIRH" : "actualizado desde SIRH"}`,
    );
    return true;
  } catch (err) {
    console.error(`[SIRH] Error al guardar RFC ${rfcUp}:`, (err as Error).message);
    return false;
  }
}

// ============================================================
// updateEmployee de SIRH hace `$set: {...data}` de TODO lo que
// mandamos, y su controller fuerza FECHA_NAC/FECHA_INGRESO/
// FECHA_NOMBRAMIENTO a null si no vienen en el body (bug de su
// lado — no es un $set parcial seguro). Para no borrar esas 3
// fechas en cada actualización de teléfono/correo, las leemos
// primero y las reenviamos tal cual junto con el campo nuevo.
//
// Si no se pueden leer (error, 403/404, registro no encontrado),
// regresa null y NO se debe llamar a updateEmployee: mandar el
// update sin fechas equivale a borrarlas.
// ============================================================

interface FechasSirh {
  FECHA_NAC: string | null;
  FECHA_INGRESO: string | null;
  FECHA_NOMBRAMIENTO: string | null;
}

async function fetchFechasParaPreservar(rfc: string, sirhId: string): Promise<FechasSirh | null> {
  try {
    const resp = await sirhFetch(`/api/personal/getemployee/${encodeURIComponent(rfc)}`);
    if (!resp.ok) {
      console.error(
        `[SIRH] No se pudieron leer fechas a preservar para RFC ${rfc} — getemployee respondió ${resp.status}`,
      );
      return null;
    }
    const emp = elegirEmpleadoSirh(await resp.json(), { sirhId });
    if (!emp) {
      console.error(
        `[SIRH] getemployee de RFC ${rfc} no trajo el registro con sirhId ${sirhId} — no se pueden preservar fechas`,
      );
      return null;
    }
    // Se mandan explícitas (también si son null) para que SIRH las deje igual.
    return {
      FECHA_NAC: emp.FECHA_NAC ?? null,
      FECHA_INGRESO: emp.FECHA_INGRESO ?? null,
      FECHA_NOMBRAMIENTO: emp.FECHA_NOMBRAMIENTO ?? null,
    };
  } catch (err) {
    console.error(
      `[SIRH] No se pudieron leer fechas a preservar para RFC ${rfc}:`,
      (err as Error).message,
    );
    return null;
  }
}

// ============================================================
// Actualiza un solo campo de contacto en SIRH (TEL_PERSONAL o
// EMAIL) reenviando las fechas para que no se borren.
// ============================================================

async function actualizarCampoEnSirh(
  rfc: string,
  sirhId: string,
  campo: "TEL_PERSONAL" | "EMAIL",
  valor: string,
): Promise<boolean> {
  if (!SIRH_ENABLED) return false;

  try {
    const fechas = await fetchFechasParaPreservar(rfc, sirhId);
    if (!fechas) {
      console.error(
        `[SIRH] ${campo} NO enviado a SIRH (sirhId ${sirhId}) — sin fechas que preservar, se cancela para no borrarlas`,
      );
      return false;
    }

    const resp = await sirhFetch("/api/personal/updateEmployee", {
      method: "POST",
      body: JSON.stringify({
        data: {
          _id: sirhId,
          [campo]: valor,
          ...fechas,
        },
      }),
    });

    if (resp.ok) {
      console.log(`[SIRH] ${campo} actualizado para sirhId ${sirhId} → ${valor}`);
      return true;
    }

    const body = await resp.text().catch(() => "");
    console.error(
      `[SIRH] FALLO al actualizar ${campo} (sirhId ${sirhId}) — updateEmployee respondió ${resp.status}: ${body}`,
    );
    return false;
  } catch (err) {
    console.error(
      `[SIRH] FALLO al actualizar ${campo} (sirhId ${sirhId}):`,
      (err as Error).message,
    );
    return false;
  }
}

// Se llama cuando el empleado confirma o cambia su teléfono (primer acceso / perfil)
export function updateTelefonoEnSirh(
  rfc: string,
  sirhId: string,
  telefono: string,
): Promise<boolean> {
  return actualizarCampoEnSirh(rfc, sirhId, "TEL_PERSONAL", telefono);
}

// Se llama cuando el empleado confirma o cambia su correo (primer acceso / perfil)
export function updateEmailEnSirh(rfc: string, sirhId: string, email: string): Promise<boolean> {
  return actualizarCampoEnSirh(rfc, sirhId, "EMAIL", email);
}
