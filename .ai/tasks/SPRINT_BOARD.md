# SPRINT BOARD — WMS MTI

## Sprint 1: Auth, RBAC, Master Data, & Core `InventoryService`

**Tech Stack (Strict):** TypeScript strict mode (`apps/web`, `apps/api`, `packages/shared`) | Express.js + Prisma ORM + MySQL 8.0+ (InnoDB) | Next.js (App Router) + Tailwind CSS + `shadcn/ui` + TanStack Query + Zod.

### Aturan Emas & Batasan Scope
- **Mutasi Stok Satu Pintu:** Semua mutasi stok wajib melalui `apps/api/src/services/inventory.service.ts` di dalam `prisma.$transaction(async (tx) => ...)` dengan `SELECT ... FOR UPDATE` pada `stock_balances`.
- **Anti-Null Unique Key:** Kolom `batch_no` dan `vin_no` di `stock_balances` wajib bertipe `String @default("")` (string kosong, bukan `null`).
- **Append-Only:** Tabel `stock_ledger` dan `audit_logs` bersifat append-only (dilarang method `update` / `delete`).
- **Storage & RBAC:** File upload disimpan di `storage/uploads/` non-publik dan diakses via endpoint terproteksi RBAC (`GET /api/files/:id`).
- **Out of Scope:** Tidak ada integrasi API CEISA real-time, tidak ada Landed Cost / multi-currency (`currency = 'IDR'`), tidak ada GL akuntansi penuh, tidak ada aplikasi mobile native, dan tidak ada cetak thermal ZPL/ESC-POS.

---

## Prasyarat Monorepo (Boilerplate)

| ID | Task | Assignee | Status | Target Files | Catatan |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `S1-00` | Inisialisasi struktur monorepo TypeScript strict (npm workspaces, `tsconfig.base.json`, kerangka `apps/api`, `apps/web`, `packages/shared`) | `@orchestrator` | `DONE` | `package.json`, `tsconfig.base.json`, `apps/api/package.json`, `apps/web/package.json`, `packages/shared/package.json` | `npm install` selesai (198 packages) |

---

## Layer 1 — Database & Core Inventory Engine (`@db`)

| ID | Task | Assignee | Status | Target Files | Definition of Done |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `S1-DB-01` | Desain `schema.prisma` & migrasi awal (Auth/RBAC, Approval Matrix, Audit Logs, Master Data, Core Inventory) | `@db` | `DONE` | `apps/api/prisma/schema.prisma` | `prisma validate` & `prisma generate` PASS (`migrate dev` menunggu `.env` & MySQL aktif) |
| `S1-DB-02` | Prisma Client singleton & Audit Log Extension (`$extends`) | `@db` | `DONE` | `apps/api/src/lib/prisma.ts` | Intercept `create`/`update`/`delete` tabel transaksional -> append-only ke `audit_logs`; guard anti update/delete |
| `S1-DB-03` | Seed idempotent (`upsert`) | `@db` | `DONE` | `apps/api/prisma/seed.ts` | Roles, Permissions, Admin User, 4 Gudang default (`MAIN`, `CKD_SKD`, `WORKSHOP`, `QUARANTINE`) + bins, UOM, Category, `approval_matrices` |
| `S1-DB-04` | Core `InventoryService` | `@db` | `DONE` | `apps/api/src/services/inventory.service.ts` | `recordMovement`, `reserveStock`, `releaseReservation`, `transferStock`, `adjustStock` dengan `$transaction`, `FOR UPDATE`, `is_frozen` guard, negative stock guard, `SERIAL_VIN` qty=1 + sync `item_units.current_status`, append-only `stock_ledger` |

---

## Layer 2 — Backend API, Zod & Security (`@be`)

| ID | Task | Assignee | Status | Target Files | Definition of Done |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `S1-BE-01` | Shared Zod schemas & inferred types (Auth, RBAC, Master Data, Inventory, standard API response & pagination) | `@be` | `DONE` | `packages/shared/src/schemas/`, `packages/shared/src/index.ts` | Semua schema diekspor dengan `z.infer<typeof Schema>`; `tsc --noEmit` PASS |
| `S1-BE-02` | Express middlewares (JWT auth + active user check + `runWithAuditUser`, `requirePermission`, Zod validator, error handler `P2002`/`P2025`) | `@be` | `DONE` | `apps/api/src/middlewares/` | Setiap route terproteksi JWT & RBAC; error mapping konsisten |
| `S1-BE-03` | Routes & Controllers Auth & RBAC (`login`, `me`, `users`, `roles`, `permissions`, `approval-matrices`) | `@be` | `DONE` | `apps/api/src/routes/`, `apps/api/src/controllers/` | Format respons standar `{ success, data, meta, message, errors }` |
| `S1-BE-04` | Routes & Controllers Master Data (`items`, `item-categories`, `uoms`, `warehouses`, `warehouse-bins`, `vendors`, `customers`) + Inventory endpoints via `InventoryService` | `@be` | `DONE` | `apps/api/src/routes/`, `apps/api/src/controllers/`, `apps/api/src/index.ts` | Tanpa mutasi langsung ke `stock_balances`; `tsc --noEmit` PASS |

---

## Layer 3 — Frontend Next.js & UI Operasional (`@fe`)

| ID | Task | Assignee | Status | Target Files | Definition of Done |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `S1-FE-01` | Setup Next.js App Router, API client, TanStack Query, Auth session, layout sidebar RBAC-aware Bahasa Indonesia, PWA `manifest.json` | `@fe` | `DONE` | `apps/web/src/app/`, `apps/web/src/lib/`, `apps/web/public/manifest.json` | `tsc --noEmit` & `next build` PASS; menu terfilter permission RBAC |
| `S1-FE-02` | Halaman Login & Manajemen User / Role / Permission / Approval Matrix | `@fe` | `DONE` | `apps/web/src/app/(dashboard)/settings/`, `apps/web/src/app/login/page.tsx` | Pakai Zod dari `@wms/shared` + `react-hook-form` + toast feedback |
| `S1-FE-03` | Reusable server-side `DataTable` (`@tanstack/react-table`) & CRUD Master Data + Monitoring Stok | `@fe` | `DONE` | `apps/web/src/components/shared/data-table.tsx`, `apps/web/src/app/(dashboard)/master/`, `apps/web/src/app/(dashboard)/inventory/` | Pagination, sorting, debounced search, loading/error/empty states rapi; `next build` PASS (12/12 pages) |

---

## Layer 4 — QA, Concurrency & Security Audit (`@qa`)
> Siap dijalankan berikutnya.

| ID | Task | Assignee | Status | Target Files | Definition of Done |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `S1-QA-01` | Audit integritas stok & concurrency (`FOR UPDATE`, `is_frozen`, anti-null `batch_no`/`vin_no`, `SERIAL_VIN` qty=1, append-only `stock_ledger` & `audit_logs`) | `@qa` | `TODO` | `apps/api/src/services/inventory.service.ts`, `apps/api/src/lib/prisma.ts`, `apps/api/prisma/schema.prisma` | Verdict `PASS` pada checklist integritas stok & concurrency |
| `S1-QA-02` | Audit keamanan JWT/RBAC, konsistensi Zod `packages/shared`, dan TypeScript strict (`tsc --noEmit`) | `@qa` | `TODO` | `packages/shared/`, `apps/api/`, `apps/web/` | Tidak ada celah RBAC bypass, tidak ada `any` liar, build/typecheck bersih |
