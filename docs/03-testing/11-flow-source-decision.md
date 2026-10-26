# Sumber pembaca aliran dana: rumus sendiri vs data eksternal — 26 Oktober 2026

**Keputusan: rumus sendiri untuk semua kelas yang punya volume nyata, dari candle harian asli Yahoo.** Panel smart money derivatif (Hyperliquid) dihapus. Data aliran dana tetap hanya tampilan dan tidak masuk skor maupun arah sinyal.

## Latar belakang

Sebelum keputusan ini, sumber pembaca aliran dana tidak seragam:

| Kelas | Pembaca | Jenis | Input yang benar-benar terisi |
|---|---|---|---|
| Kripto | Smart Money (Derivatif) dari Hyperliquid `metaAndAssetCtxs` | Eksternal | Funding saja. OI delta dan rasio long/short tidak ada, karena Hyperliquid tidak menyediakan riwayatnya |
| Saham US | Akumulasi Distribusi dari OHLCV Yahoo | Rumus | Lima komponen, tapi dari candle 1 jam yang dijumlah jadi harian |
| Saham IDX | Akumulasi Distribusi dari OHLCV Yahoo | Rumus | Sama seperti US |
| Forex | Tidak ada | Tidak ada | Volume Yahoo selalu 0 |
| Komoditas | Tidak ada | Tidak ada | Volume futures putus saat roll |

Pertanyaannya: lebih baik semua memakai data eksternal, atau semua memakai rumus sendiri, supaya tidak belang.

## Temuan

1. **Pilihan ini tidak memengaruhi akurasi sinyal.** Kedua panel hanya tampilan dan konteks Sensei. Cron jurnal memanggil `enrichAsset` dengan `applyOptionalOverlays: false`. Semua uji flow sebagai filter gagal, baik eksternal maupun rumus:
   - COT (11 Oktober);
   - OI dan funding Binance, serta proksi OHLCV saham (12 Oktober);
   - ETF E1, CVD spot Binance, dan proksi close-location saham (26 Oktober).
2. **Versi "eksternal semua yang gratis" tidak bisa lengkap.**
   - IDX tidak punya API publik resmi untuk net asing maupun broker summary. BEI hanya menjual datafeed berlisensi.
   - Forex dan komoditas hanya punya COT mingguan.
   - Saham US hanya punya data lambat: short interest dua kali sebulan, Form 4, dan 13F yang telat 45 hari.
3. **Data eksternal kripto sudah tipis.** Pada 26 Oktober hanya 7 dari 178 perp Hyperliquid (3,9%) yang funding-nya melewati ambang ekstrem 0,05% per 8 jam. BTC, ETH, SOL, XRP, dan koin besar lain ada di 0,003% sampai 0,01%, jadi panel hampir selalu "Neutral positioning".
4. **Rumus sendiri juga memakai data luar, yaitu candle Yahoo.** Funding, OI, ETF flow, COT, dan short interest tidak bisa dihitung dari candle. Sebaliknya, A/D, CMF, dan MFI tidak punya penyedia gratis yang lebih baik dari rumus yang sama.
5. **Volume 1 jam Yahoo tidak layak dijumlah jadi harian.** Diukur pada 26 Oktober dengan data 1 bulan, membandingkan jumlah volume candle 1 jam per hari dengan volume candle harian Yahoo:

| Aset | Candle 1 jam tanpa volume | Jumlah 1 jam ÷ volume harian (min / median / max) |
|---|---:|---|
| BTC-USD | 50% | 0,01 / 0,25 / 0,58 |
| ETH-USD | 47% | 0,03 / 0,32 / 0,51 |
| SOL-USD | 52% | 0,01 / 0,25 / 0,51 |
| PEPE24478-USD | 50% | 0,05 / 0,31 / 0,64 |
| AAPL | 1% | 0,62 / 0,73 / 1,00 |
| BBCA.JK | 26% | 0,38 / 0,79 / 0,89 |

   Gate "hari bervolume 0" tidak menangkap masalah ini, karena harinya tidak benar-benar nol. Hanya sebagian jam yang hilang.

## Perbandingan per aspek

| Aspek | Rumus sendiri (OHLCV) | Data eksternal | Unggul |
|---|---|---|---|
| Apa yang diukur | Perkiraan sisi agresif dari posisi close di range dan volume | Ukuran langsung: posisi leverage, uang masuk ETF, posisi fund, short | Eksternal |
| Kualitas data mentah | Saham: volume bursa. Kripto: agregat CoinMarketCap (sumber kripto Yahoo), termasuk bursa tanpa regulasi yang wash trading-nya rata-rata di atas 70% | Hyperliquid hanya satu venue, kira-kira 13 sampai 17% volume perp Binance. TFTC adalah rangkuman pihak ketiga yang bisa direvisi | Seri |
| Daya prediksi menurut literatur | CMF dan A/D belum punya uji akademik out-of-sample. Money flow berbasis tick punya daya prediksi di horizon 40 hari, tapi sensitif terhadap cara ukur | Short interest dan insider oportunistik terbukti di horizon 20 hari sampai bulanan. COT dan ETF flow cenderung mengikuti harga. Carry tinggi memprediksi crash | Eksternal, tapi bukan di horizon 1 jam |
| Daya prediksi menurut uji kita | Gagal | Gagal | Seri |
| Bisa di-backtest | Penuh | Sebagian. OI dan rasio Hyperliquid tidak punya riwayat | Rumus |
| Cakupan kelas | US, IDX, kripto | Kripto, forex dan komoditas (mingguan), US (lambat). IDX tidak ada | Seri |
| Risiko putus | Satu ketergantungan (Yahoo) yang memang dipakai untuk semua hal | Setiap sumber menambah titik gagal. Binance diblokir ISP dan menolak Cloudflare, sehingga 2 dari 3 input hilang | Rumus |
| Perawatan | Fungsi murni dengan unit test | Proxy, parser, mapping simbol, format API yang bisa berubah | Rumus |
| Transparansi | Rumus bisa dijelaskan | Sebagian cara hitungnya milik pihak lain | Rumus |
| Konsistensi tampilan | Seragam untuk US, IDX, dan kripto | Tidak bisa seragam | Rumus |
| Kesegaran | Harian | Funding real-time, sisanya D+1 sampai bulanan | Eksternal (khusus funding) |

