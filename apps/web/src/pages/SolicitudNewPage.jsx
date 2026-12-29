import { useEffect, useState, useRef, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useUnsavedChanges } from "../hooks/useUnsavedChanges.jsx";
import {
  Box,
  Grid,
  Card,
  CardContent,
  Typography,
  TextField,
  Select,
  MenuItem,
  FormControl,
  InputLabel,
  Button,
  Alert,
  CircularProgress,
  Chip,
  Skeleton,
  Autocomplete,
  FormGroup,
  FormControlLabel,
  Checkbox,
  Divider,
  Paper,
} from "@mui/material";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";
import { TimePicker } from "@mui/x-date-pickers/TimePicker";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import dayjs from "dayjs";
import "dayjs/locale/es";
import utc from "dayjs/plugin/utc";
import timezone from "dayjs/plugin/timezone";
dayjs.extend(utc);
dayjs.extend(timezone);
import StorageIcon from "@mui/icons-material/Storage";
import LaptopIcon from "@mui/icons-material/Laptop";
import WifiIcon from "@mui/icons-material/Wifi";
import ManageAccountsIcon from "@mui/icons-material/ManageAccounts";
import EmailIcon from "@mui/icons-material/Email";
import LanguageIcon from "@mui/icons-material/Language";
import PhoneIcon from "@mui/icons-material/Phone";
import PlumbingIcon from "@mui/icons-material/Plumbing";
import LightbulbIcon from "@mui/icons-material/Lightbulb";
import ElevatorIcon from "@mui/icons-material/Elevator";
import MeetingRoomIcon from "@mui/icons-material/MeetingRoom";
import VideocamIcon from "@mui/icons-material/Videocam";
import DevicesIcon from "@mui/icons-material/Devices";
import ChairIcon from "@mui/icons-material/Chair";
import DescriptionIcon from "@mui/icons-material/Description";
import SearchIcon from "@mui/icons-material/Search";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import {
  createSolicitud,
  getSolicitante,
  rutaSolicitud,
  subirAdjuntos,
} from "../api/solicitudes.js";
import { getPerfil } from "../api/usuarios.js";
import { useAdjuntos, AdjuntosSelector } from "../components/common/Adjuntos.jsx";
import { ThemeProvider, createTheme } from "@mui/material/styles";

// Campos compactos en el formulario: la idea es ver todo sin tener que hacer scroll
const temaCompacto = (tema) =>
  createTheme(tema, {
    components: {
      MuiTextField: { defaultProps: { size: "small" } },
      MuiFormControl: { defaultProps: { size: "small" } },
      MuiAutocomplete: { defaultProps: { size: "small" } },
    },
  });
import { avisar } from "../store/dialogs.js";
import { getAreas } from "../api/catalogos.js";
import { useAuthStore } from "../store/auth.js";
import { BuildingViewer } from "../components/Building3D/BuildingViewer.jsx";
import {
  SUBCATEGORIAS_POR_CATEGORIA,
  CATEGORIAS_ACTIVAS,
  LABEL_SUBCATEGORIA,
  LABEL_CATEGORIA,
  DESCRIPCION_SUBCATEGORIA,
  LABEL_PISO,
  SUB_TIPO_EQUIPOS,
  SUB_TIPO_SISTEMAS,
  SUB_TIPO_RED,
  SUB_TIPO_CUENTAS,
  SUB_TIPO_CORREO,
  SUB_TIPO_PORTALES,
  PREGUNTAS_GUIA,
  SUB_TIPO_TELEFONIA,
  ASISTENTE_EQUIPOS,
  MAX_TICKETS_ACTIVOS_EMPLEADO,
  SUB_TIPOS_POR_SUBCATEGORIA,
} from "@stf/shared";
import { filtrarAreasAgrupadas } from "../utils/busquedaAreas.js";

const CATEGORIA_STYLE = {
  "Tecnologías de la Información": { border: "#1565c0", bg: "#e3f0fd" },
  "Servicios Generales": { border: "#2e7d32", bg: "#e6f4ea" },
  "Recursos Materiales": { border: "#e65100", bg: "#fef3e2" },
};

const SUBCATEGORIA_ICON = {
  SISTEMAS_INSTITUCIONALES: <StorageIcon fontSize="small" />,
  EQUIPOS_DISPOSITIVOS: <LaptopIcon fontSize="small" />,
  RED_INTERNET: <WifiIcon fontSize="small" />,
  CUENTAS_DOMINIO: <ManageAccountsIcon fontSize="small" />,
  CORREO_OUTLOOK: <EmailIcon fontSize="small" />,
  PORTALES_WEB: <LanguageIcon fontSize="small" />,
  TELEFONIA_CONMUTADOR: <PhoneIcon fontSize="small" />,
  SANITARIOS: <PlumbingIcon fontSize="small" />,
  ILUMINACION: <LightbulbIcon fontSize="small" />,
  MOVILIDAD: <ElevatorIcon fontSize="small" />,
  SALA_JUNTAS: <MeetingRoomIcon fontSize="small" />,
  EQUIPO_AUDIOVISUAL: <VideocamIcon fontSize="small" />,
  PRESTAMO_EQUIPO: <DevicesIcon fontSize="small" />,
  MOBILIARIO: <ChairIcon fontSize="small" />,
  PAPELERIA: <DescriptionIcon fontSize="small" />,
};

