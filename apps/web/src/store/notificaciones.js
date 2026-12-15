import { create } from "zustand";
import { io } from "socket.io-client";
import { API_BASE, api } from "../api/client.js";

// ── Novedades de versión ("¿Qué hay de nuevo?") ─────────────────────────────
// Se recuerda por usuario cuáles ya vio, para mostrar la ventana una sola vez.
const claveVistas = (user) => `siast_novedades_vistas:${user.rfc ?? user.id}`;
const leerVistas = (user) => {
  try {
    return JSON.parse(localStorage.getItem(claveVistas(user)) ?? "[]");
  } catch {
    return [];
  }
};
const guardarVistas = (user, ids) => {
  try {
    localStorage.setItem(claveVistas(user), JSON.stringify(ids.slice(-50)));
  } catch {
    /* sin storage: la ventana puede volver a salir, no pasa nada */
  }
};
const meToca = (novedad, user) =>
  novedad.audiencia === "TODOS" ||
  (novedad.audiencia === "EMPLEADOS" && user.rol === "EMPLEADO") ||
  (novedad.audiencia === "STAFF" && user.rol !== "EMPLEADO");
const notifDeNovedad = (n, vista) => ({
  id: `nov-${n.id}`,
  fecha: new Date(n.createdAt).getTime(),
  tipo: "NOVEDAD",
  titulo: n.version ? `${n.titulo} (v${n.version})` : n.titulo,
  mensaje: n.puntos?.[0] ?? n.mensaje,
  leida: vista,
  data: { novedad: n },
});

// ── Notificaciones persistentes (BD, últimos 30 días) ────────────────────────
const notifDeApi = (n) => ({
  id: `n-${n.id}`,
  dbId: n.id,
  fecha: new Date(n.createdAt).getTime(),
  tipo: n.tipo,
  titulo: n.titulo,
  mensaje: n.mensaje,
  folio: n.folio ?? null,
  asunto: n.asunto ?? "",
  area: n.area ?? null,
  leida: n.leida,
  data: n.ticketId ? { ticketId: n.ticketId, folio: n.folio ?? undefined } : undefined,
});

const contarNoLeidas = (lista) => lista.filter((n) => !n.leida).length;
const porFechaDesc = (a, b) => b.fecha - a.fecha;

let socket = null;
let timerRefresco = null;

const ICONOS = {
  TICKET_CREADO: "🎫",
  TICKET_ASIGNADO: "👤",
  TICKET_ACTUALIZADO: "🔄",
  TICKET_RESUELTO: "✅",
  TICKET_CANCELADO: "❌",
  TICKET_URGENTE: "🚨",
  NOVEDAD: "✨",
};

function mostrarNotifNativa(tipo, titulo, mensaje) {
  if (Notification.permission !== "granted") return;
  const icono = ICONOS[tipo] ?? "📌";
  const notif = new Notification(`${icono} ${titulo}`, {
    body: mensaje || undefined,
    icon: "/favicon.ico",
    badge: "/favicon.ico",
    tag: `siast-${tipo}-${Date.now()}`,
    renotify: true,
  });
  notif.onclick = () => {
    window.focus();
    notif.close();
  };
}

async function pedirPermisoNotificaciones() {
  if (!("Notification" in window)) return;
  if (Notification.permission === "default") {
    await Notification.requestPermission();
  }
}

