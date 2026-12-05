// ScrapCasion Studio: Add photos (#/upload), for phones AND computers (the editor itself needs a computer). Photos are
// added to the account's Studio photo library, or, for a Gathering member, to that Gathering scrapbook's photos: through
// the scrapbook when it exists (p_project_id), else through the Gathering itself (p_gathering: an open, active member
// can add photos from a phone before the scrapbook is started on a computer; they wait in its photo library). Either
// way the Gathering's allowance and cleanup apply.
// Each ORIGINAL is uploaded unchanged (printing uses it): the file is checked first (type from its first bytes, then its
// MIME type and name: iOS may report HEIC as image/heic or with no type; size up to the 30 MB limit), its SHA-256 is
// computed in the browser and given to dc_scrap_upload_begin, so a retry or a photo chosen again never makes a second
// copy (a finished one is "already in your library"; a started one is resumed). Then XMLHttpRequest uploads it to
// storage (per-file progress), and dc_scrap_upload_complete finishes it: JPEG/PNG/WebP the browser could measure are
// ready at once (with a thumbnail made here, as in the editor's library); HEIC/HEIF/AVIF and photos the browser couldn't
// read are prepared on the server (display copy + thumbnail: 'processing', checked with dc_scrap_upload_status until
// ready or failed). Two uploads at a time; connection problems are retried automatically (3 times, with backoff) and
// uploads waiting for the connection continue by themselves when it's back ('online'). Leaving the page while photos
// are still uploading is warned about (beforeunload; in the Studio, a dialog).
import { h, btn, icon, toast, confirmDialog } from './ui.js?v=164c9164fd';
import { API, rpc, loadSession, onSignOut, currentEmail, upload as storageUpload, signed, ApiError } from './api.js?v=164c9164fd';
import { formatBlock, isGifting, isGift } from './formats.js?v=164c9164fd';
import { allowanceInfo, standaloneOn } from './standalone.js?v=164c9164fd';

const CFG = window.DC_BOOKS_CONFIG;
/** What the Studio accepts (the original is kept in this format). */
export const UPLOAD_TYPES = { 'image/jpeg': 'JPEG', 'image/png': 'PNG', 'image/webp': 'WebP', 'image/heic': 'HEIC', 'image/heif': 'HEIF', 'image/avif': 'AVIF' };
/** The file picker's filter (iOS: image/* opens the photo library; the extensions let desktop pickers show HEIC/AVIF). */
export const ACCEPT = 'image/*,.heic,.heif,.avif';
/** Formats the browser doesn't measure here: the server prepares the display copy and thumbnail. */
const SERVER_PREPARES = new Set(['image/heic', 'image/heif', 'image/avif']);
export const TYPES_TEXT = 'JPEG, PNG, WebP, HEIC, HEIF or AVIF';
const DEFAULT_MAX = 31457280;
const T = () => ({ backoff: [2000, 5000, 10000], pollFast: 2000, pollSlow: 5000, slowAfter: 60000, ...(window.__scUploadTiming || {}) });
const log = (e) => { if (Array.isArray(window.__scUpLog)) window.__scUpLog.push({ t: Date.now(), ...e }); };

export const fmtBytes = (b) => (!b ? '0 MB' : b >= 1073741824 ? `${(b / 1073741824).toFixed(1).replace(/\.0$/, '')} GB` : b >= 1048576 ? `${(b / 1048576).toFixed(1).replace(/\.0$/, '')} MB`
  : `${Math.max(1, Math.round(b / 1024))} KB`);

