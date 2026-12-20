# RabaLaba · Panduan agen

Terminal riset kripto, saham AS/Indonesia, komoditas dan valas. Jurnal simulasi bersama tanpa order broker.
React/Vite dan Cloudflare Pages (web, `/api/`). Supabase untuk login, Postgres, izin dan otomasi.

- Untuk `/graphify`, dahulukan **graphify** (`~/.Codex/skills/graphify/SKILL.md`) atau instruksi terpasang.
- Cek `git status --short`. Jaga edit pengguna termasuk berkas baru/staged. Baca fungsi, pemanggil dan tes.
- Lindungi token, isi `.env`, kunci server, webhook privat dan data pengguna, termasuk di log/contoh.
- **Efisiensi token** — Pakai konteks. Baca ulang hanya bagian terkait bila perlu atau berubah.
- **Pemeliharaan AGENTS.md** — Tiap edit kode, otomatis koreksi panduan terkait dan laporkan. Cek contoh rumus di browser/jurnal/backtest.
  - Verifikasi **5.500–6.000 token** (`tiktoken`, `o200k_base`) dan maksimal **250 baris** tiap revisi. Tanpa dokumen tambahan atau `docs/`.

## Menjalankan proyek

- Node.js, `npm ci` di akar repo. Bila belum ada, buat `.env` dari [.env.example](.env.example). Isi VITE_SUPABASE_URL dan VITE_SUPABASE_PUBLISHABLE_KEY proyek dev.
- `npm run dev` → `/terminal/market` (bisa mengakses penyedia). `npm run wrangler` → Pages port 8888, [binding AI](wrangler.toml) Copilot jarak jauh.
- `npm run build` (TypeScript + Vite), `npm run preview` (sajikan `dist/`). Lihat [skrip proyek](package.json).

## Peta kode

`src/main.tsx` → `src/app/{providers,router}/index.tsx` → `src/pages/` → `src/features/`. Alias `@/` = `src/`. Cari simbol dengan `rg`.

| Tugas | Mulai di | Tes (`tests/*.test.mjs`) |
|---|---|---|
| Harga | [Terminal](src/pages/terminal.tsx), asset-signal-table.tsx, useScreenerUniverse | screener-universe, proxy |
| Sinyal | [computeSignal](src/core/engine/signals.ts), [indikator](src/core/engine/indicators.ts) | signal-engine, signal-suppressed, regime-engine, indicators-edge-cases |
| Grafik/rencana | [Dialog aset](src/features/trading-plan/components/asset-detail-dialog.tsx) | chart-indicators, trade-setup-model, engine-research |
| Jurnal | JournalTerminalContent, [posisi](src/features/follow-trade/) | signal-episode, follow-trade-model, journal-period, public-journal-success-rates |
| Otomasi | [Keputusan](src/core/automation/), [handler Deno](supabase/functions/) | auto-journal-core, daily-summary, alerts, asset-discovery-core |
| Akun | useAuth, [admin](src/app/layouts/admin-layout.tsx), [pengelolaan](src/features/management/) | premium-trial, auth-redirect, testimonial-schema, journal-assets-management |
| Lainnya | [Chat](src/features/chat/), [kalender](src/features/economic-calendar/), [kalkulator](src/features/learn/model/calculator-model.ts) | chat, calendar, calculator |

- [Redux](src/store/index.ts) untuk sesi/filter/UI, TanStack Query untuk server/cache. Sertakan ID akun pada kunci privat.
- Jaringan di `src/services/api/` atau handler, adapter → UnifiedAsset. Jaga `src/core/` murni.
- Pakai `src/components/`, token Tailwind di `src/index.css`, berkas kebab-case, komponen PascalCase, hook `use-*.ts`.
- Sinkronkan [terjemahan](src/assets/locales/) `id.json`/`en.json`. Uji memuat, kosong, gagal dan akses terbatas.

## Jalur harga dan cache

- Gratis/awal, komoditas dan valas memakai konstanta. Akses aktif kripto/saham memakai journal_assets. Pertahankan hasil kosong, tampilkan galat. Favorit akun di user_favorites.
- useMarketData → [Yahoo](src/services/api/yahoo-finance.ts) → adaptYahooChart → enrichAsset → applySignalEpisode.
- Hapus duplikat simbol. Cari `?symbol=` sebelum filter, `?trade=<id>` lintas periode bila perlu (RLS).
- Acuan perubahan kripto = close terakhir pada/sebelum 24 jam lalu, cadangan metadata. Aset lain mengutamakan close sesi lalu.

