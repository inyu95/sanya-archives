import {
  CESIUM_ION_TOKEN,
  HISTORICAL_MAP_FALLBACK_BOUNDS
} from "./config/constants.js?v=5";
import { state } from "./state.js";
import { setStatus } from "./ui/status.js?v=2";
import { tryLoadSheet } from "./data/sheets.js?v=10";
import {
  setupSearchBox,
  setupFilterPanel,
  setupYearFilterBar
} from "./filters/filters.js?v=107";
import { setupInfoPanel, showPinInfo, hidePinInfo, resetCameraZoomState, closePhotoLightboxIfOpen } from "./info-panel.js?v=5";
import { setupHomeButton } from "./ui/home.js?v=2";
import { setupArchiveList } from "./ui/archive-list.js?v=7";
import { setupAboutSheet } from "./ui/about.js?v=3";
import { setupHelpSheet } from "./ui/help-sheet.js?v=6";
import { setupTimeline } from "./ui/timeline.js?v=2";
import { setupPointCloudModal, clearPointCloudModal } from "./pointcloud/viewer.js";
import { mountCustomToolbarButtons, syncToolbarMetaActionsVisibility } from "./ui/toolbar.js?v=6";
import { setupMapControls } from "./ui/map-controls.js?v=2";
import { setupMobileTopMenu } from "./ui/mobile-top-menu.js?v=2";
import {
  initHistoricalMaps,
  syncMapDisplayMode,
  setupMapGeometrySwitcher,
  syncMapInfoLabels,
  clearGoogle3dMapInfoLabels
} from "./imagery/historical-maps.js?v=159";
import { refreshPinsForMapMode, flyToSanyaDistrict } from "./pins/pins.js?v=3";
import { invalidatePinHeightCache } from "./pins/pin-heights.js";
import {
  setupModeSwitcher,
  syncModeAfterDataLoad,
  syncMemoryTownAppearance,
  setStartupMapTilesReady
} from "./modes/mode-switcher.js?v=17";
import {
  handleMemoryEntityClick,
  isMemoryEntity,
  renderMemoryPins,
  setHoveredMemoryEntity
} from "./memory/memory-pins.js?v=6";
import { setupCameraCapture } from "./memory/camera-capture.js?v=2";
import { setupAuth } from "./auth/auth.js";
import {
  setupEditMode,
  refreshEditDrafts,
  handleEditMapClick,
  handleEditEntitySelect,
  isPlacePinArmed
} from "./edit/edit-mode.js?v=6";
import {
  hidePinStackPopover,
  resetPinStackHover,
  updatePinStackHover,
  updatePhotoHoverLabel
} from "./pins/pin-stack-hover.js";
import { setupPlaceLabels } from "./map/place-labels.js?v=3";

const GOOGLE_3D_TILES_TIMEOUT_MS = 45000;
/** 山谷視点でタイル実体が出るまで地球を残す上限 */
const GOOGLE_3D_DISTRICT_PAINT_TIMEOUT_MS = 12000;
/** 視点に中身のあるタイルが載っているとみなす最低枚数 */
const GOOGLE_3D_MIN_CONTENT_TILES = 3;
/** 地区付近とみなすカメラ高度（これ未満で描画判定する） */
const GOOGLE_3D_DISTRICT_MAX_HEIGHT_M = 12000;
/** タイル描画監視のポーリング間隔 */
const GOOGLE_3D_PAINT_POLL_MS = 250;

let google3dMonitorGeneration = 0;
let google3dRemoveListeners = null;

function configureGlobeForGoogle3DTiles(viewer) {
  // 標準地図（地球影像）は残し、3D タイルの隙間で宇宙／単色にならないようにする
  viewer.scene.globe.show = true;
  viewer.scene.globe.depthTestAgainstTerrain = false;
}

function configureGlobeForFallback(viewer) {
  viewer.scene.globe.show = true;
  viewer.scene.globe.depthTestAgainstTerrain = true;
  if (typeof viewer.scene.setTerrain === "function" && Cesium.Terrain && Cesium.Terrain.fromWorldTerrain) {
    viewer.scene.setTerrain(Cesium.Terrain.fromWorldTerrain());
  } else if (typeof Cesium.createWorldTerrainAsync === "function") {
    Cesium.createWorldTerrainAsync().then(function (provider) {
      viewer.terrainProvider = provider;
    }).catch(function (err) {
      console.warn("World Terrain の読み込みに失敗:", err);
    });
  }
}

