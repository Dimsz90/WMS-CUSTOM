import { z } from 'zod';

export const LoginSchema = z.object({
  username: z.string().trim().min(1, 'Username atau email wajib diisi'),
  password: z.string().min(1, 'Password wajib diisi'),
});

export type LoginInput = z.infer<typeof LoginSchema>;

export const AuthUserRoleSchema = z.object({
  id: z.string().uuid(),
  code: z.string(),
  name: z.string(),
});

export type AuthUserRole = z.infer<typeof AuthUserRoleSchema>;

export const AuthUserSchema = z.object({
  id: z.string().uuid(),
  username: z.string(),
  email: z.string().email(),
  fullName: z.string(),
  isActive: z.boolean(),
  role: AuthUserRoleSchema,
  permissions: z.array(z.string()),
  customerId: z.string().uuid().nullable().optional(),
  customer: z
    .object({
      id: z.string().uuid(),
      code: z.string(),
      name: z.string(),
    })
    .nullable()
    .optional(),
  barrackShowPrice: z.boolean().optional(),
});

export type AuthUser = z.infer<typeof AuthUserSchema>;

export const LoginResponseSchema = z.object({
  token: z.string(),
  user: AuthUserSchema,
});

export type LoginResponse = z.infer<typeof LoginResponseSchema>;
