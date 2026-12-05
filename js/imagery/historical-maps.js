import { state } from "../state.js";
import { refreshPinsForMapMode } from "../pins/pins.js?v=2";
import { invalidatePinHeightCache } from "../pins/pin-heights.js";
import { dom } from "../config/dom.js?v=5";
import { renderMemoryPins } from "../memory/memory-pins.js?v=6";
import { syncPlaceLabelsVisibility } from "../map/place-labels.js?v=3";
import { syncMobileTopMenu } from "../ui/mobile-top-menu.js?v=2";
import {
  GOOGLE_MAPS_2D_LABELS_ASSET_ID,
  GOOGLE_MAPS_2D_SATELLITE_ASSET_ID,
  HISTORICAL_MAP_BRIGHTNESS,
  HISTORICAL_MAP_GAMMA,
  HISTORICAL_MAP_MAX_ZOOM_LEVEL
} from "../config/constants.js?v=5";

const GSI_TILE_BASE = "https://cyberjapandata.gsi.go.jp/xyz/";

const MODERN_MAP_LAYER_3D = { id: "modern3d", label: "3D地図（現在）" };
const MODERN_MAP_LAYER_2D = { id: "modern2d", label: "航空写真（現在）" };

/** 2D は「ラベルなし航空写真」の上に「道路名・施設情報の透過レイヤー」を重ねる（下から順） */
const GOOGLE_2D_LAYER_KINDS = ["satellite", "labels"];
const GOOGLE_2D_LAYER_OPTIONS = {
  satellite: {
    name: "Satellite",
    request: { assetId: GOOGLE_MAPS_2D_SATELLITE_ASSET_ID, mapType: "satellite" }
  },
  labels: {
    name: "Roadmap overlay",
    request: {
      assetId: GOOGLE_MAPS_2D_LABELS_ASSET_ID,
      overlayLayerType: "layerRoadmap",
      // 航空写真上でも店舗・施設（POI）を表示する
      styles: [
        { featureType: "poi", stylers: [{ visibility: "on" }] },
        { featureType: "poi.business", stylers: [{ visibility: "on" }] }
      ]
    }
  }
};

const google2dLayers = { satellite: null, labels: null };
const google2dLayerPromises = { satellite: null, labels: null };
/** 道路名・施設情報を出すか（チェックボックス連動・初期はオフ） */
let google2dLabelsEnabled = false;
/** 旧 3D ドレープラベル用（現在は未使用。タイル破棄時の参照クリアのみ） */
let google3dLabelsLayer = null;

/**
 * 地理院タイルの実撮影期間（photoStart〜photoEnd）。
 * 選択年と一致する写真がない場合は最寄りの期間を選ぶ。
 * 例: 1955年 → 1951–1960 のタイルは無いので 1945–1950（ort_USA10）
 */
const DECADE_MAP_LAYERS = [
  { photoStart: 2020, photoEnd: 2099, id: "seamlessphoto", min: 14, max: 18, ext: "jpg", label: "最新空中写真" },
  { photoStart: 2007, photoEnd: 2019, id: "nendophoto", min: 14, max: 18, ext: "png", label: "2010年代", fallback: { id: "ort", min: 14, max: 18, ext: "jpg" } },
  { photoStart: 1991, photoEnd: 2006, id: "ort", min: 14, max: 18, ext: "jpg", label: "2007年頃" },
  { photoStart: 1987, photoEnd: 1990, id: "gazo4", min: 10, max: 17, ext: "jpg", label: "1987–1990年" },
  { photoStart: 1984, photoEnd: 1986, id: "gazo3", min: 10, max: 17, ext: "jpg", label: "1984–1986年" },
  { photoStart: 1979, photoEnd: 1983, id: "gazo2", min: 10, max: 17, ext: "jpg", label: "1979–1983年" },
  { photoStart: 1974, photoEnd: 1978, id: "gazo1", min: 10, max: 17, ext: "jpg", label: "1974–1978年" },
  { photoStart: 1961, photoEnd: 1969, id: "ort_old10", min: 10, max: 17, ext: "png", label: "1961–1969年" },
  { photoStart: 1945, photoEnd: 1950, id: "ort_USA10", min: 10, max: 17, ext: "png", label: "1945–1950年" },
  { photoStart: 1930, photoEnd: 1944, id: "ort_riku10", min: 13, max: 18, ext: "png", label: "1936–1942年頃" }
];

/** 地理院タイルで利用できる最古の年代（これ未満は個別バーなし） */
export const EARLIEST_MAPPED_DECADE = DECADE_MAP_LAYERS[DECADE_MAP_LAYERS.length - 1].photoStart;

