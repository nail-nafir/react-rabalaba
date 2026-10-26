# TSD 04 — Cloudflare Proxy / Cloudflare Proxy

> Status: Kanonis
> Terverifikasi: 2026-09-16
> Tanggal: 2026-09-16
> Cakupan: Engine cache, market routes, official calendar, split browser dan cron

[Bahasa Indonesia](#bagian-id) · [English](#english-part)

## Bagian ID

### Ringkasan
- Proxy merupakan tier JSON caching di Pages Functions. Desain sat-set.
- Engine yang sama melayani Yahoo, ETF flow TFTC, dan kalender Fed serta Yahoo.
- Browser direct untuk global dan derivatives, cron via proxy.

### Engine Cache

```mermaid
flowchart TD
  Req[Incoming GET] --> Allow{Cache Allowed}
  Allow -->|Bypass| Up[Fetch Upstream]
  Allow -->|Allowed| Fresh{Fresh Hit}
  Fresh -->|Yes| Hit[Return Fresh]
  Fresh -->|No| Up
  Up --> OK{Upstream OK}
  OK -->|Yes| Store[Store Fresh plus Stale]
  OK -->|Rate or 5xx| Stale{Stale Exists}
  Stale -->|Yes| SWR[Return Stale]
  Stale -->|No| Err[Cache Error plus 502]
  Store --> Res[Return Fresh]
```

- Engine berada di `proxy.ts › proxyJsonGet` dengan coalescing internal.
- Policy mencakup fresh TTL, stale TTL, error TTL, dan bypass params.
- Header diagnostik mencakup proxy, cache, upstream, stale reason, dan `X-Rabalaba-Checked-At` (waktu pemeriksaan yang tetap saat cache hit/stale).
- Timeout default 8000ms dengan CORS terbuka dan UA kanonis.

### Route
| Route | Upstream Dan Cache | Catatan |
|---|---|---|
| `yahoo › proxy` | Chart plus quote plus search | Crumb untuk quoteSummary |
| `etf-flows` | Net flow harian ETF spot BTC AS dari TFTC `data.json` (gratis, tanpa key, CC BY 4.0, kredit di kartu makro); fresh 3600s + stale 86400s | Hanya GET; URL upstream tetap, query diabaikan; payload dinormalisasi (30 hari terakhir) sebelum cache |
| `calendar/[source]` | Kalender Fed dan Yahoo per bulan; fresh 1800s + stale 21600s | Hanya GET `?month=YYYY-MM`, sumber lain 404; Fed: BOM dibuang sebelum parse; Yahoo: API visualization + crumb, rentang penuh dibelah waktu; validasi sebelum cache, cache per bulan |

- Yahoo memakai auth crumb dan cookie dengan refresh saat 401.
- Hanya JSON sehat yang di-cache, error di-cache singkat.

### Split Browser Vs Cron

```mermaid
flowchart TD
  B[Browser] --> YP[Yahoo Proxy]
  B --> CGD[CoinGecko Direct]
  B --> HLD[Hyperliquid Direct]
  C[Cron] --> P[Cloudflare Proxy]
  C --> HLC[Hyperliquid Direct]
  P --> Y[Yahoo Upstream]
  YP --> Y
  CGD --> CG
  BND --> BN
```

- Browser memakai proxy Yahoo karena gating crumb.
- Browser direct ke CoinGecko dan Hyperliquid via IP visitor. Route Binance dihapus 2026-10-26 karena Binance menolak proxy Cloudflare (403) dan ISP Indonesia memblokirnya lewat DNS.
- Cron memakai proxy untuk semua upstream agar cache warm.
- Split menghindari rate-limit IP shared Cloudflare.

### Terkait
- Arsitektur di `00-architecture.md`.
- Cron di `05-edge-functions.md`.
- Server vs browser di `../05-explainers/03-server-vs-browser.md`.

---
## English Part

### Overview
- Proxy is a JSON caching tier on Pages Functions. Design deep-dive.
- The same engine serves Yahoo, the TFTC ETF flow and the Fed and Yahoo calendars.
- Browser stays direct for global and derivatives, cron via proxy.

### Cache Engine

```mermaid
flowchart TD
  Req[Incoming GET] --> Allow{Cache Allowed}
  Allow -->|Bypass| Up[Fetch Upstream]
  Allow -->|Allowed| Fresh{Fresh Hit}
  Fresh -->|Yes| Hit[Return Fresh]
  Fresh -->|No| Up
  Up --> OK{Upstream OK}
  OK -->|Yes| Store[Store Fresh plus Stale]
  OK -->|Rate or 5xx| Stale{Stale Exists}
  Stale -->|Yes| SWR[Return Stale]
  Stale -->|No| Err[Cache Error plus 502]
  Store --> Res[Return Fresh]
```

- Engine lives in `proxy.ts › proxyJsonGet` with internal coalescing.
- Policy covers fresh TTL, stale TTL, error TTL, and bypass params.
- Diagnostic headers cover proxy, cache, upstream, stale reason, and `X-Rabalaba-Checked-At` (preserved on cache hit/stale).
- Default timeout is 8000ms with open CORS and canonical UA.

### Routes
| Route | Upstream And Cache | Notes |
|---|---|---|
| `yahoo › proxy` | Chart plus quote plus search | Crumb for quoteSummary |
| `etf-flows` | US spot BTC ETF daily net flow from TFTC `data.json` (free, keyless, CC BY 4.0, credited in the macro card); fresh 3600s + stale 86400s | GET only; fixed upstream URL, query ignored; payload normalized (last 30 days) before caching |
| `calendar/[source]` | Fed and Yahoo calendars per month; fresh 1800s + stale 21600s | GET `?month=YYYY-MM` only, other sources 404; Fed: BOM stripped before parsing; Yahoo: visualization API + crumb, full answers split in time; validate before caching, cached per month |

- Yahoo uses crumb and cookie auth with refresh on 401.
- Only healthy JSON is cached, errors cache briefly.

### Browser Vs Cron Split

```mermaid
flowchart TD
  B[Browser] --> YP[Yahoo Proxy]
  B --> CGD[CoinGecko Direct]
  B --> HLD[Hyperliquid Direct]
  C[Cron] --> P[Cloudflare Proxy]
  C --> HLC[Hyperliquid Direct]
  P --> Y[Yahoo Upstream]
  YP --> Y
  CGD --> CG
  BND --> BN
```

- Browser uses Yahoo proxy because of crumb gating.
- Browser calls CoinGecko and Hyperliquid direct via visitor IP. The Binance route was removed on 2026-10-26 because Binance refuses the Cloudflare proxy (403) and Indonesian ISPs block it by DNS.
- Cron uses proxy for all upstreams for warm cache.
- Split avoids shared Cloudflare IP rate limits.

### Related
- Architecture in `00-architecture.md`.
- Cron in `05-edge-functions.md`.
- Server vs browser in `../05-explainers/03-server-vs-browser.md`.
