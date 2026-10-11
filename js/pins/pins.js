import {
  PIN_CIRCLE_SIZE,
  PIN_POLE_HEIGHT_METERS,
  PIN_STEM_WIDTH,
  PIN_STEM_COLOR,
  PIN_STEM_ALPHA,
  PIN_REVEAL_MS,
  INITIAL_PIN_VIEW_RANGE,
  HISTORICAL_MAP_FALLBACK_BOUNDS,
  ASSETS_ICONS_BASE
} from "../config/constants.js";
import { state } from "../state.js";
import { createPinCircleImageDataUrl, createPinWithStemImageDataUrl } from "./pin-art.js";
import {
  resolveHeights,
  getQuickHeights,
  needsHeightSampling
} from "./pin-heights.js";

/** 非同期の高さ解決が重なったとき、古い renderPins 結果を捨てる */
let pinRenderGeneration = 0;
let pinRevealRaf = 0;

/**
 * disableDepthTestDistance: Infinity は VS で深度を near 平面に潰すため、
 * ピン同士の前後が追加順になり崩れる（Cesium #6838）。
 * 深度テストを有効にし、細い eyeOffset だけメッシュとの z-fight を和らげる。
 * Google 3D 未描画時のみ一時的に Infinity（タイル到着後に再配置）。
 */
export function getPinDepthTestDistance() {
  if (state.mapGeometryMode === "2d") {
    return 0;
  }
  if (state.usesGoogle3DTiles && !state.google3dTilesPainted) {
    return Number.POSITIVE_INFINITY;
  }
  return 0;
}

/** 正は奥、負はカメラ側。地名ラベルより手前に来るようわずかにカメラ側へ（大きくしすぎると地面から浮いて見える） */
export function pinMeshClearanceEyeOffset() {
  return new Cesium.Cartesian3(0, 0, -8);
}

function buildPinLayers(pin) {
  const roles = pin.role || [];
  if (roles.length === 0) {
    return [{ imageUrl: "", borderColor: "", label: pin.name || "" }];
  }
  return roles.map(function (role) {
    return {
      imageUrl: ASSETS_ICONS_BASE + encodeURIComponent(role) + ".png",
      borderColor: state.roleColors[role] || "",
      label: role
    };
  });
}

function cancelPinReveal() {
  if (pinRevealRaf) {
    cancelAnimationFrame(pinRevealRaf);
    pinRevealRaf = 0;
  }
}

/** 序盤は薄く、後半でゆっくり濃くなる（パッと出ない） */
function easeInOutSine(t) {
  return 0.5 - 0.5 * Math.cos(Math.PI * t);
}

/** 追加済みエンティティを透明度だけでふわっとフェードインさせる */
function revealPins(entities, generation) {
  cancelPinReveal();
  if (!entities || entities.length === 0 || !state.viewer) return;

  const stemBase = Cesium.Color.fromCssColorString(PIN_STEM_COLOR);
  for (let i = 0; i < entities.length; i++) {
    const entity = entities[i];
    if (entity.billboard) {
      entity.billboard.color = Cesium.Color.WHITE.withAlpha(0);
      entity.billboard.scale = 1;
    }
    if (entity.polyline) {
      entity.polyline.material = stemBase.withAlpha(0);
    }
  }
  state.viewer.scene.requestRender();

  const startedAt = performance.now();

  function tick(now) {
    if (generation !== pinRenderGeneration) {
      pinRevealRaf = 0;
      return;
    }
    const t = Math.min(1, (now - startedAt) / PIN_REVEAL_MS);
    const alpha = easeInOutSine(t);

    for (let i = 0; i < entities.length; i++) {
      const entity = entities[i];
      if (entity.billboard) {
        entity.billboard.color = Cesium.Color.WHITE.withAlpha(alpha);
      }
      if (entity.polyline) {
        entity.polyline.material = stemBase.withAlpha(PIN_STEM_ALPHA * alpha);
      }
    }

    state.viewer.scene.requestRender();
    if (t < 1) {
      pinRevealRaf = requestAnimationFrame(tick);
    } else {
      pinRevealRaf = 0;
    }
  }

  pinRevealRaf = requestAnimationFrame(tick);
}

