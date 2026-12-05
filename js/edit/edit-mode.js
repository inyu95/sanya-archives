import { MEMORY_DEFAULT_HEIGHT, MEMORY_DEFAULT_HEADING, MEMORY_DEFAULT_PITCH } from "../config/constants.js?v=2";
import { state } from "../state.js";
import { setStatus } from "../ui/status.js?v=2";
import { applyFilters } from "../filters/filters.js?v=109";
import { renderMemoryPins, filterMemoryPhotosByQuery } from "../memory/memory-pins.js?v=6";
import { hidePinInfo, closePhotoLightboxIfOpen, showPinInfo } from "../info-panel.js?v=5";
import { findPinEntity, flyToPin } from "../pins/pins.js?v=4";
import { getCameraViewSpreadsheetRow } from "../memory/camera-capture.js?v=2";
import { isLoggedInEditor, getAuthUserId, onAuthChange } from "../auth/auth.js";
import { preferSupabaseData, isSupabaseConfigured } from "../data/supabase-client.js";
import {
  upsertLifePin,
  upsertMemoryPin,
  deleteLifePin,
  deleteMemoryPin,
  uploadPinPhoto
} from "../data/supabase-pins.js?v=2";

const PHOTO_MAX_EDGE = 1600;
const PHOTO_JPEG_QUALITY = 0.85;

let placePinArmed = false;
/**
 * @type {{
 *   mode: "life"|"memory",
 *   pin: object,
 *   photoItems: Array<{id:string,url:string,title:string,blob?:Blob|null,fileName?:string}>,
 *   urlItems: Array<{id:string,url:string,label:string}>,
 *   clearMemoryPhoto?: boolean
 * } | null}
 */
let activeEdit = null;
let objectUrls = new Set();
let photoItemSeq = 0;
let urlItemSeq = 0;

function $(id) {
  return document.getElementById(id);
}

export function isEditUiEnabled() {
  return isLoggedInEditor();
}

function revokeObjectUrls() {
  objectUrls.forEach(function (url) { URL.revokeObjectURL(url); });
  objectUrls.clear();
}

function objectUrl(blob) {
  const url = URL.createObjectURL(blob);
  objectUrls.add(url);
  return url;
}

function nextPhotoItemId() {
  photoItemSeq += 1;
  return "photo-" + Date.now() + "-" + photoItemSeq;
}

function nextUrlItemId() {
  urlItemSeq += 1;
  return "url-" + Date.now() + "-" + urlItemSeq;
}

function splitStoredUrlEntries(value) {
  const text = String(value || "").trim();
  if (!text) return [];
  if (/\r?\n/.test(text)) {
    return text.split(/\r?\n/).map(function (item) { return item.trim(); }).filter(Boolean);
  }
  if (text.indexOf(",") !== -1 && text.indexOf("http") !== -1) {
    return text.split(",").map(function (item) { return item.trim(); }).filter(Boolean);
  }
  return [text];
}

function cloneUrlItemsFromPin(pin) {
  const urls = splitStoredUrlEntries(pin && pin.url);
  const labels = splitStoredUrlEntries(pin && pin.urlLabel);
  if (!urls.length) return [];
  return urls.map(function (url, index) {
    return {
      id: nextUrlItemId(),
      url: url,
      label: labels[index] || ""
    };
  });
}

function syncUrlItemsFromDom() {
  if (!activeEdit) return;
  const host = $("edit-url-list");
  if (!host) return;
  host.querySelectorAll(".edit-url-item").forEach(function (row) {
    const id = row.getAttribute("data-url-id");
    const item = activeEdit.urlItems.find(function (entry) { return entry.id === id; });
    if (!item) return;
    const urlInput = row.querySelector(".edit-url-href");
    const labelInput = row.querySelector(".edit-url-label");
    if (urlInput) item.url = String(urlInput.value || "").trim();
    if (labelInput) item.label = String(labelInput.value || "").trim();
  });
}

