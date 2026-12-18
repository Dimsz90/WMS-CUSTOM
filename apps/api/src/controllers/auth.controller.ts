import bcrypt from 'bcryptjs';
import { NextFunction, Request, Response } from 'express';
import { LoginInput } from '@wms/shared';
import { getBarrackShowPrice, getUserCustomerScope } from '../lib/barrack-settings';
import { signAuthToken } from '../lib/jwt';
import { prisma, runWithAuditUser } from '../lib/prisma';
import { AppError } from '../middlewares/error.middleware';
import { sendSuccess } from '../utils/response';
import { ensureBarrackPicRole } from './roles.controller';

// Dummy bcrypt hash used to equalize timing when username does not exist
const DUMMY_PASSWORD_HASH = '$2b$10$CwTycUXWue0Thq9StjUM0uJ8u1S9fW2mM2r5g5c5m5e5v5g5k5i5u';

export async function login(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await ensureBarrackPicRole();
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

    const passwordHashToCheck = user ? user.passwordHash : DUMMY_PASSWORD_HASH;
    const isPasswordValid = await bcrypt.compare(password, passwordHashToCheck);

    if (!user || !isPasswordValid) {
      throw new AppError(401, 'Username atau password salah.');
    }

    if (!user.isActive) {
      throw new AppError(401, 'Akun Anda sedang dinonaktifkan. Hubungi administrator.');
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
    const [customerScope, barrackShowPrice] = await Promise.all([
      getUserCustomerScope(user.id),
      getBarrackShowPrice(),
    ]);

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
        customerId: customerScope?.id ?? null,
        customer: customerScope,
        barrackShowPrice,
      },
    });
  } catch (error) {
    next(error);
  }
}

export function getMe(req: Request, res: Response): void {
  sendSuccess(res, req.user);
}
