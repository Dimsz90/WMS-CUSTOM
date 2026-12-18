import { NextFunction, Request, Response } from 'express';
import { getBarrackShowPrice, getUserCustomerScope } from '../lib/barrack-settings';
import { verifyAuthToken } from '../lib/jwt';
import { prisma, runWithAuditUser } from '../lib/prisma';
import { ensureBarrackPicRole } from '../controllers/roles.controller';

export async function authenticate(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      success: false,
      message: 'Token autentikasi tidak ditemukan.',
    });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({
      success: false,
      message: 'Token autentikasi tidak valid.',
    });
    return;
  }

  try {
    const payload = verifyAuthToken(token);
    await ensureBarrackPicRole();

    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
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

    if (!user || !user.isActive) {
      res.status(401).json({
        success: false,
        message: 'Akun tidak ditemukan atau sudah dinonaktifkan.',
      });
      return;
    }

    const permissions = user.role.rolePermissions.map((rp) => rp.permission.code);
    const [customerScope, barrackShowPrice] = await Promise.all([
      getUserCustomerScope(user.id),
      getBarrackShowPrice(),
    ]);

    req.user = {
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
    };

    void runWithAuditUser(
      user.id,
      () =>
        new Promise<void>((resolve) => {
          res.once('finish', resolve);
          res.once('close', resolve);
          next();
        }),
    );
  } catch {
    res.status(401).json({
      success: false,
      message: 'Token autentikasi tidak valid atau sudah kedaluwarsa.',
    });
  }
}
