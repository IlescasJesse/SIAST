import { useState, useEffect, useMemo } from "react";
import { useUnsavedChanges } from "../hooks/useUnsavedChanges.jsx";
import {
  Box,
  Card,
  CardContent,
  Typography,
  TextField,
  Button,
  Alert,
  CircularProgress,
  Avatar,
  Divider,
  Grid,
  Switch,
  FormControlLabel,
  Autocomplete,
  Chip,
  Stack,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
} from "@mui/material";
import WhatsAppIcon from "@mui/icons-material/WhatsApp";
import AssignmentIndOutlinedIcon from "@mui/icons-material/AssignmentIndOutlined";
import AutorenewOutlinedIcon from "@mui/icons-material/AutorenewOutlined";
import TaskAltOutlinedIcon from "@mui/icons-material/TaskAltOutlined";
import EmojiEventsOutlinedIcon from "@mui/icons-material/EmojiEventsOutlined";
import LoginOutlinedIcon from "@mui/icons-material/LoginOutlined";
import BadgeOutlinedIcon from "@mui/icons-material/BadgeOutlined";
import LockOutlinedIcon from "@mui/icons-material/LockOutlined";
import ContactMailOutlinedIcon from "@mui/icons-material/ContactMailOutlined";
import HistoryOutlinedIcon from "@mui/icons-material/HistoryOutlined";
import { useAuthStore } from "../store/auth.js";
import {
  updatePassword,
  updateNotificacionesWhatsapp,
  getPerfil,
  completarPerfil,
  updateContactoStaff,
} from "../api/usuarios.js";
import { getAreasSugeridas } from "../api/catalogos.js";
import { BuildingViewer } from "../components/Building3D/BuildingViewer.jsx";
import { MAX_TICKETS_ACTIVOS_EMPLEADO, LABEL_ROL } from "@stf/shared";
import { filtrarAreas } from "../utils/busquedaAreas.js";

const TEL_REGEX = /^\d{10}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Dominio institucional fijo de la Secretaría de Finanzas de Oaxaca.
const DOMINIO_INSTITUCIONAL = "@finanzasoaxaca.gob.mx";

const fmtFecha = (d) =>
  d
    ? new Date(d).toLocaleDateString("es-MX", { day: "numeric", month: "long", year: "numeric" })
    : "—";