export function decadeHasHistoricalMap(decadeStart) {
  return decadeStart >= EARLIEST_MAPPED_DECADE;
}

export function getAvailableMapDecades() {
  return DECADE_MAP_LAYERS
    .map(function (layer) { return layer.photoStart; })
    .sort(function (a, b) { return a - b; });
}

export function syncMapDisplayMode() {
  applyHistoricalMapLayer(state.selectedYear);
}

export function getCurrentMapYear() {
  return new Date().getFullYear();
}

export function isModernMapYear(year) {
  return year !== null && year >= getCurrentMapYear();
}

function yearDistanceToPhotoRange(year, start, end) {
  if (year < start) return start - year;
  if (year > end) return year - end;
  return 0;
}

function photoRangeMidpoint(layer) {
  return (layer.photoStart + layer.photoEnd) / 2;
}

export function resolveLayerForYear(year) {
  if (isModernMapYear(year)) {
    return state.mapGeometryMode === "2d" ? MODERN_MAP_LAYER_2D : MODERN_MAP_LAYER_3D;
  }

  let best = DECADE_MAP_LAYERS[DECADE_MAP_LAYERS.length - 1];
  let bestDist = Infinity;

  for (let i = 0; i < DECADE_MAP_LAYERS.length; i++) {
    const layer = DECADE_MAP_LAYERS[i];
    const dist = yearDistanceToPhotoRange(year, layer.photoStart, layer.photoEnd);
    if (dist < bestDist) {
      bestDist = dist;
      best = layer;
      continue;
    }
    if (dist !== bestDist) continue;

    // 同距離なら撮影期間の中心が近い方。それも同じなら新しい写真を優先
    const bestMidGap = Math.abs(year - photoRangeMidpoint(best));
    const layerMidGap = Math.abs(year - photoRangeMidpoint(layer));
    if (layerMidGap < bestMidGap || (layerMidGap === bestMidGap && layer.photoStart > best.photoStart)) {
      best = layer;
    }
  }

  return materializeLayerConfig(best, year);
}

function materializeLayerConfig(layer, year) {
  if (layer.id !== "nendophoto") {
    return {
      from: layer.photoStart,
      photoStart: layer.photoStart,
      photoEnd: layer.photoEnd,
      id: layer.id,
      min: layer.min,
      max: layer.max,
      ext: layer.ext,
      label: layer.label,
      fallback: layer.fallback
    };
  }
  const photoYear = Math.max(2007, Math.min(2019, year));
  return {
    from: layer.photoStart,
    photoStart: layer.photoStart,
    photoEnd: layer.photoEnd,
    id: "nendophoto" + photoYear,
    min: layer.min,
    max: layer.max,
    ext: layer.ext,
    label: photoYear + "年頃",
    fallback: layer.fallback
  };
}

function ensureDefaultImageryLayer() {
  if (!state.viewer || state.defaultImageryLayer) return;
  const layers = state.viewer.imageryLayers;
  if (layers.length > 0) {
    state.defaultImageryLayer = layers.get(0);
  }
}

function showDefaultImageryLayer() {
  ensureDefaultImageryLayer();
  if (!state.defaultImageryLayer || !state.viewer) return;
  state.defaultImageryLayer.show = true;
  state.viewer.imageryLayers.lowerToBottom(state.defaultImageryLayer);
}

function hideGoogle2dLayers() {
  GOOGLE_2D_LAYER_KINDS.forEach(function (kind) {
    if (google2dLayers[kind]) google2dLayers[kind].show = false;
  });
}

function shouldShowMapInfoLabels() {
  return google2dLabelsEnabled
    && !state.historicalMapActive
    && Boolean(state.appMode);
}

/** 2D 航空写真用：地球上のラベル層 */
function syncGoogle2dGlobeLabelsLayer() {
  const viewer = state.viewer;
  if (!viewer) return;

  const showLabels = shouldShowMapInfoLabels() && state.mapGeometryMode === "2d";

  if (!google2dLayers.labels) {
    if (!showLabels) return;
    ensureGoogle2dLayer("labels").then(function () {
      if (!shouldShowMapInfoLabels() || state.mapGeometryMode !== "2d") return;
      syncGoogle2dGlobeLabelsLayer();
      if (state.viewer) state.viewer.scene.requestRender();
    });
    return;
  }

  google2dLayers.labels.show = showLabels;
  if (showLabels) {
    viewer.imageryLayers.raiseToTop(google2dLayers.labels);
  }
}

