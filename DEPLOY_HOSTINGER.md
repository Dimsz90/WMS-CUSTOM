# Panduan Deploy WMS MTI ke Hostinger Shared Hosting

Aplikasi ini sudah dikonfigurasi menjadi **Single-Process Unified Server**:
- Frontend Next.js di-build sebagai *static export* (`apps/web/out`).
- Backend Express + Prisma (`apps/api`) melayani **API (`/api/*`) sekaligus Frontend (`/*`) dalam 1 proses Node.js** melalui file entry root `server.js`.
- Keuntungan di Hostinger Shared Hosting: cukup 1 Node.js Web App, hemat RAM, dan **bebas masalah CORS** karena frontend & API berada di domain yang sama.

---

## Prasyarat Paket Hostinger
Pastikan paket Hostinger Anda mendukung **Node.js Web Apps** (tersedia di **Business Web Hosting** atau **Cloud Hosting**).  
*(Paket Single/Premium Shared Hosting lama yang hanya mendukung PHP/Apache tidak dapat menjalankan server Node.js/Express).*

---

## Langkah 1 — Buat Database MySQL di hPanel
1. Buka **Hostinger hPanel** → **Databases** → **Management**.
2. Buat database baru, catat:
   - **Database Name** (misal: `u123456789_wms`)
   - **Username** (misal: `u123456789_wms`)
   - **Password**
3. Susun `DATABASE_URL`:
   ```env
   DATABASE_URL="mysql://u123456789_wms:PASSWORD_ANDA@127.0.0.1:3306/u123456789_wms"
   ```
   *(Jika password mengandung karakter spesial seperti `@`, `#`, `%`, encode terlebih dahulu atau gunakan huruf+angka saja).*

---

## Langkah 2 — Siapkan Repository / File Upload
Anda bisa deploy lewat **GitHub (Disarankan)** atau **Upload ZIP**:

### Opsi A — Via GitHub (Disarankan)
1. Push seluruh repo `wms-mti` ke GitHub (pastikan `.env` dan `node_modules` tidak ikut ter-push).
2. Di Hostinger hPanel → **Websites** → **Add Website** → pilih **Node.js Web App**.
3. Hubungkan repository GitHub Anda, lalu isi konfigurasi:
   - **Node.js Version**: `20.x` atau `22.x`
   - **Build Command**: `npm run build`
   - **Start Command**: `npm start` (atau Entry File: `server.js`)

### Opsi B — Via Upload File / ZIP (Jika Build di Lokal)
1. Jalankan build di komputer lokal Anda dengan `NEXT_PUBLIC_API_URL=/api` agar frontend memakai domain Hostinger (bukan `localhost:4000`):
   ```powershell
   # Windows PowerShell
   $env:NEXT_PUBLIC_API_URL="/api"
   npm install
   npm run build
   ```
2. ZIP seluruh folder proyek **kecuali** `node_modules`, `apps/web/.next`, dan file `.env` / `.env.local` lokal.
3. Upload ke Hostinger, ekstrak, lalu jalankan `npm install --omit=dev` di SSH/Terminal hPanel.

---

## Langkah 3 — Atur Environment Variables di hPanel
Di menu **Node.js Web App → Environment Variables** (atau buat file `.env` di folder root aplikasi), tambahkan variabel berikut (lihat contoh di `.env.production.example`):

| Key | Contoh Nilai |
| --- | --- |
| `NODE_ENV` | `production` |
| `DATABASE_URL` | `mysql://u123456789_wms:PASSWORD@127.0.0.1:3306/u123456789_wms` |
| `JWT_SECRET` | String acak minimal 32 karakter |
| `JWT_EXPIRES_IN` | `7d` |
| `CORS_ORIGIN` | `https://domainanda.com` |

---

## Langkah 4 — Jalankan Migrasi & Seeder Database
Buka **SSH Access** di Hostinger hPanel, masuk ke folder aplikasi Anda, lalu jalankan:

```bash
# 1. Generate Prisma Client untuk Linux server Hostinger
npm run db:generate

# 2. Terapkan semua migrasi tabel ke MySQL Hostinger
npm run db:deploy

# 3. (Opsional) Isi data awal & akun demo (admin / wh.manager / dll)
npm run db:seed
```

---

## Langkah 5 — Verifikasi
1. Restart Node.js App dari hPanel.
2. Cek health API: `https://domainanda.com/api/health` → harus mengembalikan `{"success":true,"data":{"status":"ok",...}}`.
3. Buka `https://domainanda.com` → halaman login WMS MTI akan tampil dan siap digunakan.

---

## Catatan Penting Produksi
- **Upload Lampiran Bea Cukai / Foto QC:** File tersimpan di folder `apps/api/storage/uploads`. Pastikan folder ini tidak terhapus saat redeploy/git pull.
- **Kamera Barcode Scanner:** Fitur kamera di browser **wajib menggunakan HTTPS** (Hostinger otomatis menyediakan SSL gratis — pastikan SSL aktif di hPanel).
- **Ganti Password Akun Demo:** Jika Anda menjalankan `npm run db:seed`, segera ubah password akun `admin` dan role lainnya setelah login pertama.
