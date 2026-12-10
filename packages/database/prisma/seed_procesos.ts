import { PrismaClient, SubcategoriaTicket } from "@prisma/client";

/**
 * Tipo local — equivalente al ProcesoInfo eliminado de @stf/shared.
 * seed_procesos.ts es autónomo: no depende de ningún export de @stf/shared.
 */
type ProcesoSeedInfo = {
  nombre: string;
  tipoFlujo: "DIRECTO" | "SECUENCIAL" | "PENDIENTE";
  descripcion?: string;
  pasos: Array<{
    orden: number;
    rolRequerido: string;
    nombre: string;
    descripcion?: string;
    registraUnidades?: boolean;
    labelUnidades?: string;
  }>;
};

/**
 * Mapa local de procesos — clave: "SUBCATEGORIA" o "SUBCATEGORIA:SUBTIPO".
 * Refleja exactamente el antiguo PROCESO_MAP de @stf/shared.
 */
// Restablecimientos de acceso: el técnico confirma la identidad antes (decisión 2026-12-10)
const VERIFICAR_IDENTIDAD =
  "Antes de restablecer, confirma que quien lo pide es el titular de la cuenta (llamada a su extensión o credencial).";

const PROCESO_SEED_MAP: Record<string, ProcesoSeedInfo> = {
  // EQUIPOS_DISPOSITIVOS
  "EQUIPOS_DISPOSITIVOS:EQUIPO_NUEVO_CON_RED": {
    nombre: "Equipo nuevo / configuración inicial (con red)",
    tipoFlujo: "SECUENCIAL",
    pasos: [
      { orden: 1, rolRequerido: "TECNICO_TI", nombre: "Configuración de equipo por Soporte TI" },
      { orden: 2, rolRequerido: "TECNICO_REDES", nombre: "Alta en red por Redes" },
    ],
  },
  "EQUIPOS_DISPOSITIVOS:EQUIPO_NUEVO_SIN_RED": {
    nombre: "Equipo nuevo / configuración inicial (sin red)",
    tipoFlujo: "DIRECTO",
    pasos: [
      { orden: 1, rolRequerido: "TECNICO_TI", nombre: "Configuración de equipo por Soporte TI" },
    ],
  },
  "EQUIPOS_DISPOSITIVOS:REINSTALACION_FORMATEO": {
    nombre: "Reinstalación y formateo",
    tipoFlujo: "SECUENCIAL",
    pasos: [
      { orden: 1, rolRequerido: "TECNICO_TI", nombre: "Reinstalación / formateo por Soporte TI" },
      { orden: 2, rolRequerido: "TECNICO_REDES", nombre: "Alta en red por Redes" },
    ],
  },
  "EQUIPOS_DISPOSITIVOS:FALLA_IMPRESORA": {
    nombre: "Falla de impresora",
    tipoFlujo: "DIRECTO",
    pasos: [
      { orden: 1, rolRequerido: "TECNICO_TI", nombre: "Diagnóstico y reparación por Soporte TI" },
    ],
  },
  "EQUIPOS_DISPOSITIVOS:INSTALAR_SOFTWARE": {
    nombre: "Instalación de software",
    tipoFlujo: "DIRECTO",
    pasos: [
      { orden: 1, rolRequerido: "TECNICO_TI", nombre: "Instalación de software por Soporte TI" },
    ],
  },
  "EQUIPOS_DISPOSITIVOS:IMPRESORA_NUEVA_EN_RED": {
    nombre: "Impresora nueva en red",
    tipoFlujo: "SECUENCIAL",
    descripcion:
      "Redes agrega la impresora a la red; Soporte TI instala controladores en cada PC que la requiera. Cada PC instalada cuenta como unidad de servicio.",
    pasos: [
      { orden: 1, rolRequerido: "TECNICO_REDES", nombre: "Alta de impresora en red por Redes" },
      {
        orden: 2,
        rolRequerido: "TECNICO_TI",
        nombre: "Instalación de controladores en PCs",
        descripcion:
          "Soporte TI instala la impresora en cada PC que la requiera. Registrar el número de PCs atendidas.",
        registraUnidades: true,
        labelUnidades: "PCs con impresora instalada",
      },
    ],
  },
  "EQUIPOS_DISPOSITIVOS:MANTENIMIENTO_PREVENTIVO": {
    nombre: "Mantenimiento preventivo",
    tipoFlujo: "DIRECTO",
    pasos: [
      { orden: 1, rolRequerido: "TECNICO_TI", nombre: "Mantenimiento preventivo por Soporte TI" },
    ],
  },
  "EQUIPOS_DISPOSITIVOS:MANTENIMIENTO_CORRECTIVO": {
    nombre: "Mantenimiento correctivo",
    tipoFlujo: "DIRECTO",
    descripcion:
      "Si se requiere pieza de repuesto o garantía, escala a Recursos Materiales (pendiente de vincular).",
    pasos: [
      {
        orden: 1,
        rolRequerido: "TECNICO_TI",
        nombre: "Diagnóstico y reparación correctiva por Soporte TI",
      },
    ],
  },
  // RED_INTERNET
  "RED_INTERNET:SIN_ACCESO_INTERNET": {
    nombre: "Sin acceso a internet",
    tipoFlujo: "DIRECTO",
    pasos: [
      {
        orden: 1,
        rolRequerido: "TECNICO_REDES",
        nombre: "Diagnóstico y restauración de acceso por Redes",
      },
    ],
  },
  "RED_INTERNET:SOLICITUD_ACCESO_INTERNET": {
    nombre: "Solicitud de acceso a internet",
    tipoFlujo: "DIRECTO",
    pasos: [
      { orden: 1, rolRequerido: "TECNICO_REDES", nombre: "Alta de acceso a internet por Redes" },
    ],
  },
  "RED_INTERNET:SOPORTE_DOMINIO": {
    nombre: "Soporte sobre dominio",
    tipoFlujo: "DIRECTO",
    pasos: [{ orden: 1, rolRequerido: "TECNICO_REDES", nombre: "Soporte de dominio por Redes" }],
  },
  // CUENTAS_DOMINIO
  "CUENTAS_DOMINIO:CREACION_USUARIO": {
    nombre: "Alta de usuario de dominio (personal de nuevo ingreso)",
    tipoFlujo: "DIRECTO",
    pasos: [
      {
        orden: 1,
        rolRequerido: "TECNICO_REDES",
        nombre: "Creación de usuario de dominio por Redes",
      },
    ],
  },
  "CUENTAS_DOMINIO:RESTABLECER_CONTRASENA_DOMINIO": {
    nombre: "Restablecer contraseña de dominio",
    tipoFlujo: "DIRECTO",
    pasos: [
      {
        orden: 1,
        rolRequerido: "TECNICO_REDES",
        nombre: "Confirmar identidad del titular y restablecer contraseña de dominio",
        descripcion: VERIFICAR_IDENTIDAD,
      },
    ],
  },
  "CUENTAS_DOMINIO:ERROR_INICIO_SESION_DOMINIO": {
    nombre: "Error al iniciar sesión con cuenta de dominio",
    tipoFlujo: "DIRECTO",
    pasos: [{ orden: 1, rolRequerido: "TECNICO_REDES", nombre: "Atención de cuenta de dominio" }],
  },
  // TELEFONIA_CONMUTADOR — Telefonía / Conmutador, lo atiende Redes (1 paso)
  "TELEFONIA_CONMUTADOR:SOLICITUD_EXTENSION": {
    nombre: "Solicitud de extensión nueva",
    tipoFlujo: "DIRECTO",
    pasos: [{ orden: 1, rolRequerido: "TECNICO_REDES", nombre: "Atención de telefonía por Redes" }],
  },
  "TELEFONIA_CONMUTADOR:CAMBIO_TITULAR_EXTENSION": {
    nombre: "Cambio de titular de extensión",
    tipoFlujo: "DIRECTO",
    pasos: [{ orden: 1, rolRequerido: "TECNICO_REDES", nombre: "Atención de telefonía por Redes" }],
  },
  "TELEFONIA_CONMUTADOR:FALLA_EXTENSION": {
    nombre: "Falla en extensión o teléfono",
    tipoFlujo: "DIRECTO",
    pasos: [{ orden: 1, rolRequerido: "TECNICO_REDES", nombre: "Atención de telefonía por Redes" }],
  },
  "TELEFONIA_CONMUTADOR:CAMBIO_PRIVILEGIOS_MARCACION": {
    nombre: "Cambio de privilegios de marcación",
    tipoFlujo: "DIRECTO",
    pasos: [{ orden: 1, rolRequerido: "TECNICO_REDES", nombre: "Atención de telefonía por Redes" }],
  },
  // Revisiones (respuesta "No sé" en las preguntas guía): Soporte TI evalúa y reclasifica
  "EQUIPOS_DISPOSITIVOS:REVISION_IMPRESORA": {
    nombre: "Revisión de impresora",
    tipoFlujo: "DIRECTO",
    pasos: [{ orden: 1, rolRequerido: "TECNICO_TI", nombre: "Revisión en sitio por Soporte TI" }],
  },
  "EQUIPOS_DISPOSITIVOS:REVISION_EQUIPO": {
    nombre: "Revisión de computadora",
    tipoFlujo: "DIRECTO",
    pasos: [{ orden: 1, rolRequerido: "TECNICO_TI", nombre: "Revisión en sitio por Soporte TI" }],
  },
  // RED_INTERNET — fallback subcategoría completa (sin subTipo)
  RED_INTERNET: {
    nombre: "Red / Internet",
    tipoFlujo: "DIRECTO",
    pasos: [{ orden: 1, rolRequerido: "TECNICO_REDES", nombre: "Atención por Redes" }],
  },
  // CUENTAS_DOMINIO — fallback subcategoría completa (sin subTipo)
  CUENTAS_DOMINIO: {
    nombre: "Cuentas y dominio",
    tipoFlujo: "DIRECTO",
    pasos: [
      { orden: 1, rolRequerido: "TECNICO_REDES", nombre: "Gestión de cuenta/dominio por Redes" },
    ],
  },
  // CORREO_OUTLOOK — Correo Institucional, lo atiende Soporte TI (1 paso)
  CORREO_OUTLOOK: {
    nombre: "Correo institucional (general)",
    tipoFlujo: "DIRECTO",
    descripcion: "Atención general del correo institucional por Soporte TI.",
    pasos: [
      {
        orden: 1,
        rolRequerido: "TECNICO_TI",
        nombre: "Atención de correo institucional por Soporte TI",
      },
    ],
  },
  "CORREO_OUTLOOK:CREACION_CORREO": {
    nombre: "Creación de correo institucional",
    tipoFlujo: "DIRECTO",
    pasos: [
      {
        orden: 1,
        rolRequerido: "TECNICO_TI",
        nombre: "Atención de correo institucional por Soporte TI",
      },
    ],
  },
  "CORREO_OUTLOOK:MODIFICACION_CORREO": {
    nombre: "Modificación de correo institucional",
    tipoFlujo: "DIRECTO",
    pasos: [
      {
        orden: 1,
        rolRequerido: "TECNICO_TI",
        nombre: "Atención de correo institucional por Soporte TI",
      },
    ],
  },
  "CORREO_OUTLOOK:AUMENTO_CAPACIDAD_CORREO": {
    nombre: "Aumento de capacidad de correo institucional",
    tipoFlujo: "DIRECTO",
    pasos: [
      {
        orden: 1,
        rolRequerido: "TECNICO_TI",
        nombre: "Atención de correo institucional por Soporte TI",
      },
    ],
  },
  "CORREO_OUTLOOK:RESTABLECER_2FA_CORREO": {
    nombre: "Restablecimiento de verificación en 2 pasos",
    tipoFlujo: "DIRECTO",
    pasos: [
      {
        orden: 1,
        rolRequerido: "TECNICO_TI",
        nombre: "Confirmar identidad del titular y restablecer verificación en 2 pasos",
        descripcion: VERIFICAR_IDENTIDAD,
      },
    ],
  },
  "CORREO_OUTLOOK:CONFIGURACION_OUTLOOK": {
    nombre: "Configuración en Outlook",
    tipoFlujo: "DIRECTO",
    pasos: [
      {
        orden: 1,
        rolRequerido: "TECNICO_TI",
        nombre: "Atención de correo institucional por Soporte TI",
      },
    ],
  },
  "EQUIPOS_DISPOSITIVOS:CONFIGURAR_IMPRESORA": {
    nombre: "Configurar impresora (ya instalada) en equipo",
    tipoFlujo: "DIRECTO",
    pasos: [
      {
        orden: 1,
        rolRequerido: "TECNICO_TI",
        nombre: "Configuración de impresora en el equipo por Soporte TI",
      },
    ],
  },
  // PORTALES_WEB — Portales Web, lo atiende Soporte TI (1 paso)
  "PORTALES_WEB:PORTAL_SECRETARIA_FINANZAS": {
    nombre: "Portal web de la Secretaría de Finanzas",
    tipoFlujo: "DIRECTO",
    descripcion: "Soporte y actualización del portal web de la Secretaría de Finanzas.",
    pasos: [
      { orden: 1, rolRequerido: "TECNICO_TI", nombre: "Atención del portal web por Soporte TI" },
    ],
  },
  "PORTALES_WEB:PORTAL_TRANSPARENCIA": {
    nombre: "Portal de Transparencia",
    tipoFlujo: "DIRECTO",
    descripcion: "Soporte y actualización del portal de Transparencia.",
    pasos: [
      { orden: 1, rolRequerido: "TECNICO_TI", nombre: "Atención del portal web por Soporte TI" },
    ],
  },
  // SISTEMAS_INSTITUCIONALES — flujo DIRECTO con 1 paso TECNICO_SISTEMAS
  "SISTEMAS_INSTITUCIONALES:SIRH": {
    nombre: "Soporte SIRH",
    tipoFlujo: "DIRECTO",
    descripcion: "Atención de soporte técnico para el sistema SIRH.",
    pasos: [
      {
        orden: 1,
        rolRequerido: "TECNICO_SISTEMAS",
        nombre: "Atención por Soporte de Sistemas",
        descripcion: "Atención directa por técnico de Sistemas al usuario del SIRH.",
        registraUnidades: false,
      },
    ],
  },
  "SISTEMAS_INSTITUCIONALES:SIAST": {
    nombre: "Soporte SIAST",
    tipoFlujo: "DIRECTO",
    descripcion: "Atención de soporte técnico para el sistema SIAST.",
    pasos: [
      {
        orden: 1,
        rolRequerido: "TECNICO_SISTEMAS",
        nombre: "Atención por Soporte de Sistemas",
        descripcion: "Atención directa por técnico de Sistemas al usuario del SIAST.",
        registraUnidades: false,
      },
    ],
  },
  "SISTEMAS_INSTITUCIONALES:EXTRACTOR_DATOS_XML": {
    nombre: "Soporte Extractor de datos XML",
    tipoFlujo: "DIRECTO",
    descripcion: "Atención de soporte técnico para el Extractor de datos XML.",
    pasos: [
      {
        orden: 1,
        rolRequerido: "TECNICO_SISTEMAS",
        nombre: "Atención por Soporte de Sistemas",
        descripcion:
          "Atención directa por técnico de Sistemas al usuario del Extractor de datos XML.",
        registraUnidades: false,
      },
    ],
  },
  "SISTEMAS_INSTITUCIONALES:TESTADO_CONTRATOS": {
    nombre: "Soporte Testado de Contratos",
    tipoFlujo: "DIRECTO",
    descripcion: "Atención de soporte técnico para el sistema de Testado de Contratos.",
    pasos: [
      {
        orden: 1,
        rolRequerido: "TECNICO_SISTEMAS",
        nombre: "Atención por Soporte de Sistemas",
        descripcion: "Atención directa por técnico de Sistemas al usuario de Testado de Contratos.",
        registraUnidades: false,
      },
    ],
  },
  "SISTEMAS_INSTITUCIONALES:SEFIP": {
    nombre: "Soporte SEFIP",
    tipoFlujo: "DIRECTO",
    descripcion: "Atención de soporte técnico para el sistema SEFIP.",
    pasos: [
      {
        orden: 1,
        rolRequerido: "TECNICO_SISTEMAS",
        nombre: "Atención por Soporte de Sistemas",
        descripcion: "Atención directa por técnico de Sistemas al usuario de SEFIP.",
        registraUnidades: false,
      },
    ],
  },
  "SISTEMAS_INSTITUCIONALES:CORRESPONDENCIA": {
    nombre: "Soporte Correspondencia",
    tipoFlujo: "DIRECTO",
    descripcion: "Atención de soporte técnico para el sistema Correspondencia.",
    pasos: [
      {
        orden: 1,
        rolRequerido: "TECNICO_SISTEMAS",
        nombre: "Atención por Soporte de Sistemas",
        descripcion: "Atención directa por técnico de Sistemas al usuario de Correspondencia.",
        registraUnidades: false,
      },
    ],
  },
  "SISTEMAS_INSTITUCIONALES:DESARROLLO_APLICACION": {
    nombre: "Desarrollo de Aplicación",
    tipoFlujo: "DIRECTO",
    descripcion: "Solicitud de desarrollo de una nueva aplicación o funcionalidad.",
    pasos: [
      {
        orden: 1,
        rolRequerido: "TECNICO_SISTEMAS",
        nombre: "Atención por Soporte de Sistemas",
        descripcion: "Análisis y desarrollo de la aplicación por técnico de Sistemas.",
        registraUnidades: false,
      },
    ],
  },
  // ── Phase 3: MANTENIMIENTO (SERVICIOS) ─────────────────────────────
  SANITARIOS: {
    nombre: "Sanitarios y plomería",
    tipoFlujo: "DIRECTO",
    pasos: [{ orden: 1, rolRequerido: "TECNICO_PLOMERO", nombre: "Atención por Técnico Plomero" }],
  },
  ILUMINACION: {
    nombre: "Iluminación y electricidad",
    tipoFlujo: "DIRECTO",
    pasos: [
      {
        orden: 1,
        rolRequerido: "TECNICO_ELECTRICISTA",
        nombre: "Atención por Técnico Electricista",
      },
    ],
  },
  MOVILIDAD: {
    nombre: "Movilidad y accesibilidad",
    tipoFlujo: "DIRECTO",
    pasos: [
      { orden: 1, rolRequerido: "TECNICO_MOVILIDAD", nombre: "Atención por Técnico de Movilidad" },
    ],
  },
};

