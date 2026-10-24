# Arena engine — Oktober 2026

**Status: pra-registrasi.** Dokumen ini ditulis 24 Oktober 2026 sebelum replay pertama dijalankan. Aturan, parameter, dan kriteria keputusan di bawah tidak boleh diubah setelah hasil terlihat. Hasil ditambahkan di bagian akhir tanpa mengubah bagian lain.

## Latar belakang

Pada Oktober 2026, cohort v7 di Jurnal mencatat 486 trade selesai dengan winrate 32,9% (tanpa impas), −0,099R/trade gross, dan −0,176R net biaya. 76,7% entry terjadi setelah harga sudah lari ≥2 ATR dalam 24 bar.

| Lari 24 bar sebelum entry | Oktober (v7) | September (cohort v5, 924 trade) |
|---|---|---|
| ≥5 ATR | −59R | +53R |

Masuk setelah harga lari ternyata untung di bulan yang searah tren dan rugi di bulan choppy. Filter anti telat yang dipilih dari satu bulan akan overfit. Arena ini membandingkan engine v8 di branch `feat/engine-v8-runner`, rekonstruksi v7, dan tiga challenger berbasis literatur dengan data, biaya, dan exit yang sama.

## Strategi

Semua strategi memakai rangkaian keputusan v8 yang sama (`buildDecisionSeries`), `computeTradingPlan`, `TRADE_COSTS`, signal episodes, dan eksekusi di open bar berikutnya. Kode ada di `scripts/research-strategies.mjs`, dengan parameter terkunci di `ARENA`.

| Nama | Peran | Aturan |
|---|---|---|
| `baseline` | v8 | Keputusan v8 apa adanya, exit runner (50% di TP1, sisa mengikuti tangga stop). |
| `v7` | Referensi, tidak bisa dipilih | Keputusan v8, tetapi hold `cost` dibatalkan (arah = tanda `directionScore`) dan hold `history` diganti trend gate v7 (EMA200 1h dan EMA200 4h). Exit scale-out 50/30/20. |
| `c1-tide` | Challenger | v8, tetapi entry ditahan selama harga sudah lari ≥2 ATR dalam 24 bar searah trade **dan** tide kelasnya berlawanan. Exit runner. |
| `c2-pullback` | Challenger | Holy Grail: ADX(14) ≥ 30 dengan arah DMI. Dalam 5 bar terakhir ada bar yang low-nya ≤ EMA20 (long) atau high-nya ≥ EMA20 (short), lalu close bar sekarang melewati high/low bar itu. Lolos semua hold v8. Exit runner. |
| `c3-breakout` | Challenger | Close di atas high tertinggi (atau di bawah low terendah) 55 bar sebelumnya, dengan tide harian aset itu sendiri searah. Lolos semua hold v8. Exit runner. |

**Tide** dihitung dari hari UTC yang sudah selesai, memakai jendela 60 sesi yang sama dengan produksi:
- Naik: close harian > EMA50 harian dan EMA20 > EMA50.
- Turun: kebalikannya.

Sumber tide:
- **Benchmark kelas** untuk `c1-tide`: BTC-USD (kripto), ^JKSE (saham ID), ^GSPC (saham US).
- **Aset itu sendiri** untuk komoditas dan forex, juga untuk `c3-breakout`.

**Hold v8** untuk challenger: data siap, bukan regime `low_volatility`, EMA50 harian sudah terbentuk, harga di sisi yang benar dari EMA200 1h, EMA200 4h, dan EMA50 harian, serta biaya pulang pergi ≤10% risiko.

Referensi: Daniel & Moskowitz (2016) *Momentum crashes*; Moskowitz, Ooi & Pedersen (2012) *Time series momentum*; Raschke & Connors (1995) *Street Smarts*; Faith (2007) *Way of the Turtle*; Clenow (2013) *Following the Trend*.

## Data dan protokol

**Universe:** `journal_assets` aktif (kripto, saham US, saham ID) ditambah konstanta komoditas dan forex. Candle 1 jam Yahoo 730 hari.

