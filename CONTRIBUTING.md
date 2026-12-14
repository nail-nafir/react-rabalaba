# Kontribusi · Contributing

[English](#english) · [RabaLaba](README.md) · [Panduan agen](AGENTS.md)

## Bahasa Indonesia

Mulai dengan [penyiapan lokal](README.md) dan [peta kode](AGENTS.md#peta-kode). Periksa perubahan lokal sebelum menyunting. Untuk PR, buat cabang dari `main` sesuai konteks kerja. Konvensi proyek mencakup `feat/`, `fix/`, `docs/` dan `chore/`. Pisahkan perubahan yang tidak berkaitan dan gunakan pesan commit singkat berbentuk perintah.

### Menambah fitur

1. Temukan halaman pemanggil di `src/app/router/` dan fitur di `src/features/`. Pakai komponen bersama di `src/components/`, token di `src/index.css` dan kategori di `src/constants/taxonomy/`.
2. Gunakan `kebab-case.tsx` untuk file, `PascalCase` untuk komponen dan tipe, `use-*.ts` untuk hook, dan `snake_case` untuk nama SQL. Gunakan alias `@/` di aplikasi. Periksa opsi kompilasi di `tsconfig.app.json` dan `tsconfig.node.json`.
3. Pisahkan keputusan dari jaringan. Uji fungsi keputusan dengan input tetap, lalu periksa pemanggil dan pemetaan data. Kunci kueri untuk data pribadi perlu membedakan akun. Tambahkan teks ke kedua [berkas bahasa](src/assets/locales/).
4. Tambahkan migrasi berurutan `YYYYMMDDHHMMSS_nama.sql` untuk perubahan basis data. Periksa izin, tipe, status lama dan pemanggil. Lihat [panduan Supabase](supabase/README.md). Nilai kredensial, alamat webhook privat, dan data pengguna tidak boleh masuk ke contoh atau diff.

### Sebelum mengajukan perubahan

- Jalankan [tes terkait](tests/), `npm test`, `npm run lint` dan `npm run build`. Jika modul bersama berubah, periksa `npm run build:edge`. Jangan sertakan bundel hasil build.
- Periksa `git diff` dan `git diff --cached` secara terpisah. Catat perilaku yang berubah, bukti pengujian, batas verifikasi dan urutan rilis bila skema berubah.
- Perbarui panduan terkait bersama kodenya. Tulis panduan untuk pembaca dalam bahasa Indonesia lalu Inggris. Jaga [AGENTS.md](AGENTS.md) tetap ringkas dan periksa tautan relatif saat jalur berubah.
- Ambil angka dari perintah atau sumber yang berlaku. Simpan hasil sesaat bersama tanggal pemeriksaan. Jangan jadikan jumlah tes lama sebagai syarat kelulusan.

## English

Start with [local setup](README.md) and the [code map](AGENTS.md#peta-kode). Inspect local work before editing. For a PR, branch from `main` according to the working environment. Project conventions include `feat/`, `fix/`, `docs/` and `chore/`. Separate unrelated changes and write short imperative commit messages.

### Adding a feature

1. Locate the calling page in `src/app/router/` and the feature in `src/features/`. Reuse shared components in `src/components/`, tokens in `src/index.css` and categories in `src/constants/taxonomy/`.
2. Use `kebab-case.tsx` filenames, `PascalCase` for components and types, `use-*.ts` for hooks and `snake_case` for SQL names. Use the `@/` alias in the application. Check compiler options in `tsconfig.app.json` and `tsconfig.node.json`.
3. Separate decisions from network calls. Test decision functions with fixed inputs, then check callers and data mapping. Scope private query keys by account. Add copy to both [locale files](src/assets/locales/).
4. Add a new ordered `YYYYMMDDHHMMSS_name.sql` migration for database changes. Review permissions, types, legacy states and callers. See the [Supabase guide](supabase/README.md). Keep credential values, private webhook URLs and user data out of examples and diffs.

### Before submitting

- Run [focused tests](tests/), `npm test`, `npm run lint` and `npm run build`. Check `npm run build:edge` after changes to shared modules. Exclude generated bundles.
- Review `git diff` and `git diff --cached` separately. Document behavior changes, verification evidence, untested boundaries and release order for schema changes.
- Update relevant guides alongside the code. Write reader guides in Indonesian followed by English. Keep [AGENTS.md](AGENTS.md) concise and check relative links when paths change.
- Derive counts from current commands or sources. Date observations. Avoid hard-coding historical test counts as pass criteria.
