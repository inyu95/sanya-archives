/**
 * Supabase 接続設定。
 * 優先順: window.__SANYA_SUPABASE__（local ファイル） > 下記プレースホルダ
 *
 * 本番: index.html で supabase-config.local.js を読み込むか、
 * デプロイ前にこのオブジェクトへ URL / anonKey を埋め込む。
 */

const embedded = {
  url: "",
  anonKey: "",
  preferSupabase: true
};

export function getSupabaseConfig() {
  const fromWindow = typeof window !== "undefined" ? window.__SANYA_SUPABASE__ : null;
  const cfg = Object.assign({}, embedded, fromWindow || {});
  cfg.url = String(cfg.url || "").trim();
  cfg.anonKey = String(cfg.anonKey || "").trim();
  cfg.preferSupabase = cfg.preferSupabase !== false;
  cfg.enabled = Boolean(cfg.url && cfg.anonKey && !cfg.url.includes("YOUR_PROJECT"));
  return cfg;
}