function resetGoogle3dLabelsLayerRef() {
  google3dLabelsLayer = null;
}

/** 地図情報は 2D のみ（3D では出さない） */
export function syncMapInfoLabels() {
  if (google3dLabelsLayer) google3dLabelsLayer.show = false;
  syncGoogle2dGlobeLabelsLayer();
}

function showGoogle2dLayers() {
  const viewer = state.viewer;
  if (!viewer) return;
  // 標準影像は最下層に残し、Google 2D タイル到着までの隙間で青地球が出ないようにする
  showDefaultImageryLayer();
  if (google2dLayers.satellite) {
    google2dLayers.satellite.show = true;
    viewer.imageryLayers.raiseToTop(google2dLayers.satellite);
  }
  syncMapInfoLabels();
}

function ensureGoogle2dLayers() {
  return Promise.all(GOOGLE_2D_LAYER_KINDS.map(ensureGoogle2dLayer));
}

/** Cesium ion 経由で Google Maps 2D の各レイヤーを用意する（失敗時は標準地図のまま） */
function ensureGoogle2dLayer(kind) {
  if (!state.viewer) return Promise.resolve(null);
  if (google2dLayers[kind]) return Promise.resolve(google2dLayers[kind]);
  if (google2dLayerPromises[kind]) return google2dLayerPromises[kind];

  if (
    typeof Cesium === "undefined"
    || typeof Cesium.Google2DImageryProvider === "undefined"
    || typeof Cesium.Google2DImageryProvider.fromIonAssetId !== "function"
  ) {
    console.warn("Google2DImageryProvider が使えないため、標準地図のまま表示します");
    return Promise.resolve(null);
  }

  const options = GOOGLE_2D_LAYER_OPTIONS[kind];
  google2dLayerPromises[kind] = Cesium.Google2DImageryProvider.fromIonAssetId(Object.assign({
    language: "ja",
    region: "JP"
  }, options.request)).then(function (provider) {
    if (!state.viewer) return null;
    const layer = state.viewer.imageryLayers.addImageryProvider(provider);
    layer.show = false;
    google2dLayers[kind] = layer;
    return layer;
  }).catch(function (err) {
    console.warn("Google Maps 2D " + options.name + " の読み込みに失敗:", err);
    google2dLayerPromises[kind] = null;
    return null;
  });

  return google2dLayerPromises[kind];
}

function createGsiUrlTemplateProvider(config) {
  return new Cesium.UrlTemplateImageryProvider({
    url: GSI_TILE_BASE + config.id + "/{z}/{x}/{y}." + config.ext,
    minimumLevel: config.min,
    maximumLevel: Math.min(config.max, HISTORICAL_MAP_MAX_ZOOM_LEVEL),
    tilingScheme: new Cesium.WebMercatorTilingScheme(),
    credit: "国土地理院"
  });
}

function wrapImageryProviderWithFallback(primary, fallback) {
  const wrapper = Object.create(primary);
  wrapper.requestImage = function (x, y, level, request) {
    const primaryResult = primary.requestImage(x, y, level, request);
    if (!Cesium.defined(primaryResult)) {
      return fallback.requestImage(x, y, level, request);
    }
    return Promise.resolve(primaryResult).then(function (image) {
      if (image) return image;
      return fallback.requestImage(x, y, level, request);
    }).catch(function () {
      return fallback.requestImage(x, y, level, request);
    });
  };
  return wrapper;
}

function createGsiProvider(config) {
  const primary = createGsiUrlTemplateProvider(config);
  if (!config.fallback) return primary;
  const fallback = createGsiUrlTemplateProvider(config.fallback);
  return wrapImageryProviderWithFallback(primary, fallback);
}

function removeHistoricalImageryOnly() {
  const viewer = state.viewer;
  if (!viewer || !state.historicalImageryLayer) return;
  viewer.imageryLayers.remove(state.historicalImageryLayer, true);
  state.historicalImageryLayer = null;
}

function removeHistoricalLayers() {
  const viewer = state.viewer;
  if (!viewer) return;

  removeHistoricalImageryOnly();
  if (state.basePaleLayer) {
    viewer.imageryLayers.remove(state.basePaleLayer, true);
    state.basePaleLayer = null;
  }
}