// ---- checking a file -------------------------------------------------------------------------------------------------
const EXT = { jpg: 'image/jpeg', jpeg: 'image/jpeg', jpe: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif', hif: 'image/heif', avif: 'image/avif' };
const OTHER = { gif: 'a GIF', pdf: 'a PDF document', mov: 'a video', mp4: 'a video', m4v: 'a video', dng: 'a RAW photo', tif: 'a TIFF file', tiff: 'a TIFF file', bmp: 'a BMP file', svg: 'a drawing (SVG)', psd: 'a Photoshop file' };
const extOf = (name) => (/\.([a-z0-9]+)$/i.exec(name || '') || [])[1]?.toLowerCase() || '';
/** The photo's format from its first bytes (authoritative), else its MIME type or name; { mime } or { other: 'a GIF' }. */
export async function fileType(file) {
  let b = new Uint8Array(0);
  try { b = new Uint8Array(await file.slice(0, 32).arrayBuffer()); } catch (e) { /* unreadable: decided below */ }
  const s = (i, n) => String.fromCharCode(...b.slice(i, i + n));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: 'image/jpeg' };
  if (s(0, 8) === '\x89PNG\r\n\x1a\n') return { mime: 'image/png' };
  if (s(0, 4) === 'RIFF' && s(8, 4) === 'WEBP') return { mime: 'image/webp' };
  if (s(4, 4) === 'ftyp') {
    const brands = [s(8, 4), ...Array.from({ length: 5 }, (_, i) => s(16 + i * 4, 4))];
    if (brands.some((x) => x === 'avif' || x === 'avis')) return { mime: 'image/avif' };
    if (brands.some((x) => ['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis'].includes(x))) return { mime: 'image/heic' };
    if (brands.some((x) => ['mif1', 'msf1'].includes(x))) return { mime: file.type === 'image/avif' || extOf(file.name) === 'avif' ? 'image/avif' : 'image/heif' };
    if (brands.some((x) => /^(qt  |isom|mp4|M4V|3gp)/.test(x))) return { other: 'a video' };
  }
  if (s(0, 4) === 'GIF8') return { other: 'a GIF' };
  if (s(0, 4) === '%PDF') return { other: 'a PDF document' };
  if (b.length >= 12) { // readable but not a known photo: say what the name or type says it is
    const e = extOf(file.name);
    return { other: OTHER[e] || (/^video\//.test(file.type) ? 'a video' : 'not a photo ScrapCasion can use') };
  }
  const t = (file.type || '').toLowerCase();
  if (UPLOAD_TYPES[t]) return { mime: t };
  if (EXT[extOf(file.name)]) return { mime: EXT[extOf(file.name)] };
  return { other: OTHER[extOf(file.name)] || 'not a photo ScrapCasion can use' };
}
/** The SHA-256 of the exact bytes uploaded (hex). One file at a time (see hashLock): never two large files in memory. */
let hashLock = Promise.resolve();
export function sha256Hex(file) {
  const run = hashLock.then(async () => {
    const d = new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()));
    return Array.from(d, (x) => x.toString(16).padStart(2, '0')).join('');
  });
  hashLock = run.catch(() => {});
  return run;
}
/** An <img> of the file (EXIF orientation applied by the browser); null when this browser can't show the format. */
export function decodeImage(url) {
  return new Promise((ok) => {
    const img = new Image(); img.decoding = 'async';
    img.onload = () => ok(img.naturalWidth ? img : null); img.onerror = () => ok(null); img.src = url;
  });
}
/** The upright size and a 480 px JPEG thumbnail, made here (as the editor's library does); null if it can't be made. */
async function thumbOf(img) {
  try {
    const w = img.naturalWidth, hh = img.naturalHeight, k = Math.min(1, 480 / Math.max(w, hh));
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(hh * k));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.82));
    return blob ? { w, h: hh, blob } : null;
  } catch (e) { return null; }
}

// ---- sending one photo -------------------------------------------------------------------------------------------
class UploadError extends Error {
  constructor(message, { network = false, offline = false, aborted = false, final = false } = {}) { super(message); Object.assign(this, { network, offline, aborted, final }); }
}
const LOST = 'The connection was lost. Check your connection and try again.';
const fromApi = (e) => (e instanceof UploadError ? e : e?.message === 'signed-out' ? new UploadError('Please sign in again.', { final: true })
  : e instanceof ApiError && (e.offline || e.status >= 500) ? new UploadError(LOST, { network: true }) : new UploadError(e?.message || 'Something went wrong. Please try again.'));
/** The original to storage with progress (XMLHttpRequest: fetch has no upload progress). */
function xhrUpload(path, file, mime, { onProgress, keep }) {
  return new Promise((ok, no) => {
    const s = loadSession();
    if (!s) { no(new UploadError('Please sign in again.', { final: true })); return; }
    const x = new XMLHttpRequest();
    x.open('POST', `${API}/storage/v1/object/scrapcasion/${path.split('/').map(encodeURIComponent).join('/')}`);
    x.setRequestHeader('apikey', CFG.publishableKey); x.setRequestHeader('Authorization', `Bearer ${s.access_token}`);
    x.setRequestHeader('Content-Type', mime); x.setRequestHeader('x-upsert', 'false'); x.setRequestHeader('cache-control', '3600');
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
    x.onload = () => {
      if (x.status >= 200 && x.status < 300) { onProgress(1); ok(); return; }
      let d = {}; try { d = JSON.parse(x.responseText || '{}'); } catch (e) { /* not JSON */ }
      const code = String(d.statusCode || x.status), msg = String(d.message || d.error || '');
      if (code === '409' || /duplicate|already exists/i.test(msg)) { ok('exists'); return; } // an earlier attempt arrived
      if (x.status >= 500 || x.status === 0) { no(new UploadError(LOST, { network: true })); return; }
      if (code === '413' || /too large|maximum allowed size/i.test(msg)) { no(new UploadError('This photo is too large to upload.', { final: true })); return; }
      if (code === '415' || /mime type|invalid_mime/i.test(msg)) { no(new UploadError(`This kind of photo can’t be uploaded. Use a ${TYPES_TEXT} photo.`, { final: true })); return; }
      if (x.status === 401 || /jwt|token/i.test(msg)) { no(new UploadError(LOST, { network: true })); return; } // signed in again on the retry
      no(new UploadError('The photo couldn’t be uploaded. Please try again.'));
    };
    x.onerror = () => no(new UploadError(LOST, { network: true, offline: !navigator.onLine }));
    x.ontimeout = x.onerror;
    x.onabort = () => no(new UploadError(LOST, { network: true, aborted: true, offline: !navigator.onLine }));
    keep(x);
    x.send(file);
  });
}
const NOT_YET = 'Start your Gathering scrapbook on a computer first (go to DayCasion.com and choose ScrapCasion Studio), then add photos for it here.';
/**
 * Uploads one checked photo. item: { file, mime, sha, projectId, gathering (a Gathering whose scrapbook isn't started:
 * used when there's no projectId), img (decoded <img> or null) }. Calls onStage('uploading'
 * | 'finishing'), onProgress(0..1) and keep(xhr) (so it can be aborted). Resolves with { id, status: 'ready' |
 * 'processing', duplicate, thumb, path }; rejects with UploadError (.network: may be retried).
 */
