/**
 * Reconciliación SIAST ↔ SIRH (PLANTILLA) por RFC.
 *
 * Contexto: hasta 2026-09 el sync emparejaba por sirhId y sobrescribía todo menos el
 * RFC cuando éste chocaba con otro empleado. Con sirhId cruzados, dos empleados
 * quedaron con su RFC pero con el nombre (y teléfono, correo, puesto) del otro.
 *
 * El RFC es la identidad en SIAST (login, solicitudes, sesiones), así que se respeta
 * el RFC de cada fila y se le devuelven los datos que SIRH tiene para ESE RFC.
 *
 * NO se tocan: perfil capturado en SIAST (correo institucional/personal, extensión,
 * perfilCompleto, primerAcceso, notificaciones), solicitudes, sesiones, ni el área si
 * el empleado ya confirmó su ubicación (perfilCompleto). El personal por honorarios
 * no viene de SIRH y se omite.
 *
 * Uso (desde apps/api, con el .env del API):
 *   npx tsx scripts/reconciliar-sirh.ts                 # simulación, no escribe nada
 *   npx tsx scripts/reconciliar-sirh.ts --rfc XXXX      # simulación de un solo RFC
 *   npx tsx scripts/reconciliar-sirh.ts --aplicar       # aplica las correcciones
 *
 * Deja el detalle en reconciliar-sirh-<fecha>.json (contiene datos personales: no
 * subirlo al repo ni compartirlo).
 */
import "dotenv/config";
import { writeFileSync } from "node:fs";
import { prisma } from "../src/config/database.js";
import {
  SIRH_STATUS_ACTIVO,
  buildEmpleadoData,
  fetchAllEmployees,
  resolveAreaId,
  type SirhEmpleado,
} from "../src/services/sirh.service.js";

const args = process.argv.slice(2);
const APLICAR = args.includes("--aplicar");
const iRfc = args.indexOf("--rfc");
const SOLO_RFC = iRfc >= 0 ? args[iRfc + 1]?.toUpperCase().trim() : undefined;

