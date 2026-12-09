import { useEffect, useMemo, useState } from "react";
import {
  Box,
  Typography,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TablePagination,
  Paper,
  Tooltip,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  TextField,
  InputAdornment,
  CircularProgress,
  Chip,
  Button,
  Tabs,
  Tab,
  LinearProgress,
  FormControlLabel,
  Switch,
} from "@mui/material";
import SearchIcon from "@mui/icons-material/Search";
import AddIcon from "@mui/icons-material/Add";
import AccessTimeIcon from "@mui/icons-material/AccessTime";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import CancelIcon from "@mui/icons-material/Cancel";
import FilterAltOffIcon from "@mui/icons-material/FilterAltOff";
import { useNavigate, useSearchParams } from "react-router-dom";
import { getSolicitudes, rutaSolicitud } from "../api/solicitudes.js";
import { StatusChip } from "../components/common/StatusChip.jsx";
import { PriorityChip } from "../components/common/PriorityChip.jsx";
import { useAuthStore } from "../store/auth.js";
import { useNotifStore } from "../store/notificaciones.js";
import { puede } from "../utils/permisos.js";
import { LABEL_SUBCATEGORIA, LABEL_CATEGORIA } from "@stf/shared";
import { format, formatDistanceToNowStrict } from "date-fns";
import { es } from "date-fns/locale";

const ESTADOS_FINALES = ["RESUELTO", "CANCELADO"];
const PRIORIDADES = ["URGENTE", "ALTA", "MEDIA", "BAJA"];

// Pestañas del pizarrón: "ACTIVOS" y "FINALES" son grupos que entiende el API
const PESTANAS = [
  { value: "ACTIVOS", label: "Activas", estados: ["ABIERTO", "ASIGNADO", "EN_PROGRESO"] },
  { value: "ABIERTO", label: "Abiertas", estados: ["ABIERTO"] },
  { value: "ASIGNADO", label: "Asignadas", estados: ["ASIGNADO"] },
  { value: "EN_PROGRESO", label: "En progreso", estados: ["EN_PROGRESO"] },
  { value: "RESUELTO", label: "Resueltas", estados: ["RESUELTO"] },
  { value: "CANCELADO", label: "Canceladas", estados: ["CANCELADO"] },
  {
    value: "TODAS",
    label: "Todas",
    estados: ["ABIERTO", "ASIGNADO", "EN_PROGRESO", "RESUELTO", "CANCELADO"],
  },
];

const ORDENES = [
  { value: "urgencia", label: "Más urgentes primero" },
  { value: "recientes", label: "Más recientes primero" },
  { value: "antiguos", label: "Más antiguas primero" },
];

// Estilo fuerte de las cerradas: fila teñida + chip sólido (antes solo un gris tenue)
const ESTILO_FINAL = {
  RESUELTO: {
    color: "#2e7d32",
    fondo: "rgba(46,125,50,0.07)",
    icono: CheckCircleIcon,
    label: "Resuelta",
  },
  CANCELADO: {
    color: "#c62828",
    fondo: "rgba(198,40,40,0.06)",
    icono: CancelIcon,
    label: "Cancelada",
  },
};

const COLOR_PRIORIDAD = { URGENTE: "#d32f2f", ALTA: "#ef6c00", MEDIA: "#f9a825", BAJA: "#90a4ae" };

const DEFAULTS = { estado: "ACTIVOS", orden: "urgencia", pagina: "0", porPagina: "25" };

// Área que atiende cada rol de paso (para "Paso 2 de 3 · Redes")
const AREA_POR_ROL = {
  TECNICO_TI: "Soporte TI",
  TECNICO_REDES: "Redes",
  TECNICO_SISTEMAS: "Sistemas",
  TECNICO_ELECTRICISTA: "Mantenimiento",
  TECNICO_PLOMERO: "Mantenimiento",
  TECNICO_MOVILIDAD: "Movilidad",
};
const PASO_CERRADO = ["COMPLETADO", "OMITIDO"];
const nombreCompleto = (u) => (u ? `${u.nombre} ${u.apellidos ?? ""}`.trim() : null);

/**
 * Quién atiende y en qué va: en procesos de varios pasos el técnico es el del paso
 * actual (no el del paso anterior), y si se reasignó de área se avisa "Devuelta de …"
 * para que se note que ya lleva avance.
 */