Interval browser (QueryClient) bawaan 5 menit, harga per simbol/rentang/interval 30 menit, jurnal/episode 1 menit, rasio publik 5 menit.

| [Cache proxy](functions/api/_shared/proxy.ts) terpisah (`/api/`) | Sumber | Segar | Ekstra saat gagal |
|---|---|---|---|
| yahoo chart/screener | Yahoo | 30 menit | 6 jam |
| yahoo quoteSummary | Fundamental saham | 6 jam | 48 jam |
| yahoo search, crypto-derivatives | Yahoo, Hyperliquid | 5 menit | 1 jam |
| calendar/{fed,yahoo} | Fed, Yahoo | 30 menit | 6 jam |
| etf-flows, crypto-sentiment | TFTC, Alternative.me, DefiLlama | 1 jam | 24 jam |
| cot | CFTC | 12 jam | 7 hari |

- [Vite](vite.config.ts) melayani enam pola data tanpa cache Edge. fetchDominance langsung dari CoinGecko.
- Kalender = rilis bulanan + MSCI statis. Cek WIB. availableCalendarData menyembunyikan acara jika pemeriksaan sumber lewat 6 jam 30 menit.
- [Copilot](functions/api/chat.ts) `POST /api/chat` memvalidasi sesi Supabase. Maks 32 KiB/request, konteks 24 KiB, 20 pesan, 2.000 karakter/pesan, 16.000 total.
- [SSE](src/features/chat/chat-stream.ts) hingga `[DONE]`, putus dini → incomplete. Uji kalkulasi dan pencarian pasar dengan data sintetis.

## Dari harga ke sinyal

- normalizeYahooCandles menyelaraskan indeks OHLCV, mengurutkan dan menggabungkan duplikat. Adapter perlu requirePhysical, pemantauan perlu waktu valid.
- closedCandlesForSignal memilih lilin selesai. Keputusan di close (bisa lebih awal saat sesi berakhir). Entri di open pertama ≥ max(waktu tutup, waktu buka + interval) lilin keputusan. Tanpa eksekusi, kandidat bisa tanpa rencana.
- Yahoo dalam detik. quoteTime, decisionCandleClosedAt, executionCandleOpenAt dan followedAt dalam milidetik. [Mapper](src/core/trade/journal-mapper.ts) jurnal → ISO.

### Skor dan arah

| [Preset](src/constants/timeframes.ts) (min 120 lilin) | Data | Ambang ± | Faktor interval atas |
|---|---|---|---|
| scalp | 1d/5m | 0,40 | 12 |
| swing (default jika tak cocok) | 60d/1h | 0,30 | 4 |
| position | 6mo/1d | 0,30 | 5 |

Tren swing memakai 4 × 1 jam utuh. Grafik 4 jam (resampleChartTimeframe) boleh parsial tanpa mengubah preset.

- calculateEMA dimulai dari SMA(n), lalu `EMA += (close−EMA)×2/(n+1)`. Data kurang → close terakhir atau 0. MACD = EMA12−EMA26, histogram = MACD−EMA9(MACD).
- RSI14 Wilder = 100−100/(1+avgGain/avgLoss). StochRSI = 100×(RSI−min)/(max−min) atas 14 RSI. Datar → 50. Ambang 30/70 dan 20/80 sesuai tren.
- ATR14 Wilder atas max(high−low, abs(high−close lalu), abs(low−close lalu)). ATR% = 100×ATR/close.
- Bollinger = SMA20 ± 2σ populasi. Lebar (%) = 100×(atas−bawah)/SMA20. Lebar nol → %B 0,5.
- Arah OBV 10 lilin = Σ(volume × tanda perubahan harga)/Σvolume. Naik > 0,10, turun < −0,10, sisanya atau total nol datar.
- volumeReliable gagal jika tak ada volume positif atau > 30% dari maksimal 50 sampel terakhir ≤ 0 atau tak valid. Uji 15/50 nol (andal), 16 (gagal). Lonjakan perlu volume andal dan volume kini > 1,5 × SMA20 volume sebelumnya > 0.

