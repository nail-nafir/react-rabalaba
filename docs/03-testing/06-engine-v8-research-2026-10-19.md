# Riset engine v8 — 19 Oktober 2026

**Engine v8 menambah gate riwayat dan gate biaya, lalu mengganti exit 50/30/20 dengan runner tangga.** Replay kode produksi menghasilkan 2.878 trade, winrate net 37,8%, expectancy net **+0,046R/trade**, dan PF 1,07. Hasil tahun pertama dan kedua sama sama positif. Engine v7 pada data dan biaya yang sama menghasilkan −0,033R/trade. Aturan dipilih dari eksplorasi pada periode yang sama dengan pengujian, tanpa holdout terpisah, dan Jurnal live belum diaudit. Angka ini dasar keputusan, bukan janji performa.

## Data dan metode

- 43 aset seed, candle 1 jam Yahoo 730 hari (fallback 365 hari) sampai 19 Oktober 2026:
  - Kripto (13): BTC, ETH, BNB, SOL, XRP, DOGE, ADA, AVAX, LINK, LTC, DOT, BCH, NEAR.
  - Saham US (10): AAPL, MSFT, GOOGL, AMZN, NVDA, META, TSLA, AMD, PLTR, INTC.
  - Saham ID (8): BBCA, BBRI, BMRI, TLKM, ASII, BBNI, UNVR, ANTM.
  - Komoditas (5): GC, SI, CL, NG, HG. Forex (7): EURUSD, GBPUSD, USDJPY, AUDUSD, USDCAD, USDCHF, USDIDR.
- `buildDecisionSeries` (timeframe swing, jendela 60 sesi) lalu `replayDecisionSeries` dengan signal episodes: satu posisi per aset, stop diperiksa lebih dulu di dalam candle, gap melewati stop terisi di open, dan konfirmasi close setelah stop naik. Trade `end_of_data` dikeluarkan.
- Biaya per sisi. **Biaya lama** = `BACKTEST_COSTS` (kripto 0,10%, kelas lain 0,05%). **Biaya realistis** = `TRADE_COSTS` (kripto 0,10%, saham US 0,02%, saham ID 0,20%, komoditas 0,02%, forex 0,01%).
- Tahun 1 / Tahun 2 dipisah menurut waktu exit pada 19 Oktober 2025. Winrate net = porsi trade dengan R net > 0.
- Jumlah trade antar varian berbeda karena exit yang lebih cepat membebaskan slot posisi untuk entry berikutnya, dan gate menunda entry.

## Winrate atau return

Aturan entry identik, hanya exit yang berbeda (biaya lama, tanpa gate v8):

| Exit | Trade | Winrate | Rata rata win | Expectancy | PF | Total R |
|---|---:|---:|---:|---:|---:|---:|
| Semua keluar di 1R | 8.928 | 50,1% | 0,88R | −0,122R | 0,78 | −1.086R |
| Keluar penuh di TP1 | 6.497 | 37,5% | 1,58R | −0,095R | 0,86 | −615R |
| v7 scale-out 50/30/20 | 4.982 | 37,5% | 1,63R | −0,067R | 0,90 | −334R |
| Tangga SL tanpa partial | 4.982 | 25,7% | 2,57R | −0,037R | 0,95 | −183R |

Winrate tertinggi justru memberi expectancy terendah. Exit yang memotong profit lebih awal menaikkan winrate, tetapi rata rata win mengecil sementara rata rata loss hampir sama (1,08R sampai 1,13R). Ukuran utama engine sekarang **expectancy net per trade**, dengan PF, drawdown, dan retensi trade sebagai batas.

## Biaya memakan edge

| Biaya realistis, tanpa gate | Trade | Winrate net | Gross R/trade | Net R/trade | PF | Total R |
|---|---:|---:|---:|---:|---:|---:|
| v7 scale-out | 4.982 | 37,7% | +0,046 | −0,033 | 0,95 | −163 |
| Tangga SL tanpa partial | 4.982 | 25,9% | +0,077 | −0,002 | 1,00 | −12 |

Edge gross v7 positif, lalu berubah negatif setelah biaya. Penyebabnya batas `minRiskPct` 0,05% yang mengizinkan stop lebih sempit dari biaya pulang pergi. Trade dengan stop ≤0,5% dari harga: 613 trade, −0,355R/trade (biaya lama). Saham ID paling berat: gross +0,014R, net −0,177R per trade (595 trade), karena biaya 0,20% per sisi.

## Gate biaya dan gate riwayat

**Gate biaya** menahan sinyal bila `2 × TRADE_COSTS × close / risiko > 10%`. Stop minimum efektif: kripto 2%, saham US 0,4%, saham ID 4%, komoditas 0,4%, forex 0,2%. Sweep ambang dijalankan ketika filter strength ≥60 masih diuji (filter itu tidak dipakai di v8):

| Ambang | Trade trail 2,5R | Net R/trade | Total R |
|---|---:|---:|---:|
| 5% | 2.157 | +0,070 | +151 |
| 10% | 2.879 | +0,059 | +171 |
| 15% | 3.174 | +0,045 | +144 |
| 20% | 3.317 | +0,033 | +108 |

