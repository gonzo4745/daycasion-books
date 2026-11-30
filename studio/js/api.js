// ScrapCasion Studio: the DayCasion account session (shared with books.daycasion.com: same storage key), server
// functions (dc_scrap_*), private photo links (signed with the member's own sign-in) and uploads. No secrets here:
// only the public project URL and publishable key; access is decided by sign-in, the server functions and storage rules.
const CFG = window.DC_BOOKS_CONFIG;
export const API = CFG.supabaseUrl;
const KEEP = 'dc-books-session';
let session = null, refreshing = null;
const listeners = new Set();
export const onSignOut = (f) => listeners.add(f);

export async function call(url, { method = 'GET', headers = {}, body, token, raw } = {}) {
  const h = { apikey: CFG.publishableKey, ...headers };
  if (body !== undefined && !raw) h['Content-Type'] = 'application/json';
  if (token) h.Authorization = 'Bearer ' + token;
  let res;
  try {
    res = await fetch(url, { method, headers: h, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
      body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
  } catch (e) { return { ok: false, status: 0, data: null, offline: true }; }
  const text = await res.text();
  let data = null; try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
  return { ok: res.ok, status: res.status, data };
}

function store() {
  try { localStorage.removeItem(KEEP); sessionStorage.removeItem(KEEP); } catch (e) { /* storage off */ }
  if (!session) return;
  const { keep, ...s } = session;
  try { (keep ? localStorage : sessionStorage).setItem(KEEP, JSON.stringify(s)); } catch (e) { /* private mode */ }
}
export function loadSession() {
  for (const st of [localStorage, sessionStorage]) {
    try { const s = JSON.parse(st.getItem(KEEP) || 'null'); if (s && s.refresh_token) { session = { ...s, keep: st === localStorage }; return session; } } catch (e) { /* off */ }
  }
  return null;
}
function keepSession(d, keep) {
  session = { access_token: d.access_token, refresh_token: d.refresh_token, keep: keep ?? (session ? session.keep : true),
    expires_at: Number(d.expires_at) || Math.floor(Date.now() / 1000) + (Number(d.expires_in) || 3600), email: (d.user && d.user.email) || (session && session.email) || '',
    uid: (d.user && d.user.id) || (session && session.uid) || '' };
  store();
}
export const currentEmail = () => session?.email || '';
export async function signIn(email, password, keep) {
  const r = await call(`${API}/auth/v1/token?grant_type=password`, { method: 'POST', body: { email, password } });
  if (r.ok && r.data?.access_token) { keepSession(r.data, keep); return { ok: true }; }
  return { ok: false, message: r.offline ? 'The connection was interrupted. Please try again.'
    : r.status === 400 ? 'That email and password don’t match a DayCasion account.' : 'Signing in didn’t work. Please try again.' };
}
// ---- Studio accounts (ScrapCasion Gatherings): the same Supabase Auth account as the DayCasion app, with the same
// password rules (checked here for clear messages; enforced by Supabase Auth) and the same 18+ confirmation.
export const AGE_STATEMENT = 'adult-2026-10-24';
export const TERMS_STATEMENT = 'studio-2026-11-28';
/** The DayCasion password rules: at least 12 characters with a lower-case and an upper-case letter, a number and a symbol. */
export function passwordProblem(pw) {
  if (pw.length < 12) return 'Use at least 12 characters.';
  if (!/[a-z]/.test(pw) || !/[A-Z]/.test(pw)) return 'Use both lower-case and upper-case letters.';
  if (!/[0-9]/.test(pw)) return 'Include at least one number.';
  if (!/[!-\/:-@\[-`{-~]/.test(pw)) return 'Include at least one symbol, such as ! or #.';
  return null;
}
export const NEUTRAL_SIGNUP = 'We couldn’t create an account with these details. If you already have a DayCasion account, sign in or reset your password.';
const authMessage = (r, fallback) => {
  if (r.offline || r.status >= 500) return 'The connection was interrupted. Please try again.';
  const d = r.data || {}, code = d.error_code || d.code || '', msg = String(d.msg || d.message || d.error_description || '');
  // never reveals whether an account exists for this email (the same words as any other refusal of these details)
  if (code === 'user_already_exists' || code === 'email_exists' || /already registered|already exists/i.test(msg)) return NEUTRAL_SIGNUP;
  if (code === 'weak_password' || /password/i.test(msg) && /weak|pwned|leaked|known/i.test(msg)) return 'Choose a different password: this one is too easy to guess or has appeared in a data breach.';
  if (/18 years/.test(msg)) return 'Please confirm that you are 18 years of age or older to create a DayCasion account.';
  if (r.status === 429 || code === 'over_request_rate_limit' || code === 'over_email_send_rate_limit') return 'Too many attempts. Please wait a few minutes and try again.';
  if (code === 'email_address_invalid' || /invalid.*email|email.*invalid/i.test(msg)) return 'Please enter a valid email address.';
  return fallback;
};
/** A new DayCasion account from the Studio (Join a Gathering). The 18+ confirmation and the Terms/Privacy acceptance go
 *  in the sign-up data (the server refuses a sign-up without the 18+ confirmation and records both). */
export async function signUp({ email, password, name, keep }) {
  const r = await call(`${API}/auth/v1/signup`, { method: 'POST', body: { email, password, data: {
    age_confirmed: true, age_confirmation_version: AGE_STATEMENT, terms_accepted: true, terms_version: TERMS_STATEMENT, display_name: name } } });
  if (r.ok && r.data?.access_token) {
    keepSession(r.data, keep); // the name is put on the new profile by the server (sign-up data)
    return { ok: true };
  }
  if (r.ok && (r.data?.id || r.data?.user)) return { ok: true, confirm: true }; // the account needs its email confirmed first
  return { ok: false, message: authMessage(r, 'Your account couldn’t be created. Please try again.') };
}
/** Forgot password: always answered the same way (never reveals whether an account exists). */
export async function requestReset(email, redirectTo) {
  const r = await call(`${API}/auth/v1/recover?redirect_to=${encodeURIComponent(redirectTo)}`, { method: 'POST', body: { email } });
  if (r.offline || r.status >= 500) return { ok: false, message: 'The connection was interrupted. Please try again.' };
  if (r.status === 429) return { ok: false, message: 'Too many attempts. Please wait a few minutes and try again.' };
  return { ok: true };
}
/** The reset link's one-time session (in the address after #), kept for this tab only until the password is changed. */
export function recoverySession(hash) {
  const q = new URLSearchParams(String(hash || '').replace(/^#/, ''));
  if (q.get('type') !== 'recovery' || !q.get('access_token') || !q.get('refresh_token')) return false;
  keepSession({ access_token: q.get('access_token'), refresh_token: q.get('refresh_token'), expires_in: q.get('expires_in'), expires_at: q.get('expires_at') }, false);
  return true;
}
export async function updatePassword(password) {
  const r = await authed('/auth/v1/user', { method: 'PUT', body: { password } });
  if (r.ok) { if (r.data?.email) { session.email = r.data.email; store(); } return { ok: true }; }
  const d = r.data || {};
  if (d.error_code === 'same_password' || /different from the old/i.test(String(d.msg || ''))) return { ok: false, message: 'Choose a password you haven’t used for this account.' };
  return { ok: false, message: authMessage(r, 'Your password couldn’t be changed. Please try again.') };
}
/** A server function anyone may call before signing in (the Gathering code check). */
export async function publicRpc(fn, args = {}) {
  const r = await call(`${API}/rest/v1/rpc/${fn}`, { method: 'POST', body: args });
  if (!r.ok) throw new ApiError(r);
  return r.data;
}
/** Signs out: the session, the private photo links and this account's remembered details on this computer (the
 *  shipping address). Unsaved editor changes are handled before this (app.js asks first). */
export function signOut(message) {
  if (session) call(`${API}/auth/v1/logout`, { method: 'POST', token: session.access_token });
  session = null; store();
  links.clear(); byUrl.clear();
  try { localStorage.removeItem('dc-studio-ship-to'); sessionStorage.removeItem('dc-studio-ship-to'); } catch (e) { /* storage off */ }
  for (const f of listeners) f(message);
}
function refresh() {
  if (!session) return Promise.resolve(false);
  refreshing ||= call(`${API}/auth/v1/token?grant_type=refresh_token`, { method: 'POST', body: { refresh_token: session.refresh_token } })
    .then((r) => { refreshing = null; if (r.ok && r.data?.access_token) { keepSession(r.data); return true; } return r.offline ? null : false; });
  return refreshing;
}
export async function authed(path, opts = {}) {
  if (!session) throw new Error('signed-out');
  if (session.expires_at - Date.now() / 1000 < 90) await refresh();
  let r = await call(API + path, { ...opts, token: session.access_token });
  if (r.status === 401 && (await refresh())) r = await call(API + path, { ...opts, token: session.access_token });
  if (r.status === 401) { signOut('Please sign in again.'); throw new Error('signed-out'); }
  return r;
}
export class ApiError extends Error { constructor(r, fallback) { super(errorText(r, fallback)); this.status = r.status; this.offline = !!r.offline; this.data = r.data; } }
export const errorText = (r, fallback = 'Something went wrong. Please try again.') =>
  (!r || r.offline || r.status >= 500 ? 'The connection was interrupted. Please try again.' : (r.data && (r.data.message || r.data.msg)) || fallback);
/** A server function; throws ApiError (with .status, e.g. 409) on failure. */
export async function rpc(fn, args = {}) {
  const r = await authed(`/rest/v1/rpc/${fn}`, { method: 'POST', body: args });
  if (!r.ok) throw new ApiError(r);
  return r.data;
}

// Private photo links (memory photos, scrapbook uploads, proof pages): signed in batches and cached. A link works for
// an hour (TTL); it is signed again before it runs out (when less than 10 minutes are left: MARGIN), images on the
// page whose links are about to run out are given fresh ones, and an image that fails to load (an expired or
// refused link) is signed again once and retried. window.__scSignTtl (seconds) shortens the TTL for tests.
const links = new Map(), byUrl = new Map();
const ttlOf = (seconds) => Number(window.__scSignTtl) || seconds;
const marginMs = (ttlS) => Math.min(600, ttlS * 0.2) * 1000;
const isFresh = (c, now = Date.now()) => !!c && c.exp - now > c.margin;
export async function signed(bucket, paths, seconds = 3600, { force = false } = {}) {
  const ttl = ttlOf(seconds), now = Date.now();
  const want = [...new Set(paths.filter(Boolean))].filter((p) => force || !isFresh(links.get(`${bucket}/${p}`), now));
  for (let i = 0; i < want.length; i += 200) {
    const r = await authed(`/storage/v1/object/sign/${bucket}`, { method: 'POST', body: { expiresIn: ttl, paths: want.slice(i, i + 200) } });
    if (r.ok && Array.isArray(r.data)) for (const x of r.data) if (x.signedURL) {
      const url = `${API}/storage/v1${x.signedURL.startsWith('/') ? '' : '/'}${x.signedURL}`;
      links.set(`${bucket}/${x.path}`, { url, exp: now + ttl * 1000, margin: marginMs(ttl) });
      byUrl.set(url, { bucket, path: x.path });
    }
  }
  const out = {}; for (const p of paths) { const c = links.get(`${bucket}/${p}`); if (c) out[p] = c.url; }
  return out;
}
/** The current link of a photo (null until it has been signed). It may be close to running out: see freshLink. */
export const linkOf = (bucket, path) => links.get(`${bucket}/${path}`)?.url || null;
/** True when the photo's link has more than the safety margin left. */
export const freshLink = (bucket, path) => isFresh(links.get(`${bucket}/${path}`));
/** Signs one photo again (its link failed); resolves with the new link or null. */
export async function refreshLink(bucket, path) {
  const u = await signed(bucket, [path], 3600, { force: true }).catch(() => ({}));
  return u[path] || null;
}
// where a link points (for images whose links failed or are about to run out)
function keyOfUrl(src) {
  if (byUrl.has(src)) return byUrl.get(src);
  const m = /\/storage\/v1\/object\/sign\/([^/?]+)\/([^?]+)/.exec(src || '');
  if (!m || !src.startsWith(API)) return null;
  try { return { bucket: decodeURIComponent(m[1]), path: m[2].split('/').map(decodeURIComponent).join('/') }; } catch (e) { return null; }
}
// an image that couldn't load: sign its photo again once and retry (the editor, library, previews and thumbnails)
document.addEventListener('error', async (e) => {
  const img = e.target;
  if (!(img instanceof HTMLImageElement) || !session) return;
  const k = keyOfUrl(img.currentSrc || img.src); if (!k) return;
  const id = `${k.bucket}/${k.path}`;
  if (img.dataset.scRetried === id) return; // once per photo and image
  img.dataset.scRetried = id;
  const url = await refreshLink(k.bucket, k.path);
  if (url && url !== img.getAttribute('src')) img.src = url;
}, true);
// images on the page whose links are about to run out get fresh links (batched per storage folder)
async function refreshVisible() {
  if (!session) return;
  const stale = new Map(); // bucket -> path -> images
  for (const img of document.images) {
    const k = keyOfUrl(img.getAttribute('src') || ''); if (!k || isFresh(links.get(`${k.bucket}/${k.path}`))) continue;
    let b = stale.get(k.bucket); if (!b) stale.set(k.bucket, (b = new Map()));
    let list = b.get(k.path); if (!list) b.set(k.path, (list = []));
    list.push(img);
  }
  for (const [bucket, m] of stale) {
    const u = await signed(bucket, [...m.keys()]).catch(() => ({}));
    for (const [path, imgs] of m) if (u[path]) for (const img of imgs) if (img.getAttribute('src') !== u[path]) { delete img.dataset.scRetried; img.src = u[path]; }
  }
}
(function tick() {
  const ttl = ttlOf(3600);
  refreshVisible().catch(() => {}).finally(() => setTimeout(tick, Math.max(1000, Math.min(30000, marginMs(ttl) / 2))));
})();

/** Upload a file the server has registered (dc_scrap_upload_begin). */
export async function upload(bucket, path, blob, contentType) {
  const r = await authed(`/storage/v1/object/${bucket}/${path.split('/').map(encodeURIComponent).join('/')}`, { method: 'POST', raw: true, body: blob,
    headers: { 'Content-Type': contentType, 'x-upsert': 'false', 'cache-control': '3600' } });
  if (!r.ok) throw new ApiError(r, 'The photo couldn’t be uploaded. Please try again.');
}
export async function removeFiles(bucket, paths) {
  await authed(`/storage/v1/object/${bucket}`, { method: 'DELETE', body: { prefixes: paths } });
}
