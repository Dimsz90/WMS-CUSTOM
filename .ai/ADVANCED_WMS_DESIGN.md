# Advanced WMS — Design (12 fitur)

Scope dipilih user: #1 FEFO/expiry, #2 putaway, #3 pick/pack, #4 costing, #5 ASN, #6 replenishment,
#7 offline handheld, #10 cycle count ABC, #11 RMA vendor + expiry reservasi, #13 UoM/kemasan, #14 kitting/BOM,
#17 tes otomatis. (Notifikasi #8 & integrasi #9 TIDAK dikerjakan.)

## Aturan yang tetap berlaku (PROJECT_RULES.md)
- Semua mutasi stok lewat `services/inventory.service.ts`, dalam `$transaction` + `FOR UPDATE`.
- `stock_ledger` & `audit_logs` append-only.
- Dropdown entitas besar WAJIB `AsyncSearchableSelect`.
- Payload divalidasi Zod dari `packages/shared`.
- Tidak ada landed cost / multi-currency / GL. Costing = moving average per item (IDR).

## Persistensi
Model Prisma + migrasi SQL `20261230090000_advanced_wms` (bukan tabel `CREATE TABLE IF NOT EXISTS` runtime).
Izin (RBAC) memakai izin yang sudah ada agar tidak perlu seeding ulang:
| Fitur | Izin |
|---|---|
| ASN, RMA vendor | `receiving:*` / `purchasing:*` |
| Pick/pack, expiry reservasi | `outbound:*` |
| Replenishment | `purchasing:*` |
| Cycle count ABC | `stocktake:*` |
| UoM, BOM (master) | `master.item:*` |
| Kitting assemble, putaway, allocation | `inventory:*` |

## Logika inti (fungsi murni, dites tanpa DB)
- `lib/costing.ts` — `movingAverage(oldQty, oldCost, inQty, inCost)`.
- `lib/allocation.ts` — `rankBalancesForPick(rows, strategy, today)`: FEFO (expiry ↑, null terakhir) → FIFO (receivedAt ↑); batch kedaluwarsa dikecualikan; bin pick-sequence/zone sebagai tie-breaker rute.
- `lib/putaway.ts` — `rankPutawayBins(bins, ctx)`: konsolidasi (item sama) > zona preferensi > bin kosong; kapasitas `maxQty` dihormati; bin frozen/inactive/karantina dikecualikan.
- `lib/replenishment.ts` — `computeReplenishment(items)`: target = max(maxStock, minStock*2); butuh = target − (onHand − reserved + onOrder); pembulatan ke `reorderQty`.
- `lib/abc.ts` — `classifyAbc(rows, {aCum:0.8, bCum:0.95})` (Pareto nilai konsumsi 12 bulan).
- `lib/uom.ts` — `toBaseQty(qty, factor)`, `fromBaseQty`.

## Alur baru
- **ASN** → (kedatangan/dock) → GRN dibuat dari ASN (qty/batch/expiry terisi) → inspeksi → stok IN + `ItemBatch` + moving average.
- **Pick/Pack**: SO RESERVED → generate Pick List (alokasi FEFO, urut rute bin) / Wave (banyak SO) → scan per baris → Packing (kolian/karton) → DO dispatch dari pick list.
- **Expiry reservasi**: `sales_orders.reservation_expires_at`; sweeper melepas reservasi kedaluwarsa (SO → OPEN).
- **RMA vendor**: DRAFT → APPROVED → SHIPPED (stok OUT) → CREDITED (nota kredit).
- **Cycle count**: ABC dihitung dari konsumsi; kebijakan interval A=30/B=90/C=180 hari (tabel `app_settings`); generate Stocktake tipe CYCLE untuk item jatuh tempo.
- **Kitting**: BOM (kit ← komponen). Assemble: komponen OUT (FEFO), kit IN dengan cost = Σ komponen.
- **Offline**: `public/sw.js` (cache app shell), antrean IndexedDB untuk mutasi handheld, header `Idempotency-Key` + tabel `idempotency_keys` agar replay aman.

## Yang tidak bisa diverifikasi di mesin dev ini
Tidak ada MySQL/Docker lokal → migrasi & query raw hanya divalidasi lewat `prisma validate`, `prisma migrate diff`, `tsc`, dan tes fungsi murni.
