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
} from "@mui/material";
import { BuildingViewer } from "../components/Building3D/BuildingViewer.jsx";
import { getAreas } from "../api/catalogos.js";
import { getHonorarios, createHonorarios } from "../api/empleados.js";
import { avisar } from "../store/dialogs.js";
import { MAX_TICKETS_ACTIVOS_EMPLEADO } from "@stf/shared";

const RFC_REGEX = /^[A-ZÑ&]{3,4}\d{6}[A-Z\d]{3}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DOMINIO_INSTITUCIONAL = "@finanzasoaxaca.gob.mx";

const FORM_VACIO = {
  rfc: "",
  nombre: "",
  apellidos: "",
  telefono: "",
  emailPersonal: "",
  correoInstitucional: "",
  extension: "",
  observaciones: "",
  areaId: null,
};

// Registro de personal por honorarios (invitados) — feedback staff P4-12.
// Solo ADMIN y Mesa de Ayuda. El honorario se autentica por RFC e interactúa
// igual que un empleado normal (máx. MAX_TICKETS_ACTIVOS_EMPLEADO tickets activos, @stf/shared).
export const HonorariosPage = () => {
  const [areas, setAreas] = useState([]);
  const [lista, setLista] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(FORM_VACIO);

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
  const correoInst = form.correoInstitucional.trim().toLowerCase();
  const correoInstOk =
    !correoInst || (EMAIL_REGEX.test(correoInst) && correoInst.endsWith(DOMINIO_INSTITUCIONAL));
  const puedeGuardar =
    RFC_REGEX.test(rfcUp) &&
    form.nombre.trim() &&
    form.apellidos.trim() &&
    form.areaId &&
    (form.telefono.trim() || form.emailPersonal.trim() || correoInst) &&
    telOk &&
    emailOk &&
    correoInstOk;

  const areaSel = useMemo(
    () => areas.find((a) => a.id === form.areaId) ?? null,
    [areas, form.areaId],
  );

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
        correoInstitucional: correoInst || undefined,
        extension: form.extension.trim() || undefined,
        observaciones: form.observaciones.trim() || undefined,
        areaId: form.areaId,
      });
      avisar({
        mensaje: "Honorario registrado. Ya puede acceder con su RFC.",
        severidad: "success",
      });
      setForm(FORM_VACIO);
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
      <Typography variant="h5" fontWeight={700} gutterBottom>
        Personal por honorarios
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        Registra personal por honorarios (invitados) que no proviene del SIRH. Accede con su RFC
        (código por WhatsApp o correo) y opera igual que un empleado: máximo{" "}
        {MAX_TICKETS_ACTIVOS_EMPLEADO} solicitudes activas.
      </Typography>

      <Card sx={{ mb: 3 }}>
        <CardContent>
          <Typography variant="subtitle1" fontWeight={600} gutterBottom>
            Registrar nuevo
          </Typography>
          <Grid container spacing={2} alignItems="stretch">
            <Grid item xs={12} md={7}>
              <Box component="form" onSubmit={handleGuardar}>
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
                      label="Correo (alterno)"
                      type="email"
                      value={form.emailPersonal}
                      onChange={(e) => set("emailPersonal", e.target.value)}
                      error={!emailOk}
                      helperText={
                        !emailOk
                          ? "Correo inválido"
                          : "Requerido si no hay teléfono ni correo institucional"
                      }
                      fullWidth
                    />
                  </Stack>
                  <TextField
                    label="Correo institucional"
                    type="email"
                    value={form.correoInstitucional}
                    onChange={(e) => set("correoInstitucional", e.target.value)}
                    error={!correoInstOk}
                    helperText={
                      !correoInstOk
                        ? `Debe terminar en ${DOMINIO_INSTITUCIONAL}`
                        : `Opcional · nombre${DOMINIO_INSTITUCIONAL}`
                    }
                    fullWidth
                  />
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
                  <Box>
                    <Button type="submit" variant="contained" disabled={!puedeGuardar || saving}>
                      {saving ? (
                        <CircularProgress size={20} color="inherit" />
                      ) : (
                        "Registrar honorario"
                      )}
                    </Button>
                  </Box>
                </Stack>
              </Box>
            </Grid>

            {/* Visor 3D: enfoca el área elegida; un clic en el mapa también la selecciona */}
            <Grid item xs={12} md={5}>
              <Box sx={{ height: { xs: 320, md: "100%" }, minHeight: { md: 420 } }}>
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
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Typography variant="subtitle1" fontWeight={600} gutterBottom>
            Registrados ({lista.length})
          </Typography>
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
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Nombre</TableCell>
                    <TableCell>RFC</TableCell>
                    <TableCell>Contacto</TableCell>
                    <TableCell>Ubicación</TableCell>
                    <TableCell>Observaciones</TableCell>
                    <TableCell>Estado</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {lista.map((h) => (
                    <TableRow key={h.id}>
                      <TableCell>{h.nombreCompleto}</TableCell>
                      <TableCell>{h.rfc}</TableCell>
                      <TableCell>
                        {[h.telefono, h.correoInstitucional, h.emailPersonal]
                          .filter(Boolean)
                          .map((c) => (
                            <Typography key={c} variant="body2" sx={{ overflowWrap: "anywhere" }}>
                              {c}
                            </Typography>
                          ))}
                        {!h.telefono && !h.correoInstitucional && !h.emailPersonal && "—"}
                        {h.extension && (
                          <Typography variant="caption" color="text.secondary" display="block">
                            Ext. {h.extension}
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell>{h.area}</TableCell>
                      <TableCell sx={{ maxWidth: 260, whiteSpace: "pre-wrap" }}>
                        {h.observaciones || "—"}
                      </TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          label={h.perfilCompleto ? "Perfil completo" : "Primer acceso pendiente"}
                          color={h.perfilCompleto ? "success" : "default"}
                          variant={h.perfilCompleto ? "filled" : "outlined"}
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </CardContent>
      </Card>
    </Box>
  );
};