function renderUrlList() {
  const host = $("edit-url-list");
  if (!host || !activeEdit) return;

  host.innerHTML = "";
  if (!activeEdit.urlItems.length) {
    const empty = document.createElement("p");
    empty.className = "edit-url-empty muted";
    empty.textContent = "URLはまだありません";
    host.appendChild(empty);
    return;
  }

  activeEdit.urlItems.forEach(function (item, index) {
    const row = document.createElement("div");
    row.className = "edit-url-item";
    row.setAttribute("data-url-id", item.id);

    const urlInput = document.createElement("input");
    urlInput.className = "edit-url-href";
    urlInput.type = "url";
    urlInput.placeholder = "https://";
    urlInput.value = item.url || "";
    urlInput.setAttribute("aria-label", "URL " + (index + 1));
    urlInput.addEventListener("input", function () {
      item.url = String(urlInput.value || "").trim();
    });

    const labelInput = document.createElement("input");
    labelInput.className = "edit-url-label";
    labelInput.type = "text";
    labelInput.placeholder = "表示名（任意）";
    labelInput.value = item.label || "";
    labelInput.setAttribute("aria-label", "URL表示名 " + (index + 1));
    labelInput.addEventListener("input", function () {
      item.label = String(labelInput.value || "").trim();
    });

    const actions = document.createElement("div");
    actions.className = "edit-url-item-actions";
    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "edit-url-remove";
    removeBtn.textContent = "削除";
    removeBtn.addEventListener("click", function () {
      syncUrlItemsFromDom();
      activeEdit.urlItems = activeEdit.urlItems.filter(function (entry) {
        return entry.id !== item.id;
      });
      renderUrlList();
    });
    actions.appendChild(removeBtn);

    row.appendChild(urlInput);
    row.appendChild(labelInput);
    row.appendChild(actions);
    host.appendChild(row);
  });
}

function addUrlItem() {
  if (!activeEdit) return;
  syncUrlItemsFromDom();
  activeEdit.urlItems.push({
    id: nextUrlItemId(),
    url: "",
    label: ""
  });
  renderUrlList();
  const host = $("edit-url-list");
  const last = host && host.querySelector(".edit-url-item:last-child .edit-url-href");
  if (last) last.focus();
}

function serializeUrlItems(items) {
  const cleaned = (items || [])
    .map(function (item) {
      return {
        url: String(item.url || "").trim(),
        label: String(item.label || "").trim()
      };
    })
    .filter(function (item) { return Boolean(item.url); });
  return {
    url: cleaned.map(function (item) { return item.url; }).join("\n"),
    urlLabel: cleaned.map(function (item) { return item.label; }).join("\n")
  };
}

function clonePhotoItemsFromPin(pin, mode) {
  if (mode === "memory") {
    const url = String(pin.url || "").trim();
    if (!url) return [];
    return [{
      id: nextPhotoItemId(),
      url: url,
      title: String(pin.caption || "").trim(),
      blob: null,
      fileName: ""
    }];
  }
  const list = Array.isArray(pin.images) && pin.images.length
    ? pin.images
    : (pin.image ? [{ url: pin.image, title: "" }] : []);
  return list.map(function (img) {
    return {
      id: nextPhotoItemId(),
      url: String(img.url || "").trim(),
      title: String(img.title || img.caption || "").trim(),
      blob: null,
      fileName: ""
    };
  }).filter(function (item) { return Boolean(item.url); });
}

function syncPhotoCaptionsFromDom() {
  if (!activeEdit) return;
  const host = $("edit-photo-list");
  if (!host) return;
  host.querySelectorAll(".edit-photo-item").forEach(function (row) {
    const id = row.getAttribute("data-photo-id");
    const item = activeEdit.photoItems.find(function (p) { return p.id === id; });
    if (!item) return;
    const input = row.querySelector(".edit-photo-caption");
    if (input) item.title = String(input.value || "").trim();
  });
}