/** ポールピンの地表高を差し替える（仮高さ→精密サンプリング後） */
function updatePolePinHeights(pinDataList, heights) {
  if (!state.viewer) return;
  const heightByKey = new Map();
  for (let i = 0; i < pinDataList.length; i++) {
    const pin = pinDataList[i];
    heightByKey.set(pin.lon + "," + pin.lat, heights[i]);
  }

  const now = Cesium.JulianDate.now();
  const entities = state.viewer.entities.values;
  for (let i = 0; i < entities.length; i++) {
    const entity = entities[i];
    if (!entity.properties || !entity.polyline) continue;
    const lon = entity.properties.lon && entity.properties.lon.getValue(now);
    const lat = entity.properties.lat && entity.properties.lat.getValue(now);
    if (lon == null || lat == null) continue;
    let groundH = heightByKey.get(lon + "," + lat);
    if (groundH == null || isNaN(groundH)) continue;

    // 初回配置より大きく持ち上げない（メッシュ誤ヒットによる表示後の浮きを防ぐ）
    const positionsProp = entity.polyline.positions;
    const currentPositions = positionsProp && positionsProp.getValue
      ? positionsProp.getValue(now)
      : null;
    if (currentPositions && currentPositions.length > 0) {
      const currentGround = Cesium.Cartographic.fromCartesian(currentPositions[0]).height;
      if (Number.isFinite(currentGround) && groundH > currentGround + 6) {
        groundH = currentGround;
      }
    }

    const groundPos = Cesium.Cartesian3.fromDegrees(lon, lat, groundH);
    const topPos = Cesium.Cartesian3.fromDegrees(lon, lat, groundH + PIN_POLE_HEIGHT_METERS);
    entity.position = topPos;
    entity.polyline.positions = [groundPos, topPos];
  }
}

/** Cesium 2D モード専用: 画面上の茎付きビルボード */
function addScreenFlatPin(pin, props, layers, onDone, generation) {
  const surfacePos = Cesium.Cartesian3.fromDegrees(pin.lon, pin.lat);
  createPinWithStemImageDataUrl(pin.name, layers, function (dataUrl, totalHeight) {
    if (generation !== pinRenderGeneration) {
      if (onDone) onDone(null);
      return;
    }
    const entity = state.viewer.entities.add({
      name: pin.name,
      position: surfacePos,
      heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
      billboard: {
        image: dataUrl,
        width: PIN_CIRCLE_SIZE,
        height: totalHeight,
        verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
        horizontalOrigin: Cesium.HorizontalOrigin.CENTER,
        sizeInMeters: false,
        disableDepthTestDistance: getPinDepthTestDistance(),
        heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
        eyeOffset: pinMeshClearanceEyeOffset(),
        color: Cesium.Color.WHITE.withAlpha(0)
      },
      properties: props
    });
    if (onDone) onDone(entity);
  });
}

/** 3D / 歴史地図: メートル単位のポール（3D と同じ見た目） */
function addPolePin(pin, groundH, props, layers, onDone, generation) {
  const groundPos = Cesium.Cartesian3.fromDegrees(pin.lon, pin.lat, groundH);
  const topPos = Cesium.Cartesian3.fromDegrees(pin.lon, pin.lat, groundH + PIN_POLE_HEIGHT_METERS);
  const depthTestDistance = getPinDepthTestDistance();
  const stemBase = Cesium.Color.fromCssColorString(PIN_STEM_COLOR);

  createPinCircleImageDataUrl(pin.name, layers, function (dataUrl, totalHeight) {
    if (generation !== pinRenderGeneration) {
      if (onDone) onDone(null);
      return;
    }
    const entity = state.viewer.entities.add({
      name: pin.name,
      position: topPos,
      billboard: {
        image: dataUrl,
        width: PIN_CIRCLE_SIZE,
        height: totalHeight,
        verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
        horizontalOrigin: Cesium.HorizontalOrigin.CENTER,
        sizeInMeters: false,
        disableDepthTestDistance: depthTestDistance,
        eyeOffset: pinMeshClearanceEyeOffset(),
        color: Cesium.Color.WHITE.withAlpha(0)
      },
      polyline: {
        positions: [groundPos, topPos],
        width: PIN_STEM_WIDTH,
        material: stemBase.withAlpha(0),
        arcType: Cesium.ArcType.NONE,
        disableDepthTestDistance: depthTestDistance
      },
      properties: props
    });
    if (onDone) onDone(entity);
  });
}

