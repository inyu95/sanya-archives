import { PIN_CIRCLE_SIZE } from "../config/constants.js?v=2";
import { state } from "../state.js";
import { getPinDepthTestDistance } from "./pins.js?v=2";

/** 選択中ピンの拡大率（光とあわせて控えめに目立たせる） */
const SELECTED_PIN_SCALE = 1.08;
/** 光の直径（ピンの頭の約1.7倍。広げすぎるとぼやけて見えるため抑える） */
const GLOW_DIAMETER = Math.round(PIN_CIRCLE_SIZE * 1.7);
/** 光の画像は役割色ごとに一度だけ生成する */
const glowImageCache = new Map();

let highlightEntity = null;
let highlightedPin = null;

function readProperty(property, time) {
  if (property && typeof property.getValue === "function") {
    return property.getValue(time);
  }
  return property;
}

function parseCssColor(hex) {
  const c = Cesium.Color.fromCssColorString(hex || "#ffffff");
  return {
    r: Math.round(c.red * 255),
    g: Math.round(c.green * 255),
    b: Math.round(c.blue * 255)
  };
}

/**
 * 中心は白く、役割色の光が外へ向かって早めに消える。
 * 外縁までゆるく広がると輪郭がぼけるため、役割色の濃い部分は内側に寄せている。
 */
function getGlowImageDataUrl(hex) {
  const key = hex || "#ffffff";
  const cached = glowImageCache.get(key);
  if (cached) return cached;

  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const rgb = parseCssColor(key);
  const center = size / 2;
  const gradient = ctx.createRadialGradient(center, center, 0, center, center, center);
  const rgba = function (a) {
    return "rgba(" + rgb.r + ", " + rgb.g + ", " + rgb.b + ", " + a + ")";
  };
  gradient.addColorStop(0, "rgba(255, 255, 255, 0.9)");
  gradient.addColorStop(0.42, rgba(0.85));
  gradient.addColorStop(0.7, rgba(0.35));
  gradient.addColorStop(0.9, rgba(0.08));
  gradient.addColorStop(1, rgba(0));
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);

  const dataUrl = canvas.toDataURL("image/png");
  glowImageCache.set(key, dataUrl);
  return dataUrl;
}

/** 選択中（光を付けた）ピンかどうか */
export function isHighlightedPin(entity) {
  return Boolean(entity) && highlightedPin === entity;
}

/** 選択中のピンの光と拡大を解除する */
export function clearPinHighlight() {
  if (highlightedPin && highlightedPin.billboard) {
    highlightedPin.billboard.scale = 1;
  }
  if (highlightEntity && state.viewer) {
    state.viewer.entities.remove(highlightEntity);
  }
  highlightEntity = null;
  highlightedPin = null;
  if (state.viewer) state.viewer.scene.requestRender();
}

/** クリックされたピンに光を付ける（別のピンを選んだ場合は付け替える） */
export function setPinHighlight(entity) {
  clearPinHighlight();
  if (!state.viewer || !entity || !entity.billboard) return;

  const now = Cesium.JulianDate.now();
  const position = readProperty(entity.position, now);
  if (!position) return;

  const pinHeight = readProperty(entity.billboard.height, now) || PIN_CIRCLE_SIZE;
  const roles = (entity.properties && readProperty(entity.properties.role, now)) || [];
  const color = state.roleColors[roles[0]] || "#ffffff";

  highlightEntity = state.viewer.entities.add({
    position: position,
    billboard: {
      image: getGlowImageDataUrl(color),
      width: GLOW_DIAMETER,
      height: GLOW_DIAMETER,
      verticalOrigin: Cesium.VerticalOrigin.CENTER,
      horizontalOrigin: Cesium.HorizontalOrigin.CENTER,
      // ピン本体（下端が基準点）の頭の中心へ合わせる
      pixelOffset: new Cesium.Cartesian2(0, -pinHeight / 2),
      sizeInMeters: false,
      disableDepthTestDistance: getPinDepthTestDistance()
    }
  });

  entity.billboard.scale = SELECTED_PIN_SCALE;
  highlightedPin = entity;
  state.viewer.scene.requestRender();
}
