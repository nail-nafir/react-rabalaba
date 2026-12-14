# Supabase · Skema dan pemulihan · Schema and recovery

[RabaLaba](../README.md) · [Panduan agen](../AGENTS.md) · [English](#english)

## Bahasa Indonesia

Folder ini berisi skema PostgreSQL, fungsi Deno dan SQL untuk memasang jadwal. Cocokkan [tipe klien](../src/services/supabase/database.types.ts) dengan [migrasi](migrations/) terbaru. Untuk jurnal, periksa `journal_assets` dan `journal_settings` sebagai masukan, lalu `journal_trades` dan `journal_signal_states` sebagai hasil.

### Menyiapkan atau memulihkan proyek

1. Pastikan proyek tujuan, cadangan dan daftar migrasi yang sudah diterapkan. Untuk proyek baru, uji semua [migrasi](migrations/) menurut urutan nama. Untuk proyek berjalan, cocokkan riwayat penerapan sebelum menjalankan perubahan yang tertinggal. Sebagian skrip mengubah data. Hindari menjalankan ulang seluruh rangkaian pada basis data berisi data pengguna.
2. Pisahkan pembuatan skema dari pemulihan isi. Migrasi tidak memulihkan akun Auth, riwayat jurnal, konfigurasi privat atau kredensial yang hilang. Pulihkan data dari cadangan yang disetujui, lalu cocokkan identitas Auth dengan `profiles.user_id`. Periksa hak owner dan admin serta status pengguna uji.
3. Periksa `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY` dan `CRON_SECRET` di lingkungan fungsi. Lihat [autentikasi tugas](functions/_shared/cron-auth.ts). Jalankan `npm run build:edge` dari akar proyek. Pastikan [auto-journal](functions/auto-journal/index.ts), [daily-summary](functions/daily-summary/index.ts) dan [asset-discovery](functions/asset-discovery/index.ts) memakai bundel yang sesuai dengan skema.
4. Setelah fungsi siap dan penerapan diizinkan, periksa URL proyek di tiga berkas jadwal. [Jadwal jurnal](schedule-auto-journal.sql) menyiapkan rahasia bersama di Vault bila belum ada. Samakan konfigurasi server melalui pengelola rahasia. [Rekap](schedule-daily-summary.sql) dan [discovery](schedule-asset-discovery.sql) memakai rahasia yang sama. Periksa nilai tujuan lama saat berganti proyek karena pembuatan bersyarat dapat membiarkannya tetap ada.
5. Verifikasi di lingkungan uji dengan peran tamu, trial, premium dan admin. Periksa pembacaan agregat publik, batas akses jurnal, posisi terbuka per simbol dan konsistensi status episode. Bandingkan `cron.job`, `cron.job_run_details`, respons HTTP dan baris yang benar-benar berubah. Pisahkan tujuan notifikasi uji dari produksi.

### Urutan migrasi lokal

Daftar 42 berkas pada 14 Desember 2026. Beberapa baris menggabungkan rentang migrasi. Penomoran ini mengikuti berkas lokal, tanpa menyatakan status server.

| # | File | Isi |
|---|---|---|
| 1 | `20260613000001_journal_trades` | Track-record auto-journal plus RLS read-only |
| 2 | `20260613000002_access_codes` | `access_codes` plus `verify_access_code()` |
| 3 | `20260614000001_auth_entitlements` | `profiles`, `code_redemptions`, `redeem_access_code()`, trigger signup |
| 4 | `20260614000002_journal_premium_rls` | `is_premium()` plus gate baca jurnal premium |
| 5 | `20260615000001_user_favorites` | Favorit per user plus RLS own-rows |
| 6 | `20260617000001_journal_assets` | Universe cron data-driven plus `is_admin()` |
| 7 | `20260617000002_journal_settings` | Jadwal cron data-driven (interval, pause, market-hours) |
| 8 | `20260620000001_journal_assets_premium_read` | Policy baca universe premium |
| 9–10 | `20260621000001…20260622000001` | Status reversal plus rename status legacy |
| 11–19 | `20260623000001…09` | RPC admin user dan access code |
| 20 | `20260625000001_subscription` | Paket langganan plus metode pembayaran |
| 21 | `20260625000002_disclaimer` | Disclaimer versioned plus agreement |
| 22–24 | `20260625000003…20260626000001` | Invitation, redemption, listing admin |
| 25 | `20260629000001_journal_daily_summary` | Konfigurasi rangkuman harian |
| 26 | `20260701000001_profile_last_active` | Aktivitas terakhir profil |
| 27 | `20260702000001_asset_discovery` | Auto-discovery universe |
| 28 | `20260702000002_journal_periodic_summary` | Rangkuman mingguan dan bulanan |
| 29 | `20260713093413_user_testimonials` | Testimoni privat, snapshot publik, moderasi |
| 30 | `20260714000000_remove_persona_add_verified_purchase` | Bukti purchase testimoni |
| 31 | `20260722025846_public_journal_success_rates` | Agregat success-rate publik |
| 32–33 | `20260727042144…20260727045554` | Periode jurnal aktif plus bulan |
| 34 | `20260728125625_backfill_journal_asset_names` | Backfill nama aset |
| 35 | `20260822000001_engine_hardening` | Hardening engine plus `claim_auto_journal_slot` |
| 36 | `20260829100120_progressive_exit_v4` | Exit progressive plus `exit_reason` exact |
| 37 | `20260830095557_exclude_breakeven_from_public_win_rate` | Impas keluar denominator publik |
| 38 | `20260901000001_engine_v5_signal_episodes` | `journal_signal_states` episodes |
| 39 | `20260930000001_scale_out_public_win_rate` | Rasio publik memperhitungkan realisasi sebagian di v7 |
| 40 | `20261019000001_engine_v8_runner` | Engine v8 runner stop dan virtual rungs |
| 41 | `20261028000001_journal_integrity` | Integrity guard (`last_observed_at`, `evaluation_checkpoint`, `engine_revision`) |
| 42 | `20261206105450_signal_episode_active_trend` | Persistensi snapshot alami episode (`trend_at_entry`, `active_trend`, `active_strength`, `active_tier`) |

## English

This folder contains the PostgreSQL schema, Deno functions and schedule installation SQL. Check [client types](../src/services/supabase/database.types.ts) against the latest [migrations](migrations/). For the journal, inspect `journal_assets` and `journal_settings` as inputs, then `journal_trades` and `journal_signal_states` for results.

### Environment setup and recovery

1. Verify the destination, backups and applied migration list. For a new project, exercise all [migrations](migrations/) in filename order. For an existing project, reconcile applied history before applying outstanding changes. Some scripts mutate data. Avoid replaying the whole chain against populated databases.
2. Separate schema creation from content recovery. Migrations cannot restore lost Auth accounts, journal history, private settings or credentials. Restore approved backups, then reconcile Auth identities against `profiles.user_id`. Verify owner and admin privileges and test-user status.
3. Check `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY` and `CRON_SECRET` in the function environment. See [job authentication](functions/_shared/cron-auth.ts). Run `npm run build:edge` at the project root. Check that [auto-journal](functions/auto-journal/index.ts), [daily-summary](functions/daily-summary/index.ts) and [asset-discovery](functions/asset-discovery/index.ts) have bundles compatible with the schema.
4. Once the functions are available and rollout is authorized, check project URLs in the three schedule files. The [journal schedule](schedule-auto-journal.sql) provisions the shared Vault secret when absent. Match the function configuration via secret management. [Recaps](schedule-daily-summary.sql) and [discovery](schedule-asset-discovery.sql) reuse it. Check old destinations when changing projects because conditional creation can leave them intact.
5. Verify guest, trial, premium and admin roles in a test environment. Check public aggregates, journal access, open positions per symbol and episode consistency. Compare `cron.job`, `cron.job_run_details`, HTTP responses and actual changed rows. Separate test notification destinations from production.

### Local migration order

The 42 files observed on 14 December 2026 are grouped into rows, some spanning several migrations. Numbers describe local order only. Server state is unverified.

| # | File | Contents |
|---|---|---|
| 1 | `20260613000001_journal_trades` | Auto-journal track record plus read-only RLS |
| 2 | `20260613000002_access_codes` | `access_codes` plus `verify_access_code()` |
| 3 | `20260614000001_auth_entitlements` | `profiles`, `code_redemptions`, `redeem_access_code()`, signup trigger |
| 4 | `20260614000002_journal_premium_rls` | `is_premium()` plus premium journal read gate |
| 5 | `20260615000001_user_favorites` | Per-user favorites plus own-row RLS |
| 6 | `20260617000001_journal_assets` | Data-driven cron universe plus `is_admin()` |
| 7 | `20260617000002_journal_settings` | Data-driven cron schedule (interval, pause, market hours) |
| 8 | `20260620000001_journal_assets_premium_read` | Premium universe read policy |
| 9–10 | `20260621000001…20260622000001` | Reversal status plus legacy status rename |
| 11–19 | `20260623000001…09` | Admin user plus access-code RPCs |
| 20 | `20260625000001_subscription` | Subscription plans plus payment methods |
| 21 | `20260625000002_disclaimer` | Versioned disclaimer plus agreements |
| 22–24 | `20260625000003…20260626000001` | Invitations, redemptions, admin listing |
| 25 | `20260629000001_journal_daily_summary` | Daily summary config |
| 26 | `20260701000001_profile_last_active` | Profile last activity |
| 27 | `20260702000001_asset_discovery` | Universe auto-discovery |
| 28 | `20260702000002_journal_periodic_summary` | Weekly plus monthly summaries |
| 29 | `20260713093413_user_testimonials` | Private testimonials, public snapshots, moderation |
| 30 | `20260714000000_remove_persona_add_verified_purchase` | Testimonial purchase proof |
| 31 | `20260722025846_public_journal_success_rates` | Public success-rate aggregates |
| 32–33 | `20260727042144…20260727045554` | Active journal period plus months |
| 34 | `20260728125625_backfill_journal_asset_names` | Asset-name backfill |
| 35 | `20260822000001_engine_hardening` | Engine hardening plus `claim_auto_journal_slot` |
| 36 | `20260829100120_progressive_exit_v4` | Progressive exit plus exact `exit_reason` |
| 37 | `20260830095557_exclude_breakeven_from_public_win_rate` | Breakeven out of public denominator |
| 38 | `20260901000001_engine_v5_signal_episodes` | `journal_signal_states` episodes |
| 39 | `20260930000001_scale_out_public_win_rate` | Public win rate blends v7 partial TPs |
| 40 | `20261019000001_engine_v8_runner` | Engine v8 runner stop and virtual rungs |
| 41 | `20261028000001_journal_integrity` | Integrity guard (`last_observed_at`, `evaluation_checkpoint`, `engine_revision`) |
| 42 | `20261206105450_signal_episode_active_trend` | Persist natural episode snapshot (`trend_at_entry`, `active_trend`, `active_strength`, `active_tier`) |