Expectancy turun monoton saat ambang dilonggarkan, pada scale-out, trail, dan tangga tanpa partial. Ambang 10% memberi total R tertinggi pada trail dan tangga tanpa partial, dan setara 5% pada scale-out.

**Gate riwayat** menahan sinyal bila EMA50 harian belum terbentuk. Gate tren v7 melewati anchor yang datanya kurang, sehingga aset muda lolos tanpa filter tren harian. Pada replay, gate ini hanya aktif di awal seri data; sasarannya aset discovery yang baru listing, yang tidak ada di sampel ini.

## Exit runner tangga

Semua grade, gate biaya 10%, biaya realistis (gate riwayat baru ikut di parity kode produksi):

| Exit | Trade | Winrate net | Net R/trade | PF | Total R | Tahun 1 / Tahun 2 | Max DD R (saham / komoditas+forex / kripto) |
|---|---:|---:|---:|---:|---:|---|---|
| v7 scale-out | 4.053 | 37,4% | +0,006 | 1,01 | +23 | +0,002 / +0,011 | 50 / 65,3 / 66,2 |
| Chandelier 2,5R | 3.262 | 37,8% | +0,047 | 1,08 | +152 | +0,039 / +0,059 | 39 / 66,7 / 53,8 |
| Tangga, stop satu anak tangga di belakang | 3.870 | 37,5% | +0,031 | 1,05 | +119 | +0,041 / +0,015 | 46,5 / 62,2 / 66,7 |
| **Tangga, stop dua anak tangga di belakang (v8)** | 3.195 | 37,9% | **+0,055** | 1,09 | **+177** | +0,050 / +0,064 | 37 / 66,2 / 45,4 |
| Sama, tetapi 30% di TP1 | 3.195 | 37,7% | +0,072 | 1,12 | +231 | +0,063 / +0,086 | 41,9 / 74,9 / 47,7 |

Varian 30% di TP1 lebih tinggi expectancy-nya, tetapi drawdown lebih dalam di ketiga kelompok dan butuh fraksi baru. V8 memakai 50% di TP1 (`SCALE_OUT_FRACTIONS[0]`) sebagai pengaman modal. Trailing chandelier 2R, 2,5R, dan 3R memberi hasil setara (+0,058R, +0,059R, +0,059R pada sweep strength ≥60), jadi hasilnya tidak bergantung pada satu angka trailing.

Posisi runner lebih lama terbuka. Median durasi 34 sampai 57 candle 1 jam (v7: 27 sampai 42), persentil 95 sebesar 335 sampai 510 candle. Persentil 99 anak tangga tertinggi 9 sampai 13, maksimum TP24.

## Grade bukan ukuran kualitas

Trail 2,5R dengan gate biaya 10%, semua kelas:

| Grade | Trade | Winrate | Net R/trade | Tahun 1 / Tahun 2 |
|---|---:|---:|---:|---|
| C | 1.066 | 39% | +0,046 | +0,037 / +0,062 |
| B | 2.063 | 37% | +0,049 | +0,051 / +0,046 |
| A | 133 | 36% | +0,008 | −0,152 / +0,202 |

Winrate datar di semua grade, dan grade A paling lemah dengan sampel kecil yang tidak stabil antar tahun. Bucket strength v7 dengan gate biaya juga tidak monoton: strength 30–39 −0,053R, 60–69 +0,078R, 80+ −0,065R. Gate strength sempat diusulkan, lalu dibatalkan karena grade C sama baiknya dengan grade B. Grade tetap label tampilan; v8 tidak menahan sinyal berdasarkan grade.

## Telat masuk dan filter entry

Extension = jarak entry ke EMA20 dalam ATR (v7 scale-out, biaya lama):

| Extension | Trade | Winrate | Net R/trade |
|---|---:|---:|---:|
| ≤0,5 ATR | 490 | 36,7% | −0,120 |
| 0,5–1 ATR | 449 | 36,5% | −0,161 |
| 1–1,5 ATR | 628 | 41,1% | −0,070 |
| 1,5–2 ATR | 812 | 35,5% | −0,151 |
| 2–3 ATR | 1.468 | 38,0% | −0,055 |
| >3 ATR | 1.135 | 37,1% | +0,039 |

Entry yang jauh dari EMA20 justru satu satunya kelompok positif. Masalah "telat masuk" bukan extension, jadi tidak ada filter extension di v8. Varian lain pada baseline yang sama (−0,067R):

| Varian | Trade | Net R/trade | Catatan |
|---|---:|---:|---|
| Entry pullback 0,5 ATR, tunggu 6 candle | 5.075 | −0,120 | Melewatkan trade terkuat yang tidak pernah pullback |
| Entry pullback 1 ATR, tunggu 6 candle | 4.579 | −0,116 | Sama |
| Entry pullback 0,5 ATR, tunggu 12 candle | 5.162 | −0,100 | Sama |
| Extension ≤1 ATR | 5.093 | −0,094 | Lebih buruk |
| Ruang struktur ≥1R | 5.633 | −0,149 | Winrate 42,6%, expectancy turun |
| Searah timeframe atas | 3.927 | −0,098 | Lebih buruk |
| Stop 2,5 ATR | 4.523 | −0,047 | Sedikit membaik |
| R:R ≥2 | 3.747 | −0,020 | Membaik, belum diuji di atas baseline v8 |