function renderPhotoList() {
  const host = $("edit-photo-list");
  const addLabel = $("edit-photo-add-label");
  const hint = $("edit-photo-hint");
  const fileInput = $("edit-photo-file");
  if (!host || !activeEdit) return;

  const isMemory = activeEdit.mode === "memory";
  if (addLabel) addLabel.textContent = isMemory ? "写真を選ぶ" : "写真を追加";
  if (hint) {
    hint.textContent = isMemory
      ? "記憶ピンは代表写真1枚です。コメントは上の説明欄を使えます。"
      : "複数枚追加できます。各写真にコメントを書けます。";
  }
  if (fileInput) fileInput.multiple = !isMemory;

  host.innerHTML = "";
  if (!activeEdit.photoItems.length) {
    const empty = document.createElement("p");
    empty.className = "edit-photo-empty muted";
    empty.textContent = "写真はまだありません";
    host.appendChild(empty);
    return;
  }

  activeEdit.photoItems.forEach(function (item, index) {
    const row = document.createElement("div");
    row.className = "edit-photo-item";
    row.setAttribute("data-photo-id", item.id);

    const thumb = document.createElement("img");
    thumb.className = "edit-photo-thumb";
    thumb.src = item.url;
    thumb.alt = "写真 " + (index + 1);

    const meta = document.createElement("div");
    meta.className = "edit-photo-meta";

    if (!isMemory) {
      const caption = document.createElement("textarea");
      caption.className = "edit-photo-caption";
      caption.rows = 2;
      caption.placeholder = "この写真のコメント";
      caption.value = item.title || "";
      caption.addEventListener("input", function () {
        item.title = String(caption.value || "").trim();
      });
      meta.appendChild(caption);
    } else {
      const note = document.createElement("p");
      note.className = "edit-photo-memory-note muted";
      note.textContent = "代表写真";
      meta.appendChild(note);
    }

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "edit-photo-remove";
    removeBtn.textContent = "削除";
    removeBtn.addEventListener("click", function () {
      syncPhotoCaptionsFromDom();
      activeEdit.photoItems = activeEdit.photoItems.filter(function (p) {
        return p.id !== item.id;
      });
      if (isMemory) activeEdit.clearMemoryPhoto = true;
      renderPhotoList();
    });
    meta.appendChild(removeBtn);

    row.appendChild(thumb);
    row.appendChild(meta);
    host.appendChild(row);
  });
}

async function addPhotoFiles(fileList) {
  if (!activeEdit || !fileList || !fileList.length) return;
  const isMemory = activeEdit.mode === "memory";
  const files = Array.from(fileList);
  const targets = isMemory ? files.slice(0, 1) : files;

  for (let i = 0; i < targets.length; i++) {
    const compressed = await compressImageFile(targets[i]);
    const preview = objectUrl(compressed.blob);
    const item = {
      id: nextPhotoItemId(),
      url: preview,
      title: "",
      blob: compressed.blob,
      fileName: compressed.name
    };
    if (isMemory) {
      activeEdit.photoItems = [item];
      activeEdit.clearMemoryPhoto = false;
    } else {
      activeEdit.photoItems.push(item);
    }
  }
  renderPhotoList();
}

function setPlacePinArmed(on) {
  placePinArmed = Boolean(on) && isEditUiEnabled();
  const btn = $("edit-place-btn");
  if (btn) btn.classList.toggle("active", placePinArmed);
  const banner = $("edit-place-banner");
  if (banner) banner.classList.toggle("hidden", !placePinArmed);
  if (state.viewer) {
    state.viewer.canvas.style.cursor = placePinArmed ? "crosshair" : "";
  }
}

export function isPlacePinArmed() {
  return placePinArmed;
}

function pickLatLonHeight(screenPosition) {
  if (!state.viewer) return null;
  const scene = state.viewer.scene;
  let cartesian = scene.pickPosition(screenPosition);
  if (!Cesium.defined(cartesian)) {
    const ray = state.viewer.camera.getPickRay(screenPosition);
    if (ray) cartesian = scene.globe.pick(ray, scene);
  }
  if (!Cesium.defined(cartesian)) return null;
  const carto = Cesium.Cartographic.fromCartesian(cartesian);
  return {
    lon: Cesium.Math.toDegrees(carto.longitude),
    lat: Cesium.Math.toDegrees(carto.latitude),
    height: carto.height
  };
}

async function compressImageFile(file) {
  if (!file || !String(file.type || "").startsWith("image/")) {
    throw new Error("画像ファイルを選んでください");
  }
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, PHOTO_MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d").drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const blob = await new Promise(function (resolve, reject) {
    canvas.toBlob(function (b) {
      if (b) resolve(b);
      else reject(new Error("画像の圧縮に失敗しました"));
    }, "image/jpeg", PHOTO_JPEG_QUALITY);
  });
  const base = String(file.name || "photo").replace(/\.[^.]+$/, "");
  return { blob: blob, name: base + ".jpg" };
}

function refreshMapForCurrentMode() {
  if (state.appMode === "life") {
    applyFilters({ deferPins: false });
  } else if (state.appMode === "memory") {
    const q = document.getElementById("pin-search");
    filterMemoryPhotosByQuery(q ? q.value : "");
    renderMemoryPins(state.filteredMemoryPhotos);
  }
}

