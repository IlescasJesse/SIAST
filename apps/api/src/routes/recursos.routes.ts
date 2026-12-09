import { Router } from "express";
import { authMiddleware } from "../middleware/auth.middleware.js";
import { requireRolOPermiso } from "../middleware/roles.middleware.js";
import * as ctrl from "../controllers/recursos.controller.js";

const router = Router();

// Todas las rutas requieren autenticación
router.use(authMiddleware);

// Todos los roles "gestores" de recursos materiales comparten el mismo nivel
// de gestión operativa (CRUD); RESPONSABLE_RECURSOS_MATERIALES queda por
// encima con acceso de supervisión (solo lectura).
const ROLES_GESTOR_RECURSOS = [
  "GESTOR_RECURSOS_MATERIALES",
  "GESTOR_SALAS_JUNTA",
  "GESTOR_RECURSOS",
  "GESTOR_INVENTARIO",
] as const;

// ── Asignaciones (antes de /:id para evitar conflictos) ──────────────────────
router.get(
  "/asignaciones",
  requireRolOPermiso("recursos.gestionar", "ADMIN", ...ROLES_GESTOR_RECURSOS, "RESPONSABLE_RECURSOS_MATERIALES"),
  ctrl.listarAsignaciones,
);

router.post("/asignaciones", requireRolOPermiso("recursos.gestionar", "ADMIN", ...ROLES_GESTOR_RECURSOS), ctrl.crearAsignacion);

router.patch(
  "/asignaciones/:id",
  requireRolOPermiso("recursos.gestionar", "ADMIN", ...ROLES_GESTOR_RECURSOS),
  ctrl.actualizarAsignacion,
);

router.get(
  "/asignaciones/:id/orden-salida",
  requireRolOPermiso("recursos.gestionar", "ADMIN", ...ROLES_GESTOR_RECURSOS, "RESPONSABLE_RECURSOS_MATERIALES"),
  ctrl.ordenSalida,
);

// ── Unidades — operaciones directas (antes de /:id numérico) ─────────────────
// IMPORTANTE: /unidades/by-serie/:serie debe ir ANTES de /unidades/:id
router.get(
  "/unidades/by-serie/:serie",
  requireRolOPermiso("recursos.gestionar", "ADMIN", ...ROLES_GESTOR_RECURSOS, "RESPONSABLE_RECURSOS_MATERIALES"),
  ctrl.buscarUnidadPorSerie,
);

router.patch("/unidades/:id", requireRolOPermiso("recursos.gestionar", "ADMIN", ...ROLES_GESTOR_RECURSOS), ctrl.actualizarUnidad);

router.delete("/unidades/:id", requireRolOPermiso("recursos.gestionar", "ADMIN", ...ROLES_GESTOR_RECURSOS), ctrl.eliminarUnidad);

// ── Catálogo (CRUD de tipos de recurso) ──────────────────────────────────────
router.get(
  "/",
  requireRolOPermiso("recursos.gestionar", "ADMIN", ...ROLES_GESTOR_RECURSOS, "RESPONSABLE_RECURSOS_MATERIALES"),
  ctrl.listarCatalogos,
);

router.get(
  "/:id",
  requireRolOPermiso("recursos.gestionar", "ADMIN", ...ROLES_GESTOR_RECURSOS, "RESPONSABLE_RECURSOS_MATERIALES"),
  ctrl.obtenerCatalogo,
);

router.get(
  "/:catalogoId/unidades",
  requireRolOPermiso("recursos.gestionar", "ADMIN", ...ROLES_GESTOR_RECURSOS, "RESPONSABLE_RECURSOS_MATERIALES"),
  ctrl.listarUnidades,
);

// ── Catálogo (solo escritura para ADMIN y GESTOR) ─────────────────────────────
router.post("/", requireRolOPermiso("recursos.gestionar", "ADMIN", ...ROLES_GESTOR_RECURSOS), ctrl.crearCatalogo);

router.patch("/:id", requireRolOPermiso("recursos.gestionar", "ADMIN", ...ROLES_GESTOR_RECURSOS), ctrl.actualizarCatalogo);

router.delete("/:id", requireRolOPermiso("recursos.gestionar", "ADMIN", ...ROLES_GESTOR_RECURSOS), ctrl.eliminarCatalogo);

router.post(
  "/:catalogoId/unidades",
  requireRolOPermiso("recursos.gestionar", "ADMIN", ...ROLES_GESTOR_RECURSOS),
  ctrl.crearUnidad,
);

export default router;