function addPhotoPin(pin, groundH, onDone, generation, scene2D) {
  const props = {
    image: pin.image || "",
    images: pin.images || [],
    text: pin.text || "",
    pointcloudAssetIds: pin.pointcloud || [],
    url: pin.url || "",
    urlLabel: pin.urlLabel || "",
    openingYear: pin.openingYear || "",
    closingYear: pin.closingYear || "",
    category: pin.category || "",
    role: pin.role || [],
    lon: pin.lon,
    lat: pin.lat
  };

  const layers = buildPinLayers(pin);

  if (scene2D) {
    addScreenFlatPin(pin, props, layers, onDone, generation);
    return;
  }

  addPolePin(pin, groundH, props, layers, onDone, generation);
}

export function refreshPinsForMapMode() {
  // 起動画面（モード未選択）ではピンを出さない
  if (!state.viewer || state.appMode !== "life") return;
  if (state.filteredPins.length === 0) return;
  // 初回の地名→ピン演出が終わるまで再描画しない（二重フェードを防ぐ）
  if (!state.placeLabelsIntroDone) return;
  renderPins(state.filteredPins);
}

/** モード選択前にピン画像を生成し、選択直後のふわっと表示を即時にする */
export function preloadPinArt(pinDataList) {
  const list = pinDataList || [];
  if (list.length === 0) return Promise.resolve();

  return new Promise(function (resolve) {
    let remaining = list.length;
    function done() {
      remaining -= 1;
      if (remaining <= 0) resolve();
    }
    for (let i = 0; i < list.length; i++) {
      const pin = list[i];
      createPinCircleImageDataUrl(pin.name, buildPinLayers(pin), done);
    }
  });
}

export function renderPins(pinDataList, onComplete) {
  const generation = ++pinRenderGeneration;
  cancelPinReveal();
  const scene2D = state.viewer.scene.mode === Cesium.SceneMode.SCENE2D;
  const historicalFlat = state.historicalMapActive || state.mapGeometryMode === "2d";
  const flatHeights = scene2D || historicalFlat;
  state.viewer.entities.removeAll();
  if (pinDataList.length === 0) {
    if (onComplete) onComplete();
    return;
  }

  function placePins(heights) {
    if (generation !== pinRenderGeneration) return;
    const placed = [];
    let remaining = pinDataList.length;
    for (let i = 0; i < pinDataList.length; i++) {
      addPhotoPin(pinDataList[i], heights[i], function (entity) {
        if (generation !== pinRenderGeneration) return;
        if (entity) placed.push(entity);
        remaining -= 1;
        if (remaining === 0) {
          revealPins(placed, generation);
          state.viewer.scene.requestRender();
          if (onComplete) onComplete();
        }
      }, generation, scene2D);
    }
  }

  // 高さサンプリングを待たず仮高さ／キャッシュで即配置し、ふわっと表示
  placePins(getQuickHeights(pinDataList, flatHeights));

  // 未キャッシュ分は背面で精密化し、ポール位置だけ差し替え
  if (needsHeightSampling(pinDataList, flatHeights)) {
    resolveHeights(pinDataList, flatHeights).then(function (heights) {
      if (generation !== pinRenderGeneration) return;
      if (scene2D) return;
      updatePolePinHeights(pinDataList, heights);
      state.viewer.scene.requestRender();
    }).catch(function (err) {
      console.error("ピンの高さ取得に失敗:", err);
    });
  }
}

