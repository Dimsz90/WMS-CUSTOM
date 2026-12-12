import { Prisma } from '@prisma/client';
import { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { InventoryError, InventoryErrorCode } from '../services/inventory.service';

export class AppError extends Error {
  public readonly statusCode: number;

  constructor(statusCode: number, message: string) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
  }
}

const INVENTORY_STATUS_MAP: Record<InventoryErrorCode, number> = {
  ITEM_NOT_FOUND: 404,
  BIN_NOT_FOUND: 404,
  ITEM_UNIT_NOT_FOUND: 404,
  INSUFFICIENT_STOCK: 409,
  INSUFFICIENT_RESERVED_STOCK: 409,
  BIN_FROZEN: 409,
  BIN_QUARANTINE: 409,
  ITEM_INACTIVE: 400,
  SERVICE_ITEM_NOT_STOCKABLE: 400,
  BIN_INACTIVE: 400,
  INVALID_TRACKING_PAYLOAD: 400,
  INVALID_QTY: 400,
  SAME_BIN_TRANSFER: 400,
};

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof ZodError) {
    res.status(400).json({
      success: false,
      message: 'Validasi data gagal.',
      errors: err.issues.map((issue) => ({
        field: issue.path.join('.') || 'root',
        message: issue.message,
      })),
    });
    return;
  }

  if (err instanceof InventoryError) {
    const statusCode = INVENTORY_STATUS_MAP[err.code] ?? 400;
    res.status(statusCode).json({
      success: false,
      message: err.message,
    });
    return;
  }

  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      message: err.message,
    });
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      res.status(409).json({
        success: false,
        message: 'Data sudah terdaftar (konflik nilai unik).',
      });
      return;
    }

    if (err.code === 'P2025') {
      res.status(404).json({
        success: false,
        message: 'Data tidak ditemukan.',
      });
      return;
    }

    if (err.code === 'P2003') {
      res.status(400).json({
        success: false,
        message: 'Referensi relasi data tidak valid.',
      });
      return;
    }
  }

  console.error('[API 500]', err);

  const message =
    err instanceof Error && process.env.NODE_ENV !== 'production'
      ? err.message
      : 'Terjadi kesalahan internal pada server.';

  res.status(500).json({
    success: false,
    message,
  });
}
