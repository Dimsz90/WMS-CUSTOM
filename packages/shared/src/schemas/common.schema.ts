import { z } from 'zod';

export const PaginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().optional(),
  sortBy: z.string().trim().optional(),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export type PaginationQuery = z.infer<typeof PaginationQuerySchema>;

export const PaginationMetaSchema = z.object({
  page: z.number().int().min(1),
  limit: z.number().int().min(1),
  total: z.number().int().min(0),
  totalPages: z.number().int().min(0),
});

export type PaginationMeta = z.infer<typeof PaginationMetaSchema>;

export const ValidationErrorSchema = z.object({
  field: z.string(),
  message: z.string(),
});

export type ValidationErrorItem = z.infer<typeof ValidationErrorSchema>;

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  meta?: PaginationMeta;
  message?: string;
  errors?: ValidationErrorItem[];
}

export const UuidParamSchema = z.object({
  id: z.string().uuid('ID harus berupa UUID yang valid'),
});

export type UuidParam = z.infer<typeof UuidParamSchema>;