function CeldaAsignacion({ s }) {
  const final = ESTADOS_FINALES.includes(s.estado);
  const pasos = s.pasos ?? [];
  const actual = pasos.find((p) => !PASO_CERRADO.includes(p.estado));
  const completados = pasos.filter((p) => p.estado === "COMPLETADO").length;
  const reasignacion = [...(s.historial ?? [])]
    .reverse()
    .map((h) => (h.comentario ?? "").match(/^Reasignado de (.+?) a (.+?) \(/))
    .find(Boolean);

  const tecnico = final ? s.tecnico : actual ? actual.tecnico : s.tecnico;
  const area = actual ? AREA_POR_ROL[actual.rolRequerido] : null;
  const porAceptar = !final && !s.aceptadoEn;

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 0.25, alignItems: "flex-start" }}>
      <Typography
        variant="caption"
        noWrap
        sx={{ maxWidth: "100%" }}
        color={tecnico ? "text.primary" : final ? "text.disabled" : "warning.dark"}
        fontWeight={tecnico ? 400 : 600}
      >
        {tecnico
          ? nombreCompleto(tecnico)
          : final
            ? "—"
            : porAceptar
              ? "Por aceptar"
              : `Por asignar${area ? ` en ${area}` : ""}`}
      </Typography>
      {!final && pasos.length > 1 && actual && (
        <Typography variant="caption" color="text.secondary" sx={{ fontSize: 11 }}>
          Paso {actual.orden} de {pasos.length}
          {area ? ` · ${area}` : ""}
          {completados > 0 ? ` · ${completados} hecho${completados > 1 ? "s" : ""}` : ""}
        </Typography>
      )}
      {!final && reasignacion && (
        <Tooltip title={`Reasignada de ${reasignacion[1]} a ${reasignacion[2]}`}>
          <Chip
            label={`↩ Devuelta de ${reasignacion[1]}`}
            size="small"
            sx={{
              height: 18,
              fontSize: 10,
              fontWeight: 700,
              bgcolor: "#ede7f6",
              color: "#5e35b1",
              maxWidth: "100%",
            }}
          />
        </Tooltip>
      )}
    </Box>
  );
}

/** Chip de estado: sólido y con ícono para resueltas/canceladas. */
function EstadoChip({ estado }) {
  const fin = ESTILO_FINAL[estado];
  if (!fin) return <StatusChip estado={estado} />;
  const Icono = fin.icono;
  return (
    <Chip
      icon={<Icono sx={{ "&&": { color: "#fff" } }} />}
      label={fin.label}
      size="small"
      sx={{ bgcolor: fin.color, color: "#fff", fontWeight: 700 }}
    />
  );
}

