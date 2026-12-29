import type { Request, Response, NextFunction } from "express";
import { prisma } from "../config/database.js";
import { LABEL_PISO } from "@stf/shared";
import type { PisoEdificio } from "@stf/shared";

const RFC_REGEX = /^[A-ZÑ&]{3,4}\d{6}[A-Z\d]{3}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const ubicacion = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rfc = (req.query.rfc as string)?.toUpperCase();
    if (!rfc) {
      res.status(400).json({ error: "RFC requerido" });
      return;
    }

    const empleado = await prisma.empleado.findFirst({
      where: { rfc, activo: true },
      include: { area: true },
    });

    if (!empleado) {
      res.status(404).json({ error: "Empleado no encontrado" });
      return;
    }

    res.json({
      rfc: empleado.rfc,
      nombre: empleado.nombreCompleto,
      area: empleado.area.label,
      areaId: empleado.areaId,
      floor: empleado.area.floor,
      floorLabel: LABEL_PISO[empleado.piso as PisoEdificio],
    });
  } catch (err) {
    next(err);
  }
};

// ── Honorarios (invitados) — feedback staff P4-12 ──────────────────────────────
// Personal por honorarios que NO está en el SIRH. Un ADMIN o Mesa de Ayuda lo
// registra manualmente; luego se autentica por RFC e interactúa igual que un
// EMPLEADO (máx. MAX_TICKETS_ACTIVOS_EMPLEADO de @stf/shared, ve su historial propio). Necesita teléfono o
// correo para poder recibir el OTP de acceso.

export const listarHonorarios = async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const empleados = await prisma.empleado.findMany({
      where: { esHonorarios: true },
      include: { area: true },
      orderBy: { nombreCompleto: "asc" },
    });
    res.json(
      empleados.map((e) => ({
        id: e.id,
        rfc: e.rfc,
        nombre: e.nombre,
        apellidos: e.apellidos,
        nombreCompleto: e.nombreCompleto,
        telefono: e.telefono,
        correoInstitucional: e.correoInstitucional,
        emailPersonal: e.emailPersonal,
        extension: e.extension,
        observaciones: e.observaciones,
        area: e.area.label,
        areaId: e.areaId,
        activo: e.activo,
        perfilCompleto: e.perfilCompleto,
        limiteTicketsActivos: e.limiteTicketsActivos,
      })),
    );
  } catch (err) {
    next(err);
  }
};

export const crearHonorarios = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const {
      rfc,
      nombre,
      apellidos,
      telefono,
      emailPersonal,
      areaId,
      puesto,
      extension,
      observaciones,
    } = req.body as {
      rfc?: string;
      nombre?: string;
      apellidos?: string;
      telefono?: string;
      emailPersonal?: string;
      areaId?: string;
      puesto?: string;
      extension?: string;
      observaciones?: string;
    };

    const rfcUp = rfc?.trim().toUpperCase() ?? "";
    if (!RFC_REGEX.test(rfcUp)) {
      res.status(400).json({ error: "Formato de RFC inválido" });
      return;
    }
    if (!nombre?.trim() || !apellidos?.trim()) {
      res.status(400).json({ error: "Nombre y apellidos son obligatorios" });
      return;
    }
    const tel = telefono?.trim() || null;
    const email = emailPersonal?.trim().toLowerCase() || null;
    // Sin teléfono ni correo no hay canal para el OTP de acceso.
    if (!tel && !email) {
      res.status(400).json({ error: "Captura un teléfono o un correo para el acceso por OTP" });
      return;
    }
    if (tel && !/^\d{10}$/.test(tel)) {
      res.status(400).json({ error: "El teléfono debe tener 10 dígitos" });
      return;
    }
    if (email && !EMAIL_REGEX.test(email)) {
      res.status(400).json({ error: "Correo inválido" });
      return;
    }
    if (!areaId?.trim()) {
      res.status(400).json({ error: "Selecciona una ubicación (área)" });
      return;
    }
    const ext = extension?.trim() || null;
    if (ext && !/^\d{1,10}$/.test(ext)) {
      res.status(400).json({ error: "La extensión debe tener solo dígitos (máx. 10)" });
      return;
    }
    const obs = observaciones?.trim() || null;
    if (obs && obs.length > 500) {
      res.status(400).json({ error: "Las observaciones no pueden pasar de 500 caracteres" });
      return;
    }

    const yaExiste = await prisma.empleado.findUnique({ where: { rfc: rfcUp } });
    if (yaExiste) {
      res.status(409).json({ error: "Ya existe un empleado con ese RFC" });
      return;
    }

    const area = await prisma.areaEdificio.findUnique({ where: { id: areaId } });
    if (!area) {
      res.status(400).json({ error: "Ubicación inválida" });
      return;
    }

    const nom = nombre.trim();
    const ape = apellidos.trim();
    const empleado = await prisma.empleado.create({
      data: {
        rfc: rfcUp,
        nombre: nom,
        apellidos: ape,
        nombreCompleto: `${nom} ${ape}`,
        telefono: tel,
        emailPersonal: email,
        puesto: puesto?.trim() || "Honorarios",
        extension: ext,
        observaciones: obs,
        areaId: area.id,
        piso: area.piso,
        esHonorarios: true,
        // Entra al flujo normal de primer acceso (confirma datos y ubicación).
        primerAcceso: true,
        perfilCompleto: false,
      },
      include: { area: true },
    });

    res.status(201).json({
      id: empleado.id,
      rfc: empleado.rfc,
      nombreCompleto: empleado.nombreCompleto,
      telefono: empleado.telefono,
      emailPersonal: empleado.emailPersonal,
      extension: empleado.extension,
      observaciones: empleado.observaciones,
      area: empleado.area.label,
      areaId: empleado.areaId,
      activo: empleado.activo,
      perfilCompleto: empleado.perfilCompleto,
    });
  } catch (err) {
    next(err);
  }
};

