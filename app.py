from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, JSONResponse

ROOT_DIR = Path(__file__).resolve().parent
PUBLIC_DIR = ROOT_DIR / "public"
DATA_DIR = PUBLIC_DIR / "data"
ASSET_DIR = PUBLIC_DIR / "assets"

FILES = {
    "aoi": DATA_DIR / "aoi.geojson",
    "persil": DATA_DIR / "persil_z.geojson",
    "tapak": DATA_DIR / "tapak_z.geojson",
    "analisis": DATA_DIR / "analisis_kesesuaian_z.geojson",
    "cityjson": DATA_DIR / "citymodel.json",
    "building_status": DATA_DIR / "building_status.json",
    "stats": DATA_DIR / "stats.json",
}

app = FastAPI(
    title="SIPERTAH",
    version="3.0.0",
    description=(
        "Aplikasi terpadu WebGIS 3D dan API analisis kesesuaian bangunan "
        "Perumahan Tropodo."
    ),
)
app.add_middleware(GZipMiddleware, minimum_size=1000)


def load_json(path: Path) -> dict[str, Any]:
    if not path.is_file():
        raise HTTPException(
            status_code=404,
            detail=f"File data tidak ditemukan: {path.name}",
        )
    with path.open("r", encoding="utf-8") as file_handle:
        return json.load(file_handle)


def data_file_response(
    path: Path,
    media_type: str = "application/geo+json",
) -> FileResponse:
    if not path.is_file():
        raise HTTPException(
            status_code=404,
            detail=f"File data tidak ditemukan: {path.name}",
        )
    return FileResponse(
        path,
        media_type=media_type,
        headers={"Cache-Control": "public, max-age=3600"},
    )


def safe_public_file(base_dir: Path, relative_path: str) -> Path:
    requested = (base_dir / relative_path).resolve()
    base = base_dir.resolve()
    if base not in requested.parents and requested != base:
        raise HTTPException(status_code=404, detail="Berkas tidak tersedia.")
    if not requested.is_file():
        raise HTTPException(status_code=404, detail="Berkas tidak tersedia.")
    return requested


# -----------------------------
# API
# -----------------------------
@app.get("/api/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "service": "SIPERTAH unified application",
        "version": app.version,
        "data_ready": all(path.is_file() for path in FILES.values()),
        "deployment": "single-origin",
    }


@app.get("/api/stats")
def stats() -> JSONResponse:
    return JSONResponse(load_json(FILES["stats"]))


@app.get("/api/layers/{layer_name}")
def layer(layer_name: str) -> FileResponse:
    if layer_name not in {"aoi", "persil", "tapak", "analisis"}:
        raise HTTPException(status_code=404, detail="Layer tidak tersedia.")
    return data_file_response(FILES[layer_name])


@app.get("/api/model/cityjson")
def cityjson() -> FileResponse:
    return data_file_response(FILES["cityjson"], media_type="application/json")


@app.get("/api/model/building-status")
def building_status() -> FileResponse:
    return data_file_response(
        FILES["building_status"],
        media_type="application/json",
    )


@app.get("/api/search")
def search(q: str = Query(..., min_length=1, max_length=80)) -> dict[str, Any]:
    needle = q.strip().lower()
    if not needle:
        return {"query": q, "results": []}

    results: list[dict[str, Any]] = []
    persil = load_json(FILES["persil"])
    analisis = load_json(FILES["analisis"])

    for feature in persil.get("features", []):
        properties = feature.get("properties", {})
        nib = str(properties.get("NIB") or "")
        parcel_id = str(properties.get("ID") or "")
        if needle in nib.lower() or needle == parcel_id.lower():
            results.append(
                {
                    "layer": "persil",
                    "label": f"Bidang NIB {nib or '-'}",
                    "id": properties.get("ID"),
                    "nib": properties.get("NIB"),
                    "tipe_hak": properties.get("TIPEHAK"),
                    "lon": properties.get("CENTER_LON"),
                    "lat": properties.get("CENTER_LAT"),
                }
            )
            if len(results) >= 15:
                break

    if len(results) < 15:
        for feature in analisis.get("features", []):
            properties = feature.get("properties", {})
            building_id = str(properties.get("ID_BANGUNAN") or "")
            city_id = str(properties.get("CITYJSON_ID") or "")
            nib = str(properties.get("NIB") or "")
            matches = (
                needle == building_id.lower()
                or needle == city_id.lower()
                or (nib and needle in nib.lower())
            )
            if matches:
                results.append(
                    {
                        "layer": "analisis",
                        "label": (
                            f"Bangunan {building_id} · "
                            f"{properties.get('STATUS_KESESUAIAN') or '-'}"
                        ),
                        "id_bangunan": properties.get("ID_BANGUNAN"),
                        "cityjson_id": properties.get("CITYJSON_ID"),
                        "nib": properties.get("NIB"),
                        "status": properties.get("STATUS_KESESUAIAN"),
                        "lon": properties.get("CENTER_LON"),
                        "lat": properties.get("CENTER_LAT"),
                    }
                )
                if len(results) >= 25:
                    break

    return {"query": q, "results": results}


# ----------------------------------------------------
# Local fallback for static files.
# On Vercel, public/** is served directly through CDN.
# ----------------------------------------------------
@app.get("/", include_in_schema=False)
def index() -> FileResponse:
    return FileResponse(PUBLIC_DIR / "index.html", media_type="text/html")


@app.get("/assets/{asset_path:path}", include_in_schema=False)
def assets(asset_path: str) -> FileResponse:
    path = safe_public_file(ASSET_DIR, asset_path)
    return FileResponse(path, headers={"Cache-Control": "public, max-age=86400"})


@app.get("/data/{data_path:path}", include_in_schema=False)
def public_data(data_path: str) -> FileResponse:
    path = safe_public_file(DATA_DIR, data_path)
    media_type = "application/geo+json" if path.suffix == ".geojson" else "application/json"
    return FileResponse(
        path,
        media_type=media_type,
        headers={"Cache-Control": "public, max-age=3600"},
    )
