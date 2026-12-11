import { NextFunction, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import {
  CreateCustomerInput,
  CreateVendorInput,
  CustomerQuery,
  UpdateCustomerInput,
  UpdateVendorInput,
  VendorQuery,
} from '@wms/shared';
import { prisma } from '../lib/prisma';
import { AppError } from '../middlewares/error.middleware';
import { buildPaginationMeta, sendSuccess } from '../utils/response';

// ============================================================================
// VENDORS
// ============================================================================

export async function listVendors(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { page, limit, search, sortBy, sortOrder, isImport, isActive } =
      req.query as unknown as VendorQuery;
    const skip = (page - 1) * limit;

    const where: Prisma.VendorWhereInput = {
      ...(isImport !== undefined ? { isImport } : {}),
      ...(isActive !== undefined ? { isActive } : {}),
      ...(search
        ? {
            OR: [
              { code: { contains: search } },
              { name: { contains: search } },
              { email: { contains: search } },
            ],
          }
        : {}),
    };

    const allowedSortFields = new Set(['code', 'name', 'isImport', 'createdAt', 'isActive']);
    const orderField = sortBy && allowedSortFields.has(sortBy) ? sortBy : 'name';

    const [items, total] = await Promise.all([
      prisma.vendor.findMany({
        where,
        skip,
        take: limit,
        orderBy: { [orderField]: sortOrder },
      }),
      prisma.vendor.count({ where }),
    ]);

    sendSuccess(res, items, { meta: buildPaginationMeta(page, limit, total) });
  } catch (error) {
    next(error);
  }
}

export async function getVendorById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const vendor = await prisma.vendor.findUnique({ where: { id } });
    if (!vendor) {
      throw new AppError(404, 'Vendor tidak ditemukan.');
    }
    sendSuccess(res, vendor);
  } catch (error) {
    next(error);
  }
}

export async function createVendor(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = req.body as CreateVendorInput;
    const vendor = await prisma.vendor.create({
      data: {
        code: body.code,
        name: body.name,
        taxId: body.taxId ?? null,
        phone: body.phone ?? null,
        email: body.email ?? null,
        address: body.address ?? null,
        isImport: body.isImport ?? false,
        isActive: body.isActive ?? true,
      },
    });
    sendSuccess(res, vendor, { statusCode: 201, message: 'Vendor berhasil dibuat.' });
  } catch (error) {
    next(error);
  }
}

export async function updateVendor(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const body = req.body as UpdateVendorInput;
    const vendor = await prisma.vendor.update({
      where: { id },
      data: {
        ...(body.code !== undefined ? { code: body.code } : {}),
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.taxId !== undefined ? { taxId: body.taxId } : {}),
        ...(body.phone !== undefined ? { phone: body.phone } : {}),
        ...(body.email !== undefined ? { email: body.email } : {}),
        ...(body.address !== undefined ? { address: body.address } : {}),
        ...(body.isImport !== undefined ? { isImport: body.isImport } : {}),
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
      },
    });
    sendSuccess(res, vendor, { message: 'Vendor berhasil diperbarui.' });
  } catch (error) {
    next(error);
  }
}

export async function deactivateVendor(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const vendor = await prisma.vendor.update({
      where: { id },
      data: { isActive: false },
    });
    sendSuccess(res, vendor, { message: 'Vendor berhasil dinonaktifkan.' });
  } catch (error) {
    next(error);
  }
}

// ============================================================================
// CUSTOMERS
// ============================================================================

export async function listCustomers(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { page, limit, search, sortBy, sortOrder, isActive } =
      req.query as unknown as CustomerQuery;
    const skip = (page - 1) * limit;

    const where: Prisma.CustomerWhereInput = {
      ...(isActive !== undefined ? { isActive } : {}),
      ...(search
        ? {
            OR: [
              { code: { contains: search } },
              { name: { contains: search } },
              { email: { contains: search } },
            ],
          }
        : {}),
    };

    const allowedSortFields = new Set(['code', 'name', 'createdAt', 'isActive']);
    const orderField = sortBy && allowedSortFields.has(sortBy) ? sortBy : 'name';

    const [items, total] = await Promise.all([
      prisma.customer.findMany({
        where,
        skip,
        take: limit,
        orderBy: { [orderField]: sortOrder },
      }),
      prisma.customer.count({ where }),
    ]);

    sendSuccess(res, items, { meta: buildPaginationMeta(page, limit, total) });
  } catch (error) {
    next(error);
  }
}

export async function getCustomerById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const customer = await prisma.customer.findUnique({ where: { id } });
    if (!customer) {
      throw new AppError(404, 'Customer tidak ditemukan.');
    }
    sendSuccess(res, customer);
  } catch (error) {
    next(error);
  }
}

export async function createCustomer(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = req.body as CreateCustomerInput;
    const customer = await prisma.customer.create({
      data: {
        code: body.code,
        name: body.name,
        taxId: body.taxId ?? null,
        phone: body.phone ?? null,
        email: body.email ?? null,
        address: body.address ?? null,
        isActive: body.isActive ?? true,
      },
    });
    sendSuccess(res, customer, { statusCode: 201, message: 'Customer berhasil dibuat.' });
  } catch (error) {
    next(error);
  }
}

export async function updateCustomer(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const body = req.body as UpdateCustomerInput;
    const customer = await prisma.customer.update({
      where: { id },
      data: {
        ...(body.code !== undefined ? { code: body.code } : {}),
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.taxId !== undefined ? { taxId: body.taxId } : {}),
        ...(body.phone !== undefined ? { phone: body.phone } : {}),
        ...(body.email !== undefined ? { email: body.email } : {}),
        ...(body.address !== undefined ? { address: body.address } : {}),
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
      },
    });
    sendSuccess(res, customer, { message: 'Customer berhasil diperbarui.' });
  } catch (error) {
    next(error);
  }
}

export async function deactivateCustomer(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const customer = await prisma.customer.update({
      where: { id },
      data: { isActive: false },
    });
    sendSuccess(res, customer, { message: 'Customer berhasil dinonaktifkan.' });
  } catch (error) {
    next(error);
  }
}
