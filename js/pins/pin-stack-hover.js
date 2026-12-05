import { state } from "../state.js";
import { getPinDepthTestDistance, pinMeshClearanceEyeOffset } from "./pins.js?v=2";
import { isHighlightedPin } from "./pin-highlight.js";

/** 役割が複数あるピン（まとめ表示）にマウスを置いたときの一覧 */
const POPOVER_GAP = 14;
const FALLBACK_ROLE_COLOR = "#9a9a9a";
/** マウスを置いたピンを前面に出すときの拡大率と、カメラ側へのずらし量 */
const FRONT_PIN_SCALE = 1.06;
const FRONT_PIN_EYE_OFFSET = -50;

let popoverEl = null;
let shownEntity = null;
let frontPin = null;
let lastScreenPosition = null;

/** 前面表示の ON/OFF（選択中のピンは pin-highlight 側の表示を優先する） */
function setPinFront(entity, front) {
  if (!entity || !entity.billboard || isHighlightedPin(entity)) return;
  entity.billboard.disableDepthTestDistance = front
    ? Number.POSITIVE_INFINITY
    : getPinDepthTestDistance();
  entity.billboard.eyeOffset = front
    ? new Cesium.Cartesian3(0, 0, FRONT_PIN_EYE_OFFSET)
    : pinMeshClearanceEyeOffset();
  entity.billboard.scale = front ? FRONT_PIN_SCALE : 1;
}

/** マウスを置いたピンだけを、他のピンや建物より前に出す */
function updateFrontPin(entity) {
  if (entity === frontPin) return;
  if (frontPin) setPinFront(frontPin, false);
  frontPin = entity || null;
  if (frontPin) setPinFront(frontPin, true);
  if (state.viewer) state.viewer.scene.requestRender();
}

/** ホバー表示と前面表示をすべて解除する（キャンバスを離れたとき） */
export function resetPinStackHover() {
  hidePinStackPopover();
  updateFrontPin(null);
}

function getPopover() {
  if (!popoverEl) popoverEl = document.getElementById("pin-stack-popover");
  return popoverEl;
}

function readRoles(entity) {
  if (!entity || !entity.properties || !entity.properties.role) return [];
  const roles = entity.properties.role.getValue(Cesium.JulianDate.now());
  return Array.isArray(roles) ? roles : [];
}

function isPlaceLabel(entity) {
  return Boolean(
    entity.properties.placeLabel && entity.properties.placeLabel.getValue()
  );
}

export function hidePinStackPopover() {
  shownEntity = null;
  lastScreenPosition = null;
  const el = getPopover();
  if (!el) return;
  el.classList.add("hidden");
  el.setAttribute("aria-hidden", "true");
}

function placePopover(el, screenPosition) {
  const canvasRect = state.viewer.canvas.getBoundingClientRect();
  const x = canvasRect.left + screenPosition.x;
  const y = canvasRect.top + screenPosition.y;
  const width = el.offsetWidth;
  const height = el.offsetHeight;

  let left = x + POPOVER_GAP;
  let top = y + POPOVER_GAP;
  if (left + width > window.innerWidth - 8) left = x - width - POPOVER_GAP;
  if (top + height > window.innerHeight - 8) top = y - height - POPOVER_GAP;

  el.style.left = Math.max(8, left) + "px";
  el.style.top = Math.max(8, top) + "px";
}

function readProp(entity, key) {
  const prop = entity.properties && entity.properties[key];
  if (!prop) return undefined;
  return prop.getValue(Cesium.JulianDate.now());
}

function readStringProp(entity, key) {
  const value = readProp(entity, key);
  return value ? String(value) : "";
}

/** 生活史ピンの代表写真、または記憶編の写真 URL */
function readPreviewImageUrl(entity) {
  if (!entity || !entity.properties) return "";
  if (readProp(entity, "memoryPhoto")) {
    return readStringProp(entity, "url");
  }
  const image = readStringProp(entity, "image");
  if (image) return image;
  const images = readProp(entity, "images");
  if (!Array.isArray(images) || images.length === 0) return "";
  const first = images[0];
  if (!first) return "";
  if (typeof first === "string") return first;
  return first.url ? String(first.url) : "";
}