// Palabras con las que la gente busca cada tipo de solicitud (además del nombre)
const PALABRAS_CLAVE = {
  SISTEMAS_INSTITUCIONALES:
    "sistema sirh siast sefip correspondencia xml testado contratos aplicacion desarrollo plataforma",
  EQUIPOS_DISPOSITIVOS:
    "computadora computo pc cpu laptop equipo impresora escaner monitor pantalla teclado mouse prende enciende lenta virus office formateo formatear configurar instalar programa software toner",
  RED_INTERNET: "internet red wifi conexion cable navegar lento",
  CUENTAS_DOMINIO:
    "dominio windows computadora iniciar inicio sesion contraseña contrasena password bloqueada olvide usuario alta ingreso",
  CORREO_OUTLOOK:
    "correo outlook email mail buzon cuenta capacidad espacio lleno verificacion autenticador contrasena respaldo pst",
  PORTALES_WEB:
    "portal portales pagina web sitio transparencia finanzas publicar publicacion actualizar enlace liga",
  TELEFONIA_CONMUTADOR:
    "telefono teléfono extension extensión conmutador llamada llamar marcar marcacion linea tono auricular celular larga distancia titular",
  SANITARIOS: "baño sanitario wc agua fuga lavabo cisterna tuberia",
  ILUMINACION: "luz luces lampara foco luminaria electrica contacto apagon",
  MOVILIDAD: "elevador escalera rampa acceso",
  SALA_JUNTAS: "sala junta juntas reunion reservar capacitacion",
  EQUIPO_AUDIOVISUAL:
    "proyector cañon pantalla bocina bocinas hdmi microfono audio video presentacion",
  PRESTAMO_EQUIPO: "prestamo prestar laptop tablet equipo",
  MOBILIARIO: "silla sillas escritorio mueble muebles archivero mesa",
  PAPELERIA: "papeleria papel hojas folders plumas boligrafos toner clips grapas",
};

