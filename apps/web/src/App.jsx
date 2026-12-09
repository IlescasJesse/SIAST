import { Component } from "react";
import { BrowserRouter, Routes, Route, Navigate, Outlet, useLocation } from "react-router-dom";
import { ThemeProvider, CssBaseline, Box, Typography, Button } from "@mui/material";
import { theme } from "./theme/index.js";
import { useAuthStore } from "./store/auth.js";

// Captura crashes de componentes hijos y muestra el error en lugar de pantalla negra
class PageErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return (
        <Box sx={{ p: 4, textAlign: "center" }}>
          <Typography variant="h6" color="error" gutterBottom>
            Error al cargar la página
          </Typography>
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{
              mb: 2,
              fontFamily: "monospace",
              whiteSpace: "pre-wrap",
              textAlign: "left",
              maxWidth: 600,
              mx: "auto",
            }}
          >
            {this.state.error?.message}
          </Typography>
          <Button variant="outlined" onClick={() => this.setState({ error: null })}>
            Reintentar
          </Button>
        </Box>
      );
    }
    return this.props.children;
  }
}
import { iniciarRenovacionProactiva } from "./api/client.js";
import { AppShell } from "./components/Layout/AppShell.jsx";
import { LoginPage } from "./pages/LoginPage.jsx";
import { DashboardPage } from "./pages/DashboardPage.jsx";
import { SolicitudListPage } from "./pages/SolicitudListPage.jsx";
import { SolicitudNewPage } from "./pages/SolicitudNewPage.jsx";
import { SolicitudDetailPage } from "./pages/SolicitudDetailPage.jsx";
import { UsuariosPage } from "./pages/UsuariosPage.jsx";
import { PerfilPage } from "./pages/PerfilPage.jsx";
import { CompletarPerfilPage } from "./pages/CompletarPerfilPage.jsx";
import { HonorariosPage } from "./pages/HonorariosPage.jsx";
import { DialogHost } from "./components/common/DialogHost.jsx";
import { AvisoSistema } from "./components/common/AvisoSistema.jsx";
import { FranjaPruebas } from "./components/common/FranjaPruebas.jsx";
import { AreasPage } from "./pages/AreasPage.jsx";
import { OrganigramaPage } from "./pages/OrganigramaPage.jsx";
import { RecursosPage } from "./pages/RecursosPage.jsx";
import { AdminPage } from "./pages/AdminPage.jsx";
import { MetricasPage } from "./pages/MetricasPage.jsx";
import { accesoPor } from "./utils/permisos.js";

// Ruta protegida: redirige a /login preservando la ruta actual como ?redirect=
// `permisos`: también entra quien tenga alguno de esos permisos (default o extra).
const ProtectedRoute = ({ roles, permisos }) => {
  const { user, token } = useAuthStore();
  const location = useLocation();
  if (!token || !user) {
    const redirectParam =
      location.pathname !== "/" ? `?redirect=${encodeURIComponent(location.pathname)}` : "";
    return <Navigate to={`/login${redirectParam}`} replace />;
  }
  if (roles && !accesoPor(user, roles, permisos ?? [])) return <Navigate to="/" replace />;
  // Empleado con perfil incompleto (feedback staff P3-9) — bloquea el resto de
  // la app hasta que capture correo (institucional o personal) y ubicación.
  if (
    user.rol === "EMPLEADO" &&
    user.perfilCompleto === false &&
    location.pathname !== "/completar-perfil"
  ) {
    return <Navigate to="/completar-perfil" replace />;
  }
  return <Outlet />;
};

// Arrancar renovación proactiva de token (una sola vez al cargar la app)
iniciarRenovacionProactiva();

