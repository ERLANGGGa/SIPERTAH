# Laporan Validasi SIPERTAH Versi Terpadu

## Status

**LULUS VALIDASI LOKAL**

## Pemeriksaan yang dilakukan

- Sintaks JavaScript diperiksa menggunakan `node --check`.
- Halaman utama dapat dilayani melalui `/`.
- Aset CSS dan JavaScript dapat diakses.
- Seluruh data GeoJSON dan JSON dapat diakses melalui jalur statis `/data`.
- Endpoint kesehatan mengembalikan `data_ready: true`.
- Endpoint statistik berfungsi.
- Endpoint empat layer peta berfungsi.
- Endpoint CityJSON dan status bangunan berfungsi.
- Endpoint pencarian mengembalikan hasil.
- Model CityJSON berukuran sekitar 7,9 MB dapat dikirim dengan status HTTP 200.

## Hasil uji endpoint

| Endpoint | Status |
|---|---:|
| `/` | 200 |
| `/api/health` | 200 |
| `/api/stats` | 200 |
| `/api/layers/aoi` | 200 |
| `/api/layers/persil` | 200 |
| `/api/layers/tapak` | 200 |
| `/api/layers/analisis` | 200 |
| `/api/model/building-status` | 200 |
| `/api/model/cityjson` | 200 |
| `/assets/css/style.css` | 200 |
| `/assets/js/app.js` | 200 |
| `/data/stats.json` | 200 |

## Arsitektur akhir

- Satu repository GitHub.
- Satu proyek Vercel.
- Satu domain aplikasi.
- Frontend statis pada folder `public`.
- Backend FastAPI pada `app.py`.
- Data spasial digunakan bersama melalui `public/data`.
- Tidak ada lagi API browser yang diarahkan ke `127.0.0.1`.
