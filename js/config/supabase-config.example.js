// このファイルを supabase-config.local.js にコピーして値を埋めてください。
// supabase-config.local.js は gitignore されます。

window.__SANYA_SUPABASE__ = {
  url: "https://YOUR_PROJECT.supabase.co",
  anonKey: "YOUR_SUPABASE_ANON_KEY",
  /** true のとき Supabase を優先。未設定・失敗時はスプレッドシートへフォールバック */
  preferSupabase: true
};
