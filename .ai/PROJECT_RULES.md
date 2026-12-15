# PROJECT CONSTITUTION: WMS (Next.js + Express.js + Prisma + MySQL 8)

## 1. Tech Stack (STRICT)
- Bahasa: TypeScript (strict mode) di seluruh workspace (`apps/web`, `apps/api`, `packages/shared`).
- Backend: Express.js + Prisma ORM + MySQL 8.0+ (InnoDB).
- Frontend: Next.js (App Router) + Tailwind CSS + shadcn/ui + TanStack Query.
- Validasi: Semua payload request WAJIB divalidasi menggunakan skema Zod dari `packages/shared`.

## 2. Aturan Emas Integritas Data & Stok
1. Mutasi stok (GRN, Outbound DO, Work Order, Transfer, Adjustment) WAJIB melalui `apps/api/src/services/inventory.service.ts`. Dilarang mengubah `stock_balances` langsung di Controller.
2. Setiap mutasi stok wajib berjalan di dalam `prisma.$transaction(async (tx) => { ... })` dan mengunci baris saldo menggunakan `tx.$queryRaw\`SELECT * FROM stock_balances WHERE ... FOR UPDATE\``.
3. Kolom `batch_no` dan `vin_no` pada `stock_balances` menggunakan string kosong `""` (BUKAN `null`) jika `tracking_mode = 'NONE'`.
4. Tabel `stock_ledger` dan `audit_logs` bersifat APPEND-ONLY (dilarang membuat method `update` atau `delete` pada repository-nya).
5. Semua file upload (dokumen Bea Cukai & foto inspeksi) disimpan di folder non-publik `storage/uploads/` di server API dan diakses via endpoint terproteksi RBAC (`GET /api/files/:id`).

## 3. Batasan Scope (Out of Scope Proposal)
- Tidak ada integrasi API CEISA real-time, tidak ada kalkulasi Landed Cost/multi-currency (simpan `currency = 'IDR'`), tidak ada modul akuntansi GL penuh, dan cetak label/dokumen menggunakan export PDF / cetak browser.

## 4. Standar Dropdown & Skala Ribuan Data (WAJIB)
- Semua dropdown untuk entitas bervolume besar (`items`, `item-units`, `vendors`, `customers`, `warehouse-bins`, `purchases`, `sales-orders`) WAJIB menggunakan `AsyncSearchableSelect` (`apps/web/src/components/ui/async-searchable-select.tsx`) dengan pencarian server-side (`?search=...&limit=25`). Dilarang memuat seluruh data dengan `limit: 100` atau memakai `<Select>` polos. Lihat detail lengkap di `AGENT.md`.