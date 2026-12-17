# AGENT GUIDELINES — WMS MTI

Dokumen ini menjadi pedoman wajib untuk setiap pengembangan fitur baru maupun perbaikan di repositori **WMS MTI** (`apps/web`, `apps/api`, `packages/shared`).

---

## 1. Standar UI/UX Dropdown & Data Besar (WAJIB)

Sistem ini dirancang untuk menampung **ribuan hingga puluhan ribu data** (4.000+ SKU/Item, ratusan Vendor/Customer, banyak Bin/Rak, Unit VIN, PO, SO, dll.).

1. **DILARANG menggunakan `<Select>` polos atau `limit: 100` statis** untuk memilih entitas yang datanya bisa tumbuh besar:
   - Master Item / SKU (`/items`)
   - Unit Kendaraan / VIN (`/item-units`)
   - Vendor (`/vendors`) & Customer (`/customers`)
   - Lokasi Rak / Bin (`/warehouse-bins`)
   - Dokumen transaksi (`/purchases`, `/sales-orders`, `/goods-receipts`, `/work-orders`)
2. **WAJIB gunakan `AsyncSearchableSelect`** (`apps/web/src/components/ui/async-searchable-select.tsx`) untuk semua entitas di atas:
   - Pencarian dilakukan **server-side** (`GET <endpoint>?search=...&page=1&limit=25`) dengan debounce `250ms`.
   - Menampilkan indikator jumlah total data jika data melebihi halaman pertama.
   - Mendukung `initialLabel` untuk mode edit dan `onChange(value, item)` agar form tidak perlu query daftar penuh di memori.
3. **Untuk daftar berukuran kecil–menengah yang tetap bisa bertambah** (Kategori, UOM, Gudang, Role, atau daftar saldo bin per-item): gunakan **`SearchableSelect`** (`apps/web/src/components/ui/searchable-select.tsx`) yang memiliki fitur pencarian teks bawaan.
4. `<Select>` standar hanya diperbolehkan untuk **enum tetap dengan jumlah opsi sedikit (≤ 8 opsi)** seperti Status (`DRAFT`, `APPROVED`), Tipe PO, atau Mode Pelacakan (`NONE`, `BATCH`, `SERIAL_VIN`).

---

## 2. Konsistensi Tema & Layout PC vs HP

- Gunakan tema utama **Mologiz Orange-White**: latar `#f8f9fa`, kartu putih `rounded-2xl`, panel filter *warm peach* (`#FFF7ED`), tombol & pagination pill gradien oranye (`from-orange-500 to-orange-600`).
- Semua halaman baru harus responsif penuh dan memisahkan kenyamanan **PC** (tabel/modal lebar/sidebar) dan **HP** (kartu daftar vertikal, bottom-sheet modal, bottom navigation bar).

---

## 3. Integritas Data & Database

- Ikuti seluruh aturan di `.ai/PROJECT_RULES.md`:
  - Validasi payload WAJIB memakai Zod dari `packages/shared`.
  - Mutasi stok WAJIB melalui `apps/api/src/services/inventory.service.ts` di dalam `prisma.$transaction` + `FOR UPDATE`.
  - Pastikan query raw SQL kompatibel dengan **MySQL 8 dan MariaDB** (hindari sintaks khusus seperti `CAST(... AS JSON)`).

---

## 4. Referensi Dokumen Wajib Bisa Diklik (`ReferenceLink`)

- Setiap kali menampilkan nomor referensi transaksi (`WO-*`, `PO-*`, `GRN-*`, `SO-*`, `DO-*`, `ST-*`, `INB-*`, `RTN-*`, `OUT-*`, `RTO-*`, `INV-*`) di tabel, kartu stok, laporan, atau riwayat, **WAJIB** menggunakan komponen **`ReferenceLink`** (`apps/web/src/components/shared/reference-link.tsx`) agar user dapat langsung mengklik dan melompat ke halaman detail dokumen terkait.
- Setiap halaman daftar transaksi harus mendukung inisialisasi pencarian dari query string `?search=...`.
