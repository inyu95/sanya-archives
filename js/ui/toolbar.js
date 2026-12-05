import { dom } from "../config/dom.js?v=2";
import { state } from "../state.js";

export function mountCustomToolbarButtons() {
  if (!state.viewer) return;
  const toolbar = state.viewer.container.querySelector(".cesium-viewer-toolbar");
  if (!toolbar) return;

  // モード切替・3D/2D は画面上部中央のフローティング（.top-center）に残す
  // Author ログインは about シート内（ツールバーには載せない＝重なり防止）
  const authorTools = document.getElementById("author-tools");
  const customButtons = [
    dom.toolbarNavActions,
    authorTools,
    dom.toolbarMetaActions
  ].filter(Boolean);
  if (customButtons.length === 0) return;

  const customSet = new Set(customButtons);
  const firstCesiumButton = Array.from(toolbar.children).find(function (el) {
    return !customSet.has(el);
  });

  customButtons.slice().reverse().forEach(function (btn) {
    toolbar.insertBefore(btn, firstCesiumButton || null);
  });
}

export function syncToolbarMetaActionsVisibility() {
  if (!dom.toolbarMetaActions) return;
  dom.toolbarMetaActions.classList.toggle("hidden", !state.appMode);
}
