# SIPERTAH WebGIS 3D — Versi Terpadu untuk Vercel

Versi ini menyatukan halaman WebGIS, data spasial, dan API FastAPI dalam satu proyek serta satu domain. Tampilan dan fungsi layer tetap menggunakan CesiumJS seperti versi sebelumnya, tetapi tidak lagi bergantung pada alamat backend lokal `127.0.0.1:8000` dari browser.

## Struktur proyek

```text
SIPERTAH_VERCEL_UNIFIED/
├── app.py                    # API FastAPI dan fallback server lokal
├── requirements.txt         # Dependensi Python
├── vercel.json               # Header cache aset dan data
├── .python-version           # Python 3.12
├── START_SIPERTAH.bat        # Menjalankan aplikasi lokal di Windows
├── start_local.sh            # Menjalankan aplikasi lokal di Linux/macOS
└── public/
    ├── index.html            # Halaman utama
    ├── assets/
    │   ├── css/style.css
    │   └── js/app.js
    └── data/
        ├── aoi.geojson
        ├── persil_z.geojson
        ├── tapak_z.geojson
        ├── analisis_kesesuaian_z.geojson
        ├── citymodel.json
        ├── building_status.json
        └── stats.json
```

## Perubahan utama

1. Frontend dan backend berada dalam satu folder proyek.
2. API dipanggil melalui jalur relatif `/api/...`, bukan alamat localhost.
3. Semua data web berada satu kali di `public/data`, sehingga tidak ada duplikasi data frontend dan backend.
4. Jika API mengalami cold start atau belum merespons, layer tetap dapat dibaca langsung dari `/data`.
5. Dependensi berat seperti GeoPandas, Pandas, NumPy, dan Shapely tidak dipasang pada Vercel karena hanya diperlukan saat praproses, bukan saat website dijalankan.
6. Aset statis dan data dapat dilayani oleh CDN Vercel, sedangkan endpoint API dijalankan melalui FastAPI.

## Menjalankan secara lokal di Windows

1. Pastikan Python 3.12 telah terpasang.
2. Klik dua kali `START_SIPERTAH.bat`.
3. Browser akan membuka:

```text
http://127.0.0.1:8000
```

Pemeriksaan API:

```text
http://127.0.0.1:8000/api/health
```

Dokumentasi API:

```text
http://127.0.0.1:8000/docs
```

## Mengunggah ke GitHub

Buka terminal pada folder proyek ini, lalu jalankan:

```bash
git init
git add .
git commit -m "Deploy SIPERTAH unified WebGIS"
git branch -M main
git remote add origin https://github.com/USERNAME/NAMA-REPOSITORY.git
git push -u origin main
```

Apabila `origin` sudah pernah dibuat:

```bash
git remote set-url origin https://github.com/USERNAME/NAMA-REPOSITORY.git
git push -u origin main
```

## Deploy melalui Vercel

1. Masuk ke Vercel dan pilih **Add New Project**.
2. Impor repository GitHub SIPERTAH.
3. Pastikan **Root Directory** menunjuk ke folder yang berisi `app.py`, `public`, dan `requirements.txt`.
4. Vercel akan mendeteksi FastAPI secara otomatis.
5. Jangan mengisi Build Command dan Output Directory secara manual.
6. Klik **Deploy**.
7. Setelah selesai, buka alamat berikut untuk validasi:

```text
https://domain-proyek.vercel.app/api/health
```

Respons yang benar memuat:

```json
{
  "status": "ok",
  "data_ready": true,
  "deployment": "single-origin"
}
```

## Endpoint API

- `GET /api/health`
- `GET /api/stats`
- `GET /api/layers/aoi`
- `GET /api/layers/persil`
- `GET /api/layers/tapak`
- `GET /api/layers/analisis`
- `GET /api/model/cityjson`
- `GET /api/model/building-status`
- `GET /api/search?q=...`

## Catatan

- Model 3D Roofer tetap dimuat manual dari tombol pada panel agar halaman awal tidak terlalu berat.
- CesiumJS, Proj4, basemap OpenStreetMap, Esri, dan CARTO memerlukan koneksi internet.
- Tidak diperlukan variabel lingkungan untuk menjalankan versi ini.
- Jangan memindahkan isi `public/data` tanpa menyesuaikan `app.py` dan `public/assets/js/app.js`.