export async function sendPhoto(item, { onStage = () => {}, onProgress = () => {}, keep = () => {} } = {}) {
  let b;
  const args = { p_mime: item.mime, p_bytes: item.file.size, p_file_name: item.file.name || null, ...(item.projectId ? { p_project_id: item.projectId } : {}) };
  const byGathering = !item.projectId && item.gathering ? { p_gathering: item.gathering } : {};
  try {
    b = await rpc('dc_scrap_upload_begin', { ...args, p_sha256: item.sha, ...byGathering });
  } catch (e) {
    // a database without the Section 3 migration (no p_sha256 / p_gathering: PostgREST can't find the function):
    // uploaded as before, without the duplicate check, so publishing this page before the migration never stops
    // uploads; photos for a Gathering scrapbook that isn't started yet need the migration (as before: start it first)
    if (!(e instanceof ApiError && (e.data?.code === 'PGRST202' || e.status === 404))) throw fromApi(e);
    if (byGathering.p_gathering) throw new UploadError(NOT_YET, { final: true });
    try { b = await rpc('dc_scrap_upload_begin', args); } catch (e2) { throw fromApi(e2); }
  }
  log({ ev: 'begin', name: item.file.name, id: b.id, duplicate: b.duplicate, resumed: b.resumed, uploaded: b.uploaded });
  if (b.duplicate) return { id: b.id, status: b.status, duplicate: true, thumb: b.thumb_path, path: b.path };
  onStage('uploading');
  if (!b.uploaded) await xhrUpload(b.path, item.file, item.mime, { onProgress, keep });
  else onProgress(1);
  onStage('finishing');
  let dims = null;
  if (!SERVER_PREPARES.has(item.mime) && item.img) {
    const t = await thumbOf(item.img);
    if (t) {
      try { await storageUpload('scrapcasion', b.thumb_path, t.blob, 'image/jpeg'); dims = t; }
      catch (e) { if (e?.message === 'signed-out') throw fromApi(e); if (e instanceof ApiError && (e.offline || e.status >= 500)) throw fromApi(e); /* else: the server makes it */ }
    }
  }
  let c;
  try { c = await rpc('dc_scrap_upload_complete', { p_upload_id: b.id, p_width: dims ? dims.w : null, p_height: dims ? dims.h : null }); }
  catch (e) { throw fromApi(e); }
  log({ ev: 'complete', name: item.file.name, id: b.id, status: c.status });
  return { id: b.id, status: c.status, duplicate: false, thumb: c.thumb || b.thumb_path, path: c.display || c.path, thumbBlob: dims ? dims.blob : null };
}
/** Checks photos the server is preparing until each is ready or failed; onUpdate(row) for each change. */
export function statusPoller(onUpdate) {
  const ids = new Set(); let timer = null, since = 0, stopped = false;
  const tick = async () => {
    timer = null;
    if (stopped || !ids.size) return;
    const list = [...ids];
    for (let i = 0; i < list.length; i += 200) {
      try {
        const rows = await rpc('dc_scrap_upload_status', { p_ids: list.slice(i, i + 200) });
        for (const r of rows || []) if (r.status !== 'processing') { ids.delete(r.id); onUpdate(r); }
      } catch (e) { if (e?.message === 'signed-out') { stopped = true; return; } }
    }
    if (!stopped && ids.size) timer = setTimeout(tick, Date.now() - since > T().slowAfter ? T().pollSlow : T().pollFast);
  };
  return {
    add(id) { if (!ids.size) since = Date.now(); ids.add(id); if (!timer) timer = setTimeout(tick, T().pollFast); },
    has: (id) => ids.has(id), get size() { return ids.size; },
    stop() { stopped = true; clearTimeout(timer); },
  };
}

// ---- the page --------------------------------------------------------------------------------------------------
const ACTIVE = new Set(['queued', 'checking', 'uploading', 'finishing', 'waiting', 'retrying']);
const LABEL = { queued: 'Waiting to upload', checking: 'Checking…', uploading: 'Uploading', finishing: 'Finishing…', waiting: 'Waiting for the connection…',
  retrying: 'Connection problem: trying again…', processing: 'Preparing…', ready: 'Added', duplicate: 'Already in your library', failed: 'Not added', rejected: 'Not added' };

