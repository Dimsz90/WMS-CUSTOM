# UI Style Guide — WMS MTI

Goal: a calm, dense, operational tool. Informative, not decorative. Every word on screen must earn its place.

## Copy rules (most important)
- **Page subtitle**: remove by default. Keep only if the title is genuinely ambiguous, max ~8 words. Never list features ("Kelola X, Y, Z, dan W...").
- **Titles**: short, no parenthetical English duplicates. `Buat Barang Keluar (Outbound Movement)` → `Buat Barang Keluar`. `Stocktake (Audit Fisik & Cycle Count)` → `Stocktake`. Keep domain acronyms users rely on (GRN, PO, SO, DO, VIN, WO) only once.
- **Dialog descriptions**: remove unless they contain a warning or a non-obvious consequence.
- **Section labels inside forms**: plain `text-sm font-medium text-slate-900` (or omit if the grouping is obvious). No `uppercase tracking-wider text-blue-600` eyebrow labels.
- **Field labels**: concise. `Nomor Mesin (Engine No)` → `No. Mesin`. `Kilometer (Odometer KM)` → `Odometer (km)`. Required marker ` *` is fine.
- **Placeholders**: an example value or nothing. Not instructions. `Cari Nomor Plat, VIN, nomor mesin, lokasi/site, atau model...` → `Cari plat, VIN, mesin…`.
- **Helper/hint paragraphs, info banners, "Tips:" boxes** explaining how the page works: delete. Keep only real warnings (irreversible action, validation errors, blocking states).
- **Empty states**: one short line (`Belum ada work order.`). No icon circles + title + description combos unless it's a whole-page empty state.
- **Toasts**: short (`Unit disimpan.`, `Gagal menyimpan unit.`).
- **Table cells**: don't prefix values with labels when the column header already says it (`VIN: xxx` under a VIN column). Use `—` for empty values.
- Do not repeat the same info twice on one screen (e.g. stat card + same number in subtitle).
- Language: Bahasa Indonesia; don't mix with English duplicates.

## Visual rules
- **No gradients** (`bg-gradient-*`), no colored glow shadows (`shadow-blue-600/20`), no `backdrop-blur` decoration, no emoji.
- **Radius**: `rounded-md` for controls/badges, `rounded-lg` for cards/panels/dialogs. Never `rounded-2xl`/`rounded-3xl`/`rounded-full` on containers or buttons (`rounded-full` is fine for avatars, dots, count bubbles).
- **Surfaces**: white card + `border border-slate-200`. No tinted panels (`bg-[#EFF6FF]/50`, `bg-blue-50/40`, `bg-slate-50/50` boxes wrapping form sections) — use spacing or a simple `border-t` divider instead. Tints are reserved for status meaning (amber = warning, rose = error, emerald = success).
- **Shadows**: none or `shadow-xs`. No `shadow-lg/xl` except dropdowns/popovers.
- **Color**: blue-600 = primary action/links only. Neutral slate everywhere else. Don't color icons blue just for decoration; icons in neutral content are `text-slate-400`/`text-slate-500`.
- **Typography scale** (stick to it):
  - Page title: use `<PageHeader>` (`text-lg font-semibold`).
  - Card/section title: `text-sm font-semibold text-slate-900`.
  - Body/table: `text-sm` (13–14px) `text-slate-900`/`text-slate-700`.
  - Secondary: `text-xs text-slate-500`.
  - Avoid `text-[10px]`/`text-[9px]` except tiny count badges. Use `text-xs` (12px) as the floor for readable text; `text-[11px]` only for dense secondary lines.
  - Weights: `font-semibold` max for headings, avoid `font-extrabold`/`font-black`.
- **Stat/KPI cards**: label (`text-xs text-slate-500`) + value (`text-xl font-semibold tabular-nums`). Optional tiny delta. No big colored icon tiles, no decorative descriptions under the number.
- **Buttons**: use `<Button>` variants; don't override with `rounded-full`, `rounded-xl`, gradients or custom colors. Action columns: prefer icon-only `size="icon"` ghost/outline buttons with `title`/`aria-label` when there are 3+ actions; text labels when 1–2.
- **Badges**: use `<Badge>` variants. Short labels (`Baik`, not `Baik / Siap Operasi`).

## Components
- `@/components/shared/page-header` → `<PageHeader title meta? description? actions? back? />`. Use it for every page's top header.
- `@/components/shared/data-table` → filters go in `filters` prop (rendered inline next to search). Don't wrap filters in extra tinted boxes.
- `@/components/ui/*` primitives are already restyled; don't fight them with className overrides of radius/color/shadow.

## Don't break things
- Do not change logic, queries, mutations, permissions, payloads, routes, or props contracts.
- Keep all functionality reachable. Only remove text/decoration, not features or data fields.
- Keep TypeScript compiling; remove unused imports you orphan (e.g. icons).
