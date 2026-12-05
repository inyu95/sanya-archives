/** ドラフトをスプレッドシート貼付用 TSV / JSON に書き出す */

function downloadText(fileName, content, mime) {
  const url = URL.createObjectURL(new Blob([content], { type: mime || "text/plain;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
}

function downloadBlob(fileName, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
}

function stamp() {
  const d = new Date();
  const p = function (n) { return String(n).padStart(2, "0"); };
  return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + "-" + p(d.getHours()) + p(d.getMinutes());
}

function escapeTsv(value) {
  return String(value == null ? "" : value).replace(/\t/g, " ").replace(/\r?\n/g, " ");
}

export function lifeDraftToTsvRow(draft) {
  const f = draft.fields || {};
  const coords = Number.isFinite(f.lat) && Number.isFinite(f.lon)
    ? f.lat.toFixed(6) + "," + f.lon.toFixed(6)
    : "";
  const roles = Array.isArray(f.role) ? f.role.join(",") : String(f.role || "");
  return [
    f.name || "",
    coords,
    f.imageFolder || (draft.imageName ? draft.imageName.replace(/\.[^.]+$/, "") : ""),
    f.text || "",
    f.pointcloud || "",
    f.url || "",
    f.urlLabel || "",
    f.openingYear || "",
    f.closingYear || "",
    f.category || "",
    roles
  ].map(escapeTsv).join("\t");
}

export function memoryDraftToTsvRow(draft) {
  const f = draft.fields || {};
  return [
    f.title || "",
    f.photoPath || draft.imageName || "",
    f.caption || "",
    f.year || "",
    f.provider || "",
    Number.isFinite(f.lon) ? f.lon.toFixed(6) : "",
    Number.isFinite(f.lat) ? f.lat.toFixed(6) : "",
    Number.isFinite(f.height) ? f.height.toFixed(1) : "",
    Number.isFinite(f.heading) ? f.heading.toFixed(1) : "",
    Number.isFinite(f.pitch) ? f.pitch.toFixed(1) : ""
  ].map(escapeTsv).join("\t");
}

export function exportDraftsBundle(drafts) {
  const life = drafts.filter(function (d) { return d.mode === "life"; });
  const memory = drafts.filter(function (d) { return d.mode === "memory"; });
  const tag = stamp();

  const lifeHeader = [
    "名称", "緯度,経度", "写真フォルダ", "説明", "3Dスキャン", "URL", "URL表示",
    "開業年", "閉業年", "カテゴリ", "生活行為"
  ].join("\t");
  const memoryHeader = [
    "写真タイトル", "写真パス", "説明", "撮影年代", "提供者",
    "経度", "緯度", "高さ", "heading", "pitch"
  ].join("\t");

  if (life.length) {
    const body = [lifeHeader].concat(life.map(lifeDraftToTsvRow)).join("\n");
    downloadText("sanya-life-drafts-" + tag + ".tsv", body, "text/tab-separated-values;charset=utf-8");
  }
  if (memory.length) {
    const body = [memoryHeader].concat(memory.map(memoryDraftToTsvRow)).join("\n");
    downloadText("sanya-memory-drafts-" + tag + ".tsv", body, "text/tab-separated-values;charset=utf-8");
  }

  const json = drafts.map(function (d) {
    return {
      id: d.id,
      mode: d.mode,
      fields: d.fields,
      imageName: d.imageName || "",
      updatedAt: d.updatedAt
    };
  });
  downloadText("sanya-drafts-" + tag + ".json", JSON.stringify(json, null, 2), "application/json");

  drafts.forEach(function (d, i) {
    if (!d.imageBlob) return;
    const name = d.imageName || ((d.mode === "memory" ? "memory" : "life") + "-" + (i + 1) + ".jpg");
    setTimeout(function () {
      downloadBlob(name, d.imageBlob);
    }, 200 * (i + 1));
  });

  return {
    life: life.length,
    memory: memory.length,
    images: drafts.filter(function (d) { return d.imageBlob; }).length
  };
}