**Window:** 2025-01-15 sampai 2026-10-23 UTC.
- 75% pertama dibagi tiga fold development.
- 25% terakhir menjadi holdout.

**Pengecualian:** simbol dikeluarkan dari perbandingan dan dicatat di `development.json` (`excluded`) kalau:
- histori tidak lengkap sejak awal window;
- parity adapter gagal;
- fetch gagal.

**Seleksi:** ambang yang sudah ada di harness.
- Δexpectancy ≥ +0,05R terhadap baseline, PF ≥ 1,1, drawdown tidak bertambah, retensi trade ≥ 50%.
- Tiap kelas tidak memburuk pada biaya 1× dan 2×.
- Tiga fold stabil.
- Bootstrap mingguan berpasangan.
- Dipilih satu challenger dengan kenaikan expectancy development terbesar. v7 tidak bisa dipilih.

**Holdout dibuka sekali** dan mengevaluasi v8, v7, dan challenger terpilih bila ada.

**Keputusan:**
1. Challenger lolos melawan v8 di holdout → challenger dipakai sebagai engine berikutnya.
2. Kalau tidak, dan v8 tidak lebih buruk dari v7 di holdout (expectancy dan PF) → v8 dipakai.
3. Kalau tidak keduanya → hasil dilaporkan dan pemilik produk yang memutuskan.

**Batas yang diketahui:**
- Holdout (sekitar April–Oktober 2026) beririsan dengan bulan September–Oktober yang sudah dianalisis dari Jurnal live. Pemenang wajib di-forward check ulang dengan data baru 2–4 minggu setelah deploy.
- Universe adalah snapshot hari ini, jadi ada survivorship.
- Biaya adalah asumsi retail.
- Laporan juga memuat tampilan "bisa dieksekusi": short saham ID hanya untuk daftar short selling BEI (ASII, BBCA, BRPT, BUMI, INDF). Tampilan ini tidak dipakai sebagai kriteria seleksi.

## Laporan

Untuk tiap strategi, laporan memisahkan:
- kelas aset dan arah;
- tide (searah, berlawanan, tidak diketahui);
- setengah tahun;
- regime dan grade;
- alasan keluar;
- status bisa dieksekusi.

Masing masing dengan biaya 1× dan 2×. Parity v7 live membandingkan replay v7 dengan Jurnal v7 sejak 1 Oktober 2026 pada simbol yang sama.

## Hasil

### Development (2025-01-15 sampai 2026-05-14)

Run penuh: 207 simbol di universe, 166 dipakai, 41 dikeluarkan karena histori belum lengkap di awal window, dan 3 gagal fetch. Angka di bawah sudah net biaya realistis (`TRADE_COSTS`), dihitung dalam R per trade.

| Strategi | Trade | Winrate | Net R/trade | PF | Total R | DD | Status |
|---|---:|---:|---:|---:|---:|---:|---|
| v8 (baseline) | 6.401 | 36,6% | −0,002 | 1,00 | −10 | 302R | referensi |
| v7 | 9.817 | 37,7% | −0,043 | 0,94 | −419 | 497R | referensi (v8 vs v7: belum lolos ambang +0,05R) |
| `c1-tide` | 5.870 | 37,4% | −0,003 | 1,00 | −16 | 314R | gagal |
| `c2-pullback` | 3.702 | 33,7% | −0,025 | 0,96 | −93 | 301R | gagal |
| `c3-breakout` | 3.766 | 39,3% | +0,065 | 1,10 | +245 | 243R | gagal |

Per kelas, v8 dibanding v7:

| Kelas | v8 | v7 |
|---|---:|---:|
| Kripto | +0,006R | −0,029R |
| Saham US | −0,077R | −0,078R |
| Saham ID | +0,210R | +0,009R |
| Komoditas | +0,067R | +0,002R |
| Forex | −0,247R | −0,199R |

Interval bootstrap 95% untuk selisih expectancy v8 terhadap v7 adalah [−0,032; +0,129]R.

