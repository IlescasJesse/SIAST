import type { Server } from "socket.io";
import { prisma } from "../config/database.js";
import type { TipoNotificacion } from "@stf/shared";
import { LABEL_ROL } from "@stf/shared";
import { enviarNotifTicketAsignado } from "./whatsapp.service.js";

let io: Server | null = null;

export const setIo = (socketServer: Server) => {
  io = socketServer;
};

export const getIo = () => io;

const ESTADO_LABEL: Record<string, string> = {
  ABIERTO: "Abierta",
  ASIGNADO: "Asignada",
  EN_PROGRESO: "En progreso",
  RESUELTO: "Resuelta",
  CANCELADO: "Cancelada",
};
const estadoLabel = (e: string) => ESTADO_LABEL[e] ?? e;

/**
 * Datos legibles de la solicitud para los avisos: folio (no el id interno), asunto,
 * área y solicitante. Viajan en cada evento de socket para que el panel de
 * notificaciones muestre información real.
 */
async function infoTicket(ticketId: number) {
  const t = await prisma.ticket.findUnique({
    where: { id: ticketId },
    select: {
      folio: true,
      asunto: true,
      prioridad: true,
      area: { select: { label: true } },
      empleado: { select: { nombreCompleto: true } },
    },
  });
  return {
    ticketId,
    folio: t?.folio ?? null,
    ref: t?.folio ?? `#${ticketId}`,
    asunto: t?.asunto ?? "",
    prioridad: t?.prioridad ?? null,
    area: t?.area?.label ?? null,
    solicitante: t?.empleado?.nombreCompleto ?? null,
  };
}

export const crearNotificacion = async (params: {
  tipo: TipoNotificacion;
  titulo: string;
  mensaje: string;
  usuarioId?: number;
  empleadoRfc?: string;
  ticketId?: number;
}) => {
  return prisma.notificacion.create({ data: params });
};

// Usuarios que reciben los eventos de la sala "admins" (misma regla que sockets/tickets.socket.ts).
// Cada uno recibe también una fila en BD para que el aviso sobreviva a una recarga.
const usuariosSalaAdmins = async (excluir: number[] = []): Promise<number[]> => {
  const usuarios = await prisma.usuario.findMany({
    where: { activo: true },
    select: { id: true, rol: true },
  });
  return usuarios
    .filter((u) => u.rol === "ADMIN" || u.rol === "MESA_AYUDA" || u.rol.startsWith("RESPONSABLE_"))
    .map((u) => u.id)
    .filter((id) => !excluir.includes(id));
};

export const emitirTicketNuevo = async (ticket: {
  id: number;
  asunto: string;
  categoria: string;
  prioridad: string;
  empleadoRfc: string;
  areaLabel: string;
}) => {
  const info = await infoTicket(ticket.id);
  // Una notificación en BD por cada usuario que recibe el aviso por la sala "admins"
  const destinatariosAdmin = await usuariosSalaAdmins();

  await Promise.all(
    destinatariosAdmin.map((usuarioId) =>
      crearNotificacion({
        tipo: "TICKET_CREADO",
        titulo: `Nueva solicitud ${info.ref}`,
        mensaje: `${ticket.asunto} — ${ticket.areaLabel} (${ticket.prioridad})`,
        usuarioId,
        ticketId: ticket.id,
      }),
    ),
  );

  // Emitir socket a sala admins
  io?.to("admins").emit("ticket:nuevo", {
    ...info,
    id: ticket.id,
    asunto: ticket.asunto,
    categoria: ticket.categoria,
    prioridad: ticket.prioridad,
    area: ticket.areaLabel,
    timestamp: new Date(),
  });
};

