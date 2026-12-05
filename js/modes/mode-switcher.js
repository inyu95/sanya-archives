import {
  MEMORY_TOWN_BRIGHTNESS,
  PLACE_THEN_PIN_DELAY_MS
} from "../config/constants.js?v=2";
import { dom } from "../config/dom.js?v=2";
import { state } from "../state.js";
import { setStatus } from "../ui/status.js?v=2";
import { hidePinInfo, closePhotoLightboxIfOpen, resetCameraZoomState } from "../info-panel.js?v=3";
import { clearPointCloudModal } from "../pointcloud/viewer.js";
import { flyToSanyaDistrict, renderPins } from "../pins/pins.js?v=3";
import {
  renderMemoryPins,
  flyToMemoryPhotos,
  setMemoryPinsVisible,
  filterMemoryPhotosByQuery
} from "../memory/memory-pins.js?v=6";
import {
  applyFilters,
  renderYearFilterBar,
  syncSearchFilterButtonVisibility,
  setSearchFilterOpen,
  closeSearchFilterPanel
} from "../filters/filters.js?v=106";
import {
  applyHistoricalMapLayer,
  getCurrentMapYear,
  syncMapDisplayMode,
  updateMapGeometrySwitcherUI
} from "../imagery/historical-maps.js?v=159";
import { syncToolbarMetaActionsVisibility } from "../ui/toolbar.js?v=5";
import { syncMapControlsVisibility } from "../ui/map-controls.js?v=2";
import {
  syncPlaceLabelsVisibility,
  revealPlaceLabels
} from "../map/place-labels.js?v=3";

function setElementHidden(el, hidden) {
  if (!el) return;
  el.classList.toggle("hidden", Boolean(hidden));
}

/** 記憶モードではまちを少し暗くし、写真ピンを相対的に目立たせる */
export function syncMemoryTownAppearance() {
  const dim = state.appMode === "memory";
  const brightness = dim ? MEMORY_TOWN_BRIGHTNESS : 1;
  const style = dim
    ? new Cesium.Cesium3DTileStyle({
        color: "vec4(" + brightness + ", " + brightness + ", " + brightness + ", 1.0)"
      })
    : undefined;

  applyTilesetDimStyle(state.google3dTileset, style);
  applyTilesetDimStyle(state.fallbackBuildings, style);

  if (state.defaultImageryLayer && !state.historicalMapActive) {
    state.defaultImageryLayer.brightness = brightness;
  }

  if (state.viewer) state.viewer.scene.requestRender();
}

function applyTilesetDimStyle(tileset, style) {
  if (!tileset) return;
  tileset.colorBlendMode = Cesium.Cesium3DTileColorBlendMode.HIGHLIGHT;
  tileset.style = style;
}

/** モード切替時に視点を動かさない（進行中の飛行・ライトボックス復帰を止める） */
function preserveCameraOnModeSwitch() {
  closePhotoLightboxIfOpen({ restoreCamera: false });
  resetCameraZoomState();
  if (state.viewer) {
    state.viewer.camera.cancelFlight();
  }
}

function updateModeSwitcherUI() {
  const isLife = state.appMode === "life";
  const isMemory = state.appMode === "memory";

  if (dom.modeSwitchLife) {
    dom.modeSwitchLife.classList.toggle("active", isLife);
    dom.modeSwitchLife.setAttribute("aria-pressed", isLife ? "true" : "false");
  }
  if (dom.modeSwitchMemory) {
    dom.modeSwitchMemory.classList.toggle("active", isMemory);
    dom.modeSwitchMemory.setAttribute("aria-pressed", isMemory ? "true" : "false");
  }
}

function updateLifeChrome(visible) {
  // 検索・フィルターはアイコンから開く。生活史編だけフィルター本体を出す
  setElementHidden(dom.filterPanel, !visible);
  setElementHidden(dom.archiveListBtn, !state.appMode);
  syncSearchFilterButtonVisibility();

  if (!state.appMode) {
    closeSearchFilterPanel();
  } else {
    // デスクトップは初期オープン、モバイルはアイコンから開く
    const mobile = window.matchMedia("(max-width: 768px)").matches;
    setSearchFilterOpen(!mobile);
  }

  if (!visible) {
    setElementHidden(dom.yearFilterBar, true);
    setElementHidden(dom.archiveListPanel, true);
    hidePinInfo();
    clearPointCloudModal();
  }

  if (dom.searchInput) {
    dom.searchInput.placeholder = "キーワードで検索";
  }
  if (dom.searchCount) {
    dom.searchCount.textContent = "";
  }
}

