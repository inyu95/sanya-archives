import { dom } from "../config/dom.js?v=8";
import { HELP_HTML } from "../content/help.js?v=6";

function renderHelpContent() {
  if (!dom.helpSheetBody) return;
  dom.helpSheetBody.innerHTML = HELP_HTML;
}

export function openHelpSheet() {
  if (!dom.helpSheet) return;
  dom.helpSheet.classList.remove("hidden");
  dom.helpSheet.setAttribute("aria-hidden", "false");
}

export function closeHelpSheet() {
  if (!dom.helpSheet) return;
  dom.helpSheet.classList.add("hidden");
  dom.helpSheet.setAttribute("aria-hidden", "true");
}

export function setupHelpSheet() {
  renderHelpContent();

  if (dom.helpBtn) {
    dom.helpBtn.addEventListener("click", openHelpSheet);
  }
  if (dom.helpSheetClose) {
    dom.helpSheetClose.addEventListener("click", closeHelpSheet);
  }
  if (dom.helpSheetBackdrop) {
    dom.helpSheetBackdrop.addEventListener("click", closeHelpSheet);
  }
  document.addEventListener("keydown", function (event) {
    if (!dom.helpSheet || dom.helpSheet.classList.contains("hidden")) return;
    if (event.key === "Escape") closeHelpSheet();
  });
}
