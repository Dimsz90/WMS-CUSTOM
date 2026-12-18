import { z } from 'zod';

// ============================================================================
// USERS
// ============================================================================

export const CreateUserSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'Username minimal 3 karakter')
    .max(50, 'Username maksimal 50 karakter')
    .regex(/^[a-zA-Z0-9_.-]+$/, 'Username hanya boleh huruf, angka, titik, underscore, atau strip'),
  email: z.string().trim().email('Format email tidak valid').max(150),
  password: z.string().min(6, 'Password minimal 6 karakter').max(100),
  fullName: z.string().trim().min(1, 'Nama lengkap wajib diisi').max(150),
  roleId: z.string().uuid('Role ID harus berupa UUID yang valid'),
  customerId: z.string().uuid('Lokasi / Customer ID harus berupa UUID yang valid').optional().nullable(),
  isActive: z.boolean().optional().default(true),
});

export type CreateUserInput = z.infer<typeof CreateUserSchema>;

export const UpdateUserSchema = z.object({
  email: z.string().trim().email('Format email tidak valid').max(150).optional(),
  password: z.string().min(6, 'Password minimal 6 karakter').max(100).optional(),
  fullName: z.string().trim().min(1, 'Nama lengkap wajib diisi').max(150).optional(),
  roleId: z.string().uuid('Role ID harus berupa UUID yang valid').optional(),
  customerId: z.string().uuid('Lokasi / Customer ID harus berupa UUID yang valid').optional().nullable(),
  isActive: z.boolean().optional(),
});

export type UpdateUserInput = z.infer<typeof UpdateUserSchema>;

// ============================================================================
// ROLES & PERMISSIONS
// ============================================================================

export const CreateRoleSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, 'Kode role minimal 2 karakter')
    .max(50)
    .regex(/^[A-Z0-9_]+$/, 'Kode role harus huruf kapital, angka, atau underscore'),
  name: z.string().trim().min(1, 'Nama role wajib diisi').max(100),
  description: z.string().trim().optional().nullable(),
  permissionIds: z.array(z.string().uuid()).optional(),
});

export type CreateRoleInput = z.infer<typeof CreateRoleSchema>;

export const UpdateRoleSchema = z.object({
  name: z.string().trim().min(1, 'Nama role wajib diisi').max(100).optional(),
  description: z.string().trim().optional().nullable(),
});

export type UpdateRoleInput = z.infer<typeof UpdateRoleSchema>;

export const AssignRolePermissionsSchema = z.object({
  permissionIds: z.array(z.string().uuid('Permission ID harus berupa UUID yang valid')),
});

export type AssignRolePermissionsInput = z.infer<typeof AssignRolePermissionsSchema>;

// ============================================================================
// APPROVAL MATRICES
// ============================================================================

export const CreateApprovalMatrixSchema = z.object({
  moduleName: z.string().trim().min(1, 'Nama modul wajib diisi').max(60),
  minAmount: z.coerce.number().min(0, 'Nominal minimum tidak boleh negatif'),
  maxAmount: z.coerce.number().min(0, 'Nominal maksimum tidak boleh negatif').optional().nullable(),
  requiredRoleId: z.string().uuid('Required Role ID harus berupa UUID yang valid'),
  isActive: z.boolean().optional().default(true),
});

export type CreateApprovalMatrixInput = z.infer<typeof CreateApprovalMatrixSchema>;

export const UpdateApprovalMatrixSchema = CreateApprovalMatrixSchema.partial();

export type UpdateApprovalMatrixInput = z.infer<typeof UpdateApprovalMatrixSchema>;