// Normaliza texto para comparación (quita acentos, minúsculas)
const norm = (s) =>
  String(s ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
const palabrasDe = (s) =>
  norm(s)
    .split(/[^a-z0-9ñ]+/)
    .filter(Boolean);
const PALABRAS_VACIAS = new Set(
  "de del la las el los en y o u a al con por para mi mis me se que un una no es su tu".split(" "),
);

// Lista plana de todas las opciones para el Autocomplete
const OPCIONES_SUBCATEGORIA = Object.entries(SUBCATEGORIAS_POR_CATEGORIA)
  .filter(([cat]) => CATEGORIAS_ACTIVAS.includes(cat))
  .flatMap(([cat, subs]) =>
    subs.map((sub) => {
      const label = LABEL_SUBCATEGORIA[sub] ?? sub;
      const descripcion = DESCRIPCION_SUBCATEGORIA[sub] ?? "";
      const tipos = (SUB_TIPOS_POR_SUBCATEGORIA[sub] ?? []).map((t) => t.label).join(" ");
      return {
        categoria: cat,
        subcategoria: sub,
        labelCategoria: LABEL_CATEGORIA[cat] ?? cat,
        label,
        descripcion,
        // Índices de búsqueda: fuerte (nombre, tipos y palabras clave) y débil (descripción)
        fuertes: palabrasDe(`${label} ${tipos} ${PALABRAS_CLAVE[sub] ?? ""}`),
        debiles: palabrasDe(descripcion),
      };
    }),
  );

/**
 * Busca por palabras completas (por inicio de palabra, no fragmentos sueltos): antes
 * "equipo" o "re" traían opciones de Recursos Materiales por cualquier parecido en la
 * descripción. Primero se usan nombre, tipos y palabras clave; la descripción solo
 * cuenta si nada coincidió de forma directa.
 */
const filtrarOpciones = (options, { inputValue }) => {
  const todas = palabrasDe(inputValue);
  const palabras = todas.filter((p) => !PALABRAS_VACIAS.has(p));
  if (palabras.length === 0) return todas.length ? [] : options;
  const coincide = (indice, p) => indice.some((w) => w.startsWith(p));
  const fuertes = options.filter((o) => palabras.every((p) => coincide(o.fuertes, p)));
  if (fuertes.length > 0) return fuertes;
  // Sin coincidencias directas: descripción, solo con palabras de 4+ letras
  const largas = palabras.filter((p) => p.length >= 4);
  if (largas.length === 0) return [];
  return options.filter((o) =>
    largas.every((p) => coincide(o.fuertes, p) || coincide(o.debiles, p)),
  );
};

// ── Opciones fijas por subcategoría ──────────────────────────────────────────

const EQUIPO_SALA_JUNTAS = [
  { key: "proyector", label: "Proyector / Cañón" },
  { key: "microfono", label: "Micrófono" },
  { key: "bocinas", label: "Bocinas" },
  { key: "papeleria", label: "Papelería / Material impreso" },
  { key: "pantalla", label: "Pantalla" },
];

const EQUIPO_PRESTAMO = [
  "Laptop",
  "Proyector",
  "Tableta",
  "Cámara",
  "Cable HDMI",
  "Mouse / Teclado",
  "Otro",
];

const ARTICULOS_PAPELERIA = [
  { key: "hojas", label: "Hojas blancas (resma)" },
  { key: "folders", label: "Folders" },
  { key: "boligrafos", label: "Bolígrafos" },
  { key: "postit", label: "Post-it" },
  { key: "grapas", label: "Grapas / Perforadora" },
  { key: "clips", label: "Clips" },
  { key: "otro", label: "Otro" },
];

export const SolicitudNewPage = () => {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const [areas, setAreas] = useState([]);
  const [loadingAreas, setLoadingAreas] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  // Guardia síncrona contra doble clic/submit: el state `loading` tarda un
  // ciclo de render en deshabilitar el botón, tiempo suficiente para que un
  // doble clic rápido dispare handleSubmit dos veces y cree la solicitud duplicada.
  const submittingRef = useRef(false);
  // areaId del área a enfocar en el visor 3D (zoom real vía FLY_TO_AREA, no
  // solo HIGHLIGHT_ROOM) — arranca con el área del empleado y cambia al
  // seleccionar otra ubicación en el formulario.
  const [focusAreaId, setFocusAreaId] = useState(null);
  // user.area viene como string desde login/OTP, pero por robustez se acepta
  // también el formato objeto ({ label }) que devuelven otros endpoints.
  const userAreaLabel = typeof user?.area === "string" ? user.area : (user?.area?.label ?? "");

  // Estado para campos adicionales por subcategoría
  const [salaJuntasEquipo, setSalaJuntasEquipo] = useState({});
  const [salaJuntasAsistentes, setSalaJuntasAsistentes] = useState("");
  const [prestamoEquipo, setPrestamoEquipo] = useState("");
  const [prestamoDescripcion, setPrestamoDescripcion] = useState("");
  const [papeleriaItems, setPapeleriaItems] = useState({});
  const [papeleriaCantidades, setPapeleriaCantidades] = useState({});
  // Fecha y hora de uso (compartidos para SALA_JUNTAS y MOBILIARIO)
  const [fechaUso, setFechaUso] = useState("");
  const [horaInicio, setHoraInicio] = useState("");
  // Horario en que se puede encontrar al solicitante en su área (opcional)
  const [dispDesde, setDispDesde] = useState("");
  const [dispHasta, setDispHasta] = useState("");
  const [horaFin, setHoraFin] = useState("");

  const adjuntos = useAdjuntos();
  const [form, setForm] = useState({
    asunto: "",
    descripcion: "",
    categoria: "",
    subcategoria: "",
    subTipo: "",
    respuestasGuia: {},
    asistente: [],
    // Empleado: su área. Mesa/Admin: se llena con el área del empleado al escribir el RFC
    ubicacionAreaId: user?.rol === "EMPLEADO" ? (user?.areaId ?? "") : "",
    rfcSolicitante: "",
  });

  useEffect(() => {
    setLoadingAreas(true);
    getAreas()
      .then((r) => setAreas(r.data ?? []))
      .finally(() => setLoadingAreas(false));
    // Zoom automático al área del empleado al cargar (si ya tiene una asignada)
    if (user?.areaId) {
      setFocusAreaId(user.areaId);
    }
  }, []);

  // Extensión del solicitante: si ya la tiene registrada se precarga; si no, es obligatoria.
  // extensionRegistrada: undefined = aún no se sabe, null = no tiene, string = la que tiene.
  const [extension, setExtension] = useState("");
  const [extensionRegistrada, setExtensionRegistrada] = useState(undefined);

  // Empleado: se consulta su perfil (el usuario en localStorage puede estar desactualizado)
  useEffect(() => {
    if (user?.rol !== "EMPLEADO") return;
    getPerfil()
      .then((p) => {
        const ext = p?.extension?.trim() || null;
        setExtensionRegistrada(ext);
        setExtension(ext ?? "");
      })
      .catch(() => setExtensionRegistrada(null));
  }, []);

  // Mesa de Ayuda / Admin: al completar el RFC se traen los datos del empleado y se
  // precarga la tarjeta (nombre, puesto, ubicación y extensión). Lo que ya se haya
  // elegido a mano (ubicación) no se pisa.
  // solicitante: undefined = sin consultar, "cargando", null = no existe, objeto = encontrado
  const [solicitante, setSolicitante] = useState(undefined);
  const ubicacionManualRef = useRef(false);
  useEffect(() => {
    if (user?.rol === "EMPLEADO") return;
    const rfc = form.rfcSolicitante.trim();
    setExtensionRegistrada(undefined);
    setSolicitante(undefined);
    if (rfc.length < 12) return;
    let vigente = true;
    setSolicitante("cargando");
    getSolicitante(rfc)
      .then((emp) => {
        if (!vigente) return;
        setSolicitante(emp);
        const ext = emp?.extension?.trim() || null;
        setExtensionRegistrada(ext);
        if (ext) setExtension(ext);
        if (emp?.areaId && !ubicacionManualRef.current) {
          set("ubicacionAreaId", emp.areaId);
          setFocusAreaId(emp.areaId);
        }
      })
      .catch(() => {
        if (!vigente) return;
        setSolicitante(null);
        setExtensionRegistrada(null);
      });
    return () => {
      vigente = false;
    };
  }, [form.rfcSolicitante]);

  const set = (k, v) => setForm((prev) => ({ ...prev, [k]: v }));

  // Preguntas guía de Equipos: cada respuesta abre la siguiente pregunta o elige el tipo
  const nodosAsistente = [ASISTENTE_EQUIPOS];
  for (const idx of form.asistente) {
    const opcion = nodosAsistente[nodosAsistente.length - 1].opciones[idx];
    if (!opcion?.siguiente) break;
    nodosAsistente.push(opcion.siguiente);
  }
  const elegirAsistente = (nivel, idx) => {
    const opcion = nodosAsistente[nivel].opciones[idx];
    setForm((prev) => ({
      ...prev,
      asistente: [...prev.asistente.slice(0, nivel), idx],
      subTipo: opcion?.subTipo ?? "",
    }));
  };
  const respuestasAsistente = () =>
    nodosAsistente
      .map((nodo, nivel) => ({
        pregunta: nodo.pregunta,
        respuesta: nodo.opciones[form.asistente[nivel]]?.label,
      }))
      .filter((r) => r.respuesta);

  // Al cambiar subcategoría, limpiar los campos adicionales
  const handleSubcategoriaChange = (val) => {
    setForm((prev) => ({
      ...prev,
      subcategoria: val,
      subTipo: "",
      respuestasGuia: {},
      asistente: [],
    }));
    setSalaJuntasEquipo({});
    setSalaJuntasAsistentes("");
    setPrestamoEquipo("");
    setPrestamoDescripcion("");
    setPapeleriaItems({});
    setPapeleriaCantidades({});
    setFechaUso("");
    setHoraInicio("");
    setHoraFin("");
  };

  // Hay cambios si el usuario escribió algo en los campos principales
  const isDirty =
    form.asunto.trim().length > 0 ||
    form.descripcion.trim().length > 0 ||
    form.categoria !== "" ||
    form.subcategoria !== "";
  const { ConfirmDialog } = useUnsavedChanges(isDirty);

  const puedeCrear =
    user?.rol !== "EMPLEADO" || (user?.ticketsActivos ?? 0) < (user?.limiteTickets ?? MAX_TICKETS_ACTIVOS_EMPLEADO);

  // Serializar campos adicionales a JSON
  const buildRecursosAdicionales = () => {
    const sub = form.subcategoria;
    if (sub === "SALA_JUNTAS") {
      const equipoSeleccionado = EQUIPO_SALA_JUNTAS.filter((e) => salaJuntasEquipo[e.key]).map(
        (e) => e.label,
      );
      return JSON.stringify({
        tipo: "SALA_JUNTAS",
        equipo: equipoSeleccionado,
        asistentes: salaJuntasAsistentes || null,
        fechaUso: fechaUso || null,
        horaInicio: horaInicio || null,
        horaFin: horaFin || null,
      });
    }
    if (sub === "MOBILIARIO") {
      return JSON.stringify({
        tipo: "MOBILIARIO",
        fechaUso: fechaUso || null,
        horaInicio: horaInicio || null,
        horaFin: horaFin || null,
      });
    }
    if (sub === "PRESTAMO_EQUIPO") {
      if (!prestamoEquipo) return null;
      return JSON.stringify({
        tipo: "PRESTAMO_EQUIPO",
        equipoPreferido: prestamoEquipo,
        descripcion: prestamoDescripcion || null,
      });
    }
    if (sub === "PAPELERIA") {
      const articulos = ARTICULOS_PAPELERIA.filter((a) => papeleriaItems[a.key]).map((a) => ({
        articulo: a.label,
        cantidad: papeleriaCantidades[a.key] || "",
      }));
      if (articulos.length === 0) return null;
      return JSON.stringify({ tipo: "PAPELERIA", articulos });
    }
    return null;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submittingRef.current) return;
    setError("");
    if (
      !form.asunto.trim() ||
      !form.descripcion.trim() ||
      !form.categoria ||
      !form.subcategoria ||
      !form.ubicacionAreaId
    ) {
      setError("Completa todos los campos obligatorios, incluyendo la ubicación");
      return;
    }
    if (form.subcategoria === "EQUIPOS_DISPOSITIVOS" && !form.subTipo) {
      setError("Responde las preguntas de Equipos y dispositivos");
      return;
    }
    if (form.subcategoria === "SISTEMAS_INSTITUCIONALES" && !form.subTipo) {
      setError("Selecciona el sistema institucional");
      return;
    }
    const sinResponder = (PREGUNTAS_GUIA[form.subcategoria] ?? []).find(
      (p) => !form.respuestasGuia[p.clave],
    );
    if (sinResponder) {
      setError(`Responde: ${sinResponder.pregunta}`);
      return;
    }
    if (form.subcategoria === "TELEFONIA_CONMUTADOR" && !form.subTipo) {
      setError("Selecciona el tipo de solicitud de telefonía");
      return;
    }
    if (form.subcategoria === "PORTALES_WEB" && !form.subTipo) {
      setError("Selecciona el portal web");
      return;
    }
    if (
      (form.subcategoria === "SALA_JUNTAS" || form.subcategoria === "MOBILIARIO") &&
      (!fechaUso || !horaInicio || !horaFin)
    ) {
      setError("Indica la fecha y hora de uso para esta solicitud");
      return;
    }
    if ((dispDesde || dispHasta) && (!dispDesde || !dispHasta)) {
      setError("Completa el horario de disponibilidad (de qué hora a qué hora) o déjalo vacío");
      return;
    }
    if (dispDesde && dispHasta && dispDesde >= dispHasta) {
      setError("En el horario de disponibilidad, la hora de inicio debe ser antes de la de fin");
      return;
    }
    if (user?.rol !== "EMPLEADO" && !form.rfcSolicitante.trim()) {
      setError("Ingresa el RFC del empleado solicitante");
      return;
    }
    if (!extension.trim()) {
      setError("Ingresa la extensión telefónica del solicitante");
      return;
    }
    submittingRef.current = true;
    setLoading(true);
    try {
      const recursosAdicionales = buildRecursosAdicionales();
      const result = await createSolicitud({
        ...form,
        recursosAdicionales,
        subTipo: form.subTipo || undefined,
        respuestasAsistente:
          form.subcategoria === "EQUIPOS_DISPOSITIVOS" ? respuestasAsistente() : undefined,
        extension: extension.trim(),
        disponibleDesde: dispDesde || undefined,
        disponibleHasta: dispHasta || undefined,
      });
      const ticket = result.ticket ?? result;
      // La solicitud ya existe: si fallan los adjuntos se avisa, pero no se
      // bloquea (reintentar crearía una solicitud duplicada).
      if (adjuntos.archivos.length > 0) {
        try {
          await subirAdjuntos(ticket.id, adjuntos.archivos);
        } catch (errAdjuntos) {
          avisar({
            mensaje: `La solicitud se creó, pero no se pudieron adjuntar los archivos: ${
              errAdjuntos.response?.data?.error ?? "error de conexión"
            }`,
            severidad: "warning",
            duracion: 8000,
          });
        }
      }
      navigate(rutaSolicitud(ticket));
    } catch (err) {
      setError(err.response?.data?.error ?? "Error al crear la solicitud");
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  // Ordenadas por piso y nombre: el Autocomplete agrupa por piso
  const areasOrdenadas = useMemo(
    () =>
      [...areas].sort(
        (a, b) => (a.floor ?? 0) - (b.floor ?? 0) || String(a.label).localeCompare(b.label, "es"),
      ),
    [areas],
  );

  const onAreaChange = (areaId) => {
    ubicacionManualRef.current = true;
    set("ubicacionAreaId", areaId);
    // Zoom al área elegida en el selector — mismo mecanismo FLY_TO_AREA que
    // el zoom automático al área del empleado.
    if (areaId) setFocusAreaId(areaId);
  };

  // Ubicación: precargada con el área del solicitante; editable por si el problema está en otra área
  const areaSolicitanteId =
    user?.rol === "EMPLEADO"
      ? user?.areaId
      : solicitante && typeof solicitante === "object"
        ? solicitante.areaId
        : null;
  const campoUbicacion = loadingAreas ? (
    <Skeleton variant="rectangular" height={56} sx={{ borderRadius: 1 }} />
  ) : (
    // Precargada con el área del empleado; se puede cambiar escribiendo
    <Autocomplete
      options={areasOrdenadas}
      filterOptions={filtrarAreasAgrupadas}
      value={areas.find((a) => a.id === form.ubicacionAreaId) ?? null}
      onChange={(_, a) => onAreaChange(a?.id ?? "")}
      groupBy={(a) => LABEL_PISO[a.piso] ?? a.piso ?? ""}
      getOptionLabel={(a) => `${a.label} — ${LABEL_PISO[a.piso] ?? a.piso}`}
      isOptionEqualToValue={(o, v) => o.id === v.id}
      noOptionsText="Sin áreas con ese nombre"
      renderOption={(props, a) => {
        const { key, ...rest } = props;
        return (
          <li key={key} {...rest}>
            {a.label}
            {a.id === areaSolicitanteId && (
              <Chip
                label={user?.rol === "EMPLEADO" ? "Tu área" : "Área del empleado"}
                size="small"
                sx={{ ml: 1, height: 18 }}
              />
            )}
          </li>
        );
      }}
      renderInput={(params) => (
        <TextField
          {...params}
          label="Ubicación"
          required
          placeholder="Escribe para buscar el área…"
          helperText={
            areaSolicitanteId && form.ubicacionAreaId === areaSolicitanteId
              ? user?.rol === "EMPLEADO"
                ? "Es tu área asignada. Cámbiala si el problema está en otro lugar."
                : "Es el área del empleado. Cámbiala si el problema está en otro lugar."
              : undefined
          }
        />
      )}
    />
  );

  const campoExtension = (
    <TextField
      label="Extensión"
      value={extension}
      onChange={(e) => setExtension(e.target.value.replace(/\D/g, "").slice(0, 10))}
      fullWidth
      required
      inputProps={{ inputMode: "numeric", maxLength: 10 }}
      helperText={
        extensionRegistrada
          ? "Registrada en el perfil"
          : extensionRegistrada === null
            ? "Sin registro: se guardará"
            : undefined
      }
    />
  );

  // Horario en que se encuentra al solicitante en su área (opcional, pero se pide)
  const campoHorario = (
    <Box>
      <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 1 }}>
        {user?.rol === "EMPLEADO"
          ? "¿En qué horario te encontramos en tu área?"
          : "¿En qué horario se encuentra en su área?"}{" "}
        (opcional, así el técnico no pierde la visita)
      </Typography>
      <LocalizationProvider dateAdapter={AdapterDayjs} adapterLocale="es">
        <Box sx={{ display: "flex", gap: 1.5 }}>
          <TimePicker
            label="Desde"
            value={dispDesde ? dayjs(`2000-01-01T${dispDesde}`) : null}
            onChange={(v) => setDispDesde(v?.isValid() ? v.format("HH:mm") : "")}
            ampm={false}
            slotProps={{ textField: { size: "small", sx: { flex: 1 } } }}
          />
          <TimePicker
            label="Hasta"
            value={dispHasta ? dayjs(`2000-01-01T${dispHasta}`) : null}
            onChange={(v) => setDispHasta(v?.isValid() ? v.format("HH:mm") : "")}
            ampm={false}
            slotProps={{ textField: { size: "small", sx: { flex: 1 } } }}
          />
        </Box>
      </LocalizationProvider>
    </Box>
  );

  return (
    <Box>
      <Typography variant="h5" fontWeight={700} gutterBottom>
        Nueva Solicitud
      </Typography>

      <Grid container spacing={2} sx={{ height: "calc(100vh - 140px)" }}>
        {/* Formulario */}
        <Grid item xs={12} md={6} sx={{ overflowY: "auto", height: "100%" }}>
          <ThemeProvider theme={temaCompacto}>
            {/* Información del solicitante: quién, dónde, extensión y horario */}
            <Card sx={{ mb: 2 }}>
              <CardContent sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
                <Typography variant="caption" color="text.secondary" display="block">
                  INFORMACIÓN DEL SOLICITANTE
                </Typography>
                {user?.rol === "EMPLEADO" ? (
                  <>
                    <Box>
                      <Typography fontWeight={600}>{user.nombreCompleto}</Typography>
                      {(user.puesto || user.adscripcion || user.departamento) && (
                        <Typography variant="body2" color="text.secondary">
                          {[user.puesto, user.adscripcion ?? user.departamento]
                            .filter(Boolean)
                            .join(" · ")}
                        </Typography>
                      )}
                    </Box>
                    <Grid container spacing={1.5}>
                      <Grid item xs={12} sm={8}>
                        {campoUbicacion}
                      </Grid>
                      <Grid item xs={12} sm={4}>
                        {campoExtension}
                      </Grid>
                    </Grid>
                  </>
                ) : (
                  <>
                    <Grid container spacing={1.5}>
                      <Grid item xs={12} sm={8}>
                        <TextField
                          label="RFC del solicitante"
                          value={form.rfcSolicitante}
                          onChange={(e) => set("rfcSolicitante", e.target.value.toUpperCase())}
                          fullWidth
                          required
                          inputProps={{ maxLength: 13 }}
                          InputProps={{
                            endAdornment:
                              solicitante === "cargando" ? <CircularProgress size={16} /> : null,
                          }}
                          error={solicitante === null && form.rfcSolicitante.trim().length === 13}
                          helperText={
                            solicitante === null && form.rfcSolicitante.trim().length === 13
                              ? "No hay un empleado activo con ese RFC"
                              : undefined
                          }
                        />
                      </Grid>
                      <Grid item xs={12} sm={4}>
                        {campoExtension}
                      </Grid>
                    </Grid>
                    {solicitante && typeof solicitante === "object" && (
                      <Box>
                        <Typography fontWeight={600}>
                          {solicitante.nombreCompleto}
                          {solicitante.esHonorarios && (
                            <Chip label="Honorarios" size="small" sx={{ ml: 1, height: 20 }} />
                          )}
                        </Typography>
                        {(solicitante.puesto ||
                          solicitante.adscripcion ||
                          solicitante.departamento) && (
                          <Typography variant="body2" color="text.secondary">
                            {[
                              solicitante.puesto,
                              solicitante.adscripcion ?? solicitante.departamento,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </Typography>
                        )}
                      </Box>
                    )}
                    {campoUbicacion}
                  </>
                )}
                {campoHorario}
                {user?.rol === "EMPLEADO" &&
                  user.ticketsActivos >= (user.limiteTickets ?? MAX_TICKETS_ACTIVOS_EMPLEADO) && (
                    <Alert severity="warning">
                      Tienes {user.limiteTickets ?? MAX_TICKETS_ACTIVOS_EMPLEADO} solicitudes activas. Solo puedes crear
                      una nueva cuando alguna sea resuelta.
                    </Alert>
                  )}
              </CardContent>
            </Card>

            <Card component="form" onSubmit={handleSubmit} onPaste={adjuntos.onPaste}>
              <CardContent sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
                {error && <Alert severity="error">{error}</Alert>}

                <Autocomplete
                  options={OPCIONES_SUBCATEGORIA}
                  groupBy={(o) => o.labelCategoria}
                  getOptionLabel={(o) => o.label}
                  filterOptions={filtrarOpciones}
                  isOptionEqualToValue={(a, b) => a.subcategoria === b.subcategoria}
                  value={
                    form.subcategoria
                      ? (OPCIONES_SUBCATEGORIA.find((o) => o.subcategoria === form.subcategoria) ??
                        null)
                      : null
                  }
                  onChange={(_, val) => {
                    if (val) {
                      set("categoria", val.categoria);
                      handleSubcategoriaChange(val.subcategoria);
                    } else {
                      set("categoria", "");
                      handleSubcategoriaChange("");
                    }
                  }}
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      required
                      label="¿Qué necesitas?"
                      placeholder='Escribe una palabra clave, ej: "correo", "impresora", "sala"'
                      InputProps={{
                        ...params.InputProps,
                        startAdornment: (
                          <SearchIcon sx={{ color: "text.disabled", mr: 1, fontSize: 20 }} />
                        ),
                      }}
                    />
                  )}
                  renderOption={(props, o) => (
                    <Box
                      component="li"
                      {...props}
                      sx={{ display: "flex", alignItems: "flex-start", gap: 1.5, py: 1 }}
                    >
                      <Box sx={{ color: "primary.main", mt: 0.3 }}>
                        {SUBCATEGORIA_ICON[o.subcategoria]}
                      </Box>
                      <Box>
                        <Typography variant="body2" fontWeight={600}>
                          {o.label}
                        </Typography>
                        <Typography
                          variant="caption"
                          color="text.secondary"
                          sx={{ lineHeight: 1.3 }}
                        >
                          {o.descripcion}
                        </Typography>
                      </Box>
                    </Box>
                  )}
                  renderGroup={(params) => {
                    const style = CATEGORIA_STYLE[params.group] ?? {
                      border: "#9e9e9e",
                      bg: "#f5f5f5",
                    };
                    return (
                      <Box key={params.key}>
                        <Box
                          sx={{
                            px: 2,
                            py: 0.75,
                            bgcolor: style.bg,
                            borderLeft: `4px solid ${style.border}`,
                            borderBottom: "1px solid rgba(0,0,0,0.06)",
                          }}
                        >
                          <Typography
                            variant="caption"
                            fontWeight={700}
                            sx={{
                              color: style.border,
                              textTransform: "uppercase",
                              letterSpacing: 0.9,
                            }}
                          >
                            {params.group}
                          </Typography>
                        </Box>
                        {params.children}
                      </Box>
                    );
                  }}
                  PaperComponent={(props) => <Paper elevation={4} {...props} />}
                  noOptionsText="Sin resultados. Intenta con otras palabras."
                  fullWidth
                />

                {form.subcategoria && DESCRIPCION_SUBCATEGORIA[form.subcategoria] && (
                  <Box sx={{ display: "flex", gap: 1, alignItems: "flex-start", px: 1 }}>
                    <InfoOutlinedIcon
                      sx={{ fontSize: 16, color: "info.main", mt: 0.3, flexShrink: 0 }}
                    />
                    <Typography variant="caption" color="text.secondary">
                      {DESCRIPCION_SUBCATEGORIA[form.subcategoria]}
                    </Typography>
                  </Box>
                )}

                {form.subcategoria === "EQUIPOS_DISPOSITIVOS" && (
                  <>
                    <Grid container spacing={1.5}>
                      {nodosAsistente.map((nodo, nivel) => (
                        <Grid item xs={12} sm={6} key={nodo.pregunta}>
                          <FormControl fullWidth required>
                            <InputLabel>{nodo.pregunta}</InputLabel>
                            <Select
                              value={form.asistente[nivel] ?? ""}
                              label={nodo.pregunta}
                              onChange={(e) => elegirAsistente(nivel, e.target.value)}
                            >
                              {nodo.opciones.map((o, i) => (
                                <MenuItem key={o.label} value={i}>
                                  {o.label}
                                </MenuItem>
                              ))}
                            </Select>
                          </FormControl>
                        </Grid>
                      ))}
                    </Grid>
                    {form.subTipo && (
                      <Typography variant="caption" color="text.secondary">
                        Tipo de solicitud:{" "}
                        <strong>
                          {SUB_TIPO_EQUIPOS.find((t) => t.value === form.subTipo)?.label}
                        </strong>
                      </Typography>
                    )}
                  </>
                )}

                {form.subcategoria === "TELEFONIA_CONMUTADOR" && (
                  <FormControl fullWidth required>
                    <InputLabel>Tipo de solicitud</InputLabel>
                    <Select
                      value={form.subTipo}
                      label="Tipo de solicitud"
                      onChange={(e) => set("subTipo", e.target.value)}
                    >
                      {SUB_TIPO_TELEFONIA.map((s) => (
                        <MenuItem key={s.value} value={s.value}>
                          {s.label}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                )}

                {form.subcategoria === "SISTEMAS_INSTITUCIONALES" && (
                  <FormControl fullWidth required>
                    <InputLabel>Sistema institucional</InputLabel>
                    <Select
                      value={form.subTipo}
                      label="Sistema institucional"
                      onChange={(e) => set("subTipo", e.target.value)}
                    >
                      {SUB_TIPO_SISTEMAS.map((s) => (
                        <MenuItem key={s.value} value={s.value}>
                          {s.label}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                )}

                {form.subcategoria === "RED_INTERNET" && (
                  <FormControl fullWidth>
                    <InputLabel shrink>Tipo de problema</InputLabel>
                    <Select
                      value={form.subTipo}
                      label="Tipo de problema"
                      notched
                      displayEmpty
                      onChange={(e) => set("subTipo", e.target.value)}
                    >
                      <MenuItem value="">General / Otro</MenuItem>
                      {SUB_TIPO_RED.map((s) => (
                        <MenuItem key={s.value} value={s.value}>
                          {s.label}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                )}

                {form.subcategoria === "CUENTAS_DOMINIO" && (
                  <FormControl fullWidth>
                    <InputLabel shrink>Tipo de solicitud</InputLabel>
                    <Select
                      value={form.subTipo}
                      label="Tipo de solicitud"
                      notched
                      displayEmpty
                      onChange={(e) => set("subTipo", e.target.value)}
                    >
                      <MenuItem value="">General / Otro</MenuItem>
                      {SUB_TIPO_CUENTAS.map((s) => (
                        <MenuItem key={s.value} value={s.value}>
                          {s.label}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                )}

                {form.subcategoria === "CORREO_OUTLOOK" && (
                  <FormControl fullWidth>
                    <InputLabel shrink>Tipo de solicitud</InputLabel>
                    <Select
                      value={form.subTipo}
                      label="Tipo de solicitud"
                      notched
                      displayEmpty
                      onChange={(e) => set("subTipo", e.target.value)}
                    >
                      <MenuItem value="">General / Otro</MenuItem>
                      {SUB_TIPO_CORREO.map((s) => (
                        <MenuItem key={s.value} value={s.value}>
                          {s.label}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                )}

                {(PREGUNTAS_GUIA[form.subcategoria] ?? []).map((p) => (
                  <FormControl key={p.clave} fullWidth required>
                    <InputLabel>{p.pregunta}</InputLabel>
                    <Select
                      value={form.respuestasGuia[p.clave] ?? ""}
                      label={p.pregunta}
                      onChange={(e) =>
                        set("respuestasGuia", { ...form.respuestasGuia, [p.clave]: e.target.value })
                      }
                    >
                      {p.opciones.map((o) => (
                        <MenuItem key={o.value} value={o.value}>
                          {o.label}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                ))}

                {form.subcategoria === "PORTALES_WEB" && (
                  <FormControl fullWidth required>
                    <InputLabel>Portal web</InputLabel>
                    <Select
                      value={form.subTipo}
                      label="Portal web"
                      onChange={(e) => set("subTipo", e.target.value)}
                    >
                      {SUB_TIPO_PORTALES.map((s) => (
                        <MenuItem key={s.value} value={s.value}>
                          {s.label}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                )}

                <TextField
                  label="Asunto"
                  value={form.asunto}
                  onChange={(e) => set("asunto", e.target.value)}
                  fullWidth
                  required
                  inputProps={{ maxLength: 100 }}
                  helperText={`${form.asunto.length}/100`}
                />

                <TextField
                  label="Descripción"
                  value={form.descripcion}
                  onChange={(e) => set("descripcion", e.target.value)}
                  fullWidth
                  required
                  multiline
                  rows={3}
                  inputProps={{ maxLength: 1000 }}
                  helperText={`${form.descripcion.length}/1000`}
                />

                <AdjuntosSelector adjuntos={adjuntos} disabled={loading} />

                {/* ── Campos adicionales para SALA_JUNTAS ── */}
                {form.subcategoria === "SALA_JUNTAS" && (
                  <Box>
                    <Divider sx={{ mb: 1.5 }} />
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      fontWeight={600}
                      display="block"
                      gutterBottom
                    >
                      EQUIPAMIENTO ADICIONAL PARA LA SALA
                    </Typography>
                    <FormGroup row sx={{ gap: 0.5, flexWrap: "wrap" }}>
                      {EQUIPO_SALA_JUNTAS.map((item) => (
                        <FormControlLabel
                          key={item.key}
                          control={
                            <Checkbox
                              size="small"
                              checked={!!salaJuntasEquipo[item.key]}
                              onChange={(e) =>
                                setSalaJuntasEquipo((prev) => ({
                                  ...prev,
                                  [item.key]: e.target.checked,
                                }))
                              }
                            />
                          }
                          label={<Typography variant="body2">{item.label}</Typography>}
                          sx={{ mr: 0 }}
                        />
                      ))}
                    </FormGroup>
                    <TextField
                      label="Número de asistentes"
                      type="number"
                      value={salaJuntasAsistentes}
                      onChange={(e) => setSalaJuntasAsistentes(e.target.value)}
                      size="small"
                      sx={{ mt: 1.5 }}
                      inputProps={{ min: 1 }}
                      placeholder="Ej: 15"
                    />
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      fontWeight={600}
                      display="block"
                      sx={{ mt: 2, mb: 0.5 }}
                    >
                      FECHA Y HORA DE USO *
                    </Typography>
                    <LocalizationProvider dateAdapter={AdapterDayjs} adapterLocale="es">
                      <Box sx={{ display: "flex", gap: 1.5, flexWrap: "wrap" }}>
                        <DatePicker
                          label="Fecha de uso"
                          value={fechaUso ? dayjs(fechaUso) : null}
                          onChange={(v) => setFechaUso(v ? v.format("YYYY-MM-DD") : "")}
                          minDate={dayjs()}
                          slotProps={{
                            textField: {
                              size: "small",
                              required: true,
                              sx: { flex: 1, minWidth: 160 },
                            },
                          }}
                        />
                        <TimePicker
                          label="Hora inicio"
                          value={horaInicio ? dayjs(`2000-01-01T${horaInicio}`) : null}
                          onChange={(v) => setHoraInicio(v ? v.format("HH:mm") : "")}
                          ampm={false}
                          slotProps={{
                            textField: {
                              size: "small",
                              required: true,
                              sx: { flex: 1, minWidth: 130 },
                            },
                          }}
                        />
                        <TimePicker
                          label="Hora fin"
                          value={horaFin ? dayjs(`2000-01-01T${horaFin}`) : null}
                          onChange={(v) => setHoraFin(v ? v.format("HH:mm") : "")}
                          ampm={false}
                          slotProps={{
                            textField: {
                              size: "small",
                              required: true,
                              sx: { flex: 1, minWidth: 130 },
                            },
                          }}
                        />
                      </Box>
                    </LocalizationProvider>
                    <Divider sx={{ mt: 1.5 }} />
                  </Box>
                )}

                {/* ── Campos adicionales para PRESTAMO_EQUIPO ── */}
                {form.subcategoria === "PRESTAMO_EQUIPO" && (
                  <Box>
                    <Divider sx={{ mb: 1.5 }} />
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      fontWeight={600}
                      display="block"
                      gutterBottom
                    >
                      EQUIPO SOLICITADO
                    </Typography>
                    <FormControl fullWidth size="small">
                      <InputLabel>Tipo de equipo</InputLabel>
                      <Select
                        value={prestamoEquipo}
                        label="Tipo de equipo"
                        onChange={(e) => setPrestamoEquipo(e.target.value)}
                      >
                        {EQUIPO_PRESTAMO.map((opt) => (
                          <MenuItem key={opt} value={opt}>
                            {opt}
                          </MenuItem>
                        ))}
                      </Select>
                    </FormControl>
                    <TextField
                      label="Descripción adicional"
                      value={prestamoDescripcion}
                      onChange={(e) => setPrestamoDescripcion(e.target.value)}
                      size="small"
                      fullWidth
                      multiline
                      rows={2}
                      sx={{ mt: 1.5 }}
                      placeholder="Modelo, características especiales, uso previsto…"
                    />
                    <Divider sx={{ mt: 1.5 }} />
                  </Box>
                )}

                {/* ── Campos adicionales para MOBILIARIO ── */}
                {form.subcategoria === "MOBILIARIO" && (
                  <Box>
                    <Divider sx={{ mb: 1.5 }} />
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      fontWeight={600}
                      display="block"
                      gutterBottom
                    >
                      FECHA Y HORA DE USO *
                    </Typography>
                    <LocalizationProvider dateAdapter={AdapterDayjs} adapterLocale="es">
                      <Box sx={{ display: "flex", gap: 1.5, flexWrap: "wrap" }}>
                        <DatePicker
                          label="Fecha de uso"
                          value={fechaUso ? dayjs(fechaUso) : null}
                          onChange={(v) => setFechaUso(v ? v.format("YYYY-MM-DD") : "")}
                          minDate={dayjs()}
                          slotProps={{
                            textField: {
                              size: "small",
                              required: true,
                              sx: { flex: 1, minWidth: 160 },
                            },
                          }}
                        />
                        <TimePicker
                          label="Hora inicio"
                          value={horaInicio ? dayjs(`2000-01-01T${horaInicio}`) : null}
                          onChange={(v) => setHoraInicio(v ? v.format("HH:mm") : "")}
                          ampm={false}
                          slotProps={{
                            textField: {
                              size: "small",
                              required: true,
                              sx: { flex: 1, minWidth: 130 },
                            },
                          }}
                        />
                        <TimePicker
                          label="Hora fin"
                          value={horaFin ? dayjs(`2000-01-01T${horaFin}`) : null}
                          onChange={(v) => setHoraFin(v ? v.format("HH:mm") : "")}
                          ampm={false}
                          slotProps={{
                            textField: {
                              size: "small",
                              required: true,
                              sx: { flex: 1, minWidth: 130 },
                            },
                          }}
                        />
                      </Box>
                    </LocalizationProvider>
                    <Divider sx={{ mt: 1.5 }} />
                  </Box>
                )}

                {/* ── Campos adicionales para PAPELERIA ── */}
                {form.subcategoria === "PAPELERIA" && (
                  <Box>
                    <Divider sx={{ mb: 1.5 }} />
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      fontWeight={600}
                      display="block"
                      gutterBottom
                    >
                      ARTÍCULOS SOLICITADOS
                    </Typography>
                    <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
                      {ARTICULOS_PAPELERIA.map((art) => (
                        <Box key={art.key} sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                          <FormControlLabel
                            control={
                              <Checkbox
                                size="small"
                                checked={!!papeleriaItems[art.key]}
                                onChange={(e) =>
                                  setPapeleriaItems((prev) => ({
                                    ...prev,
                                    [art.key]: e.target.checked,
                                  }))
                                }
                              />
                            }
                            label={<Typography variant="body2">{art.label}</Typography>}
                            sx={{ mr: 0, flex: 1 }}
                          />
                          {papeleriaItems[art.key] && (
                            <TextField
                              placeholder="Cantidad / detalle"
                              size="small"
                              value={papeleriaCantidades[art.key] ?? ""}
                              onChange={(e) =>
                                setPapeleriaCantidades((prev) => ({
                                  ...prev,
                                  [art.key]: e.target.value,
                                }))
                              }
                              sx={{ width: 160 }}
                            />
                          )}
                        </Box>
                      ))}
                    </Box>
                    <Divider sx={{ mt: 1.5 }} />
                  </Box>
                )}

                <Button
                  type="submit"
                  variant="contained"
                  size="large"
                  fullWidth
                  disabled={loading || !puedeCrear}
                >
                  {loading ? <CircularProgress size={22} color="inherit" /> : "Crear Solicitud"}
                </Button>
              </CardContent>
            </Card>
          </ThemeProvider>
        </Grid>

        {/* Mapa 3D */}
        <Grid item xs={12} md={6} sx={{ height: "100%", position: "relative" }}>
          <BuildingViewer
            focusAreaId={focusAreaId}
            raiseArea
            sx={{ height: "100%", borderRadius: 2 }}
          />
          {user?.areaId && (
            <Chip
              label={`📍 ${user.nombreCompleto ?? user.nombre} — ${userAreaLabel}`}
              sx={{
                position: "absolute",
                bottom: 16,
                left: 16,
                bgcolor: "primary.dark",
                color: "primary.contrastText",
              }}
            />
          )}
        </Grid>
      </Grid>

      {/* Confirmación de cambios sin guardar */}
      <ConfirmDialog />
    </Box>
  );
};
