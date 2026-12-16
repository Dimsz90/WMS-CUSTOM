import { Prisma } from '@prisma/client';
import { prisma } from './prisma';

let settingsTableReady = false;
let userScopeTableReady = false;
let itemPricesTableReady = false;

export async function ensureSystemSettingsTable(): Promise<void> {
  if (settingsTableReady) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS system_settings (
      setting_key VARCHAR(80) NOT NULL PRIMARY KEY,
      setting_value TEXT NOT NULL,
      updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  settingsTableReady = true;
}

export async function getBarrackShowPrice(): Promise<boolean> {
  await ensureSystemSettingsTable();
  const rows = await prisma.$queryRaw<Array<{ setting_value: string }>>`
    SELECT setting_value FROM system_settings WHERE setting_key = 'barrack_show_price' LIMIT 1
  `;
  return rows[0]?.setting_value === 'true';
}

export async function setBarrackShowPrice(enabled: boolean): Promise<boolean> {
  await ensureSystemSettingsTable();
  const val = enabled ? 'true' : 'false';
  await prisma.$executeRaw`
    INSERT INTO system_settings (setting_key, setting_value, updated_at)
    VALUES ('barrack_show_price', ${val}, NOW(3))
    ON DUPLICATE KEY UPDATE setting_value = ${val}, updated_at = NOW(3)
  `;
  return enabled;
}

export async function ensureUserCustomerScopeTable(): Promise<void> {
  if (userScopeTableReady) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS user_customer_scopes (
      user_id CHAR(36) NOT NULL PRIMARY KEY,
      customer_id CHAR(36) NOT NULL,
      updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      INDEX idx_ucs_customer (customer_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  userScopeTableReady = true;
}

export async function getUserCustomerScope(
  userId: string,
): Promise<{ id: string; code: string; name: string } | null> {
  await ensureUserCustomerScopeTable();
  const rows = await prisma.$queryRaw<Array<{ customer_id: string }>>`
    SELECT customer_id FROM user_customer_scopes WHERE user_id = ${userId} LIMIT 1
  `;
  const customerId = rows[0]?.customer_id;
  if (!customerId) return null;
  const cust = await prisma.customer.findUnique({
    where: { id: customerId },
    select: { id: true, code: true, name: true },
  });
  return cust;
}

export async function getUserCustomerScopesBatch(
  userIds: string[],
): Promise<Map<string, { id: string; code: string; name: string }>> {
  const result = new Map<string, { id: string; code: string; name: string }>();
  if (userIds.length === 0) return result;
  await ensureUserCustomerScopeTable();
  const rows = await prisma.$queryRaw<Array<{ user_id: string; customer_id: string }>>`
    SELECT user_id, customer_id FROM user_customer_scopes WHERE user_id IN (${Prisma.join(userIds)})
  `;
  if (rows.length === 0) return result;
  const customerIds = Array.from(new Set(rows.map((r) => r.customer_id)));
  const customers = await prisma.customer.findMany({
    where: { id: { in: customerIds } },
    select: { id: true, code: true, name: true },
  });
  const custMap = new Map(customers.map((c) => [c.id, c]));
  for (const row of rows) {
    const c = custMap.get(row.customer_id);
    if (c) result.set(row.user_id, c);
  }
  return result;
}

export async function setUserCustomerScope(userId: string, customerId: string | null): Promise<void> {
  await ensureUserCustomerScopeTable();
  if (!customerId) {
    await prisma.$executeRaw`DELETE FROM user_customer_scopes WHERE user_id = ${userId}`;
    return;
  }
  await prisma.$executeRaw`
    INSERT INTO user_customer_scopes (user_id, customer_id, updated_at)
    VALUES (${userId}, ${customerId}, NOW(3))
    ON DUPLICATE KEY UPDATE customer_id = ${customerId}, updated_at = NOW(3)
  `;
}

export async function ensureItemPricesTable(): Promise<void> {
  if (itemPricesTableReady) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS item_prices (
      item_id CHAR(36) NOT NULL PRIMARY KEY,
      default_price DECIMAL(15, 2) NOT NULL DEFAULT 0,
      updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  itemPricesTableReady = true;
}

export async function getItemPricesBatch(itemIds: string[]): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (itemIds.length === 0) return map;
  await ensureItemPricesTable();
  const rows = await prisma.$queryRaw<Array<{ item_id: string; default_price: Prisma.Decimal | string | number }>>`
    SELECT item_id, default_price FROM item_prices WHERE item_id IN (${Prisma.join(itemIds)})
  `;
  for (const r of rows) {
    map.set(r.item_id, Number(r.default_price));
  }
  return map;
}

export async function upsertItemPrice(itemId: string, defaultPrice: number | null | undefined): Promise<void> {
  if (defaultPrice === undefined) return;
  await ensureItemPricesTable();
  if (defaultPrice === null) {
    await prisma.$executeRaw`DELETE FROM item_prices WHERE item_id = ${itemId}`;
    return;
  }
  const safeVal = Math.max(0, Number(defaultPrice));
  await prisma.$executeRaw`
    INSERT INTO item_prices (item_id, default_price, updated_at)
    VALUES (${itemId}, ${safeVal}, NOW(3))
    ON DUPLICATE KEY UPDATE default_price = ${safeVal}, updated_at = NOW(3)
  `;
}
