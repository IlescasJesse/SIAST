import { Router } from "express";
import * as ctrl from "../controllers/tickets.controller.js";
import { authMiddleware } from "../middleware/auth.middleware.js";
import { requireRol, requireRolOPermiso } from "../middleware/roles.middleware.js";
import { subirAdjuntos } from "../middleware/upload.middleware.js";

const router = Router();

router.use(authMiddleware);

router.get("/", ctrl.listar);
router.post("/", requireRolOPermiso("solicitudes.crear_empleado", "EMPLEADO", "MESA_AYUDA", "ADMIN"), ctrl.crear);
router.get(
  "/mis-pasos",
  requireRol(
    "TECNICO_TI",
    "TECNICO_REDES",
    "TECNICO_SISTEMAS",
    "TECNICO_ELECTRICISTA",
    "TECNICO_PLOMERO",
    "TECNICO_MOVILIDAD",
  ),
  ctrl.misPasos,
);
// Catálogo de procesos activos para cambiar el proceso desde el detalle — antes de "/:id".
router.get(
  "/procesos",
  requireRolOPermiso("solicitudes.asignar",
    "ADMIN",
    "MESA_AYUDA",
    "RESPONSABLE_TI",
    "RESPONSABLE_SISTEMAS",
    "RESPONSABLE_REDES",
    "RESPONSABLE_MANTENIMIENTO",
    "RESPONSABLE_RECURSOS_MATERIALES",
  ),
  ctrl.procesos,
);
// Extensión registrada del solicitante (Mesa/Admin al crear por un empleado).
router.get("/solicitante/:rfc", requireRolOPermiso("solicitudes.crear_empleado", "MESA_AYUDA", "ADMIN"), ctrl.solicitante);
// Detalle por folio legible (TEC-SIS-0023) — debe ir antes de "/:id".
router.get("/folio/:folio", ctrl.obtenerPorFolio);
// Descarga de un adjunto (valida alcance sobre su solicitud) — antes de "/:id".
router.get("/adjuntos/:adjuntoId", ctrl.descargarAdjunto);
router.get("/:id", ctrl.obtener);
router.delete("/:id", requireRol("ADMIN", "MESA_AYUDA"), ctrl.eliminar);
// Adjuntos de la solicitud (capturas / documentos al crearla). Cualquier rol con
// acceso de lectura a la solicitud; el alcance se valida en el servicio.
router.post("/:id/adjuntos", subirAdjuntos, ctrl.adjuntar);