export const emitirTicketAsignado = async (params: {
  ticketId: number;
  folio: string;
  asunto: string;
  prioridad: string;
  tecnicoId: number;
  tecnicoNombre: string;
  adminNombre: string;
  empleadoRfc: string;
  empleadoNombre: string;
  areaLabel: string;
}) => {
  const info = await infoTicket(params.ticketId);
  // Notificaciones en BD
  await Promise.all([
    crearNotificacion({
      tipo: "TICKET_ASIGNADO",
      titulo: `Solicitud ${info.ref} asignada a ti`,
      mensaje: `Se te asignó la solicitud: ${params.asunto}`,
      usuarioId: params.tecnicoId,
      ticketId: params.ticketId,
    }),
    crearNotificacion({
      tipo: "TICKET_ASIGNADO",
      titulo: `Tu solicitud ${info.ref} fue asignada`,
      mensaje: `Tu solicitud fue asignada a ${params.tecnicoNombre}`,
      empleadoRfc: params.empleadoRfc,
      ticketId: params.ticketId,
    }),
  ]);

  // Socket.IO
  io?.to(`user:${params.tecnicoId}`).emit("ticket:asignado", {
    ...info,
    ticketId: params.ticketId,
    asunto: params.asunto,
    asignadoPor: params.adminNombre,
  });
  io?.to(`emp:${params.empleadoRfc}`).emit("ticket:asignado_empleado", {
    ...info,
    ticketId: params.ticketId,
    asunto: params.asunto,
    tecnico: params.tecnicoNombre,
    mensaje: `Tu solicitud ${info.ref} ha sido asignada a ${params.tecnicoNombre}`,
  });

  // WA al técnico si tiene teléfono registrado
  const frontendUrl = process.env.FRONTEND_URL ?? "http://localhost:5173";
  prisma.usuario
    .findUnique({ where: { id: params.tecnicoId }, select: { telefono: true } })
    .then((tec) => {
      if (!tec?.telefono) return;
      return enviarNotifTicketAsignado({
        telefono: tec.telefono,
        nombreTecnico: params.tecnicoNombre,
        folio: params.folio,
        asunto: params.asunto,
        prioridad: params.prioridad,
        empleadoNombre: params.empleadoNombre,
        areaLabel: params.areaLabel,
        url: `${frontendUrl}/solicitudes/${encodeURIComponent(params.folio)}`,
      });
    })
    .catch((err) => console.error("[WhatsApp] Error al notificar técnico:", err));
};

export const emitirPasoAsignado = async (params: {
  ticketId: number;
  pasoId: number;
  pasoOrden: number;
  pasoNombre: string;
  tecnicoId: number;
  tecnicoNombre: string;
  asunto: string;
  empleadoRfc: string;
}) => {
  const info = await infoTicket(params.ticketId);
  await crearNotificacion({
    tipo: "TICKET_ASIGNADO",
    titulo: `Paso ${params.pasoOrden} asignado — Solicitud ${info.ref}`,
    mensaje: `Se te asignó: "${params.pasoNombre}" en la solicitud: ${params.asunto}`,
    usuarioId: params.tecnicoId,
    ticketId: params.ticketId,
  });

  io?.to(`user:${params.tecnicoId}`).emit("ticket:paso_asignado", {
    ...info,
    ticketId: params.ticketId,
    pasoId: params.pasoId,
    pasoOrden: params.pasoOrden,
    pasoNombre: params.pasoNombre,
    asunto: params.asunto,
  });
};

