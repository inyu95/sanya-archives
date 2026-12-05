import { state } from "../state.js";
import { refreshPinsForMapMode } from "../pins/pins.js?v=2";
import { invalidatePinHeightCache } from "../pins/pin-heights.js";
import { dom } from "../config/dom.js?v=4";
import { renderMemoryPins } from "../memory/memory-pins.js?v=2";
import { syncPlaceLabelsVisibility } from "../map/place-labels.js?v=3";
import {
  GOOGLE_MAPS_2D_LABELS_ASSET_ID,
  GOOGLE_MAPS_2D_SATELLITE_ASSET_ID,
  HISTORICAL_MAP_BRIGHTNESS,
  HISTORICAL_MAP_FALLBACK_BOUNDS,
  HISTORICAL_MAP_GAMMA,
  HISTORICAL_MAP_MAX_CAMERA_DISTANCE,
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
/** 2D 航空写真上の道路名・施設情報レイヤーを出すか（チェックボックス連動） */
let google2dLabelsEnabled = true;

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

function getHistoricalMapRectangle() {
  const b = HISTORICAL_MAP_FALLBACK_BOUNDS;
  return Cesium.Rectangle.fromDegrees(b.west, b.south, b.east, b.north);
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

function showGoogle2dLayers() {
  const viewer = state.viewer;
  if (!viewer) return;
  // 標準影像（Bing 等）が前面に残ると Google 2D が隠れるため、航空写真が揃ったら非表示にする
  if (state.defaultImageryLayer && google2dLayers.satellite) {
    state.defaultImageryLayer.show = false;
  }
  if (google2dLayers.satellite) {
    google2dLayers.satellite.show = true;
    viewer.imageryLayers.raiseToTop(google2dLayers.satellite);
  }
  if (google2dLayers.labels) {
    google2dLayers.labels.show = google2dLabelsEnabled;
    if (google2dLabelsEnabled) {
      viewer.imageryLayers.raiseToTop(google2dLayers.labels);
    }
  }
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

function createGsiUrlTemplateProvider(config, rectangle) {
  return new Cesium.UrlTemplateImageryProvider({
    url: GSI_TILE_BASE + config.id + "/{z}/{x}/{y}." + config.ext,
    minimumLevel: config.min,
    maximumLevel: Math.min(config.max, HISTORICAL_MAP_MAX_ZOOM_LEVEL),
    tilingScheme: new Cesium.WebMercatorTilingScheme(),
    rectangle: rectangle,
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

function createGsiProvider(config, rectangle) {
  const primary = createGsiUrlTemplateProvider(config, rectangle);
  if (!config.fallback) return primary;
  const fallback = createGsiUrlTemplateProvider(config.fallback, rectangle);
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

function isCartographicInRectangle(carto, rectangle) {
  return carto.longitude >= rectangle.west
    && carto.longitude <= rectangle.east
    && carto.latitude >= rectangle.south
    && carto.latitude <= rectangle.north;
}

function getViewCenterCartographic(viewer) {
  const scene = viewer.scene;
  const canvas = scene.canvas;
  const center = new Cesium.Cartesian2(canvas.clientWidth / 2, canvas.clientHeight / 2);

  if (scene.mode === Cesium.SceneMode.SCENE3D) {
    const picked = scene.pickPosition(center);
    if (Cesium.defined(picked)) {
      return Cesium.Cartographic.fromCartesian(picked);
    }
  }

  const ray = viewer.camera.getPickRay(center);
  if (!ray) return null;

  const hit = scene.globe.pick(ray, scene);
  if (!hit) return null;

  return Cesium.Cartographic.fromCartesian(hit);
}

function clampCameraToRectangle(viewer) {
  const carto = viewer.camera.positionCartographic;
  if (!carto) return;

  const rectangle = getHistoricalMapRectangle();
  if (isCartographicInRectangle(carto, rectangle)) return;

  const viewCenter = getViewCenterCartographic(viewer);
  if (viewCenter && isCartographicInRectangle(viewCenter, rectangle)) return;

  const lon = Cesium.Math.clamp(carto.longitude, rectangle.west, rectangle.east);
  const lat = Cesium.Math.clamp(carto.latitude, rectangle.south, rectangle.north);
  const camera = viewer.camera;
  camera.setView({
    destination: Cesium.Cartesian3.fromRadians(lon, lat, carto.height),
    orientation: {
      heading: camera.heading,
      pitch: camera.pitch,
      roll: camera.roll
    }
  });
}

function applyHistoricalCameraConstraints(viewer) {
  const controller = viewer.scene.screenSpaceCameraController;

  if (!state.historicalCameraSaved) {
    state.historicalCameraSaved = {
      maximumZoomDistance: controller.maximumZoomDistance,
      minimumZoomDistance: controller.minimumZoomDistance,
      enableCollisionDetection: controller.enableCollisionDetection
    };
  }

  controller.maximumZoomDistance = HISTORICAL_MAP_MAX_CAMERA_DISTANCE;
  controller.minimumZoomDistance = 50;
  controller.enableCollisionDetection = false;

  if (state.historicalCameraClamp) {
    viewer.camera.moveEnd.removeEventListener(state.historicalCameraClamp);
  }

  state.historicalCameraClamp = function () {
    clampCameraToRectangle(viewer);
  };
  viewer.camera.moveEnd.addEventListener(state.historicalCameraClamp);
}

function restoreCameraConstraints(viewer) {
  const controller = viewer.scene.screenSpaceCameraController;

  if (state.historicalCameraClamp) {
    viewer.camera.moveEnd.removeEventListener(state.historicalCameraClamp);
    state.historicalCameraClamp = null;
  }

  if (state.historicalCameraSaved) {
    controller.maximumZoomDistance = state.historicalCameraSaved.maximumZoomDistance;
    controller.minimumZoomDistance = state.historicalCameraSaved.minimumZoomDistance;
    // Photorealistic 3D では衝突オンだとチルトが押し戻されるため、常にオフへ戻す
    controller.enableCollisionDetection = false;
    state.historicalCameraSaved = null;
  }
}

function setModernView() {
  const viewer = state.viewer;
  if (!viewer) return;

  state.historicalMapActive = false;
  invalidatePinHeightCache();

  ensureDefaultImageryLayer();
  removeHistoricalLayers();
  restoreCameraConstraints(viewer);
  showDefaultImageryLayer();

  if (state.mapGeometryMode === "2d") {
    applyModernFlatGeometry(viewer);
  } else if (state.usesGoogle3DTiles && state.google3dTileset) {
    hideGoogle2dLayers();
    // Google 3D の下に標準地図を常に残し、タイル待ち／隙間で宇宙にならないようにする
    viewer.scene.globe.show = true;
    viewer.scene.globe.depthTestAgainstTerrain = false;
    showModernGeometry();
  } else if (state.fallbackBuildings) {
    hideGoogle2dLayers();
    viewer.scene.globe.show = true;
    viewer.scene.globe.depthTestAgainstTerrain = true;
    showModernGeometry();
  } else {
    hideGoogle2dLayers();
    viewer.scene.globe.show = true;
    viewer.scene.globe.depthTestAgainstTerrain = false;
    hideModernGeometry();
  }

  refreshPinsForMapMode();
  viewer.scene.requestRender();
}

/** 現代地図を平面表示（Google 3D を隠し、Google 2D 航空写真＋施設ラベルを載せる） */
function applyModernFlatGeometry(viewer) {
  hideModernGeometry();
  viewer.scene.globe.show = true;
  viewer.scene.globe.depthTestAgainstTerrain = false;

  if (google2dLayers.satellite && google2dLayers.labels) {
    showGoogle2dLayers();
    return;
  }

  // 読込前は標準地図を下敷きにし、Google 2D 到着後に差し替える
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

function mountHistoricalImageryLayer(viewer, config, options) {
  const rectangle = getHistoricalMapRectangle();
  removeHistoricalImageryOnly();
  // Cesium 標準地図を下敷きにし、空中写真の端ピクセルが伸びるのを防ぐ
  showDefaultImageryLayer();
  state.historicalImageryLayer = viewer.imageryLayers.addImageryProvider(createGsiProvider(config, rectangle));
  state.historicalImageryLayer.alpha = 1.0;
  state.historicalImageryLayer.brightness = HISTORICAL_MAP_BRIGHTNESS;
  state.historicalImageryLayer.gamma = HISTORICAL_MAP_GAMMA;
  state.historicalMapActive = true;
  if (!options || !options.skipCameraClamp) {
    clampCameraToRectangle(viewer);
  }
  refreshPinsForMapMode();
  viewer.scene.requestRender();
}

function isCameraInHistoricalArea(viewer, rectangle) {
  const carto = viewer.camera.positionCartographic;
  if (!carto) return false;
  return carto.longitude >= rectangle.west
    && carto.longitude <= rectangle.east
    && carto.latitude >= rectangle.south
    && carto.latitude <= rectangle.north
    && carto.height <= HISTORICAL_MAP_MAX_CAMERA_DISTANCE * 1.2;
}

function isCameraViewingHistoricalArea(viewer, rectangle) {
  if (isCameraInHistoricalArea(viewer, rectangle)) return true;

  const viewCenter = getViewCenterCartographic(viewer);
  return viewCenter !== null && isCartographicInRectangle(viewCenter, rectangle);
}

function flyToHistoricalArea(viewer, rectangle, onComplete) {
  const camera = viewer.camera;
  const carto = camera.positionCartographic;
  const center = Cesium.Rectangle.center(rectangle);
  const height = carto
    ? Cesium.Math.clamp(carto.height, 50, HISTORICAL_MAP_MAX_CAMERA_DISTANCE)
    : HISTORICAL_MAP_MAX_CAMERA_DISTANCE * 0.5;

  viewer.camera.cancelFlight();
  viewer.camera.flyTo({
    destination: Cesium.Cartesian3.fromRadians(center.longitude, center.latitude, height),
    orientation: {
      heading: camera.heading,
      pitch: camera.pitch,
      roll: camera.roll
    },
    duration: 0.8,
    complete: onComplete,
    cancel: onComplete
  });
}

function setHistoricalView(year) {
  const viewer = state.viewer;
  const config = resolveLayerForYear(year);
  if (!viewer || !config) return;

  const rectangle = getHistoricalMapRectangle();
  const wasActive = state.historicalMapActive;
  const preserveCamera = wasActive || isCameraViewingHistoricalArea(viewer, rectangle);

  state.historicalMapActive = true;
  invalidatePinHeightCache();

  hideModernGeometry();
  hideGoogle2dLayers();

  viewer.scene.globe.show = true;
  viewer.scene.globe.depthTestAgainstTerrain = false;
  viewer.scene.globe.baseColor = Cesium.Color.BLACK;
  showDefaultImageryLayer();
  applyHistoricalCameraConstraints(viewer);

  if (!preserveCamera) {
    flyToHistoricalArea(viewer, rectangle, function () {
      mountHistoricalImageryLayer(viewer, config);
    });
    return;
  }

  mountHistoricalImageryLayer(viewer, config, { skipCameraClamp: true });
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
}

function isMapInfoToggleVisible() {
  const geometryVisible = !dom.mapGeometrySwitcher || !dom.mapGeometrySwitcher.classList.contains("hidden");
  return geometryVisible && state.mapGeometryMode === "2d" && !state.historicalMapActive;
}

function updateMapInfoToggleUI() {
  if (!dom.mapInfoToggle) return;
  const visible = isMapInfoToggleVisible();
  dom.mapInfoToggle.classList.toggle("hidden", !visible);
  if (dom.mapInfoCheckbox) {
    dom.mapInfoCheckbox.checked = google2dLabelsEnabled;
  }
}

/** 2D 航空写真上の道路名・施設情報の表示切替 */
export function setGoogle2dLabelsEnabled(enabled) {
  google2dLabelsEnabled = Boolean(enabled);
  updateMapInfoToggleUI();
  if (state.mapGeometryMode === "2d" && !state.historicalMapActive) {
    showGoogle2dLayers();
    if (state.viewer) state.viewer.scene.requestRender();
  }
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
