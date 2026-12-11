import bcrypt from 'bcryptjs';
import { NextFunction, Request, Response } from 'express';
import { LoginInput } from '@wms/shared';
import { signAuthToken } from '../lib/jwt';
import { prisma, runWithAuditUser } from '../lib/prisma';
import { AppError } from '../middlewares/error.middleware';
import { sendSuccess } from '../utils/response';

export async function login(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { username, password } = req.body as LoginInput;

    const user = await prisma.user.findFirst({
      where: {
        OR: [{ username }, { email: username }],
      },
      include: {
        role: {
          include: {
            rolePermissions: {
              include: {
                permission: {
                  select: { code: true },
                },
              },
            },
          },
        },
      },
    });

    if (!user) {
      throw new AppError(401, 'Username atau password salah.');
    }

    if (!user.isActive) {
      throw new AppError(401, 'Akun Anda sedang dinonaktifkan. Hubungi administrator.');
    }

    const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
    if (!isPasswordValid) {
      throw new AppError(401, 'Username atau password salah.');
    }

    await runWithAuditUser(user.id, () =>
      prisma.user.update({
        where: { id: user.id },
        data: { lastLoginAt: new Date() },
      }),
    );

    const token = signAuthToken({
      sub: user.id,
      username: user.username,
      roleCode: user.role.code,
    });

    const permissions = user.role.rolePermissions.map((rp) => rp.permission.code);

    sendSuccess(res, {
      token,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        fullName: user.fullName,
        isActive: user.isActive,
        role: {
          id: user.role.id,
          code: user.role.code,
          name: user.role.name,
        },
        permissions,
      },
    });
  } catch (error) {
    next(error);
  }
}

export function getMe(req: Request, res: Response): void {
  sendSuccess(res, req.user);
}
