import { state } from "../state.js";
import { setStatus } from "../ui/status.js?v=2";

function formatNumber(value, digits) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "";
  return n.toFixed(digits);
}

export function getCameraViewSpreadsheetRow() {
  if (!state.viewer) return null;
  const camera = state.viewer.camera;
  const carto = Cesium.Cartographic.fromCartesian(camera.position);
  return {
    lon: Cesium.Math.toDegrees(carto.longitude),
    lat: Cesium.Math.toDegrees(carto.latitude),
    height: carto.height,
    heading: Cesium.Math.toDegrees(camera.heading),
    pitch: Cesium.Math.toDegrees(camera.pitch)
  };
}

export function formatCameraViewForSheet(view) {
  if (!view) return "";
  return [
    formatNumber(view.lon, 6),
    formatNumber(view.lat, 6),
    formatNumber(view.height, 1),
    formatNumber(view.heading, 1),
    formatNumber(view.pitch, 1)
  ].join("\t");
}

export function copyCameraViewToClipboard() {
  const view = getCameraViewSpreadsheetRow();
  if (!view) {
    setStatus("地図がまだ準備できていません。", "error");
    return Promise.resolve(false);
  }

  const text = formatCameraViewForSheet(view);
  const write = navigator.clipboard && navigator.clipboard.writeText
    ? navigator.clipboard.writeText(text)
    : Promise.reject(new Error("clipboard unsupported"));

  return write
    .then(function () {
      setStatus("視点をコピーしました（経度・緯度・高さ・heading・pitch）", "ok");
      return true;
    })
    .catch(function () {
      window.prompt("視点パラメータをコピーしてください:", text);
      setStatus("視点パラメータを表示しました", "ok");
      return true;
    });
}

export function isAuthorMode() {
  try {
    const params = new URLSearchParams(window.location.search);
    const author = params.get("author");
    const edit = params.get("edit");
    return author === "1" || author === "true" || edit === "1" || edit === "true";
  } catch (err) {
    return false;
  }
}

function syncAuthorToolsShell() {
  const shell = document.getElementById("author-tools");
  if (!shell) return;
  const capture = document.getElementById("camera-capture-btn");
  const edit = document.getElementById("edit-mode-toolbar");
  const captureOn = capture && !capture.classList.contains("hidden");
  const editOn = edit && !edit.classList.contains("hidden");
  shell.classList.toggle("hidden", !(captureOn || editOn));
}

export function setupCameraCapture() {
  const btn = document.getElementById("camera-capture-btn");

  function syncVisibility() {
    // レガシー ?author=1、または編集者ログイン時に表示
    const show = isAuthorMode() || Boolean(window.__SANYA_IS_EDITOR__);
    if (btn) btn.classList.toggle("hidden", !show);
    syncAuthorToolsShell();
  }

  // auth モジュールから後で更新されるよう公開フック
  window.__sanyaSyncCameraCapture = syncVisibility;
  syncVisibility();

  if (btn) {
    btn.addEventListener("click", function () {
      copyCameraViewToClipboard();
    });
  }

  document.addEventListener("keydown", function (event) {
    if (!(event.ctrlKey && event.shiftKey && (event.key === "C" || event.key === "c"))) return;
    if (!(isAuthorMode() || window.__SANYA_IS_EDITOR__)) return;
    event.preventDefault();
    copyCameraViewToClipboard();
  });
}