const norm = (s: string | null | undefined) =>
  (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
const rfcDe = (e: SirhEmpleado) => (e.RFC ?? "").toUpperCase().trim();
const nombreSirh = (e: SirhEmpleado) => buildEmpleadoData(e).nombreCompleto;

type Hallazgo = {
  rfc: string;
  tipo:
    | "IDENTIDAD_CRUZADA" // el nombre en SIAST no es el que SIRH tiene para ese RFC
    | "SIRHID_DISTINTO" // mismo nombre, pero ligado a otro registro de SIRH
    | "NOMBRE_CORREGIDO" // mismo registro de SIRH, nombre corregido allá (p. ej. apellido)
    | "SIRHID_AJENO" // sin registro activo en SIRH y con sirhId de otra persona
    | "SIN_ACTIVO_EN_SIRH" // informativo: RFC sin registro status 1
    | "RFC_DUPLICADO_EN_SIRH"; // informativo: varios status 1 con el mismo RFC
  siast: { id: number; nombre: string; sirhId: string | null; telefono: string | null };
  sirh?: { _id: string; nombre: string; status?: number; telefono?: string | null };
  // Nombre de SIAST encontrado en otro RFC de SIRH (muestra la inversión)
  nombreSiastEsDelRfc?: string[];
  sirhIdLigadoEnSirhA?: string;
  cambios?: Record<string, unknown>;
  notas?: string[];
};

// Teléfono: el sync viejo copiaba TEL_PERSONAL del documento de PLANTILLA ligado por
// sirhId, que pudo ser de otra persona. Si el teléfono actual es, según SIRH, de otro
// RFC (y no de éste), se reemplaza por el propio (o se borra) y se apagan las
// notificaciones por WhatsApp. Si no es de nadie en SIRH lo capturó el empleado: se respeta.
let rfcsPorTelefono = new Map<string, Set<string>>();
function revisarTelefono(
  rfc: string,
  actual: string | null,
  propio: string | null,
  h: Hallazgo,
) {
  const tel = actual?.trim();
  if (!tel) return;
  const duenos = [...(rfcsPorTelefono.get(tel) ?? [])];
  if (duenos.length > 0 && !duenos.includes(rfc)) {
    h.cambios = { ...h.cambios, telefono: propio, notificacionesWhatsapp: false };
    (h.notas ??= []).push(`teléfono es de ${duenos.join(", ")} en SIRH → se reemplaza`);
  } else if (propio && tel !== propio) {
    (h.notas ??= []).push("teléfono distinto a SIRH pero no es de otra persona → se conserva");
  }
}

async function main() {
  console.log(`[reconciliar-sirh] Modo: ${APLICAR ? "APLICAR" : "SIMULACIÓN (no escribe)"}`);
  const todos = await fetchAllEmployees();
  console.log(`[reconciliar-sirh] Registros SIRH recibidos: ${todos.length}`);

  const porId = new Map<string, SirhEmpleado>();
  const activosPorRfc = new Map<string, SirhEmpleado[]>();
  const cualquieraPorRfc = new Map<string, SirhEmpleado[]>();
  const rfcsPorNombre = new Map<string, Set<string>>();
  rfcsPorTelefono = new Map<string, Set<string>>();
  for (const e of todos) {
    porId.set(String(e._id), e);
    const rfc = rfcDe(e);
    if (!rfc) continue;
    cualquieraPorRfc.set(rfc, [...(cualquieraPorRfc.get(rfc) ?? []), e]);
    if (e.status === SIRH_STATUS_ACTIVO) {
      activosPorRfc.set(rfc, [...(activosPorRfc.get(rfc) ?? []), e]);
    }
    const n = norm(nombreSirh(e));
    if (n) rfcsPorNombre.set(n, (rfcsPorNombre.get(n) ?? new Set()).add(rfc));
    const tel = e.TEL_PERSONAL?.trim();
    if (tel) rfcsPorTelefono.set(tel, (rfcsPorTelefono.get(tel) ?? new Set()).add(rfc));
  }

  const empleados = await prisma.empleado.findMany({
    where: { esHonorarios: false, ...(SOLO_RFC ? { rfc: SOLO_RFC } : {}) },
    select: {
      id: true,
      rfc: true,
      nombreCompleto: true,
      sirhId: true,
      telefono: true,
      perfilCompleto: true,
      activo: true,
    },
  });
  console.log(`[reconciliar-sirh] Empleados SIAST revisados: ${empleados.length}`);

  const hallazgos: Hallazgo[] = [];
  for (const emp of empleados) {
    const siast = {
      id: emp.id,
      nombre: emp.nombreCompleto,
      sirhId: emp.sirhId,
      telefono: emp.telefono,
    };
    const activos = activosPorRfc.get(emp.rfc) ?? [];

    if (activos.length > 1) {
      hallazgos.push({
        rfc: emp.rfc,
        tipo: "RFC_DUPLICADO_EN_SIRH",
        siast,
        notas: activos.map((a) => `${a._id} ${nombreSirh(a)}`),
      });
      continue;
    }

    if (activos.length === 0) {
      const ligado = emp.sirhId ? porId.get(emp.sirhId) : undefined;
      if (ligado && rfcDe(ligado) !== emp.rfc) {
        // La plaza (documento de PLANTILLA) ya es de otra persona o está VACANTE: se
        // quita el enlace. No se desactiva aquí: eso lo decide RH / el admin.
        const h: Hallazgo = {
          rfc: emp.rfc,
          tipo: "SIRHID_AJENO",
          siast,
          sirhIdLigadoEnSirhA: `${rfcDe(ligado) || "(sin RFC)"} ${nombreSirh(ligado)}`,
          nombreSiastEsDelRfc: [...(rfcsPorNombre.get(norm(emp.nombreCompleto)) ?? [])].filter(
            (r) => r !== emp.rfc,
          ),
          cambios: { sirhId: null },
          notas: [],
        };
        if (h.nombreSiastEsDelRfc!.length) {
          h.notas!.push(
            `su nombre está en SIRH con RFC ${h.nombreSiastEsDelRfc} (¿RFC corregido en SIRH o nombre de otra persona?) → revisar a mano`,
          );
        }
        revisarTelefono(emp.rfc, emp.telefono, null, h);
        hallazgos.push(h);
      } else {
        const otros = cualquieraPorRfc.get(emp.rfc) ?? [];
        hallazgos.push({
          rfc: emp.rfc,
          tipo: "SIN_ACTIVO_EN_SIRH",
          siast,
          notas: otros.length
            ? otros.map((o) => `status ${o.status ?? "?"}: ${nombreSirh(o)}`)
            : ["RFC no existe en SIRH"],
        });
      }
      continue;
    }

    const e = activos[0];
    const datos = buildEmpleadoData(e);
    const mismoNombre = norm(emp.nombreCompleto) === norm(datos.nombreCompleto);
    const mismoSirhId = emp.sirhId === datos.sirhId;
    if (mismoNombre && mismoSirhId) continue;

    const ligado = emp.sirhId ? porId.get(emp.sirhId) : undefined;
    const base: Hallazgo = {
      rfc: emp.rfc,
      tipo: mismoNombre
        ? "SIRHID_DISTINTO"
        : mismoSirhId
          ? "NOMBRE_CORREGIDO"
          : "IDENTIDAD_CRUZADA",
      siast,
      sirh: {
        _id: String(e._id),
        nombre: datos.nombreCompleto,
        status: e.status,
        telefono: datos.telefono ?? null,
      },
      nombreSiastEsDelRfc: [...(rfcsPorNombre.get(norm(emp.nombreCompleto)) ?? [])].filter(
        (r) => r !== emp.rfc,
      ),
      sirhIdLigadoEnSirhA: ligado ? `${rfcDe(ligado)} ${nombreSirh(ligado)}` : undefined,
      notas: [],
    };

    const cambios: Record<string, unknown> = { sirhId: datos.sirhId ?? null };
    if (base.tipo === "NOMBRE_CORREGIDO") {
      // Misma persona, mismo registro: solo se toma el nombre corregido en SIRH
      Object.assign(cambios, {
        nombre: datos.nombre,
        apellidos: datos.apellidos,
        nombreCompleto: datos.nombreCompleto,
      });
    } else if (!mismoNombre) {
      // Datos de identidad que vinieron de la otra persona: se reemplazan por los de SIRH
      Object.assign(cambios, {
        nombre: datos.nombre,
        apellidos: datos.apellidos,
        nombreCompleto: datos.nombreCompleto,
        curp: datos.curp ?? null,
        numEmpleado: datos.numEmpleado ?? null,
        numPlaza: datos.numPlaza ?? null,
        nivel: datos.nivel ?? null,
        sexo: datos.sexo ?? null,
        fechaIngreso: datos.fechaIngreso ?? null,
        grupoSangre: datos.grupoSangre ?? null,
        departamento: datos.departamento ?? null,
        adscripcion: datos.adscripcion ?? null,
        puesto: datos.puesto ?? null,
        email: datos.email ?? null,
      });
      // Área: si el empleado ya confirmó su ubicación en el perfil, se respeta
      if (!emp.perfilCompleto) {
        const area = await resolveAreaId(datos.areaId);
        cambios.areaId = area.areaId;
        cambios.piso = area.piso;
      } else {
        base.notas!.push("área conservada (perfil completo)");
      }
    }
    base.cambios = cambios;
    revisarTelefono(emp.rfc, emp.telefono, datos.telefono ?? null, base);
    base.cambios = cambios;
    hallazgos.push(base);
  }

  const corregibles = hallazgos.filter((h) => h.cambios);
  const resumen = hallazgos.reduce<Record<string, number>>((acc, h) => {
    acc[h.tipo] = (acc[h.tipo] ?? 0) + 1;
    return acc;
  }, {});
  console.log("[reconciliar-sirh] Resumen:", resumen);

  for (const h of hallazgos.filter((x) => x.tipo !== "SIN_ACTIVO_EN_SIRH" || SOLO_RFC)) {
    console.log(`\n  ${h.tipo}  RFC ${h.rfc}`);
    console.log(`    SIAST: ${h.siast.nombre}  (sirhId ${h.siast.sirhId ?? "—"})`);
    if (h.sirh) console.log(`    SIRH : ${h.sirh.nombre}  (_id ${h.sirh._id})`);
    if (h.nombreSiastEsDelRfc?.length)
      console.log(`    El nombre de SIAST corresponde en SIRH al RFC: ${h.nombreSiastEsDelRfc}`);
    if (h.sirhIdLigadoEnSirhA)
      console.log(`    Su sirhId en SIRH pertenece a: ${h.sirhIdLigadoEnSirhA}`);
    for (const n of h.notas ?? []) console.log(`    · ${n}`);
  }

  const archivo = `reconciliar-sirh-${new Date().toISOString().slice(0, 19).replace(/:/g, "")}.json`;
  writeFileSync(
    archivo,
    JSON.stringify({ modo: APLICAR ? "aplicar" : "simulacion", resumen, hallazgos }, null, 2),
  );
  console.log(`\n[reconciliar-sirh] Detalle en ${archivo}`);

  if (!APLICAR) {
    console.log(`[reconciliar-sirh] ${corregibles.length} fila(s) se corregirían. Nada escrito.`);
    return;
  }

  // sirhId es único: primero se liberan los de todas las filas a corregir y luego
  // se asignan los correctos, todo en una transacción (o todo o nada).
  await prisma.$transaction(
    async (tx) => {
      const destinos = corregibles
        .map((h) => h.cambios!.sirhId)
        .filter((x): x is string => typeof x === "string");
      // También se libera el sirhId destino si lo tiene una fila fuera de la lista
      // (p. ej. al correr con --rfc): esa fila quedará sin enlace y se reporta.
      const fuera = await tx.empleado.findMany({
        where: { sirhId: { in: destinos }, id: { notIn: corregibles.map((h) => h.siast.id) } },
        select: { rfc: true, sirhId: true },
      });
      for (const f of fuera) console.warn(`  sirhId ${f.sirhId} se libera del RFC ${f.rfc}`);
      await tx.empleado.updateMany({
        where: {
          OR: [{ id: { in: corregibles.map((h) => h.siast.id) } }, { sirhId: { in: destinos } }],
        },
        data: { sirhId: null },
      });
      for (const h of corregibles) {
        await tx.empleado.update({ where: { id: h.siast.id }, data: h.cambios! });
      }
    },
    { timeout: 120_000 },
  );
  console.log(`[reconciliar-sirh] Aplicado: ${corregibles.length} fila(s) corregidas.`);
}

main()
  .catch((err) => {
    console.error("[reconciliar-sirh] Error:", err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
