import {
  ASSETS_PHOTOS_BASE,
  ASSETS_MEMORIES_BASE,
  MEMORY_DEFAULT_HEIGHT,
  MEMORY_DEFAULT_HEADING,
  MEMORY_DEFAULT_PITCH,
  getAppBasePath
} from "../config/constants.js?v=2";
import { getSupabase, isSupabaseConfigured } from "./supabase-client.js";

function buildAssetUrl(base, relativePath) {
  const text = String(relativePath || "").trim();
  if (!text) return "";
  if (/^https?:\/\//i.test(text)) return text;
  const normalized = text.replace(/^\.\//, "").replace(/^\/+/, "");
  if (normalized.toLowerCase().startsWith("assets/")) {
    return getAppBasePath() + normalized.split("/").filter(Boolean).map(encodeURIComponent).join("/");
  }
  return base + normalized.split("/").filter(Boolean).map(encodeURIComponent).join("/");
}

const PHOTO_CAPTION_SEP = "|||";

function decodePhotoUrlEntry(raw) {
  const text = String(raw || "").trim();
  if (!text) return null;
  const sep = text.indexOf(PHOTO_CAPTION_SEP);
  if (sep < 0) return { url: text, title: "" };
  const url = text.slice(0, sep).trim();
  if (!url) return null;
  let title = text.slice(sep + PHOTO_CAPTION_SEP.length);
  try { title = decodeURIComponent(title); } catch (_err) { /* keep raw */ }
  return { url: url, title: String(title || "").trim() };
}

function encodePhotoUrlEntry(img) {
  const url = String(img && img.url || "").trim();
  if (!url) return "";
  const title = String(img.title || img.caption || "").trim();
  if (!title) return url;
  return url + PHOTO_CAPTION_SEP + encodeURIComponent(title);
}

function mapPhotosFromRow(row) {
  if (Array.isArray(row.photos) && row.photos.length) {
    return row.photos.map(function (entry) {
      if (!entry) return null;
      if (typeof entry === "string") return decodePhotoUrlEntry(entry);
      const url = String(entry.url || "").trim();
      if (!url) return null;
      return {
        url: url,
        title: String(entry.caption || entry.title || "").trim()
      };
    }).filter(Boolean);
  }
  const photoUrls = Array.isArray(row.photo_urls) ? row.photo_urls.filter(Boolean) : [];
  return photoUrls.map(decodePhotoUrlEntry).filter(Boolean);
}

export function mapLifeRowToPin(row) {
  const folder = String(row.image_folder || "").trim();
  const images = mapPhotosFromRow(row);
  return {
    id: row.id,
    dbId: row.id,
    source: "supabase",
    name: row.name || "ピン",
    lon: Number(row.lon),
    lat: Number(row.lat),
    imageFolder: folder,
    image: images[0] ? images[0].url : "",
    images: images,
    text: row.text || "",
    pointcloud: Array.isArray(row.pointcloud) ? row.pointcloud.slice() : [],
    url: row.url || "",
    urlLabel: row.url_label || "",
    openingYear: row.opening_year || "",
    closingYear: row.closing_year || "",
    category: row.category || "",
    role: Array.isArray(row.roles) ? row.roles.slice() : [],
    updatedAt: row.updated_at || ""
  };
}

export function mapMemoryRowToPhoto(row) {
  const photoPath = String(row.photo_path || "").trim();
  // 拡張子なしパスは load 側の resolveMemoryPhotoUrls で実在ファイルへ解決する
  const storedUrl = String(row.photo_url || "").trim();
  const fallbackUrl = storedUrl || (photoPath ? buildAssetUrl(ASSETS_MEMORIES_BASE, photoPath) : "");
  return {
    id: row.id,
    dbId: row.id,
    source: "supabase",
    title: row.title || "記憶写真",
    photoPath: photoPath,
    url: fallbackUrl,
    lon: Number(row.lon),
    lat: Number(row.lat),
    height: Number.isFinite(Number(row.height)) ? Number(row.height) : MEMORY_DEFAULT_HEIGHT,
    heading: Number.isFinite(Number(row.heading)) ? Number(row.heading) : MEMORY_DEFAULT_HEADING,
    pitch: Number.isFinite(Number(row.pitch)) ? Number(row.pitch) : MEMORY_DEFAULT_PITCH,
    year: row.year || "",
    provider: row.provider || "",
    caption: row.caption || "",
    updatedAt: row.updated_at || ""
  };
}

export function lifePinToRow(pin, userId) {
  const images = Array.isArray(pin.images) ? pin.images : (pin.image ? [{ url: pin.image, title: "" }] : []);
  const photos = images.map(function (img) {
    const url = String(img && img.url || "").trim();
    if (!url) return null;
    return {
      url: url,
      caption: String(img.title || img.caption || "").trim()
    };
  }).filter(Boolean);
  return {
    id: pin.id || pin.dbId || undefined,
    name: pin.name || "",
    lat: pin.lat,
    lon: pin.lon,
    image_folder: pin.imageFolder || "",
    text: pin.text || "",
    pointcloud: Array.isArray(pin.pointcloud) ? pin.pointcloud : [],
    url: pin.url || "",
    url_label: pin.urlLabel || "",
    opening_year: pin.openingYear || "",
    closing_year: pin.closingYear || "",
    category: pin.category || "",
    roles: Array.isArray(pin.role) ? pin.role : [],
    // photos 列が無い環境向けに caption を photo_urls へも埋め込む
    photo_urls: photos.map(function (p) {
      return encodePhotoUrlEntry({ url: p.url, title: p.caption });
    }),
    photos: photos,
    updated_at: new Date().toISOString(),
    updated_by: userId || null
  };
}

export function memoryPhotoToRow(photo, userId) {
  return {
    id: photo.id || photo.dbId || undefined,
    title: photo.title || "",
    photo_path: photo.photoPath || "",
    photo_url: photo.url || "",
    caption: photo.caption || "",
    year: photo.year || "",
    provider: photo.provider || "",
    lon: photo.lon,
    lat: photo.lat,
    height: photo.height,
    heading: photo.heading,
    pitch: photo.pitch,
    updated_at: new Date().toISOString(),
    updated_by: userId || null
  };
}

export async function fetchLifePinsFromSupabase() {
  const sb = getSupabase();
  if (!sb) throw new Error("Supabase 未設定");
  const { data, error } = await sb.from("life_pins").select("*").order("name");
  if (error) throw error;
  return (data || []).map(mapLifeRowToPin);
}

export async function fetchMemoryPinsFromSupabase() {
  const sb = getSupabase();
  if (!sb) throw new Error("Supabase 未設定");
  const { data, error } = await sb.from("memory_pins").select("*").order("title");
  if (error) throw error;
  return (data || []).map(mapMemoryRowToPhoto);
}

export async function fetchCategoriesFromSupabase() {
  const sb = getSupabase();
  if (!sb) return [];
  const { data, error } = await sb.from("categories").select("name").order("sort_order");
  if (error) {
    console.warn("categories 読込失敗:", error);
    return [];
  }
  return (data || []).map(function (r) { return r.name; });
}

export async function fetchRolesFromSupabase() {
  const sb = getSupabase();
  if (!sb) return { names: [], colors: {} };
  const { data, error } = await sb.from("roles").select("name,color").order("sort_order");
  if (error) {
    console.warn("roles 読込失敗:", error);
    return { names: [], colors: {} };
  }
  const names = [];
  const colors = {};
  (data || []).forEach(function (r) {
    names.push(r.name);
    if (r.color) colors[r.name] = r.color;
  });
  return { names: names, colors: colors };
}

export async function upsertLifePin(pin, userId) {
  const sb = getSupabase();
  if (!sb) throw new Error("Supabase 未設定");
  const row = lifePinToRow(pin, userId);
  if (!row.id) delete row.id;
  let result = await sb.from("life_pins").upsert(row).select("*").single();
  // photos 列未作成時はフォールバック（photo_urls に caption 埋め込み）
  if (result.error && /photos|PGRST204|schema cache|column/i.test(String(result.error.message || ""))) {
    delete row.photos;
    result = await sb.from("life_pins").upsert(row).select("*").single();
  }
  if (result.error) throw result.error;
  return mapLifeRowToPin(result.data);
}

export async function upsertMemoryPin(photo, userId) {
  const sb = getSupabase();
  if (!sb) throw new Error("Supabase 未設定");
  const row = memoryPhotoToRow(photo, userId);
  if (!row.id) delete row.id;
  const { data, error } = await sb.from("memory_pins").upsert(row).select("*").single();
  if (error) throw error;
  return mapMemoryRowToPhoto(data);
}

export async function deleteLifePin(id) {
  const sb = getSupabase();
  if (!sb) throw new Error("Supabase 未設定");
  const { error } = await sb.from("life_pins").delete().eq("id", id);
  if (error) throw error;
}

export async function deleteMemoryPin(id) {
  const sb = getSupabase();
  if (!sb) throw new Error("Supabase 未設定");
  const { error } = await sb.from("memory_pins").delete().eq("id", id);
  if (error) throw error;
}

export async function uploadPinPhoto(bucket, pinId, blob, fileName) {
  const sb = getSupabase();
  if (!sb) throw new Error("Supabase 未設定");
  const safeName = String(fileName || "photo.jpg").replace(/[^\w.\-]+/g, "_");
  const path = pinId + "/" + Date.now() + "-" + safeName;
  const { error } = await sb.storage.from(bucket).upload(path, blob, {
    contentType: blob.type || "image/jpeg",
    upsert: true
  });
  if (error) throw error;
  const { data } = sb.storage.from(bucket).getPublicUrl(path);
  return data.publicUrl;
}

export function resolveLifeImagesIfNeeded(pins) {
  // photo_urls が空で imageFolder がある場合は従来の assets/photos 解決に任せるためフラグだけ残す
  return Promise.all(pins.map(function (pin) {
    if (pin.images && pin.images.length) return pin;
    if (pin.imageFolder && /^https?:\/\//i.test(pin.imageFolder)) {
      pin.images = [{ url: pin.imageFolder, title: "" }];
      pin.image = pin.imageFolder;
    }
    return pin;
  }));
}

export { isSupabaseConfigured, ASSETS_PHOTOS_BASE };
