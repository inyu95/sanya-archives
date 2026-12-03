import {
  PIN_CIRCLE_SIZE,
  PIN_RENDER_SCALE,
  PIN_STEM_PIXEL_HEIGHT,
  PIN_STEM_COLOR,
  PIN_STEM_ALPHA
} from "../config/constants.js?v=2";

const DEFAULT_PIN_BORDER_COLOR = "#ffffff";
const PIN_WHITE_BORDER_WIDTH = 2;
/** 描画方式変更時にキャッシュを無効化する */
const PIN_ART_CACHE_VERSION = "collapsed-count-v1";
/** 白縁の内側とアイコンとの余白（px） */
const PIN_ICON_PADDING = 6;
const PIN_NO_COLOR_FILL = "#9a9a9a";

/** 役割が複数あってもお団子にせず、1つの円にまとめる（高さは常に1円分） */
function getDangoHeight() {
  return PIN_CIRCLE_SIZE;
}

/** 右上に役割数のバッジを描く（円の縁に重なる位置） */
function drawCountBadge(ctx, cx, cy, count) {
  const outerR = PIN_CIRCLE_SIZE / 2 - 1;
  const badgeR = 6.2;
  const bx = cx + outerR * 0.6;
  const by = cy - outerR * 0.6;
  ctx.beginPath();
  ctx.arc(bx, by, badgeR + 1.3, 0, Math.PI * 2);
  ctx.fillStyle = DEFAULT_PIN_BORDER_COLOR;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(bx, by, badgeR, 0, Math.PI * 2);
  ctx.fillStyle = "#1d1d1f";
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 9px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(count > 9 ? "9+" : String(count), bx, by + 0.4);
}

function drawPinCircleContent(ctx, cx, cy, size, drawCircleContent, fillColor) {
  const outerR = size / 2 - 1;
  const borderW = PIN_WHITE_BORDER_WIDTH;
  const fillR = outerR - borderW;
  const contentR = fillR - PIN_ICON_PADDING;
  const color = fillColor || PIN_NO_COLOR_FILL;

  ctx.beginPath();
  ctx.arc(cx, cy, fillR, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, fillR, 0, Math.PI * 2);
  ctx.clip();
  drawCircleContent(ctx, cx, cy, contentR);
  ctx.restore();
}

/** stroke だと重なりで白縁がつながるため、リング状の塗りで描く */
function drawPinWhiteRing(ctx, cx, cy, size) {
  const outerR = size / 2 - 1;
  const borderW = PIN_WHITE_BORDER_WIDTH;
  const innerR = outerR - borderW;

  ctx.beginPath();
  ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
  ctx.arc(cx, cy, innerR, 0, Math.PI * 2, true);
  ctx.fillStyle = DEFAULT_PIN_BORDER_COLOR;
  ctx.fill("evenodd");
}

function drawInitialContent(c, cx, cy, innerR, text) {
  const initial = (text || "?").trim().charAt(0).toUpperCase();
  const size = innerR * 2;
  c.fillStyle = "#888888";
  c.fillRect(cx - innerR, cy - innerR, size, size);
  c.fillStyle = "#ffffff";
  c.font = "bold " + Math.round(size * 0.42) + "px sans-serif";
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillText(initial, cx, cy + 2);
}

function drawImageContent(c, cx, cy, innerR, img) {
  const contentSize = innerR * 2;
  const min = Math.min(img.width, img.height);
  const sx = (img.width - min) / 2;
  const sy = (img.height - min) / 2;
  c.drawImage(
    img, sx, sy, min, min,
    cx - contentSize / 2, cy - contentSize / 2, contentSize, contentSize
  );
}

function normalizeLayers(layers) {
  if (!layers || layers.length === 0) {
    return [{ imageUrl: "", borderColor: "", label: "" }];
  }
  return layers;
}

function loadLayerImages(layers, callback) {
  const normalized = normalizeLayers(layers);
  const results = new Array(normalized.length);
  let remaining = normalized.length;

  normalized.forEach(function (layer, index) {
    const url = layer.imageUrl || "";
    if (!url) {
      results[index] = null;
      remaining -= 1;
      if (remaining === 0) callback(normalized, results);
      return;
    }

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = function () {
      results[index] = img;
      remaining -= 1;
      if (remaining === 0) callback(normalized, results);
    };
    img.onerror = function () {
      results[index] = null;
      remaining -= 1;
      if (remaining === 0) callback(normalized, results);
    };
    img.src = url;
  });
}