function appendPreviewImage(el, entity) {
  const url = readPreviewImageUrl(entity);
  if (!url) return;
  const wrap = document.createElement("div");
  wrap.className = "pin-stack-popover-thumb";
  const img = document.createElement("img");
  img.src = url;
  img.alt = "";
  img.decoding = "async";
  function relocate() {
    if (shownEntity !== entity || !lastScreenPosition) return;
    placePopover(el, lastScreenPosition);
  }
  img.addEventListener("load", relocate);
  img.addEventListener("error", function () {
    wrap.remove();
    relocate();
  });
  wrap.appendChild(img);
  el.appendChild(wrap);
}

function renderPopover(entity, roles) {
  const el = getPopover();
  if (!el) return;
  el.textContent = "";

  appendPreviewImage(el, entity);

  const title = document.createElement("div");
  title.className = "pin-stack-popover-title";
  title.textContent = entity.name || "ピン";
  el.appendChild(title);

  for (let i = 0; i < roles.length; i++) {
    const role = roles[i];
    const row = document.createElement("div");
    row.className = "pin-stack-popover-item";

    const dot = document.createElement("span");
    dot.className = "pin-stack-popover-dot";
    dot.style.setProperty("--c", state.roleColors[role] || FALLBACK_ROLE_COLOR);

    const label = document.createElement("span");
    label.textContent = role;

    row.appendChild(dot);
    row.appendChild(label);
    el.appendChild(row);
  }
}

/** 写真ピン用：写真名と年・提供元を表示する */
function renderPhotoPopover(entity) {
  const el = getPopover();
  if (!el) return;
  el.textContent = "";

  appendPreviewImage(el, entity);

  const title = document.createElement("div");
  title.className = "pin-stack-popover-title";
  title.textContent = entity.name || "写真";
  el.appendChild(title);

  const meta = [readStringProp(entity, "year"), readStringProp(entity, "provider")]
    .filter(Boolean)
    .join(" · ");
  if (meta) {
    const metaEl = document.createElement("div");
    metaEl.className = "pin-stack-popover-meta";
    metaEl.textContent = meta;
    el.appendChild(metaEl);
  }
}

/**
 * 記憶編：写真ピンにマウスを置いたとき、写真名を表示する。
 * entity が null のときは呼び出し側で hidePinStackPopover() を使う。
 */
export function updatePhotoHoverLabel(entity, screenPosition) {
  if (!state.viewer) return;
  const el = getPopover();
  if (!el) return;

  lastScreenPosition = screenPosition;
  if (entity !== shownEntity) {
    renderPhotoPopover(entity);
    shownEntity = entity;
    el.classList.remove("hidden");
    el.setAttribute("aria-hidden", "false");
  }
  placePopover(el, screenPosition);
}

/**
 * マウス位置のピンの名前と役割の一覧を表示する（役割が1つでも複数でも同じ見た目）。
 * 生活史編のみ呼び出す想定。
 */
export function updatePinStackHover(screenPosition) {
  if (!state.viewer) return;
  const el = getPopover();
  if (!el) return;

  lastScreenPosition = screenPosition;
  const picked = state.viewer.scene.pick(screenPosition);
  const entity = picked && picked.id && picked.id.properties ? picked.id : null;
  if (!entity || isPlaceLabel(entity)) {
    hidePinStackPopover();
    updateFrontPin(null);
    return;
  }
  updateFrontPin(entity);
  const roles = readRoles(entity);

  if (entity !== shownEntity) {
    renderPopover(entity, roles);
    shownEntity = entity;
    el.classList.remove("hidden");
    el.setAttribute("aria-hidden", "false");
  }
  placePopover(el, screenPosition);
}
