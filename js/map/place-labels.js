import { PLACE_LABEL_REVEAL_MS, SANYA_GROUND_HEIGHT_METERS } from "../config/constants.js?v=2";
import { state } from "../state.js";

const PLACE_LABEL_SOURCE_NAME = "sanya-place-labels";

/**
 * 山谷周辺の町名・通り名・商店街名。
 * 座標は OpenStreetMap / 公開地点情報に基づく（2026時点）。
 * Google 3D Tiles には地名が出ないため、地図上に重ねて表示する。
 */
const PLACE_LABELS = [
  // 町名（行政区の重心）
  { name: "日本堤", lon: 139.79801, lat: 35.72692, kind: "district" },
  { name: "清川", lon: 139.80266, lat: 35.72594, kind: "district" },
  { name: "東浅草", lon: 139.80060, lat: 35.72311, kind: "district" },
  { name: "橋場", lon: 139.80674, lat: 35.72573, kind: "district" },
  // ランドマーク
  { name: "泪橋交差点", lon: 139.79945, lat: 35.72897, kind: "crossing" },
  { name: "南千住駅", lon: 139.79935, lat: 35.73340, kind: "landmark" },
  // 隅田川は橋場東側の河道上
  { name: "隅田川", lon: 139.80980, lat: 35.72680, kind: "landmark" },
  // 通り（該当区間の代表点）
  { name: "明治通り", lon: 139.79627, lat: 35.72884, kind: "street" },
  { name: "吉野通り", lon: 139.80013, lat: 35.72755, kind: "street" },
  { name: "土手通り", lon: 139.79538, lat: 35.72671, kind: "street" },
  { name: "アサヒ会通り", lon: 139.80189, lat: 35.72622, kind: "street" },
  { name: "総泉寺大門道", lon: 139.80340, lat: 35.72640, kind: "street" },
  { name: "奥浅草寺町通り", lon: 139.80150, lat: 35.72320, kind: "street" },
  { name: "石浜橋場通り", lon: 139.80360, lat: 35.72480, kind: "street" },
  // 商店街
  { name: "いろは会商店街", lon: 139.79750, lat: 35.72750, kind: "shopping" },
  { name: "日の出会商店街", lon: 139.79850, lat: 35.72480, kind: "shopping" }
];

let placeLabelRevealRaf = 0;

function labelStyleForKind(kind) {
  if (kind === "district" || kind === "landmark") {
    return {
      font: "bold 24px sans-serif",
      fillColor: Cesium.Color.WHITE,
      outlineColor: Cesium.Color.fromCssColorString("#0a0a0a"),
      outlineWidth: 4,
      scaleByDistance: new Cesium.NearFarScalar(200, 1.25, 4500, 0.7)
    };
  }
  // 交差点・通り・商店街は小さめ
  return {
    font: kind === "crossing" ? "bold 14px sans-serif" : "bold 16px sans-serif",
    fillColor: Cesium.Color.WHITE,
    outlineColor: Cesium.Color.fromCssColorString("#0a0a0a"),
    outlineWidth: 3.5,
    scaleByDistance: new Cesium.NearFarScalar(150, 1.15, 3500, 0.6)
  };
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function ensurePlaceLabelDataSource() {
  if (!state.viewer) return null;
  if (state.placeLabelDataSource) return state.placeLabelDataSource;

  const dataSource = new Cesium.CustomDataSource(PLACE_LABEL_SOURCE_NAME);
  dataSource.show = false;
  state.viewer.dataSources.add(dataSource);
  state.placeLabelDataSource = dataSource;
  return dataSource;
}

function setPlaceLabelAlpha(alpha) {
  const dataSource = state.placeLabelDataSource;
  if (!dataSource) return;
  const entities = dataSource.entities.values;
  for (let i = 0; i < entities.length; i++) {
    const entity = entities[i];
    if (!entity.label) continue;
    const kind = entity.properties && entity.properties.placeKind
      ? entity.properties.placeKind.getValue()
      : "street";
    const style = labelStyleForKind(kind);
    entity.label.fillColor = style.fillColor.withAlpha(alpha);
    entity.label.outlineColor = style.outlineColor.withAlpha(alpha);
  }
}

function buildPlaceLabelEntities(dataSource) {
  dataSource.entities.removeAll();

  PLACE_LABELS.forEach(function (place) {
    const style = labelStyleForKind(place.kind);
    dataSource.entities.add({
      id: "place-label:" + place.name,
      name: place.name,
      // 楕円体上の正確な lon/lat。eyeOffset は視差で地図とズレるため使わない
      position: Cesium.Cartesian3.fromDegrees(place.lon, place.lat, SANYA_GROUND_HEIGHT_METERS),
      label: {
        text: place.name,
        font: style.font,
        fillColor: style.fillColor,
        outlineColor: style.outlineColor,
        outlineWidth: style.outlineWidth,
        style: Cesium.LabelStyle.FILL_AND_OUTLINE,
        showBackground: false,
        verticalOrigin: Cesium.VerticalOrigin.CENTER,
        horizontalOrigin: Cesium.HorizontalOrigin.CENTER,
        disableDepthTestDistance: 0,
        scaleByDistance: style.scaleByDistance,
        distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0.0, 6500.0)
      },
      properties: {
        placeLabel: true,
        placeKind: place.kind
      }
    });
  });
}

/** 起動時に一度だけラベルを載せる */
export function setupPlaceLabels() {
  const dataSource = ensurePlaceLabelDataSource();
  if (!dataSource) return;
  buildPlaceLabelEntities(dataSource);
  syncPlaceLabelsVisibility();
}

/** 独自の浮き町名ラベルは使わない（3D/2D とも非表示） */
function isPlaceLabelsSuppressed() {
  return true;
}

/** モード選択後に表示（起動スプラッシュ中は出さない） */
export function syncPlaceLabelsVisibility() {
  const dataSource = ensurePlaceLabelDataSource();
  if (!dataSource) return;
  const visible = Boolean(state.appMode) && !isPlaceLabelsSuppressed();
  dataSource.show = visible;
  if (visible) setPlaceLabelAlpha(1);
  if (state.viewer) state.viewer.scene.requestRender();
}

export function setPlaceLabelsVisible(visible) {
  const dataSource = ensurePlaceLabelDataSource();
  if (!dataSource) return;
  dataSource.show = Boolean(visible) && !isPlaceLabelsSuppressed();
  if (visible) setPlaceLabelAlpha(1);
  if (state.viewer) state.viewer.scene.requestRender();
}

/**
 * 地名ラベルをフェードイン表示する（初回の地名→ピン演出用）。
 * @returns {Promise<void>}
 */
export function revealPlaceLabels() {
  const dataSource = ensurePlaceLabelDataSource();
  if (!dataSource || !state.viewer || isPlaceLabelsSuppressed()) {
    return Promise.resolve();
  }

  if (placeLabelRevealRaf) {
    cancelAnimationFrame(placeLabelRevealRaf);
    placeLabelRevealRaf = 0;
  }

  dataSource.show = true;
  setPlaceLabelAlpha(0);
  state.viewer.scene.requestRender();

  const startedAt = performance.now();

  return new Promise(function (resolve) {
    function tick(now) {
      const t = Math.min(1, (now - startedAt) / PLACE_LABEL_REVEAL_MS);
      setPlaceLabelAlpha(easeOutCubic(t));
      state.viewer.scene.requestRender();
      if (t < 1) {
        placeLabelRevealRaf = requestAnimationFrame(tick);
      } else {
        placeLabelRevealRaf = 0;
        resolve();
      }
    }
    placeLabelRevealRaf = requestAnimationFrame(tick);
  });
}