function updateStartupSelectionUI() {
  const ready = Boolean(state.mapReadyForSelection);
  const buttons = [dom.modeSelectLife, dom.modeSelectMemory];
  for (let i = 0; i < buttons.length; i++) {
    const btn = buttons[i];
    if (!btn) continue;
    btn.disabled = !ready;
    btn.setAttribute("aria-disabled", ready ? "false" : "true");
  }
  if (dom.startupLoading) {
    dom.startupLoading.textContent = ready ? "モードを選んでください" : "読み込み中…";
    dom.startupLoading.classList.toggle("is-ready", ready);
  }
  if (dom.startupActions) {
    dom.startupActions.hidden = false;
    dom.startupActions.setAttribute("aria-hidden", ready ? "false" : "true");
  }
  if (dom.startupTitle) {
    dom.startupTitle.classList.toggle("startup-map-ready", ready);
  }
}

function tryUnlockStartupSelection() {
  const next = Boolean(state.startupMapTilesReady && state.startupPinDataReady);
  if (state.mapReadyForSelection === next) {
    updateStartupSelectionUI();
    return;
  }
  state.mapReadyForSelection = next;
  updateStartupSelectionUI();
  if (next && !state.appMode) {
    setStatus("モードを選択してください", "ok");
  }
}

/** 地図タイル（または平面地図フォールバック）の準備完了 */
export function setStartupMapTilesReady(ready) {
  state.startupMapTilesReady = Boolean(ready);
  tryUnlockStartupSelection();
}

/** ピン／記憶データの準備完了（画像プリロード後） */
export function setStartupPinDataReady(ready) {
  state.startupPinDataReady = Boolean(ready);
  tryUnlockStartupSelection();
}

function enterLifeMode(opts) {
  const options = opts || {};
  const shouldFly = options.flyTo !== false;
  const introSequence = !state.placeLabelsIntroDone;

  if (!shouldFly) {
    preserveCameraOnModeSwitch();
  }

  state.appMode = "life";
  hidePinInfo();
  updateModeSwitcherUI();
  updateLifeChrome(true);
  setMemoryPinsVisible(false);
  syncMemoryTownAppearance();
  // タイル描画済みなら地球を隠し、黒宇宙画面を避ける
  syncMapDisplayMode();
  renderYearFilterBar({ syncMap: shouldFly });

  if (shouldFly) {
    // 起動時は山谷アップを即表示（ズームイン演出なし）
    flyToSanyaDistrict({
      duration: options.instant ? 0 : undefined
    });
  }

  if (introSequence) {
    // 地名ラベル → 少し間を置いてピン、の順で出す
    applyFilters({ deferPins: true });
    revealPlaceLabels().then(function () {
      window.setTimeout(function () {
        if (state.appMode !== "life") return;
        state.placeLabelsIntroDone = true;
        renderPins(state.filteredPins);
      }, PLACE_THEN_PIN_DELAY_MS);
    });
  } else {
    syncPlaceLabelsVisibility();
    applyFilters();
  }

  setStatus(
    state.allPins.length
      ? state.allPins.length + " 件のピン（生活史編）"
      : "生活史編",
    "ok"
  );
}

