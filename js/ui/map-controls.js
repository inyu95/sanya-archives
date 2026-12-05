import { dom } from "../config/dom.js?v=2";
import { state } from "../state.js";
import { setStatus } from "./status.js?v=2";

/** 現在地へ飛ぶときのカメラ高さ（m） */
const LOCATION_VIEW_HEIGHT = 900;
/** 現在地マーカーの直径（px） */
const LOCATION_DOT_SIZE = 26;

let locationDataSource = null;
let locationEntity = null;
let locationWatchId = null;
let compassNeedle = null;

function ensureLocationDataSource() {
  if (!state.viewer) return null;
  if (locationDataSource) return locationDataSource;
  locationDataSource = new Cesium.CustomDataSource("user-location");
  state.viewer.dataSources.add(locationDataSource);
  return locationDataSource;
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

function getLocationDotImage() {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const c = size / 2;
  ctx.beginPath();
  ctx.arc(c, c, c - 1, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(0, 122, 255, 0.22)";
  ctx.fill();
  ctx.beginPath();
  ctx.arc(c, c, c * 0.42, 0, Math.PI * 2);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.beginPath();
  ctx.arc(c, c, c * 0.3, 0, Math.PI * 2);
  ctx.fillStyle = "#007aff";
  ctx.fill();
  return canvas.toDataURL("image/png");
}

function clearLocationMarker() {
  const ds = locationDataSource;
  if (locationEntity && ds) {
    ds.entities.remove(locationEntity);
  }
  locationEntity = null;
}

function showLocationMarker(lon, lat, height) {
  const ds = ensureLocationDataSource();
  if (!ds) return;
  clearLocationMarker();
  const groundH = height != null && !isNaN(height) ? height : 0;
  locationEntity = ds.entities.add({
    position: Cesium.Cartesian3.fromDegrees(lon, lat, groundH),
    billboard: {
      image: getLocationDotImage(),
      width: LOCATION_DOT_SIZE,
      height: LOCATION_DOT_SIZE,
      verticalOrigin: Cesium.VerticalOrigin.CENTER,
      horizontalOrigin: Cesium.HorizontalOrigin.CENTER,
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
      heightReference: Cesium.HeightReference.CLAMP_TO_GROUND
    }
  });
  state.viewer.scene.requestRender();
}

function updateCompassNeedle() {
  if (!compassNeedle || !state.viewer) return;
  const deg = Cesium.Math.toDegrees(state.viewer.camera.heading);
  compassNeedle.style.transform = "rotate(" + (-deg) + "deg)";
}

/** 画面中心を保ったまま北を上にする */
export function resetNorthUp() {
  const viewer = state.viewer;
  if (!viewer) return;

  const camera = viewer.camera;
  const pitch = camera.pitch;
  let viewCenter = getViewCenterCartographic(viewer);

  // 画面中心が取れないときは、現在のカメラ位置の直下を注視点にする
  if (!viewCenter) {
    const carto = camera.positionCartographic;
    if (!carto) return;
    viewCenter = new Cesium.Cartographic(carto.longitude, carto.latitude, 0);
  }

  const target = Cesium.Cartographic.toCartesian(viewCenter);
  const range = Math.max(40, Cesium.Cartesian3.distance(camera.positionWC, target));

  camera.cancelFlight();
  // lookAt はロックが残るため、一回セットしてから IDENTITY に戻す
  camera.lookAt(target, new Cesium.HeadingPitchRange(0, pitch, range));
  camera.lookAtTransform(Cesium.Matrix4.IDENTITY);
  updateCompassNeedle();
  viewer.scene.requestRender();
}

function flyToUserLocation(lon, lat, accuracy) {
  const viewer = state.viewer;
  if (!viewer) return;

  showLocationMarker(lon, lat, 0);
  viewer.camera.cancelFlight();
  viewer.camera.flyTo({
    destination: Cesium.Cartesian3.fromDegrees(lon, lat, LOCATION_VIEW_HEIGHT),
    orientation: {
      heading: 0,
      pitch: Cesium.Math.toRadians(-90),
      roll: 0
    },
    duration: 1.2,
    complete: updateCompassNeedle
  });

  if (dom.mapLocateBtn) {
    dom.mapLocateBtn.classList.toggle("is-active", true);
    dom.mapLocateBtn.title = accuracy
      ? "現在地（精度 約 " + Math.round(accuracy) + " m）"
      : "現在地";
  }
}

function geolocationErrorMessage(err) {
  if (!err) return "現在地を取得できませんでした";
  if (err.code === 1) return "現在地の利用が許可されていません";
  if (err.code === 2) return "現在地を取得できませんでした";
  if (err.code === 3) return "現在地の取得がタイムアウトしました";
  return "現在地を取得できませんでした";
}

export function goToCurrentLocation() {
  if (!navigator.geolocation) {
    setStatus("この端末では現在地を使えません", "error");
    return;
  }
  if (!state.viewer) return;

  if (dom.mapLocateBtn) {
    dom.mapLocateBtn.classList.add("is-loading");
  }
  setStatus("現在地を取得中...");

  navigator.geolocation.getCurrentPosition(
    function (pos) {
      if (dom.mapLocateBtn) dom.mapLocateBtn.classList.remove("is-loading");
      flyToUserLocation(
        pos.coords.longitude,
        pos.coords.latitude,
        pos.coords.accuracy
      );
      setStatus("現在地を表示しました", "ok");
    },
    function (err) {
      if (dom.mapLocateBtn) dom.mapLocateBtn.classList.remove("is-loading");
      setStatus(geolocationErrorMessage(err), "error");
    },
    {
      enableHighAccuracy: true,
      timeout: 12000,
      maximumAge: 15000
    }
  );
}

export function syncMapControlsVisibility() {
  if (!dom.mapControls) return;
  const visible = Boolean(state.appMode);
  dom.mapControls.classList.toggle("hidden", !visible);
}

export function setupMapControls() {
  compassNeedle = document.getElementById("map-compass-needle");
  syncMapControlsVisibility();

  if (dom.mapCompassBtn) {
    dom.mapCompassBtn.addEventListener("click", resetNorthUp);
  }
  if (dom.mapLocateBtn) {
    dom.mapLocateBtn.addEventListener("click", goToCurrentLocation);
  }

  if (state.viewer) {
    state.viewer.camera.changed.addEventListener(updateCompassNeedle);
    updateCompassNeedle();
  }
}

export function teardownLocationTracking() {
  if (locationWatchId != null && navigator.geolocation) {
    navigator.geolocation.clearWatch(locationWatchId);
    locationWatchId = null;
  }
  clearLocationMarker();
  if (dom.mapLocateBtn) {
    dom.mapLocateBtn.classList.remove("is-active", "is-loading");
  }
}