R:R ≥2 dan stop 2,5 ATR tidak masuk v8. Keduanya kandidat yang layak diuji ulang lewat `CANDIDATES` di atas baseline runner. Konteks benchmark (BTC, IHSG, S&P 500) hanya menurunkan strength dan grade tanpa mengubah arah atau entry, jadi tidak memengaruhi trade Jurnal; perilakunya tidak diubah.

## Saham ID

| Saham ID, biaya realistis | Trade | Winrate net | Net R/trade | Total R |
|---|---:|---:|---:|---:|
| v7 tanpa gate | 595 | 36,8% | −0,177 | −105 |
| Exit v7 + gate biaya | 237 | 34,2% | −0,113 | −27 |
| Runner + gate biaya | 212 | 34,4% | −0,175 | −37 |

Saham ID negatif di semua varian. Gate biaya memangkas 60 sampai 65% trade dan sebagian besar kerugian total. Keputusan: saham ID tetap dijurnal dengan gate biaya, lalu dipantau lewat cohort engine-v8.

## Parity kode produksi

Replay memakai kode yang dikirim (`computeSignal` dengan gate v8 dan `exitMode: "runner"`), semua grade, biaya realistis:

| Kelas | Trade | Winrate net | Gross R/trade | Net R/trade | PF | Total R |
|---|---:|---:|---:|---:|---:|---:|
| **Semua** | 2.878 | 37,8% | +0,091 | **+0,046** | 1,07 | **+131** |
| Kripto | 1.070 | 36,3% | +0,119 | +0,059 | 1,09 | +63 |
| Saham US | 542 | 38,9% | +0,087 | +0,072 | 1,12 | +39 |
| Saham ID | 191 | 35,6% | −0,094 | −0,180 | 0,75 | −34 |
| Komoditas | 499 | 38,7% | +0,069 | +0,042 | 1,07 | +21 |
| Forex | 576 | 39,8% | +0,124 | +0,073 | 1,13 | +42 |

Tahun 1 +0,022R, tahun 2 +0,075R. Dengan gate yang sama, exit v7 menghasilkan +0,003R (3.691 trade) dan tangga tanpa partial +0,024R (3.691 trade). Angka parity lebih rendah dari eksplorasi (+0,055R, 3.195 trade). Perbedaan implementasinya: gate produksi dihitung di close candle keputusan dan sinyal yang ditahan menjadi netral (ikut memengaruhi episode dan reversal), sedangkan eksplorasi mengecek gate di open berikutnya. Per kelas bergeser cukup jauh (kripto +0,115 → +0,059, forex −0,009 → +0,073), jadi angka per kelas masih sensitif terhadap detail aturan.

## Batas

- Periode eksplorasi sama dengan periode uji, tanpa holdout terpisah. Aturan dipilih setelah melihat data yang sama, jadi hasil cenderung optimistis.
- Universe hanya 43 aset seed, tanpa altcoin discovery dan aset muda yang mengisi sebagian besar Jurnal live.
- Hasil terkonsentrasi: pada sweep strength ≥60, 25 dari 43 simbol positif dan tiga simbol terbaik (GC, NEAR, LINK) menyumbang sekitar separuh total R. Tanpa tiga simbol itu total tetap positif (+83,9R).
- Biaya = asumsi retail. Funding, borrow, dan spread saat volatil tidak dimodelkan.
- Jurnal live belum diaudit. Akses baca database produksi tidak diizinkan pada sesi ini; audit bisa dijalankan dari export dengan `npm run gate:compare -- --journal <file>`.
- Validasi forward: bandingkan cohort engine-v8 dengan engine-v7 di Jurnal setelah 2 sampai 4 minggu.

## Perubahan dan validasi

- `ENGINE_VERSION = "engine-v8"`, gate riwayat dan gate biaya di `computeSignal`, `Outlook.suppressedReason` untuk alasan "Ditahan".
- Runner tangga di `follow-trade-model.ts` (Jurnal) dan `backtest.ts` (`exitMode: "runner"`); trade v7 dan pra-v7 tetap memakai aturannya sendiri.
- Cron mengambil riwayat 1 jam sejak entry untuk posisi yang dibuka sebelum candle pertama jendela sinkronisasi (`historyNeeded`), sehingga stop yang sudah naik tidak hilang.
- Migrasi `20261019000001_engine_v8_runner.sql`: constraint anak tangga ≥0 dan rumus win rate publik v8 (50% di TP1, sisa di exit).
- Protokol riset expectancy-first; kandidat 12 Oktober dipensiunkan, baseline `gate:compare` = runner.

Uji regresi mencakup gate riwayat, gate biaya, alasan ditahan, tangga runner termasuk anak tangga virtual, replay riwayat panjang, checkpoint Discord, dan regex migrasi win rate publik.