const fmtFechaHora = (d) =>
  d
    ? new Date(d).toLocaleString("es-MX", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";
// Resumen legible del user-agent (navegador + sistema), sin librerías.
const describirAgente = (ua = "") => {
  const nav = /Edg\//.test(ua)
    ? "Edge"
    : /Chrome\//.test(ua)
      ? "Chrome"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Safari\//.test(ua)
          ? "Safari"
          : "Navegador";
  const so = /Windows/.test(ua)
    ? "Windows"
    : /Android/.test(ua)
      ? "Android"
      : /iPhone|iPad/.test(ua)
        ? "iOS"
        : /Mac OS/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : "";
  return so ? `${nav} en ${so}` : nav;
};

const iniciales = (texto = "") =>
  texto
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase() || "U";

const Dato = ({ label, children, mono }) => (
  <Box>
    <Typography variant="caption" color="text.secondary">
      {label}
    </Typography>
    <Typography
      variant="body2"
      fontFamily={mono ? "monospace" : undefined}
      sx={{ wordBreak: "break-word" }}
    >
      {children || "—"}
    </Typography>
  </Box>
);

const Stat = ({ icon, label, value, color }) => (
  <Card variant="outlined" sx={{ height: "100%" }}>
    <CardContent sx={{ display: "flex", alignItems: "center", gap: 2 }}>
      <Avatar
        sx={{ bgcolor: `${color}.main`, color: `${color}.contrastText`, width: 44, height: 44 }}
      >
        {icon}
      </Avatar>
      <Box>
        <Typography variant="h5" fontWeight={700} lineHeight={1.1}>
          {value ?? 0}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {label}
        </Typography>
      </Box>
    </CardContent>
  </Card>
);

export const PerfilPage = () => {
  const { user, updateUser } = useAuthStore();
  const [passwordForm, setPasswordForm] = useState({ actual: "", nueva: "", confirmar: "" });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null); // {type, text}

  const handlePassword = async (e) => {
    e.preventDefault();
    setMsg(null);
    if (passwordForm.nueva !== passwordForm.confirmar) {
      setMsg({ type: "error", text: "Las contraseñas nuevas no coinciden" });
      return;
    }
    if (passwordForm.nueva.length < 8) {
      setMsg({ type: "error", text: "La contraseña debe tener al menos 8 caracteres" });
      return;
    }
    setSaving(true);
    try {
      await updatePassword({ actual: passwordForm.actual, nueva: passwordForm.nueva });
      setMsg({ type: "success", text: "Contraseña actualizada correctamente" });
      setPasswordForm({ actual: "", nueva: "", confirmar: "" });
    } catch (err) {
      setMsg({ type: "error", text: err.response?.data?.error ?? "Error al cambiar contraseña" });
    } finally {
      setSaving(false);
    }
  };

  const set = (k, v) => setPasswordForm((p) => ({ ...p, [k]: v }));

  const isEmpleado = user?.rol === "EMPLEADO";

  // ── Notificaciones por WhatsApp (solo empleados) ────────────────────────
  // El "user" del store viene del login y no trae telefono/notificacionesWhatsapp
  // (payload curado del JWT) — se consulta aparte via GET /api/auth/me.
  const [perfil, setPerfil] = useState(null);
  const [perfilLoading, setPerfilLoading] = useState(false);
  const [notifMsg, setNotifMsg] = useState(null);
  const [notifSaving, setNotifSaving] = useState(false);
  const [telForm, setTelForm] = useState(null); // null = cerrado; { paso: 1|2, tel1, tel2 }

  // Datos de contacto editables (correo institucional/personal, extensión,
  // área) — feedback staff P3-9, mismos campos que el onboarding de completar
  // perfil. El área se reusa aquí sobre el mismo endpoint PATCH
  // /api/auth/completar-perfil en vez de crear uno dedicado: el form ya trae
  // precargado el correo vigente del empleado, así que el requisito de "al
  // menos un correo" del endpoint se satisface solo, sin pedirlo de nuevo.
  const [contactoForm, setContactoForm] = useState(null);
  const [contactoMsg, setContactoMsg] = useState(null);
  const [contactoSaving, setContactoSaving] = useState(false);
  const [areas, setAreas] = useState([]);
  const [areasLoading, setAreasLoading] = useState(false);

  useEffect(() => {
    if (!isEmpleado) return;
    setPerfilLoading(true);
    getPerfil()
      .then((p) => {
        setPerfil(p);
        setContactoForm({
          correoInstitucional: p.correoInstitucional ?? "",
          emailPersonal: p.emailPersonal ?? "",
          extension: p.extension ?? "",
          areaId: p.areaId ?? null,
        });
      })
      .catch(() => {})
      .finally(() => setPerfilLoading(false));

    setAreasLoading(true);
    getAreasSugeridas()
      .then((res) => setAreas(res.data ?? []))
      .catch(() => {})
      .finally(() => setAreasLoading(false));
  }, [isEmpleado]);

  // ── Perfil de staff: datos completos, estadísticas y últimos accesos ─────
  const [staff, setStaff] = useState(null);
  const [staffForm, setStaffForm] = useState({ email: "", telefono: "" });
  const [staffMsg, setStaffMsg] = useState(null);
  const [staffSaving, setStaffSaving] = useState(false);

  useEffect(() => {
    if (isEmpleado) return;
    getPerfil()
      .then((p) => {
        setStaff(p);
        setStaffForm({ email: p?.email ?? "", telefono: p?.telefono ?? "" });
      })
      .catch(() => {});
  }, [isEmpleado]);

  const staffTelValido = !staffForm.telefono || TEL_REGEX.test(staffForm.telefono);
  const staffEmailValido = !staffForm.email.trim() || EMAIL_REGEX.test(staffForm.email.trim());
  const staffContactoCambio =
    staff &&
    (staffForm.email.trim() !== (staff.email ?? "") ||
      staffForm.telefono !== (staff.telefono ?? ""));

  const handleGuardarStaff = async (e) => {
    e.preventDefault();
    if (!staffTelValido || !staffEmailValido) return;
    setStaffSaving(true);
    setStaffMsg(null);
    try {
      const r = await updateContactoStaff({
        email: staffForm.email.trim() || null,
        telefono: staffForm.telefono || null,
      });
      setStaff((s) => ({ ...s, ...r }));
      setStaffForm({ email: r.email ?? "", telefono: r.telefono ?? "" });
      setStaffMsg({ type: "success", text: "Datos de contacto actualizados" });
    } catch (err) {
      setStaffMsg({
        type: "error",
        text: err.response?.data?.error ?? "Error al actualizar los datos de contacto",
      });
    } finally {
      setStaffSaving(false);
    }
  };

  const nombreMostrado =
    user?.nombreCompleto ?? `${user?.nombre ?? ""} ${user?.apellidos ?? ""}`.trim();
  const rolLabel = LABEL_ROL[user?.rol] ?? user?.rol?.replace(/_/g, " ");
  const stats = staff?.estadisticas;
  const tieneStats =
    stats &&
    (/TECNICO|RESPONSABLE|GESTOR/.test(user?.rol ?? "") ||
      stats.asignadosActivos + stats.resueltosTotal > 0);

  const areaSeleccionada = useMemo(
    () => areas.find((a) => a.id === contactoForm?.areaId) ?? null,
    [areas, contactoForm?.areaId],
  );

  const correoValido = (v) => !v || EMAIL_REGEX.test(v);
  const institucionalValido = (v) => {
    const t = v.trim();
    return !t || (EMAIL_REGEX.test(t) && t.toLowerCase().endsWith(DOMINIO_INSTITUCIONAL));
  };
  const puedeGuardarContacto =
    contactoForm &&
    (contactoForm.correoInstitucional.trim() || contactoForm.emailPersonal.trim()) &&
    institucionalValido(contactoForm.correoInstitucional) &&
    correoValido(contactoForm.emailPersonal.trim());

  const handleGuardarContacto = async (e) => {
    e.preventDefault();
    if (!puedeGuardarContacto) return;
    setContactoSaving(true);
    setContactoMsg(null);
    try {
      const actualizado = await completarPerfil({
        correoInstitucional: contactoForm.correoInstitucional.trim() || null,
        emailPersonal: contactoForm.emailPersonal.trim() || null,
        extension: contactoForm.extension.trim() || null,
        areaId: contactoForm.areaId || undefined,
      });
      setPerfil((p) => ({
        ...p,
        ...actualizado,
        area: actualizado.area?.label ?? p?.area,
        floor: actualizado.area?.floor ?? p?.floor,
      }));
      // Refresca el snapshot local del store (header, chips de ubicación en
      // otras páginas) sin requerir un nuevo login — mismo patrón que
      // CompletarPerfilPage.
      updateUser({
        area: actualizado.area?.label,
        areaId: actualizado.areaId,
        piso: actualizado.piso,
        floor: actualizado.area?.floor,
      });
      setContactoMsg({ type: "success", text: "Datos de contacto actualizados" });
    } catch (err) {
      setContactoMsg({
        type: "error",
        text: err.response?.data?.error ?? "Error al actualizar los datos de contacto",
      });
    } finally {
      setContactoSaving(false);
    }
  };

  const aplicarNotificaciones = async (enabled, telefono) => {
    setNotifSaving(true);
    setNotifMsg(null);
    try {
      const res = await updateNotificacionesWhatsapp({ enabled, telefono });
      setPerfil((p) => ({
        ...p,
        telefono: res.telefono,
        notificacionesWhatsapp: res.notificacionesWhatsapp,
      }));
      setTelForm(null);
      setNotifMsg({
        type: "success",
        text: enabled
          ? "Notificaciones por WhatsApp activadas"
          : "Notificaciones por WhatsApp desactivadas",
      });
    } catch (err) {
      setNotifMsg({
        type: "error",
        text: err.response?.data?.error ?? "Error al actualizar la preferencia",
      });
    } finally {
      setNotifSaving(false);
    }
  };

  const handleToggleNotif = (e) => {
    const checked = e.target.checked;
    setNotifMsg(null);
    if (!checked) {
      aplicarNotificaciones(false);
      return;
    }
    if (perfil?.telefono) {
      // Ya hay número confirmado — activar directo, sin repetir el formulario
      aplicarNotificaciones(true);
      return;
    }
    // Sin número: abrir formulario de captura + confirmación
    setTelForm({ paso: 1, tel1: "", tel2: "" });
  };

  const handleTelContinuar = () => {
    if (!TEL_REGEX.test(telForm.tel1)) return;
    setTelForm({ paso: 2, tel1: telForm.tel1, tel2: "" });
  };

  const handleTelConfirmar = () => {
    if (telForm.tel2 !== telForm.tel1) {
      setNotifMsg({ type: "error", text: "Los números no coinciden — vuelve a escribirlo" });
      setTelForm({ ...telForm, tel2: "" });
      return;
    }
    aplicarNotificaciones(true, telForm.tel1);
  };

  // Hay cambios si el usuario comenzó a escribir en el formulario de contraseña
  const isDirty =
    passwordForm.actual.length > 0 ||
    passwordForm.nueva.length > 0 ||
    passwordForm.confirmar.length > 0;
  const { ConfirmDialog } = useUnsavedChanges(isDirty && !isEmpleado);

  return (
    <Box>
      <Typography variant="h5" fontWeight={700} gutterBottom>
        Mi Perfil
      </Typography>

      {/* Info */}
      <Card sx={{ mb: 3, overflow: "hidden" }}>
        <Box
          sx={{
            height: 72,
            background: (t) =>
              `linear-gradient(120deg, ${t.palette.primary.dark} 0%, ${t.palette.primary.main} 100%)`,
          }}
        />
        <CardContent sx={{ pt: 0 }}>
          <Box
            sx={{
              display: "flex",
              // Solo el avatar se monta sobre la franja; el texto va debajo de ella
              // (antes la fila entera subía y el nombre quedaba encimado en la franja).
              alignItems: "flex-start",
              flexDirection: { xs: "column", sm: "row" },
              gap: { xs: 1, sm: 2 },
              mb: 2,
            }}
          >
            <Avatar
              sx={{
                width: 84,
                height: 84,
                bgcolor: "primary.dark",
                fontSize: 30,
                fontWeight: 700,
                border: "4px solid",
                borderColor: "background.paper",
                mt: -4.5,
                flexShrink: 0,
              }}
            >
              {iniciales(nombreMostrado)}
            </Avatar>
            <Box sx={{ flex: 1, minWidth: 0, pt: { xs: 0, sm: 1.5 } }}>
              <Typography variant="h6" fontWeight={700} lineHeight={1.25} sx={{ wordBreak: "break-word" }}>
                {nombreMostrado}
              </Typography>
              <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" sx={{ mt: 0.5 }}>
                <Chip size="small" color="primary" label={rolLabel} />
                {!isEmpleado && staff?.areaSoporte && (
                  <Chip size="small" variant="outlined" label={`Área: ${staff.areaSoporte}`} />
                )}
                {!isEmpleado && staff?.esEmpleadoEstructura && (
                  <Chip size="small" variant="outlined" label="Personal de estructura" />
                )}
              </Stack>
            </Box>
            {!isEmpleado && staff?.createdAt && (
              <Typography variant="caption" color="text.secondary" sx={{ pt: { sm: 2 }, whiteSpace: "nowrap" }}>
                En SIAST desde {fmtFecha(staff.createdAt)}
              </Typography>
            )}
          </Box>

          <Divider sx={{ my: 2 }} />

          <Grid container spacing={2}>
            {isEmpleado ? (
              <>
                <Grid item xs={12} sm={6} md={3}>
                  <Typography variant="caption" color="text.secondary">
                    RFC
                  </Typography>
                  <Typography variant="body2" fontFamily="monospace">
                    {user?.rfc}
                  </Typography>
                </Grid>
                <Grid item xs={12} sm={6} md={3}>
                  <Typography variant="caption" color="text.secondary">
                    Área
                  </Typography>
                  <Typography variant="body2">
                    {areaSeleccionada?.label ?? perfil?.area ?? user?.area ?? "—"}
                  </Typography>
                </Grid>
                <Grid item xs={12} sm={6} md={3}>
                  <Typography variant="caption" color="text.secondary">
                    Piso
                  </Typography>
                  <Typography variant="body2">{perfil?.piso ?? user?.piso ?? "—"}</Typography>
                </Grid>
                <Grid item xs={12} sm={6} md={3}>
                  <Typography variant="caption" color="text.secondary">
                    Puesto
                  </Typography>
                  <Typography variant="body2">{perfil?.puesto ?? "—"}</Typography>
                </Grid>
                <Grid item xs={12} sm={6} md={3}>
                  <Typography variant="caption" color="text.secondary">
                    Adscripción
                  </Typography>
                  <Typography variant="body2">{perfil?.adscripcion ?? "—"}</Typography>
                </Grid>
                <Grid item xs={12} sm={6} md={3}>
                  <Typography variant="caption" color="text.secondary">
                    Departamento
                  </Typography>
                  <Typography variant="body2">{perfil?.departamento ?? "—"}</Typography>
                </Grid>
                <Grid item xs={12} sm={6} md={3}>
                  <Typography variant="caption" color="text.secondary">
                    Extensión
                  </Typography>
                  <Typography variant="body2">{perfil?.extension ?? "—"}</Typography>
                </Grid>
                <Grid item xs={12} sm={6} md={3}>
                  <Typography variant="caption" color="text.secondary">
                    Solicitudes activas
                  </Typography>
                  <Typography variant="body2">
                    {user?.ticketsActivos ?? 0} / {user?.limiteTickets ?? MAX_TICKETS_ACTIVOS_EMPLEADO}
                  </Typography>
                </Grid>
              </>
            ) : (
              <>
                <Grid item xs={12} sm={6} md={3}>
                  <Dato label="Usuario" mono>
                    {user?.usuario ?? staff?.usuario}
                  </Dato>
                </Grid>
                <Grid item xs={12} sm={6} md={3}>
                  <Dato label="Rol">{rolLabel}</Dato>
                </Grid>
                <Grid item xs={12} sm={6} md={3}>
                  <Dato label="Correo">{staff?.email}</Dato>
                </Grid>
                <Grid item xs={12} sm={6} md={3}>
                  <Dato label="Teléfono">{staff?.telefono}</Dato>
                </Grid>
                <Grid item xs={12} sm={6} md={3}>
                  <Dato label="Área de soporte">{staff?.areaSoporte}</Dato>
                </Grid>
                {staff?.rfc && (
                  <Grid item xs={12} sm={6} md={3}>
                    <Dato label="RFC" mono>
                      {staff.rfc}
                    </Dato>
                  </Grid>
                )}
                <Grid item xs={12} sm={6} md={3}>
                  <Dato label="Acceso anterior">
                    {fmtFechaHora(staff?.ultimosAccesos?.[1]?.createdAt)}
                  </Dato>
                </Grid>
              </>
            )}
          </Grid>
        </CardContent>
      </Card>

      {/* Datos de contacto y ubicación — correo institucional/personal, extensión,
          área — solo empleados. Reusa PATCH /api/auth/completar-perfil (mismo
          endpoint del onboarding); el visor 3D acompaña el Autocomplete de área
          con zoom automático (focusAreaId), igual patrón que SolicitudNewPage. */}
      {isEmpleado && contactoForm && (
        <Card sx={{ mb: 3 }}>
          <CardContent>
            <Typography variant="subtitle1" fontWeight={700} gutterBottom>
              Datos de contacto y ubicación
            </Typography>
            <Grid container spacing={2}>
              <Grid item xs={12} md={6}>
                <Box
                  component="form"
                  onSubmit={handleGuardarContacto}
                  sx={{ display: "flex", flexDirection: "column", gap: 2, mt: 1 }}
                >
                  {contactoMsg && <Alert severity={contactoMsg.type}>{contactoMsg.text}</Alert>}
                  <TextField
                    label="Correo institucional"
                    type="email"
                    value={contactoForm.correoInstitucional}
                    onChange={(e) =>
                      setContactoForm((f) => ({ ...f, correoInstitucional: e.target.value }))
                    }
                    error={!institucionalValido(contactoForm.correoInstitucional)}
                    helperText={
                      !institucionalValido(contactoForm.correoInstitucional)
                        ? `Debe terminar en ${DOMINIO_INSTITUCIONAL}`
                        : `Termina en ${DOMINIO_INSTITUCIONAL}`
                    }
                    fullWidth
                  />
                  <TextField
                    label="Correo personal"
                    type="email"
                    value={contactoForm.emailPersonal}
                    onChange={(e) =>
                      setContactoForm((f) => ({ ...f, emailPersonal: e.target.value }))
                    }
                    error={!correoValido(contactoForm.emailPersonal.trim())}
                    helperText="Requerido solo si no tienes correo institucional"
                    fullWidth
                  />
                  <TextField
                    label="Extensión telefónica"
                    value={contactoForm.extension}
                    onChange={(e) =>
                      setContactoForm((f) => ({
                        ...f,
                        extension: e.target.value.replace(/\D/g, "").slice(0, 10),
                      }))
                    }
                    fullWidth
                  />
                  <Autocomplete
                    options={areas}
                    filterOptions={filtrarAreas}
                    loading={areasLoading}
                    value={areaSeleccionada}
                    onChange={(_e, val) =>
                      setContactoForm((f) => ({ ...f, areaId: val?.id ?? null }))
                    }
                    getOptionLabel={(a) => a.label}
                    isOptionEqualToValue={(a, b) => a.id === b.id}
                    renderInput={(params) => (
                      <TextField
                        {...params}
                        label="Tu ubicación en el edificio"
                        helperText="Cambia tu área si te reubicaste"
                      />
                    )}
                  />
                  <Button
                    type="submit"
                    variant="contained"
                    disabled={!puedeGuardarContacto || contactoSaving}
                    sx={{ alignSelf: "flex-start" }}
                  >
                    {contactoSaving ? <CircularProgress size={20} color="inherit" /> : "Guardar"}
                  </Button>
                </Box>
              </Grid>
              <Grid item xs={12} md={6} sx={{ minHeight: { xs: 280, md: "auto" } }}>
                <Box sx={{ height: "100%", minHeight: { xs: 280, md: 360 }, mt: 1 }}>
                  <BuildingViewer
                    focusAreaId={contactoForm.areaId}
                    sx={{ height: "100%", borderRadius: 1 }}
                  />
                </Box>
              </Grid>
            </Grid>
          </CardContent>
        </Card>
      )}

      {/* Notificaciones por WhatsApp — solo empleados */}
      {isEmpleado && (
        <Card sx={{ mb: 3 }}>
          <CardContent>
            <Typography variant="subtitle1" fontWeight={700} gutterBottom>
              Notificaciones
            </Typography>

            {perfilLoading ? (
              <CircularProgress size={20} />
            ) : (
              <>
                {notifMsg && (
                  <Alert severity={notifMsg.type} sx={{ mb: 2 }}>
                    {notifMsg.text}
                  </Alert>
                )}

                <FormControlLabel
                  control={
                    <Switch
                      checked={perfil?.notificacionesWhatsapp ?? false}
                      onChange={handleToggleNotif}
                      disabled={notifSaving || Boolean(telForm)}
                    />
                  }
                  label={
                    <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
                      <WhatsAppIcon fontSize="small" sx={{ color: "#25D366" }} />
                      <Typography variant="body2">
                        Recibir notificaciones de mis solicitudes por WhatsApp
                      </Typography>
                    </Box>
                  }
                />

                {perfil?.telefono && !telForm && (
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ display: "block", mt: 0.5, ml: 6 }}
                  >
                    Número registrado: ******{perfil.telefono.slice(-4)}{" "}
                    <Button
                      size="small"
                      onClick={() => setTelForm({ paso: 1, tel1: "", tel2: "" })}
                    >
                      Cambiar número
                    </Button>
                  </Typography>
                )}

                {/* Formulario de captura + confirmación de teléfono */}
                {telForm && (
                  <Box
                    sx={{
                      mt: 2,
                      display: "flex",
                      flexDirection: "column",
                      gap: 1.5,
                      maxWidth: 320,
                    }}
                  >
                    {telForm.paso === 1 ? (
                      <>
                        <TextField
                          label="Número de celular"
                          value={telForm.tel1}
                          onChange={(e) =>
                            setTelForm({
                              ...telForm,
                              tel1: e.target.value.replace(/\D/g, "").slice(0, 10),
                            })
                          }
                          fullWidth
                          autoFocus
                          inputProps={{ maxLength: 10, inputMode: "numeric" }}
                          helperText="10 dígitos — Ej: 9512345678"
                        />
                        <Box sx={{ display: "flex", gap: 1 }}>
                          <Button
                            variant="contained"
                            onClick={handleTelContinuar}
                            disabled={!TEL_REGEX.test(telForm.tel1)}
                          >
                            Continuar
                          </Button>
                          <Button variant="text" onClick={() => setTelForm(null)}>
                            Cancelar
                          </Button>
                        </Box>
                      </>
                    ) : (
                      <>
                        <Typography variant="caption" color="text.secondary">
                          Confirma tu número — vuelve a escribirlo (sin pegar) para evitar errores
                        </Typography>
                        <TextField
                          label="Confirmar número de celular"
                          value={telForm.tel2}
                          onChange={(e) =>
                            setTelForm({
                              ...telForm,
                              tel2: e.target.value.replace(/\D/g, "").slice(0, 10),
                            })
                          }
                          onPaste={(e) => e.preventDefault()}
                          fullWidth
                          autoFocus
                          inputProps={{ maxLength: 10, inputMode: "numeric" }}
                        />
                        <Box sx={{ display: "flex", gap: 1 }}>
                          <Button
                            variant="contained"
                            onClick={handleTelConfirmar}
                            disabled={notifSaving || !TEL_REGEX.test(telForm.tel2)}
                          >
                            {notifSaving ? (
                              <CircularProgress size={20} color="inherit" />
                            ) : (
                              "Guardar"
                            )}
                          </Button>
                          <Button
                            variant="text"
                            onClick={() => setTelForm(null)}
                            disabled={notifSaving}
                          >
                            Cancelar
                          </Button>
                        </Box>
                      </>
                    )}
                  </Box>
                )}
              </>
            )}
          </CardContent>
        </Card>
      )}

      {/* Desempeño — staff con solicitudes asignadas */}
      {!isEmpleado && tieneStats && (
        <Grid container spacing={2} sx={{ mb: 3 }}>
          <Grid item xs={12} sm={6} md={3}>
            <Stat
              icon={<AssignmentIndOutlinedIcon />}
              label="Asignadas activas"
              value={stats.asignadosActivos}
              color="primary"
            />
          </Grid>
          <Grid item xs={12} sm={6} md={3}>
            <Stat
              icon={<AutorenewOutlinedIcon />}
              label="En progreso"
              value={stats.enProgreso}
              color="warning"
            />
          </Grid>
          <Grid item xs={12} sm={6} md={3}>
            <Stat
              icon={<TaskAltOutlinedIcon />}
              label="Resueltas este mes"
              value={stats.resueltosMes}
              color="success"
            />
          </Grid>
          <Grid item xs={12} sm={6} md={3}>
            <Stat
              icon={<EmojiEventsOutlinedIcon />}
              label="Resueltas en total"
              value={stats.resueltosTotal}
              color="secondary"
            />
          </Grid>
        </Grid>
      )}

      {!isEmpleado && (
        <Grid container spacing={3}>
          {/* Datos de contacto — staff */}
          <Grid item xs={12} md={6}>
            <Card sx={{ height: "100%" }}>
              <CardContent>
                <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1 }}>
                  <ContactMailOutlinedIcon color="primary" fontSize="small" />
                  <Typography variant="subtitle1" fontWeight={700}>
                    Datos de contacto
                  </Typography>
                </Box>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                  Se usan para avisarte de solicitudes asignadas y para que Mesa de Ayuda te
                  localice.
                </Typography>
                <Box
                  component="form"
                  onSubmit={handleGuardarStaff}
                  sx={{ display: "flex", flexDirection: "column", gap: 2 }}
                >
                  {staffMsg && <Alert severity={staffMsg.type}>{staffMsg.text}</Alert>}
                  <TextField
                    label="Correo"
                    type="email"
                    value={staffForm.email}
                    onChange={(e) => setStaffForm((f) => ({ ...f, email: e.target.value }))}
                    error={!staffEmailValido}
                    helperText={!staffEmailValido ? "Correo inválido" : " "}
                    fullWidth
                    disabled={!staff}
                  />
                  <TextField
                    label="Teléfono celular"
                    value={staffForm.telefono}
                    onChange={(e) =>
                      setStaffForm((f) => ({
                        ...f,
                        telefono: e.target.value.replace(/\D/g, "").slice(0, 10),
                      }))
                    }
                    error={!staffTelValido}
                    helperText={
                      !staffTelValido ? "Deben ser 10 dígitos" : "10 dígitos — Ej: 9512345678"
                    }
                    inputProps={{ inputMode: "numeric", maxLength: 10 }}
                    fullWidth
                    disabled={!staff}
                  />
                  <Button
                    type="submit"
                    variant="contained"
                    disabled={
                      !staffContactoCambio || !staffTelValido || !staffEmailValido || staffSaving
                    }
                    sx={{ alignSelf: "flex-start" }}
                  >
                    {staffSaving ? <CircularProgress size={20} color="inherit" /> : "Guardar"}
                  </Button>
                </Box>
              </CardContent>
            </Card>
          </Grid>

          {/* Cambio de contraseña — solo staff */}
          <Grid item xs={12} md={6}>
            <Card sx={{ height: "100%" }}>
              <CardContent>
                <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1 }}>
                  <LockOutlinedIcon color="primary" fontSize="small" />
                  <Typography variant="subtitle1" fontWeight={700}>
                    Cambiar contraseña
                  </Typography>
                </Box>
                <Box
                  component="form"
                  onSubmit={handlePassword}
                  sx={{ display: "flex", flexDirection: "column", gap: 2, mt: 1 }}
                >
                  {msg && <Alert severity={msg.type}>{msg.text}</Alert>}
                  <TextField
                    label="Contraseña actual"
                    type="password"
                    value={passwordForm.actual}
                    onChange={(e) => set("actual", e.target.value)}
                    fullWidth
                    required
                    autoComplete="current-password"
                  />
                  <TextField
                    label="Nueva contraseña"
                    type="password"
                    value={passwordForm.nueva}
                    onChange={(e) => set("nueva", e.target.value)}
                    fullWidth
                    required
                    autoComplete="new-password"
                    helperText="Mínimo 8 caracteres"
                  />
                  <TextField
                    label="Confirmar nueva contraseña"
                    type="password"
                    value={passwordForm.confirmar}
                    onChange={(e) => set("confirmar", e.target.value)}
                    fullWidth
                    required
                    autoComplete="new-password"
                  />
                  <Button
                    type="submit"
                    variant="contained"
                    disabled={
                      saving ||
                      !passwordForm.actual ||
                      !passwordForm.nueva ||
                      !passwordForm.confirmar
                    }
                    sx={{ alignSelf: "flex-start" }}
                  >
                    {saving ? (
                      <CircularProgress size={20} color="inherit" />
                    ) : (
                      "Actualizar contraseña"
                    )}
                  </Button>
                </Box>
              </CardContent>
            </Card>
          </Grid>

          {/* Actividad reciente de inicio de sesión */}
          <Grid item xs={12}>
            <Card>
              <CardContent>
                <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1 }}>
                  <HistoryOutlinedIcon color="primary" fontSize="small" />
                  <Typography variant="subtitle1" fontWeight={700}>
                    Inicios de sesión recientes
                  </Typography>
                </Box>
                <Typography variant="body2" color="text.secondary">
                  Si ves un acceso que no reconoces, cambia tu contraseña y avisa al administrador.
                </Typography>
                {staff?.ultimosAccesos?.length ? (
                  <List dense>
                    {staff.ultimosAccesos.map((a, i) => (
                      <ListItem
                        key={i}
                        disableGutters
                        divider={i < staff.ultimosAccesos.length - 1}
                      >
                        <ListItemIcon sx={{ minWidth: 36 }}>
                          {i === 0 ? (
                            <BadgeOutlinedIcon color="success" fontSize="small" />
                          ) : (
                            <LoginOutlinedIcon fontSize="small" />
                          )}
                        </ListItemIcon>
                        <ListItemText
                          primary={`${fmtFechaHora(a.createdAt)}${i === 0 ? " · sesión actual" : ""}`}
                          secondary={`${describirAgente(a.userAgent ?? "")}${a.ipAddress ? ` · IP ${a.ipAddress}` : ""}`}
                        />
                      </ListItem>
                    ))}
                  </List>
                ) : (
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                    {staff ? "Sin registros." : <CircularProgress size={18} />}
                  </Typography>
                )}
              </CardContent>
            </Card>
          </Grid>
        </Grid>
      )}

      {/* Confirmación de cambios sin guardar */}
      <ConfirmDialog />
    </Box>
  );
};