router.patch(
  "/:id/asignar",
  requireRolOPermiso("solicitudes.asignar",
    "ADMIN",
    "MESA_AYUDA",
    "RESPONSABLE_TI",
    "RESPONSABLE_SISTEMAS",
    "RESPONSABLE_REDES",
    "RESPONSABLE_MANTENIMIENTO",
    "RESPONSABLE_RECURSOS_MATERIALES",
  ),
  ctrl.asignar,
);
router.patch(
  "/:id/aceptar",
  requireRolOPermiso("solicitudes.asignar",
    "ADMIN",
    "MESA_AYUDA",
    "RESPONSABLE_TI",
    "RESPONSABLE_SISTEMAS",
    "RESPONSABLE_REDES",
    "RESPONSABLE_MANTENIMIENTO",
    "RESPONSABLE_RECURSOS_MATERIALES",
  ),
  ctrl.aceptar,
);
router.patch(
  "/:id/reasignar-area",
  requireRolOPermiso("solicitudes.asignar",
    "ADMIN",
    "MESA_AYUDA",
    "RESPONSABLE_TI",
    "RESPONSABLE_SISTEMAS",
    "RESPONSABLE_REDES",
    "RESPONSABLE_MANTENIMIENTO",
    "RESPONSABLE_RECURSOS_MATERIALES",
  ),
  ctrl.reasignarArea,
);
router.patch(
  "/:id/proceso",
  requireRolOPermiso("solicitudes.asignar",
    "ADMIN",
    "MESA_AYUDA",
    "RESPONSABLE_TI",
    "RESPONSABLE_SISTEMAS",
    "RESPONSABLE_REDES",
    "RESPONSABLE_MANTENIMIENTO",
    "RESPONSABLE_RECURSOS_MATERIALES",
  ),
  ctrl.cambiarProceso,
);
// Observadores (empleados que siguen la solicitud): solo Admin y Mesa de Ayuda.
router.post("/:id/observadores", requireRol("ADMIN", "MESA_AYUDA"), ctrl.agregarObservador);
router.delete("/:id/observadores/:rfc", requireRol("ADMIN", "MESA_AYUDA"), ctrl.quitarObservador);
// Reabrir una solicitud resuelta por error: solo Administrador.
router.patch("/:id/reabrir", requireRol("ADMIN"), ctrl.reabrir);
router.patch(
  "/:id/prioridad",
  requireRolOPermiso("solicitudes.asignar",
    "ADMIN",
    "MESA_AYUDA",
    "RESPONSABLE_TI",
    "RESPONSABLE_SISTEMAS",
    "RESPONSABLE_REDES",
    "RESPONSABLE_MANTENIMIENTO",
    "RESPONSABLE_RECURSOS_MATERIALES",
  ),
  ctrl.actualizarPrioridad,
);
router.patch(
  "/:id/estado",
  requireRolOPermiso("solicitudes.cancelar",
    "ADMIN",
    "MESA_AYUDA",
    "TECNICO_TI",
    "TECNICO_REDES",
    "TECNICO_SISTEMAS",
    "TECNICO_ELECTRICISTA",
    "TECNICO_PLOMERO",
    "TECNICO_MOVILIDAD",
    "RESPONSABLE_TI",
    "RESPONSABLE_SISTEMAS",
    "RESPONSABLE_REDES",
    "RESPONSABLE_MANTENIMIENTO",
    "RESPONSABLE_RECURSOS_MATERIALES",
    "GESTOR_RECURSOS_MATERIALES",
    "GESTOR_SALAS_JUNTA",
    "GESTOR_RECURSOS",
    "GESTOR_INVENTARIO",
    "EMPLEADO",
  ),
  ctrl.cambiarEstado,
);
// Comentar: cualquier rol autenticado (staff, empleado y honorarios). El alcance lo
// valida el servicio: solo se comenta en solicitudes que el usuario puede ver.
router.post("/:id/comentarios", subirAdjuntos, ctrl.comentar);
router.patch(
  "/:id/pasos/:pasoId/completar",
  requireRolOPermiso("pasos.completar_cualquiera",
    "TECNICO_TI",
    "TECNICO_REDES",
    "TECNICO_SISTEMAS",
    "TECNICO_ELECTRICISTA",
    "TECNICO_PLOMERO",
    "TECNICO_MOVILIDAD",
    // Admin también puede tener pasos asignados (los asigna Admin o Mesa de Ayuda).
    "ADMIN",
    // El responsable de área puede atender un paso él mismo.
    "RESPONSABLE_TI",
    "RESPONSABLE_SISTEMAS",
    "RESPONSABLE_REDES",
    "RESPONSABLE_MANTENIMIENTO",
    "RESPONSABLE_RECURSOS_MATERIALES",
  ),
  ctrl.completarPaso,
);
router.patch(
  "/:id/pasos/:pasoId/asignar",
  requireRolOPermiso("pasos.asignar",
    "ADMIN",
    "MESA_AYUDA",
    "RESPONSABLE_TI",
    "RESPONSABLE_SISTEMAS",
    "RESPONSABLE_REDES",
    "RESPONSABLE_MANTENIMIENTO",
    "RESPONSABLE_RECURSOS_MATERIALES",
  ),
  ctrl.asignarPaso,
);

export default router;
