(() => {
  "use strict";

  const API_BASE = "";
  const HEIGHT_LIMIT = 15;
  const TIMEOUT_MS = 10000;

  const LOCAL = {
    stats: "/data/stats.json",
    aoi: "/data/aoi.geojson",
    persil: "/data/persil_z.geojson",
    tapak: "/data/tapak_z.geojson",
    analysis: "/data/analisis_kesesuaian_z.geojson",
    cityjson: "/data/citymodel.json",
    status: "/data/building_status.json"
  };

  const API = {
    stats: "/api/stats",
    aoi: "/api/layers/aoi",
    persil: "/api/layers/persil",
    tapak: "/api/layers/tapak",
    analysis: "/api/layers/analisis",
    cityjson: "/api/model/cityjson",
    status: "/api/model/building-status"
  };

  const COLORS = {
    aoi: Cesium.Color.fromCssColorString("#0b3d5f"),
    hm: Cesium.Color.fromCssColorString("#1976d2"),
    hgb: Cesium.Color.fromCssColorString("#7e57c2"),
    kosong: Cesium.Color.fromCssColorString("#fbc02d"),
    sesuai: Cesium.Color.fromCssColorString("#2e7d32"),
    verifikasi: Cesium.Color.fromCssColorString("#d32f2f"),
    tapak: Cesium.Color.fromCssColorString("#00897b"),
    height: Cesium.Color.fromCssColorString("#fb8c00"),
    model: Cesium.Color.fromCssColorString("#9e9e9e"),
    modelStroke: Cesium.Color.fromCssColorString("#616161"),
    white: Cesium.Color.WHITE
  };

  const state = {
    viewer: null,
    backendOnline: false,
    dataMode: "local",
    stats: {},
    buildingStatus: {},
    sources: { aoi: null, persil: null, tapak: null, analysis: null, height: null, lod2: null },
    opacity: { persil: .62, tapak: .55, analysis: .42, height: .20, lod2: .88 },
    lod2Loaded: false
  };

  proj4.defs("EPSG:32749", "+proj=utm +zone=49 +south +datum=WGS84 +units=m +no_defs +type=crs");

  const $ = id => document.getElementById(id);
  const safe = (value, fallback = "-") => value === undefined || value === null || value === "" ? fallback : value;
  const norm = value => String(value ?? "").trim().toLowerCase();
  const number = (value, digits = 2) => Number.isFinite(Number(value)) ? Number(value).toFixed(digits) : "-";
  const escapeHtml = value => String(value ?? "-").replace(/[&<>'"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#39;",'"':"&quot;"}[c]));

  function showLoading(text = "Memuat data spasial...") {
    const loading = $("loading");
    if (!loading) return;
    loading.textContent = text;
    loading.classList.remove("hidden");
  }

  function hideLoading() {
    const loading = $("loading");
    if (loading) loading.classList.add("hidden");
  }

  function setConnection(mode, text) {
    const dot = $("connectionDot");
    const label = $("connectionText");
    if (!dot || !label) return;
    dot.classList.remove("online", "local", "offline");
    dot.classList.add(mode);
    label.textContent = text;
  }

  async function fetchWithTimeout(url) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const response = await fetch(url, { signal: controller.signal, cache: "no-store" });
      if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
      return await response.json();
    } finally {
      clearTimeout(timer);
    }
  }

  async function checkBackend() {
    try {
      const health = await fetchWithTimeout(`${API_BASE}/api/health`);
      state.backendOnline = Boolean(health?.data_ready);
      state.dataMode = state.backendOnline ? "backend" : "local";
    } catch (_) {
      state.backendOnline = false;
      state.dataMode = "local";
    }
    if (state.backendOnline) {
      setConnection("online", "Aplikasi terpadu dan API aktif");
    } else {
      setConnection("local", "API belum merespons, data dimuat langsung dari aplikasi");
    }
  }

  async function getJSON(key) {
    if (state.backendOnline && API[key]) {
      try {
        return await fetchWithTimeout(`${API_BASE}${API[key]}`);
      } catch (err) {
        console.warn(`Backend gagal untuk ${key}. Menggunakan data lokal.`, err);
        state.backendOnline = false;
        state.dataMode = "local";
        setConnection("local", "API belum merespons, data dimuat dari /data");
      }
    }
    try {
      const response = await fetch(LOCAL[key], { cache: "no-store" });
      if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
      return await response.json();
    } catch (err) {
      setConnection("offline", "Data aplikasi tidak terbaca. Periksa hasil deployment atau server lokal.");
      throw err;
    }
  }

  function createViewer() {
    state.viewer = new Cesium.Viewer("cesiumContainer", {
      animation: false,
      timeline: false,
      geocoder: false,
      homeButton: true,
      sceneModePicker: true,
      navigationHelpButton: false,
      fullscreenButton: true,
      baseLayerPicker: false,
      infoBox: true,
      selectionIndicator: true,
      terrainProvider: new Cesium.EllipsoidTerrainProvider(),
      imageryProvider: false
    });

    state.viewer.scene.globe.depthTestAgainstTerrain = false;
    state.viewer.scene.skyAtmosphere.show = true;
    state.viewer.scene.backgroundColor = Cesium.Color.fromCssColorString("#d7e3ea");
    setBasemap("osm");
    bindPointerCoordinate();
  }

  function imageryProvider(kind) {
    if (kind === "satellite") {
      return new Cesium.UrlTemplateImageryProvider({
        url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        credit: "Esri World Imagery",
        maximumLevel: 19
      });
    }
    if (kind === "light") {
      return new Cesium.UrlTemplateImageryProvider({
        url: "https://a.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png",
        credit: "© OpenStreetMap contributors © CARTO",
        maximumLevel: 20
      });
    }
    return new Cesium.UrlTemplateImageryProvider({
      url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
      credit: "© OpenStreetMap contributors",
      maximumLevel: 19
    });
  }

  function setBasemap(kind) {
    if (!state.viewer) return;
    const layers = state.viewer.imageryLayers;
    layers.removeAll(true);
    layers.addImageryProvider(imageryProvider(kind));
  }

  function bindPointerCoordinate() {
    const handler = new Cesium.ScreenSpaceEventHandler(state.viewer.scene.canvas);
    handler.setInputAction(movement => {
      const cartesian = state.viewer.camera.pickEllipsoid(movement.endPosition, state.viewer.scene.globe.ellipsoid);
      if (!cartesian) return;
      const carto = Cesium.Cartographic.fromCartesian(cartesian);
      $("coordText").textContent = `Lon ${Cesium.Math.toDegrees(carto.longitude).toFixed(6)} · Lat ${Cesium.Math.toDegrees(carto.latitude).toFixed(6)}`;
    }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);
  }

  function coordToCartesian(coord) {
    return Cesium.Cartesian3.fromDegrees(Number(coord[0]), Number(coord[1]));
  }

  function polygonHierarchy(polyCoords) {
    const outer = (polyCoords[0] || []).map(coordToCartesian);
    const holes = (polyCoords.slice(1) || []).map(ring => new Cesium.PolygonHierarchy(ring.map(coordToCartesian)));
    return new Cesium.PolygonHierarchy(outer, holes);
  }

  function polygonsFromGeometry(geometry) {
    if (!geometry) return [];
    if (geometry.type === "Polygon") return [geometry.coordinates];
    if (geometry.type === "MultiPolygon") return geometry.coordinates;
    return [];
  }

  function hakColor(value) {
    const v = norm(value);
    if (v === "hak milik") return COLORS.hm;
    if (v === "hak guna bangunan") return COLORS.hgb;
    return COLORS.kosong;
  }

  function statusColor(value) {
    return norm(value) === "sesuai" ? COLORS.sesuai : COLORS.verifikasi;
  }

  function badge(value) {
    const text = safe(value);
    const n = norm(text);
    const cls = n === "sesuai" || n === "hak milik" || n === "hak guna bangunan" ? "good" : (n.includes("verifikasi") || n.includes("melanggar") || n.includes("kosong")) ? "warn" : "neutral";
    return `<span class="badge ${cls}">${escapeHtml(text)}</span>`;
  }

  function htmlTable(rows) {
    return `<table class="popup-table">${rows.map(([k, v]) => `<tr><td>${escapeHtml(k)}</td><td>${String(v ?? "-")}</td></tr>`).join("")}</table>`;
  }

  function addPolygonFeature(source, feature, layerKey, styleFactory) {
    const props = feature.properties || {};
    const polygons = polygonsFromGeometry(feature.geometry);
    polygons.forEach((poly, partIndex) => {
      if (!poly?.[0] || poly[0].length < 3) return;
      const style = styleFactory(props);
      const entity = source.entities.add({
        id: `${layerKey}-${safe(props.ID_BANGUNAN, safe(props.ID, "obj"))}-${partIndex}-${source.entities.values.length}`,
        name: style.name,
        polygon: {
          hierarchy: polygonHierarchy(poly),
          height: style.height,
          extrudedHeight: style.extrudedHeight,
          material: style.color.withAlpha(style.alpha),
          outline: style.outline !== false,
          outlineColor: (style.outlineColor || style.color).withAlpha(style.outlineAlpha ?? .95),
          outlineWidth: 1.5
        },
        description: style.description
      });
      entity._sipertahBaseColor = style.color;
      entity._sipertahOpacityKey = style.opacityKey;
      entity._sipertahOpacityScale = style.opacityScale ?? 1;
    });
  }

  async function loadAOI() {
    const geojson = await getJSON("aoi");
    const source = new Cesium.CustomDataSource("Area Penelitian");
    geojson.features.forEach(feature => addPolygonFeature(source, feature, "aoi", p => ({
      height: Number(p.Z_REF_MODEL || 0) + .08,
      color: COLORS.aoi,
      alpha: .04,
      outlineAlpha: .98,
      name: "Area Penelitian Tropodo",
      description: htmlTable([
        ["Layer", "Area Penelitian"],
        ["Batas Tinggi", `${safe(p.BATAS_TINGGI_M, HEIGHT_LIMIT)} m`],
        ["Z Referensi", `${number(p.Z_REF_MODEL, 3)} m`]
      ])
    })));
    state.sources.aoi = source;
    await state.viewer.dataSources.add(source);
  }

  async function loadPersil() {
    const geojson = await getJSON("persil");
    const source = new Cesium.CustomDataSource("Peta Bidang Tanah");
    geojson.features.forEach(feature => addPolygonFeature(source, feature, "persil", p => {
      const c = hakColor(p.TIPEHAK);
      return {
        height: Number(p.Z_REF_MODEL || 0) + .03,
        color: c,
        alpha: state.opacity.persil,
        opacityKey: "persil",
        name: `Bidang Tanah ${safe(p.NIB, p.ID)}`,
        description: htmlTable([
          ["Layer", "Peta Bidang Tanah"],
          ["NIB", escapeHtml(safe(p.NIB))],
          ["ID Bidang", escapeHtml(safe(p.ID))],
          ["Tipe Hak", badge(safe(p.TIPEHAK, "Kosong"))],
          ["Luas", `${escapeHtml(safe(p.LUASM2))} m²`],
          ["Batas Tinggi", `${escapeHtml(safe(p.BATAS_TINGGI_M, HEIGHT_LIMIT))} m`],
          ["Z Referensi Model", `${number(p.Z_REF_MODEL, 3)} m`],
          ["Sumber Z", p.Z_REF_METHOD === "nearest_cityjson_ground" ? "Ground CityJSON dari tapak terdekat" : "Ground CityJSON tertimbang dari tapak overlap"],
          ["CityJSON Acuan", escapeHtml(safe(p.Z_REF_CITYJSON_ID))]
        ])
      };
    }));
    state.sources.persil = source;
    await state.viewer.dataSources.add(source);
  }

  async function loadTapak() {
    const geojson = await getJSON("tapak");
    const source = new Cesium.CustomDataSource("Tapak Bangunan");
    geojson.features.forEach(feature => addPolygonFeature(source, feature, "tapak", p => ({
      height: Number(p.Z_REF_MODEL || 0) + .10,
      color: COLORS.tapak,
      alpha: .055 * state.opacity.tapak,
      outlineAlpha: state.opacity.tapak,
      opacityKey: "tapak",
      opacityScale: .055,
      name: `Tapak Bangunan ${safe(p.ID_BANGUNAN)}`,
      description: htmlTable([
        ["Layer", "Tapak Bangunan"],
        ["ID Bangunan", escapeHtml(safe(p.ID_BANGUNAN))],
        ["CityJSON ID", escapeHtml(safe(p.CITYJSON_ID))],
        ["Luas Tapak", `${number(p.Shape_Area, 2)} m²`],
        ["Z Referensi Model", `${number(p.Z_REF_MODEL, 3)} m`],
        ["Jarak Pencocokan", `${number(p.Z_MATCH_DISTANCE_M, 4)} m`],
        ["Tinggi Model", p.TINGGI_MODEL_M == null ? "Tidak tersedia" : `${number(p.TINGGI_MODEL_M, 3)} m`],
        ["Status Tinggi", badge(safe(p.STATUS_TINGGI))]
      ])
    })));
    state.sources.tapak = source;
    await state.viewer.dataSources.add(source);
  }

  async function loadAnalysisAndHeight() {
    const geojson = await getJSON("analysis");
    const analysis = new Cesium.CustomDataSource("Analisis Kesesuaian");
    const height = new Cesium.CustomDataSource("Batas Ketinggian 15 m");

    geojson.features.forEach(feature => {
      addPolygonFeature(analysis, feature, "analysis", p => {
        const c = statusColor(p.STATUS_KESESUAIAN);
        const z = Number(p.Z_REF_MODEL || 0);
        return {
          height: z,
          extrudedHeight: z + HEIGHT_LIMIT,
          color: c,
          alpha: state.opacity.analysis,
          opacityKey: "analysis",
          name: `Analisis Kesesuaian Bangunan ${safe(p.ID_BANGUNAN)}`,
          description: htmlTable([
            ["Layer", "Analisis Kesesuaian"],
            ["ID Bangunan", escapeHtml(safe(p.ID_BANGUNAN))],
            ["CityJSON ID", escapeHtml(safe(p.CITYJSON_ID))],
            ["NIB", escapeHtml(safe(p.NIB))],
            ["Tipe Hak Dominan", badge(safe(p.TIPEHAK_DOMINAN, "Kosong"))],
            ["Persentase Overlap", `${number(p.PERSEN_OVERLAP, 2)}%`],
            ["Status Kesesuaian", badge(safe(p.STATUS_KESESUAIAN))],
            ["Batas Ekstrusi Visual", `${HEIGHT_LIMIT} m dari Z ground`],
            ["Z Referensi Model", `${number(p.Z_REF_MODEL, 3)} m`],
            ["Tinggi Model", p.TINGGI_MODEL_M == null ? "Tidak tersedia" : `${number(p.TINGGI_MODEL_M, 3)} m`],
            ["Status Tinggi", badge(safe(p.STATUS_TINGGI))],
            ["Status Gabungan", badge(safe(p.STATUS_FINAL))],
            ["Keterangan", escapeHtml(safe(p.KETERANGAN))]
          ])
        };
      });

      addPolygonFeature(height, feature, "height", p => {
        const z = Number(p.Z_REF_MODEL || 0);
        return {
          height: z,
          extrudedHeight: z + HEIGHT_LIMIT,
          color: COLORS.height,
          alpha: state.opacity.height,
          opacityKey: "height",
          name: `Batas Ketinggian 15 m · Bangunan ${safe(p.ID_BANGUNAN)}`,
          description: htmlTable([
            ["Layer", "Batas Ketinggian 15 m"],
            ["ID Bangunan", escapeHtml(safe(p.ID_BANGUNAN))],
            ["Z Dasar", `${number(p.Z_REF_MODEL, 3)} m`],
            ["Batas Tinggi", `${HEIGHT_LIMIT} m`],
            ["Elevasi Puncak Visual", `${number(Number(p.Z_REF_MODEL || 0) + HEIGHT_LIMIT, 3)} m`],
            ["Tinggi Model", p.TINGGI_MODEL_M == null ? "Tidak tersedia" : `${number(p.TINGGI_MODEL_M, 3)} m`],
            ["Status Tinggi", badge(safe(p.STATUS_TINGGI))]
          ])
        };
      });
    });

    height.show = false;
    state.sources.analysis = analysis;
    state.sources.height = height;
    await state.viewer.dataSources.add(analysis);
    await state.viewer.dataSources.add(height);
  }

  function cityVertex(cj, index) {
    const v = cj.vertices[index];
    const s = cj.transform?.scale || [1, 1, 1];
    const t = cj.transform?.translate || [0, 0, 0];
    return [v[0] * s[0] + t[0], v[1] * s[1] + t[1], v[2] * s[2] + t[2]];
  }

  function utmToCartesian(x, y, z) {
    const lonlat = proj4("EPSG:32749", "EPSG:4326", [x, y]);
    return Cesium.Cartesian3.fromDegrees(lonlat[0], lonlat[1], z);
  }

  function extractSurfaces(geom) {
    const result = [];
    if (!geom?.boundaries) return result;
    if (geom.type === "Solid") {
      geom.boundaries.forEach(shell => shell.forEach(surface => result.push(surface)));
    } else if (geom.type === "MultiSurface" || geom.type === "CompositeSurface") {
      geom.boundaries.forEach(surface => result.push(surface));
    } else if (geom.type === "MultiSolid" || geom.type === "CompositeSolid") {
      geom.boundaries.forEach(solid => solid.forEach(shell => shell.forEach(surface => result.push(surface))));
    }
    return result;
  }

  async function loadLOD2CityJSON() {
    if (state.lod2Loaded) return;
    showLoading("Memuat model 3D Roofer LoD2...");
    const [cj, status] = await Promise.all([getJSON("cityjson"), getJSON("status")]);
    state.buildingStatus = status || {};
    const source = new Cesium.CustomDataSource("Model 3D Roofer LoD2");
    let objectCount = 0;
    let faceCount = 0;

    for (const [objectId, obj] of Object.entries(cj.CityObjects || {})) {
      const parentId = String(obj.parents?.[0] || objectId);
      const bs = state.buildingStatus[parentId] || {};
      for (const geom of (obj.geometry || [])) {
        if (String(geom.lod) !== "2.2") continue;
        const surfaces = extractSurfaces(geom);
        for (let sidx = 0; sidx < surfaces.length; sidx++) {
          const outerRing = surfaces[sidx]?.[0];
          if (!outerRing || outerRing.length < 3) continue;
          const positions = outerRing.map(idx => {
            const [x, y, z] = cityVertex(cj, idx);
            return utmToCartesian(x, y, z);
          });
          const entity = source.entities.add({
            id: `lod2-${objectId}-${sidx}`,
            name: `Model 3D Roofer ${parentId}`,
            polygon: {
              hierarchy: new Cesium.PolygonHierarchy(positions),
              perPositionHeight: true,
              material: COLORS.model.withAlpha(state.opacity.lod2),
              outline: true,
              outlineColor: COLORS.modelStroke.withAlpha(.62)
            },
            description: htmlTable([
              ["Layer", "Model 3D Roofer LoD2"],
              ["CityJSON ID", escapeHtml(parentId)],
              ["ID Bangunan", escapeHtml(safe(bs.id_bangunan))],
              ["NIB", escapeHtml(safe(bs.nib))],
              ["Tipe Hak", badge(safe(bs.tipe_hak))],
              ["Status Kesesuaian", badge(safe(bs.status_kesesuaian))],
              ["Z Ground CityJSON", bs.z_ref_model == null ? "-" : `${number(bs.z_ref_model, 3)} m`],
              ["Tinggi Model", bs.tinggi_model_m == null ? "Tidak tersedia" : `${number(bs.tinggi_model_m, 3)} m`],
              ["Batas Tinggi", `${safe(bs.batas_tinggi_m, HEIGHT_LIMIT)} m`],
              ["Status Tinggi", badge(safe(bs.status_tinggi))],
              ["Status Gabungan", badge(safe(bs.status_final, "Model 3D"))],
              ["Keterangan", escapeHtml(safe(bs.keterangan))]
            ])
          });
          entity._sipertahBaseColor = COLORS.model;
          entity._sipertahOpacityKey = "lod2";
          faceCount++;
        }
      }
      objectCount++;
      if (objectCount % 140 === 0) {
        showLoading(`Memuat model 3D Roofer... ${objectCount.toLocaleString("id-ID")} objek`);
        await new Promise(resolve => setTimeout(resolve, 0));
      }
    }

    state.sources.lod2 = source;
    await state.viewer.dataSources.add(source);
    state.lod2Loaded = true;
    $("toggleLOD2").checked = true;
    hideLoading();
    console.info(`SIPERTAH LOD2 loaded: ${objectCount} objects, ${faceCount} faces`);
  }

  function updateLayerOpacity(key, value) {
    const alpha = Math.max(0, Math.min(1, Number(value) / 100));
    state.opacity[key] = alpha;
    const source = state.sources[key];
    if (!source) return;
    source.entities.values.forEach(entity => {
      if (!entity.polygon || !entity._sipertahBaseColor) return;
      const scale = entity._sipertahOpacityScale ?? 1;
      entity.polygon.material = entity._sipertahBaseColor.withAlpha(alpha * scale);
      entity.polygon.outlineColor = entity._sipertahBaseColor.withAlpha(Math.max(.25, alpha));
    });
  }

  async function zoomToStudyArea() {
    const bbox = state.stats?.bbox || [112.75563046, -7.36017142, 112.765077, -7.35552415];
    const rectangle = Cesium.Rectangle.fromDegrees(bbox[0], bbox[1], bbox[2], bbox[3]);
    await state.viewer.camera.flyTo({
      destination: rectangle,
      duration: 1.15,
      orientation: { heading: Cesium.Math.toRadians(0), pitch: Cesium.Math.toRadians(-58), roll: 0 }
    });
  }

  function updateStatsUI() {
    const s = state.stats || {};
    $("statBangunan").textContent = (s.total_buildings_cityjson ?? "-").toLocaleString?.("id-ID") ?? s.total_buildings_cityjson ?? "-";
    $("statPersil").textContent = (s.total_persil ?? "-").toLocaleString?.("id-ID") ?? s.total_persil ?? "-";
    $("statSesuai").textContent = (s.status_kesesuaian?.Sesuai ?? "-").toLocaleString?.("id-ID") ?? s.status_kesesuaian?.Sesuai ?? "-";

    const z = s.z_reference || {};
    const rows = [
      ["Bidang tanah", s.total_persil],
      ["Tapak bangunan", s.total_tapak],
      ["Bangunan CityJSON", s.total_buildings_cityjson],
      ["BuildingPart CityJSON", s.total_buildingparts_cityjson],
      ["Analisis sesuai", s.status_kesesuaian?.Sesuai],
      ["Perlu verifikasi", s.status_kesesuaian?.["Perlu Verifikasi"]],
      ["Status gabungan sesuai", s.status_final?.Sesuai],
      ["Gabungan perlu verifikasi", s.status_final?.["Perlu Verifikasi"]],
      ["Melebihi 15 m", s.status_tinggi?.Melanggar],
      ["Maksimum tinggi model", `${number(s.height_model?.max_m, 3)} m`],
      ["Z ground median", `${number(z.ground_median_m, 3)} m`],
      ["CityJSON tanpa tapak", (s.cityjson_unmatched_buildings || []).join(", ") || "tidak ada"]
    ];
    $("summaryBox").innerHTML = rows.map(([k, v]) => `<div class="summary-item"><span>${escapeHtml(k)}</span><strong>${escapeHtml(safe(v))}</strong></div>`).join("");
  }

  function bindUI() {
    const toggles = {
      toggleAOI: "aoi",
      togglePersil: "persil",
      toggleTapak: "tapak",
      toggleAnalysis: "analysis",
      toggleHeightLimit: "height"
    };
    Object.entries(toggles).forEach(([id, key]) => {
      $(id).addEventListener("change", e => {
        if (state.sources[key]) state.sources[key].show = e.target.checked;
      });
    });

    $("toggleLOD2").addEventListener("change", async e => {
      if (e.target.checked && !state.lod2Loaded) await loadLOD2CityJSON();
      if (state.sources.lod2) state.sources.lod2.show = e.target.checked;
    });

    $("btnLoadLOD2").addEventListener("click", async () => {
      $("toggleLOD2").checked = true;
      await loadLOD2CityJSON();
      if (state.sources.lod2) state.sources.lod2.show = true;
    });

    $("btnZoom").addEventListener("click", zoomToStudyArea);
    $("basemapSelect").addEventListener("change", e => setBasemap(e.target.value));
    $("opacityPersil").addEventListener("input", e => updateLayerOpacity("persil", e.target.value));
    $("opacityTapak").addEventListener("input", e => updateLayerOpacity("tapak", e.target.value));
    $("opacityAnalysis").addEventListener("input", e => updateLayerOpacity("analysis", e.target.value));
    $("opacityHeight").addEventListener("input", e => updateLayerOpacity("height", e.target.value));
    $("opacityLOD2").addEventListener("input", e => updateLayerOpacity("lod2", e.target.value));
  }

  async function init() {
    bindUI();
    createViewer();
    showLoading("Menyiapkan data SIPERTAH...");
    await checkBackend();
    state.stats = await getJSON("stats");
    updateStatsUI();
    showLoading("Memuat AOI, peta bidang, tapak, dan analisis kesesuaian...");
    await Promise.all([loadAOI(), loadPersil(), loadTapak(), loadAnalysisAndHeight()]);
    await zoomToStudyArea();
    hideLoading();
  }

  init().catch(err => {
    console.error(err);
    showLoading("Gagal memuat data SIPERTAH. Periksa koneksi internet, deployment Vercel, atau jalankan START_SIPERTAH.bat.");
    setConnection("offline", "Data belum terbaca dari aplikasi terpadu.");
  });
})();