function setModernView() {
  const viewer = state.viewer;
  if (!viewer) return;

  state.historicalMapActive = false;
  invalidatePinHeightCache();

  ensureDefaultImageryLayer();
  removeHistoricalLayers();
  showDefaultImageryLayer();

  if (state.mapGeometryMode === "2d") {
    applyModernFlatGeometry(viewer);
  } else if (state.usesGoogle3DTiles && state.google3dTileset) {
    if (google2dLayers.satellite) google2dLayers.satellite.show = false;
    // Google 3D の下に標準地図を常に残し、タイル待ち／隙間で宇宙にならないようにする
    viewer.scene.globe.show = true;
    viewer.scene.globe.depthTestAgainstTerrain = false;
    showModernGeometry();
    syncMapInfoLabels();
  } else if (state.fallbackBuildings) {
    if (google2dLayers.satellite) google2dLayers.satellite.show = false;
    viewer.scene.globe.show = true;
    viewer.scene.globe.depthTestAgainstTerrain = true;
    showModernGeometry();
    syncMapInfoLabels();
  } else {
    if (google2dLayers.satellite) google2dLayers.satellite.show = false;
    viewer.scene.globe.show = true;
    viewer.scene.globe.depthTestAgainstTerrain = false;
    hideModernGeometry();
    syncMapInfoLabels();
  }

  refreshPinsForMapMode();
  viewer.scene.requestRender();
}

/** 現代地図を平面表示（Google 3D を隠し、Google 2D 航空写真＋施設ラベルを載せる） */
function applyModernFlatGeometry(viewer) {
  hideModernGeometry();
  viewer.scene.globe.show = true;
  viewer.scene.globe.depthTestAgainstTerrain = false;
  // Cesium 既定の青地球が一瞬見えないよう、歴史地図と同じく黒下地にする
  viewer.scene.globe.baseColor = Cesium.Color.BLACK;

  // 読込前〜タイル隙間とも標準地図を下敷きにし、Google 2D をその上に重ねる
  showDefaultImageryLayer();
  showGoogle2dLayers();
  ensureGoogle2dLayers().then(function () {
    if (state.mapGeometryMode !== "2d" || state.historicalMapActive) return;
    showGoogle2dLayers();
    viewer.scene.requestRender();
  });
}

function hideModernGeometry() {
  if (state.google3dTileset) {
    state.google3dTileset.show = false;
  }
  if (state.fallbackBuildings) {
    state.fallbackBuildings.show = false;
  }
}

function showModernGeometry() {
  if (state.google3dTileset) {
    state.google3dTileset.show = true;
  }
  if (state.fallbackBuildings) {
    state.fallbackBuildings.show = true;
  }
}

function mountHistoricalImageryLayer(viewer, config) {
  removeHistoricalImageryOnly();
  // Cesium 標準地図を下敷きにし、空中写真の端ピクセルが伸びるのを防ぐ
  showDefaultImageryLayer();
  // 範囲を限定しないため、引いた視点で最小ズームの地理院タイルを大量に要求しないよう、
  // 地形レベルが地理院タイルの最小ズーム相当に満たないときはこの層を描かない（標準地図が見える）
  state.historicalImageryLayer = new Cesium.ImageryLayer(createGsiProvider(config), {
    minimumTerrainLevel: Math.max(0, config.min - 1)
  });
  viewer.imageryLayers.add(state.historicalImageryLayer);
  state.historicalImageryLayer.alpha = 1.0;
  state.historicalImageryLayer.brightness = HISTORICAL_MAP_BRIGHTNESS;
  state.historicalImageryLayer.gamma = HISTORICAL_MAP_GAMMA;
  state.historicalMapActive = true;
  refreshPinsForMapMode();
  viewer.scene.requestRender();
}

function setHistoricalView(year) {
  const viewer = state.viewer;
  const config = resolveLayerForYear(year);
  if (!viewer || !config) return;

  state.historicalMapActive = true;
  invalidatePinHeightCache();

  hideModernGeometry();
  hideGoogle2dLayers();
  if (google3dLabelsLayer) google3dLabelsLayer.show = false;

  viewer.scene.globe.show = true;
  viewer.scene.globe.depthTestAgainstTerrain = false;
  viewer.scene.globe.baseColor = Cesium.Color.BLACK;
  showDefaultImageryLayer();
  mountHistoricalImageryLayer(viewer, config);
}

export function applyHistoricalMapLayer(year) {
  if (year === null || isModernMapYear(year)) {
    setModernView();
  } else {
    setHistoricalView(year);
  }
  updateMapGeometrySwitcherUI();
}

