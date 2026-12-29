import { Router } from "express";
import type { Request, Response, NextFunction } from "express";
import * as adminCtrl from "../controllers/admin.controller.js";
import * as procesosCtrl from "../controllers/admin-procesos.controller.js";
import * as usuariosCtrl from "../controllers/usuarios.controller.js";
import * as seguridadCtrl from "../controllers/admin-seguridad.controller.js";
import * as mueblesCtrl from "../controllers/muebles.controller.js";
import { authMiddleware } from "../middleware/auth.middleware.js";
import { requireRolOPermiso } from "../middleware/roles.middleware.js";
import { prisma } from "../config/database.js";
import { tiene } from "../services/alcance.service.js";
import type { AuthRequest } from "../types/index.js";

const router = Router();

router.use(authMiddleware);

// Cada sección exige ADMIN o su permiso extra (Usuarios → permisos granulares).
const accesoAdmin = requireRolOPermiso("admin.acceso", "ADMIN");
const gestionProcesos = requireRolOPermiso("procesos.configurar", "ADMIN");
const gestionUsuarios = requireRolOPermiso("usuarios.gestionar", "ADMIN");
// Muebles (editor de Áreas): solo ADMIN, como la pantalla /admin/areas
const soloAdminReal = (req: AuthRequest, res: Response, next: NextFunction) => {
  if (req.user?.rol !== "ADMIN") {
    res.status(403).json({ error: "Sin permisos para esta acción" });
    return;
  }
  next();
};
// Catálogo de áreas de soporte: lo usan las pantallas de Usuarios y Procesos
const verAreasSoporte = (req: AuthRequest, res: Response, next: NextFunction) => {
  const u = req.user;
  const ok =
    !!u &&
    (u.rol === "ADMIN" ||
      tiene(u, "usuarios.gestionar") ||
      tiene(u, "procesos.configurar") ||
      tiene(u, "admin.acceso"));
  if (!ok) {
    res.status(403).json({ error: "Sin permisos para esta acción" });
    return;
  }
  next();
};

const listarAreasSoporte = async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await prisma.areaSoporte.findMany({
      where: { activo: true },
      orderBy: { nombre: "asc" },
    });
    res.json({ data });
  } catch (err) {
    next(err);
  }
};

// ── SIRH ─────────────────────────────────────────────────────────────────────
router.get("/sirh/status", accesoAdmin, adminCtrl.sirhSyncStatus);
router.post("/sirh/sync", accesoAdmin, adminCtrl.sirhSyncNow);
router.get("/sirh/empleados", accesoAdmin, adminCtrl.sirhEmpleados);
// Límite personal de solicitudes activas: solo ADMIN real (no por permiso extra)
router.patch("/empleados/:rfc/limite-tickets", soloAdminReal, adminCtrl.setLimiteTickets);

// ── Procesos de flujo ─────────────────────────────────────────────────────────
router.get("/procesos", gestionProcesos, procesosCtrl.listar);
router.get("/procesos/:id", gestionProcesos, procesosCtrl.obtener);
router.post("/procesos", gestionProcesos, procesosCtrl.crear);
router.put("/procesos/:id", gestionProcesos, procesosCtrl.actualizar);
router.patch("/procesos/:id/toggle", gestionProcesos, procesosCtrl.toggleActivo);

// ── Usuarios (movido aquí desde /api/usuarios) ────────────────────────────────
router.get("/usuarios", gestionUsuarios, usuariosCtrl.listar);
router.post("/usuarios", gestionUsuarios, usuariosCtrl.crear);
router.get("/usuarios/:id", gestionUsuarios, usuariosCtrl.obtener);
router.patch("/usuarios/:id", gestionUsuarios, usuariosCtrl.actualizar);
router.delete("/usuarios/:id", gestionUsuarios, usuariosCtrl.desactivar);

// ── Áreas de Soporte ──────────────────────────────────────────────────────────
router.get("/areas-soporte", verAreasSoporte, listarAreasSoporte);

// ── Muebles (cubículos, escritorios, salas dentro de un área) ─────────────────
router.get("/areas/:areaId/muebles", soloAdminReal, mueblesCtrl.listarMuebles);
router.post("/areas/:areaId/muebles", soloAdminReal, mueblesCtrl.crearMueble);
router.post("/areas/:areaId/muebles/fila", soloAdminReal, mueblesCtrl.crearFilaMuebles);
router.put("/muebles/:id", soloAdminReal, mueblesCtrl.actualizarMueble);
router.delete("/muebles/:id", soloAdminReal, mueblesCtrl.eliminarMueble);

// ── Seguridad: logs de acceso y sesiones activas ──────────────────────────────
router.get("/logs-acceso", accesoAdmin, seguridadCtrl.listarLogs);
router.get("/sesiones", accesoAdmin, seguridadCtrl.listarSesiones);
router.delete("/sesiones/:id", accesoAdmin, seguridadCtrl.cerrarSesionAdmin);

export default router;
