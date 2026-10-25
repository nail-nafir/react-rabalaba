# Uji ETF flow sebagai filter sinyal kripto — 26 Oktober 2026

**Hasil: gagal, jadi ETF flow tetap tampilan saja.** Filter "searah aliran dana ETF" menurunkan expectancy kripto di development dari +0,065R jadi −0,038R per trade. Kartu makro tetap menampilkan net flow ETF BTC dari TFTC, tetapi sinyal tidak berubah.

## Data

- Net flow harian ETF spot Bitcoin AS dari TFTC (`tftc.io/bitcoin-etf-flows/data.json`, CC BY 4.0, gratis tanpa key). Ada 714 sesi sejak 11 Januari 2024. Datanya disusun dari SoSoValue dan dari tabel Farside atas disclosure penerbit.
- Point-in-time: flow hari D dianggap baru diketahui pada D+1 06:00 UTC, karena TFTC sync tiap malam ET.
- Revisi historis TFTC tidak bisa direkonstruksi. Angka yang dipakai adalah versi 22 Oktober 2026.

## Protokol (dikunci sebelum replay)

- Basis: engine branch `engine-v8-superpower` (v8 dengan runner 25% di TP1).
- Kandidat tunggal E1: untuk aset kripto, long ditahan bila jumlah net flow 5 sesi terakhir < 0, dan short ditahan bila > 0. Kelas aset lain tidak berubah.
- 164 simbol arena (`research.local/arena-2026-10`), biaya `TRADE_COSTS`, development 15 Januari 2025 sampai 14 Mei 2026 dibagi 3 fold. Holdout 14 Mei sampai 23 Oktober 2026 hanya deskriptif.
- Lolos bila semua terpenuhi dibanding basis:
  1. Expectancy naik minimal +0,02R.
  2. Total R tidak turun.
  3. Drawdown tidak naik.
  4. Biaya 2× tidak turun.
  5. Unggul di minimal 2 dari 3 fold.
  6. Trade minimal 50% dari basis.

## Hasil

| | Basis | E1 (searah ETF flow) |
|---|---:|---:|
| Dev trade (semua aset) | 6.671 | 6.046 |
| Dev R/trade | +0,075 | +0,028 |
| Dev total | +500R | +170R |
| Dev drawdown | 246R | 275R |
| Dev biaya 2× | +0,031 | −0,017 |
| Fold (R/trade) | +0,095 / +0,138 / −0,023 | +0,009 / +0,033 / +0,042 |
| Kripto dev: trade, R/trade, total | 3.427, +0,065, +224R | 2.802, −0,038, −106R |
| Kripto holdout: trade, R/trade, total | 1.294, +0,075, +98R | 924, +0,103, +95R |

Status: **gagal** (expectancy, total R, drawdown, biaya 2×, fold).

Holdout kripto per trade sedikit lebih baik, tetapi total R-nya tetap lebih rendah, dan holdout tidak ikut memutuskan. Hasil ini sejalan dengan riset 11 Oktober: gate COT "searah flow" justru yang terburuk, karena aliran dana mengikuti harga, jadi masuk searah flow berarti masuk telat.

## Keputusan

ETF flow BTC tidak masuk engine. Kartu makro tetap menampilkannya dengan tautan sumber TFTC. Ide lanjutan, seperti flow berlawanan atau flow ekstrem saja, adalah ide post-hoc dan baru boleh diuji dengan data forward sesudah tanggal ini.