export const emitirPasoListo = async (params: {
  ticketId: number;
  pasoOrden: number;
  pasoNombre: string;
  rolRequerido: string;
  asunto: string;
  empleadoRfc: string;
}) => {
  const info = await infoTicket(params.ticketId);
  const rolLabel = LABEL_ROL[params.rolRequerido] ?? params.rolRequerido;

  const destinatarios = (await usuariosSalaAdmins()).map((id) => ({ id }));

  await Promise.all(
    destinatarios.map((u) =>
      crearNotificacion({
        tipo: "TICKET_ACTUALIZADO",
        titulo: `Solicitud ${info.ref} — Paso ${params.pasoOrden} listo para asignar`,
        mensaje: `"${params.pasoNombre}" requiere un ${rolLabel}. Solicitud: ${params.asunto}`,
        usuarioId: u.id,
        ticketId: params.ticketId,
      }),
    ),
  );

  io?.to("admins").emit("ticket:paso_listo", {
    ...info,
    ticketId: params.ticketId,
    pasoOrden: params.pasoOrden,
    pasoNombre: params.pasoNombre,
    rolRequerido: params.rolRequerido,
    rolLabel,
    asunto: params.asunto,
    timestamp: new Date(),
  });
};

export const emitirTicketReasignado = async (params: {
  ticketId: number;
  asunto: string;
  empleadoRfc: string;
  areaAnteriorNombre: string;
  areaNuevaNombre: string;
  reasignadoPorNombre: string;
}) => {
  const info = await infoTicket(params.ticketId);
  // In-app únicamente (sin WhatsApp — pendiente de que OTP migre a correo institucional)
  const responsablesNuevaArea = await prisma.usuario.findMany({
    where: {
      activo: true,
      areaSoporte: { nombre: params.areaNuevaNombre },
      rol: {
        in: [
          "RESPONSABLE_TI",
          "RESPONSABLE_SISTEMAS",
          "RESPONSABLE_REDES",
          "RESPONSABLE_MANTENIMIENTO",
          "RESPONSABLE_RECURSOS_MATERIALES",
        ],
      },
    },
    select: { id: true },
  });

  // El resto de la sala "admins" también recibe el aviso por socket: se persiste igual.
  const otrosAdmins = await usuariosSalaAdmins(responsablesNuevaArea.map((r) => r.id));

  await Promise.all([
    ...otrosAdmins.map((usuarioId) =>
      crearNotificacion({
        tipo: "TICKET_ACTUALIZADO",
        titulo: `Solicitud ${info.ref} reasignada de área`,
        mensaje: `"${params.asunto}" pasó de ${params.areaAnteriorNombre} a ${params.areaNuevaNombre} (por ${params.reasignadoPorNombre})`,
        usuarioId,
        ticketId: params.ticketId,
      }),
    ),
    ...responsablesNuevaArea.map((r) =>
      crearNotificacion({
        tipo: "TICKET_ACTUALIZADO",
        titulo: `Solicitud ${info.ref} reasignada a tu área`,
        mensaje: `"${params.asunto}" fue reasignada de ${params.areaAnteriorNombre} a ${params.areaNuevaNombre} por ${params.reasignadoPorNombre}`,
        usuarioId: r.id,
        ticketId: params.ticketId,
      }),
    ),
    crearNotificacion({
      tipo: "TICKET_ACTUALIZADO",
      titulo: `Tu solicitud ${info.ref} fue reasignada`,
      mensaje: `Tu solicitud pasó de ${params.areaAnteriorNombre} a ${params.areaNuevaNombre}`,
      empleadoRfc: params.empleadoRfc,
      ticketId: params.ticketId,
    }),
  ]);

  const payload = {
    ...info,
    ticketId: params.ticketId,
    asunto: params.asunto,
    areaAnterior: params.areaAnteriorNombre,
    areaNueva: params.areaNuevaNombre,
    mensaje: `Solicitud ${info.ref} reasignada a ${params.areaNuevaNombre}`,
    timestamp: new Date(),
  };
  responsablesNuevaArea.forEach((r) => {
    io?.to(`user:${r.id}`).emit("ticket:reasignado", payload);
  });
  io?.to(`emp:${params.empleadoRfc}`).emit("ticket:reasignado", payload);
  io?.to("admins").emit("ticket:reasignado", payload);
};

