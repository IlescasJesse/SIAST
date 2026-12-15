import type { NextFunction, Response } from "express";
import type { AuthRequest } from "../types/index.js";
import * as service from "../services/notificaciones.service.js";

export const listar = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const filas = await service.listarNotificaciones(req.user!);
    res.json({
      notificaciones: filas.map((n) => ({
        id: n.id,
        tipo: n.tipo,
        titulo: n.titulo,
        mensaje: n.mensaje,
        leida: n.leida,
        createdAt: n.createdAt,
        ticketId: n.ticketId,
        folio: n.ticket?.folio ?? null,
        asunto: n.ticket?.asunto ?? "",
        area: n.ticket?.area?.label ?? null,
        solicitante: n.ticket?.empleado?.nombreCompleto ?? null,
      })),
    });
  } catch (err) {
    next(err);
  }
};

export const marcarLeida = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: "Id inválido" });
      return;
    }
    const ok = await service.marcarNotificacionLeida(req.user!, id);
    if (!ok) {
      res.status(404).json({ error: "Notificación no encontrada" });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
};

export const marcarTodasLeidas = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const r = await service.marcarTodasNotificacionesLeidas(req.user!);
    res.json({ ok: true, actualizadas: r.count });
  } catch (err) {
    next(err);
  }
};
