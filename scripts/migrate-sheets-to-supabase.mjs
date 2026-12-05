/**
 * Google スプレッドシート → Supabase 一括移行
 *
 * 使い方:
 *   set SUPABASE_URL=https://xxxx.supabase.co
 *   set SUPABASE_SERVICE_ROLE_KEY=eyJ...
 *   node scripts/migrate-sheets-to-supabase.mjs
 *
 * 任意:
 *   set SHEET_ID=...  （未指定時は constants と同じ ID）
 */

const SHEET_ID = process.env.SHEET_ID || "1aHy03FK6Yq1Lu37zzjlgoGtM622Ztrpmammcut22uuo";
const SUPABASE_URL = process.env.SUPABASE_URL || "";
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error("SUPABASE_URL と SUPABASE_SERVICE_ROLE_KEY を環境変数で指定してください。");
  process.exit(1);
}

function parseGviz(text) {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < 0) throw new Error("gviz JSON を解析できません");
  const json = JSON.parse(text.slice(start, end + 1));
  return (json.table && json.table.rows) || [];
}

function cellValue(cell) {
  if (!cell) return "";
  if (cell.v != null && cell.v !== "") return cell.v;
  if (cell.f != null && cell.f !== "") return String(cell.f).replace(/^'/, "");
  return "";
}

async function fetchSheet(sheetName) {
  const url = "https://docs.google.com/spreadsheets/d/" + SHEET_ID
    + "/gviz/tq?tqx=out:json&sheet=" + encodeURIComponent(sheetName);
  const res = await fetch(url);
  if (!res.ok) throw new Error("SHEET_HTTP_" + res.status + " " + sheetName);
  return parseGviz(await res.text());
}

const SHEETS_API_KEY = process.env.GOOGLE_SHEETS_API_KEY
  || "AIzaSyAj3HmCQbFFqq1G7L9OhLMW2yT8cTJckJc";

function sheetsApiColorToCss(color) {
  if (!color) return "";
  const r = Math.round((color.red ?? 1) * 255);
  const g = Math.round((color.green ?? 1) * 255);
  const b = Math.round((color.blue ?? 1) * 255);
  if (r >= 254 && g >= 254 && b >= 254) return "";
  return "rgb(" + r + ", " + g + ", " + b + ")";
}

function getCellBackgroundCss(valueCell) {
  if (!valueCell) return "";
  const bg = (valueCell.effectiveFormat && valueCell.effectiveFormat.backgroundColor)
    || (valueCell.userEnteredFormat && valueCell.userEnteredFormat.backgroundColor);
  return sheetsApiColorToCss(bg);
}

/** 生活行為の色は gviz ではなくセル背景色（Sheets API）から取る */
async function fetchRoleColorsFromSheetsApi() {
  const range = encodeURIComponent("生活行為リスト!A2:B100");
  const fields = encodeURIComponent(
    "sheets(data(rowData(values(formattedValue,effectiveFormat(backgroundColor),userEnteredFormat(backgroundColor)))))"
  );
  const url = "https://sheets.googleapis.com/v4/spreadsheets/" + SHEET_ID
    + "?ranges=" + range + "&fields=" + fields + "&key=" + encodeURIComponent(SHEETS_API_KEY);
  const res = await fetch(url);
  if (!res.ok) throw new Error("SHEETS_API_HTTP_" + res.status);
  const json = await res.json();
  const rowData = json && json.sheets && json.sheets[0]
    && json.sheets[0].data && json.sheets[0].data[0]
    ? json.sheets[0].data[0].rowData || []
    : [];
  const colors = {};
  for (const row of rowData) {
    const values = row.values || [];
    if (values.length < 1) continue;
    const name = String(values[0] && values[0].formattedValue || "").trim();
    if (!name || name.indexOf("一覧") !== -1) continue;
    let color = "";
    for (let i = 1; i < values.length; i++) {
      color = getCellBackgroundCss(values[i]);
      if (color) break;
    }
    if (color) colors[name] = color;
  }
  return colors;
}

function parseLatLon(text) {
  const m = String(text || "").match(/(-?\d+(?:\.\d+)?)\s*[,，]\s*(-?\d+(?:\.\d+)?)/);
  if (!m) return null;
  const a = parseFloat(m[1]);
  const b = parseFloat(m[2]);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  // 日本向けヒューリスティック
  if (a >= 20 && a <= 46 && b >= 122 && b <= 154) return { lat: a, lon: b };
  if (b >= 20 && b <= 46 && a >= 122 && a <= 154) return { lon: a, lat: b };
  return { lat: a, lon: b };
}

function parseCommaList(text) {
  return String(text || "")
    .split(/[,，、]/)
    .map(function (s) { return s.trim(); })
    .filter(Boolean);
}

function parsePointCloud(text) {
  return String(text || "")
    .split(/[\s,，、]+/)
    .map(function (s) { return parseInt(s, 10); })
    .filter(function (n) { return Number.isFinite(n); });
}

function isHeader(row, nameIdx) {
  const name = String(cellValue(row.c && row.c[nameIdx])).toLowerCase();
  return name === "name" || name === "名称" || name === "title" || name === "タイトル" || name === "写真タイトル";
}

async function supabaseInsert(table, rows, onConflict) {
  if (!rows.length) return { count: 0 };
  const payload = rows.map(function (r) {
    const copy = Object.assign({}, r);
    delete copy.id;
    return copy;
  });
  let url = SUPABASE_URL.replace(/\/$/, "") + "/rest/v1/" + table;
  if (onConflict) url += "?on_conflict=" + encodeURIComponent(onConflict);
  const prefer = onConflict
    ? "resolution=merge-duplicates,return=minimal"
    : "return=minimal";
  const res = await fetch(url, {
    method: "POST",
    headers: {
      apikey: SUPABASE_SERVICE_ROLE_KEY,
      Authorization: "Bearer " + SUPABASE_SERVICE_ROLE_KEY,
      "Content-Type": "application/json",
      Prefer: prefer
    },
    body: JSON.stringify(payload)
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(table + " write failed: " + res.status + " " + text);
  }
  return { count: payload.length };
}

async function migrateLife() {
  const rows = await fetchSheet("マッピング");
  const life = [];
  for (const row of rows) {
    const c = row.c || [];
    if (isHeader(row, 0)) continue;
    const name = String(cellValue(c[0]) || "").trim();
    const coords = parseLatLon(cellValue(c[1]));
    if (!coords) continue;
    life.push({
      name: name || "ピン",
      lat: coords.lat,
      lon: coords.lon,
      image_folder: String(cellValue(c[2]) || "").trim(),
      text: String(cellValue(c[3]) || ""),
      pointcloud: parsePointCloud(cellValue(c[4])),
      url: String(cellValue(c[5]) || "").trim(),
      url_label: String(cellValue(c[6]) || "").trim(),
      opening_year: String(cellValue(c[7]) || "").trim(),
      closing_year: String(cellValue(c[8]) || "").trim(),
      category: String(cellValue(c[9]) || "").trim(),
      roles: parseCommaList(cellValue(c[10])),
      photo_urls: []
    });
  }
  const result = await supabaseInsert("life_pins", life);
  console.log("life_pins:", result.count, "件");
}

async function migrateMemory() {
  const rows = await fetchSheet("過去写真");
  const memory = [];
  for (const row of rows) {
    const c = row.c || [];
    if (isHeader(row, 0)) continue;
    const title = String(cellValue(c[0]) || "").trim();
    const photoPath = String(cellValue(c[1]) || "").trim();
    const lon = parseFloat(cellValue(c[5]));
    const lat = parseFloat(cellValue(c[6]));
    if (!photoPath || !Number.isFinite(lon) || !Number.isFinite(lat)) continue;
    memory.push({
      title: title || "記憶写真",
      photo_path: photoPath,
      photo_url: "",
      caption: String(cellValue(c[2]) || "").trim(),
      year: String(cellValue(c[3]) || "").trim(),
      provider: String(cellValue(c[4]) || "").trim(),
      lon: lon,
      lat: lat,
      height: Number.isFinite(parseFloat(cellValue(c[7]))) ? parseFloat(cellValue(c[7])) : 120,
      heading: Number.isFinite(parseFloat(cellValue(c[8]))) ? parseFloat(cellValue(c[8])) : 0,
      pitch: Number.isFinite(parseFloat(cellValue(c[9]))) ? parseFloat(cellValue(c[9])) : -40
    });
  }
  const result = await supabaseInsert("memory_pins", memory);
  console.log("memory_pins:", result.count, "件");
}

async function migrateLists() {
  try {
    const catRows = await fetchSheet("カテゴリリスト");
    const categories = [];
    let order = 0;
    for (const row of catRows) {
      const name = String(cellValue(row.c && row.c[0]) || "").trim();
      if (!name || name === "カテゴリ" || name.toLowerCase() === "category") continue;
      categories.push({ name: name, sort_order: order++ });
    }
    if (categories.length) {
      await supabaseInsert("categories", categories, "name");
      console.log("categories:", categories.length, "件");
    }
  } catch (err) {
    console.warn("カテゴリ移行スキップ:", err.message);
  }

  try {
    const roleRows = await fetchSheet("生活行為リスト");
    let bgColors = {};
    try {
      bgColors = await fetchRoleColorsFromSheetsApi();
    } catch (err) {
      console.warn("生活行為のセル背景色取得に失敗（テキスト色のみ）:", err.message);
    }
    const roles = [];
    let order = 0;
    for (const row of roleRows) {
      const name = String(cellValue(row.c && row.c[0]) || "").trim();
      if (!name || name === "生活行為" || name.toLowerCase() === "role") continue;
      if (name.indexOf("一覧") !== -1) continue;
      const textColor = String(cellValue(row.c && row.c[1]) || "").trim();
      const color = bgColors[name] || textColor || "";
      roles.push({ name: name, color: color, sort_order: order++ });
    }
    if (roles.length) {
      await supabaseInsert("roles", roles, "name");
      console.log("roles:", roles.length, "件", "(色付き:", roles.filter(function (r) { return r.color; }).length, ")");
    }
  } catch (err) {
    console.warn("生活行為移行スキップ:", err.message);
  }
}

async function main() {
  console.log("Sheet:", SHEET_ID);
  console.log("Supabase:", SUPABASE_URL);
  await migrateLife();
  await migrateMemory();
  await migrateLists();
  console.log("完了。Auth でユーザーを作成し、editors テーブルに email を追加してください。");
}

main().catch(function (err) {
  console.error(err);
  process.exit(1);
});