/** 役割が複数のときは先頭の役割の円にまとめ、右上に件数を出す */
function drawDangoLayers(ctx, clusterHeight, name, normalized, images) {
  const cx = PIN_CIRCLE_SIZE / 2;
  const cy = clusterHeight - PIN_CIRCLE_SIZE / 2;
  const layer = normalized[0];
  const img = images[0];
  const fallbackLabel = layer.label || name;

  drawPinCircleContent(ctx, cx, cy, PIN_CIRCLE_SIZE, function (c, drawCx, drawCy, innerR) {
    if (img) {
      drawImageContent(c, drawCx, drawCy, innerR, img);
    } else {
      drawInitialContent(c, drawCx, drawCy, innerR, fallbackLabel);
    }
  }, layer.borderColor);
  drawPinWhiteRing(ctx, cx, cy, PIN_CIRCLE_SIZE);

  if (normalized.length > 1) {
    drawCountBadge(ctx, cx, cy, normalized.length);
  }
}

function createHiDpiCanvas(logicalW, logicalH) {
  const scale = PIN_RENDER_SCALE;
  const canvas = document.createElement("canvas");
  canvas.width = logicalW * scale;
  canvas.height = logicalH * scale;
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  return { canvas: canvas, ctx: ctx };
}

function layersCacheKey(layers) {
  return layers.map(function (layer) {
    return (layer.imageUrl || "") + "|" + (layer.borderColor || "") + "|" + (layer.label || "");
  }).join(";");
}

const circleImageCache = new Map();
const stemImageCache = new Map();

export function createPinCircleImageDataUrl(name, layers, callback) {
  // 見た目は layers（ラベル含む）で決まるので name はキャッシュキーに含めない
  const key = PIN_ART_CACHE_VERSION + "::" + layersCacheKey(layers);
  const cached = circleImageCache.get(key);
  if (cached) {
    callback(cached.dataUrl, cached.totalHeight);
    return;
  }

  loadLayerImages(layers, function (normalized, images) {
    const clusterHeight = getDangoHeight(normalized.length);
    const surface = createHiDpiCanvas(PIN_CIRCLE_SIZE, clusterHeight);

    drawDangoLayers(surface.ctx, clusterHeight, name, normalized, images);
    const result = {
      dataUrl: surface.canvas.toDataURL("image/png"),
      totalHeight: clusterHeight
    };
    circleImageCache.set(key, result);
    callback(result.dataUrl, result.totalHeight);
  });
}

/** 2D モード用: 団子アイコン + 下方向の棒を 1 枚の画像にまとめる */
export function createPinWithStemImageDataUrl(name, layers, callback) {
  const key = PIN_ART_CACHE_VERSION + "::" + layersCacheKey(layers) + "::stem" + PIN_STEM_PIXEL_HEIGHT;
  const cached = stemImageCache.get(key);
  if (cached) {
    callback(cached.dataUrl, cached.totalHeight);
    return;
  }

  loadLayerImages(layers, function (normalized, images) {
    const clusterHeight = getDangoHeight(normalized.length);
    const stemH = PIN_STEM_PIXEL_HEIGHT;
    const totalH = clusterHeight + stemH;
    const surface = createHiDpiCanvas(PIN_CIRCLE_SIZE, totalH);
    const ctx = surface.ctx;
    const cx = PIN_CIRCLE_SIZE / 2;

    ctx.strokeStyle = PIN_STEM_COLOR;
    ctx.globalAlpha = PIN_STEM_ALPHA;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, clusterHeight);
    ctx.lineTo(cx, totalH);
    ctx.stroke();
    ctx.globalAlpha = 1;

    drawDangoLayers(ctx, clusterHeight, name, normalized, images);
    const result = {
      dataUrl: surface.canvas.toDataURL("image/png"),
      totalHeight: totalH
    };
    stemImageCache.set(key, result);
    callback(result.dataUrl, result.totalHeight);
  });
}