/** 山谷地区の概観へ飛行（ピン未配置時でも使える） */
export function flyToSanyaDistrict(opts) {
  if (!state.viewer) return;
  const options = opts || {};
  const b = HISTORICAL_MAP_FALLBACK_BOUNDS;
  const rectangle = Cesium.Rectangle.fromDegrees(b.west, b.south, b.east, b.north);
  const center = Cesium.Rectangle.center(rectangle);
  // 注視点を地区中心にし、HeadingPitchRange で回り込む（destination+pitch だと視線が北へずれる）
  const target = Cesium.Cartesian3.fromRadians(center.longitude, center.latitude, 0);
  const sphere = new Cesium.BoundingSphere(target, 1);
  const offset = new Cesium.HeadingPitchRange(
    0,
    Cesium.Math.toRadians(-55),
    INITIAL_PIN_VIEW_RANGE
  );
  const controller = state.viewer.scene.screenSpaceCameraController;
  const previousCollision = controller.enableCollisionDetection;
  state.viewer.camera.cancelFlight();
  controller.enableCollisionDetection = false;

  if (options.duration === 0) {
    state.viewer.camera.viewBoundingSphere(sphere, offset);
    state.viewer.camera.lookAtTransform(Cesium.Matrix4.IDENTITY);
    controller.enableCollisionDetection = previousCollision;
    if (typeof options.complete === "function") options.complete();
    return;
  }

  state.viewer.camera.flyToBoundingSphere(sphere, {
    duration: options.duration != null ? options.duration : 2.5,
    offset: offset,
    complete: function () {
      // lookAt ロックが残るとチルトが効かず／解放時にアングルが跳ねる
      state.viewer.camera.lookAtTransform(Cesium.Matrix4.IDENTITY);
      controller.enableCollisionDetection = previousCollision;
      if (typeof options.complete === "function") options.complete();
    },
    cancel: function () {
      state.viewer.camera.lookAtTransform(Cesium.Matrix4.IDENTITY);
      controller.enableCollisionDetection = previousCollision;
      if (typeof options.cancel === "function") options.cancel();
    }
  });
}

export function flyToPins() {
  if (!state.viewer || state.viewer.entities.values.length === 0) {
    flyToSanyaDistrict();
    return;
  }
  const controller = state.viewer.scene.screenSpaceCameraController;
  const previousCollision = controller.enableCollisionDetection;
  state.viewer.camera.cancelFlight();
  controller.enableCollisionDetection = false;
  state.viewer.flyTo(state.viewer.entities, {
    duration: 2,
    offset: new Cesium.HeadingPitchRange(0, Cesium.Math.toRadians(-55), INITIAL_PIN_VIEW_RANGE),
    complete: function () {
      state.viewer.camera.lookAtTransform(Cesium.Matrix4.IDENTITY);
      controller.enableCollisionDetection = previousCollision;
    },
    cancel: function () {
      state.viewer.camera.lookAtTransform(Cesium.Matrix4.IDENTITY);
      controller.enableCollisionDetection = previousCollision;
    }
  });
}

export function flyToPin(entity) {
  if (!entity) return;
  const controller = state.viewer.scene.screenSpaceCameraController;
  const previousCollision = controller.enableCollisionDetection;
  state.viewer.camera.cancelFlight();
  controller.enableCollisionDetection = false;
  state.viewer.flyTo(entity, {
    duration: 1.5,
    offset: new Cesium.HeadingPitchRange(0, Cesium.Math.toRadians(-50), 120),
    complete: function () {
      state.viewer.camera.lookAtTransform(Cesium.Matrix4.IDENTITY);
      controller.enableCollisionDetection = previousCollision;
    },
    cancel: function () {
      state.viewer.camera.lookAtTransform(Cesium.Matrix4.IDENTITY);
      controller.enableCollisionDetection = previousCollision;
    }
  });
}

export function findPinEntity(pin) {
  if (!pin || !state.viewer) return null;
  const entities = state.viewer.entities.values;
  for (let i = 0; i < entities.length; i++) {
    const entity = entities[i];
    if (!entity.properties) continue;
    const lon = entity.properties.lon && entity.properties.lon.getValue();
    const lat = entity.properties.lat && entity.properties.lat.getValue();
    if (lon === pin.lon && lat === pin.lat) return entity;
  }
  return null;
}