// Edición de un honorario (ADMIN / Mesa de Ayuda). Solo aplica a registros
// esHonorarios (los del SIRH los mantiene la sincronización). El RFC (su acceso) se
// puede corregir solo mientras no tenga solicitudes: para errores de captura.
export const actualizarHonorarios = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "Id inválido" });
      return;
    }
    const actual = await prisma.empleado.findFirst({ where: { id, esHonorarios: true } });
    if (!actual) {
      res.status(404).json({ error: "Honorario no encontrado" });
      return;
    }
    const b = req.body as {
      rfc?: string;
      nombre?: string;
      apellidos?: string;
      telefono?: string | null;
      emailPersonal?: string | null;
      extension?: string | null;
      observaciones?: string | null;
      areaId?: string;
      activo?: boolean;
    };

    const nom = (b.nombre ?? actual.nombre).trim();
    const ape = (b.apellidos ?? actual.apellidos).trim();
    if (!nom || !ape) {
      res.status(400).json({ error: "Nombre y apellidos son obligatorios" });
      return;
    }
    const tel = b.telefono === undefined ? actual.telefono : b.telefono?.trim() || null;
    const email =
      b.emailPersonal === undefined
        ? actual.emailPersonal
        : b.emailPersonal?.trim().toLowerCase() || null;
    if (!tel && !email && !actual.correoInstitucional) {
      res.status(400).json({ error: "Captura un teléfono o un correo para el acceso por OTP" });
      return;
    }
    if (tel && !/^\d{10}$/.test(tel)) {
      res.status(400).json({ error: "El teléfono debe tener 10 dígitos" });
      return;
    }
    if (email && !EMAIL_REGEX.test(email)) {
      res.status(400).json({ error: "Correo inválido" });
      return;
    }
    const ext = b.extension === undefined ? actual.extension : b.extension?.trim() || null;
    if (ext && !/^\d{1,10}$/.test(ext)) {
      res.status(400).json({ error: "La extensión debe tener solo dígitos (máx. 10)" });
      return;
    }
    const obs =
      b.observaciones === undefined ? actual.observaciones : b.observaciones?.trim() || null;
    if (obs && obs.length > 500) {
      res.status(400).json({ error: "Las observaciones no pueden pasar de 500 caracteres" });
      return;
    }
    // Corrección de RFC
    const rfcNuevo = b.rfc?.trim().toUpperCase() || actual.rfc;
    const cambiaRfc = rfcNuevo !== actual.rfc;
    if (cambiaRfc) {
      if (!RFC_REGEX.test(rfcNuevo)) {
        res.status(400).json({ error: "Formato de RFC inválido" });
        return;
      }
      const solicitudes = await prisma.ticket.count({ where: { empleadoRfc: actual.rfc } });
      if (solicitudes > 0) {
        res.status(409).json({
          error: "No se puede cambiar el RFC: ya tiene solicitudes registradas",
        });
        return;
      }
      const ocupado = await prisma.empleado.findUnique({ where: { rfc: rfcNuevo } });
      if (ocupado) {
        res.status(409).json({ error: "Ya existe un empleado con ese RFC" });
        return;
      }
    }

    let areaId = actual.areaId;
    let piso = actual.piso;
    if (b.areaId && b.areaId !== actual.areaId) {
      const area = await prisma.areaEdificio.findUnique({ where: { id: b.areaId } });
      if (!area) {
        res.status(400).json({ error: "Ubicación inválida" });
        return;
      }
      areaId = area.id;
      piso = area.piso;
    }

    const e = await prisma.$transaction(async (tx) => {
      const upd = await tx.empleado.update({
        where: { id },
        data: {
          rfc: rfcNuevo,
          nombre: nom,
          apellidos: ape,
          nombreCompleto: `${nom} ${ape}`,
          telefono: tel,
          emailPersonal: email,
          extension: ext,
          observaciones: obs,
          areaId,
          piso,
          ...(typeof b.activo === "boolean" ? { activo: b.activo } : {}),
        },
        include: { area: true },
      });
      if (cambiaRfc) {
        // Las tablas con llave foránea se actualizan solas (ON UPDATE CASCADE); estas
        // guardan el RFC sin llave. Las sesiones abiertas llevan el RFC viejo en el
        // token: se cierran para que vuelva a entrar con el correcto.
        const de = { empleadoRfc: actual.rfc };
        await tx.historialTicket.updateMany({ where: de, data: { empleadoRfc: rfcNuevo } });
        await tx.adjunto.updateMany({ where: de, data: { empleadoRfc: rfcNuevo } });
        await tx.otpToken.deleteMany({ where: { rfc: actual.rfc } });
        await tx.sesion.updateMany({ where: { empleadoRfc: rfcNuevo }, data: { activa: false } });
      }
      return upd;
    });

    res.json({
      id: e.id,
      rfc: e.rfc,
      nombre: e.nombre,
      apellidos: e.apellidos,
      nombreCompleto: e.nombreCompleto,
      telefono: e.telefono,
      correoInstitucional: e.correoInstitucional,
      emailPersonal: e.emailPersonal,
      extension: e.extension,
      observaciones: e.observaciones,
      area: e.area.label,
      areaId: e.areaId,
      activo: e.activo,
      perfilCompleto: e.perfilCompleto,
    });
  } catch (err) {
    next(err);
  }
};
