# RabaLaba

[English](#english) · [Panduan AI](AGENTS.md)

## Bahasa Indonesia

RabaLaba adalah terminal web untuk menelusuri pasar, mempelajari sinyal teknis, dan memeriksa hasil simulasi jurnal. Pengguna bisa membandingkan kripto, saham Indonesia dan AS, komoditas, serta valas. Jurnal mencatat simulasi internal. Aplikasi ini tidak mengirim order ke broker.

### Menjalankan aplikasi

Gunakan Node.js dan npm. Pemeriksaan lokal memakai Node 24. Dari folder utama, jalankan `npm ci`, lalu buat `.env` dari [.env.example](.env.example) bila belum ada. Isi `VITE_SUPABASE_URL` dan `VITE_SUPABASE_PUBLISHABLE_KEY` untuk proyek pengembangan. [Klien browser](src/services/supabase/client.ts) berhenti bila salah satunya kosong.

| Perintah | Kegunaan |
|---|---|
| `npm run dev` | Menjalankan Vite dan enam pola rute data lokal. Permintaan bisa mencapai layanan eksternal. |
| `npm run wrangler` | Menjalankan Pages di port 8888. Asisten riset memerlukan autentikasi dan binding Workers AI. |
| `npm test` · `npm run lint` · `npm run build` | Menjalankan tes Node, ESLint dan kompilasi TypeScript beserta build Vite ke `dist/`. |
| `npm run preview` | Meninjau hasil build web secara lokal. |
| `npm run build:edge` | Membangun modul bersama untuk tiga fungsi Supabase tanpa menerbitkannya. |

Mulai di `/terminal/market`. Harga terbaru bisa berubah saat sinyal tetap sama karena mesin memakai lilin yang sudah selesai dan jurnal menyimpan rencana aktif. Lihat [peta kode](AGENTS.md#peta-kode), [panduan kontribusi](CONTRIBUTING.md), [panduan Supabase](supabase/README.md) dan [riwayat rilis](CHANGELOG.md).

## English

RabaLaba is a web terminal for exploring markets, studying technical signals and inspecting a simulated trade journal. It covers crypto, Indonesian and US equities, commodities and FX. The journal records an internal simulation. The app does not send orders to a broker.

### Local setup

Use Node.js and npm. Local verification used Node 24. Run `npm ci` at the project root, then create `.env` from [.env.example](.env.example) if it does not exist. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` for a development project. The [browser client](src/services/supabase/client.ts) stops if either is missing.

| Command | Purpose |
|---|---|
| `npm run dev` | Start Vite and six local data route patterns. Requests can reach external services. |
| `npm run wrangler` | Start Pages on port 8888. Research Copilot requires authentication and a Workers AI binding. |
| `npm test` · `npm run lint` · `npm run build` | Run Node tests, ESLint and TypeScript compilation with the Vite build in `dist/`. |
| `npm run preview` | Preview the web build locally. |
| `npm run build:edge` | Build shared modules for three Supabase functions without deploying. |

Start at `/terminal/market`. The latest quote can change while the signal stays the same because the engine uses closed candles and the journal stores the active plan. See the [code map](AGENTS.md#peta-kode), [contribution guide](CONTRIBUTING.md), [Supabase guide](supabase/README.md) and [release notes](CHANGELOG.md).
