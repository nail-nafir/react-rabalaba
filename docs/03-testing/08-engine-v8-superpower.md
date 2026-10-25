# Engine v8 superpower: uji komponen Gemini di atas v8 — 25 Oktober 2026

**Hasil: tidak ada komponen Gemini yang lolos aturan. Pemilik produk tetap memilih G8 (runner 25% di TP1) walau drawdown development lebih dalam.** Branch `engine-v8-superpower` berisi engine v8, runner 25% di TP1, dan perbaikan pemantauan trade open di simbol nonaktif. Komponen dari `gemini_argon_engine_v8` diuji satu per satu di atas v8 dengan aturan yang dikunci sebelum replay.

## Asal bagian engine

| Bagian | Dipakai dari | Alasan |
|---|---|---|
| Sinyal, gate, plan, exit runner | Opus (`claude-opus/engine-v8-combined`) | Satu satunya yang diuji development + holdout dan unggul atas v7 |
| Pemantauan trade open di simbol nonaktif | Ide Astra/Sol, ditulis ulang di cron v8 | Cron lama hanya menarik universe aktif |
| Fill sesudah publikasi (Astra) | Tidak dipakai | Entry telat satu candle, gross −0,42R/trade pada 15 simbol |
| Commit scan atomik (Astra) | Tidak dipakai | Update bersyarat, unique index open trade, dan klaim slot sudah mencegah tulis ganda |
| Runner 25% di TP1 (G8) | Ide Gemini (scale-out depan), dipasang di runner v8 | Gagal satu syarat (drawdown), dipilih pemilik produk |
| Komponen strategi Gemini lainnya (G1–G6) | Tidak dipakai | Tidak lolos aturan di bawah |

## Protokol

- Data: 164 simbol arena (`research.local/arena-2026-10`), candle 1 jam dari cache yang sama, biaya `TRADE_COSTS`.
- Development 15 Januari 2025 sampai 14 Mei 2026, dibagi 3 fold. Holdout 14 Mei sampai 23 Oktober 2026 hanya deskriptif karena sudah dibuka di arena.
- Basis: v8 apa adanya. Kandidat: basis plus satu komponen Gemini yang di-port apa adanya.
- Lolos bila, dibanding basis di development, semuanya terpenuhi:
  1. Expectancy net naik minimal +0,02R per trade.
  2. Total R tidak turun.
  3. Max drawdown tidak naik.
  4. Expectancy pada biaya 2× tidak turun.
  5. Unggul di minimal 2 dari 3 fold.
  6. Jumlah trade minimal 50% dari basis.
- Kombinasi hanya diuji bila minimal dua kandidat lolos.

## Kandidat

| Kode | Komponen Gemini |
|---|---|
| G1 | Range filter: regime ranging dan \|directionScore\| < 0,42 jadi NETRAL |
| G2 | Anti-chase: lebih dari 2 ATR dari EMA20, atau RSI climax dan lebih dari 1,5 ATR |
| G3 | Candle rejection: CLV melawan arah pada candle ≥0,75 ATR |
| G4 | Structure room: swing lawan kurang dari 0,65R |
| G5 | Tweak skor: bonus momentum sehat dekat EMA20 dan mid band, bobot oversold/overbought dipotong setengah |
| G6 | Plan: batas stop per kelas, stop minimal, stop struktur ≤2,8 ATR, TP1 ≤1,5R |
| G8 | Runner bank 25% di TP1, bukan 50% |

G7 (derate benchmark jadi NETRAL di bawah strength 30) tidak diuji karena butuh konteks benchmark yang tidak ada di decision series; analog terdekatnya `c1-tide` sudah gagal di arena.

## Hasil

| Varian | Dev trade | Dev winrate | Dev R/trade | Dev total | Dev DD | Biaya 2× | Status | Holdout R/trade |
|---|---:|---:|---:|---:|---:|---:|---|---:|
| Basis v8 | 6.671 | 37,7% | +0,042 | +281R | 211R | −0,002 | referensi | −0,039 |
| G1 range | 6.470 | 37,3% | +0,040 | +258R | 237R | −0,005 | gagal | −0,034 |
| G2 anti-chase | 6.852 | 37,5% | −0,421 | −2.887R | 3.246R | −0,469 | gagal | −0,060 |
| G3 CLV | 6.725 | 37,6% | +0,038 | +258R | 212R | −0,006 | gagal | −0,038 |
| G4 structure room | 6.597 | 38,0% | +0,052 | +343R | 208R | +0,008 | gagal (kenaikan < 0,02R) | −0,048 |
| G5 tweak skor | 6.850 | 37,7% | +0,037 | +255R | 208R | −0,008 | gagal | −0,044 |
| G6 plan | 9.670 | 40,7% | +0,009 | +88R | 357R | −0,044 | gagal | −0,035 |
| G8 runner 25% | 6.671 | 37,3% | +0,075 | +500R | 246R | +0,031 | gagal (DD naik) | −0,035 |

Catatan:
- G2 terpukul satu trade TIA-USD short dengan gross −3.081R dari harga Yahoo yang rusak. Tanpa outlier itu G2 tetap lebih buruk dari basis (+0,021 vs +0,034R/trade).
- G6 menaikkan winrate (40,7%) tetapi expectancy turun dan drawdown naik 69%. Pola yang sama dengan riset 19 Oktober: memotong profit lebih awal menaikkan winrate, bukan hasil.
- G8 paling dekat lolos. Expectancy dan total R naik di development, tetapi drawdown 17% lebih dalam. Riset 19 Oktober mendapati hal yang sama untuk 30% di TP1, dan v8 tetap memakai 50% sebagai pengaman modal.
- G4 lolos lima syarat, tetapi kenaikannya +0,010R, di bawah ambang +0,02R, dan di holdout lebih buruk dari basis.

## Keputusan dan forward check

Menurut aturan, tidak ada komponen yang lolos. Pada 25 Oktober 2026 pemilik produk memilih G8 tetap masuk, dengan menerima drawdown development 246R vs 211R (+17%). Fraksinya ada di `RUNNER_TP1_FRACTION`; trade v7 tetap 50/30/20.

Forward check wajib 2 sampai 4 minggu sesudah deploy: bandingkan cohort engine-v8 dengan engine-v7, dan replay data sesudah deploy untuk runner 25% vs 50% serta G4 (structure room). Bila drawdown forward memburuk tanpa kenaikan expectancy, kembalikan `RUNNER_TP1_FRACTION` ke 0,5.
