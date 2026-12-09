import type { Response, NextFunction } from "express";
import { verifyToken } from "../config/jwt.js";
import { verificarSesion } from "../services/sesiones.service.js";
import type { AuthRequest } from "../types/index.js";
import { prisma } from "../config/database.js";

export const authMiddleware = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer ")) {
      res.status(401).json({ error: "Token requerido" });
      return;
    }
    const token = header.replace("Bearer ", "");
    const payload = verifyToken(token);

    // Si el token incluye jti, verificar que la sesión siga activa
    if (payload.jti) {
      const activa = await verificarSesion(payload.jti);
      if (!activa) {
        res.status(401).json({ error: "Sesión cerrada. Por favor inicia sesión de nuevo." });
        return;
      }
    }

    // Staff: permisos extra desde DB (cambian sin volver a iniciar sesión) y bloqueo
    // inmediato si el usuario fue desactivado.
    // Rol y área también se toman de DB: si el admin le baja el rol, aplica al momento.
    if (payload.rol !== "EMPLEADO") {
      const usuario = await prisma.usuario.findUnique({
        where: { id: payload.id },
        select: { activo: true, permisos: true, rol: true, areaSoporteId: true },
      });
      if (!usuario?.activo) {
        res.status(401).json({ error: "Usuario inactivo. Por favor inicia sesión de nuevo." });
        return;
      }
      payload.rol = usuario.rol as typeof payload.rol;
      payload.areaSoporteId = usuario.areaSoporteId ?? undefined;
      payload.permisos = Array.isArray(usuario.permisos)
        ? (usuario.permisos as unknown[]).filter((p): p is string => typeof p === "string")
        : [];
    } else {
      // El empleado/honorario nunca tiene permisos de staff
      payload.permisos = [];
    }

    req.user = payload;
    next();
  } catch {
    res.status(401).json({ error: "Token inválido o expirado" });
  }
};