Skor kelompok = jumlah kontribusi bertanda dibagi maksimum, batasi ±1. Jika close > EMA20 dan EMA20 < EMA50, kontribusi +1,5×0,33.

| Kelompok | [Bobot](src/constants/signals.ts) | Maks | Dasar |
|---|---|---|---|
| Tren | EMA 1,5, MACD 1, ADX/DMI 1 | 3,5 | 40% |
| Momentum | RSI 1, StochRSI 0,5, divergensi RSI 1 | 2,5 | 30% |
| Volatilitas | Bollinger 0,75, pantulan Fibonacci 1 | 1,75 | 20% |
| Volume | arah OBV 0,5, lonjakan 0,75 | 1,25 | 10% |

Tren berarah perlu ADX14 ≥ 20. Naik jika `close > EMA20 > EMA50` dan `+DI > −DI`, turun jika keduanya terbalik. Sisanya sideways.

| classifyRegime | Syarat pertama cocok | Pengali sesuai urutan kelompok |
|---|---|---|
| low_volatility | Lebar Bollinger < 3%, ADX < 20 | 1 / 1 / 1 / 1 |
| trending | ADX ≥ 25 | 1,5 / 0,8 / 0,8 / 1 |
| high_volatility | ATR% ≥ ambang tinggi (langkah 6) | 1 / 0,6 / 1,2 / 1 |
| ranging | Sisanya | 0,5 / 1,5 / 1,5 / 1 |

1. combineDirectionScore = Σ(skor × bobot)/Σbobot. Bobot = dasar × pengali, nol untuk volume tak andal.
2. Tren interval atas siap dan berarah → skor searah ×1,15 (batasi ±1), berlawanan ×0,5.
3. Siap dan skor ≥ ambang → long, ≤ −ambang → short. Sisanya termasuk data kurang → neutral.
4. strength = round(abs(directionScore)×100). Data kurang → kurangi 20, batasi 0–25. Tier A ≥ 80, B 60–79, lainnya C.
5. calculateRisk sebelum penyesuaian acuan. Tiap kondisi menambah 2 (data kurang, lawan tren, kekuatan < 50) atau 1 (netral, kekuatan 50–74, volume tak andal, sinyal berarah dengan volume andal tanpa lonjakan).
6. ATR sedang/tinggi (+1/+2) mulai 2,5%/5% kripto, 1,8%/3,5% komoditas, 1,2%/2,5% lainnya.
7. Risiko low jika poin ≤ 1 dan kekuatan ≥ 75, lalu medium jika poin ≤ 3 dan kekuatan ≥ 50, sisanya high.

### Mengapa strength 85 bisa netral?

Strength mengukur keselarasan teknis. Jangan tafsirkan sebagai peluang laba. Cek `outlook.signal`.

| suppressedReason (berurutan) | Kondisi |
|---|---|
| countertrend | Lawan tren tanpa divergensi RSI pendukung dan skor absolut < 0,6 |
| chop | low_volatility |
| history | EMA50 harian belum siap. deriveTrendAnchors membuang hari UTC terakhir sebelum menghitung 50 penutupan harian. |
| trend | Close melawan salah satu EMA tersedia (200 dasar, 200 interval atas, 50 harian) |
| cost | Jarak stop ≤ 0 atau 2 × tarif per sisi × close > 10% jarak stop |

- TRADE_COSTS per sisi 0,10% kripto, 0,20% saham Indonesia, 0,02% saham AS/komoditas, 0,01% valas. Uji di close, hitung ulang rencana di open eksekusi.
- enrichAsset memakai BTC untuk kripto lain, IHSG (Indonesia), S&P 500 (AS). Skor ≥ 0,30 → risk_on, ≤ −0,30 → risk_off. Indeks netral → cek USD/IDR (Indonesia), VIX dan DXY (AS).
- Melawan acuan → applyBenchmarkDerate mengalikan skor dan kekuatan dengan 0,6. Bulatkan kekuatan, hitung ulang tier, jaga arah.
- Akumulasi, kekuatan relatif dan fundamental hanya informatif. Tabel/pemindaian memakai `applyOptionalOverlays: false`. Pisahkan skor pasar dan aset.

useSignalEpisodeStates → applySignalEpisode per simbol dan canonicalTimeframe. Hanya active menampilkan rencana.

