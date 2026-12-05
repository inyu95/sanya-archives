import { dom } from "../config/dom.js?v=6";
import { state } from "../state.js";

const MOBILE_MQ = "(max-width: 768px)";

function isMobileLayout() {
  return window.matchMedia(MOBILE_MQ).matches;
}

function isOpen() {
  return Boolean(dom.mobileTopMenuPanel)
    && !dom.mobileTopMenuPanel.classList.contains("hidden");
}

function setOpen(open) {
  if (!dom.mobileTopMenuPanel || !dom.mobileTopMenuBtn) return;
  const next = Boolean(open) && isMobileLayout() && Boolean(state.appMode);
  dom.mobileTopMenuPanel.classList.toggle("hidden", !next);
  dom.mobileTopMenuBtn.setAttribute("aria-expanded", next ? "true" : "false");
  if (next) syncMobileTopMenu();
}

export function closeMobileTopMenu() {
  setOpen(false);
}

function isControlVisible(el) {
  return Boolean(el) && !el.classList.contains("hidden");
}

/** 本体コントロールの表示状態をメニュー内へ反映 */
export function syncMobileTopMenu() {
  if (!dom.mobileTopMenu) return;

  const showGeometry = isControlVisible(dom.mapGeometrySwitcher);
  const showMapInfo = isControlVisible(dom.mapInfoToggle);
  const showMenu = Boolean(state.appMode) && isMobileLayout() && (showGeometry || showMapInfo);
  dom.mobileTopMenu.classList.toggle("mobile-top-menu--active", showMenu);
  if (!showMenu) {
    setOpen(false);
    return;
  }

  if (dom.mobileMenuGeometry) {
    dom.mobileMenuGeometry.classList.toggle("hidden", !showGeometry);
  }
  if (showGeometry) {
    const is3d = state.mapGeometryMode !== "2d";
    const locked = Boolean(dom.mapGeometrySwitcher)
      && dom.mapGeometrySwitcher.classList.contains("is-disabled");
    if (dom.mobileMenuGeometry3d) {
      dom.mobileMenuGeometry3d.classList.toggle("active", is3d);
      dom.mobileMenuGeometry3d.setAttribute("aria-checked", is3d ? "true" : "false");
      dom.mobileMenuGeometry3d.disabled = locked;
    }
    if (dom.mobileMenuGeometry2d) {
      dom.mobileMenuGeometry2d.classList.toggle("active", !is3d);
      dom.mobileMenuGeometry2d.setAttribute("aria-checked", !is3d ? "true" : "false");
      dom.mobileMenuGeometry2d.disabled = locked;
    }
    if (dom.mobileMenuGeometry) {
      dom.mobileMenuGeometry.classList.toggle("is-disabled", locked);
    }
  }

  if (dom.mobileMenuMapInfo) {
    dom.mobileMenuMapInfo.classList.toggle("hidden", !showMapInfo);
  }
  if (showMapInfo && dom.mobileMenuMapInfoCheckbox && dom.mapInfoCheckbox) {
    dom.mobileMenuMapInfoCheckbox.checked = dom.mapInfoCheckbox.checked;
  }
}

export function setupMobileTopMenu() {
  if (!dom.mobileTopMenuBtn || !dom.mobileTopMenuPanel) return;

  dom.mobileTopMenuBtn.addEventListener("click", function (event) {
    event.stopPropagation();
    setOpen(!isOpen());
  });

  if (dom.mobileMenuGeometry3d) {
    dom.mobileMenuGeometry3d.addEventListener("click", function () {
      if (dom.mapGeometry3d && !dom.mapGeometry3d.disabled) {
        dom.mapGeometry3d.click();
      }
      syncMobileTopMenu();
    });
  }
  if (dom.mobileMenuGeometry2d) {
    dom.mobileMenuGeometry2d.addEventListener("click", function () {
      if (dom.mapGeometry2d && !dom.mapGeometry2d.disabled) {
        dom.mapGeometry2d.click();
      }
      syncMobileTopMenu();
    });
  }
  if (dom.mobileMenuMapInfoCheckbox) {
    dom.mobileMenuMapInfoCheckbox.addEventListener("change", function () {
      if (!dom.mapInfoCheckbox) return;
      dom.mapInfoCheckbox.checked = dom.mobileMenuMapInfoCheckbox.checked;
      dom.mapInfoCheckbox.dispatchEvent(new Event("change", { bubbles: true }));
    });
  }

  document.addEventListener("click", function (event) {
    if (!isOpen()) return;
    if (dom.mobileTopMenu && dom.mobileTopMenu.contains(event.target)) return;
    closeMobileTopMenu();
  });

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && isOpen()) {
      closeMobileTopMenu();
    }
  });

  window.matchMedia(MOBILE_MQ).addEventListener("change", function () {
    syncMobileTopMenu();
  });

  syncMobileTopMenu();
}