function showEditPanel(show) {
  const panel = $("edit-panel");
  if (!panel) return;
  panel.classList.toggle("hidden", !show);
  if (show) {
    hidePinInfo();
    closePhotoLightboxIfOpen({ restoreCamera: false });
  }
}

function fillCategoryOptions(currentCategory) {
  const pick = $("edit-life-category-pick");
  if (!pick) return;
  const current = String(currentCategory || "").trim();
  pick.innerHTML = "";
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "一覧から選ぶ…";
  pick.appendChild(placeholder);
  (state.categoryOptions || []).forEach(function (name) {
    const opt = document.createElement("option");
    opt.value = name;
    opt.textContent = name;
    pick.appendChild(opt);
  });
  // 現在値が一覧に無い場合でも選択状態を崩さない
  pick.value = "";
  if (current) {
    const parts = current.split(/[,，、]/).map(function (s) { return s.trim(); }).filter(Boolean);
    if (parts.length === 1) {
      const match = Array.from(pick.options).find(function (o) { return o.value === parts[0]; });
      if (match) pick.value = parts[0];
    }
  }
}

function fillRoleOptions(selectedRoles) {
  const host = $("edit-life-roles");
  if (!host) return;
  const selected = new Set(
    (selectedRoles || []).map(function (r) { return String(r || "").trim(); }).filter(Boolean)
  );
  host.innerHTML = "";
  const roles = state.roleOptions || [];
  if (!roles.length) {
    const empty = document.createElement("p");
    empty.className = "edit-role-empty muted";
    empty.textContent = "生活行為リストが未読込です";
    host.appendChild(empty);
    return;
  }
  roles.forEach(function (role, index) {
    const id = "edit-role-" + index;
    const label = document.createElement("label");
    label.className = "edit-role-check";
    const color = (state.roleColors && state.roleColors[role]) || "";
    if (color) label.style.setProperty("--role-color", color);

    const input = document.createElement("input");
    input.type = "checkbox";
    input.name = "edit-life-roles";
    input.value = role;
    input.id = id;
    input.checked = selected.has(role);

    const text = document.createElement("span");
    text.textContent = role;

    label.appendChild(input);
    label.appendChild(text);
    host.appendChild(label);
  });
}

function readSelectedRoles() {
  const host = $("edit-life-roles");
  if (!host) return [];
  return Array.from(host.querySelectorAll('input[type="checkbox"]:checked'))
    .map(function (el) { return el.value; })
    .filter(Boolean);
}

function appendCategoryFromPick() {
  const pick = $("edit-life-category-pick");
  const input = $("edit-life-category");
  if (!pick || !input || !pick.value) return;
  const add = pick.value.trim();
  if (!add) return;
  const parts = String(input.value || "")
    .split(/[,，、]/)
    .map(function (s) { return s.trim(); })
    .filter(Boolean);
  if (parts.indexOf(add) === -1) parts.push(add);
  input.value = parts.join(", ");
  pick.value = "";
  input.focus();
}

function syncFormModeVisibility(mode) {
  const life = $("edit-form-life");
  const memory = $("edit-form-memory");
  if (life) life.classList.toggle("hidden", mode !== "life");
  if (memory) memory.classList.toggle("hidden", mode !== "memory");
  const title = $("edit-panel-title");
  if (title) {
    title.textContent = mode === "memory" ? "記憶ピンを編集" : "生活史ピンを編集";
  }
  const note = $("edit-panel-note");
  if (note) {
    note.textContent = isSupabaseConfigured()
      ? "ログイン中の編集内容は Supabase に保存されます（公開サイトに即反映）。"
      : "Supabase 未設定のため保存できません。supabase-config.local.js を用意してください。";
  }
}

function propValue(entity, key) {
  if (!entity || !entity.properties || !entity.properties[key]) return null;
  const p = entity.properties[key];
  return typeof p.getValue === "function" ? p.getValue(Cesium.JulianDate.now()) : p;
}

function findLifePinFromEntity(entity) {
  const lon = Number(propValue(entity, "lon"));
  const lat = Number(propValue(entity, "lat"));
  const name = entity.name || "";
  const dbId = propValue(entity, "dbId") || propValue(entity, "id");
  return state.allPins.find(function (p) {
    if (dbId && (p.dbId === dbId || p.id === dbId)) return true;
    return p.name === name && Math.abs(p.lon - lon) < 1e-7 && Math.abs(p.lat - lat) < 1e-7;
  }) || null;
}