| signalStatus | Arti |
|---|---|
| active | Pakai arah dan rencana tersimpan valid. Utamakan tren, kekuatan dan tier entri valid. LONG bisa sideways. |
| pending | Kandidat tanpa episode aktif maupun blokir searah. LONG 85 netral menunggu jurnal. |
| blocked | Arah lama diblokir setelah tutup. |
| unavailable | Pembacaan belum berhasil, analisis hilang, kunci berbeda atau rencana aktif tak valid. |
| neutral | Tanpa arah mentah maupun episode aktif. Cek kesiapan dan penahanan. |

## Rencana dan kalkulator

1. computeTradingPlan memakai ATR positif, cadangan 3% entri kripto atau 1,5% lainnya. Buffer = max(0,25 ATR, 0,001 entri).
2. SL LONG = min(entri−1,5 ATR, swing low−buffer), SHORT = max(entri+1,5 ATR, swing high+buffer). Cadangan swing → support/resistance → stop ATR.
3. r = abs(entri−SL awal), batasi 0,05–12% entri kripto atau 0,05–8% lainnya. RR = jarak struktur target/r, maks 4. Jika hilang atau < 1, pakai 2 bila ADX > 30, 1,75 bila > 25, sisanya 1,5.
4. TP1–3 = entri ± r×(RR+k) dengan k = 0, 1, 2 (LONG +, SHORT −).
5. LONG saham AS 100, ATR 2, swing 98,5–109 → buffer 0,5, SL min(97, 98) = 97, r = 3, RR = 9/3, TP 109/112/115.

- `risk-calculator.tsx` memakai 104 lilin simulasi. Ganti USD/IDR mereset contoh tanpa konversi. Modal, risiko dan harga positif. Input IDR: titik ribuan valid, koma desimal. LONG `SL < entri < TP`, SHORT terbalik.
- calculateTradingMetrics → unit = modal × risiko% / 100 / r, RR = abs(TP−entri)/r. Impas tanpa biaya 100/(1+RR) persen.
- Contoh kalkulator. Modal 1.000, risiko 1%, entri/SL/TP 100/95/115 → 2 unit senilai 200, potensi laba 30, impas 25%. Setelah n rugi beruntun tersisa `modal × (1−f)^n`, fraksi risiko f dibatasi 0–0,99.

## Siklus jurnal simulasi

runAutoJournal memutuskan. [Handler](supabase/functions/auto-journal/index.ts) memuat, menulis dan mengirim notifikasi.

1. Lewati kuotasi tanpa waktu, > 90 menit lalu atau > 5 menit ke depan.
2. Sinkronkan posisi terbuka. Posisi sebelum jendela → historyNeeded. Tunda jika riwayat bertanggal kurang.
3. [evaluateFollow](src/core/trade/follow-trade-model.ts) mengecek stop sebelum TP. Gap melewati stop → pakai open. Stop baru setelah TP berlaku di lilin sama bila close final mencapai/melewatinya. Jaga evaluation_checkpoint saat baca ulang.
4. Pembalikan sah bisa menutup sisa di close terverifikasi. Netral saja tidak menutup.
5. Setelah tutup, blokir arah lama hingga observasi netral siap dan berurutan. Arah lawan boleh langsung masuk jika lolos.
6. Entri perlu simbol layak, kunci bebas, usia keputusan 0–15 menit (0–45 saham Indonesia/komoditas). Keputusan ≤ eksekusi ≤ sekarang + 5 menit.
7. buildFollowedTrade perlu waktu eksekusi valid dan level positif. LONG `stop < entri < TP1 < TP2`, SHORT terbalik. TP3 opsional.
8. Simpan versi, revisi, tren, kekuatan, tier entri. Sinkronkan `journal_signal_states` setelah tulis sukses. Maksimal satu posisi terbuka per simbol/interval.

### P&L lintas versi

computePnl per engine_version. Gerak = Σ(porsi × (keluar−entri)), balik tanda untuk SHORT. Sisa di harga kini/akhir. P&L% = 100×gerak/entri. `R = gerak/abs(entri−SL awal)` meski stop bergeser. Impas ±entri × 10⁻⁹.

| Versi | Porsi keluar | LONG 100, SL 97, TP1 109 lalu sisa di 100 (kotor) |
|---|---|---|
| Pra-v7 | 100% di harga akhir | 0% · 0R |
| v7 tiga TP | 50/30/20% di TP1/2/3, sisa bisa keluar dini | 4,50% · 1,50R |
| v8+ | 25% TP1, 75% stop/pembalikan | 2,25% · 0,75R |