/**
 * Siembra (upsert idempotente) todos los procesos de flujo multi-paso
 * definidos en PROCESO_SEED_MAP en las tablas:
 *   - procesos_definicion
 *   - pasos_definicion
 *
 * Se puede llamar desde el seed principal o ejecutarse de forma independiente:
 *   npx tsx packages/database/prisma/seed_procesos.ts
 */
export async function seedProcesos(prisma: PrismaClient): Promise<void> {
  console.log("Sembrando procesos de flujo (ProcesoDefinicion + PasoDefinicion)...");

  for (const [key, procesoInfo] of Object.entries(PROCESO_SEED_MAP)) {
    // Descomponer la clave "SUBCATEGORIA" o "SUBCATEGORIA:SUBTIPO"
    const colonIdx = key.indexOf(":");
    const subcategoria = (colonIdx === -1 ? key : key.slice(0, colonIdx)) as SubcategoriaTicket;
    const subTipo = colonIdx === -1 ? null : key.slice(colonIdx + 1);

    // Prisma no admite upsert con un campo nullable como parte de la clave única
    // (@@unique([subcategoria, subTipo])) cuando subTipo es null.
    // Usamos findFirst + update/create para ese caso.
    const existing = await prisma.procesoDefinicion.findFirst({
      where: { subcategoria, subTipo: subTipo ?? null },
    });

    let procesoId: number;

    if (existing) {
      // Actualizar datos del proceso
      await prisma.procesoDefinicion.update({
        where: { id: existing.id },
        data: {
          tipoFlujo: procesoInfo.tipoFlujo,
          nombre: procesoInfo.nombre,
          descripcion: procesoInfo.descripcion ?? null,
          activo: true,
        },
      });
      procesoId = existing.id;

      // Eliminar pasos previos para re-crearlos frescos
      await prisma.pasoDefinicion.deleteMany({ where: { procesoId } });
    } else {
      // Crear proceso nuevo
      const created = await prisma.procesoDefinicion.create({
        data: {
          subcategoria,
          subTipo: subTipo ?? null,
          tipoFlujo: procesoInfo.tipoFlujo,
          nombre: procesoInfo.nombre,
          descripcion: procesoInfo.descripcion ?? null,
          activo: true,
        },
      });
      procesoId = created.id;
    }

    // Crear pasos del proceso
    for (const paso of procesoInfo.pasos) {
      await prisma.pasoDefinicion.create({
        data: {
          procesoId,
          orden: paso.orden,
          rolRequerido: paso.rolRequerido,
          nombre: paso.nombre,
          descripcion: paso.descripcion ?? null,
          registraUnidades: paso.registraUnidades ?? false,
          labelUnidades: paso.labelUnidades ?? null,
        },
      });
    }

    const subLabel = subTipo ? `:${subTipo}` : "";
    console.log(
      `  [${existing ? "UPDATED" : "CREATED"}] ${subcategoria}${subLabel} — "${procesoInfo.nombre}" (${procesoInfo.pasos.length} paso(s))`,
    );
  }

  const total = Object.keys(PROCESO_SEED_MAP).length;
  console.log(`Procesos sembrados: ${total} proceso(s) listos.`);
}

// Permite ejecutar este archivo de forma independiente
if (process.argv[1] && process.argv[1].includes("seed_procesos")) {
  const prisma = new PrismaClient();
  seedProcesos(prisma)
    .catch(console.error)
    .finally(() => prisma.$disconnect());
}
