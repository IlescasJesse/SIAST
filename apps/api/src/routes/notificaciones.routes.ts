import { Router } from "express";
import { authMiddleware } from "../middleware/auth.middleware.js";
import * as ctrl from "../controllers/notificaciones.controller.js";

const router = Router();

router.use(authMiddleware);
router.get("/", ctrl.listar);
// "/leidas" va antes de "/:id/leida" para que no se confunda con un id
router.patch("/leidas", ctrl.marcarTodasLeidas);
router.patch("/:id/leida", ctrl.marcarLeida);

export default router;
