import { AsyncLocalStorage } from 'node:async_hooks';
import { AuditAction, Prisma, PrismaClient } from '@prisma/client';

interface AuditContext {
  userId: string | null;
  txClient?: PrismaClient;
}

const auditStorage = new AsyncLocalStorage<AuditContext>();

export function runWithAuditUser<T>(userId: string | null, fn: () => Promise<T>): Promise<T> {
  const existing = auditStorage.getStore();
  return auditStorage.run({ userId, txClient: existing?.txClient }, fn);
}

export function getCurrentAuditUserId(): string | null {
  return auditStorage.getStore()?.userId ?? null;
}

const AUDITED_MODELS = new Set<string>([
  'User',
  'Role',
  'Permission',
  'RolePermission',
  'ApprovalMatrix',
  'ItemCategory',
  'Uom',
  'Item',
  'ItemUnit',
  'Warehouse',
  'WarehouseBin',
  'Vendor',
  'Customer',
  'StockBalance',
  'Purchase',
  'PurchaseItem',
  'ImportClearance',
  'DocumentAttachment',
  'GoodsReceipt',
  'GrnItem',
  'Stocktake',
  'StocktakeItem',
  'SalesOrder',
  'SoItem',
  'DeliveryOrder',
  'WorkOrder',
  'WoItem',
  'SupplierInvoice',
]);

const APPEND_ONLY_MODELS = new Set<string>(['AuditLog', 'StockLedger']);

const MODEL_TABLE_MAP: Record<string, string> = {
  User: 'users',
  Role: 'roles',
  Permission: 'permissions',
  RolePermission: 'role_permissions',
  ApprovalMatrix: 'approval_matrices',
  ItemCategory: 'item_categories',
  Uom: 'uoms',
  Item: 'items',
  ItemUnit: 'item_units',
  Warehouse: 'warehouses',
  WarehouseBin: 'warehouse_bins',
  Vendor: 'vendors',
  Customer: 'customers',
  StockBalance: 'stock_balances',
  Purchase: 'purchases',
  PurchaseItem: 'purchase_items',
  ImportClearance: 'import_clearances',
  DocumentAttachment: 'document_attachments',
  GoodsReceipt: 'goods_receipts',
  GrnItem: 'grn_items',
  Stocktake: 'stocktakes',
  StocktakeItem: 'stocktake_items',
  SalesOrder: 'sales_orders',
  SoItem: 'so_items',
  DeliveryOrder: 'delivery_orders',
  WorkOrder: 'work_orders',
  WoItem: 'wo_items',
  SupplierInvoice: 'supplier_invoices',
};

function toSnakeTableName(modelName: string): string {
  return MODEL_TABLE_MAP[modelName] ?? modelName.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase() + 's';
}

function getModelDelegate(client: PrismaClient, modelName: string): {
  findUnique?: (args: { where: Record<string, unknown> }) => Promise<Record<string, unknown> | null>;
} | null {
  const prop = modelName.charAt(0).toLowerCase() + modelName.slice(1);
  return (client as unknown as Record<string, unknown>)[prop] as {
    findUnique?: (args: { where: Record<string, unknown> }) => Promise<Record<string, unknown> | null>;
  } | null;
}

function extractRecordId(record: unknown, where?: unknown): string {
  if (record && typeof record === 'object' && 'id' in record && typeof (record as { id: unknown }).id === 'string') {
    return (record as { id: string }).id;
  }
  if (where && typeof where === 'object') {
    if ('id' in where && typeof (where as { id: unknown }).id === 'string') {
      return (where as { id: string }).id;
    }
    return JSON.stringify(where);
  }
  return 'unknown';
}

function serializeJson(value: unknown): Prisma.InputJsonValue | typeof Prisma.JsonNull {
  if (value === null || value === undefined) {
    return Prisma.JsonNull;
  }
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

const globalForPrisma = globalThis as unknown as {
  basePrisma?: PrismaClient;
};

const basePrisma =
  globalForPrisma.basePrisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.basePrisma = basePrisma;
}

const extendedPrisma = basePrisma.$extends({
  name: 'wms-audit-and-append-only-guard',
  query: {
    $allModels: {
      async $allOperations({ model, operation, args, query }) {
        if (model && APPEND_ONLY_MODELS.has(model)) {
          if (
            operation === 'update' ||
            operation === 'updateMany' ||
            operation === 'delete' ||
            operation === 'deleteMany' ||
            operation === 'upsert'
          ) {
            throw new Error(`Append-only violation: operation "${operation}" is forbidden on ${model}.`);
          }
        }

        if (!model || !AUDITED_MODELS.has(model)) {
          return query(args);
        }

        const isCreate = operation === 'create';
        const isUpdate = operation === 'update';
        const isDelete = operation === 'delete';

        if (!isCreate && !isUpdate && !isDelete) {
          return query(args);
        }

        let oldValues: Record<string, unknown> | null = null;
        const typedArgs = args as { where?: Record<string, unknown> };
        const auditDb = auditStorage.getStore()?.txClient ?? basePrisma;

        if ((isUpdate || isDelete) && typedArgs.where) {
          const delegate = getModelDelegate(auditDb, model);
          if (delegate?.findUnique) {
            oldValues = await delegate.findUnique({ where: typedArgs.where });
          }
        }

        const result = await query(args);

        const action: AuditAction = isCreate
          ? AuditAction.CREATE
          : isUpdate
            ? AuditAction.UPDATE
            : AuditAction.DELETE;

        const recordId = extractRecordId(result ?? oldValues, typedArgs.where);

        await auditDb.auditLog.create({
          data: {
            userId: getCurrentAuditUserId(),
            tableName: toSnakeTableName(model),
            recordId,
            action,
            oldValues: oldValues ? serializeJson(oldValues) : Prisma.JsonNull,
            newValues: isDelete ? Prisma.JsonNull : serializeJson(result),
          },
        });

        return result;
      },
    },
  },
});

export const prisma = new Proxy(extendedPrisma, {
  get(target, prop, receiver) {
    if (prop === '$transaction') {
      return (arg0: unknown, arg1?: unknown) => {
        if (typeof arg0 === 'function') {
          return target.$transaction(
            async (tx) => {
              const currentStore = auditStorage.getStore();
              return auditStorage.run(
                { userId: currentStore?.userId ?? null, txClient: tx as unknown as PrismaClient },
                () => (arg0 as (txClient: unknown) => Promise<unknown>)(tx),
              );
            },
            arg1 as Parameters<typeof target.$transaction>[1],
          );
        }
        return target.$transaction(
          arg0 as Parameters<typeof target.$transaction>[0],
          arg1 as Parameters<typeof target.$transaction>[1],
        );
      };
    }
    return Reflect.get(target, prop, receiver);
  },
});

export type ExtendedPrismaClient = typeof prisma;