/** The page. phone: the dedicated phone screen (app.js isPhone): no navigation, only this page and Sign out; `note`
 *  (why a link opened this page instead) is shown at the top; explain(home) adds the ended-Gatherings explanations
 *  when there's nowhere to add photos. On a computer: as before, with a link back to the scrapbooks. */
export async function uploadView($app, { signOutNow, phone = false, note = '', explain = null, welcome = false } = {}) {
  let alive = true;
  const items = []; let seq = 0;
  const xhrs = new Map(); // item id -> active XMLHttpRequest
  const poller = statusPoller((r) => {
    const it = items.find((x) => x.uploadId === r.id); if (!it) return;
    if (r.status === 'ready') { setState(it, 'ready'); showServerThumb(it, r.thumb); } else setState(it, 'failed', { message: r.error || 'This photo couldn’t be prepared. Try another copy of it.', retry: true });
    summary(); refreshHome();
  });
  let home = null, target = null;
  const main = h('main', { class: 'sc-main sc-up', dataset: phone ? { testid: 'phone-upload' } : null });
  // phones: Sign out asks first while photos are still uploading (they'd stop); the page's own dialog
  const signOutHere = async () => {
    if (phone && active() && !(await confirmDialog('Sign out while photos are uploading?', 'Photos that haven’t finished uploading won’t be added. Photos already added stay in your photo library.', 'Sign out', { danger: true }))) return;
    cleanup(); signOutNow();
  };
  const top = h('header', { class: 'sc-top' }, h(phone ? 'span' : 'a', { class: 'sc-brand', href: phone ? null : '#/' }, h('img', { src: '../images/mark.png', alt: '', width: 28, height: 28 }),
    h('span', {}, 'ScrapCasion ', h('em', {}, 'Studio'))),
    h('div', { class: 'sc-top-right' }, h('span', { class: 'sc-muted sc-up-email' }, currentEmail()),
      signOutNow ? btn('Sign out', phone ? signOutHere : () => signOutNow(), { kind: 'ghost', testid: 'signout' }) : null));
  $app.replaceChildren(h('div', { class: `sc-shell${phone ? ' sc-phone' : ''}` }, top, main));
  const noteBox = note ? h('div', { class: 'sc-note', role: 'note', dataset: { testid: 'phone-note' } }, icon('lock'), h('div', {}, h('p', {}, note))) : null;
  const signOutBig = phone && signOutNow ? h('div', { class: 'sc-up-foot' }, btn('Sign out', signOutHere, { kind: 'wide sc-up-big', testid: 'up-signout' })) : null;
  main.replaceChildren(h('div', { class: 'sc-center' }, h('div', { class: 'sc-spinner', role: 'status', 'aria-label': 'Loading' })));

  const active = () => items.some((x) => ACTIVE.has(x.state));
  const onBeforeUnload = (e) => { if (active()) { e.preventDefault(); e.returnValue = ''; } };
  const onOnline = () => { for (const it of items) if (it.state === 'waiting') setState(it, 'queued'); pump(); summary(); };
  const onOffline = () => { for (const [id, x] of xhrs) { x.__offline = true; x.abort(); xhrs.delete(id); } };
  window.addEventListener('beforeunload', onBeforeUnload);
  window.addEventListener('online', onOnline); window.addEventListener('offline', onOffline);
  const cleanup = () => {
    if (!alive) return; alive = false;
    window.removeEventListener('beforeunload', onBeforeUnload); window.removeEventListener('online', onOnline); window.removeEventListener('offline', onOffline);
    for (const x of xhrs.values()) x.abort(); xhrs.clear(); poller.stop();
    for (const it of items) { clearTimeout(it.timer); if (it.url) URL.revokeObjectURL(it.url); }
    if (window.__scLeave === leave) window.__scLeave = null;
  };
  const leave = async () => {
    if (active() && !(await confirmDialog('Leave while photos are uploading?', 'Photos that haven’t finished uploading won’t be added. You can choose them again later: photos already added won’t be added twice.', 'Leave', { danger: true }))) return false;
    cleanup(); return true;
  };
  window.__scLeave = leave;
  onSignOut(() => cleanup());

  async function refreshHome() {
    try { home = await rpc('dc_scrap_home', { p_include_events: true }); } catch (e) { if (e.message === 'signed-out') cleanup(); return; }
    if (alive) drawUsage();
  }
  try { home = await rpc('dc_scrap_home', { p_include_events: true }); }
  catch (e) {
    if (e.message === 'signed-out') return;
    main.replaceChildren(h('div', { class: 'sc-card sc-narrow' }, h('p', { class: 'sc-error' }, e.message), btn('Try again', () => { cleanup(); uploadView($app, { signOutNow, phone, note, explain }); }, { kind: 'primary sc-up-big', testid: 'up-reload' })), signOutBig || '');
    return;
  }
  if (!alive) return;
  const maxBytes = Number(home.limits?.upload_bytes) || DEFAULT_MAX;
  // where photos can go: the account's photo library (a ScrapCasion plan) and each Gathering the member can add photos
  // to: through its scrapbook, or (open, active members) before the scrapbook is started, through the Gathering itself
  const targets = [];
  if (home.visible && home.regular !== false && home.can_edit) targets.push({ key: 'account', label: 'My scrapbook photos', projectId: null });
  const waitingG = [];
  for (const g of home.gatherings || []) {
    if (!g.can_edit) continue;
    // Round 8: a ScrapCasion gift's photos go to the recipient's gift scrapbook (the Gathering machinery underneath)
    const label = isGift(g) ? 'Your ScrapCasion gift scrapbook' : `${g.name} scrapbook`;
    if (g.project_id) targets.push({ key: g.id, label, projectId: g.project_id, gathering: g.id, gift: isGift(g) });
    else if (g.open === true && g.member_status === 'active') targets.push({ key: g.id, label, projectId: null, gathering: g.id, later: true, gift: isGift(g) });
    else waitingG.push(g); // kept by a subscription after the Gathering's access ended: its scrapbook is started first
  }
  const waitNotes = waitingG.map((g) => h('div', { class: 'sc-note', role: 'note', dataset: { testid: 'up-start-first' } }, icon('lock'),
    h('div', {}, h('strong', {}, isGift(g) ? 'Start your gift scrapbook first' : `${g.name}: start your Gathering scrapbook first`),
      h('p', {}, `On a computer, go to DayCasion.com, choose ScrapCasion Studio and then “Start my ${isGift(g) ? 'gift' : 'Gathering'} scrapbook”. Then you can add photos for it from this phone or any computer.`))));
  const intro = phone ? h('p', {}, 'Choose photos on this phone to add them to ScrapCasion. The original photos are uploaded unchanged, for the best print quality.')
    : h('p', {}, 'Add photos from this phone or computer to your ScrapCasion photo library. The original photos are uploaded unchanged, for the best print quality. Then, on a computer, go to DayCasion.com and choose ScrapCasion Studio to put them in your scrapbook.');
  const onComputer = phone ? h('p', { class: 'sc-up-computer', dataset: { testid: 'up-computer' } }, icon('check'),
    h('span', {}, 'Your photos will be ready in your photo library when you open ScrapCasion Studio on your computer (go to DayCasion.com and choose ScrapCasion Studio).')) : null;
  // Round 4, phones: each virtual / hybrid Gathering's meeting link and (hybrid) how you attend, compactly; Corporate
  // Gifting: the program (the occasion line is changed on a computer or the Account page). No editor, no dashboard.
  const events = phone ? (home.gatherings || []).filter((g) => ['active', 'retained'].includes(g.member_status)
      && (isGifting(g) ? !!g.format?.occasion_line : ['virtual', 'hybrid'].includes(g.format?.format))) : [];
  const eventsBox = events.length ? h('section', { class: 'sc-card sc-up-card sc-up-events', dataset: { testid: 'up-events' } },
    h('h2', {}, events.length === 1 ? 'Your Gathering' : 'Your Gatherings'),
    events.map((g) => h('div', { class: 'sc-up-event', dataset: { testid: 'up-event' } }, h('strong', {}, g.name), formatBlock(g, { compact: true, where: 'up' })))) : null;
  if (!targets.length) {
    const ended = phone && explain ? explain(home) : null;
    // an account ScrapCasion is hidden from (standalone off or not eligible): "coming soon" and the two code entries
    const soon = !home.visible && !standaloneOn(home);
    main.replaceChildren(noteBox || '', h('section', { class: 'sc-card sc-narrow sc-up-card', dataset: { testid: 'up-none' } },
      welcome ? h('p', { class: 'sc-badge ok', dataset: { testid: 'welcome' } }, 'Welcome! Your DayCasion account is ready.') : null,
      h('h1', {}, soon && !waitNotes.length ? 'ScrapCasion is coming soon' : 'Add photos'),
      ...(waitNotes.length ? waitNotes : [h('p', { dataset: soon ? { testid: 'coming-soon-text' } : null }, home.visible ? 'A DayCasion Photo or Video plan, or an open Gathering, is needed to add photos to ScrapCasion Studio.'
        : 'ScrapCasion for everyone is coming soon: making your own scrapbooks isn’t open to every account yet. We’ll let you know when it’s ready.')]),
      phone ? h('p', {}, 'Received a ScrapCasion gift, or a registration code from a Gathering host or your company? You can use it now.') : null,
      phone ? h('a', { class: 'sc-btn primary wide sc-up-big', href: '#/gift', dataset: { testid: 'up-gift-link' } }, 'Redeem Your Gift') : null,
      phone ? h('a', { class: 'sc-btn wide sc-up-big', href: '#/join', dataset: { testid: 'up-join' } }, 'Enter a registration code')
        : h('a', { class: 'sc-btn wide sc-up-big', href: '#/' }, 'Back to my scrapbooks')), eventsBox || '', ended || '', signOutBig || '');
    return;
  }
  // Section 6 (D-1): adding photos needs a confirmed email (Phase 4, the server refuses each photo without it). An
  // account that hasn't confirmed it yet (e.g. on a phone, which has no other Studio page) does it here with the
  // 6-digit code (Phase 1's step), then this page opens again.
  let emailState = null;
  try { emailState = await rpc('dc_account_email_status'); } catch (e) { if (e.message === 'signed-out') { cleanup(); return; } }
  if (!alive) return;
  if (emailState && emailState.verified === false) {
    const { verifyEmailBox } = await import('./gorder.js?v=164c9164fd');
    if (!alive) return;
    main.replaceChildren(noteBox || '', h('section', { class: 'sc-card sc-up-card', dataset: { testid: 'up-verify' } }, h('h1', {}, 'Add photos'),
      h('p', {}, 'Before you add photos, please confirm your email address. You only need to do this once.'),
      verifyEmailBox(() => { cleanup(); uploadView($app, { signOutNow, phone, note, explain }); })), eventsBox || '', signOutBig || '');
    return;
  }
  target = targets.find((t) => t.gathering && home.regular === false) || targets[0];
  const giftTarget = () => !!target?.gift;

  // ---- layout ----
  const usage = h('p', { class: 'sc-small sc-muted', dataset: { testid: 'up-usage' }, 'aria-live': 'polite' });
  const later = h('p', { class: 'sc-small', dataset: { testid: 'up-later' } }, ''); // (drawUsage: the gift's or the Gathering's wording)
  const LATER = (gift) => `Your ${gift ? 'gift' : 'Gathering'} scrapbook isn’t started yet. Photos you add now wait in its photo library: start it on a computer (go to DayCasion.com and choose ScrapCasion Studio) when you’re ready.`;
  const radios = targets.length > 1 ? h('fieldset', { class: 'sc-up-targets' }, h('legend', {}, 'Add photos to'),
    targets.map((t) => h('label', { class: 'sc-check sc-up-target' }, h('input', { type: 'radio', name: 'up-target', value: t.key, checked: t === target, dataset: { testid: `up-target-${t.gathering ? 'gathering' : 'account'}` },
      onchange: () => { target = t; drawUsage(); } }), h('span', {}, t.label)))) : h('p', { class: 'sc-up-to', dataset: { testid: 'up-target' } }, h('strong', {}, 'Adding to: '), target.label);
  const input = h('input', { type: 'file', id: 'up-files', class: 'sc-up-input', multiple: true, accept: ACCEPT, dataset: { testid: 'up-input' },
    onchange: (e) => { addFiles([...e.target.files]); e.target.value = ''; } });
  const pick = h('label', { for: 'up-files', class: 'sc-btn primary wide sc-up-big', dataset: { testid: 'up-choose' } }, icon('upload'), h('span', {}, 'Choose photos'));
  const sum = h('div', { class: 'sc-up-summary', role: 'status', 'aria-live': 'polite', dataset: { testid: 'up-summary' } });
  const list = h('ul', { class: 'sc-up-list', 'aria-label': 'Photos being added', dataset: { testid: 'up-list' } });
  main.replaceChildren(noteBox || '', h('section', { class: 'sc-card sc-up-card' }, h('h1', {}, 'Add photos'), intro, onComputer || '', ...waitNotes, radios, later, usage, input, pick,
    h('p', { class: 'sc-small sc-muted' }, `${TYPES_TEXT}, up to ${Math.round(maxBytes / 1048576)} MB each. You can choose many photos at once.`), sum, list,
    phone ? h('p', { class: 'sc-small sc-up-back' }, 'Invited to a Gathering? ', h('a', { href: '#/join', dataset: { testid: 'up-join-link' } }, 'Enter the event code'),
      ' · Have a gift code? ', h('a', { href: '#/gift', dataset: { testid: 'up-gift-link' } }, 'Redeem Your Gift'))
      : h('p', { class: 'sc-small sc-up-back' }, h('a', { href: '#/' }, 'Back to my scrapbooks'))), eventsBox || '', signOutBig || '');
  drawUsage();

  function drawUsage() {
    const g = target?.gathering ? (home.gatherings || []).find((x) => x.id === target.gathering) : null;
    const u = g?.uploads;
    // standalone ScrapCasion (no subscription): its own allowance; none configured: "not available yet" (no picking)
    const sa = !target?.gathering ? allowanceInfo(home) : null;
    usage.textContent = u && u.applies ? `${giftTarget() ? 'Your gift scrapbook allows' : 'This Gathering allows'} ${u.count_limit} photos and ${fmtBytes(u.bytes_limit)}: you’ve used ${u.count} photo${u.count === 1 ? '' : 's'} and ${fmtBytes(u.bytes || 0)}.` : sa ? sa.text : '';
    usage.hidden = !usage.textContent;
    usage.classList.toggle('sc-error', !!(sa && !sa.ok));
    input.disabled = !!(sa && !sa.ok); pick.classList.toggle('disabled', input.disabled); pick.setAttribute('aria-disabled', input.disabled ? 'true' : 'false');
    later.textContent = LATER(giftTarget());
    later.hidden = !(target?.later && !g?.project_id);
  }
  const quotaText = (msg, it) => {
    const g = it.gathering ? (home.gatherings || []).find((x) => x.id === it.gathering) : null, u = g?.uploads;
    if (!u || !u.applies || !/Gathering allows/.test(msg)) return msg;
    return `${msg} (Used: ${u.count} of ${u.count_limit} photos, ${fmtBytes(u.bytes || 0)} of ${fmtBytes(u.bytes_limit)}.)`;
  };

  // ---- rows ----
  function row(it) {
    const thumb = h('div', { class: 'sc-up-thumb', 'aria-hidden': 'true' }, icon('photo', 22));
    const bar = h('div', { class: 'sc-up-bar', role: 'progressbar', 'aria-label': `Upload progress of ${it.file.name || 'photo'}`, 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0' }, h('span', {}));
    const status = h('p', { class: 'sc-up-status sc-small', dataset: { testid: 'up-status' } });
    const act = h('div', { class: 'sc-up-act' });
    it.el = h('li', { class: 'sc-up-row', dataset: { testid: 'up-row', name: it.file.name || '' } }, thumb,
      h('div', { class: 'sc-up-body' }, h('p', { class: 'sc-up-name' }, it.file.name || 'Photo'), h('p', { class: 'sc-up-meta sc-small sc-muted' }, fmtBytes(it.file.size)), bar, status), act);
    Object.assign(it, { thumbEl: thumb, barEl: bar, statusEl: status, actEl: act });
    list.append(it.el);
  }
  function showThumb(it, src, alt) {
    const img = h('img', { src, alt: alt || '' });
    it.thumbEl.replaceChildren(img); it.thumbEl.classList.add('has');
  }
  async function showServerThumb(it, path) {
    if (it.thumbEl.classList.contains('has') || !path) return;
    try { const u = await signed('scrapcasion', [path]); if (u[path] && alive) showThumb(it, u[path], ''); } catch (e) { /* the placeholder stays */ }
  }
  function setState(it, state, { message = '', retry = false } = {}) {
    it.state = state; it.message = message; it.canRetry = retry;
    if (!it.el) return;
    it.el.dataset.state = state;
    const pct = Math.round((it.progress || 0) * 100);
    it.barEl.hidden = !['uploading', 'finishing', 'retrying', 'waiting'].includes(state) || (state !== 'uploading' && !it.progress);
    it.barEl.setAttribute('aria-valuenow', String(pct)); it.barEl.firstChild.style.width = `${pct}%`;
    it.statusEl.className = `sc-up-status sc-small ${['failed', 'rejected'].includes(state) ? 'sc-error' : state === 'ready' || state === 'duplicate' ? 'ok' : ''}`;
    it.statusEl.replaceChildren(...[state === 'processing' || state === 'finishing' || state === 'checking' ? h('span', { class: 'sc-spinner sc-up-spin', 'aria-hidden': 'true' }) : null,
      state === 'uploading' ? `Uploading ${pct}%` : LABEL[state], message ? h('span', { class: 'sc-up-msg' }, `: ${message}`) : null].filter(Boolean));
    it.actEl.replaceChildren(retry ? btn('Retry', () => { it.tries = 0; setState(it, 'queued'); pump(); summary(); }, { kind: 'sc-up-retry', testid: 'up-retry', title: `Retry ${it.file.name || 'this photo'}` }) : '');
    log({ ev: 'state', name: it.file.name, state, message });
  }
  function progress(it, p) {
    it.progress = Math.max(it.progress || 0, p);
    if (it.state === 'uploading') setState(it, 'uploading');
    log({ ev: 'progress', name: it.file.name, p: Math.round(p * 1000) / 1000 });
  }
  function summary() {
    const n = (s) => items.filter((x) => x.state === s).length;
    const busy = items.filter((x) => ACTIVE.has(x.state)).length;
    if (!items.length) { sum.replaceChildren(); return; }
    if (busy) {
      const waiting = n('waiting');
      sum.className = 'sc-up-summary sc-note';
      sum.replaceChildren(h('div', {}, h('strong', {}, `Adding ${busy} photo${busy === 1 ? '' : 's'}…`),
        h('p', {}, waiting && !navigator.onLine ? 'You’re offline. Uploads continue by themselves when the connection is back.' : 'Please keep this page open until your photos are uploaded.')));
      return;
    }
    const added = n('ready') + n('processing'), dup = n('duplicate'), bad = n('failed') + n('rejected'), retryable = items.filter((x) => x.state === 'failed' && x.canRetry);
    sum.className = `sc-up-summary sc-note ${bad ? 'warn' : 'ok'}`;
    sum.replaceChildren(icon(bad ? 'x' : 'check'), h('div', { dataset: { testid: 'up-done' } }, h('strong', {}, 'Done'),
      h('p', { dataset: { testid: 'up-done-text' } }, [`${added} added`, dup ? `${dup} already in your library` : null, bad ? `${bad} couldn’t be added` : null].filter(Boolean).join(' · ') + '.'),
      n('processing') ? h('p', { class: 'sc-small' }, `${n('processing')} ${n('processing') === 1 ? 'is' : 'are'} still being prepared. You can leave this page: ${n('processing') === 1 ? 'it appears' : 'they appear'} in your photo library when ready.`) : null,
      phone && added ? h('p', { class: 'sc-small', dataset: { testid: 'up-done-computer' } }, 'To put them in your scrapbook, on your computer go to DayCasion.com and choose ScrapCasion Studio. You can add more photos now.') : null,
      retryable.length ? btn(`Retry ${retryable.length === 1 ? 'the failed photo' : `${retryable.length} failed photos`}`, () => { for (const it of retryable) { it.tries = 0; setState(it, 'queued'); } pump(); summary(); }, { kind: 'primary sc-up-big', testid: 'up-retry-all' }) : null));
  }

  // ---- the queue: checks run as soon as photos are chosen (one hash at a time), uploads two at a time ----
  function addFiles(files) {
    if (!files.length) return;
    for (const file of files) {
      const it = { id: ++seq, file, state: 'queued', tries: 0, progress: 0, projectId: target.projectId, gathering: target.gathering || null, targetKey: target.key };
      items.push(it); row(it);
      if (file.size > maxBytes) setState(it, 'rejected', { message: `this photo is ${fmtBytes(file.size)}. Photos can be up to ${Math.round(maxBytes / 1048576)} MB each.` });
      else if (!file.size) setState(it, 'rejected', { message: 'this file is empty.' });
      else setState(it, 'queued');
    }
    summary(); pump();
  }
  let running = 0;
  function pump() {
    if (!alive) return;
    while (running < 2) {
      const it = items.find((x) => x.state === 'queued');
      if (!it) break;
      running++;
      process(it).finally(() => { running--; summary(); pump(); });
    }
  }
  async function check(it) {
    if (it.mime) return true;
    const t = await fileType(it.file);
    if (!t.mime) { setState(it, 'rejected', { message: `this is ${t.other}. Use a ${TYPES_TEXT} photo.` }); return false; }
    it.mime = t.mime;
    it.url = URL.createObjectURL(it.file);
    it.img = await decodeImage(it.url); // null: this browser can't show the format (HEIC on most browsers): the server prepares it
    if (it.img) showThumb(it, it.url, '');
    else { it.thumbEl.replaceChildren(icon('photo', 22), h('span', { class: 'sc-up-fmt' }, UPLOAD_TYPES[t.mime])); it.thumbEl.title = 'A preview appears once the photo is ready'; }
    try { it.sha = await sha256Hex(it.file); } catch (e) { setState(it, 'failed', { message: 'this photo couldn’t be read. Choose it again.', retry: true }); it.mime = null; return false; }
    const twin = items.find((x) => x !== it && x.sha === it.sha && x.targetKey === it.targetKey && !['failed', 'rejected'].includes(x.state));
    if (twin) { setState(it, 'duplicate', { message: 'you chose this photo twice; it’s added once.' }); return false; }
    return true;
  }
  // the row keeps a small preview, not the full-size photo (many large photos on a phone)
  async function shrink(it, blob) {
    if (!it.img || !it.url) return;
    const small = blob || (await thumbOf(it.img))?.blob;
    it.img = null;
    if (!small || !alive) return;
    URL.revokeObjectURL(it.url); it.url = URL.createObjectURL(small); showThumb(it, it.url, '');
  }
  async function process(it) {
    setState(it, 'checking');
    if (!(await check(it)) || !alive) { await shrink(it); return; }
    try {
      const r = await sendPhoto(it, {
        onStage: (s) => setState(it, s), onProgress: (p) => progress(it, p),
        keep: (x) => { xhrs.set(it.id, x); x.addEventListener('loadend', () => { if (xhrs.get(it.id) === x) xhrs.delete(it.id); }); },
      });
      if (!alive) return;
      it.uploadId = r.id;
      await shrink(it, r.thumbBlob);
      if (r.duplicate) {
        setState(it, 'duplicate');
        if (r.status === 'processing') poller.add(r.id);
        if (!it.img) showServerThumb(it, r.thumb);
      } else if (r.status === 'processing') { setState(it, 'processing'); poller.add(r.id); }
      else setState(it, 'ready');
      if (it.gathering || allowanceInfo(home)) refreshHome();
    } catch (e) {
      if (!alive) return;
      const err = e instanceof UploadError ? e : fromApi(e);
      if (err.network && (!navigator.onLine || err.offline)) { setState(it, 'waiting'); return; } // continues when back online
      if (err.network && it.tries < T().backoff.length) {
        const wait = T().backoff[it.tries++];
        setState(it, 'retrying', { message: `trying again in ${Math.round(wait / 1000)} s` });
        await new Promise((ok) => { it.timer = setTimeout(ok, wait); });
        if (alive && it.state === 'retrying') { setState(it, 'queued'); }
        return;
      }
      if (/Gathering allows/.test(err.message)) await refreshHome();
      setState(it, 'failed', { message: quotaText(err.message, it), retry: !err.final });
    }
  }
  window.__scUploads = { items: () => items.map((x) => ({ name: x.file.name, state: x.state, id: x.uploadId || null, message: x.message, progress: x.progress })) };
}
