'use strict';

// Prevent Rust Tokio / libuv from spawning 64+ threads on CloudLinux/Hostinger shared hosting
// (avoids Prisma "PANIC: timer has gone away" caused by NPROC thread limits)
process.env.TOKIO_WORKER_THREADS = process.env.TOKIO_WORKER_THREADS || '1';
process.env.UV_THREADPOOL_SIZE = process.env.UV_THREADPOOL_SIZE || '2';

const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

// Load .env from project root first, then apps/api/.env (does not override hPanel env vars)
const envCandidates = [
  path.join(__dirname, '.env'),
  path.join(__dirname, 'apps', 'api', '.env'),
];

for (const envPath of envCandidates) {
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath, override: false });
  }
}

process.env.NODE_ENV = process.env.NODE_ENV || 'production';

const apiEntry = path.join(__dirname, 'apps', 'api', 'dist', 'src', 'index.js');
if (!fs.existsSync(apiEntry)) {
  console.error('Build belum dijalankan. Jalankan "npm run build" terlebih dahulu.');
  process.exit(1);
}

const appModule = require(apiEntry);
const app = appModule.default || appModule;
const PORT = Number(process.env.PORT || 4000);

app.listen(PORT, '0.0.0.0', () => {
  console.log(`WMS MTI unified server listening on port ${PORT} (${process.env.NODE_ENV})`);
});