function withTimeout(promise, timeoutMs, message) {
  return new Promise(function (resolve, reject) {
    const timer = window.setTimeout(function () {
      reject(new Error(message));
    }, timeoutMs);
    promise.then(function (value) {
      window.clearTimeout(timer);
      resolve(value);
    }).catch(function (err) {
      window.clearTimeout(timer);
      reject(err);
    });
  });
}

/**
 * 端末・回線が厳しいほど Google Earth 3D をさらに低LODにする。
 * （OSM 建物モデルは使わない）
 */
function needsExtraLightGoogleEarth() {
  const ua = navigator.userAgent || "";
  const isIos = /iPhone|iPad|iPod/i.test(ua)
    || (navigator.platform === "MacIntel" && (navigator.maxTouchPoints || 0) > 1);
  const isAndroid = /Android/i.test(ua);
  const narrow = Math.min(window.innerWidth || 0, window.innerHeight || 0) < 768;
  const touch = ("ontouchstart" in window) || (navigator.maxTouchPoints || 0) > 0;
  const conn = navigator.connection;
  const saveData = !!(conn && (conn.saveData || /2g/i.test(conn.effectiveType || "")));
  return saveData || isIos || (isAndroid && (narrow || touch)) || (touch && narrow);
}

function getTilesWithContentReady(tileset) {
  const stats = tileset && tileset.statistics;
  if (!stats) return 0;
  if (typeof stats.numberOfTilesWithContentReady === "number") {
    return stats.numberOfTilesWithContentReady;
  }
  if (typeof stats.numberOfLoadedTilesTotal === "number") {
    return stats.numberOfLoadedTilesTotal;
  }
  return 0;
}

function hasMeaningfulTilesetContent(tileset) {
  return getTilesWithContentReady(tileset) >= GOOGLE_3D_MIN_CONTENT_TILES;
}

/** 山谷周辺の近接視点か（地球俯瞰での「描画成功」誤判定を避ける） */
function isCameraNearDistrictView(viewer) {
  if (!viewer || !viewer.camera) return false;
  const carto = viewer.camera.positionCartographic;
  if (!carto) return false;
  if (carto.height > GOOGLE_3D_DISTRICT_MAX_HEIGHT_M) return false;
  const lon = Cesium.Math.toDegrees(carto.longitude);
  const lat = Cesium.Math.toDegrees(carto.latitude);
  const b = HISTORICAL_MAP_FALLBACK_BOUNDS;
  const pad = 0.08;
  return lon >= b.west - pad && lon <= b.east + pad
    && lat >= b.south - pad && lat <= b.north + pad;
}

/** Google Earth 3D を意図的に粗くして軽量化する設定 */
function getGoogleEarthLightOptions() {
  const minSide = Math.min(window.innerWidth || 0, window.innerHeight || 0);
  const dpr = window.devicePixelRatio || 1;
  const extraLight = needsExtraLightGoogleEarth();
  const largeDesktop = minSide >= 1024 && dpr >= 1.25;
  // 値が大きいほど低LOD。細部モデルを捨てて全体の立体感を優先
  const sse = extraLight ? 64 : (largeDesktop ? 48 : 40);
  const cacheMb = extraLight ? 64 : (largeDesktop ? 96 : 128);
  return {
    onlyUsingWithGoogleGeocoder: true,
    maximumScreenSpaceError: sse,
    skipLevelOfDetail: true,
    // 起動時から山谷視点なので、必要な LOD を優先して先に埋める
    immediatelyLoadDesiredLevelOfDetail: true,
    loadSiblings: false,
    preloadWhenHidden: true,
    preferLeaves: false,
    dynamicScreenSpaceError: true,
    dynamicScreenSpaceErrorFactor: 24,
    cullRequestsWhileMovingMultiplier: 60,
    cacheBytes: cacheMb * 1024 * 1024
  };
}

function configureGoogle3DTileset(tileset) {
  const opts = getGoogleEarthLightOptions();
  tileset.maximumScreenSpaceError = opts.maximumScreenSpaceError;
  if ("skipLevelOfDetail" in tileset) {
    tileset.skipLevelOfDetail = opts.skipLevelOfDetail;
  }
  if ("immediatelyLoadDesiredLevelOfDetail" in tileset) {
    tileset.immediatelyLoadDesiredLevelOfDetail = opts.immediatelyLoadDesiredLevelOfDetail;
  }
  if ("loadSiblings" in tileset) {
    tileset.loadSiblings = opts.loadSiblings;
  }
  if ("preloadWhenHidden" in tileset) {
    tileset.preloadWhenHidden = opts.preloadWhenHidden;
  }
  if ("preferLeaves" in tileset) {
    tileset.preferLeaves = opts.preferLeaves;
  }
  if ("dynamicScreenSpaceError" in tileset) {
    tileset.dynamicScreenSpaceError = opts.dynamicScreenSpaceError;
  }
  if ("dynamicScreenSpaceErrorFactor" in tileset) {
    tileset.dynamicScreenSpaceErrorFactor = opts.dynamicScreenSpaceErrorFactor;
  }
  if ("cullRequestsWhileMovingMultiplier" in tileset) {
    tileset.cullRequestsWhileMovingMultiplier = opts.cullRequestsWhileMovingMultiplier;
  }
  if ("cacheBytes" in tileset) {
    tileset.cacheBytes = opts.cacheBytes;
  }
}

