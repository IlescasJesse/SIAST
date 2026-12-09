import { useState } from "react";
import { Box, Tabs, Tab, Typography, Alert } from "@mui/material";
import PeopleIcon from "@mui/icons-material/People";
import AccountTreeIcon from "@mui/icons-material/AccountTree";
import SecurityIcon from "@mui/icons-material/Security";
import SyncIcon from "@mui/icons-material/Sync";
import { AdminUsuariosPage } from "./AdminUsuariosPage.jsx";
import { AdminProcesosPage } from "./AdminProcesosPage.jsx";
import { AdminSeguridadPage } from "./AdminSeguridadPage.jsx";
import { AdminSirhPage } from "./AdminSirhPage.jsx";
import { useAuthStore } from "../store/auth.js";
import { puede } from "../utils/permisos.js";

// Cada pestaña se muestra según el permiso (ADMIN los tiene todos)
const PESTANAS = [
  {
    key: "usuarios",
    label: "Usuarios",
    icon: <PeopleIcon />,
    permiso: "usuarios.gestionar",
    Comp: AdminUsuariosPage,
  },
  {
    key: "procesos",
    label: "Procesos",
    icon: <AccountTreeIcon />,
    permiso: "procesos.configurar",
    Comp: AdminProcesosPage,
  },
  {
    key: "seguridad",
    label: "Seguridad",
    icon: <SecurityIcon />,
    permiso: "admin.acceso",
    Comp: AdminSeguridadPage,
  },
  {
    key: "sirh",
    label: "Sincronización SIRH",
    icon: <SyncIcon />,
    permiso: "admin.acceso",
    Comp: AdminSirhPage,
  },
];

export const AdminPage = () => {
  const { user } = useAuthStore();
  const visibles = PESTANAS.filter((p) => puede(user, p.permiso));
  const [tab, setTab] = useState(0);
  const actual = visibles[Math.min(tab, Math.max(0, visibles.length - 1))];

  return (
    <Box sx={{ p: { xs: 2, md: 3 } }}>
      <Typography variant="h5" fontWeight={700} gutterBottom>
        Administración
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Gestión de usuarios, roles, permisos, procesos de atención y seguridad.
      </Typography>

      {visibles.length === 0 ? (
        <Alert severity="info">No tienes permisos para ninguna sección de Administración.</Alert>
      ) : (
        <>
          <Tabs
            value={visibles.indexOf(actual)}
            onChange={(_, v) => setTab(v)}
            sx={{ borderBottom: 1, borderColor: "divider", mb: 3 }}
          >
            {visibles.map((p) => (
              <Tab key={p.key} icon={p.icon} iconPosition="start" label={p.label} />
            ))}
          </Tabs>
          {actual && <actual.Comp />}
        </>
      )}
    </Box>
  );
};
