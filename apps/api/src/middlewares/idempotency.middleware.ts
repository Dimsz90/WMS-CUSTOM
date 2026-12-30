import { NextFunction, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';

const IDEMPOTENT_METHODS = new Set(['POST', 'PUT', 'PATCH']);
const TTL_MS = 24 * 60 * 60 * 1000;

/**
 * Idempotency-Key middleware for offline handheld sync replay safety (#7).
 * Only activates when the client sends an `Idempotency-Key` header on POST/PUT/PATCH.
 */
export async function idempotencyMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  if (!IDEMPOTENT_METHODS.has(req.method.toUpperCase())) {
    next();
    return;
  }

  const rawKey = req.header('Idempotency-Key') || req.header('idempotency-key');
  const key = rawKey?.trim();
  if (!key || key.length > 120 || !req.user?.id) {
    next();
    return;
  }

  try {
    const existing = await prisma.idempotencyKey.findUnique({
      where: { key },
    });

    if (existing && existing.userId === req.user.id) {
      if (existing.expiresAt > new Date()) {
        res.setHeader('X-Idempotent-Replay', 'true');
        res.status(existing.statusCode).json(existing.responseBody);
        return;
      }
      await prisma.idempotencyKey.delete({ where: { id: existing.id } }).catch(() => {});
    }

    const originalJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      const status = res.statusCode;
      if (status >= 200 && status < 300) {
        const serialized = JSON.parse(JSON.stringify(body ?? {})) as Prisma.InputJsonValue;
        void prisma.idempotencyKey
          .upsert({
            where: { key },
            create: {
              key,
              userId: req.user!.id,
              method: req.method.toUpperCase(),
              path: req.originalUrl.slice(0, 255),
              statusCode: status,
              responseBody: serialized,
              expiresAt: new Date(Date.now() + TTL_MS),
            },
            update: {
              statusCode: status,
              responseBody: serialized,
              expiresAt: new Date(Date.now() + TTL_MS),
            },
          })
          .catch(() => {
            // Do not fail the response if idempotency log write races
          });
      }
      return originalJson(body);
    }) as typeof res.json;

    next();
  } catch (error) {
    next(error);
  }
}