## Keputusan

- **Panel Akumulasi Distribusi dipakai untuk saham US, saham IDX, dan kripto**, dihitung dari 60 candle harian Yahoo yang sudah tertutup. Datanya diambil dari riwayat harian yang sudah dipanggil dialog untuk pola musiman, jadi tidak ada request baru. Candle hari berjalan dilewati karena volumenya belum lengkap.
- **Panel Smart Money (Derivatif) dihapus**, beserta pemanggilan Hyperliquid dari browser. Hyperliquid tetap dipakai cron asset-discovery, karena di sana fungsinya hanya mengurutkan universe.
- **Forex dan komoditas tetap tanpa panel aliran dana.** Tidak ada volume nyata, dan satu-satunya data gratis (COT) mengikuti harga.
- **Data aliran dana tidak masuk skor maupun arah sinyal.** Alasannya:
  1. Tiga cara memasukkannya ke engine sudah gagal: filter flow berlawanan, mengganti 50% skor volume dengan flow, dan mengganti 100% skor volume dengan flow. FB dan FA juga gagal.
  2. Skor sudah punya kategori volume (OBV dan volume spike).
  3. Akumulasi bersifat konfirmasi, sedangkan masalah engine adalah entry yang telat: 76,7% entry Oktober terjadi setelah harga lari ≥2 ATR.
  4. Bukti literatur ada di horizon 40 hari, bukan 1 jam.
- **Kalau nanti mau dicoba lagi**, cukup satu ide yang dikunci lebih dulu, misalnya veto divergensi (harga mencetak high baru tapi skor akumulasi turun), lalu diuji hanya dengan data forward sesudah 26 Oktober 2026.

Kelemahan yang diterima: bacaan funding ekstrem kripto hilang, dan volume kripto CoinMarketCap tetap noisy, jadi akumulasi kripto dibaca sebagai perkiraan kasar.

## Sumber

Uji internal: [hasil 12 Oktober](04-engine-research-results-2026-10-12.md), [ETF flow](09-etf-flow-filter.md), [order flow](10-flow-accumulation.md), dan riset COT 11 Oktober.

Literatur dan data:
- [Cong, Li, Tang, Yang: Crypto Wash Trading](https://nber.org/papers/w30783)
- [Yahoo Finance memakai data CoinMarketCap](https://coinmarketcap.com/academy/article/how-yahoo-finance-powers-its-crypto-data-with-coinmarketcap-api)
- [Can Money Flows Predict Stock Returns? (FAJ 2001)](https://rpc.cfainstitute.org/en/research/financial-analysts-journal/2001/can-money-flows-predict-stock-returns)
- [Easley, López de Prado, O'Hara: Discerning Information from Trade Data](https://papers.ssrn.com/abstract=1989555)
- [Uji akurasi tick rule dan BVC (2026)](https://arxiv.org/pdf/2606.04217)
- [Chordia dan Subrahmanyam: order imbalance](https://www.cis.upenn.edu/~mkearns/finread/stock-misbalance.pdf)
- [Boehmer, Jones, Zhang: Which Shorts Are Informed?](https://academicnewsletter.sufe.edu.cn/info/360727)
- [Rapach, Ringgenberg, Zhou: Short interest and aggregate stock returns](https://academicnewsletter.sufe.edu.cn/info/356349)
- [Cohen, Malloy, Pomorski: Decoding Inside Information](https://www.nber.org/digest/apr11/decoding-inside-information)
- [Sanders, Boris, Manfredo: COT di energy futures](https://asu.elsevierpure.com/en/publications/hedgers-funds-and-small-speculators-in-the-energy-futures-markets)
- [Sanders, Irwin, Merrin: Smart Money?](https://ageconsearch.umn.edu/record/37556/files/confp01-07.pdf)
- [BIS: Crypto carry](https://www.bis.org/publ/work1087.htm)
- [Zhivkov: Two-Tiered Structure of Funding Rate Markets](https://www.mdpi.com/2227-7390/14/2/346)
- [Lim: Price Impact of Spot Bitcoin ETF Flows](https://papers.ssrn.com/sol3/papers.cfm?abstract_id=6592830)
- [DWF Labs: ETF flow mengikuti harga](https://cointelegraph.com/news/bitcoin-etf-flows-follow-price-trends-dwf-labs)
- [Pangsa volume Hyperliquid vs Binance](https://www.datawallet.com/crypto/hyperliquid-vs-binance)
- [Tidak ada API publik resmi BEI](https://invezgo.com/blog/idx-api-gratis-cara-akses-data-saham-bei-tanpa-bayar)