function findMemoryPhotoFromEntity(entity) {
  const dbId = propValue(entity, "dbId") || propValue(entity, "id") || entity.id;
  const lon = Number(propValue(entity, "lon"));
  const lat = Number(propValue(entity, "lat"));
  return state.allMemoryPhotos.find(function (p) {
    if (dbId && (p.dbId === dbId || p.id === dbId)) return true;
    return Math.abs(p.lon - lon) < 1e-7 && Math.abs(p.lat - lat) < 1e-7;
  }) || null;
}

function openPinEditor(mode, pin) {
  revokeObjectUrls();
  activeEdit = {
    mode: mode,
    pin: Object.assign({}, pin),
    photoItems: clonePhotoItemsFromPin(pin, mode),
    urlItems: mode === "life" ? cloneUrlItemsFromPin(pin) : [],
    clearMemoryPhoto: false
  };
  syncFormModeVisibility(mode);
  fillRoleOptions(pin.role || []);
  fillCategoryOptions(pin.category || "");

  if (mode === "memory") {
    $("edit-memory-title").value = pin.title || "";
    $("edit-memory-caption").value = pin.caption || "";
    $("edit-memory-year").value = pin.year || "";
    $("edit-memory-provider").value = pin.provider || "";
    $("edit-memory-photopath").value = pin.photoPath || "";
    $("edit-memory-coords").textContent =
      "経度 " + Number(pin.lon).toFixed(6) + " / 緯度 " + Number(pin.lat).toFixed(6);
  } else {
    $("edit-life-name").value = pin.name || "";
    $("edit-life-text").value = pin.text || "";
    $("edit-life-folder").value = pin.imageFolder || "";
    $("edit-life-category").value = pin.category || "";
    $("edit-life-opening").value = pin.openingYear || "";
    $("edit-life-closing").value = pin.closingYear || "";
    $("edit-life-coords").textContent =
      "緯度 " + Number(pin.lat).toFixed(6) + " / 経度 " + Number(pin.lon).toFixed(6);
  }

  renderPhotoList();
  renderUrlList();
  showEditPanel(true);
}

function readFormIntoActivePin() {
  if (!activeEdit) return null;
  const pin = Object.assign({}, activeEdit.pin);
  if (activeEdit.mode === "memory") {
    pin.title = $("edit-memory-title").value.trim();
    pin.caption = $("edit-memory-caption").value.trim();
    pin.year = $("edit-memory-year").value.trim();
    pin.provider = $("edit-memory-provider").value.trim();
    pin.photoPath = $("edit-memory-photopath").value.trim() || pin.photoPath || "";
  } else {
    pin.name = $("edit-life-name").value.trim();
    pin.text = $("edit-life-text").value.trim();
    pin.imageFolder = $("edit-life-folder").value.trim();
    pin.category = $("edit-life-category").value.trim();
    pin.openingYear = $("edit-life-opening").value.trim();
    pin.closingYear = $("edit-life-closing").value.trim();
    syncUrlItemsFromDom();
    const urlFields = serializeUrlItems(activeEdit.urlItems);
    pin.url = urlFields.url;
    pin.urlLabel = urlFields.urlLabel;
    pin.role = readSelectedRoles();
  }
  activeEdit.pin = pin;
  return pin;
}

function replaceInList(list, saved) {
  const id = saved.dbId || saved.id;
  const idx = list.findIndex(function (p) { return (p.dbId || p.id) === id; });
  if (idx >= 0) list[idx] = saved;
  else list.push(saved);
}