function stopGoogle3DPaintMonitor() {
  google3dMonitorGeneration++;
  if (typeof google3dRemoveListeners === "function") {
    google3dRemoveListeners();
    google3dRemoveListeners = null;
  }
}

function removeGoogle3DTileset() {
  stopGoogle3DPaintMonitor();
  clearGoogle3dMapInfoLabels();
  if (state.google3dTileset && state.viewer) {
    state.viewer.scene.primitives.remove(state.google3dTileset);
  }
  state.google3dTileset = null;
  state.google3dTilesPainted = false;
  state.usesGoogle3DTiles = false;
}

function markGoogle3DTilesPainted() {
  if (!state.google3dTileset || state.google3dTilesPainted) return;
  state.google3dTilesPainted = true;
  if (!state.historicalMapActive && state.mapGeometryMode !== "2d") {
    configureGlobeForGoogle3DTiles(state.viewer);
  }
  syncMapDisplayMode();
  syncMapInfoLabels();
  syncMemoryTownAppearance();
  refreshPinsAfterMapGeometryReady();
  state.viewer.scene.requestRender();
  setStartupMapTilesReady(true);
}

/**
 * 山谷視点でタイル実体が見えたら描画完了扱いにする。
 * 起動中（モード未選択）でも監視し、ピン準備と揃えてモード選択を解禁する。
 * 出なければ平面地図へ切替。
 */
function startGoogle3DPaintMonitor(tileset) {
  stopGoogle3DPaintMonitor();
  const generation = google3dMonitorGeneration;
  let districtSince = null;
  let fallbackStarted = false;

  function isActive() {
    return generation === google3dMonitorGeneration
      && state.google3dTileset === tileset
      && state.usesGoogle3DTiles;
  }

  function tryMarkPainted() {
    if (!isActive() || state.google3dTilesPainted) return;
    if (!isCameraNearDistrictView(state.viewer)) return;
    if (!hasMeaningfulTilesetContent(tileset)) return;
    stopGoogle3DPaintMonitor();
    markGoogle3DTilesPainted();
  }

  function tryFallbackIfStalled() {
    if (!isActive() || state.google3dTilesPainted || fallbackStarted) return;
    if (state.historicalMapActive || state.mapGeometryMode === "2d") return;
    if (!isCameraNearDistrictView(state.viewer)) {
      districtSince = null;
      return;
    }
    if (districtSince == null) {
      districtSince = Date.now();
      return;
    }
    if (Date.now() - districtSince < GOOGLE_3D_DISTRICT_PAINT_TIMEOUT_MS) return;
    if (hasMeaningfulTilesetContent(tileset)) {
      markGoogle3DTilesPainted();
      stopGoogle3DPaintMonitor();
      return;
    }

    fallbackStarted = true;
    console.warn("山谷視点で Google 3D Tiles が描画されないため地球画像のみに切り替えます");
    removeGoogle3DTileset();
    setStatus("Google 3D が重いため平面地図に切り替えます...");
    loadFallbackGlobe()
      .then(function () {
        setStatus(
          state.appMode ? "平面地図で表示しています" : "平面地図の準備ができました。モードを選んでください",
          "ok"
        );
      })
      .catch(function (err) {
        console.warn("平面地図への切り替えに失敗:", err);
      });
  }

  const removeVisible = tileset.tileVisible.addEventListener(tryMarkPainted);
  const removeInitial = tileset.initialTilesLoaded.addEventListener(tryMarkPainted);
  const removeMove = state.viewer.camera.moveEnd.addEventListener(function () {
    tryMarkPainted();
    tryFallbackIfStalled();
  });
  const pollId = window.setInterval(function () {
    tryMarkPainted();
    tryFallbackIfStalled();
  }, GOOGLE_3D_PAINT_POLL_MS);

  google3dRemoveListeners = function () {
    removeVisible();
    removeInitial();
    removeMove();
    window.clearInterval(pollId);
  };

  tryMarkPainted();
}