**Kenapa challenger gagal:**
- `c3-breakout` paling unggul dan stabil di ketiga fold (+0,101/+0,082/+0,006R melawan v8 +0,013/+0,004/−0,023R). Tetapi PF pada biaya 2× hanya 1,03 (ambang 1,1), saham US dan ID tidak memenuhi syarat per kelas, dan interval bootstrap [−0,022; +0,155]R masih mencakup nol.
- `c1-tide` setara v8.
- `c2-pullback` lebih buruk.

**Seleksi:** tidak ada challenger terpilih. Sesuai pra-registrasi, holdout hanya mengevaluasi v8 dan v7.

### Insiden holdout

Run pertama sudah selesai menghitung holdout, tetapi crash saat menulis `holdout-trades.json` (`Invalid string length`). Penyebabnya, setiap trade pass holdout ikut membawa seluruh array candle simbolnya lewat spread `...item`. Bug ini sudah ada sejak harness v8.

Belum ada angka holdout yang ditulis atau dicetak sebelum crash. Ledger sudah mencatat seleksi (`candidate: null`, evaluasi baseline dan v7).

Perbaikan:
- Trade kini hanya membawa metadata simbol.
- `holdout.json` ditulis lebih dulu.
- Mode `--resume-holdout` menjalankan ulang seleksi yang identik dengan isi ledger, memakai protokol, universe, sumber Jurnal, dan chart cache dari studi yang sama, tanpa seleksi ulang.

### Holdout (2026-05-14 sampai 2026-10-23)

Dijalankan lewat `--resume-holdout` dengan seleksi yang identik dengan isi ledger, pada 166 simbol.

| Strategi | Trade | Winrate | Net R/trade | PF | Total R | DD |
|---|---:|---:|---:|---:|---:|---:|
| v8 | 2.266 | 36,8% | −0,040 | 0,94 | −90 | 253R |
| v7 | 3.490 | 36,8% | −0,060 | 0,91 | −208 | 364R |

Pada biaya 2×, v8 −0,085R dan v7 −0,129R. Interval bootstrap 95% selisih expectancy v8 terhadap v7 adalah [−0,084; +0,124]R.

Status harness "failed", karena ambang +0,05R dan PF 1,1 tidak tercapai. Namun langkah 2 aturan keputusan pra-registrasi terpenuhi: v8 tidak lebih buruk dari v7, baik pada expectancy maupun PF.

| Kelas | v8 | v7 |
|---|---:|---:|
| Kripto | +0,045R | −0,032R |
| Saham US | −0,194R | −0,137R |
| Saham ID | −0,131R | −0,036R |
| Komoditas | −0,004R | −0,063R |
| Forex | −0,166R | −0,159R |

**Temuan deskriptif v8:**
- Long +0,085R (PF 1,13), short −0,193R.
- Searah tide +0,098R (1.234 trade), berlawanan tide −0,204R (1.032 trade).
- Aturan "hanya searah tide" tidak dipilih dari angka holdout ini. Aturan itu baru boleh diuji di data forward.

**Tampilan bisa dieksekusi** (short saham ID hanya untuk daftar BEI): v8 −0,041R (2.132 trade), v7 −0,078R (3.161 trade).

**Parity v7 live** (1–23 Oktober 2026, gross): Jurnal 396 trade −0,145R, replay 390 trade −0,187R. Untuk kripto, 227 vs 231 trade dan −0,328R vs −0,343R. Simulator mengikuti robot live.

### Keputusan

**v8 menjadi engine berikutnya.** Kedua engine masih negatif di rezim April sampai Oktober 2026. v8 mengurangi kerugian (−90R vs −208R) dan drawdown (253R vs 364R).

Forward check dilakukan 2–4 minggu setelah deploy:
- bandingkan cohort `engine-v8` dengan `engine-v7` di Jurnal;
- jalankan arena baru hanya pada data setelah deploy, untuk menguji `c3-breakout` dan hipotesis "hanya searah tide".
