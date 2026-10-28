# Integritas jurnal dari branch Astra — 28 Oktober 2026

**Keputusan:** branch `engine-v8-ultra` = `engine-v8-superpower` ditambah ide integritas pencatatan dari `gpt-astra/combined-engine-integrity`. Ide-idenya ditulis ulang di atas kode v8, bukan disalin. Sinyal, entry, exit, dan hasil backtest tidak berubah.

## Kenapa tidak disalin langsung

Astra bercabang dari `main` sebelum v8 ada. Kalau kodenya disalin apa adanya, beberapa bagian bentrok dengan v8:
- `scaleOutLegs` Astra mengembalikan 0 untuk baris v8, jadi bank 25% di TP1 hilang.
- SQL winrate Astra hanya mengenal v7.
- Trigger Astra menolak TP di atas 3 dan memaksa jumlah fraksi runner 0,5, padahal v8 memakai 0,25.
- RPC commit Astra mewajibkan `pending_signal`, sehingga semua insert superpower akan ditolak.

Model entry Astra (masuk di candle pertama setelah publikasi) tidak dibawa. Di uji 164 simbol arena pada 27 Oktober, hasilnya −0,122R per trade di development dibanding +0,055R superpower, dan 112 dari 164 simbol tersangkut pending selamanya.

## Dua bug superpower yang diperbaiki

| Bug | Skenario | Perbaikan |
|---|---|---|
| Trade kedua di episode yang sama | Respons Yahoo kurang candle, sehingga engine memaksa sinyal netral (`dataQuality.ready = false`). `observeSignalEpisode` menghapus `blocked_signal`. Scan berikutnya long lagi dan trade kedua dibuka. Respons tertunda dengan candle keputusan lebih lama memicu hal yang sama | Observasi yang belum siap, basi, atau mundur waktu diabaikan. Kolom baru `journal_signal_states.last_observed_at` |
| TP yang sudah diumumkan hilang | Runner long entry 100, SL 90, TP 110. Scan :30 melihat H111 L99, TP1 tercatat, dan Discord mengumumkan stop pindah ke entry. Scan :00 melihat candle yang sama selesai di L84. Replay dari nol memakai stop awal 90, menutup `initial_stop`, dan TP1 hilang: −1R | Checkpoint `{ candleAt, high, low, milestone }` disimpan bersama milestone TP. Run berikutnya melanjutkan dari checkpoint, sehingga hasilnya `breakeven_stop` di 100, yaitu +0,25R |

Di candle checkpoint, hanya high atau low baru yang bisa memicu TP atau stop. Penurunan setelah checkpoint yang masih di dalam range yang sudah terlihat tidak bisa dilacak dari OHLC, jadi close candle yang sudah selesai yang memutuskan: close melewati stop aktif berarti trade ditutup di stop itu. Trade lama tanpa checkpoint tetap di-replay seperti sebelumnya.

## Pengaman lain

- `claim_auto_journal_slot` hanya berhasil saat jurnal aktif, sehingga pause di tengah fetch tidak lagi menulis apa pun.
- Edge function mengembalikan HTTP 500 kalau ada penulisan jurnal yang gagal. Sebelumnya 200 dengan `ok:false`, yang tercatat sukses di log pg_net.
- Reversal diabaikan kalau candle keputusannya lebih lama dari `last_observed_at`.
- Candle bertimestamp masa depan dibuang saat sync TP/SL.
- Bacaan `journal_signal_states` di cron dipaginasi per 1000 baris (urut `symbol`, `timeframe`). Tanpa itu, state di atas batas 1000 baris PostgREST tidak terbaca, blokir arahnya hilang, dan episode yang sama bisa membuka trade kedua. Temuan crosscheck, bukan dari Astra.
- `buildFollowedTrade` menolak plan yang levelnya tidak berurutan searah trade, atau yang target-nya kurang dari dua.
- `engine_revision`: hash sumber engine (`src/core`, `src/constants`, `src/types`) disimpan per trade lewat `scripts/engine-source.mjs`, define vite, dan `scripts/build-edge.mjs`.
- Jadwal review MSCI diperpanjang sampai Agustus 2028, sesuai PDF resmi MSCI tanggal 12 Agustus 2026.

## Yang sengaja tidak dibawa

| Ide Astra | Alasan |
|---|---|
| R net di jurnal, Discord, dan SQL publik | Angka winrate dan P&L yang dilihat user berubah. Ditunda sampai diputuskan terpisah |
| Trigger anti-ubah data dan RPC commit atomik | Memblokir skrip perbaikan (`find-phantom-closes.mjs`). Trigger "TP tidak boleh turun" ditambah replay superpower bisa membuat scan macet. Bentrok dengan asset-discovery jam 22:30 UTC, dan retry menggandakan waktu fetch melewati timeout 120 detik |
| Kalender BLS | `bls.ics` dijawab 403, dan baris NFP Yahoo yang lengkap malah terhapus |
| Kolektor iShares, IDX, Binance | IDX 403, ETHA 403, Binance 403. Hanya diarsip, tidak tampil di UI |
| Gate Argon | Gagal di uji 25 Oktober |

## Verifikasi

- 539 test lulus, termasuk test baru:
  - snapshot parsial dan tertunda tidak menghapus blokir episode;
  - checkpoint mempertahankan TP1, sehingga trade tertutup +0,25R, bukan −1R;
  - candle checkpoint ditutup lewat close;
  - geometri plan yang salah ditolak.
- tsc, eslint (di luar folder `research.local`), `npm run build`, `npm run build:edge` (tiga bundle identik), dan build Pages Functions lulus.
- Replay penuh 164 simbol (dev dan holdout) menghasilkan 11.397 trade yang identik dengan superpower. Backtest tidak memakai jalur yang diubah.
- Simulasi paginasi dengan PostgREST palsu yang dibatasi 1000 baris membaca 2.345 dari 2.345 state.
- Migrasi `20261028000001_journal_integrity.sql` diuji di PGlite:
  - aman dijalankan dua kali;
  - kolom baru terbentuk;
  - claim berhasil saat jurnal aktif dan ditolak saat di-pause.
- Urutan deploy: migrasi dulu, baru `deploy:auto-journal`, karena cron menulis kolom baru.