function applyMainViewerPerformanceTweaks(viewer) {
  // ピン文字を最大シャープにするため、描画解像度は DPR フル（resolutionScale=1）。
  // ピンはシーンと同じフレームバッファに描かれるため、ここを下げると必ず荒くなる。
  viewer.useBrowserRecommendedResolution = false;
  viewer.resolutionScale = 1;
  const scene = viewer.scene;
  if (typeof scene.fxaa === "boolean") {
    scene.fxaa = false;
  }
  if (typeof scene.msaaSamples === "number") {
    scene.msaaSamples = 1;
  }
  if (typeof scene.fog !== "undefined" && scene.fog) {
    scene.fog.enabled = true;
    if (typeof scene.fog.density === "number") {
      scene.fog.density = 0.0002;
    }
  }
}

function refreshPinsAfterMapGeometryReady() {
  invalidatePinHeightCache();
  if (state.appMode === "memory") {
    renderMemoryPins(state.filteredMemoryPhotos);
  } else if (state.appMode === "life") {
    refreshPinsForMapMode();
  }
}

function loadGoogleEarth3D() {
  const lightOpts = getGoogleEarthLightOptions();
  const tilesetPromise = Cesium.createGooglePhotorealistic3DTileset(lightOpts);
  return withTimeout(
    tilesetPromise,
    GOOGLE_3D_TILES_TIMEOUT_MS,
    "Google 3D Tiles"
  ).then(function (tileset) {
    configureGoogle3DTileset(tileset);
    state.google3dTileset = tileset;
    state.usesGoogle3DTiles = true;
    state.google3dTilesPainted = false;
    // OSM 建物モデルは使わない
    state.fallbackBuildings = null;
    state.viewer.scene.primitives.add(tileset);
    // 起動〜山谷到着までは地球を残し、オリーブの空白画面を防ぐ
    state.mapGeometryReady = true;
    syncMapDisplayMode();
    syncMemoryTownAppearance();
    refreshPinsAfterMapGeometryReady();
    state.viewer.scene.requestRender();
    startGoogle3DPaintMonitor(tileset);
  });
}

/** Google 3D が使えないときの最終手段：建物モデルなしの地球画像のみ */
function loadFallbackGlobe() {
  configureGlobeForFallback(state.viewer);
  if (state.fallbackBuildings && state.viewer) {
    state.viewer.scene.primitives.remove(state.fallbackBuildings);
  }
  state.fallbackBuildings = null;
  state.mapGeometryReady = true;
  state.usesGoogle3DTiles = false;
  state.google3dTilesPainted = false;
  state.viewer.scene.globe.show = true;
  syncMapDisplayMode();
  syncMemoryTownAppearance();
  refreshPinsAfterMapGeometryReady();
  state.viewer.scene.requestRender();
  setStartupMapTilesReady(true);
  return Promise.resolve();
}

function loadMapGeometry() {
  if (!state.appMode) {
    setStatus("Google Earth 3D（軽量）を読み込み中...");
  }
  return loadGoogleEarth3D()
    .then(function () {
      if (!state.appMode && !state.mapReadyForSelection) {
        setStatus("読み込み中...");
      }
    })
    .catch(function (err) {
      console.warn("Google Photorealistic 3D Tiles の読み込みに失敗:", err);
      removeGoogle3DTileset();
      if (!state.appMode) {
        setStatus("Google 3D地図は利用できません。平面地図で表示します...");
      }
      return loadFallbackGlobe();
    });
}

