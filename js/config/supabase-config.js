/**
 * Supabase 接続設定。
 * 優先順: window.__SANYA_SUPABASE__（local 上書き） > 下記（本番用）
 *
 * anon key は公開前提（RLS で保護）。ローカル差分は supabase-config.local.js。
 */

const embedded = {
  url: "https://chvonlcwwbyefeaxfsgz.supabase.co",
  anonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNodm9ubGN3d2J5ZWZlYXhmc2d6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY0NjY1NjQsImV4cCI6MjExMjA0MjU2NH0.rUHfFHDNcDIewesA_xTjospFYDzkYS398m59I7CGc7Q",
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