/** 現代地図の 3D / 2D 切替。記憶編・過去年代地図のときは変更不可 */
export function setMapGeometryMode(mode) {
  if (state.appMode === "memory") return;
  if (isMapGeometrySwitcherLocked()) return;

  const next = mode === "2d" ? "2d" : "3d";
  if (state.mapGeometryMode === next) {
    updateMapGeometrySwitcherUI();
    return;
  }
  state.mapGeometryMode = next;
  updateMapGeometrySwitcherUI();
  applyHistoricalMapLayer(state.selectedYear);
  syncPlaceLabelsVisibility();
  if (dom.yearFilterLabel) {
    const labelYear = state.selectedYear === null ? getCurrentMapYear() : state.selectedYear;
    if (isModernMapYear(labelYear)) {
      dom.yearFilterLabel.textContent = resolveLayerForYear(labelYear).label;
    }
  }
  if (state.appMode === "memory") {
    renderMemoryPins(state.filteredMemoryPhotos);
  }
}

/** 記憶編は 3D 固定。過去年代の歴史地図表示中も 3D/2D を切り替えられない */
export function isMapGeometrySwitcherLocked() {
  return state.appMode === "memory" || Boolean(state.historicalMapActive);
}

export function updateMapGeometrySwitcherUI() {
  const locked = isMapGeometrySwitcherLocked();
  // 歴史地図中は見た目として 2D を強調（設定値 mapGeometryMode は保持）
  const is3d = !locked && state.mapGeometryMode !== "2d";

  if (dom.mapGeometrySwitcher) {
    dom.mapGeometrySwitcher.classList.toggle("is-disabled", locked);
    dom.mapGeometrySwitcher.setAttribute("aria-disabled", locked ? "true" : "false");
    dom.mapGeometrySwitcher.title = state.appMode === "memory"
      ? "記憶編は 3D のみです"
      : locked
        ? "過去の年代地図では 3D / 2D を切り替えられません"
        : "";
  }

  if (dom.mapGeometry3d) {
    dom.mapGeometry3d.classList.toggle("active", is3d);
    dom.mapGeometry3d.setAttribute("aria-pressed", is3d ? "true" : "false");
    dom.mapGeometry3d.disabled = locked;
  }
  if (dom.mapGeometry2d) {
    dom.mapGeometry2d.classList.toggle("active", !is3d);
    dom.mapGeometry2d.setAttribute("aria-pressed", !is3d ? "true" : "false");
    dom.mapGeometry2d.disabled = locked;
  }

  updateMapInfoToggleUI();
  syncMobileTopMenu();
}

function isMapInfoToggleVisible() {
  // 2D 航空写真のときだけ。3D・歴史地図・起動前は隠す
  return Boolean(state.appMode)
    && !state.historicalMapActive
    && state.mapGeometryMode === "2d";
}

function updateMapInfoToggleUI() {
  if (!dom.mapInfoToggle) return;
  const visible = isMapInfoToggleVisible();
  dom.mapInfoToggle.classList.toggle("hidden", !visible);
  if (dom.mapInfoCheckbox) {
    dom.mapInfoCheckbox.checked = google2dLabelsEnabled;
  }
  syncMobileTopMenu();
}

/** 道路名・施設情報の表示切替（2D のみ有効） */
export function setGoogle2dLabelsEnabled(enabled) {
  google2dLabelsEnabled = Boolean(enabled);
  updateMapInfoToggleUI();
  if (state.historicalMapActive || state.mapGeometryMode !== "2d") {
    if (google2dLayers.labels) google2dLayers.labels.show = false;
    if (google3dLabelsLayer) google3dLabelsLayer.show = false;
    if (state.viewer) state.viewer.scene.requestRender();
    return;
  }
  showGoogle2dLayers();
  if (state.viewer) state.viewer.scene.requestRender();
}

/** 3D タイル破棄時にドレープレイヤー参照をクリア */
export function clearGoogle3dMapInfoLabels() {
  resetGoogle3dLabelsLayerRef();
}

export function setupMapGeometrySwitcher() {
  updateMapGeometrySwitcherUI();
  if (dom.mapGeometry3d) {
    dom.mapGeometry3d.addEventListener("click", function () {
      setMapGeometryMode("3d");
    });
  }
  if (dom.mapGeometry2d) {
    dom.mapGeometry2d.addEventListener("click", function () {
      setMapGeometryMode("2d");
    });
  }
  if (dom.mapInfoCheckbox) {
    dom.mapInfoCheckbox.addEventListener("change", function () {
      setGoogle2dLabelsEnabled(dom.mapInfoCheckbox.checked);
    });
  }
}

export function initHistoricalMaps(viewer) {
  state.viewer = viewer;
  ensureDefaultImageryLayer();
  // 2D 切替を速くするため、航空写真と施設ラベルを先行読込
  ensureGoogle2dLayers();
}
