import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  Grid,
  Box,
  Card,
  CardContent,
  Typography,
  Chip,
  Divider,
  Button,
  TextField,
  CircularProgress,
  Alert,
  Avatar,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Select,
  MenuItem,
  FormControl,
  InputLabel,
  Stepper,
  Step,
  StepLabel,
  FormControlLabel,
  Checkbox,
  IconButton,
  Menu,
  ListItemIcon,
  ListItemText,
  Tooltip,
} from "@mui/material";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import AccountTreeOutlinedIcon from "@mui/icons-material/AccountTreeOutlined";
import SwapHorizIcon from "@mui/icons-material/SwapHoriz";
import VisibilityOutlinedIcon from "@mui/icons-material/VisibilityOutlined";
import ReplayIcon from "@mui/icons-material/Replay";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import {
  getSolicitud,
  getSolicitudPorFolio,
  rutaSolicitud,
  cambiarEstado,
  asignarSolicitud,
  aceptarSolicitud,
  reasignarAreaSolicitud,
  actualizarPrioridadSolicitud,
  agregarComentario,
  completarPaso,
  asignarPaso,
  cambiarProcesoSolicitud,
  reabrirSolicitud,
  getProcesosActivos,
  agregarObservador,
  quitarObservador,
} from "../api/solicitudes.js";
import { getTecnicos, getDisponibilidadTecnico } from "../api/catalogos.js";
import { puede } from "../utils/permisos.js";
import { StatusChip } from "../components/common/StatusChip.jsx";
import { PriorityChip } from "../components/common/PriorityChip.jsx";
import { useAdjuntos, AdjuntosSelector, AdjuntosLista } from "../components/common/Adjuntos.jsx";
import { avisar } from "../store/dialogs.js";
import { BuildingViewer } from "../components/Building3D/BuildingViewer.jsx";
import { useAuthStore } from "../store/auth.js";
import { useNotifStore } from "../store/notificaciones.js";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import {
  LABEL_CATEGORIA,
  LABEL_PISO,
  LABEL_ROL,
  LABEL_SUBCATEGORIA,
  SUBCATEGORIAS_POR_CATEGORIA,
  CATEGORIAS_ACTIVAS,
  SUBCATEGORIAS_ACTIVAS,
  SUB_TIPOS_POR_SUBCATEGORIA,
  SUBCATEGORIAS_SUBTIPO_OBLIGATORIO,
} from "@stf/shared";

/** Cómo se presenta a quien puede atender en los selectores de técnico. */
function etiquetaAtiende(t) {
  if (t.esResponsable) return `Responsable de área${t.areaSoporte ? ` · ${t.areaSoporte}` : ""}`;
  return LABEL_ROL[t.rol] ?? t.rol;
}

/** "Subcategoría — Tipo" legible para un par subcategoria/subTipo. */
function etiquetaProceso(subcategoria, subTipo) {
  const sub = LABEL_SUBCATEGORIA[subcategoria] ?? subcategoria;
  if (!subTipo) return sub;
  const tipo =
    (SUB_TIPOS_POR_SUBCATEGORIA[subcategoria] ?? []).find((t) => t.value === subTipo)?.label ??
    subTipo;
  return `${sub} — ${tipo}`;
}

const ROLES_RESPONSABLE_O_STAFF = [
  "ADMIN",
  "MESA_AYUDA",
  "RESPONSABLE_TI",
  "RESPONSABLE_SISTEMAS",
  "RESPONSABLE_REDES",
  "RESPONSABLE_MANTENIMIENTO",
  "RESPONSABLE_RECURSOS_MATERIALES",
];

// ABIERTO/ASIGNADO → RESUELTO directo: Mesa de Ayuda/Responsables resuelven sin
// pasar por técnico (feedback staff 2026-08-12). El backend re-valida por rol
// (tickets.service.ts) — esto solo controla qué botones se muestran.
const TRANSICIONES = {
  ABIERTO: ["ASIGNADO", "CANCELADO", "RESUELTO"],
  ASIGNADO: ["EN_PROGRESO", "CANCELADO", "RESUELTO"],
  EN_PROGRESO: ["RESUELTO", "CANCELADO"],
  RESUELTO: [],
  CANCELADO: [],
};

const ESTADO_LABEL = {
  ABIERTO: "Abierto",
  ASIGNADO: "Asignado",
  EN_PROGRESO: "En Progreso",
  RESUELTO: "Resuelto",
  CANCELADO: "Cancelado",
};

// Pasos del stepper según categoría
const PASOS_TECNOLOGIAS_SERVICIOS = ["ABIERTO", "ASIGNADO", "EN_PROGRESO", "RESUELTO"];
const PASOS_RECURSOS = ["ABIERTO", "ASIGNADO", "EN_PROGRESO", "RESUELTO"];

const PASO_LABEL_TECNOLOGIAS = {
  ABIERTO: "Abierto",
  ASIGNADO: "Asignado",
  EN_PROGRESO: "En progreso",
  RESUELTO: "Resuelto",
};
const PASO_LABEL_SERVICIOS = {
  ABIERTO: "Abierto",
  ASIGNADO: "Asignado",
  EN_PROGRESO: "En progreso",
  RESUELTO: "Resuelto",
};
const PASO_LABEL_RECURSOS = {
  ABIERTO: "Abierto",
  ASIGNADO: "En gestión",
  EN_PROGRESO: "Procesando",
  RESUELTO: "Entregado",
};

function getPasosYLabels(categoria) {
  if (categoria?.includes("RECURSOS"))
    return { pasos: PASOS_RECURSOS, labels: PASO_LABEL_RECURSOS };
  if (categoria?.includes("SERVICIOS"))
    return { pasos: PASOS_TECNOLOGIAS_SERVICIOS, labels: PASO_LABEL_SERVICIOS };
  return { pasos: PASOS_TECNOLOGIAS_SERVICIOS, labels: PASO_LABEL_TECNOLOGIAS };
}

// Autor de un comentario: staff (usuario) o empleado/honorarios (empleado, por RFC)
function autorComentario(c) {
  if (c.usuario) return [c.usuario.nombre, c.usuario.apellidos].filter(Boolean).join(" ");
  return c.empleado?.nombreCompleto ?? "Usuario";
}

function getActiveStep(estado, pasos) {
  const idx = pasos.indexOf(estado);
  return idx >= 0 ? idx : 0;
}

function getTransicionLabel(estadoActual, estadoSiguiente, categoria) {
  const categoria_ = categoria ?? "";

  if (estadoSiguiente === "CANCELADO") return "Cancelar solicitud";

  if (estadoActual === "ABIERTO" && estadoSiguiente === "ASIGNADO") return "Tomar solicitud";

  if (estadoActual === "ASIGNADO" && estadoSiguiente === "EN_PROGRESO") {
    if (categoria_.includes("TECNOLOGIAS")) return "Iniciar diagnóstico";
    if (categoria_.includes("SERVICIOS")) return "Iniciar servicio";
    if (categoria_.includes("RECURSOS")) return "Iniciar gestión";
    return "Iniciar atención";
  }

  if (estadoSiguiente === "RESUELTO") {
    if (estadoActual === "EN_PROGRESO") {
      if (categoria_.includes("TECNOLOGIAS")) return "Marcar como resuelta";
      if (categoria_.includes("SERVICIOS")) return "Servicio completado";
      if (categoria_.includes("RECURSOS")) return "Recursos entregados";
      return "Resolver solicitud";
    }
    return "Resolver directamente";
  }

  return estadoSiguiente;
}