// Aviso al técnico que deja de atender una solicitud (reasignación de técnico o de área).
export const emitirTecnicoRelevado = async (params: {
  ticketId: number;
  asunto: string;
  tecnicoIds: number[];
  motivo: string;
}) => {
  const info = await infoTicket(params.ticketId);
  const ids = [...new Set(params.tecnicoIds)];
  await Promise.all(
    ids.map((usuarioId) =>
      crearNotificacion({
        tipo: "TICKET_ACTUALIZADO",
        titulo: `Solicitud ${info.ref} ya no está a tu cargo`,
        mensaje: `"${params.asunto}" — ${params.motivo}`,
        usuarioId,
        ticketId: params.ticketId,
      }),
    ),
  );
  ids.forEach((id) => {
    io?.to(`user:${id}`).emit("ticket:relevado", {
      ...info,
      ticketId: params.ticketId,
      asunto: params.asunto,
      mensaje: params.motivo,
    });
  });
};

export const emitirCambioEstado = async (params: {
  ticketId: number;
  estadoAnterior: string;
  estadoNuevo: string;
  empleadoRfc: string;
  tecnicoId?: number;
}) => {
  const info = await infoTicket(params.ticketId);
  const tipo =
    params.estadoNuevo === "RESUELTO"
      ? ("TICKET_RESUELTO" as TipoNotificacion)
      : params.estadoNuevo === "CANCELADO"
        ? ("TICKET_CANCELADO" as TipoNotificacion)
        : ("TICKET_ACTUALIZADO" as TipoNotificacion);

  const notifPromises: Promise<unknown>[] = [
    crearNotificacion({
      tipo,
      titulo: `Solicitud ${info.ref} — ${estadoLabel(params.estadoNuevo)}`,
      mensaje: `${info.asunto}: pasó de ${estadoLabel(params.estadoAnterior)} a ${estadoLabel(params.estadoNuevo)}`,
      empleadoRfc: params.empleadoRfc,
      ticketId: params.ticketId,
    }),
  ];

  // Notificación en BD al técnico asignado
  if (params.tecnicoId) {
    notifPromises.push(
      crearNotificacion({
        tipo,
        titulo: `Solicitud ${info.ref} — ${estadoLabel(params.estadoNuevo)}`,
        mensaje: `${info.asunto}: pasó de ${estadoLabel(params.estadoAnterior)} a ${estadoLabel(params.estadoNuevo)}`,
        usuarioId: params.tecnicoId,
        ticketId: params.ticketId,
      }),
    );
  }

  // Observadores y resto de la sala "admins": reciben el aviso por socket, se persiste igual
  const observadores = await prisma.ticketObservador.findMany({
    where: { ticketId: params.ticketId },
    select: { empleadoRfc: true },
  });
  const mensajeEstado = `${info.asunto}: pasó de ${estadoLabel(params.estadoAnterior)} a ${estadoLabel(params.estadoNuevo)}`;
  const tituloEstado = `Solicitud ${info.ref} — ${estadoLabel(params.estadoNuevo)}`;
  const rfcsYaNotificados = new Set([params.empleadoRfc]);
  observadores
    .filter((o) => !rfcsYaNotificados.has(o.empleadoRfc))
    .forEach((o) =>
      notifPromises.push(
        crearNotificacion({
          tipo,
          titulo: tituloEstado,
          mensaje: mensajeEstado,
          empleadoRfc: o.empleadoRfc,
          ticketId: params.ticketId,
        }),
      ),
    );
  const adminsEstado = await usuariosSalaAdmins(params.tecnicoId ? [params.tecnicoId] : []);
  adminsEstado.forEach((usuarioId) =>
    notifPromises.push(
      crearNotificacion({
        tipo,
        titulo: tituloEstado,
        mensaje: mensajeEstado,
        usuarioId,
        ticketId: params.ticketId,
      }),
    ),
  );

  await Promise.all(notifPromises);

  const payload = {
    ...info,
    ticketId: params.ticketId,
    estadoAnterior: params.estadoAnterior,
    estadoNuevo: params.estadoNuevo,
    estadoAnteriorLabel: estadoLabel(params.estadoAnterior),
    estadoNuevoLabel: estadoLabel(params.estadoNuevo),
    mensaje: `Solicitud ${info.ref} cambió a: ${estadoLabel(params.estadoNuevo)}`,
  };

  // Observadores: también se enteran del cambio de estado
  observadores.forEach((o) =>
    io?.to(`emp:${o.empleadoRfc}`).emit("ticket:estado_cambiado", payload),
  );

  // Notificar al empleado dueño del ticket
  io?.to(`emp:${params.empleadoRfc}`).emit("ticket:estado_cambiado", {
    ...payload,
    mensaje: `Tu solicitud ${info.ref} cambió a: ${estadoLabel(params.estadoNuevo)}`,
  });

  // Notificar al técnico asignado
  if (params.tecnicoId) {
    io?.to(`user:${params.tecnicoId}`).emit("ticket:estado_cambiado", payload);
  }

  // Notificar a admins / mesa de ayuda
  io?.to("admins").emit("ticket:estado_cambiado", payload);
};

