import { Prisma } from '@prisma/client';
import { NextFunction, Request, Response } from 'express';
import { prisma } from '../lib/prisma';

/**
 * Evaluates active approval_matrices rules for a given moduleName and transaction amount.
 */
export function requireApprovalMatrix(
  moduleName: string,
  resolveAmount: (req: Request) => number | Promise<number> = () => 0,
) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const user = req.user;
      if (!user) {
        res.status(401).json({
          success: false,
          message: 'Autentikasi diperlukan.',
        });
        return;
      }

      if (user.role.code === 'SUPER_ADMIN') {
        next();
        return;
      }

      const rawAmount = await resolveAmount(req);
      const amount = Number.isFinite(rawAmount) && rawAmount >= 0 ? rawAmount : 0;
      const amountDecimal = new Prisma.Decimal(amount);

      const matchingRules = await prisma.approvalMatrix.findMany({
        where: {
          moduleName,
          isActive: true,
          minAmount: { lte: amountDecimal },
          OR: [{ maxAmount: null }, { maxAmount: { gte: amountDecimal } }],
        },
        include: {
          requiredRole: {
            select: { id: true, code: true, name: true },
          },
        },
      });

      if (matchingRules.length === 0) {
        res.status(403).json({
          success: false,
          message: `Akses ditolak: aturan approval matrix aktif untuk '${moduleName}' belum tersedia.`,
        });
        return;
      }

      const isAuthorized = matchingRules.some((rule) => rule.requiredRoleId === user.role.id);
      if (!isAuthorized) {
        const requiredRoleNames = matchingRules.map((rule) => rule.requiredRole.name).join(' / ');
        res.status(403).json({
          success: false,
          message: `Akses ditolak: aksi '${moduleName}' membutuhkan persetujuan role ${requiredRoleNames}.`,
        });
        return;
      }

      next();
    } catch (error) {
      next(error);
    }
  };
}
