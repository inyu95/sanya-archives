/** 編集ドラフト（メタ＋画像 Blob）を IndexedDB に保存する */

const DB_NAME = "sanya-archives-edit";
const DB_VERSION = 1;
const STORE = "drafts";

let dbPromise;

function openDb() {
  dbPromise ??= new Promise(function (resolve, reject) {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = function () {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: "id" });
        store.createIndex("mode", "mode");
      }
    };
    req.onsuccess = function () { resolve(req.result); };
    req.onerror = function () { reject(req.error); };
  });
  return dbPromise;
}

function tx(mode, fn) {
  return openDb().then(function (db) {
    return new Promise(function (resolve, reject) {
      const t = db.transaction(STORE, mode);
      const result = fn(t.objectStore(STORE));
      t.oncomplete = function () { resolve(result && "result" in result ? result.result : result); };
      t.onerror = function () { reject(t.error); };
      t.onabort = function () { reject(t.error); };
    });
  });
}

export function newDraftId(mode) {
  const prefix = mode === "memory" ? "draft-memory" : "draft-life";
  const uuid = (typeof crypto !== "undefined" && crypto.randomUUID)
    ? crypto.randomUUID()
    : String(Date.now()) + "-" + Math.random().toString(36).slice(2, 10);
  return prefix + "-" + uuid;
}

export function listDrafts() {
  return tx("readonly", function (s) { return s.getAll(); });
}

export function getDraft(id) {
  return tx("readonly", function (s) { return s.get(id); });
}

export function putDraft(draft) {
  return tx("readwrite", function (s) { s.put(draft); });
}

export function deleteDraft(id) {
  return tx("readwrite", function (s) { s.delete(id); });
}

export function clearAllDrafts() {
  return tx("readwrite", function (s) { s.clear(); });
}