export const SolicitudListPage = () => {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const ticketsVersion = useNotifStore((s) => s.ticketsVersion);
  const [params, setParams] = useSearchParams();

  // Filtros en la URL: se conservan al entrar a un detalle y regresar
  const f = (k) => params.get(k) ?? DEFAULTS[k] ?? "";
  const estado = f("estado");
  const prioridad = f("prioridad");
  const categoria = f("categoria");
  const desde = f("desde");
  const hasta = f("hasta");
  const orden = f("orden");
  const q = f("q");
  const mios = f("mios") === "1";
  const pagina = parseInt(f("pagina"), 10) || 0;
  const porPagina = parseInt(f("porPagina"), 10) || 25;

  const setFiltro = (cambios, { resetPagina = true } = {}) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(cambios)) {
      if (v === "" || v == null || v === DEFAULTS[k]) next.delete(k);
      else next.set(k, String(v));
    }
    if (resetPagina && !("pagina" in cambios)) next.delete("pagina");
    setParams(next, { replace: true });
  };

  // Búsqueda con pausa: no consulta en cada tecla
  const [busqueda, setBusqueda] = useState(q);
  useEffect(() => setBusqueda(q), [q]);
  useEffect(() => {
    if (busqueda.trim() === q) return;
    const t = setTimeout(() => setFiltro({ q: busqueda.trim() }), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busqueda]);

  const [data, setData] = useState({ tickets: [], total: 0, conteos: {} });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let vigente = true;
    setLoading(true);
    setError("");
    getSolicitudes({
      estado: estado === "TODAS" ? undefined : estado,
      prioridad: prioridad || undefined,
      categoria: categoria || undefined,
      desde: desde || undefined,
      hasta: hasta || undefined,
      q: q || undefined,
      mios: mios ? 1 : undefined,
      orden,
      page: pagina + 1,
      limit: porPagina,
    })
      .then((res) => {
        if (!vigente) return;
        setData({ tickets: res.tickets ?? [], total: res.total ?? 0, conteos: res.conteos ?? {} });
      })
      .catch(() => vigente && setError("No se pudieron cargar las solicitudes"))
      .finally(() => vigente && setLoading(false));
    return () => {
      vigente = false;
    };
  }, [
    estado,
    prioridad,
    categoria,
    desde,
    hasta,
    q,
    orden,
    pagina,
    porPagina,
    mios,
    ticketsVersion,
  ]);

  const conteoPestana = useMemo(() => {
    const c = data.conteos ?? {};
    return Object.fromEntries(
      PESTANAS.map((p) => [p.value, p.estados.reduce((s, e) => s + (c[e] ?? 0), 0)]),
    );
  }, [data.conteos]);

  const hayFiltros = Boolean(prioridad || categoria || desde || hasta || q || mios);
  const verEmpleado = user?.rol !== "EMPLEADO";
  const verTecnico = user?.rol !== "EMPLEADO";
  const columnas = 7 + (verEmpleado ? 1 : 0) + (verTecnico ? 1 : 0);
  const { tickets } = data;
  // Separador "Resueltas / Canceladas" cuando se mezclan con activas (orden por urgencia)
  const primerFinalIdx =
    orden === "urgencia" && tickets.some((t) => !ESTADOS_FINALES.includes(t.estado))
      ? tickets.findIndex((t) => ESTADOS_FINALES.includes(t.estado))
      : -1;

  return (
    <Box>
      <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 1 }}>
        <Typography variant="h5" fontWeight={700}>
          Solicitudes
        </Typography>
        {(["ADMIN", "MESA_AYUDA", "EMPLEADO"].includes(user?.rol) ||
          puede(user, "solicitudes.crear_empleado")) && (
          <Button
            variant="contained"
            startIcon={<AddIcon />}
            onClick={() => navigate("/solicitudes/nueva")}
            size="small"
          >
            Nueva Solicitud
          </Button>
        )}
      </Box>

      {/* Pestañas por estado con conteo */}
      <Paper variant="outlined" sx={{ borderRadius: 2, mb: 1.5 }}>
        <Tabs
          value={estado}
          onChange={(_e, v) => setFiltro({ estado: v })}
          variant="scrollable"
          scrollButtons="auto"
        >
          {PESTANAS.map((p) => {
            const fin = ESTILO_FINAL[p.value];
            return (
              <Tab
                key={p.value}
                value={p.value}
                sx={{ textTransform: "none", minHeight: 44 }}
                label={
                  <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
                    <span>{p.label}</span>
                    <Chip
                      label={conteoPestana[p.value] ?? 0}
                      size="small"
                      sx={{
                        height: 20,
                        fontSize: 11,
                        fontWeight: 700,
                        ...(fin && { bgcolor: fin.color, color: "#fff" }),
                      }}
                    />
                  </Box>
                }
              />
            );
          })}
        </Tabs>
      </Paper>

      {/* Filtros */}
      <Box sx={{ display: "flex", gap: 1.5, mb: 1.5, flexWrap: "wrap", alignItems: "center" }}>
        <TextField
          size="small"
          placeholder="Buscar folio, asunto, RFC o nombre…"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          sx={{ minWidth: 260, flex: "1 1 260px" }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon fontSize="small" />
              </InputAdornment>
            ),
          }}
        />
        <FormControl size="small" sx={{ minWidth: 140 }}>
          <InputLabel>Urgencia</InputLabel>
          <Select
            value={prioridad}
            label="Urgencia"
            onChange={(e) => setFiltro({ prioridad: e.target.value })}
          >
            <MenuItem value="">Todas</MenuItem>
            {PRIORIDADES.map((p) => (
              <MenuItem key={p} value={p}>
                <Box
                  component="span"
                  sx={{
                    width: 10,
                    height: 10,
                    borderRadius: "50%",
                    bgcolor: COLOR_PRIORIDAD[p],
                    display: "inline-block",
                    mr: 1,
                  }}
                />
                {p.charAt(0) + p.slice(1).toLowerCase()}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
        {user?.rol !== "EMPLEADO" && (
          <FormControl size="small" sx={{ minWidth: 190 }}>
            <InputLabel>Categoría</InputLabel>
            <Select
              value={categoria}
              label="Categoría"
              onChange={(e) => setFiltro({ categoria: e.target.value })}
            >
              <MenuItem value="">Todas</MenuItem>
              {Object.entries(LABEL_CATEGORIA).map(([k, label]) => (
                <MenuItem key={k} value={k}>
                  {label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        )}
        <TextField
          size="small"
          type="date"
          label="Creada desde"
          value={desde}
          onChange={(e) => setFiltro({ desde: e.target.value })}
          InputLabelProps={{ shrink: true }}
          inputProps={{ max: hasta || undefined }}
          sx={{ width: 160 }}
        />
        <TextField
          size="small"
          type="date"
          label="Creada hasta"
          value={hasta}
          onChange={(e) => setFiltro({ hasta: e.target.value })}
          InputLabelProps={{ shrink: true }}
          inputProps={{ min: desde || undefined }}
          sx={{ width: 160 }}
        />
        <FormControl size="small" sx={{ minWidth: 200 }}>
          <InputLabel>Ordenar</InputLabel>
          <Select
            value={orden}
            label="Ordenar"
            onChange={(e) => setFiltro({ orden: e.target.value })}
          >
            {ORDENES.map((o) => (
              <MenuItem key={o.value} value={o.value}>
                {o.label}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
        {user?.rol !== "EMPLEADO" && (
          <Tooltip title="Las que atiendes (directo o en algún paso), creaste o aceptaste">
            <FormControlLabel
              sx={{ mr: 0 }}
              control={
                <Switch
                  size="small"
                  checked={mios}
                  onChange={(e) => setFiltro({ mios: e.target.checked ? "1" : "" })}
                />
              }
              label={<Typography variant="body2">Ver los míos</Typography>}
            />
          </Tooltip>
        )}
        {hayFiltros && (
          <Button
            size="small"
            startIcon={<FilterAltOffIcon />}
            onClick={() => {
              setBusqueda("");
              setFiltro({ prioridad: "", categoria: "", desde: "", hasta: "", q: "", mios: "" });
            }}
          >
            Limpiar filtros
          </Button>
        )}
      </Box>

      <TableContainer component={Paper} sx={{ borderRadius: 2, position: "relative" }}>
        {loading && (
          <LinearProgress sx={{ position: "absolute", top: 0, left: 0, right: 0, zIndex: 2 }} />
        )}
        <Table size="small">
          <TableHead>
            <TableRow sx={{ "& th": { fontWeight: 700, bgcolor: "grey.100" } }}>
              <TableCell>Folio</TableCell>
              <TableCell>Asunto</TableCell>
              <TableCell>Categoría</TableCell>
              <TableCell>Estado</TableCell>
              <TableCell>Urgencia</TableCell>
              {verEmpleado && <TableCell>Solicitante</TableCell>}
              {verTecnico && <TableCell>Técnico</TableCell>}
              <TableCell>Creada</TableCell>
              <TableCell>Cerrada</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {!loading && error ? (
              <TableRow>
                <TableCell colSpan={columnas} align="center" sx={{ py: 4, color: "error.main" }}>
                  {error}
                </TableCell>
              </TableRow>
            ) : tickets.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={columnas}
                  align="center"
                  sx={{ py: 6, color: "text.secondary" }}
                >
                  {loading ? <CircularProgress size={24} /> : "No hay solicitudes que coincidan"}
                </TableCell>
              </TableRow>
            ) : (
              tickets.flatMap((s, idx) => {
                const fin = ESTILO_FINAL[s.estado];
                const creada = new Date(s.createdAt);
                const filas = [];
                if (idx === primerFinalIdx) {
                  filas.push(
                    <TableRow key="separador-finales">
                      <TableCell
                        colSpan={columnas}
                        sx={{
                          bgcolor: "grey.200",
                          py: 0.75,
                          borderTop: "3px solid",
                          borderColor: "grey.400",
                        }}
                      >
                        <Typography variant="caption" fontWeight={800} letterSpacing={1}>
                          RESUELTAS / CANCELADAS
                        </Typography>
                      </TableCell>
                    </TableRow>,
                  );
                }
                filas.push(
                  <TableRow
                    key={s.id}
                    hover
                    onClick={() => navigate(rutaSolicitud(s))}
                    sx={{
                      cursor: "pointer",
                      bgcolor: fin?.fondo,
                      // Barra lateral: color del estado final o de la urgencia
                      "& td:first-of-type": {
                        borderLeft: `5px solid ${fin ? fin.color : (COLOR_PRIORIDAD[s.prioridad] ?? "transparent")}`,
                      },
                    }}
                  >
                    <TableCell sx={{ whiteSpace: "nowrap" }}>
                      <Typography
                        variant="body2"
                        sx={{
                          fontFamily: "monospace",
                          fontWeight: 700,
                          color: fin ? fin.color : "primary.main",
                        }}
                      >
                        {s.folio ?? `#${s.id}`}
                      </Typography>
                      {user?.rol === "EMPLEADO" && s.empleadoRfc !== user.rfc && (
                        <Chip
                          label="Observando"
                          size="small"
                          sx={{ mt: 0.25, height: 18, fontSize: 10 }}
                        />
                      )}
                    </TableCell>
                    <TableCell sx={{ maxWidth: 280 }}>
                      <Typography
                        variant="body2"
                        noWrap
                        fontWeight={fin ? 400 : 600}
                        sx={{
                          textDecoration: s.estado === "CANCELADO" ? "line-through" : "none",
                          color: fin ? "text.secondary" : "text.primary",
                        }}
                      >
                        {s.asunto}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" noWrap component="div">
                        {s.area?.label ?? "—"}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography variant="caption">
                        {LABEL_SUBCATEGORIA[s.subcategoria] ?? s.subcategoria}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <EstadoChip estado={s.estado} />
                    </TableCell>
                    <TableCell>
                      {fin ? (
                        <Typography variant="caption" color="text.disabled">
                          —
                        </Typography>
                      ) : (
                        <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                          <PriorityChip prioridad={s.prioridad} />
                          {s.prioridad === "URGENTE" && !s.prioridadManual && (
                            <Tooltip title="Escalada por tiempo sin atención">
                              <AccessTimeIcon fontSize="small" sx={{ color: "error.main" }} />
                            </Tooltip>
                          )}
                        </Box>
                      )}
                    </TableCell>
                    {verEmpleado && (
                      <TableCell sx={{ maxWidth: 200 }}>
                        <Typography variant="caption" noWrap component="div">
                          {s.empleado?.nombreCompleto ?? s.empleadoRfc}
                        </Typography>
                      </TableCell>
                    )}
                    {verTecnico && (
                      <TableCell sx={{ maxWidth: 220 }}>
                        <CeldaAsignacion s={s} />
                      </TableCell>
                    )}
                    <TableCell sx={{ whiteSpace: "nowrap" }}>
                      <Tooltip title={format(creada, "dd/MM/yyyy HH:mm", { locale: es })}>
                        <Box>
                          <Typography variant="caption" component="div">
                            {format(creada, "dd MMM yyyy", { locale: es })}
                          </Typography>
                          <Typography variant="caption" color="text.secondary" component="div">
                            hace {formatDistanceToNowStrict(creada, { locale: es })}
                          </Typography>
                        </Box>
                      </Tooltip>
                    </TableCell>
                    <TableCell sx={{ whiteSpace: "nowrap" }}>
                      <Typography variant="caption" color="text.secondary">
                        {fin && s.fechaResolucion
                          ? format(new Date(s.fechaResolucion), "dd MMM HH:mm", { locale: es })
                          : "—"}
                      </Typography>
                    </TableCell>
                  </TableRow>,
                );
                return filas;
              })
            )}
          </TableBody>
        </Table>
        <TablePagination
          component="div"
          count={data.total}
          page={Math.min(pagina, Math.max(0, Math.ceil(data.total / porPagina) - 1))}
          onPageChange={(_e, p) => setFiltro({ pagina: String(p) }, { resetPagina: false })}
          rowsPerPage={porPagina}
          onRowsPerPageChange={(e) => setFiltro({ porPagina: e.target.value })}
          rowsPerPageOptions={[25, 50, 100]}
          labelRowsPerPage="Por página"
          labelDisplayedRows={({ from, to, count }) => `${from}–${to} de ${count}`}
        />
      </TableContainer>
    </Box>
  );
};
