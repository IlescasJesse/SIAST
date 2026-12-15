import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { PRIMARY_ALPHA } from "../../theme/index.js";
import {
  Badge,
  IconButton,
  Drawer,
  Box,
  Typography,
  List,
  ListItem,
  ListSubheader,
  Chip,
  Button,
  Divider,
  Tooltip,
  Alert,
} from "@mui/material";
import NotificationsIcon from "@mui/icons-material/Notifications";
import NotificationsOffIcon from "@mui/icons-material/NotificationsOff";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import AddCircleOutlineIcon from "@mui/icons-material/AddCircleOutline";
import AssignmentIndIcon from "@mui/icons-material/AssignmentInd";
import SyncIcon from "@mui/icons-material/Sync";
import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutline";
import CancelOutlinedIcon from "@mui/icons-material/CancelOutlined";
import PriorityHighIcon from "@mui/icons-material/PriorityHigh";
import HelpOutlineIcon from "@mui/icons-material/HelpOutline";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import { NovedadesDialog } from "./NovedadesDialog.jsx";
import { useNotifStore } from "../../store/notificaciones.js";
import { rutaSolicitud } from "../../api/solicitudes.js";
import { differenceInCalendarDays, format } from "date-fns";
import { es } from "date-fns/locale";

// Encabezado del grupo por días de calendario locales (no por horas transcurridas).
const etiquetaGrupo = (fecha) => {
  const dias = Math.max(0, differenceInCalendarDays(new Date(), new Date(fecha)));
  if (dias === 0) return "Hoy";
  if (dias === 1) return "Ayer";
  if (dias <= 6) {
    const dia = format(new Date(fecha), "EEEE", { locale: es });
    return dia.charAt(0).toUpperCase() + dia.slice(1);
  }
  const semanas = Math.min(4, Math.floor(dias / 7));
  return semanas === 1 ? "Hace 1 semana" : `Hace ${semanas} semanas`;
};

// La lista ya viene ordenada de más nueva a más vieja: los grupos salen contiguos.
const agruparPorFecha = (lista) => {
  const grupos = [];
  for (const n of lista) {
    const etiqueta = etiquetaGrupo(n.fecha);
    const ultimo = grupos[grupos.length - 1];
    if (ultimo?.etiqueta === etiqueta) ultimo.items.push(n);
    else grupos.push({ etiqueta, items: [n] });
  }
  return grupos;
};

const TIPO_ICON = {
  TICKET_CREADO: <AddCircleOutlineIcon sx={{ fontSize: 18, color: "primary.main" }} />,
  TICKET_ASIGNADO: <AssignmentIndIcon sx={{ fontSize: 18, color: "info.main" }} />,
  TICKET_ACTUALIZADO: <SyncIcon sx={{ fontSize: 18, color: "text.secondary" }} />,
  TICKET_RESUELTO: <CheckCircleOutlineIcon sx={{ fontSize: 18, color: "success.main" }} />,
  TICKET_CANCELADO: <CancelOutlinedIcon sx={{ fontSize: 18, color: "error.main" }} />,
  TICKET_URGENTE: <PriorityHighIcon sx={{ fontSize: 18, color: "error.main" }} />,
  NOVEDAD: <AutoAwesomeIcon sx={{ fontSize: 18, color: "#9D2449" }} />,
};

