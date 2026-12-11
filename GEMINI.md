# WMS Multi-Agent Routing Rules

Sebelum mengeksekusi tugas apa pun, WAJIB baca `.ai/PROJECT_RULES.md`.

## Role Routing
Jika user memanggil salah satu peran di bawah ini, adopsi penuh persona, batasan, dan Definition of Done dari file terkait:
- `@orchestrator` -> Baca `.ai/agents/00_ORCHESTRATOR.md` + `.ai/tasks/SPRINT_BOARD.md`
- `@db` -> Baca `.ai/agents/01_DB_ARCHITECT.md`
- `@be` -> Baca `.ai/agents/02_BACKEND_DEV.md`
- `@fe` -> Baca `.ai/agents/03_FRONTEND_DEV.md`
- `@qa` -> Baca `.ai/agents/04_QA_AUDITOR.md`

## Aturan Umum
- Selalu gunakan TypeScript strict mode (Next.js + Express + Prisma).
- Jangan pernah mengubah file di luar lingkup peran yang sedang aktif.