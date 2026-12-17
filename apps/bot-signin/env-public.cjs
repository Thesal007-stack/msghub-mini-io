// Public HTTPS URLs for Telegram Mini App config (no secrets).
// Prefer CLOUDFLARE_* from .env.local after cloudflared quick tunnels.

function stripFunctionsOrigin(raw) {
  return String(raw || "").replace(/\/+$/, "").replace(/\/functions\/v1$/i, "");
}

/** Collapse duplicate slashes in the path; leave https:// untouched. */
function normalizeHttpUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  const m = s.match(/^(https?:\/\/[^/]+)(.*)$/i);
  if (!m) return s;
  return m[1] + m[2].replace(/\/{2,}/g, "/");
}

function supabasePublicOrigin(env) {
  const mini = miniAppPublicOrigin(env);
  if (mini && isLoopbackUrl(mini)) {
    return localKongOrigin(env);
  }
  return stripFunctionsOrigin(
    env.CLOUDFLARE_SUPABASE_URL
    || env.MSGHUB_PUBLIC_FUNCTIONS_URL
    || env.VITE_SUPABASE_URL
    || env.SUPABASE_URL
    || "",
  );
}

function miniAppPublicOrigin(env) {
  return String(
    env.CLOUDFLARE_MINI_APP_URL
    || env.BOT_MINIAPP_URL
    || env.MINIAPP_URL
    || "",
  ).replace(/\/+$/, "");
}

function isLocalClientHost(host) {
  const h = String(host || "").toLowerCase().replace(/:\d+$/, "");
  return h === "localhost" || h === "127.0.0.1" || h === "::1" || h === "[::1]";
}

/** Desktop/local fake flow: loopback browser host or loopback BOT_MINIAPP_URL in env. */
function isLocalDevMiniApp(env, reqHost) {
  if (isLocalClientHost(reqHost)) return true;
  const mini = miniAppPublicOrigin(env);
  return Boolean(mini && isLoopbackUrl(mini));
}

function isLoopbackUrl(raw) {
  try {
    const h = new URL(String(raw || "").trim()).hostname.toLowerCase();
    return h === "localhost" || h === "127.0.0.1";
  } catch (e) {
    return false;
  }
}

/** Kong / public API origin for edge functions (local Docker or deployed MSGHUB_PUBLIC_FUNCTIONS_URL). */
function localKongOrigin(env) {
  const explicit = String(env.BOT_OIDC_KONG || env.BOT_MINIAPP_KONG_URL || "").trim();
  if (explicit && isLoopbackUrl(explicit)) return stripFunctionsOrigin(explicit);
  const publicFns = stripFunctionsOrigin(env.MSGHUB_PUBLIC_FUNCTIONS_URL || "");
  if (publicFns && !isLoopbackUrl(publicFns)) return publicFns;
  const vite = String(env.VITE_SUPABASE_URL || env.SUPABASE_URL || "").trim();
  if (vite && isLoopbackUrl(vite)) return stripFunctionsOrigin(vite);
  // No guess to 127.0.0.1:8000 — set MSGHUB_PUBLIC_FUNCTIONS_URL or BOT_OIDC_KONG for local Docker.
  return "";
}

function startUrl(env) {
  const forced = normalizeHttpUrl(env.BOT_MINIAPP_START_URL);
  if (forced) return forced;
  const origin = supabasePublicOrigin(env);
  return origin
    ? normalizeHttpUrl(origin + "/functions/v1/msghub-mini-app-start")
    : "";
}

/** Localhost dev uses loopback Kong only when no public API is configured in env. */
function startUrlForClient(env, reqHost) {
  const forced = normalizeHttpUrl(env.BOT_MINIAPP_START_URL);
  if (forced) return forced;
  const built = startUrl(env);
  if (isLocalDevMiniApp(env, reqHost) && (!built || isLoopbackUrl(built))) {
    const local = localKongOrigin(env);
    if (local) {
      return normalizeHttpUrl(local + "/functions/v1/msghub-mini-app-start");
    }
  }
  return built;
}

function authCallbackUrl(env) {
  const explicit = String(env.BOT_OIDC_REDIRECT_URI || "").trim();
  if (explicit) return explicit;
  const origin = supabasePublicOrigin(env);
  return origin ? origin + "/functions/v1/msghub-auth-callback" : "";
}

function redirectUriIsLocalhost(env) {
  const raw = String(env.BOT_OIDC_REDIRECT_URI || "").trim();
  if (!raw) return false;
  try {
    const host = new URL(raw).hostname.toLowerCase();
    return host === "localhost" || host === "127.0.0.1";
  } catch (e) {
    return false;
  }
}

/** Kong origin for msghub-auth-callback when Entra hits serve.cjs on localhost. */
function kongOriginForOidcCallback(env) {
  if (redirectUriIsLocalhost(env)) return localKongOrigin(env);
  const kong = String(env.BOT_OIDC_KONG || "").trim();
  if (kong && isLoopbackUrl(kong)) return stripFunctionsOrigin(kong);
  return supabasePublicOrigin(env);
}

/** Must match Entra redirect URI and serve.cjs proxy (registered spelling). */
const ENTRA_CALLBACK_PATH = "/auth/v1/sso/microsoft/entra-callback";

module.exports = {
  supabasePublicOrigin,
  miniAppPublicOrigin,
  kongOriginForOidcCallback,
  redirectUriIsLocalhost,
  isLocalClientHost,
  isLocalDevMiniApp,
  localKongOrigin,
  normalizeHttpUrl,
  startUrl,
  startUrlForClient,
  authCallbackUrl,
  ENTRA_CALLBACK_PATH,
};