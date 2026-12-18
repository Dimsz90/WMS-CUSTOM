import { NextFunction, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import {
  AssignRolePermissionsInput,
  CreateRoleInput,
  PaginationQuery,
  UpdateRoleInput,
} from '@wms/shared';
import { prisma } from '../lib/prisma';
import { AppError } from '../middlewares/error.middleware';
import { buildPaginationMeta, sendSuccess } from '../utils/response';

let barrackRoleEnsured = false;

export async function ensureBarrackPicRole(): Promise<void> {
  if (barrackRoleEnsured) return;
  try {
    const existing = await prisma.role.findUnique({ where: { code: 'BARRACK_PIC' } });
    if (!existing) {
      const created = await prisma.role.create({
        data: {
          code: 'BARRACK_PIC',
          name: 'PIC Lokasi / Site',
          description: 'Mengajukan Work Order dan memantau progres unit khusus untuk lokasi/site terkait.',
          isSystem: true,
        },
      });
      const perms = await prisma.permission.findMany({
        where: {
          code: { in: ['auth:read', 'auth:update', 'master.item:read', 'workshop:read', 'workshop:create'] },
        },
        select: { id: true },
      });
      if (perms.length > 0) {
        await prisma.rolePermission.createMany({
          data: perms.map((p) => ({ roleId: created.id, permissionId: p.id })),
          skipDuplicates: true,
        });
      }
    } else if (existing.name.toLowerCase().includes('barak')) {
      await prisma.role.update({
        where: { id: existing.id },
        data: {
          name: 'PIC Lokasi / Site',
          description: 'Mengajukan Work Order dan memantau progres unit khusus untuk lokasi/site terkait.',
        },
      });
    }
    barrackRoleEnsured = true;
  } catch {
    // Non-blocking fallback
  }
}

export async function listRoles(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await ensureBarrackPicRole();
    const { page, limit, search, sortBy, sortOrder } = req.query as unknown as PaginationQuery;
    const skip = (page - 1) * limit;

    const where: Prisma.RoleWhereInput = search
      ? {
          OR: [{ code: { contains: search } }, { name: { contains: search } }],
        }
      : {};

    const allowedSortFields = new Set(['code', 'name', 'createdAt']);
    const orderField = sortBy && allowedSortFields.has(sortBy) ? sortBy : 'code';

    const [roles, total] = await Promise.all([
      prisma.role.findMany({
        where,
        include: {
          _count: { select: { users: true, rolePermissions: true } },
          rolePermissions: {
            include: {
              permission: true,
            },
          },
        },
        skip,
        take: limit,
        orderBy: { [orderField]: sortOrder },
      }),
      prisma.role.count({ where }),
    ]);

    sendSuccess(res, roles, { meta: buildPaginationMeta(page, limit, total) });
  } catch (error) {
    next(error);
  }
}

export async function getRoleById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const role = await prisma.role.findUnique({
      where: { id },
      include: {
        rolePermissions: {
          include: {
            permission: true,
          },
        },
      },
    });

    if (!role) {
      throw new AppError(404, 'Role tidak ditemukan.');
    }

    sendSuccess(res, role);
  } catch (error) {
    next(error);
  }
}

export async function createRole(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = req.body as CreateRoleInput;

    const role = await prisma.$transaction(async (tx) => {
      const created = await tx.role.create({
        data: {
          code: body.code,
          name: body.name,
          description: body.description ?? null,
          isSystem: false,
        },
      });

      if (body.permissionIds && body.permissionIds.length > 0) {
        await tx.rolePermission.createMany({
          data: body.permissionIds.map((permissionId) => ({
            roleId: created.id,
            permissionId,
          })),
        });
      }

      return tx.role.findUniqueOrThrow({
        where: { id: created.id },
        include: {
          rolePermissions: {
            include: { permission: true },
          },
        },
      });
    });

    sendSuccess(res, role, { statusCode: 201, message: 'Role berhasil dibuat.' });
  } catch (error) {
    next(error);
  }
}

export async function updateRole(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const body = req.body as UpdateRoleInput;

    const role = await prisma.role.update({
      where: { id },
      data: {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
      },
      include: {
        rolePermissions: {
          include: { permission: true },
        },
      },
    });

    sendSuccess(res, role, { message: 'Role berhasil diperbarui.' });
  } catch (error) {
    next(error);
  }
}

export async function assignRolePermissions(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const { permissionIds } = req.body as AssignRolePermissionsInput;

    const existingRole = await prisma.role.findUnique({ where: { id } });
    if (!existingRole) {
      throw new AppError(404, 'Role tidak ditemukan.');
    }

    const updatedRole = await prisma.$transaction(async (tx) => {
      await tx.rolePermission.deleteMany({ where: { roleId: id } });

      if (permissionIds.length > 0) {
        await tx.rolePermission.createMany({
          data: permissionIds.map((permissionId) => ({
            roleId: id,
            permissionId,
          })),
        });
      }

      return tx.role.findUniqueOrThrow({
        where: { id },
        include: {
          rolePermissions: {
            include: { permission: true },
          },
        },
      });
    });

    sendSuccess(res, updatedRole, { message: 'Permissions role berhasil diperbarui.' });
  } catch (error) {
    next(error);
  }
}

export async function deleteRole(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const role = await prisma.role.findUnique({
      where: { id },
      include: { _count: { select: { users: true } } },
    });

    if (!role) {
      throw new AppError(404, 'Role tidak ditemukan.');
    }

    if (role.isSystem) {
      throw new AppError(400, 'Role bawaan sistem tidak dapat dihapus.');
    }

    if (role._count.users > 0) {
      throw new AppError(409, 'Role masih digunakan oleh user aktif.');
    }

    await prisma.role.delete({ where: { id } });
    sendSuccess(res, null, { message: 'Role berhasil dihapus.' });
  } catch (error) {
    next(error);
  }
}

export async function listPermissions(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const permissions = await prisma.permission.findMany({
      orderBy: [{ module: 'asc' }, { action: 'asc' }],
    });

    sendSuccess(res, permissions);
  } catch (error) {
    next(error);
  }
}
