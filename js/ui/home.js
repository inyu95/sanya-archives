import { dom } from "../config/dom.js?v=2";
import { state } from "../state.js";
import { hidePinInfo } from "../info-panel.js?v=5";
import { flyToPins } from "../pins/pins.js?v=2";
import { flyToMemoryPhotos } from "../memory/memory-pins.js?v=6";
import { clearPointCloudModal } from "../pointcloud/viewer.js";

function goToHomeView() {
  hidePinInfo();
  clearPointCloudModal();
  if (state.appMode === "memory") {
    flyToMemoryPhotos();
    return;
  }
  flyToPins();
}

export function setupHomeButton() {
  if (!dom.homeBtn) return;
  dom.homeBtn.addEventListener("click", goToHomeView);
}
