import { dom } from "../config/dom.js?v=7";

function leftPanelVisible() {
  return Boolean(dom.leftPanel && !dom.leftPanel.classList.contains("hidden"));
}

/** モード選択後の件数などは検索下に出し、起動中・読み込み中・エラーは左下に出す */
function shouldDockStatus(type) {
  return leftPanelVisible() && type === "ok";
}

export function setStatus(message, type) {
  if (shouldDockStatus(type)) {
    if (dom.panelStatus) {
      dom.panelStatus.textContent = message || "";
    }
    if (dom.status) {
      dom.status.classList.add("hidden");
      dom.status.classList.remove("error", "ok");
    }
    return;
  }

  if (dom.panelStatus) {
    dom.panelStatus.textContent = "";
  }
  if (!dom.status) return;
  dom.status.textContent = message;
  dom.status.classList.remove("hidden", "error", "ok");
  if (type) dom.status.classList.add(type);
}

export function hideStatus() {
  if (dom.panelStatus) {
    dom.panelStatus.textContent = "";
  }
  if (!dom.status) return;
  dom.status.classList.add("hidden");
}
