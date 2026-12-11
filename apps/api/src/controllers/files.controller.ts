import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DocumentCategory, DocumentReferenceType } from '@prisma/client';
import { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { DocumentCategoryEnum, DocumentQuery, DocumentReferenceTypeEnum } from '@wms/shared';
import { prisma } from '../lib/prisma';
import { AppError } from '../middlewares/error.middleware';
import { sendSuccess } from '../utils/response';

export const STORAGE_ROOT = path.resolve(process.cwd(), 'storage', 'uploads');

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'text/csv',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.jpg', '.jpeg', '.png', '.webp', '.csv', '.xls', '.xlsx']);

const storage = multer.diskStorage({
  destination(_req, _file, cb) {
    const targetDir = path.join(STORAGE_ROOT, 'documents');
    fs.mkdirSync(targetDir, { recursive: true });
    cb(null, targetDir);
  },
  filename(_req, file, cb) {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeExt = ALLOWED_EXTENSIONS.has(ext) ? ext : '.bin';
    cb(null, `${crypto.randomUUID()}${safeExt}`);
  },
});

export const uploadDocumentMiddleware = multer({
  storage,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10 MB max
  },
  fileFilter(_req, file, cb) {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_MIME_TYPES.has(file.mimetype) || !ALLOWED_EXTENSIONS.has(ext)) {
      cb(new AppError(400, 'Format file tidak diizinkan. Gunakan PDF, JPG, PNG, WEBP, CSV, atau Excel.'));
      return;
    }
    cb(null, true);
  },
});

export async function listDocuments(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { referenceType, referenceId } = req.query as unknown as DocumentQuery;
    const docs = await prisma.documentAttachment.findMany({
      where: { referenceType, referenceId },
      select: {
        id: true,
        referenceType: true,
        referenceId: true,
        docCategory: true,
        originalName: true,
        mimeType: true,
        fileSize: true,
        createdAt: true,
        uploader: { select: { id: true, username: true, fullName: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    sendSuccess(res, docs);
  } catch (error) {
    next(error);
  }
}

export async function uploadDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.file) {
      throw new AppError(400, 'File wajib diunggah.');
    }

    const parsedRefType = DocumentReferenceTypeEnum.safeParse(req.body.referenceType);
    const parsedCategory = DocumentCategoryEnum.safeParse(req.body.docCategory);
    const referenceId = typeof req.body.referenceId === 'string' ? req.body.referenceId.trim() : '';

    if (!parsedRefType.success || !parsedCategory.success || !referenceId) {
      fs.unlink(req.file.path, () => {});
      throw new AppError(400, 'referenceType, referenceId, dan docCategory wajib valid.');
    }

    const relativePath = path.relative(STORAGE_ROOT, req.file.path).replace(/\\/g, '/');

    const created = await prisma.documentAttachment.create({
      data: {
        referenceType: parsedRefType.data as DocumentReferenceType,
        referenceId,
        docCategory: parsedCategory.data as DocumentCategory,
        originalName: req.file.originalname,
        mimeType: req.file.mimetype,
        fileSize: req.file.size,
        filePath: relativePath,
        uploadedBy: req.user!.id,
      },
      select: {
        id: true,
        referenceType: true,
        referenceId: true,
        docCategory: true,
        originalName: true,
        mimeType: true,
        fileSize: true,
        createdAt: true,
        uploader: { select: { id: true, username: true, fullName: true } },
      },
    });

    sendSuccess(res, created, { statusCode: 201, message: 'Dokumen berhasil diunggah.' });
  } catch (error) {
    next(error);
  }
}

export async function downloadDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const doc = await prisma.documentAttachment.findUnique({ where: { id } });

    if (!doc) {
      throw new AppError(404, 'Dokumen tidak ditemukan.');
    }

    // Prevent path traversal: ensure resolved path stays strictly inside STORAGE_ROOT
    const cleanedRelative = doc.filePath.replace(/^storage[\\/]uploads[\\/]/i, '');
    const resolvedPath = path.resolve(STORAGE_ROOT, cleanedRelative);
    if (!resolvedPath.startsWith(STORAGE_ROOT + path.sep)) {
      throw new AppError(403, 'Akses path file tidak diizinkan.');
    }

    if (!fs.existsSync(resolvedPath)) {
      throw new AppError(404, 'File fisik tidak ditemukan di penyimpanan server.');
    }

    res.setHeader('Content-Type', doc.mimeType);
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${encodeURIComponent(doc.originalName)}"`,
    );
    fs.createReadStream(resolvedPath).pipe(res);
  } catch (error) {
    next(error);
  }
}