- V8 meneruskan selisih dua TP terakhir. Stop di entri setelah TP1/2 lalu dua tingkat di belakang. Status sl bisa untung, cek exit_reason dan highest_tp_reached.
- TP4 118 → stop TP2 112. Sisa keluar di 112 → 0,25×9 + 0,75×12 = 11,25 per unit, **11,25% atau 3,75R kotor**.

### Statistik dan backtest

- useJournalTrades memuat semua posisi terbuka. closed_at lintas periode saat `history` (default). Terminal `active` memakai [blok WIB](src/features/journal/model/journal-period.ts) 1/3/6/12 bulan `[awal, akhir)`. Reset memajukan awal tanpa menghapus data. Uji reset dan ganti bulan.
- Dashboard 1D/1W/1M/ALL dalam periode aktif. [Publik](supabase/migrations/20261019000001_engine_v8_runner.sql) per simbol sepanjang riwayat. Win rate keduanya = 100×menang/(menang+kalah). avgR termasuk impas. Uji SQL dan rekap saat P&L berubah.
- useAssetBacktest aktif ≥ 150 lilin, kunci simbol/interval baku/dataUpdatedAt. backtest.worker.ts memilih runner, fungsi langsung default progressive.
- [buildDecisionSeries](src/core/engine/backtest.ts) melihat hingga lilin i. replayDecisionSeries masuk/berbalik di open i+1, tutup sisa sebagai end_of_data.
- Biaya/porsi = (entri+keluar) × tarif per sisi × fraksi. Contoh TP4 → 0,04225/unit, 3,75−0,04225/3 ≈ **3,736R bersih**.
- winRate backtest (0–1) = transaksi R bersih positif / semua transaksi termasuk impas. expectancy = rata-rata R bersih. maxDrawdownR = penurunan terbesar dari puncak R kumulatif.
- profitFactor = ΣR positif/abs(ΣR negatif). Tanpa rugi → ∞ jika laba, selain itu 0.
- calibrateConfidence minimal 30 transaksi per tier/kondisi, kurang → null. Samakan periode, aset, versi, biaya dan mode keluar. Pisahkan evaluasi dari penyetelan.
- `npm run gate:compare` bisa membaca jurnal dengan kredensial server dan mengakses sumber eksternal.

## Data, akun dan izin

Cek [migrasi](supabase/migrations/) berurutan, RLS, RPC dan trigger terbaru. Publishable key di browser, service role hanya di server.

| Data | Kontrak |
|---|---|
| profiles | user_id → Supabase Auth. Akses menurut tier, akhir trial, blokir dan peran. |
| access_codes → code_redemptions | Segarkan profil setelah RPC redeem_access_code. |
| invitations → invitation_redemptions | redeem_invitation cek akun dan kuota. Premium permanen bebas kuota baru. |
| disclaimer → disclaimer_agreements | useDisclaimer per versi dan akun. Tamu lokal. |
| subscription_plans, payment_methods | Katalog publik dikelola admin. Cek aktivasi di profil. |
| testimonial_submissions → featured_testimonials | Privat, slot publik 1–6. Edit konten mencabut publikasi → pending. |
| journal_assets, journal_settings | Simbol aktif manual/otomatis. id=true mengatur jadwal, periode, penanda eksekusi. |
| journal_trades, journal_signal_states | Posisi dibatasi RLS. Episode dan get_public_journal_success_rates publik. |

- useAuth menyinkronkan sesi, menyegarkan cache saat verifikasi ulang. Uji logout/ganti akun tanpa sisa data privat.
- Tabel admin → useTablePagination. Debounce pencarian aset/pengguna 100 ms. Tunggu daftar aset, pembuat dan semua harga (useMarketDataStatus). Sel terlihat membaca cache, refresh mempertahankan baris.
- Statistik admin (useJournalActivity) = posisi sebelum awal bulan lokal + opened_at sejak itu.
- usePremiumAccess membatasi detail jurnal ke premium/trial aktif tanpa blokir. [SQL](supabase/migrations/20260623000005_admin_block_and_delete_user.sql) memakai jam DB untuk trial. Bedakan tier dari peran admin/owner.
- Migrasi baru `YYYYMMDDHHMMSS_nama.sql`. Selaraskan [tipe klien](src/services/supabase/database.types.ts), [jurnal](src/types/journal.ts), mapper, handler, kueri dan tes. Uji baris lama.