async function saveActivePin() {
  if (!activeEdit) return;
  if (!isEditUiEnabled()) {
    setStatus("編集者としてログインしてください", "error");
    return;
  }
  if (!preferSupabaseData() && !isSupabaseConfigured()) {
    setStatus("Supabase が未設定です", "error");
    return;
  }

  syncPhotoCaptionsFromDom();
  const pin = readFormIntoActivePin();
  const userId = getAuthUserId();
  const pinId = pin.dbId || pin.id || crypto.randomUUID();
  pin.id = pinId;
  pin.dbId = pinId;

  const bucket = activeEdit.mode === "memory" ? "memory-photos" : "life-photos";
  const uploaded = [];
  for (let i = 0; i < activeEdit.photoItems.length; i++) {
    const item = activeEdit.photoItems[i];
    let url = item.url;
    if (item.blob) {
      url = await uploadPinPhoto(bucket, pinId, item.blob, item.fileName || "photo.jpg");
    }
    uploaded.push({
      url: url,
      title: String(item.title || "").trim()
    });
  }

  if (activeEdit.mode === "memory") {
    if (uploaded.length) {
      pin.url = uploaded[0].url;
      if (!pin.photoPath) {
        const first = activeEdit.photoItems[0];
        pin.photoPath = (first && first.fileName) || pin.photoPath || "photo.jpg";
      }
    } else if (activeEdit.clearMemoryPhoto) {
      pin.url = "";
    }
  } else {
    pin.images = uploaded;
    pin.image = uploaded[0] ? uploaded[0].url : "";
  }

  let saved;
  if (activeEdit.mode === "memory") {
    saved = await upsertMemoryPin(pin, userId);
    replaceInList(state.allMemoryPhotos, saved);
    state.filteredMemoryPhotos = state.allMemoryPhotos.slice();
  } else {
    saved = await upsertLifePin(pin, userId);
    replaceInList(state.allPins, saved);
  }

  activeEdit.pin = saved;
  refreshMapForCurrentMode();
  openPinEditor(activeEdit.mode, saved);

  if (activeEdit.mode === "life") {
    window.setTimeout(function () {
      const entity = findPinEntity(saved);
      if (entity) {
        showPinInfo(entity);
        flyToPin(entity);
      }
    }, 120);
  }

  setStatus("保存しました", "ok");
}

async function deleteActivePin() {
  if (!activeEdit) return;
  if (!confirm("削除しますか？")) return;

  const pin = activeEdit.pin;
  const id = pin.dbId || pin.id;
  // 未保存の新規ピンはローカル破棄のみ
  const isPersisted = Boolean(id) && (
    activeEdit.mode === "memory"
      ? state.allMemoryPhotos.some(function (p) { return (p.dbId || p.id) === id; })
      : state.allPins.some(function (p) { return (p.dbId || p.id) === id; })
  );

  if (isPersisted) {
    if (activeEdit.mode === "memory") {
      await deleteMemoryPin(id);
      state.allMemoryPhotos = state.allMemoryPhotos.filter(function (p) {
        return (p.dbId || p.id) !== id;
      });
      state.filteredMemoryPhotos = state.allMemoryPhotos.slice();
    } else {
      await deleteLifePin(id);
      state.allPins = state.allPins.filter(function (p) {
        return (p.dbId || p.id) !== id;
      });
    }
  }

  activeEdit = null;
  showEditPanel(false);
  refreshMapForCurrentMode();
  setStatus(isPersisted ? "削除しました" : "ピンを取り消しました", "ok");
}

export async function handleEditMapClick(screenPosition) {
  if (!isEditUiEnabled()) return false;
  if (!placePinArmed) return false;

  const pos = pickLatLonHeight(screenPosition);
  if (!pos) {
    setStatus("地面／建物を拾えませんでした。別の位置をクリックしてください。", "error");
    return true;
  }
  if (!state.appMode) {
    setStatus("先に生活史編または記憶編を選んでください。", "error");
    return true;
  }

  const mode = state.appMode === "memory" ? "memory" : "life";
  let pin;
  if (mode === "memory") {
    const view = getCameraViewSpreadsheetRow() || {};
    pin = {
      id: null,
      dbId: null,
      title: "",
      caption: "",
      year: "",
      provider: "",
      photoPath: "",
      url: "",
      lon: pos.lon,
      lat: pos.lat,
      height: view.height != null ? view.height : MEMORY_DEFAULT_HEIGHT,
      heading: view.heading != null ? view.heading : MEMORY_DEFAULT_HEADING,
      pitch: view.pitch != null ? view.pitch : MEMORY_DEFAULT_PITCH
    };
  } else {
    pin = {
      id: null,
      dbId: null,
      name: "",
      text: "",
      imageFolder: "",
      category: "",
      role: [],
      openingYear: "",
      closingYear: "",
      url: "",
      urlLabel: "",
      pointcloud: [],
      images: [],
      image: "",
      lon: pos.lon,
      lat: pos.lat
    };
  }

  setPlacePinArmed(false);
  openPinEditor(mode, pin);
  setStatus("ピン位置を決めました。内容を入力して保存してください。", "ok");
  return true;
}

