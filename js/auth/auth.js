import { getSupabase, isSupabaseConfigured } from "../data/supabase-client.js";
import { setStatus } from "../ui/status.js?v=2";
import { state } from "../state.js";

/** @type {{ user: object|null, isEditor: boolean, ready: boolean }} */
export const authState = {
  user: null,
  isEditor: false,
  ready: false
};

const listeners = new Set();

export function onAuthChange(fn) {
  listeners.add(fn);
  return function () { listeners.delete(fn); };
}

function emitAuthChange() {
  listeners.forEach(function (fn) {
    try { fn(authState); } catch (err) { console.warn(err); }
  });
}

async function refreshEditorFlag() {
  authState.isEditor = false;
  const sb = getSupabase();
  if (!sb || !authState.user) return;
  const email = authState.user.email;
  if (!email) return;
  const { data, error } = await sb
    .from("editors")
    .select("email")
    .eq("email", email)
    .maybeSingle();
  if (error) {
    // RLS で自分の行だけ見える想定。失敗時は JWT email 一致を is_editor RPC で確認
    const rpc = await sb.rpc("is_editor");
    authState.isEditor = !rpc.error && Boolean(rpc.data);
    return;
  }
  authState.isEditor = Boolean(data && data.email);
}

export function isLoggedInEditor() {
  return Boolean(authState.ready && authState.user && authState.isEditor);
}

export function getAuthUserId() {
  return authState.user && authState.user.id ? authState.user.id : null;
}

function syncAuthChrome() {
  const slot = document.getElementById("about-author-slot");
  const loginBtn = document.getElementById("auth-login-btn");
  const signedIn = document.getElementById("auth-signed-in");
  const logoutBtn = document.getElementById("auth-logout-btn");
  const label = document.getElementById("auth-user-label");
  const modal = document.getElementById("auth-modal");
  const configured = isSupabaseConfigured();

  if (slot) {
    if (configured) slot.removeAttribute("hidden");
    else slot.setAttribute("hidden", "");
  }
  if (loginBtn) {
    loginBtn.classList.toggle("hidden", !configured || Boolean(authState.user));
  }
  if (signedIn) {
    signedIn.classList.toggle("hidden", !configured || !authState.user);
  }
  if (logoutBtn) {
    logoutBtn.classList.toggle("hidden", !configured || !authState.user);
  }
  if (label) {
    if (authState.user) {
      label.textContent = (authState.isEditor ? "編集者 · " : "")
        + (authState.user.email || "");
      label.classList.remove("hidden");
    } else {
      label.textContent = "";
      label.classList.add("hidden");
    }
  }
  if (modal && authState.user) {
    modal.classList.add("hidden");
  }
  window.__SANYA_IS_EDITOR__ = Boolean(authState.isEditor);
  if (typeof window.__sanyaSyncCameraCapture === "function") {
    window.__sanyaSyncCameraCapture();
  }
}

async function applySession(session) {
  authState.user = session && session.user ? session.user : null;
  await refreshEditorFlag();
  authState.ready = true;
  state.authUser = authState.user;
  state.isEditor = authState.isEditor;
  syncAuthChrome();
  emitAuthChange();
}

export async function signInWithPassword(email, password) {
  const sb = getSupabase();
  if (!sb) throw new Error("Supabase が未設定です");
  const { data, error } = await sb.auth.signInWithPassword({
    email: String(email || "").trim(),
    password: String(password || "")
  });
  if (error) throw error;
  await applySession(data.session);
  if (!authState.isEditor) {
    setStatus("ログインしましたが、編集者リストに登録されていません。", "error");
  } else {
    setStatus("編集者としてログインしました", "ok");
  }
  return authState;
}

export async function signInWithMagicLink(email) {
  const sb = getSupabase();
  if (!sb) throw new Error("Supabase が未設定です");
  const { error } = await sb.auth.signInWithOtp({
    email: String(email || "").trim(),
    options: { emailRedirectTo: window.location.origin + window.location.pathname }
  });
  if (error) throw error;
  setStatus("ログイン用リンクをメール送信しました", "ok");
}

export async function signOut() {
  const sb = getSupabase();
  if (sb) await sb.auth.signOut();
  await applySession(null);
  setStatus("ログアウトしました", "ok");
}

function showAuthModal(show) {
  const modal = document.getElementById("auth-modal");
  if (!modal) return;
  modal.classList.toggle("hidden", !show);
  if (show) {
    const email = document.getElementById("auth-email");
    if (email) email.focus();
  }
}

export function setupAuth() {
  const configured = isSupabaseConfigured();
  syncAuthChrome();

  const loginBtn = document.getElementById("auth-login-btn");
  if (loginBtn) {
    loginBtn.addEventListener("click", function () {
      if (!configured) {
        setStatus("Supabase 設定（supabase-config.local.js）が必要です", "error");
        return;
      }
      showAuthModal(true);
    });
  }

  const logoutBtn = document.getElementById("auth-logout-btn");
  if (logoutBtn) {
    logoutBtn.addEventListener("click", function () {
      signOut().catch(function (err) {
        setStatus(err.message || String(err), "error");
      });
    });
  }

  const closeBtn = document.getElementById("auth-modal-close");
  if (closeBtn) {
    closeBtn.addEventListener("click", function () { showAuthModal(false); });
  }
  const backdrop = document.getElementById("auth-modal-backdrop");
  if (backdrop) {
    backdrop.addEventListener("click", function () { showAuthModal(false); });
  }

  const form = document.getElementById("auth-form");
  if (form) {
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      const email = document.getElementById("auth-email")?.value || "";
      const password = document.getElementById("auth-password")?.value || "";
      const mode = document.getElementById("auth-mode")?.value || "password";
      const run = mode === "magic"
        ? signInWithMagicLink(email)
        : signInWithPassword(email, password);
      run.then(function () {
        if (mode !== "magic") showAuthModal(false);
      }).catch(function (err) {
        setStatus(err.message || String(err), "error");
      });
    });
  }

  const modeSelect = document.getElementById("auth-mode");
  const passwordField = document.getElementById("auth-password-field");
  if (modeSelect && passwordField) {
    modeSelect.addEventListener("change", function () {
      passwordField.classList.toggle("hidden", modeSelect.value === "magic");
    });
  }

  if (!configured) {
    authState.ready = true;
    emitAuthChange();
    return Promise.resolve(authState);
  }

  const sb = getSupabase();
  if (!sb) {
    authState.ready = true;
    emitAuthChange();
    return Promise.resolve(authState);
  }

  sb.auth.onAuthStateChange(function (_event, session) {
    applySession(session).catch(function (err) {
      console.warn(err);
    });
  });

  return sb.auth.getSession().then(function (result) {
    return applySession(result.data.session);
  }).catch(function (err) {
    console.warn("認証セッション取得に失敗:", err);
    authState.ready = true;
    emitAuthChange();
    return authState;
  });
}
