import { dom } from "../config/dom.js?v=2";
import { TIMELINE_HTML_URL } from "../config/constants.js?v=2";

/** 年表（Web版）の HTML を一度だけ読み込んで差し込むためのキャッシュ */
let contentPromise = null;

function isModalOpen() {
  return !!dom.timelineModal && !dom.timelineModal.classList.contains("hidden");
}

function isViewerOpen() {
  return !!dom.timelineViewer && !dom.timelineViewer.classList.contains("hidden");
}

function ensureTimelineContent() {
  const stage = dom.timelineScrollStage;
  if (!stage) return Promise.resolve();
  if (!contentPromise) {
    contentPromise = fetch(TIMELINE_HTML_URL)
      .then(function (res) {
        if (!res.ok) throw new Error("年表の読み込みに失敗: " + res.status);
        return res.text();
      })
      .then(function (html) {
        stage.innerHTML = html;
      })
      .catch(function (err) {
        console.error(err);
        contentPromise = null;
        stage.textContent = "年表を読み込めませんでした。";
      });
  }
  return contentPromise;
}

/** 系統フィルタ（すべて / 社会情勢 / 山谷の出来事）を切り替える */
function setTimelineFilter(root, value) {
  root.dataset.filter = value;
  root.querySelectorAll("[data-filter-set]").forEach(function (btn) {
    btn.setAttribute("aria-pressed", btn.dataset.filterSet === value ? "true" : "false");
  });
}

/** 時代セクションへスクロール（スクロール枠内の相対位置で計算する） */
function jumpToEra(id) {
  const scroll = dom.timelineScroll;
  const stage = dom.timelineScrollStage;
  if (!scroll || !stage) return;
  const target = stage.querySelector("#" + CSS.escape(id));
  if (!target) return;
  const offset = target.getBoundingClientRect().top - scroll.getBoundingClientRect().top;
  scroll.scrollTo({ top: scroll.scrollTop + offset, behavior: "smooth" });
}

/** 拡大表示中の図版グループと現在位置（同じ枠内の複数図版を前後に送るため） */
let viewerItems = [];
let viewerIndex = 0;

/** 図版が含まれる枠（複数図版のグリッド・分割カード・カード）内の図版をすべて集める */
function collectViewerItems(img) {
  const scope = img.closest(".tlw-inline-grid, .tlw-split-photos") || img.closest(".tlw-card");
  const items = scope ? Array.from(scope.querySelectorAll(".tlw-fig img, .tlw-inline img")) : [];
  return items.length ? items : [img];
}

function updateViewerNav() {
  const multi = viewerItems.length > 1;
  if (dom.timelineViewerPrev) dom.timelineViewerPrev.hidden = !multi;
  if (dom.timelineViewerNext) dom.timelineViewerNext.hidden = !multi;
}

function showViewerItem(index) {
  const img = viewerItems[index];
  if (!img || !dom.timelineViewerImage) return;
  viewerIndex = index;
  const figure = img.closest("figure");
  const caption = figure ? figure.querySelector("figcaption") : null;

  dom.timelineViewerImage.src = img.currentSrc || img.src;
  dom.timelineViewerImage.alt = img.alt || "";
  if (dom.timelineViewerCaption) {
    dom.timelineViewerCaption.textContent = caption ? caption.textContent : "";
  }
  updateViewerNav();
}

/** 前後の図版へ移動（端は循環。拡大表示の写真ギャラリーと同じ動き） */
function moveViewer(delta) {
  if (!isViewerOpen() || viewerItems.length < 2) return;
  const count = viewerItems.length;
  showViewerItem((viewerIndex + delta + count) % count);
}

function openViewer(img) {
  const viewer = dom.timelineViewer;
  if (!viewer || !dom.timelineViewerImage) return;
  viewerItems = collectViewerItems(img);
  showViewerItem(Math.max(0, viewerItems.indexOf(img)));
  viewer.classList.remove("hidden");
  viewer.setAttribute("aria-hidden", "false");
  if (dom.timelineViewerClose) dom.timelineViewerClose.focus();
}

function closeViewer() {
  if (!dom.timelineViewer) return;
  dom.timelineViewer.classList.add("hidden");
  dom.timelineViewer.setAttribute("aria-hidden", "true");
}

function openTimelineModal() {
  if (!dom.timelineModal) return;
  dom.timelineModal.classList.remove("hidden");
  dom.timelineModal.setAttribute("aria-hidden", "false");
  if (dom.timelineScroll) dom.timelineScroll.scrollTop = 0;
  ensureTimelineContent();
}

function closeTimelineModal() {
  if (!dom.timelineModal) return;
  closeViewer();
  dom.timelineModal.classList.add("hidden");
  dom.timelineModal.setAttribute("aria-hidden", "true");
}

function setupTimelineContentEvents() {
  const stage = dom.timelineScrollStage;
  if (!stage) return;

  stage.addEventListener("click", function (event) {
    const filterBtn = event.target.closest("[data-filter-set]");
    if (filterBtn) {
      const root = stage.querySelector(".tlw");
      if (root) setTimelineFilter(root, filterBtn.dataset.filterSet);
      return;
    }

    const jumpBtn = event.target.closest("[data-jump]");
    if (jumpBtn) {
      jumpToEra(jumpBtn.dataset.jump);
      return;
    }

    const img = event.target.closest(".tlw-fig img, .tlw-inline img");
    if (img) openViewer(img);
  });
}

function setupTimelineViewerEvents() {
  const viewer = dom.timelineViewer;
  if (!viewer) return;

  viewer.addEventListener("click", function (event) {
    if (event.target !== dom.timelineViewerImage) closeViewer();
  });

  [
    [dom.timelineViewerPrev, -1],
    [dom.timelineViewerNext, 1]
  ].forEach(function (pair) {
    const btn = pair[0];
    if (!btn) return;
    btn.addEventListener("click", function (event) {
      // 背景クリック扱い（閉じる）にならないよう伝播を止める
      event.stopPropagation();
      moveViewer(pair[1]);
    });
  });
}

export function setupTimeline() {
  setupTimelineContentEvents();
  setupTimelineViewerEvents();

  [dom.timelineBtn, dom.startupTimelineBtn].forEach(function (btn) {
    if (btn) btn.addEventListener("click", openTimelineModal);
  });

  if (dom.timelineModalClose) {
    dom.timelineModalClose.addEventListener("click", closeTimelineModal);
  }
  if (dom.timelineModalBackdrop) {
    dom.timelineModalBackdrop.addEventListener("click", closeTimelineModal);
  }

  document.addEventListener("keydown", function (event) {
    if (!isModalOpen()) return;
    if (isViewerOpen() && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
      event.preventDefault();
      moveViewer(event.key === "ArrowLeft" ? -1 : 1);
      return;
    }
    if (event.key !== "Escape") return;
    if (isViewerOpen()) {
      closeViewer();
    } else {
      closeTimelineModal();
    }
  });
}