/** Datos del solicitante en cuatro secciones: nombre, extensión, ubicación y contacto. */
function DatosSolicitante({ solicitud }) {
  const emp = solicitud.empleado ?? {};
  // Correos sin repetir (el del SIRH suele coincidir con el institucional)
  const correos = [...new Set([emp.correoInstitucional, emp.emailPersonal, emp.email])].filter(
    Boolean,
  );
  const secciones = [
    {
      titulo: "Nombre",
      lineas: [emp.nombreCompleto ?? "Empleado", emp.puesto],
    },
    { titulo: "Extensión", lineas: [emp.extension || "Sin registrar"] },
    {
      titulo: "Ubicación",
      lineas: [emp.area?.label ?? "Sin registrar", emp.piso && (LABEL_PISO[emp.piso] ?? emp.piso)],
    },
    {
      titulo: "Contacto",
      lineas: [emp.telefono, ...correos].filter(Boolean).length
        ? [emp.telefono, ...correos]
        : ["Sin registrar"],
    },
  ];
  return (
    <Box sx={{ mb: 2, p: 1.5, border: "1px solid", borderColor: "divider", borderRadius: 1 }}>
      <Typography
        variant="caption"
        color="text.secondary"
        fontWeight={700}
        display="block"
        sx={{ mb: 1, letterSpacing: 0.5 }}
      >
        SOLICITANTE
      </Typography>
      <Grid container spacing={1.5}>
        {secciones.map(({ titulo, lineas, detalle }) => (
          <Grid item xs={12} sm={6} key={titulo}>
            <Typography variant="caption" color="text.secondary">
              {titulo}
            </Typography>
            {lineas.filter(Boolean).map((linea) => (
              <Typography key={linea} variant="body2" sx={{ overflowWrap: "anywhere" }}>
                {linea}
              </Typography>
            ))}
            {detalle && (
              <Typography variant="caption" color="text.disabled">
                {detalle}
              </Typography>
            )}
          </Grid>
        ))}
      </Grid>
    </Box>
  );
}