function setupClickHandler() {
  const handler = new Cesium.ScreenSpaceEventHandler(state.viewer.scene.canvas);
  handler.setInputAction(function (click) {
    const picked = state.viewer.scene.pick(click.position);
    state.viewer.selectedEntity = undefined;

    const entity = Cesium.defined(picked) && picked.id && picked.id.properties ? picked.id : null;

    // 編集: ピン配置モード、またはドラフトピンの選択
    if (isPlacePinArmed()) {
      handleEditMapClick(click.position, entity).catch(function (err) {
        console.error(err);
        setStatus(err.message || String(err), "error");
      });
      return;
    }

    if (entity && entity.properties.placeLabel && entity.properties.placeLabel.getValue()) {
      return;
    }

    if (entity) {
      handleEditEntitySelect(entity).then(function (handled) {
        if (handled) return;

        if (state.appMode === "memory" || isMemoryEntity(entity)) {
          handleMemoryEntityClick(entity);
          return;
        }

        if (state.appMode !== "life") return;

        hidePinStackPopover();
        resetCameraZoomState();
        clearPointCloudModal();
        showPinInfo(entity);
      }).catch(function (err) {
        console.error(err);
      });
      return;
    }

    if (state.appMode === "life") hidePinInfo();
    else closePhotoLightboxIfOpen();
  }, Cesium.ScreenSpaceEventType.LEFT_CLICK);

  state.viewer.canvas.addEventListener("mouseleave", resetPinStackHover);

  handler.setInputAction(function (movement) {
    if (!state.viewer) return;
    if (state.appMode === "life") {
      setHoveredMemoryEntity(null);
      updatePinStackHover(movement.endPosition);
      return;
    }
    if (state.appMode !== "memory") {
      resetPinStackHover();
      setHoveredMemoryEntity(null);
      return;
    }
    const picked = state.viewer.scene.pick(movement.endPosition);
    const entity = picked && picked.id && picked.id.properties ? picked.id : null;
    if (entity && isMemoryEntity(entity)) {
      setHoveredMemoryEntity(entity);
      updatePhotoHoverLabel(entity, movement.endPosition);
      state.viewer.canvas.style.cursor = "pointer";
    } else {
      setHoveredMemoryEntity(null);
      hidePinStackPopover();
      state.viewer.canvas.style.cursor = "";
    }
  }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);
}

function init() {
  if (location.protocol === "file:") {
    setStatus("npm start 後に http://localhost:8080 を開いてください。", "error");
    return;
  }

  if (typeof Cesium === "undefined") {
    setStatus("Cesium の読み込みに失敗しました。", "error");
    return;
  }

  setStatus("地図を初期化中...");

  Cesium.Ion.defaultAccessToken = CESIUM_ION_TOKEN;

  state.viewer = new Cesium.Viewer("cesium", {
    geocoder: false,
    infoBox: false,
    selectionIndicator: false,
    animation: false,
    timeline: false,
    homeButton: false,
    sceneModePicker: false,
    baseLayerPicker: false,
    navigationHelpButton: false,
    navigationInstructionsInitiallyVisible: false,
    orderIndependentTranslucency: false,
    contextOptions: {
      webgl: {
        alpha: false,
        failIfMajorPerformanceCaveat: false,
        powerPreference: needsExtraLightGoogleEarth() ? "default" : "high-performance"
      }
    }
  });

  applyMainViewerPerformanceTweaks(state.viewer);
  initHistoricalMaps(state.viewer);

  state.viewer.scene.morphComplete.addEventListener(function () {
    invalidatePinHeightCache();
    if (state.appMode === "memory") {
      renderMemoryPins(state.filteredMemoryPhotos);
    } else if (state.appMode === "life") {
      refreshPinsForMapMode();
    }
  });

  // 3D Tiles 描画前後とも Cesium 標準地図（影像）を表示し、宇宙／単色背景を避ける
  state.viewer.scene.globe.show = true;
  state.viewer.scene.globe.depthTestAgainstTerrain = false;
  // Google Photorealistic 3D では衝突検知が建物メッシュでカメラを押し戻し、
  // 水平寄りのチルトがドラッグ終了後に浅い俯瞰へ戻ることがあるためオフにする
  state.viewer.scene.screenSpaceCameraController.enableCollisionDetection = false;

  // スプラッシュ裏で山谷へカメラを置き、3D タイルを先行読み込みする
  // （地球俯瞰のままだとモード選択後にタイル取得が始まって地図が遅く見える）
  flyToSanyaDistrict({ duration: 0 });

  mountCustomToolbarButtons();
  syncToolbarMetaActionsVisibility();
  setupModeSwitcher();
  setupPlaceLabels();
  setupMapGeometrySwitcher();
  setupMobileTopMenu();
  setupMapControls();
  setupCameraCapture();
  setupAuth();
  setupEditMode();
  setupClickHandler();
  setupSearchBox();
  setupFilterPanel();
  setupYearFilterBar();
  setupInfoPanel();
  setupHomeButton();
  setupArchiveList();
  setupAboutSheet();
  setupHelpSheet();
  setupTimeline();
  setupPointCloudModal();

  setStatus("地図データとピンを読み込み中...");

  // 3D地図とシートを並行読込（直列だと地球待ちでピンが長く出ない）
  Promise.all([loadMapGeometry(), tryLoadSheet()])
    .then(function () {
      return refreshEditDrafts();
    })
    .then(function () {
      syncModeAfterDataLoad();
    })
    .catch(function (err) {
      console.error(err);
      setStatus("地図の読み込みに失敗しました: " + err.message, "error");
    });
}

try {
  init();
} catch (err) {
  console.error(err);
  setStatus("起動に失敗しました: " + err.message, "error");
}