// Aviso al empleado que fue agregado como observador de una solicitud.
export const emitirObservadorAgregado = async (params: {
  ticketId: number;
  empleadoRfc: string;
  agregadoPorNombre: string;
}) => {
  const info = await infoTicket(params.ticketId);
  await crearNotificacion({
    tipo: "TICKET_ACTUALIZADO",
    titulo: `Te agregaron como observador de ${info.ref}`,
    mensaje: `${info.asunto} — agregado por ${params.agregadoPorNombre}`,
    empleadoRfc: params.empleadoRfc,
    ticketId: params.ticketId,
  });
  io?.to(`emp:${params.empleadoRfc}`).emit("ticket:observador", {
    ...info,
    agregadoPor: params.agregadoPorNombre,
  });
};

// ── Consulta y mantenimiento (panel de notificaciones persistente) ──────────

export const DIAS_RETENCION_NOTIFICACIONES = 30;
const MAX_LISTA = 300;

const fechaLimite = () => new Date(Date.now() - DIAS_RETENCION_NOTIFICACIONES * 86_400_000);

// Staff: por usuarioId. Empleado/honorario: por RFC.
const destinatarioDe = (user: { id: number; rol: string; rfc?: string }) =>
  user.rol === "EMPLEADO" ? { empleadoRfc: user.rfc ?? "__sin_rfc__" } : { usuarioId: user.id };

export const listarNotificaciones = (user: { id: number; rol: string; rfc?: string }) =>
  prisma.notificacion.findMany({
    where: { ...destinatarioDe(user), createdAt: { gte: fechaLimite() } },
    orderBy: { createdAt: "desc" },
    take: MAX_LISTA,
    select: {
      id: true,
      tipo: true,
      titulo: true,
      mensaje: true,
      leida: true,
      ticketId: true,
      createdAt: true,
      ticket: {
        select: {
          folio: true,
          asunto: true,
          area: { select: { label: true } },
          empleado: { select: { nombreCompleto: true } },
        },
      },
    },
  });

export const marcarNotificacionLeida = async (
  user: { id: number; rol: string; rfc?: string },
  id: number,
) => {
  const r = await prisma.notificacion.updateMany({
    where: { id, ...destinatarioDe(user) },
    data: { leida: true },
  });
  return r.count > 0;
};

export const marcarTodasNotificacionesLeidas = (user: {
  id: number;
  rol: string;
  rfc?: string;
}) =>
  prisma.notificacion.updateMany({
    where: { ...destinatarioDe(user), leida: false },
    data: { leida: true },
  });

export const limpiarNotificacionesViejas = async () => {
  const r = await prisma.notificacion.deleteMany({ where: { createdAt: { lt: fechaLimite() } } });
  return r.count;
};