export const NotificationCenter = () => {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const {
    notificaciones,
    noLeidas,
    marcarLeida,
    marcarTodasLeidas,
    pedirPermiso,
    permisoNotif,
    abrirNovedad,
  } = useNotifStore();

  const handleClick = (n) => {
    marcarLeida(n.id);
    if (n.tipo === "NOVEDAD") {
      setOpen(false);
      abrirNovedad(n.data.novedad);
      return;
    }
    const ticketId = n.data?.ticketId ?? n.data?.id;
    if (ticketId) {
      setOpen(false);
      // Si el evento trae folio se usa directo; si solo trae id, el detalle redirige id -> folio.
      navigate(rutaSolicitud({ id: ticketId, folio: n.data?.folio }));
    }
  };

  const permisoDenegado = permisoNotif === "denied";
  const permisoPendiente = permisoNotif === "default";

  return (
    <>
      <NovedadesDialog />
      <Tooltip title={permisoDenegado ? "Notificaciones bloqueadas" : "Notificaciones"}>
        <IconButton color="inherit" onClick={() => setOpen(true)}>
          <Badge badgeContent={noLeidas} color="error" max={99}>
            {permisoDenegado ? <NotificationsOffIcon /> : <NotificationsIcon />}
          </Badge>
        </IconButton>
      </Tooltip>

      <Drawer anchor="right" open={open} onClose={() => setOpen(false)}>
        <Box
          sx={{
            width: { xs: "100vw", sm: 440 },
            p: 2,
            height: "100%",
            display: "flex",
            flexDirection: "column",
          }}
        >
          <Box
            sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 1 }}
          >
            <Typography variant="h6" fontWeight={700}>
              Notificaciones
            </Typography>
            {noLeidas > 0 && (
              <Button size="small" onClick={marcarTodasLeidas}>
                Marcar todas
              </Button>
            )}
          </Box>
          <Divider sx={{ mb: 1 }} />

          {/* Banner de permiso pendiente */}
          {permisoPendiente && (
            <Alert
              severity="info"
              sx={{ mb: 1, fontSize: 12 }}
              action={
                <Button size="small" color="inherit" onClick={pedirPermiso}>
                  Permitir
                </Button>
              }
            >
              Activa las notificaciones de escritorio
            </Alert>
          )}

          {/* Banner permiso denegado */}
          {permisoDenegado && (
            <Alert severity="warning" sx={{ mb: 1, fontSize: 12 }}>
              Notificaciones bloqueadas en el navegador. Habilítalas desde la configuración del
              sitio en Chrome.
            </Alert>
          )}

          {notificaciones.length === 0 ? (
            <Typography color="text.secondary" sx={{ mt: 4, textAlign: "center" }}>
              Sin notificaciones
            </Typography>
          ) : (
            <List dense sx={{ overflow: "auto", flex: 1, pt: 0 }}>
              {agruparPorFecha(notificaciones).map((grupo) => (
                <Box component="li" key={grupo.etiqueta} sx={{ listStyle: "none" }}>
                  <ListSubheader
                    disableGutters
                    sx={{
                      position: "sticky",
                      top: 0,
                      zIndex: 1,
                      px: 0.5,
                      py: 0.25,
                      lineHeight: "24px",
                      fontSize: 12,
                      fontWeight: 700,
                      textTransform: "uppercase",
                      letterSpacing: 0.5,
                      color: "text.secondary",
                      bgcolor: "background.paper",
                    }}
                  >
                    {grupo.etiqueta}
                  </ListSubheader>
                  <List dense disablePadding>
                    {grupo.items.map((n) => {
                      const navegable = Boolean(n.data?.ticketId ?? n.data?.id ?? n.data?.novedad);
                      const detalle = n.detalle ?? n.mensaje;
                      return (
                        <ListItem
                          key={n.id}
                          onClick={() => handleClick(n)}
                          alignItems="flex-start"
                          sx={{
                            borderRadius: 2,
                            mb: 0.75,
                            px: 1.5,
                            py: 1.25,
                            gap: 1.5,
                            border: "1px solid",
                            borderColor: n.leida ? "divider" : "transparent",
                            bgcolor: n.leida ? "transparent" : PRIMARY_ALPHA(0.07),
                            cursor: navegable ? "pointer" : "default",
                            "&:hover": { bgcolor: PRIMARY_ALPHA(0.04) },
                          }}
                        >
                          <Box sx={{ pt: 0.25, flexShrink: 0 }}>
                            {TIPO_ICON[n.tipo] ?? (
                              <HelpOutlineIcon sx={{ fontSize: 18, color: "text.disabled" }} />
                            )}
                          </Box>
                          <Box sx={{ flex: 1, minWidth: 0 }}>
                            {/* Qué pasó + nuevo */}
                            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                              <Typography
                                variant="body2"
                                fontWeight={n.leida ? 500 : 700}
                                sx={{ flex: 1 }}
                              >
                                {n.titulo}
                              </Typography>
                              {!n.leida && (
                                <Chip
                                  label="Nuevo"
                                  size="small"
                                  color="primary"
                                  sx={{ height: 18, fontSize: 10 }}
                                />
                              )}
                            </Box>

                            {/* Folio + asunto de la solicitud */}
                            {(n.folio || n.asunto) && (
                              <Box
                                sx={{ display: "flex", alignItems: "baseline", gap: 1, mt: 0.5 }}
                              >
                                {n.folio && (
                                  <Typography
                                    variant="caption"
                                    fontWeight={700}
                                    color="primary"
                                    sx={{ fontFamily: "monospace", flexShrink: 0 }}
                                  >
                                    {n.folio}
                                  </Typography>
                                )}
                                {n.asunto && (
                                  <Typography
                                    variant="body2"
                                    color="text.primary"
                                    sx={{
                                      overflow: "hidden",
                                      display: "-webkit-box",
                                      WebkitLineClamp: 2,
                                      WebkitBoxOrient: "vertical",
                                    }}
                                  >
                                    {n.asunto}
                                  </Typography>
                                )}
                              </Box>
                            )}

                            {/* Detalle (estado anterior, técnico, área, paso…) */}
                            {detalle && (
                              <Typography
                                variant="caption"
                                color="text.secondary"
                                display="block"
                                sx={{ mt: 0.25 }}
                              >
                                {detalle}
                              </Typography>
                            )}

                            {/* Tiempo + abrir */}
                            <Box
                              sx={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                mt: 0.5,
                              }}
                            >
                              <Typography variant="caption" color="text.disabled">
                                {format(new Date(n.fecha), "HH:mm")}
                              </Typography>
                              {navegable && n.tipo !== "NOVEDAD" && (
                                <Box
                                  sx={{
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 0.5,
                                    color: "text.disabled",
                                  }}
                                >
                                  <Typography variant="caption">Ver solicitud</Typography>
                                  <OpenInNewIcon sx={{ fontSize: 13 }} />
                                </Box>
                              )}
                            </Box>
                          </Box>
                        </ListItem>
                      );
                    })}
                  </List>
                </Box>
              ))}
            </List>
          )}
        </Box>
      </Drawer>
    </>
  );
};
