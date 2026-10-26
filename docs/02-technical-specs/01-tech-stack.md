# TSD 01 — Tech Stack / Tech Stack

> Status: Kanonis
> Terverifikasi: 2026-10-10
> Tanggal: 2026-09-16
> Cakupan: Dependency, tooling, scripts, konfigurasi, target deploy

[Bahasa Indonesia](#bagian-id) · [English](#english-part)

## Bagian ID

### Ringkasan
- Stack utama adalah React, Vite, TypeScript, Supabase, Cloudflare Pages.
- Build SPA dan bundle edge dipisah agar cron tetap deterministik. Alur sat-set.
- Konfigurasi browser minimal dan trial diatur via durasi trial.

### Runtime Dan Framework
| Kategori | Teknologi | Versi |
|---|---|---|
| UI framework | React | ^19.3.0 |
| Build tool | Vite | ^8.3.4 |
| Bahasa | TypeScript | ^7.0.2 (`tsc`), API ^6.0.2 |
| Routing | react-router-dom | ^7.18.4 |
| Server state | TanStack Query | ^5.104.1 |
| Tabel | TanStack Table | ^9.2.8 |
| Client state | Redux Toolkit | ^2.13.0 |
| Backend | Supabase JS | ^2.117.3 |
| Forms | Hook Form plus Zod | ^7.89.0 |
| i18n | i18next plus React | ^26.4.3 |
| Charts | Recharts | ^3.10.1 |
| Primitives | Radix plus shadcn | ^1.7.0 |
| Ikon | Lucide React | ^1.55.0 |
| Tanggal | date-fns plus picker | ^4.4.0 |

- TypeScript 7 belum punya API, jadi `typescript` di-alias ke `@typescript/typescript6` untuk typescript-eslint dan test, sedangkan `tsc` memakai TS 7. Kembali ke satu entri begitu typescript-eslint mendukung TS 7.

### Dev Tooling
| Tool | Versi | Peran |
|---|---|---|
| wrangler | ^4.149.0 | Pages dev dan deploy |
| eslint | ^10.12.0 | Lint kode |
| esbuild | 0.28.2 | Bundler edge function |

### Scripts
| Script | Fungsi |
|---|---|
| `npm run dev` | Vite dev server |
| `npm run build` | Build SPA ke `dist/` |
| `npm test` | 45 file dan 422 case |
| `npm run build:edge` | Bundle edge ke 3 `_engine.mjs` |
| `npm run deploy:auto-journal` | Deploy cron auto-journal |

### Konfigurasi
| Berkas | Isi Kunci |
|---|---|
| `tsconfig › paths` | Alias `@` ke `./src` |
| `vite-config › plugin` | React, tailwind, Pages Functions dev (`/api/yahoo/*`, `/api/calendar/[source]`) |
| `wrangler-toml › name` | Aplikasi Pages react-rabalaba |
| `.env-example › vars` | Hanya URL plus publishable key |
| `trial-config › duration` | Trial konfigurabel via durasi trial |

- `.env.example` hanya berisi `VITE_SUPABASE_URL` plus `VITE_SUPABASE_PUBLISHABLE_KEY`.
- Trial dikonfigurasi via `VITE_TRIAL_DURATION` tanpa perubahan skema.
- Bundle edge dibuat dari `src/core/edge-engine.ts` ke 3 `_engine.mjs`.
- Proxy berada di `proxy.ts › proxyJsonGet` dengan route yahoo, kalender, dan ETF flow.

### Target Deploy
| Target | Platform |
|---|---|
| SPA | Cloudflare Pages |
| Edge 3 fungsi | Supabase project kanonis |
| DB plus cron | Supabase Postgres |

### Terkait
- Arsitektur di `00-architecture.md`.
- Deploy di `07-deployment.md`.
- Inventori uji di `../03-testing/01-coverage-inventory.md`.

---
## English Part

### Overview
- Main stack is React, Vite, TypeScript, Supabase, Cloudflare Pages.
- SPA build and edge bundle stay separate for deterministic cron. Flow deep-dive.
- Browser configuration stays minimal and trial uses trial duration.

### Runtime And Framework
| Category | Technology | Version |
|---|---|---|
| UI framework | React | ^19.3.0 |
| Build tool | Vite | ^8.3.4 |
| Language | TypeScript | ^7.0.2 (`tsc`), API ^6.0.2 |
| Routing | react-router-dom | ^7.18.4 |
| Server state | TanStack Query | ^5.104.1 |
| Table | TanStack Table | ^9.2.8 |
| Client state | Redux Toolkit | ^2.13.0 |
| Backend | Supabase JS | ^2.117.3 |
| Forms | Hook Form plus Zod | ^7.89.0 |
| i18n | i18next plus React | ^26.4.3 |
| Charts | Recharts | ^3.10.1 |
| Primitives | Radix plus shadcn | ^1.7.0 |
| Icons | Lucide React | ^1.55.0 |
| Dates | date-fns plus picker | ^4.4.0 |

- TypeScript 7 ships no API yet, so `typescript` is aliased to `@typescript/typescript6` for typescript-eslint and tests while `tsc` runs TS 7. Collapse back to one entry once typescript-eslint supports TS 7.

### Dev Tooling
| Tool | Version | Role |
|---|---|---|
| wrangler | ^4.149.0 | Pages dev and deploy |
| eslint | ^10.12.0 | Code lint |
| esbuild | 0.28.2 | Edge bundler |

### Scripts
| Script | Purpose |
|---|---|
| `npm run dev` | Vite dev server |
| `npm run build` | SPA build into `dist/` |
| `npm test` | 45 files and 422 cases |
| `npm run build:edge` | Edge bundle into 3 `_engine.mjs` |
| `npm run deploy:auto-journal` | Deploy auto-journal cron |

### Configuration
| File | Key Content |
|---|---|
| `tsconfig › paths` | Alias `@` to `./src` |
| `vite-config › plugin` | React, tailwind, Pages Functions dev (`/api/yahoo/*`, `/api/calendar/[source]`) |
| `wrangler-toml › name` | Pages app react-rabalaba |
| `.env-example › vars` | Only URL plus publishable key |
| `trial-config › duration` | Trial configurable via trial duration |

- `.env.example` only contains `VITE_SUPABASE_URL` plus `VITE_SUPABASE_PUBLISHABLE_KEY`.
- Trial is configured via `VITE_TRIAL_DURATION` without schema change.
- Edge bundle is built from `src/core/edge-engine.ts` into 3 `_engine.mjs`.
- Proxy lives in `proxy.ts › proxyJsonGet` with yahoo, calendar and ETF flow routes.

### Deploy Targets
| Target | Platform |
|---|---|
| SPA | Cloudflare Pages |
| Edge 3 functions | Canonical Supabase project |
| DB plus cron | Supabase Postgres |

### Related
- Architecture in `00-architecture.md`.
- Deployment in `07-deployment.md`.
- Test inventory in `../03-testing/01-coverage-inventory.md`.
