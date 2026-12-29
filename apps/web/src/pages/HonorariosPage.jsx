import { useEffect, useMemo, useState } from "react";
import {
  Box,
  Card,
  CardContent,
  Typography,
  TextField,
  Button,
  Autocomplete,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Chip,
  CircularProgress,
  Divider,
  Stack,
  Grid,
  IconButton,
  InputAdornment,
  Tooltip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  FormControlLabel,
  Switch,
  Select,
  MenuItem,
} from "@mui/material";
import SearchIcon from "@mui/icons-material/Search";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import PersonAddAlt1Icon from "@mui/icons-material/PersonAddAlt1";
import { BuildingViewer } from "../components/Building3D/BuildingViewer.jsx";
import { getAreas } from "../api/catalogos.js";
import { getHonorarios, createHonorarios, updateHonorarios } from "../api/empleados.js";
import { setLimiteTicketsEmpleado } from "../api/admin.js";
import { avisar } from "../store/dialogs.js";
import { useAuthStore } from "../store/auth.js";
import { MAX_TICKETS_ACTIVOS_EMPLEADO, limiteTicketsEmpleado } from "@stf/shared";

const OPCIONES_LIMITE = [5, 6, 8, 10, 15, 20];
import { filtrarAreas } from "../utils/busquedaAreas.js";

const RFC_REGEX = /^[A-ZÑ&]{3,4}\d{6}[A-Z\d]{3}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Correos de un honorario para la tabla: separa los que vengan juntos en un campo
// (coma, punto y coma o espacio), quita repetidos y marca si es institucional.
const correosDe = (h) => {
  const vistos = new Set();
  return [h.emailPersonal, h.correoInstitucional]
    .flatMap((c) => String(c ?? "").split(/[,;\s]+/))
    .map((c) => c.trim())
    .filter((c) => {
      const k = c.toLowerCase();
      if (!c || vistos.has(k)) return false;
      vistos.add(k);
      return true;
    })
    .map((correo) => ({
      correo,
      institucional: /@finanzasoaxaca\.gob\.mx$/i.test(correo),
    }));
};

const FORM_VACIO = {
  rfc: "",
  nombre: "",
  apellidos: "",
  telefono: "",
  emailPersonal: "",
  extension: "",
  observaciones: "",
  areaId: null,
};

// Quita acentos y pasa a minúsculas para que el buscador no dependa de ellos
const normalizar = (t) =>
  (t ?? "")
    .toString()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

