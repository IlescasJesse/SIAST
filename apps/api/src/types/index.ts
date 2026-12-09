import type { Request } from "express";
import type { Rol } from "@stf/shared";

export interface JwtPayload {
  id: number;
  rol: Rol;
  usuario?: string; // staff
  rfc?: string; // empleado
  nombre: string;
  areaSoporteId?: number; // solo RESPONSABLE_* — incluido en JWT para scoping seguro sin DB lookup
  jti?: string; // ID único de sesión (UUID)
  /** Permisos extra del usuario staff (columna usuarios.permisos), cargados de DB en cada
   *  petición por authMiddleware — no van en el JWT para que un cambio aplique al momento. */
  permisos?: string[];
  iat?: number;
  exp?: number;
}

export interface AuthRequest extends Request {
  user?: JwtPayload;
}
