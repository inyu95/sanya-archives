import { getSupabaseConfig } from "../config/supabase-config.js";

let client = null;
let initError = null;

export function isSupabaseConfigured() {
  return getSupabaseConfig().enabled;
}

export function getSupabase() {
  if (client) return client;
  const cfg = getSupabaseConfig();
  if (!cfg.enabled) {
    initError = new Error("Supabase が未設定です（js/config/supabase-config.local.js）");
    return null;
  }
  if (typeof window === "undefined" || !window.supabase || !window.supabase.createClient) {
    initError = new Error("Supabase JS SDK が読み込まれていません");
    return null;
  }
  client = window.supabase.createClient(cfg.url, cfg.anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true
    }
  });
  return client;
}

export function getSupabaseInitError() {
  return initError;
}

export function preferSupabaseData() {
  const cfg = getSupabaseConfig();
  return cfg.enabled && cfg.preferSupabase;
}