export const App = () => {
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <DialogHost />
      <AvisoSistema />
      <FranjaPruebas />
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Routes>
          {/* Pública */}
          <Route path="/login" element={<LoginPage />} />

          {/* Protegidas — con layout */}
          <Route element={<ProtectedRoute />}>
            <Route element={<AppShell />}>
              {/* Redirect raíz según rol */}
              <Route path="/" element={<RootRedirect />} />

              {/* Recursos Materiales — Admin, todos los Gestores y Responsable */}
              <Route
                element={
                  <ProtectedRoute
                    roles={[
                      "ADMIN",
                      "GESTOR_RECURSOS_MATERIALES",
                      "GESTOR_SALAS_JUNTA",
                      "GESTOR_RECURSOS",
                      "GESTOR_INVENTARIO",
                      "RESPONSABLE_RECURSOS_MATERIALES",
                    ]}
                    permisos={["recursos.gestionar"]}
                  />
                }
              >
                <Route
                  path="/recursos"
                  element={
                    <PageErrorBoundary>
                      <RecursosPage />
                    </PageErrorBoundary>
                  }
                />
              </Route>

              {/* Dashboard — admin, técnicos, gestores y responsables */}
              <Route
                element={
                  <ProtectedRoute
                    roles={[
                      "ADMIN",
                      "TECNICO_TI",
                      "TECNICO_SISTEMAS",
                      "TECNICO_REDES",
                      "TECNICO_SERVICIOS",
                      "MESA_AYUDA",
                      "GESTOR_RECURSOS_MATERIALES",
                      "RESPONSABLE_RECURSOS_MATERIALES",
                      "RESPONSABLE_TI",
                      "RESPONSABLE_SISTEMAS",
                      "RESPONSABLE_REDES",
                      "RESPONSABLE_MANTENIMIENTO",
                      "TECNICO_ELECTRICISTA",
                      "TECNICO_PLOMERO",
                      "TECNICO_MOVILIDAD",
                    ]}
                  />
                }
              >
                <Route path="/dashboard" element={<DashboardPage />} />
              </Route>

              {/* Métricas Operacionales */}
              <Route
                element={
                  <ProtectedRoute
                    roles={[
                      "ADMIN",
                      "MESA_AYUDA",
                      "RESPONSABLE_TI",
                      "RESPONSABLE_SISTEMAS",
                      "RESPONSABLE_REDES",
                      "RESPONSABLE_MANTENIMIENTO",
                      "TECNICO_TI",
                      "TECNICO_SISTEMAS",
                      "TECNICO_REDES",
                      "TECNICO_ELECTRICISTA",
                      "TECNICO_PLOMERO",
                      "TECNICO_MOVILIDAD",
                    ]}
                    permisos={["metricas.ver"]}
                  />
                }
              >
                <Route
                  path="/metricas"
                  element={
                    <PageErrorBoundary>
                      <MetricasPage />
                    </PageErrorBoundary>
                  }
                />
              </Route>

              {/* Solicitudes — cualquier usuario autenticado; backend filtra por rol */}
              <Route
                path="/solicitudes"
                element={
                  <PageErrorBoundary>
                    <SolicitudListPage />
                  </PageErrorBoundary>
                }
              />
              <Route
                path="/solicitudes/nueva"
                element={
                  <PageErrorBoundary>
                    <SolicitudNewPage />
                  </PageErrorBoundary>
                }
              />
              <Route
                path="/solicitudes/:folio"
                element={
                  <PageErrorBoundary>
                    <SolicitudDetailPage />
                  </PageErrorBoundary>
                }
              />

              {/* Usuarios — mantener ruta legacy para compatibilidad */}
              <Route element={<ProtectedRoute roles={["ADMIN"]} />}>
                <Route
                  path="/admin/areas"
                  element={
                    <PageErrorBoundary>
                      <AreasPage />
                    </PageErrorBoundary>
                  }
                />
              </Route>
              <Route
                element={
                  <ProtectedRoute roles={["ADMIN"]} permisos={["usuarios.gestionar"]} />
                }
              >
                <Route path="/usuarios" element={<UsuariosPage />} />
              </Route>
              {/* Módulo de Administración: cada pestaña según su permiso */}
              <Route
                element={
                  <ProtectedRoute
                    roles={["ADMIN"]}
                    permisos={["admin.acceso", "usuarios.gestionar", "procesos.configurar"]}
                  />
                }
              >
                <Route
                  path="/admin"
                  element={
                    <PageErrorBoundary>
                      <AdminPage />
                    </PageErrorBoundary>
                  }
                />
              </Route>

              {/* Honorarios (invitados) — ADMIN y Mesa de Ayuda */}
              <Route element={<ProtectedRoute roles={["ADMIN", "MESA_AYUDA"]} />}>
                <Route
                  path="/honorarios"
                  element={
                    <PageErrorBoundary>
                      <HonorariosPage />
                    </PageErrorBoundary>
                  }
                />
              </Route>

              {/* Organigrama (P4-11) — visible para todo el personal autenticado
                  (el backend ya filtra solo usuarios activos, sin datos sensibles) */}
              <Route
                path="/organigrama"
                element={
                  <PageErrorBoundary>
                    <OrganigramaPage />
                  </PageErrorBoundary>
                }
              />

              {/* Perfil */}
              <Route path="/perfil" element={<PerfilPage />} />
              <Route path="/completar-perfil" element={<CompletarPerfilPage />} />
            </Route>
          </Route>

          {/* Fallback */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </ThemeProvider>
  );
};

// Redirige según el rol al entrar
const RootRedirect = () => {
  const { user } = useAuthStore();
  if (!user) return <Navigate to="/login" replace />;
  if (user.rol === "EMPLEADO") return <Navigate to="/solicitudes/nueva" replace />;
  if (user.rol === "GESTOR_RECURSOS_MATERIALES" || user.rol === "RESPONSABLE_RECURSOS_MATERIALES")
    return <Navigate to="/recursos" replace />;
  return <Navigate to="/dashboard" replace />;
};
