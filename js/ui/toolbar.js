import { dom } from "../config/dom.js?v=7";
import { state } from "../state.js";
import { syncMobileTopMenu } from "./mobile-top-menu.js?v=2";

export function mountCustomToolbarButtons() {
  if (!state.viewer) return;
  const toolbar = state.viewer.container.querySelector(".cesium-viewer-toolbar");
  if (!toolbar) return;

  // モード切替・3D/2D は画面上部中央のフローティング（.top-center）に残す
  // Author ログインは about シート内（ツールバーには載せない＝重なり防止）
  const authorTools = document.getElementById("author-tools");
  const customButtons = [
    dom.toolbarNavActions,
    authorTools
  ].filter(Boolean);
  if (customButtons.length === 0) return;

  const customSet = new Set(customButtons);
  const firstCesiumButton = Array.from(toolbar.children).find(function (el) {
    return !customSet.has(el);
  });

  customButtons.slice().reverse().forEach(function (btn) {
    toolbar.insertBefore(btn, firstCesiumButton || null);
  });

  setupHelpButton();
}

function setupHelpButton() {
  if (!dom.helpBtn || dom.helpBtn.dataset.bound === "1") return;
  dom.helpBtn.dataset.bound = "1";
  dom.helpBtn.addEventListener("click", function () {
    const cesiumHelp = document.querySelector(
      ".cesium-viewer-toolbar .cesium-navigationHelpButton"
    );
    if (cesiumHelp) cesiumHelp.click();
  });
}

export function syncToolbarMetaActionsVisibility() {
  // 概要・年表・ヘルプは nav に統合済み
  syncMobileTopMenu();
}
