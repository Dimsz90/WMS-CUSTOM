import { Response } from 'express';
import { ApiResponse, PaginationMeta } from '@wms/shared';

export function buildPaginationMeta(page: number, limit: number, total: number): PaginationMeta {
  return {
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
  };
}

export function sendSuccess<T>(
  res: Response,
  data: T,
  options?: {
    statusCode?: number;
    meta?: PaginationMeta;
    message?: string;
  },
): void {
  const payload: ApiResponse<T> = {
    success: true,
    data,
    ...(options?.meta ? { meta: options.meta } : {}),
    ...(options?.message ? { message: options.message } : {}),
  };
  res.status(options?.statusCode ?? 200).json(payload);
}
