# Uji setup akumulasi order flow — 26 Oktober 2026

**Hasil: tidak ada kandidat yang lolos, engine tidak berubah.** Lihat bagian Hasil.

**Status: pra-registrasi.** Bagian ini ditulis sebelum replay pertama dan tidak diubah sesudahnya. Hasil ditambahkan di bagian akhir.

## Latar belakang

Data flow yang dilaporkan, seperti ETF, COT, 13F, dan net asing, mengikuti harga pada horizon 1 jam. Ini sudah terbukti dua kali:
- gate COT "searah flow" (riset 11 Oktober);
- filter ETF flow E1 (`09-etf-flow-filter.md`).

Riset microstructure menyebut order imbalance (selisih volume beli dan jual agresif) bisa memprediksi return 4 sampai 12 jam. Kandidat di bawah menguji apakah aliran beli agresif yang menumpuk sebelum harga bergerak bisa membuat entry lebih awal dan lebih baik daripada engine v8.

## Data

**Kripto:**
- CVD asli dari Binance **spot**: Σ(taker buy − taker sell) per candle 1 jam.
- Sumbernya arsip resmi `data.binance.vision` (kolom taker buy base volume).
- Live nantinya memakai `data-api.binance.vision`, yaitu pasar yang sama, gratis, tanpa key, dan tidak diblokir ISP Indonesia.
- Simbol yang tidak punya pasangan USDT di Binance spot tidak mendapat entry dari kandidat flow.

**Saham US dan ID:**
- Proksi CVD dari candle 1 jam Yahoo: volume × (2·close − high − low) / (high − low), atau 0 bila high = low.

**Forex dan komoditas:** tidak ikut (volume Yahoo tidak nyata). Untuk kedua kelas ini semua kandidat memakai keputusan v8 apa adanya.

## Kandidat (hanya untuk kripto, US, ID)

| Kode | Aturan |
|---|---|
| C3 (referensi, tidak bisa dipilih) | Breakout Donchian 55 bar dengan tide harian aset searah, plus semua hold v8 (`breakoutDecisions` dari arena). |
| FB | Sama dengan C3, tetapi breakout hanya diambil bila jumlah flow 24 bar terakhir searah breakout (> 0 untuk long, < 0 untuk short). |
| FA | Antisipasi breakout. Long bila CVD kumulatif mencetak tertinggi baru 55 bar, sementara close masih ≤ high tertinggi 55 bar sebelumnya dan close ≥ EMA20. Short simetris. Ditambah semua hold v8 (`passesV8Holds`). |

Veto keramaian top trader (X2) dibatalkan sebelum replay, karena datanya tidak bisa diambil live dari Indonesia maupun dari proxy Cloudflare.

## Protokol

- Basis: engine `engine-v8-superpower` (v8 dengan runner 25% di TP1), exit runner, biaya `TRADE_COSTS`.
- 164 simbol arena (`research.local/arena-2026-10`), development 15 Januari 2025 sampai 14 Mei 2026 dalam 3 fold. Holdout 14 Mei sampai 23 Oktober 2026 hanya deskriptif.
- Kandidat lolos bila, dibanding basis di development, memenuhi semuanya:
  1. Expectancy +0,02R per trade.
  2. Total R tidak turun.
  3. Drawdown tidak naik.
  4. Biaya 2× tidak turun.
  5. Unggul di minimal 2 dari 3 fold.
  6. Trade minimal 50% dari basis.
- FB dan FA juga harus mengalahkan C3 dalam expectancy dan total R di development, supaya terbukti flow yang menambah nilai.
- Periode development ini sudah dipakai beberapa uji sebelumnya, jadi pemenang tetap wajib forward check 2 sampai 4 minggu sesudah deploy.

## Hasil

Replay selesai pada 164 simbol. Untuk 50 dari 52 kripto, CVD spot tersedia. GRASS dan TAIKO tidak punya pasangan spot. GRAM, HYPE, MORPHO, ONDO, dan S baru tercatat di spot setelah 15 Januari 2025.

| Varian | Dev trade | Dev R/trade | Dev total | Dev DD | Biaya 2× | Fold | Status | Holdout R/trade |
|---|---:|---:|---:|---:|---:|---|---|---:|
| Basis v8 | 6.671 | +0,075 | +500R | 246R | +0,031 | +0,095 / +0,138 / −0,023 | referensi | −0,035 |
| C3 breakout | 4.338 | +0,136 | +589R | 216R | +0,091 | +0,157 / +0,213 / +0,011 | referensi (tidak bisa dipilih) | −0,071 |
| FB breakout + flow | 3.771 | +0,121 | +457R | 186R | +0,078 | +0,156 / +0,198 / −0,013 | **gagal** (total R turun, kalah dari C3) | −0,093 |
| FA antisipasi flow | 5.124 | −0,753 | −3.860R | 4.228R | −0,798 | −2,453 / +0,147 / −0,065 | **gagal** | −0,048 |

Per kelas, R per trade dan total di development (dan holdout):

| | Kripto | Saham US | Saham ID |
|---|---|---|---|
| Basis | +0,065 / +224R (holdout +0,075) | +0,025 / +38R (−0,219) | +0,361 / +324R (−0,180) |
| C3 | +0,136 / +317R (+0,045) | +0,118 / +86R (−0,334) | +0,618 / +273R (−0,228) |
| FB | +0,169 / +317R (+0,002) | +0,101 / +70R (−0,287) | +0,419 / +156R (−0,256) |
| FA | −1,550 / −3.835R (+0,079) | −0,043 / −54R (−0,280) | +0,209 / +115R (−0,145) |

Catatan:
- **FA** terpukul satu trade TIA-USD dengan gross −4.130R dari harga Yahoo yang rusak, sama seperti uji G2 sebelumnya. Tanpa outlier itu FA tetap kalah dari basis: +0,053 vs +0,064R per trade, dan total +270R vs +425R.
- **FB** di kripto lebih baik per trade daripada C3 (+0,169 vs +0,136), tetapi total R-nya sama (+317R) dengan trade lebih sedikit. Di holdout FB justru lebih lemah (+0,002 vs +0,045). Filter flow hanya memangkas trade tanpa menambah total hasil.
- **C3** (breakout biasa) kembali unggul di development, seperti di arena 24 Oktober, tetapi lebih buruk di holdout (−0,071 vs −0,035). Ia hanya referensi dan tidak dipilih.

## Keputusan

Tidak ada kandidat yang masuk engine. Order flow (CVD spot Binance untuk kripto, proksi close-location × volume untuk saham) tidak menambah nilai dibanding breakout biasa maupun engine v8. Engine tetap seperti sebelumnya.

Satu-satunya pola yang konsisten adalah breakout Donchian dengan tide (C3), yang unggul di development tetapi tidak di holdout. Ide berikutnya diuji hanya dengan data forward sesudah tanggal ini, tidak dengan periode development yang sama lagi.