export const SolicitudDetailPage = () => {
  // El parámetro de la URL es el folio legible (TEC-SIS-0023). Links viejos con id
  // numérico (/solicitudes/10, ya enviados por WhatsApp/correo) se resuelven por id y se
  // redirigen con replace a la URL por folio.
  const { folio: folioParam } = useParams();
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const ticketsVersion = useNotifStore((s) => s.ticketsVersion);
  const [solicitud, setSolicitud] = useState(null);
  const [tecnicos, setTecnicos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [comentario, setComentario] = useState("");
  const adjuntosComentario = useAdjuntos();
  const [dialogEstado, setDialogEstado] = useState(null);
  const [dialogTecnico, setDialogTecnico] = useState(false);
  const [tecnicoSel, setTecnicoSel] = useState("");
  const [saving, setSaving] = useState(false);
  const [disponibilidad, setDisponibilidad] = useState(null);
  const [disponibilidadLoading, setDisponibilidadLoading] = useState(false);
  const [dialogCompletarPaso, setDialogCompletarPaso] = useState(null);
  const [notasPaso, setNotasPaso] = useState("");
  const [cantidadPaso, setCantidadPaso] = useState("");
  const [dialogAsignarPaso, setDialogAsignarPaso] = useState(null);
  const [tecnicoSelPaso, setTecnicoSelPaso] = useState("");
  const [dialogReasignar, setDialogReasignar] = useState(false);
  const [subcategoriaSel, setSubcategoriaSel] = useState("");
  // Cambiar proceso (subcategoría + tipo) cuando el solicitante eligió mal el asunto
  const [dialogProceso, setDialogProceso] = useState(false);
  const [procesos, setProcesos] = useState([]);
  const [procesoSub, setProcesoSub] = useState("");
  const [procesoTipo, setProcesoTipo] = useState("");
  // Menú contextual de acciones (cambiar proceso, reasignar, observadores, reabrir)
  const [menuAcciones, setMenuAcciones] = useState(null);
  // Observadores: empleados que siguen la solicitud (los manejan Admin / Mesa)
  const [dialogObservadores, setDialogObservadores] = useState(false);
  const [rfcObservador, setRfcObservador] = useState("");
  // Reabrir solicitud resuelta por error (solo Admin)
  const [dialogReabrir, setDialogReabrir] = useState(false);
  const [motivoReabrir, setMotivoReabrir] = useState("");
  // Admin / Mesa de Ayuda pueden dar la solicitud a un técnico de cualquier área
  // (casos aislados): lista completa aparte de la filtrada por categoría.
  const [tecnicosTodos, setTecnicosTodos] = useState([]);
  const [verTodasAreas, setVerTodasAreas] = useState(false);

  // Las mutaciones siguen usando el id interno (la API de acciones es por id).
  const id = solicitud?.id;

  const load = async () => {
    setLoading(true);
    try {
      const esIdLegacy = /^\d+$/.test(folioParam ?? "");
      const s = esIdLegacy
        ? await getSolicitud(folioParam)
        : await getSolicitudPorFolio(folioParam);
      if (esIdLegacy && s?.folio) {
        navigate(rutaSolicitud(s), { replace: true });
      }
      setError("");
      setSolicitud(s);
      // Cargar técnicos filtrados por la categoría de la solicitud
      const tec = await getTecnicos(s.categoria, s.subcategoria);
      setTecnicos(tec.data ?? []);
      if (
        ["ADMIN", "MESA_AYUDA"].includes(user?.rol) ||
        puede(user, "solicitudes.asignar") ||
        puede(user, "pasos.asignar")
      ) {
        const todos = await getTecnicos();
        setTecnicosTodos(todos.data ?? []);
      }
    } catch {
      setError("Error al cargar la solicitud");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [folioParam, ticketsVersion]);

  const handleEstado = async () => {
    setSaving(true);
    try {
      await cambiarEstado(id, dialogEstado, comentario || undefined);
      setDialogEstado(null);
      setComentario("");
      load();
    } finally {
      setSaving(false);
    }
  };

  const handleAsignar = async () => {
    if (!tecnicoSel) return;
    setSaving(true);
    try {
      await asignarSolicitud(id, tecnicoSel);
      setDialogTecnico(false);
      setDisponibilidad(null);
      setVerTodasAreas(false);
      load();
    } catch (err) {
      avisar({
        mensaje: err.response?.data?.error ?? "No se pudo asignar el técnico",
        severidad: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSeleccionarTecnico = async (tecnicoId) => {
    setTecnicoSel(tecnicoId);
    setDisponibilidad(null);
    const tecnico = tecnicos.find((t) => t.id === tecnicoId);
    if (!tecnico?.esEmpleadoEstructura || !tecnico?.empleadoId) return;
    setDisponibilidadLoading(true);
    try {
      const res = await getDisponibilidadTecnico(tecnico.empleadoId);
      setDisponibilidad(res);
    } catch {
      // Si falla la consulta de disponibilidad, no bloquear
    } finally {
      setDisponibilidadLoading(false);
    }
  };

  const handleAceptar = async () => {
    setSaving(true);
    try {
      await aceptarSolicitud(id);
      load();
    } finally {
      setSaving(false);
    }
  };

  const handleReasignar = async () => {
    if (!subcategoriaSel) return;
    setSaving(true);
    try {
      await reasignarAreaSolicitud(id, subcategoriaSel);
      setDialogReasignar(false);
      setSubcategoriaSel("");
      load();
    } catch (err) {
      avisar({
        mensaje: err.response?.data?.error ?? "No se pudo reasignar la solicitud",
        severidad: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  const abrirDialogProceso = async () => {
    setProcesoSub(solicitud.subcategoria);
    setProcesoTipo(solicitud.subTipo ?? "");
    setDialogProceso(true);
    if (procesos.length === 0) {
      try {
        setProcesos(await getProcesosActivos());
      } catch {
        // Sin catálogo se puede cambiar igual; solo no se muestra la vista previa de pasos
      }
    }
  };

  const handleCambiarProceso = async () => {
    setSaving(true);
    try {
      await cambiarProcesoSolicitud(id, procesoSub, procesoTipo || null);
      setDialogProceso(false);
      load();
    } catch (err) {
      avisar({
        mensaje: err.response?.data?.error ?? "No se pudo cambiar el proceso",
        severidad: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleAgregarObservador = async () => {
    const rfc = rfcObservador.trim().toUpperCase();
    if (!rfc) return;
    setSaving(true);
    try {
      const observadores = await agregarObservador(id, rfc);
      setSolicitud((s) => ({ ...s, observadores }));
      setRfcObservador("");
    } catch (err) {
      avisar({
        mensaje: err.response?.data?.error ?? "No se pudo agregar al observador",
        severidad: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleQuitarObservador = async (rfc) => {
    setSaving(true);
    try {
      const observadores = await quitarObservador(id, rfc);
      setSolicitud((s) => ({ ...s, observadores }));
    } catch (err) {
      avisar({
        mensaje: err.response?.data?.error ?? "No se pudo quitar al observador",
        severidad: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleReabrir = async () => {
    setSaving(true);
    try {
      await reabrirSolicitud(id, motivoReabrir.trim());
      setDialogReabrir(false);
      setMotivoReabrir("");
      load();
    } catch (err) {
      avisar({
        mensaje: err.response?.data?.error ?? "No se pudo reabrir la solicitud",
        severidad: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  const handlePrioridad = async (nuevaPrioridad) => {
    if (!nuevaPrioridad || nuevaPrioridad === solicitud.prioridad) return;
    setSaving(true);
    try {
      await actualizarPrioridadSolicitud(id, nuevaPrioridad);
      load();
    } finally {
      setSaving(false);
    }
  };

  const handleComentario = async (e) => {
    e.preventDefault();
    const { archivos } = adjuntosComentario;
    if (!comentario.trim() && archivos.length === 0) return;
    setSaving(true);
    try {
      await agregarComentario(id, comentario.trim(), false, archivos);
      setComentario("");
      adjuntosComentario.limpiar();
      load();
    } catch (err) {
      avisar({
        mensaje: err.response?.data?.error ?? "No se pudo enviar el comentario",
        severidad: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleAsignarPaso = async () => {
    if (!dialogAsignarPaso || !tecnicoSelPaso) return;
    setSaving(true);
    try {
      await asignarPaso(id, dialogAsignarPaso.id, tecnicoSelPaso);
      setDialogAsignarPaso(null);
      setTecnicoSelPaso("");
      setVerTodasAreas(false);
      load();
    } catch (err) {
      avisar({
        mensaje: err.response?.data?.error ?? "No se pudo asignar el técnico al paso",
        severidad: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleCompletarPaso = async () => {
    if (!dialogCompletarPaso) return;
    if (dialogCompletarPaso.labelUnidades && !cantidadPaso) return;
    setSaving(true);
    try {
      await completarPaso(id, dialogCompletarPaso.id, {
        notas: notasPaso || undefined,
        cantidadUnidades: cantidadPaso ? Number(cantidadPaso) : undefined,
      });
      setDialogCompletarPaso(null);
      setNotasPaso("");
      setCantidadPaso("");
      load();
    } finally {
      setSaving(false);
    }
  };

  if (loading)
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
        <CircularProgress />
      </Box>
    );
  if (error) return <Alert severity="error">{error}</Alert>;
  if (!solicitud) return null;

  const canActuar =
    [
      "ADMIN",
      "MESA_AYUDA",
      "TECNICO_TI",
      "TECNICO_SISTEMAS",
      "TECNICO_REDES",
      "TECNICO_ELECTRICISTA",
      "TECNICO_PLOMERO",
      "TECNICO_MOVILIDAD",
      "GESTOR_RECURSOS_MATERIALES",
      ...ROLES_RESPONSABLE_O_STAFF,
    ].includes(user?.rol) ||
    puede(user, "solicitudes.asignar") ||
    puede(user, "solicitudes.cancelar");
  // Cualquier usuario que puede ver la solicitud la comenta (staff, solicitante, honorarios)
  const canComentar = !!user;
  // Rol de responsable/staff o permiso extra (Administración → Usuarios → permisos)
  const puedeAsignarPaso =
    ROLES_RESPONSABLE_O_STAFF.includes(user?.rol) || puede(user, "pasos.asignar");
  const puedeTriage =
    ROLES_RESPONSABLE_O_STAFF.includes(user?.rol) || puede(user, "solicitudes.asignar");
  const pendienteAceptacion =
    puedeTriage && !solicitud.aceptadoEn && solicitud.estado !== "CANCELADO";
  // El atajo directo a RESUELTO (saltando EN_PROGRESO) es solo para Mesa de Ayuda/
  // Responsables — coincide con el guard de tickets.service.ts. Los técnicos solo
  // ven RESUELTO cuando el ticket ya está EN_PROGRESO (flujo normal).
  // Con flujo de pasos (ProcesoDefinicion), ASIGNADO/EN_PROGRESO los fija la
  // asignación de cada paso y el técnico cierra con "Completar paso": aquí solo
  // quedan Cancelar y, para Mesa/Responsables, Resolver directo (el backend marca
  // los pasos abiertos como OMITIDO). Mismo criterio que cambiarEstado en el API.
  const tieneFlujoPasos = (solicitud.pasos?.length ?? 0) > 0;
  // Proceso de un solo paso: completar el paso es terminar la solicitud
  const pasoUnico = (solicitud.pasos?.length ?? 0) === 1;
  const transiciones = (TRANSICIONES[solicitud.estado] ?? []).filter((estado) => {
    // Aceptada (ASIGNADO) sin técnico: primero se asigna quién atiende
    if (estado === "EN_PROGRESO" && !solicitud.tecnico) return false;
    if (tieneFlujoPasos) {
      if (estado === "ASIGNADO" || estado === "EN_PROGRESO") return false;
      if (estado === "RESUELTO") return puedeTriage;
    }
    return estado !== "RESUELTO" || solicitud.estado === "EN_PROGRESO" || puedeTriage;
  });
  const solicitudCerrada = ["RESUELTO", "CANCELADO"].includes(solicitud.estado);
  const { pasos, labels } = getPasosYLabels(solicitud.categoria);
  const activeStep = getActiveStep(solicitud.estado, pasos);
  const esStaffGlobal =
    ["ADMIN", "MESA_AYUDA"].includes(user?.rol) ||
    puede(user, "solicitudes.asignar") ||
    puede(user, "pasos.asignar");
  const usarTodasAreas = esStaffGlobal && verTodasAreas;
  const tecnicosDialogo = (usarTodasAreas ? tecnicosTodos : tecnicos).filter(
    (t) => t.id !== solicitud.tecnico?.id,
  );
  const tecnicosFiltradosPaso = dialogAsignarPaso
    ? // Los admins (solo llegan para Admin / Mesa de Ayuda) pueden tomar cualquier paso.
      (usarTodasAreas ? tecnicosTodos : tecnicos).filter(
        (t) =>
          t.id !== dialogAsignarPaso.tecnicoId &&
          (usarTodasAreas ||
            t.rol === dialogAsignarPaso.rolRequerido ||
            t.rol === "ADMIN" ||
            (t.esResponsable && (t.rolesArea ?? []).includes(dialogAsignarPaso.rolRequerido))),
      )
    : [];
  const tieneTecnico = Boolean(solicitud.tecnico);
  // Empleado que ve una solicitud ajena porque lo agregaron como observador
  const esObservador =
    user?.rol === "EMPLEADO" && Boolean(user?.rfc) && solicitud.empleadoRfc !== user.rfc;
  const manejaObservadores = ["ADMIN", "MESA_AYUDA"].includes(user?.rol);
  const accionesMenu = [
    puedeTriage &&
      !solicitudCerrada && {
        key: "proceso",
        label: "Cambiar proceso",
        icon: <AccountTreeOutlinedIcon fontSize="small" />,
        onClick: abrirDialogProceso,
      },
    puedeTriage &&
      !solicitudCerrada && {
        key: "area",
        label: "Reasignar a otra área",
        icon: <SwapHorizIcon fontSize="small" />,
        onClick: () => setDialogReasignar(true),
      },
    manejaObservadores && {
      key: "observadores",
      label: "Observadores",
      icon: <VisibilityOutlinedIcon fontSize="small" />,
      onClick: () => setDialogObservadores(true),
    },
    user?.rol === "ADMIN" &&
      solicitud.estado === "RESUELTO" && {
        key: "reabrir",
        label: "Reabrir solicitud",
        icon: <ReplayIcon fontSize="small" />,
        onClick: () => setDialogReabrir(true),
      },
  ].filter(Boolean);

  // Opciones de tipo para la subcategoría elegida en "Cambiar proceso" ("" = General / Otro)
  const opcionesTipo = procesoSub
    ? [
        ...(SUBCATEGORIAS_SUBTIPO_OBLIGATORIO.includes(procesoSub)
          ? []
          : [{ value: "", label: "General / Otro" }]),
        ...(SUB_TIPOS_POR_SUBCATEGORIA[procesoSub] ?? []),
      ]
    : [];
  const procesoDe = (sub, tipo) =>
    procesos.find((p) => p.subcategoria === sub && (p.subTipo ?? "") === (tipo ?? ""));
  const mismoProceso =
    procesoSub === solicitud.subcategoria && (procesoTipo || "") === (solicitud.subTipo ?? "");
  const tipoValido = !SUBCATEGORIAS_SUBTIPO_OBLIGATORIO.includes(procesoSub) || !!procesoTipo;
  const subcategoriasDisponibles = SUBCATEGORIAS_ACTIVAS.filter(
    (s) => s !== solicitud.subcategoria,
  );

  return (
    <Box>
      <Button startIcon={<ArrowBackIcon />} onClick={() => navigate(-1)} sx={{ mb: 2 }}>
        Volver
      </Button>

      <Grid container spacing={2} sx={{ height: "calc(100vh - 140px)" }}>
        {/* Panel izquierdo */}
        <Grid item xs={12} md={6} sx={{ overflowY: "auto", height: "100%" }}>
          <Card>
            <CardContent>
              {/* Header */}
              <Box
                sx={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  mb: 2,
                }}
              >
                <Box>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 0.5 }}>
                    <Typography
                      variant="h6"
                      color="primary"
                      fontWeight={700}
                      sx={{ fontFamily: "monospace" }}
                    >
                      {solicitud.folio ?? `#${solicitud.id}`}
                    </Typography>
                    <Typography variant="caption" color="text.disabled">
                      / #{solicitud.id}
                    </Typography>
                  </Box>
                  <Typography variant="h6" fontWeight={700}>
                    {solicitud.asunto}
                  </Typography>
                </Box>
                <Box
                  sx={{
                    display: "flex",
                    gap: 1,
                    flexWrap: "wrap",
                    justifyContent: "flex-end",
                    alignItems: "center",
                  }}
                >
                  <StatusChip estado={solicitud.estado} />
                  {puedeTriage ? (
                    <FormControl size="small" variant="standard" sx={{ minWidth: 0 }}>
                      <Select
                        value={solicitud.prioridad}
                        onChange={(e) => handlePrioridad(e.target.value)}
                        disabled={saving}
                        disableUnderline
                        renderValue={(v) => <PriorityChip prioridad={v} />}
                        sx={{
                          "&:before, &:after": { display: "none" },
                          "& .MuiSelect-select": { py: 0, pr: "20px !important", display: "flex" },
                          "& .MuiSelect-icon": { fontSize: 18, color: "text.secondary" },
                        }}
                      >
                        {["BAJA", "MEDIA", "ALTA", "URGENTE"].map((p) => (
                          <MenuItem key={p} value={p}>
                            <PriorityChip prioridad={p} />
                          </MenuItem>
                        ))}
                      </Select>
                    </FormControl>
                  ) : (
                    <PriorityChip prioridad={solicitud.prioridad} />
                  )}
                  {accionesMenu.length > 0 && (
                    <>
                      <Tooltip title="Más acciones">
                        <IconButton
                          size="small"
                          onClick={(e) => setMenuAcciones(e.currentTarget)}
                          aria-label="Más acciones"
                        >
                          <MoreVertIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      <Menu
                        anchorEl={menuAcciones}
                        open={Boolean(menuAcciones)}
                        onClose={() => setMenuAcciones(null)}
                        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
                        transformOrigin={{ vertical: "top", horizontal: "right" }}
                      >
                        {accionesMenu.map((a) => (
                          <MenuItem
                            key={a.key}
                            dense
                            onClick={() => {
                              setMenuAcciones(null);
                              a.onClick();
                            }}
                          >
                            <ListItemIcon>{a.icon}</ListItemIcon>
                            <ListItemText>{a.label}</ListItemText>
                          </MenuItem>
                        ))}
                      </Menu>
                    </>
                  )}
                </Box>
              </Box>

              <Typography
                variant="body2"
                color="text.secondary"
                sx={{ mb: 2, p: 1.5, bgcolor: "rgba(0,0,0,0.03)", borderRadius: 1 }}
              >
                {solicitud.descripcion}
              </Typography>

              {/* Proceso actual (subcategoría + tipo) y cambio si se eligió mal */}
              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 1,
                  flexWrap: "wrap",
                  mb: 2,
                }}
              >
                <Box>
                  <Typography variant="caption" color="text.secondary" fontWeight={700}>
                    PROCESO
                  </Typography>
                  <Typography variant="body2">
                    {etiquetaProceso(solicitud.subcategoria, solicitud.subTipo)}
                  </Typography>
                </Box>
              </Box>

              {/* Capturas / documentos adjuntos al crear la solicitud */}
              <AdjuntosLista
                adjuntos={(solicitud.adjuntos ?? []).filter((a) => a.comentarioId == null)}
                sx={{ mb: 2 }}
              />

              {/* Equipamiento/materiales solicitados (recursosAdicionales — JSON serializado) */}
              {solicitud.recursosAdicionales &&
                (() => {
                  let parsed = null;
                  try {
                    parsed = JSON.parse(solicitud.recursosAdicionales);
                  } catch {
                    return null;
                  }
                  if (!parsed) return null;
                  return (
                    <Box sx={{ mb: 2 }}>
                      <Typography
                        variant="caption"
                        color="text.secondary"
                        fontWeight={600}
                        display="block"
                        gutterBottom
                      >
                        EQUIPAMIENTO / MATERIALES SOLICITADOS
                      </Typography>
                      {(parsed.tipo === "SALA_JUNTAS" || parsed.tipo === "MOBILIARIO") && (
                        <Box sx={{ display: "flex", flexDirection: "column", gap: 0.5 }}>
                          {parsed.equipo?.length > 0 && (
                            <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5 }}>
                              {parsed.equipo.map((item) => (
                                <Chip
                                  key={item}
                                  label={item}
                                  size="small"
                                  variant="outlined"
                                  color="info"
                                />
                              ))}
                            </Box>
                          )}
                          {parsed.asistentes && (
                            <Typography variant="body2" color="text.secondary">
                              Asistentes: {parsed.asistentes}
                            </Typography>
                          )}
                          {(parsed.fechaUso || parsed.horaInicio || parsed.horaFin) && (
                            <Typography variant="body2" color="text.secondary">
                              Uso: {parsed.fechaUso ?? "—"}
                              {parsed.horaInicio && ` ${parsed.horaInicio}`}
                              {parsed.horaFin && ` – ${parsed.horaFin}`}
                            </Typography>
                          )}
                        </Box>
                      )}
                      {parsed.tipo === "PRESTAMO_EQUIPO" && (
                        <Box sx={{ display: "flex", flexDirection: "column", gap: 0.5 }}>
                          <Chip
                            label={parsed.equipoPreferido}
                            size="small"
                            color="primary"
                            variant="outlined"
                            sx={{ alignSelf: "flex-start" }}
                          />
                          {parsed.descripcion && (
                            <Typography variant="body2" color="text.secondary">
                              {parsed.descripcion}
                            </Typography>
                          )}
                        </Box>
                      )}
                      {parsed.tipo === "PAPELERIA" && parsed.articulos?.length > 0 && (
                        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5 }}>
                          {parsed.articulos.map((a) => (
                            <Chip
                              key={a.articulo}
                              label={a.cantidad ? `${a.articulo} (${a.cantidad})` : a.articulo}
                              size="small"
                              variant="outlined"
                              color="info"
                            />
                          ))}
                        </Box>
                      )}
                    </Box>
                  );
                })()}

              {esObservador && (
                <Alert severity="info" sx={{ mb: 2 }}>
                  Estás como <strong>observador</strong> de esta solicitud: puedes ver su avance y
                  comentar.
                </Alert>
              )}

              <DatosSolicitante solicitud={solicitud} />

              {(solicitud.observadores?.length ?? 0) > 0 && (
                <Box sx={{ mb: 2 }}>
                  <Typography variant="caption" color="text.secondary" fontWeight={700}>
                    OBSERVADORES
                  </Typography>
                  <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5, mt: 0.5 }}>
                    {solicitud.observadores.map((o) => (
                      <Chip
                        key={o.empleadoRfc}
                        size="small"
                        variant="outlined"
                        icon={<VisibilityOutlinedIcon />}
                        label={o.empleado?.nombreCompleto ?? "Empleado"}
                      />
                    ))}
                  </Box>
                </Box>
              )}

              <Grid container spacing={1} sx={{ mb: 2 }}>
                {[
                  ["Área", solicitud.area?.label],
                  ["Piso", LABEL_PISO[solicitud.piso] ?? solicitud.piso],
                  [
                    "Disponible en su área",
                    solicitud.disponibleDesde && solicitud.disponibleHasta
                      ? `${solicitud.disponibleDesde} a ${solicitud.disponibleHasta} h`
                      : "Sin horario indicado",
                  ],
                  ["Categoría", solicitud.subcategoria?.replace("_", " ")],
                  ...(Array.isArray(solicitud.respuestasGuia) ? solicitud.respuestasGuia : []).map(
                    (r) => [r.pregunta, r.respuesta],
                  ),
                  [
                    "Técnico",
                    solicitud.tecnico
                      ? `${solicitud.tecnico.nombre} ${solicitud.tecnico.apellidos}`
                      : "Sin asignar",
                  ],
                  [
                    "Creado",
                    format(new Date(solicitud.createdAt), "dd/MM/yyyy HH:mm", { locale: es }),
                  ],
                  solicitud.fechaResolucion && [
                    "Resuelto",
                    format(new Date(solicitud.fechaResolucion), "dd/MM/yyyy HH:mm", { locale: es }),
                  ],
                ]
                  .filter(Boolean)
                  .map(([k, v]) => (
                    <Grid item xs={6} key={k}>
                      <Typography variant="caption" color="text.secondary">
                        {k}
                      </Typography>
                      <Typography variant="body2">{v}</Typography>
                    </Grid>
                  ))}
              </Grid>

              {/* Flujo de la solicitud */}
              {!["CANCELADO"].includes(solicitud.estado) && (
                <Box sx={{ mb: 2 }}>
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    fontWeight={700}
                    display="block"
                    sx={{ mb: 1, letterSpacing: 0.5 }}
                  >
                    FLUJO DE LA SOLICITUD
                  </Typography>
                  <Stepper activeStep={activeStep} alternativeLabel>
                    {pasos.map((paso) => (
                      <Step key={paso}>
                        <StepLabel>{labels[paso]}</StepLabel>
                      </Step>
                    ))}
                  </Stepper>
                </Box>
              )}

              {/* Pasos del proceso (solo para tickets con flujo multi-paso) */}
              {solicitud.pasos?.length > 0 && (
                <Box sx={{ mb: 2 }}>
                  <Divider sx={{ my: 2 }} />
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    fontWeight={700}
                    display="block"
                    sx={{ mb: 1.5, letterSpacing: 0.5 }}
                  >
                    FLUJO DE ATENCIÓN
                  </Typography>
                  <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
                    {solicitud.pasos.map((paso) => {
                      const esActivo = paso.estado === "EN_PROGRESO";
                      const esCompletado = paso.estado === "COMPLETADO";
                      const esPendiente = paso.estado === "PENDIENTE";
                      const esOmitido = paso.estado === "OMITIDO";
                      // Permiso extra "Completar pasos de otros técnicos": cualquier paso en curso
                      const esMiPaso =
                        esActivo &&
                        Boolean(paso.tecnicoId) &&
                        (paso.tecnicoId === user?.id || puede(user, "pasos.completar_cualquiera"));
                      // Flujo secuencial: solo se asigna cuando los pasos previos ya cerraron
                      const anterioresCerrados = solicitud.pasos
                        .filter((p) => p.orden < paso.orden)
                        .every((p) => p.estado === "COMPLETADO" || p.estado === "OMITIDO");

                      return (
                        <Box
                          key={paso.id}
                          sx={{
                            p: 1.5,
                            borderRadius: 1,
                            border: "1px solid",
                            borderColor: esActivo
                              ? "primary.main"
                              : esCompletado
                                ? "success.main"
                                : "divider",
                            bgcolor: esActivo
                              ? "primary.50"
                              : esCompletado
                                ? "success.50"
                                : "background.paper",
                            opacity: esPendiente || esOmitido ? 0.7 : 1,
                          }}
                        >
                          <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 0.5 }}>
                            {/* Número de paso */}
                            <Box
                              sx={{
                                width: 22,
                                height: 22,
                                borderRadius: "50%",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                fontSize: 11,
                                fontWeight: 700,
                                bgcolor: esCompletado
                                  ? "success.main"
                                  : esActivo
                                    ? "primary.main"
                                    : "grey.300",
                                color: esCompletado || esActivo ? "white" : "text.secondary",
                                flexShrink: 0,
                              }}
                            >
                              {esCompletado ? "✓" : paso.orden}
                            </Box>

                            <Typography variant="body2" fontWeight={600} sx={{ flex: 1 }}>
                              {paso.nombre ?? `Paso ${paso.orden}`}
                            </Typography>

                            {/* Chip de estado */}
                            <Chip
                              label={
                                paso.estado === "EN_PROGRESO"
                                  ? "En progreso"
                                  : paso.estado === "COMPLETADO"
                                    ? "Completado"
                                    : esOmitido
                                      ? "Omitido"
                                      : "Pendiente"
                              }
                              size="small"
                              color={
                                paso.estado === "EN_PROGRESO"
                                  ? "primary"
                                  : paso.estado === "COMPLETADO"
                                    ? "success"
                                    : "default"
                              }
                              sx={{ height: 20, fontSize: 10 }}
                            />
                          </Box>

                          {/* Técnico asignado */}
                          {paso.tecnico && (
                            <Typography variant="caption" color="text.secondary" display="block">
                              Técnico: {paso.tecnico.nombre} {paso.tecnico.apellidos}
                            </Typography>
                          )}

                          {/* Fecha completado */}
                          {paso.completadoAt && (
                            <Typography variant="caption" color="text.disabled" display="block">
                              Completado:{" "}
                              {format(new Date(paso.completadoAt), "dd/MM/yyyy HH:mm", {
                                locale: es,
                              })}
                            </Typography>
                          )}

                          {/* Unidades atendidas */}
                          {paso.cantidadUnidades != null && paso.labelUnidades && (
                            <Chip
                              label={`${paso.cantidadUnidades} ${paso.labelUnidades}`}
                              size="small"
                              variant="outlined"
                              color="success"
                              sx={{ mt: 0.5, height: 20, fontSize: 10 }}
                            />
                          )}

                          {/* Botón completar paso — solo si es MI paso activo */}
                          {esMiPaso && (
                            <Button
                              size="small"
                              variant="contained"
                              color="success"
                              sx={{ mt: 1 }}
                              onClick={() => setDialogCompletarPaso(paso)}
                            >
                              {pasoUnico ? "Completar" : "Completar paso"}
                            </Button>
                          )}

                          {/* Asignar técnico (paso PENDIENTE) o reasignarlo (paso en curso) */}
                          {puedeAsignarPaso &&
                            !pendienteAceptacion &&
                            !solicitudCerrada &&
                            ((anterioresCerrados &&
                              paso.estado === "PENDIENTE" &&
                              !paso.tecnicoId) ||
                              (paso.estado === "EN_PROGRESO" && paso.tecnicoId)) && (
                              <Button
                                size="small"
                                variant="outlined"
                                color="primary"
                                sx={{ mt: 1 }}
                                onClick={() => {
                                  setDialogAsignarPaso(paso);
                                  setTecnicoSelPaso("");
                                }}
                              >
                                {paso.tecnicoId ? "Reasignar técnico" : "Asignar técnico"}
                              </Button>
                            )}
                        </Box>
                      );
                    })}
                  </Box>
                </Box>
              )}

              {/* Triage: aceptar o reasignar antes de poder asignar técnico */}
              {pendienteAceptacion && (
                <Box sx={{ mb: 2 }}>
                  <Alert severity="info" sx={{ mb: 1 }}>
                    Esta solicitud aún no ha sido aceptada por el área. Acéptala si corresponde a tu
                    área, o reasígnala al área correcta.
                  </Alert>
                  <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
                    <Button
                      size="small"
                      variant="contained"
                      color="success"
                      onClick={handleAceptar}
                      disabled={saving}
                    >
                      {saving ? <CircularProgress size={18} /> : "Aceptar"}
                    </Button>
                    <Button
                      size="small"
                      variant="outlined"
                      onClick={() => setDialogReasignar(true)}
                      disabled={saving}
                    >
                      Reasignar a otra área
                    </Button>
                  </Box>
                </Box>
              )}
              {solicitud.aceptadoPor && (
                <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 2 }}>
                  Aceptada por {solicitud.aceptadoPor.nombre} {solicitud.aceptadoPor.apellidos}
                  {solicitud.aceptadoEn &&
                    ` — ${format(new Date(solicitud.aceptadoEn), "dd/MM/yyyy HH:mm", { locale: es })}`}
                </Typography>
              )}

              {/* Acciones */}
              {canActuar && !pendienteAceptacion && (
                <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", mb: 2 }}>
                  {puedeTriage && !tieneFlujoPasos && !solicitudCerrada && (
                    <Button size="small" variant="outlined" onClick={() => setDialogTecnico(true)}>
                      {tieneTecnico ? "Reasignar técnico" : "Asignar técnico"}
                    </Button>
                  )}
                  {transiciones.map((estado) => (
                    <Button
                      key={estado}
                      size="small"
                      variant={estado === "CANCELADO" ? "outlined" : "contained"}
                      color={estado === "CANCELADO" ? "error" : "primary"}
                      onClick={() => setDialogEstado(estado)}
                    >
                      {getTransicionLabel(solicitud.estado, estado, solicitud.categoria)}
                    </Button>
                  ))}
                </Box>
              )}
              {user?.rol === "EMPLEADO" && !esObservador && solicitud.estado === "ABIERTO" && (
                <Button
                  size="small"
                  variant="outlined"
                  color="error"
                  onClick={() => setDialogEstado("CANCELADO")}
                  sx={{ mb: 2 }}
                >
                  Cancelar solicitud
                </Button>
              )}

              <Divider sx={{ my: 2 }} />

              {/* Historial */}
              <Typography variant="subtitle2" fontWeight={700} gutterBottom>
                Historial
              </Typography>
              <Box sx={{ display: "flex", flexDirection: "column", gap: 1, mb: 2 }}>
                {(solicitud.historial ?? []).map((h) => (
                  <Box key={h.id} sx={{ display: "flex", gap: 1.5, alignItems: "flex-start" }}>
                    <Box
                      sx={{
                        width: 8,
                        height: 8,
                        borderRadius: "50%",
                        bgcolor: "primary.main",
                        mt: 0.7,
                        flexShrink: 0,
                      }}
                    />
                    <Box>
                      <Typography variant="body2">
                        <strong>{ESTADO_LABEL[h.estadoNuevo]}</strong>
                        {h.estadoAnterior && ` (antes: ${ESTADO_LABEL[h.estadoAnterior]})`}
                      </Typography>
                      {h.comentario && (
                        <Typography variant="caption" color="text.secondary">
                          {h.comentario}
                        </Typography>
                      )}
                      <Typography variant="caption" color="text.disabled" display="block">
                        {format(new Date(h.createdAt), "dd/MM HH:mm", { locale: es })}
                      </Typography>
                    </Box>
                  </Box>
                ))}
              </Box>

              <Divider sx={{ my: 2 }} />

              {/* Comentarios */}
              <Typography variant="subtitle2" fontWeight={700} gutterBottom>
                Comentarios
              </Typography>
              <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5, mb: 2 }}>
                {(solicitud.comentarios ?? []).map((c) => (
                  <Box key={c.id} sx={{ display: "flex", gap: 1.5 }}>
                    <Avatar
                      sx={{
                        width: 28,
                        height: 28,
                        fontSize: 13,
                        bgcolor: c.empleado ? "secondary.main" : "primary.dark",
                      }}
                    >
                      {(autorComentario(c)[0] ?? "U").toUpperCase()}
                    </Avatar>
                    <Box sx={{ flex: 1 }}>
                      <Box sx={{ display: "flex", gap: 1, alignItems: "center" }}>
                        <Typography variant="caption" fontWeight={600}>
                          {autorComentario(c)}
                        </Typography>
                        {c.empleado && (
                          <Chip
                            label="Solicitante"
                            size="small"
                            sx={{ height: 14, fontSize: 10 }}
                          />
                        )}
                        {c.esInterno && (
                          <Chip label="Interno" size="small" sx={{ height: 14, fontSize: 10 }} />
                        )}
                        <Typography variant="caption" color="text.disabled">
                          {format(new Date(c.createdAt), "dd/MM HH:mm", { locale: es })}
                        </Typography>
                      </Box>
                      {c.texto && (
                        <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
                          {c.texto}
                        </Typography>
                      )}
                      <AdjuntosLista
                        adjuntos={(solicitud.adjuntos ?? []).filter((a) => a.comentarioId === c.id)}
                        sx={{ mt: 0.75 }}
                      />
                    </Box>
                  </Box>
                ))}
              </Box>

              {canComentar && (
                <Box
                  component="form"
                  onSubmit={handleComentario}
                  onPaste={adjuntosComentario.onPaste}
                  sx={{ display: "flex", flexDirection: "column", gap: 1 }}
                >
                  <AdjuntosSelector adjuntos={adjuntosComentario} soloPreview />
                  <Box sx={{ display: "flex", gap: 1, alignItems: "flex-end" }}>
                    <AdjuntosSelector
                      adjuntos={adjuntosComentario}
                      compacto
                      soloBoton
                      disabled={saving}
                    />
                    <TextField
                      value={comentario}
                      onChange={(e) => setComentario(e.target.value)}
                      placeholder="Agregar comentario... (Ctrl+V pega una captura)"
                      size="small"
                      fullWidth
                      multiline
                      maxRows={3}
                    />
                    <Button
                      type="submit"
                      variant="contained"
                      disabled={
                        (!comentario.trim() && adjuntosComentario.archivos.length === 0) || saving
                      }
                    >
                      Enviar
                    </Button>
                  </Box>
                </Box>
              )}
            </CardContent>
          </Card>
        </Grid>

        {/* Panel 3D */}
        <Grid item xs={12} md={6} sx={{ height: "100%" }}>
          <BuildingViewer
            raiseArea
            autoHighlight={
              solicitud.areaId
                ? { floor: solicitud.area?.floor ?? 0, roomId: solicitud.areaId }
                : undefined
            }
            sx={{ height: "100%" }}
          />
        </Grid>
      </Grid>

      {/* Dialog cambio de estado */}
      <Dialog open={Boolean(dialogEstado)} onClose={() => setDialogEstado(null)}>
        <DialogTitle>Cambiar estado a: {ESTADO_LABEL[dialogEstado]}</DialogTitle>
        <DialogContent>
          <TextField
            label="Comentario (opcional)"
            value={comentario}
            onChange={(e) => setComentario(e.target.value)}
            fullWidth
            multiline
            rows={3}
            sx={{ mt: 1 }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogEstado(null)}>Cancelar</Button>
          <Button variant="contained" onClick={handleEstado} disabled={saving}>
            {saving ? <CircularProgress size={18} /> : "Confirmar"}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Dialog asignar técnico */}
      <Dialog
        open={dialogTecnico}
        onClose={() => {
          setDialogTecnico(false);
          setDisponibilidad(null);
          setTecnicoSel("");
        }}
      >
        <DialogTitle>{tieneTecnico ? "Reasignar técnico" : "Asignar técnico"}</DialogTitle>
        <DialogContent sx={{ minWidth: 360 }}>
          {tieneTecnico && (
            <Alert severity="info" sx={{ mb: 1.5 }}>
              Actualmente la atiende {solicitud.tecnico.nombre} {solicitud.tecnico.apellidos}. Se le
              notificará que ya no está a su cargo.
            </Alert>
          )}
          {esStaffGlobal && (
            <FormControlLabel
              control={
                <Checkbox
                  size="small"
                  checked={verTodasAreas}
                  onChange={(e) => {
                    setVerTodasAreas(e.target.checked);
                    setTecnicoSel("");
                  }}
                />
              }
              label="Mostrar técnicos de todas las áreas"
            />
          )}
          {!usarTodasAreas && solicitud?.categoria && (
            <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 1 }}>
              Mostrando{" "}
              {solicitud.categoria === "TECNOLOGIAS"
                ? "técnicos informáticos"
                : solicitud.categoria === "SERVICIOS"
                  ? "técnicos de servicios"
                  : "gestores de recursos materiales"}{" "}
              para solicitudes de{" "}
              {solicitud.categoria === "TECNOLOGIAS"
                ? "Tecnologías"
                : solicitud.categoria === "SERVICIOS"
                  ? "Servicios"
                  : "Recursos Materiales"}
              .
            </Typography>
          )}
          <FormControl fullWidth sx={{ mt: 1 }}>
            <InputLabel>Técnico</InputLabel>
            <Select
              value={tecnicoSel}
              label="Técnico"
              onChange={(e) => handleSeleccionarTecnico(e.target.value)}
            >
              {tecnicosDialogo.map((t) => (
                <MenuItem key={t.id} value={t.id}>
                  {t.nombre} {t.apellidos} ({etiquetaAtiende(t)}) — {t.ticketsActivos ?? 0} activo
                  {t.ticketsActivos === 1 ? "" : "s"}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          {disponibilidadLoading && (
            <Box sx={{ display: "flex", alignItems: "center", gap: 1, mt: 1.5 }}>
              <CircularProgress size={16} />
              <Typography variant="caption" color="text.secondary">
                Verificando disponibilidad...
              </Typography>
            </Box>
          )}
          {!disponibilidadLoading && disponibilidad && !disponibilidad.disponible && (
            <Alert severity="warning" sx={{ mt: 1.5 }}>
              {disponibilidad.motivo}
            </Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => {
              setDialogTecnico(false);
              setDisponibilidad(null);
              setTecnicoSel("");
            }}
          >
            Cancelar
          </Button>
          <Button variant="contained" onClick={handleAsignar} disabled={!tecnicoSel || saving}>
            {saving ? <CircularProgress size={18} /> : "Asignar"}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Dialog cambiar proceso */}
      <Dialog open={dialogProceso} onClose={() => setDialogProceso(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Cambiar proceso</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
            Actual: <strong>{etiquetaProceso(solicitud.subcategoria, solicitud.subTipo)}</strong>
          </Typography>
          <Alert severity="warning" sx={{ mb: 2 }}>
            Al cambiar el proceso la atención se reinicia: vuelve a «Abierto», se retira al técnico
            y se generan los pasos del nuevo proceso. Si el nuevo proceso es de otra área, esa área
            deberá aceptarla.
          </Alert>
          <FormControl fullWidth sx={{ mb: 2 }}>
            <InputLabel>Subcategoría</InputLabel>
            <Select
              value={procesoSub}
              label="Subcategoría"
              onChange={(e) => {
                const sub = e.target.value;
                setProcesoSub(sub);
                setProcesoTipo(
                  SUBCATEGORIAS_SUBTIPO_OBLIGATORIO.includes(sub)
                    ? (SUB_TIPOS_POR_SUBCATEGORIA[sub]?.[0]?.value ?? "")
                    : "",
                );
              }}
            >
              {Object.entries(SUBCATEGORIAS_POR_CATEGORIA)
                .filter(([cat]) => CATEGORIAS_ACTIVAS.includes(cat))
                .flatMap(([cat, subs]) => [
                  <MenuItem key={cat} disabled sx={{ fontWeight: 700, opacity: "1 !important" }}>
                    {LABEL_CATEGORIA[cat] ?? cat}
                  </MenuItem>,
                  ...subs.map((sub) => (
                    <MenuItem key={sub} value={sub} sx={{ pl: 4 }}>
                      {LABEL_SUBCATEGORIA[sub] ?? sub}
                    </MenuItem>
                  )),
                ])}
            </Select>
          </FormControl>

          {/* Procesos disponibles de la subcategoría, con sus pasos visibles */}
          <Typography variant="caption" color="text.secondary" fontWeight={700} display="block">
            PROCESOS DISPONIBLES
          </Typography>
          <Box sx={{ display: "flex", flexDirection: "column", gap: 1, mt: 1 }}>
            {(opcionesTipo.length > 0 ? opcionesTipo : [{ value: "", label: "General" }]).map(
              (op) => {
                const proc = procesoDe(procesoSub, op.value);
                const conPasos = proc && proc.tipoFlujo !== "PENDIENTE" && proc.pasos?.length > 0;
                const elegido = (procesoTipo || "") === op.value;
                const esActual =
                  procesoSub === solicitud.subcategoria && op.value === (solicitud.subTipo ?? "");
                return (
                  <Box
                    key={op.value || "general"}
                    onClick={() => setProcesoTipo(op.value)}
                    sx={{
                      p: 1.5,
                      borderRadius: 1,
                      border: "2px solid",
                      borderColor: elegido ? "primary.main" : "divider",
                      cursor: "pointer",
                      "&:hover": { borderColor: elegido ? "primary.main" : "text.disabled" },
                    }}
                  >
                    <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                      <Typography variant="body2" fontWeight={600}>
                        {op.label}
                      </Typography>
                      {esActual && <Chip label="Actual" size="small" sx={{ height: 20 }} />}
                    </Box>
                    {proc?.nombre && (
                      <Typography variant="caption" color="text.secondary" display="block">
                        {proc.nombre}
                        {proc.descripcion ? ` — ${proc.descripcion}` : ""}
                      </Typography>
                    )}
                    {conPasos ? (
                      <Box component="ol" sx={{ m: 0, mt: 0.5, pl: 2.5 }}>
                        {proc.pasos.map((paso) => (
                          <Typography component="li" variant="caption" key={paso.id}>
                            {paso.nombre}{" "}
                            <Typography component="span" variant="caption" color="text.disabled">
                              ({LABEL_ROL[paso.rolRequerido] ?? paso.rolRequerido})
                            </Typography>
                          </Typography>
                        ))}
                      </Box>
                    ) : (
                      <Typography variant="caption" color="text.disabled" display="block">
                        Sin pasos definidos: se atiende asignando un técnico directamente.
                      </Typography>
                    )}
                  </Box>
                );
              },
            )}
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogProceso(false)}>Cancelar</Button>
          <Button
            variant="contained"
            onClick={handleCambiarProceso}
            disabled={!procesoSub || mismoProceso || !tipoValido || saving}
          >
            {saving ? <CircularProgress size={18} /> : "Cambiar proceso"}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Dialog observadores (Admin / Mesa de Ayuda) */}
      <Dialog
        open={dialogObservadores}
        onClose={() => {
          setDialogObservadores(false);
          setRfcObservador("");
        }}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle>Observadores</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Un observador ve la solicitud y todo su flujo y puede comentar, pero no puede cancelarla
            ni cambiarla.
          </Typography>
          <Box sx={{ display: "flex", gap: 1, mb: 2 }}>
            <TextField
              label="RFC del empleado"
              size="small"
              value={rfcObservador}
              onChange={(e) => setRfcObservador(e.target.value.toUpperCase().slice(0, 13))}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAgregarObservador();
                }
              }}
              fullWidth
              autoFocus
            />
            <Button
              variant="contained"
              onClick={handleAgregarObservador}
              disabled={rfcObservador.trim().length < 12 || saving}
            >
              Agregar
            </Button>
          </Box>
          {(solicitud?.observadores?.length ?? 0) === 0 ? (
            <Typography variant="body2" color="text.disabled">
              Sin observadores.
            </Typography>
          ) : (
            <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
              {solicitud.observadores.map((o) => (
                <Box
                  key={o.empleadoRfc}
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    gap: 1,
                    p: 1,
                    border: "1px solid",
                    borderColor: "divider",
                    borderRadius: 1,
                  }}
                >
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography variant="body2" fontWeight={600}>
                      {o.empleado?.nombreCompleto ?? "Empleado"}
                    </Typography>
                    {o.empleado?.area?.label && (
                      <Typography variant="caption" color="text.secondary" display="block">
                        {o.empleado.area.label}
                      </Typography>
                    )}
                    {o.agregadoPor && (
                      <Typography variant="caption" color="text.disabled" display="block">
                        Agregado por {o.agregadoPor.nombre} {o.agregadoPor.apellidos}
                      </Typography>
                    )}
                  </Box>
                  <Tooltip title="Quitar observador">
                    <span>
                      <IconButton
                        size="small"
                        onClick={() => handleQuitarObservador(o.empleadoRfc)}
                        disabled={saving}
                      >
                        <DeleteOutlineIcon fontSize="small" />
                      </IconButton>
                    </span>
                  </Tooltip>
                </Box>
              ))}
            </Box>
          )}
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => {
              setDialogObservadores(false);
              setRfcObservador("");
            }}
          >
            Cerrar
          </Button>
        </DialogActions>
      </Dialog>

      {/* Dialog reabrir solicitud (solo Admin) */}
      <Dialog
        open={dialogReabrir}
        onClose={() => {
          setDialogReabrir(false);
          setMotivoReabrir("");
        }}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle>Reabrir solicitud</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            La solicitud regresa al estado que tenía antes de marcarse como resuelta (o «En
            progreso» si no se puede determinar) y se reabren los pasos pendientes.
          </Typography>
          <TextField
            label="Motivo de la reapertura"
            value={motivoReabrir}
            onChange={(e) => setMotivoReabrir(e.target.value)}
            fullWidth
            multiline
            minRows={2}
            required
            autoFocus
            helperText="Queda registrado en el historial"
          />
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => {
              setDialogReabrir(false);
              setMotivoReabrir("");
            }}
          >
            Cancelar
          </Button>
          <Button
            variant="contained"
            color="warning"
            onClick={handleReabrir}
            disabled={motivoReabrir.trim().length < 5 || saving}
          >
            {saving ? <CircularProgress size={18} /> : "Reabrir"}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Dialog reasignar área */}
      <Dialog
        open={dialogReasignar}
        onClose={() => {
          setDialogReasignar(false);
          setSubcategoriaSel("");
        }}
      >
        <DialogTitle>Reasignar a otra área</DialogTitle>
        <DialogContent sx={{ minWidth: 360 }}>
          {solicitud?.estado !== "ABIERTO" && (
            <Alert severity="warning" sx={{ mb: 1 }}>
              La solicitud ya está en atención. Al reasignarla se retira al técnico, el avance de
              pasos se reinicia y la nueva área deberá aceptarla y asignarle un técnico.
            </Alert>
          )}
          <FormControl fullWidth sx={{ mt: 1 }}>
            <InputLabel>Nueva subcategoría</InputLabel>
            <Select
              value={subcategoriaSel}
              label="Nueva subcategoría"
              onChange={(e) => setSubcategoriaSel(e.target.value)}
            >
              {subcategoriasDisponibles.map((s) => (
                <MenuItem key={s} value={s}>
                  {LABEL_SUBCATEGORIA[s] ?? s}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => {
              setDialogReasignar(false);
              setSubcategoriaSel("");
            }}
          >
            Cancelar
          </Button>
          <Button
            variant="contained"
            onClick={handleReasignar}
            disabled={!subcategoriaSel || saving}
          >
            {saving ? <CircularProgress size={18} /> : "Reasignar"}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Dialog asignar técnico al paso */}
      <Dialog
        open={Boolean(dialogAsignarPaso)}
        onClose={() => {
          setDialogAsignarPaso(null);
          setTecnicoSelPaso("");
        }}
      >
        <DialogTitle>
          {dialogAsignarPaso?.tecnicoId ? "Reasignar técnico" : "Asignar técnico"} —{" "}
          {dialogAsignarPaso?.nombre ?? `Paso ${dialogAsignarPaso?.orden}`}
        </DialogTitle>
        <DialogContent sx={{ minWidth: 340 }}>
          {esStaffGlobal && (
            <FormControlLabel
              control={
                <Checkbox
                  size="small"
                  checked={verTodasAreas}
                  onChange={(e) => {
                    setVerTodasAreas(e.target.checked);
                    setTecnicoSelPaso("");
                  }}
                />
              }
              label="Mostrar técnicos de todas las áreas"
            />
          )}
          {tecnicosFiltradosPaso.length === 0 ? (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
              {`No hay técnicos disponibles con el rol requerido (${dialogAsignarPaso?.rolRequerido}).`}{" "}
              Si el paso corresponde a otra área de soporte, lo asigna su responsable o Mesa de
              Ayuda.
            </Typography>
          ) : (
            <FormControl fullWidth sx={{ mt: 1 }}>
              <InputLabel>Técnico</InputLabel>
              <Select
                value={tecnicoSelPaso}
                label="Técnico"
                onChange={(e) => setTecnicoSelPaso(e.target.value)}
              >
                {tecnicosFiltradosPaso.map((t) => (
                  <MenuItem key={t.id} value={t.id}>
                    {t.nombre} {t.apellidos}
                    {t.rol === "ADMIN" || t.esResponsable ? ` (${etiquetaAtiende(t)})` : ""} —{" "}
                    {t.ticketsActivos ?? 0} activo
                    {t.ticketsActivos === 1 ? "" : "s"}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          )}
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => {
              setDialogAsignarPaso(null);
              setTecnicoSelPaso("");
            }}
          >
            Cancelar
          </Button>
          <Button
            variant="contained"
            onClick={handleAsignarPaso}
            disabled={!tecnicoSelPaso || saving || tecnicosFiltradosPaso.length === 0}
          >
            {saving ? <CircularProgress size={18} /> : "Asignar"}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Dialog completar paso */}
      <Dialog
        open={Boolean(dialogCompletarPaso)}
        onClose={() => {
          setDialogCompletarPaso(null);
          setNotasPaso("");
          setCantidadPaso("");
        }}
      >
        <DialogTitle>
          {pasoUnico ? "Completar solicitud" : "Completar paso"}:{" "}
          {dialogCompletarPaso?.nombre ?? `Paso ${dialogCompletarPaso?.orden}`}
        </DialogTitle>
        <DialogContent sx={{ minWidth: 340 }}>
          {dialogCompletarPaso?.labelUnidades && (
            <TextField
              label={dialogCompletarPaso.labelUnidades}
              type="number"
              value={cantidadPaso}
              onChange={(e) => setCantidadPaso(e.target.value)}
              fullWidth
              required
              inputProps={{ min: 1 }}
              sx={{ mt: 1, mb: 2 }}
              helperText="Campo obligatorio para este tipo de paso"
            />
          )}
          <TextField
            label="Notas (opcional)"
            value={notasPaso}
            onChange={(e) => setNotasPaso(e.target.value)}
            fullWidth
            multiline
            rows={3}
            sx={{ mt: dialogCompletarPaso?.labelUnidades ? 0 : 1 }}
          />
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => {
              setDialogCompletarPaso(null);
              setNotasPaso("");
              setCantidadPaso("");
            }}
          >
            Cancelar
          </Button>
          <Button
            variant="contained"
            color="success"
            onClick={handleCompletarPaso}
            disabled={saving || (Boolean(dialogCompletarPaso?.labelUnidades) && !cantidadPaso)}
          >
            {saving ? <CircularProgress size={18} /> : "Confirmar"}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};