export async function handleEditEntitySelect(entity) {
  if (!isEditUiEnabled() || !entity) return false;

  if (state.appMode === "memory") {
    const photo = findMemoryPhotoFromEntity(entity);
    if (!photo) return false;
    openPinEditor("memory", photo);
    return true;
  }

  if (state.appMode === "life") {
    const pin = findLifePinFromEntity(entity);
    if (!pin) return false;
    openPinEditor("life", pin);
    return true;
  }

  return false;
}

function syncAuthorToolsShell() {
  const shell = $("author-tools");
  if (!shell) return;
  const capture = $("camera-capture-btn");
  const edit = $("edit-mode-toolbar");
  const captureOn = capture && !capture.classList.contains("hidden");
  const editOn = edit && !edit.classList.contains("hidden");
  shell.classList.toggle("hidden", !(captureOn || editOn));
}

function syncAuthorChrome() {
  const enabled = isEditUiEnabled();
  const toolbar = $("edit-mode-toolbar");
  if (toolbar) toolbar.classList.toggle("hidden", !enabled);
  if (!enabled) {
    setPlacePinArmed(false);
    showEditPanel(false);
    activeEdit = null;
  }
  const count = $("edit-draft-count");
  if (count) {
    count.textContent = enabled
      ? (state.dataSource === "supabase" ? "DB編集可" : "編集中")
      : "";
  }
  // auth 側の同期より後に編集バーを出すため、ここで親シェルも必ず合わせる
  if (typeof window.__sanyaSyncCameraCapture === "function") {
    window.__sanyaSyncCameraCapture();
  }
  syncAuthorToolsShell();
}

export function setupEditMode() {
  syncAuthorChrome();
  onAuthChange(function () {
    syncAuthorChrome();
  });

  const placeBtn = $("edit-place-btn");
  if (placeBtn) {
    placeBtn.addEventListener("click", function () {
      if (!isEditUiEnabled()) {
        setStatus("編集者としてログインしてください", "error");
        return;
      }
      if (!state.appMode) {
        setStatus("先に生活史編または記憶編を選んでください。", "error");
        return;
      }
      setPlacePinArmed(!placePinArmed);
      if (placePinArmed) {
        setStatus("地図をクリックしてピンを置いてください（Esc で解除）", "ok");
      }
    });
  }

  const cancelPlace = $("edit-place-cancel");
  if (cancelPlace) {
    cancelPlace.addEventListener("click", function () { setPlacePinArmed(false); });
  }

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && placePinArmed) setPlacePinArmed(false);
  });

  const exportBtn = $("edit-export-btn");
  if (exportBtn) {
    exportBtn.classList.add("hidden"); // シート書出は不要。必要なら後で JSON dump を復活
  }

  const categoryPick = $("edit-life-category-pick");
  if (categoryPick) {
    categoryPick.addEventListener("change", appendCategoryFromPick);
  }

  const closeBtn = $("edit-panel-close");
  if (closeBtn) {
    closeBtn.addEventListener("click", function () {
      showEditPanel(false);
      activeEdit = null;
    });
  }

  const saveBtn = $("edit-save-btn");
  if (saveBtn) {
    saveBtn.addEventListener("click", function () {
      saveActivePin().catch(function (err) {
        console.error(err);
        setStatus(err.message || String(err), "error");
      });
    });
  }

  const deleteBtn = $("edit-delete-btn");
  if (deleteBtn) {
    deleteBtn.addEventListener("click", function () {
      deleteActivePin().catch(function (err) {
        setStatus(err.message || String(err), "error");
      });
    });
  }

  const urlAddBtn = $("edit-url-add");
  if (urlAddBtn) {
    urlAddBtn.addEventListener("click", function () {
      if (!activeEdit || activeEdit.mode !== "life") return;
      addUrlItem();
    });
  }

  const photoInput = $("edit-photo-file");
  if (photoInput) {
    photoInput.addEventListener("change", async function (event) {
      const files = event.target.files;
      event.target.value = "";
      if (!files || !files.length || !activeEdit) return;
      try {
        syncPhotoCaptionsFromDom();
        await addPhotoFiles(files);
        setStatus(
          activeEdit.mode === "memory"
            ? "写真を選びました。保存するとアップロードされます"
            : (files.length + "枚追加しました。保存するとアップロードされます"),
          "ok"
        );
      } catch (err) {
        setStatus(err.message || String(err), "error");
      }
    });
  }
}

/** シート/DB 読込後に呼ぶ（互換） */
export function refreshEditDrafts() {
  syncAuthorChrome();
  return Promise.resolve();
}