## Supabase Edge dan jadwal

[Fungsi Deno](supabase/config.toml) → authorizeCronRequest. Rahasia Vault cron harus cocok dengan CRON_SECRET. `force: true` perlu sesi admin/owner tanpa blokir.

| Fungsi | SQL lokal (asumsi UTC) | Cek journal_settings |
|---|---|---|
| [auto-journal](supabase/schedule-auto-journal.sql) | Menit 00/30 | enabled, interval_minutes sejak tengah malam WIB, market_hours_only, lalu claim_auto_journal_slot untuk cron |
| [daily-summary](supabase/schedule-daily-summary.sql) | Tiap jam tepat | Jam WIB, hari kirim, klaim harian/mingguan/bulanan terpisah. Acuan mundur 10 menit. |
| [asset-discovery](supabase/schedule-asset-discovery.sql) | 22.30 (05.30 WIB esok) | discovery_enabled, klaim harian WIB. Peringkat Hyperliquid dan Yahoo. |

- market_hours_only mengikuti hari kerja 09.30–16.00 New York dan 09.00–15.00 Jakarta, tanpa kalender libur. Valas/komoditas melewati akhir pekan UTC. Kripto selalu aktif.
- Pantau posisi meski simbol nonaktif. Acuan konteks tidak otomatis layak entri.
- [Rekap Discord](src/core/automation/alerts.ts) menjumlahkan persentase posisi tertutup tanpa bobot modal. Cek results per jenis. Periode kosong bisa tanpa pesan.

### Uji risiko lokal dengan data sintetis

1. asset-discovery mengabaikan galat baca posisi. Uji agar planDiscovery tidak menonaktifkan simbol otomatis lama dengan posisi terbuka.
2. daily-summary memakai `openRows ?? []` setelah klaim. Galat bisa menyamarkan posisi lama sebagai periode kosong. Uji pelepasan klaim.
3. Episode browser tanpa paginasi, cron per 1.000 baris. Respons terpotong → posisi aktif bisa pending. Uji urutan stabil 999/1.000/1.001 baris.
4. Rekap mengambil harga tiap simbol terbuka, formatter hanya memakai jumlah posisi. Bandingkan hasil dengan/tanpa floatingPct.

## Diagnosis, pengujian dan rilis

- Harga lama → cek quoteTime, dataUpdatedAt, header `X-Rabalaba-{Cache,Checked-At,Upstream-Status,Stale-Reason}`, 429, 5xx dan jaringan.
- Jurnal macet → cek `cron.job_run_details`, HTTP, skipped, usia keputusan dan emitError. Penulisan bisa parsial. Cocokkan progressed, closed dan emitted dengan DB sebelum mengulang.
- Notifikasi → bandingkan alerts_total dan alerted. Cek DISCORD_WEBHOOK_URL tanpa mencetak nilai. Pisahkan tujuan uji dan produksi.
- Tes terarah `node --test tests/signal-episode.test.mjs`. Tiap edit kode jalankan `npm test`, `npm run lint` dan `npm run build`.
- Uji LONG/SHORT, stop+TP satu lilin, gap, baca ulang, data usang, posisi lama, tamu, batas trial, premium, blokir dan admin.
- Browser dan Edge berbagi `src/core/`. Jaga [edge-engine.ts](src/core/edge-engine.ts) bebas React, DOM dan jaringan. Setelah perubahan jalankan `npm run build:edge`. Jangan edit/commit tiga `_engine.mjs` hasilnya.
- [ENGINE_REVISION](scripts/engine-source.mjs) mencakup nama dan isi semua .ts di `src/core`, `src/constants` dan `src/types` termasuk komentar. Adapter `src/services/` di luar hash.
- Deploy, SQL dan pemicu manual hanya jika diminta. Cek target `deploy:*`, SQL jadwal, cadangan dan uji migrasi. Skema dahulu, lalu fungsi. Pages memakai `dist/` dan `functions/`.
- Tinjau diff, tautan, simbol dan perintah. Laporkan tes dan batasnya. Verifikasi RLS, cron, webhook dan data produksi terpisah.
