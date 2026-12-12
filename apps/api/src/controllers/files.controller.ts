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

function verifyMagicBytes(filePath: string, ext: string): boolean {
  try {
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(12);
    const bytesRead = fs.readSync(fd, buf, 0, 12, 0);
    fs.closeSync(fd);
    if (bytesRead < 4) return ext === '.csv';

    if (ext === '.pdf') {
      return buf.subarray(0, 4).toString('ascii') === '%PDF';
    }
    if (ext === '.jpg' || ext === '.jpeg') {
      return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    }
    if (ext === '.png') {
      return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    }
    if (ext === '.webp') {
      return (
        buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buf.subarray(8, 12).toString('ascii') === 'WEBP'
      );
    }
    if (ext === '.xlsx') {
      return buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;
    }
    if (ext === '.xls') {
      return buf[0] === 0xd0 && buf[1] === 0xcf && buf[2] === 0x11 && buf[3] === 0xe0;
    }
    if (ext === '.csv') {
      // Reject binary files disguised as CSV (check for NUL bytes)
      return !buf.subarray(0, bytesRead).includes(0x00);
    }
    return false;
  } catch {
    return false;
  }
}

export async function uploadDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.file) {
      throw new AppError(400, 'File wajib diunggah.');
    }

    const ext = path.extname(req.file.originalname).toLowerCase();
    if (!verifyMagicBytes(req.file.path, ext)) {
      fs.unlink(req.file.path, () => {});
      throw new AppError(400, 'Isi file tidak sesuai dengan format ekstensi yang diizinkan.');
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
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${encodeURIComponent(doc.originalName)}"`,
    );
    fs.createReadStream(resolvedPath).pipe(res);
  } catch (error) {
    next(error);
  }
}