// Registro de personal por honorarios (invitados) — feedback staff P4-12.
// Solo ADMIN y Mesa de Ayuda. El honorario se autentica por RFC e interactúa
// igual que un empleado normal (máx. MAX_TICKETS_ACTIVOS_EMPLEADO tickets activos, @stf/shared).
export const HonorariosPage = () => {
  const [areas, setAreas] = useState([]);
  const [lista, setLista] = useState([]);
  const esAdmin = useAuthStore((s) => s.user?.rol) === "ADMIN";
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(FORM_VACIO);
  const [busqueda, setBusqueda] = useState("");
  // Edición: copia del registro que se está editando (null = ventana cerrada)
  const [edit, setEdit] = useState(null);
  // Ventana de registro de un honorario nuevo
  const [nuevoAbierto, setNuevoAbierto] = useState(false);

  const cargar = () => {
    setLoading(true);
    Promise.all([getAreas(), getHonorarios()])
      .then(([resAreas, resLista]) => {
        setAreas(resAreas.data ?? resAreas ?? []);
        setLista(resLista ?? []);
      })
      .catch(() => avisar({ mensaje: "No se pudo cargar la información", severidad: "error" }))
      .finally(() => setLoading(false));
  };

  useEffect(cargar, []);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const rfcUp = form.rfc.trim().toUpperCase();
  const telOk = !form.telefono.trim() || /^\d{10}$/.test(form.telefono.trim());
  const emailOk = !form.emailPersonal.trim() || EMAIL_REGEX.test(form.emailPersonal.trim());
  const puedeGuardar =
    RFC_REGEX.test(rfcUp) &&
    form.nombre.trim() &&
    form.apellidos.trim() &&
    form.areaId &&
    (form.telefono.trim() || form.emailPersonal.trim()) &&
    telOk &&
    emailOk;

  const areaSel = useMemo(
    () => areas.find((a) => a.id === form.areaId) ?? null,
    [areas, form.areaId],
  );

  const filtrados = useMemo(() => {
    const q = normalizar(busqueda.trim());
    if (!q) return lista;
    return lista.filter((h) =>
      [
        h.nombreCompleto,
        h.rfc,
        h.telefono,
        h.emailPersonal,
        h.correoInstitucional,
        h.extension,
        h.area,
        h.observaciones,
      ].some((v) => normalizar(v).includes(q)),
    );
  }, [lista, busqueda]);

  const cambiarLimite = async (h, valor) => {
    const limite = valor === "" ? null : Number(valor);
    try {
      const res = await setLimiteTicketsEmpleado(h.rfc, limite);
      setLista((prev) =>
        prev.map((x) =>
          x.rfc === h.rfc ? { ...x, limiteTicketsActivos: res.limiteTicketsActivos } : x,
        ),
      );
      avisar({
        mensaje: `Límite de ${h.nombreCompleto}: ${limiteTicketsEmpleado(res.limiteTicketsActivos)} solicitudes activas`,
        severidad: "success",
      });
    } catch (err) {
      avisar({
        mensaje: err.response?.data?.error ?? "No se pudo cambiar el límite",
        severidad: "error",
      });
    }
  };

  const abrirEdicion = (h) => {
    // Registros viejos pueden no traer nombre/apellidos separados: se parte el completo
    const partes = (h.nombreCompleto ?? "").split(" ");
    setEdit({
      id: h.id,
      rfc: h.rfc,
      nombre: h.nombre ?? partes.slice(0, 1).join(" "),
      apellidos: h.apellidos ?? partes.slice(1).join(" "),
      telefono: h.telefono ?? "",
      emailPersonal: h.emailPersonal ?? "",
      extension: h.extension ?? "",
      observaciones: h.observaciones ?? "",
      areaId: h.areaId ?? null,
      activo: h.activo !== false,
    });
  };
  const setE = (k, v) => setEdit((f) => ({ ...f, [k]: v }));
  const editRfcOk = !edit || RFC_REGEX.test(edit.rfc.trim().toUpperCase());
  const editTelOk = !edit?.telefono.trim() || /^\d{10}$/.test(edit.telefono.trim());
  const editEmailOk = !edit?.emailPersonal.trim() || EMAIL_REGEX.test(edit.emailPersonal.trim());
  const puedeGuardarEdicion =
    edit &&
    editRfcOk &&
    edit.nombre.trim() &&
    edit.apellidos.trim() &&
    edit.areaId &&
    (edit.telefono.trim() || edit.emailPersonal.trim()) &&
    editTelOk &&
    editEmailOk;

  const handleGuardarEdicion = async () => {
    if (!puedeGuardarEdicion) return;
    setSaving(true);
    try {
      const actualizado = await updateHonorarios(edit.id, {
        rfc: edit.rfc.trim().toUpperCase(),
        nombre: edit.nombre.trim(),
        apellidos: edit.apellidos.trim(),
        telefono: edit.telefono.trim() || null,
        emailPersonal: edit.emailPersonal.trim() || null,
        extension: edit.extension.trim() || null,
        observaciones: edit.observaciones.trim() || null,
        areaId: edit.areaId,
        activo: edit.activo,
      });
      setLista((l) => l.map((h) => (h.id === actualizado.id ? actualizado : h)));
      setEdit(null);
      avisar({ mensaje: "Cambios guardados", severidad: "success" });
    } catch (err) {
      avisar({
        mensaje: err.response?.data?.error ?? "No se pudieron guardar los cambios",
        severidad: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleGuardar = async (e) => {
    e.preventDefault();
    if (!puedeGuardar) return;
    setSaving(true);
    try {
      await createHonorarios({
        rfc: rfcUp,
        nombre: form.nombre.trim(),
        apellidos: form.apellidos.trim(),
        telefono: form.telefono.trim() || undefined,
        emailPersonal: form.emailPersonal.trim() || undefined,
        extension: form.extension.trim() || undefined,
        observaciones: form.observaciones.trim() || undefined,
        areaId: form.areaId,
      });
      avisar({
        mensaje: "Honorario registrado. Ya puede acceder con su RFC.",
        severidad: "success",
      });
      setForm(FORM_VACIO);
      setNuevoAbierto(false);
      cargar();
    } catch (err) {
      avisar({
        mensaje: err.response?.data?.error ?? "Error al registrar",
        severidad: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box>
      <Box
        sx={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: 2,
          flexWrap: "wrap",
          mb: 3,
        }}
      >
        <Box sx={{ flex: 1, minWidth: 280 }}>
          <Typography variant="h5" fontWeight={700} gutterBottom>
            Personal por honorarios
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Registra personal por honorarios (invitados) que no proviene del SIRH. Accede con su RFC
            (código por WhatsApp o correo) y opera igual que un empleado: máximo{" "}
            {MAX_TICKETS_ACTIVOS_EMPLEADO} solicitudes activas.
          </Typography>
        </Box>
        <Button
          variant="contained"
          startIcon={<PersonAddAlt1Icon />}
          onClick={() => setNuevoAbierto(true)}
          sx={{ flexShrink: 0 }}
        >
          Agregar personal de honorarios
        </Button>
      </Box>

      {/* Registro de un honorario nuevo: formulario + visor 3D en una ventana */}
      <Dialog
        open={nuevoAbierto}
        onClose={() => !saving && setNuevoAbierto(false)}
        maxWidth="lg"
        fullWidth
      >
        <DialogTitle>Agregar personal de honorarios</DialogTitle>
        <DialogContent dividers>
          <Grid container spacing={2} alignItems="stretch">
            <Grid item xs={12} md={7}>
              <Box component="form" id="form-nuevo-honorario" onSubmit={handleGuardar}>
                <Stack spacing={2} sx={{ mt: 1 }}>
                  <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                    <TextField
                      label="RFC"
                      value={form.rfc}
                      onChange={(e) => set("rfc", e.target.value.toUpperCase())}
                      error={Boolean(form.rfc.trim()) && !RFC_REGEX.test(rfcUp)}
                      helperText={
                        Boolean(form.rfc.trim()) && !RFC_REGEX.test(rfcUp) ? "RFC inválido" : " "
                      }
                      fullWidth
                    />
                    <Autocomplete
                      options={areas}
                      filterOptions={filtrarAreas}
                      value={areaSel}
                      onChange={(_e, v) => set("areaId", v?.id ?? null)}
                      getOptionLabel={(a) => a.label ?? ""}
                      isOptionEqualToValue={(a, b) => a.id === b.id}
                      sx={{ width: "100%" }}
                      renderInput={(params) => (
                        <TextField {...params} label="Ubicación en el edificio" helperText=" " />
                      )}
                    />
                  </Stack>
                  <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                    <TextField
                      label="Nombre(s)"
                      value={form.nombre}
                      onChange={(e) => set("nombre", e.target.value)}
                      fullWidth
                    />
                    <TextField
                      label="Apellidos"
                      value={form.apellidos}
                      onChange={(e) => set("apellidos", e.target.value)}
                      fullWidth
                    />
                  </Stack>
                  <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                    <TextField
                      label="Teléfono (WhatsApp)"
                      value={form.telefono}
                      onChange={(e) =>
                        set("telefono", e.target.value.replace(/\D/g, "").slice(0, 10))
                      }
                      error={!telOk}
                      helperText={!telOk ? "10 dígitos" : "Para el código de acceso"}
                      fullWidth
                    />
                    <TextField
                      label="Correo institucional"
                      type="email"
                      value={form.emailPersonal}
                      onChange={(e) => set("emailPersonal", e.target.value)}
                      error={!emailOk}
                      helperText={!emailOk ? "Correo inválido" : "Requerido si no hay teléfono"}
                      fullWidth
                    />
                  </Stack>
                  <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                    <TextField
                      label="Extensión"
                      value={form.extension}
                      onChange={(e) =>
                        set("extension", e.target.value.replace(/\D/g, "").slice(0, 10))
                      }
                      helperText="Opcional"
                      sx={{ width: { xs: "100%", sm: 200 }, flexShrink: 0 }}
                    />
                    <TextField
                      label="Observaciones"
                      value={form.observaciones}
                      onChange={(e) => set("observaciones", e.target.value.slice(0, 500))}
                      helperText={`Opcional · ${form.observaciones.length}/500`}
                      multiline
                      minRows={1}
                      maxRows={4}
                      fullWidth
                    />
                  </Stack>
                </Stack>
              </Box>
            </Grid>

            {/* Visor 3D: enfoca el área elegida; un clic en el mapa también la selecciona */}
            <Grid item xs={12} md={5}>
              <Box sx={{ height: { xs: 320, md: "100%" }, minHeight: { md: 400 } }}>
                <BuildingViewer
                  focusAreaId={form.areaId ?? undefined}
                  raiseArea
                  onRoomClick={(p) => {
                    if (areas.some((a) => a.id === p?.roomId)) set("areaId", p.roomId);
                  }}
                  sx={{ height: "100%", borderRadius: 1 }}
                />
              </Box>
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setNuevoAbierto(false)} disabled={saving}>
            Cancelar
          </Button>
          <Button
            type="submit"
            form="form-nuevo-honorario"
            variant="contained"
            disabled={!puedeGuardar || saving}
          >
            {saving ? <CircularProgress size={20} color="inherit" /> : "Registrar honorario"}
          </Button>
        </DialogActions>
      </Dialog>

      <Card>
        <CardContent>
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 2,
              flexWrap: "wrap",
              mb: 1,
            }}
          >
            <Typography variant="subtitle1" fontWeight={600}>
              Registrados (
              {busqueda.trim() ? `${filtrados.length} de ${lista.length}` : lista.length})
            </Typography>
            <TextField
              size="small"
              placeholder="Buscar por nombre, RFC, teléfono, correo, área…"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              sx={{ width: { xs: "100%", sm: 380 } }}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon fontSize="small" />
                  </InputAdornment>
                ),
              }}
            />
          </Box>
          <Divider sx={{ mb: 1 }} />
          {loading ? (
            <Box sx={{ display: "flex", justifyContent: "center", py: 4 }}>
              <CircularProgress />
            </Box>
          ) : lista.length === 0 ? (
            <Typography variant="body2" color="text.secondary" sx={{ py: 2 }}>
              Aún no hay personal por honorarios registrado.
            </Typography>
          ) : (
            <TableContainer sx={{ overflowX: "auto" }}>
              <Table size="small" sx={{ minWidth: 1180 }}>
                <TableHead>
                  <TableRow sx={{ "& th": { whiteSpace: "nowrap" } }}>
                    <TableCell>Nombre</TableCell>
                    <TableCell>RFC</TableCell>
                    <TableCell>Teléfono</TableCell>
                    <TableCell>Correo</TableCell>
                    <TableCell>Ubicación</TableCell>
                    <TableCell>Observaciones</TableCell>
                    <TableCell>Estado</TableCell>
                    <TableCell>Límite solicitudes</TableCell>
                    <TableCell align="right" />
                  </TableRow>
                </TableHead>
                <TableBody>
                  {filtrados.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={9}>
                        <Typography variant="body2" color="text.secondary" sx={{ py: 1 }}>
                          Sin resultados para «{busqueda}».
                        </Typography>
                      </TableCell>
                    </TableRow>
                  )}
                  {filtrados.map((h) => (
                    <TableRow key={h.id} hover sx={{ opacity: h.activo === false ? 0.6 : 1 }}>
                      <TableCell sx={{ minWidth: 180 }}>{h.nombreCompleto}</TableCell>
                      <TableCell sx={{ whiteSpace: "nowrap" }}>{h.rfc}</TableCell>
                      <TableCell sx={{ whiteSpace: "nowrap" }}>
                        {h.telefono || "—"}
                        {h.extension && (
                          <Typography variant="caption" color="text.secondary" display="block">
                            Ext. {h.extension}
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell sx={{ minWidth: 300 }}>
                        {correosDe(h).length ? (
                          <Stack spacing={0.75}>
                            {correosDe(h).map(({ correo, institucional }) => (
                              <Box key={correo} sx={{ lineHeight: 1.25 }}>
                                <Typography
                                  variant="body2"
                                  sx={{ overflowWrap: "anywhere" }}
                                  title={correo}
                                >
                                  {correo}
                                </Typography>
                                <Typography
                                  variant="caption"
                                  color="text.secondary"
                                  sx={{ textTransform: "uppercase", letterSpacing: 0.4 }}
                                >
                                  {institucional ? "Institucional" : "Personal"}
                                </Typography>
                              </Box>
                            ))}
                          </Stack>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell sx={{ minWidth: 160 }}>{h.area}</TableCell>
                      <TableCell sx={{ minWidth: 160, maxWidth: 260, whiteSpace: "pre-wrap" }}>
                        {h.observaciones || "—"}
                      </TableCell>
                      <TableCell sx={{ whiteSpace: "nowrap" }}>
                        {h.activo === false ? (
                          <Chip size="small" label="Inactivo" color="error" variant="outlined" />
                        ) : (
                          <Chip
                            size="small"
                            label={h.perfilCompleto ? "Perfil completo" : "Primer acceso pendiente"}
                            color={h.perfilCompleto ? "success" : "default"}
                            variant={h.perfilCompleto ? "filled" : "outlined"}
                          />
                        )}
                      </TableCell>
                      <TableCell>
                        {esAdmin ? (
                          <Select
                            size="small"
                            value={h.limiteTicketsActivos ?? ""}
                            displayEmpty
                            onChange={(e) => cambiarLimite(h, e.target.value)}
                            sx={{ minWidth: 150, fontSize: 13 }}
                          >
                            <MenuItem value="">
                              {MAX_TICKETS_ACTIVOS_EMPLEADO} (predeterminado)
                            </MenuItem>
                            {OPCIONES_LIMITE.map((n) => (
                              <MenuItem key={n} value={n}>
                                {n}
                              </MenuItem>
                            ))}
                            {h.limiteTicketsActivos != null &&
                              !OPCIONES_LIMITE.includes(h.limiteTicketsActivos) && (
                                <MenuItem value={h.limiteTicketsActivos}>
                                  {h.limiteTicketsActivos}
                                </MenuItem>
                              )}
                          </Select>
                        ) : (
                          limiteTicketsEmpleado(h.limiteTicketsActivos)
                        )}
                      </TableCell>
                      <TableCell align="right">
                        <Tooltip title="Editar">
                          <IconButton size="small" onClick={() => abrirEdicion(h)}>
                            <EditOutlinedIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </CardContent>
      </Card>

      {/* Edición de un honorario (el RFC no se cambia: es su acceso) */}
      <Dialog open={Boolean(edit)} onClose={() => setEdit(null)} maxWidth="sm" fullWidth>
        <DialogTitle>Editar honorario</DialogTitle>
        {edit && (
          <DialogContent>
            <Stack spacing={2} sx={{ mt: 1 }}>
              <TextField
                label="RFC"
                value={edit.rfc}
                onChange={(e) => setE("rfc", e.target.value.toUpperCase().slice(0, 13))}
                error={!editRfcOk}
                helperText={
                  !editRfcOk
                    ? "RFC inválido"
                    : "Corrígelo solo si se capturó mal; no se puede si ya tiene solicitudes"
                }
              />
              <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                <TextField
                  label="Nombre(s)"
                  value={edit.nombre}
                  onChange={(e) => setE("nombre", e.target.value)}
                  fullWidth
                />
                <TextField
                  label="Apellidos"
                  value={edit.apellidos}
                  onChange={(e) => setE("apellidos", e.target.value)}
                  fullWidth
                />
              </Stack>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                <TextField
                  label="Teléfono (WhatsApp)"
                  value={edit.telefono}
                  onChange={(e) => setE("telefono", e.target.value.replace(/\D/g, "").slice(0, 10))}
                  error={!editTelOk}
                  helperText={!editTelOk ? "10 dígitos" : " "}
                  fullWidth
                />
                <TextField
                  label="Correo institucional"
                  type="email"
                  value={edit.emailPersonal}
                  onChange={(e) => setE("emailPersonal", e.target.value)}
                  error={!editEmailOk}
                  helperText={!editEmailOk ? "Correo inválido" : "Requerido si no hay teléfono"}
                  fullWidth
                />
              </Stack>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                <TextField
                  label="Extensión"
                  value={edit.extension}
                  onChange={(e) =>
                    setE("extension", e.target.value.replace(/\D/g, "").slice(0, 10))
                  }
                  sx={{ width: { xs: "100%", sm: 200 }, flexShrink: 0 }}
                />
                <Autocomplete
                  options={areas}
                  filterOptions={filtrarAreas}
                  value={areas.find((a) => a.id === edit.areaId) ?? null}
                  onChange={(_e, v) => setE("areaId", v?.id ?? null)}
                  getOptionLabel={(a) => a.label ?? ""}
                  isOptionEqualToValue={(a, b) => a.id === b.id}
                  sx={{ width: "100%" }}
                  renderInput={(params) => <TextField {...params} label="Ubicación" />}
                />
              </Stack>
              <TextField
                label="Observaciones"
                value={edit.observaciones}
                onChange={(e) => setE("observaciones", e.target.value.slice(0, 500))}
                helperText={`${edit.observaciones.length}/500`}
                multiline
                minRows={2}
                maxRows={5}
                fullWidth
              />
              <FormControlLabel
                control={
                  <Switch
                    checked={edit.activo}
                    onChange={(e) => setE("activo", e.target.checked)}
                  />
                }
                label={
                  edit.activo
                    ? "Activo (puede iniciar sesión)"
                    : "Inactivo (no puede iniciar sesión)"
                }
              />
            </Stack>
          </DialogContent>
        )}
        <DialogActions>
          <Button onClick={() => setEdit(null)}>Cancelar</Button>
          <Button
            variant="contained"
            onClick={handleGuardarEdicion}
            disabled={!puedeGuardarEdicion || saving}
          >
            {saving ? <CircularProgress size={18} color="inherit" /> : "Guardar cambios"}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};