export const useNotifStore = create((set, get) => ({
  notificaciones: [],
  noLeidas: 0,
  ticketsVersion: 0, // se incrementa con cada evento de ticket para forzar refetch
  socket: null,
  usuario: null,
  novedadAbierta: null, // novedad que se muestra en la ventana "¿Qué hay de nuevo?"
  permisoNotif: typeof window !== "undefined" ? Notification.permission : "default",

  pedirPermiso: async () => {
    await pedirPermisoNotificaciones();
    set({ permisoNotif: Notification.permission });
  },

  conectar: (user) => {
    if (socket) return;

    // Solicitar permiso de notificaciones al conectar
    pedirPermisoNotificaciones().then(() => set({ permisoNotif: Notification.permission }));

    // El token viaja en el handshake; el servidor decide a qué salas entra el usuario.
    // Se lee en cada (re)conexión para usar el token vigente tras una renovación.
    socket = io(API_BASE, {
      transports: ["websocket"],
      auth: (cb) => cb({ token: localStorage.getItem("siast_token") }),
    });
    set({ usuario: user });

    // Novedades publicadas mientras el usuario no estaba: van a la lista y la más
    // reciente que no ha visto se abre en ventana.
    api
      .get("/api/sistema/novedades")
      .then(({ data }) => {
        const vistas = leerVistas(user);
        const lista = data.novedades ?? [];
        const items = lista.map((n) => notifDeNovedad(n, vistas.includes(n.id)));
        const sinVer = lista.find((n) => !vistas.includes(n.id));
        set((s) => {
          const nuevas = items.filter((i) => !s.notificaciones.some((n) => n.id === i.id));
          const notificaciones = [...s.notificaciones, ...nuevas].sort(porFechaDesc);
          return {
            notificaciones,
            noLeidas: contarNoLeidas(notificaciones),
            novedadAbierta: s.novedadAbierta ?? sinVer ?? null,
          };
        });
      })
      .catch(() => {});

    // Historial persistente del usuario; también al reconectar para recuperar lo perdido.
    get().refrescar();
    socket.io.on("reconnect", () => get().refrescar());

    socket.on("connect", () => {
      if (
        user.rol === "ADMIN" ||
        user.rol === "MESA_AYUDA" ||
        user.rol === "RESPONSABLE_TI" ||
        user.rol === "RESPONSABLE_SISTEMAS" ||
        user.rol === "RESPONSABLE_REDES" ||
        user.rol === "RESPONSABLE_MANTENIMIENTO" ||
        user.rol === "RESPONSABLE_RECURSOS_MATERIALES"
      )
        socket.emit("join:admin");
      if (user.rol !== "EMPLEADO") socket.emit("join:user", String(user.id));
      if (user.rfc) socket.emit("join:empleado", user.rfc);
    });

    const add = (notif) => {
      mostrarNotifNativa(
        notif.tipo,
        notif.folio ? `${notif.titulo} — ${notif.folio}` : notif.titulo,
        [notif.asunto, notif.detalle ?? notif.mensaje].filter(Boolean).join("\n"),
      );
      // Aviso provisional: el servidor ya lo guardó en BD; en un momento se reemplaza por
      // la fila real (con su id y fecha) al refrescar el historial.
      const ahora = Date.now();
      set((s) => ({
        notificaciones: [
          { ...notif, id: `tmp-${ahora}-${Math.random()}`, fecha: ahora, leida: false },
          ...s.notificaciones,
        ],
        noLeidas: s.noLeidas + 1,
        ticketsVersion: s.ticketsVersion + 1,
      }));
      clearTimeout(timerRefresco);
      timerRefresco = setTimeout(() => get().refrescar(), 1200);
    };

    // Cada aviso de solicitud lleva: titulo (qué pasó), folio, asunto y detalle.
    // La API manda folio/asunto/área en el payload (antes solo el id interno).
    const ref = (d) => d.folio ?? `#${d.ticketId ?? d.id}`;
    const deTicket = (d, extra) => ({
      folio: ref(d),
      asunto: d.asunto ?? "",
      area: d.area ?? null,
      data: { ticketId: d.ticketId ?? d.id, folio: d.folio },
      ...extra,
    });

    socket.on("ticket:nuevo", (d) =>
      add(
        deTicket(d, {
          tipo: "TICKET_CREADO",
          titulo: "Nueva solicitud",
          detalle: [d.solicitante, d.area].filter(Boolean).join(" · "),
        }),
      ),
    );
    socket.on("ticket:asignado", (d) =>
      add(
        deTicket(d, {
          tipo: "TICKET_ASIGNADO",
          titulo: "Se te asignó una solicitud",
          detalle: [d.asignadoPor && `Asignada por ${d.asignadoPor}`, d.area]
            .filter(Boolean)
            .join(" · "),
        }),
      ),
    );
    socket.on("ticket:asignado_empleado", (d) =>
      add(
        deTicket(d, {
          tipo: "TICKET_ASIGNADO",
          titulo: "Tu solicitud fue asignada",
          detalle: `Técnico: ${d.tecnico}`,
        }),
      ),
    );
    socket.on("ticket:estado_cambiado", (d) =>
      add(
        deTicket(d, {
          tipo:
            d.estadoNuevo === "RESUELTO"
              ? "TICKET_RESUELTO"
              : d.estadoNuevo === "CANCELADO"
                ? "TICKET_CANCELADO"
                : "TICKET_ACTUALIZADO",
          titulo: `Cambió a ${d.estadoNuevoLabel ?? d.estadoNuevo}`,
          detalle: `Antes: ${d.estadoAnteriorLabel ?? d.estadoAnterior}`,
        }),
      ),
    );
    socket.on("ticket:paso_asignado", (d) =>
      add(
        deTicket(d, {
          tipo: "TICKET_ASIGNADO",
          titulo: `Se te asignó el paso ${d.pasoOrden}`,
          detalle: d.pasoNombre,
        }),
      ),
    );
    socket.on("ticket:paso_listo", (d) =>
      add(
        deTicket(d, {
          tipo: "TICKET_ACTUALIZADO",
          titulo: `Paso ${d.pasoOrden} listo para asignar`,
          detalle: `${d.pasoNombre} · Requiere: ${d.rolLabel}`,
        }),
      ),
    );
    socket.on("ticket:reasignado", (d) =>
      add(
        deTicket(d, {
          tipo: "TICKET_ACTUALIZADO",
          titulo: "Solicitud reasignada de área",
          detalle: `${d.areaAnterior} → ${d.areaNueva}`,
        }),
      ),
    );
    socket.on("ticket:observador", (d) =>
      add(
        deTicket(d, {
          tipo: "TICKET_ACTUALIZADO",
          titulo: "Te agregaron como observador",
          detalle: d.agregadoPor ? `Agregado por ${d.agregadoPor}` : "",
        }),
      ),
    );
    socket.on("ticket:relevado", (d) =>
      add(
        deTicket(d, {
          tipo: "TICKET_ACTUALIZADO",
          titulo: "Ya no está a tu cargo",
          detalle: d.mensaje,
        }),
      ),
    );

    // Novedad lanzada en vivo desde el monitor.
    socket.on("sistema:novedad", (n) => {
      if (!meToca(n, user)) return;
      mostrarNotifNativa("NOVEDAD", n.titulo, n.puntos?.[0] ?? n.mensaje);
      set((s) => ({
        notificaciones: [notifDeNovedad(n, false), ...s.notificaciones],
        noLeidas: s.noLeidas + 1,
        novedadAbierta: n,
      }));
    });

    set({ socket });
  },

  // Carga el historial persistente y lo mezcla con las novedades. La lista del servidor es la
  // fuente de verdad: reemplaza a los avisos provisionales que llegaron por socket.
  refrescar: async () => {
    try {
      const { data } = await api.get("/api/notificaciones");
      const delServidor = (data.notificaciones ?? []).map(notifDeApi);
      set((s) => {
        const novedades = s.notificaciones.filter((n) => n.tipo === "NOVEDAD");
        const notificaciones = [...novedades, ...delServidor].sort(porFechaDesc);
        return { notificaciones, noLeidas: contarNoLeidas(notificaciones) };
      });
    } catch {
      /* sin red o sesión vencida: se queda lo que ya hay en pantalla */
    }
  },

  abrirNovedad: (novedad) => set({ novedadAbierta: novedad }),

  // Cierra la ventana y marca la novedad como vista (no vuelve a abrirse sola).
  cerrarNovedad: () => {
    const { novedadAbierta, usuario, notificaciones } = get();
    if (!novedadAbierta) return;
    if (usuario) {
      const vistas = leerVistas(usuario);
      if (!vistas.includes(novedadAbierta.id))
        guardarVistas(usuario, [...vistas, novedadAbierta.id]);
    }
    const item = notificaciones.find(
      (x) => x.tipo === "NOVEDAD" && x.data?.novedad?.id === novedadAbierta.id,
    );
    set((s) => ({
      novedadAbierta: null,
      notificaciones: s.notificaciones.map((x) => (x === item ? { ...x, leida: true } : x)),
      noLeidas: item && !item.leida ? Math.max(0, s.noLeidas - 1) : s.noLeidas,
    }));
  },

  desconectar: () => {
    clearTimeout(timerRefresco);
    socket?.disconnect();
    socket = null;
    set({ socket: null, notificaciones: [], noLeidas: 0, usuario: null, novedadAbierta: null });
  },

  marcarLeida: (id) => {
    const actual = get().notificaciones.find((n) => n.id === id);
    if (!actual || actual.leida) return;
    set((s) => {
      const notificaciones = s.notificaciones.map((n) => (n.id === id ? { ...n, leida: true } : n));
      return { notificaciones, noLeidas: contarNoLeidas(notificaciones) };
    });
    // Las novedades se marcan vistas al cerrar su ventana; los avisos provisionales aún no
    // tienen fila en BD. Solo los avisos de BD llaman a la API.
    if (actual.dbId) api.patch(`/api/notificaciones/${actual.dbId}/leida`).catch(() => {});
  },

  marcarTodasLeidas: () => {
    set((s) => ({
      notificaciones: s.notificaciones.map((n) => ({ ...n, leida: true })),
      noLeidas: 0,
    }));
    api.patch("/api/notificaciones/leidas").catch(() => {});
  },
}));
