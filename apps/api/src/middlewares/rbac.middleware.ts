import { NextFunction, Request, Response } from 'express';

export function requirePermission(permissionCode: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const user = req.user;
    if (!user) {
      res.status(401).json({
        success: false,
        message: 'Autentikasi diperlukan.',
      });
      return;
    }

    const isSuperAdmin = user.role.code === 'SUPER_ADMIN';
    const hasPermission = user.permissions.includes(permissionCode);

    if (!isSuperAdmin && !hasPermission) {
      res.status(403).json({
        success: false,
        message: `Akses ditolak: membutuhkan izin '${permissionCode}'.`,
      });
      return;
    }

    next();
  };
}