function enterMemoryMode(opts) {
  const options = opts || {};
  const shouldFly = options.flyTo !== false;

  if (!shouldFly) {
    preserveCameraOnModeSwitch();
  }

  state.appMode = "memory";
  updateModeSwitcherUI();
  updateLifeChrome(false);

  // 記憶編は常に現代の 3D。過去年代や 2D から切り替えた場合もここで戻す
  state.mapGeometryMode = "3d";
  state.selectedYear = getCurrentMapYear();
  if (dom.yearFilterSlider) {
    dom.yearFilterSlider.value = String(state.selectedYear);
  }
  applyHistoricalMapLayer(state.selectedYear);

  syncMemoryTownAppearance();

  if (state.viewer) {
    state.viewer.entities.removeAll();
  }

  const query = dom.searchInput ? dom.searchInput.value : "";
  filterMemoryPhotosByQuery(query);
  setMemoryPinsVisible(true);
  renderMemoryPins(state.filteredMemoryPhotos, {
    onComplete: shouldFly
      ? function () {
          if (state.appMode !== "memory") return;
          if (
            state.memoryDataSource &&
            state.memoryDataSource.entities.values.length > 0
          ) {
            flyToMemoryPhotos();
          }
        }
      : null
  });

  if (shouldFly) {
    flyToSanyaDistrict({
      duration: options.instant ? 0 : undefined
    });
  }

  const count = state.filteredMemoryPhotos.length;
  if (!state.memoryDataLoaded) {
    setStatus("過去写真を読み込み中...");
  } else if (count) {
    setStatus(count + " 件の写真（記憶編）", "ok");
  } else {
    setStatus(
      "記憶編（シート「過去写真」に写真を追加してください）",
      "error"
    );
  }
}

export function setAppMode(mode, opts) {
  if (mode === "memory") {
    enterMemoryMode(opts);
  } else {
    enterLifeMode(opts);
  }

  document.body.dataset.appMode = state.appMode || "";
  setElementHidden(dom.modeSwitcher, false);
  // 記憶編は 3D のみのため、3D/2D 切替は生活史編だけ出す
  setElementHidden(dom.mapGeometrySwitcher, state.appMode !== "life");
  updateMapGeometrySwitcherUI();
  syncToolbarMetaActionsVisibility();
  syncMapControlsVisibility();
  // 生活史の初回演出中は revealPlaceLabels が担当（ここで alpha=1 に戻さない）
  if (state.appMode === "memory" || state.placeLabelsIntroDone) {
    syncPlaceLabelsVisibility();
  }
  hideStartupOverlay();
}

function hideStartupOverlay() {
  if (!dom.startupTitle) return;
  dom.startupTitle.classList.remove("visible", "startup-map-ready");
  dom.startupTitle.classList.add("startup-dismissed");
  dom.startupTitle.setAttribute("aria-hidden", "true");
}

function showStartupOverlay() {
  if (!dom.startupTitle) return;
  dom.startupTitle.classList.remove("startup-dismissed");
  dom.startupTitle.classList.add("visible");
  dom.startupTitle.setAttribute("aria-hidden", "false");
}

export function setupModeSwitcher() {
  showStartupOverlay();
  document.body.dataset.appMode = "";
  state.startupMapTilesReady = false;
  state.startupPinDataReady = false;
  state.mapReadyForSelection = false;
  updateStartupSelectionUI();
  setElementHidden(dom.modeSwitcher, true);
  setElementHidden(dom.mapGeometrySwitcher, true);
  updateLifeChrome(false);
  syncToolbarMetaActionsVisibility();
  syncMapControlsVisibility();
  syncPlaceLabelsVisibility();

  if (dom.modeSelectLife) {
    dom.modeSelectLife.addEventListener("click", function () {
      if (!state.mapReadyForSelection) return;
      setAppMode("life", { instant: true });
    });
  }
  if (dom.modeSelectMemory) {
    dom.modeSelectMemory.addEventListener("click", function () {
      if (!state.mapReadyForSelection) return;
      setAppMode("memory", { instant: true });
    });
  }
  if (dom.modeSwitchLife) {
    dom.modeSwitchLife.addEventListener("click", function () {
      if (state.appMode === "life") return;
      // 右上切替では視点を維持（起動時のモード選択のみ飛移動作）
      setAppMode("life", { flyTo: false });
    });
  }
  if (dom.modeSwitchMemory) {
    dom.modeSwitchMemory.addEventListener("click", function () {
      if (state.appMode === "memory") return;
      setAppMode("memory", { flyTo: false });
    });
  }
}

/** 過去写真の取得直後など、記憶モード表示だけ先に更新する */
export function refreshMemoryModeIfActive() {
  if (state.appMode !== "memory") return;
  setAppMode("memory", { flyTo: false });
}

/** シート読込完了後、選択済みモードがあれば表示を再同期（視点は維持／即時合わせ） */
export function syncModeAfterDataLoad() {
  if (!state.appMode) return;
  // 起動時に山谷先読み済みのため、2.5s 再飛行はしない
  setAppMode(state.appMode, { flyTo: true, instant: true });
}
