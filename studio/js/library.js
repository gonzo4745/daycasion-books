// ScrapCasion Studio: the photo library. Memories from ALL of the member's Memory Profiles (filter by profile, year,
// words), their photos, titles, stories and dates; and photos uploaded just for scrapbooks (no memory is made).
// Memories are only read: a scrapbook points at their photos and copies their words. A non-subscriber's Gathering
// scrapbook uses uploaded photos only (uploadsOnly); uploads name the scrapbook they're for (Gathering limits).
// Uploads go through the same steps as the Add photos page (upload.js: the original unchanged, SHA-256 dedupe, HEIC/HEIF/
// AVIF accepted). The library shows each upload's display copy and thumbnail (the original is kept for printing), and
// uploads still being prepared on the server ("Preparing…") or that couldn't be prepared (with the reason).
import { h, btn, icon, toast, confirmDialog } from './ui.js?v=164c9164fd';
import { rpc, signed, linkOf, removeFiles } from './api.js?v=164c9164fd';
import { UPLOAD_TYPES, ACCEPT, TYPES_TEXT, fileType, sha256Hex, decodeImage, sendPhoto, statusPoller } from './upload.js?v=164c9164fd';
import { allowanceInfo } from './standalone.js?v=164c9164fd';

/** The photo files the Studio uploads (the upload button, and files dropped on the page or the photo library). */
export const IMAGE_TYPES = Object.keys(UPLOAD_TYPES);
const fmtMemDate = (d, p) => {
  if (!d) return '';
  const dt = new Date(`${d}T12:00:00`);
  if (p === 'year' || p === 'approximate') return `${p === 'approximate' ? 'About ' : ''}${dt.getFullYear()}`;
  if (p === 'month' || p === 'approximate_month') return dt.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  return dt.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
};

export const UNUSED_TEXT = 'Without a DayCasion subscription, photos you upload but don’t add to a scrapbook are kept for 30 days from upload, then removed automatically. Photos in your scrapbook, an approved book or an order are never removed. You can upload a photo again while your scrapbook can still be edited.';
// Section 7: standalone ScrapCasion keeps every uploaded photo (used or not) for the scrapbook's whole 45 days
export const UNUSED_TEXT_STANDALONE = 'Every photo you upload stays available for your scrapbook’s 45 days, whether or not you add it to a page. To free space, delete photos you don’t need: choose the × on a photo (a photo that is on a page must be removed from the page first).';
export function libraryPanel({ canEdit, onPick, registerMedia, projectId = null, uploadsOnly = false, standalone = false }) {
  // standalone ScrapCasion (no subscription): the allowance (dc_scrap_home(true).standalone), read again after uploads
  let allow = null;
  const loadAllowance = async () => { if (!standalone) return; try { allow = allowanceInfo(await rpc('dc_scrap_home', { p_include_events: true })); } catch (e) { /* the server still checks */ } };
  const S = { sub: uploadsOnly ? 'uploads' : 'memories', profiles: null, years: [], selProfiles: new Set(), year: '', q: '', items: [], total: 0, loading: false, uploads: null, pending: [] };
  // uploads the server is still preparing: checked until ready (then the library reloads) or failed
  const poller = statusPoller(() => { if (node.isConnected) loadUploads(); else poller.stop(); });
  const node = h('div', { class: 'sc-pane sc-library' });
  const drag = (item) => ({ draggable: 'true', ondragstart: (e) => { e.dataTransfer.setData('text/x-scrap', JSON.stringify(item)); e.dataTransfer.effectAllowed = 'copy'; } });
  const photoItem = (k, id, info, ar) => ({ kind: 'photo', src: { k, id }, media: info, ar });

  async function loadProfiles() {
    if (S.profiles) return;
    try { const r = await rpc('dc_scrap_profiles'); S.profiles = r.profiles; S.years = r.years; } catch (e) { S.profiles = []; toast(e.message, 'error'); }
  }
  async function search(more = false) {
    S.loading = true; render();
    try {
      const r = await rpc('dc_scrap_library', { p_profile_ids: S.selProfiles.size ? [...S.selProfiles] : null, p_year: S.year ? Number(S.year) : null,
        p_query: S.q || null, p_photos_only: true, p_offset: more ? S.items.length : 0, p_limit: 30 });
      S.items = more ? [...S.items, ...r.items] : r.items; S.total = r.total;
      await signed('memory-media', r.items.flatMap((m) => m.photos.map((p) => p.thumb)));
      for (const m of r.items) for (const p of m.photos) registerMedia(`m:${p.id}`, { bucket: 'memory-media', path: p.path, thumb: p.thumb });
    } catch (e) { toast(e.message, 'error'); }
    S.loading = false; render();
  }
  /** Uploads not ready yet (made here, on a phone or on another computer): being prepared, or couldn't be prepared
   *  (dc_scrap_uploads_pending: the member's own, newest 100, hidden like dc_scrap_uploads when a Gathering is locked). */
  async function loadPending() {
    const rows = await rpc('dc_scrap_uploads_pending');
    S.pending = Array.isArray(rows) ? rows : [];
    for (const x of S.pending) if (x.status === 'processing') poller.add(x.id);
  }
  async function loadUploads() {
    try { await loadAllowance(); S.uploads = await rpc('dc_scrap_uploads'); await loadPending().catch((e) => { if (e.message === 'signed-out') throw e; S.pending = []; });
      await signed('scrapcasion', S.uploads.map((u) => u.thumb));
      for (const u of S.uploads) registerMedia(`u:${u.id}`, { bucket: 'scrapcasion', path: u.path, thumb: u.thumb, ar: u.width / u.height }); }
    catch (e) { S.uploads = []; toast(e.message, 'error'); }
    render();
  }
  /** Uploads photo files (the same checks for the button and for dropped files); placed(item, i) puts each uploaded
   *  photo on the page (files dropped on the page). */
  async function addFiles(files, { placed = null } = {}) {
    if (!canEdit) { toast('This scrapbook can’t be changed now, so photos can’t be added.', 'error'); return; }
    if (allow && !allow.ok) { toast(allow.text, 'error'); return; }
    const typed = await Promise.all(files.map((f) => fileType(f)));
    if (files.length && !typed.some((t) => t.mime)) { toast(files.length === 1 ? `${files[0].name || 'This file'} isn’t a photo ScrapCasion can use. Use a ${TYPES_TEXT} photo.` : `These files aren’t photos ScrapCasion can use. Use ${TYPES_TEXT} photos.`, 'error'); return; }
    if (S.sub !== 'uploads') { S.sub = 'uploads'; render(); }
    let n = 0;
    for (const [i, f] of files.entries()) {
      const mime = typed[i].mime;
      if (!mime) { toast(`${f.name}: use a ${TYPES_TEXT} photo.`, 'error'); continue; }
      let url = null;
      try {
        url = URL.createObjectURL(f);
        const img = await decodeImage(url);
        const r = await sendPhoto({ file: f, mime, sha: await sha256Hex(f), projectId, img });
        if (r.duplicate) { toast(`${f.name} is already in your uploaded photos`); continue; }
        if (r.status === 'processing') { toast(`${f.name} uploaded: it’s being prepared and appears here in a moment`); poller.add(r.id); continue; }
        toast(`${f.name} uploaded`);
        if (placed && img) {
          const ar = img.naturalWidth / img.naturalHeight, info = { bucket: 'scrapcasion', path: r.path, thumb: r.thumb, ar };
          registerMedia(`u:${r.id}`, info); placed(photoItem('u', r.id, info, ar), n);
        }
        n++;
      } catch (e) { toast(`${f.name}: ${e.message}`, 'error'); }
      finally { if (url) URL.revokeObjectURL(url); }
    }
    loadUploads();
  }
  async function delUpload(u) {
    if (!(await confirmDialog('Delete this photo?', 'It will be removed from your scrapbook photos. Photos in your DayCasion memories aren’t affected.', 'Delete photo', { danger: true }))) return;
    try { const r = await rpc('dc_scrap_upload_delete', { p_upload_id: u.id }); await removeFiles(r.bucket, r.paths); toast('Photo deleted'); loadUploads(); }
    catch (e) { toast(e.message, 'error'); }
  }

  function memoryCard(m) {
    const date = fmtMemDate(m.occurred_on, m.date_precision);
    const textBtn = (label, text, style, w, hh) => btn(label, () => onPick({ kind: 'text', text, style, w, h: hh }), { kind: 'mini', disabled: !canEdit });
    return h('article', { class: 'sc-mem', dataset: { testid: 'memory' } },
      h('div', { class: 'sc-mem-head' }, h('strong', {}, m.title), h('span', { class: 'sc-muted sc-small' }, [date, m.profiles.map((p) => p.name).join(', ')].filter(Boolean).join(' · '))),
      h('div', { class: 'sc-mem-photos' }, m.photos.map((p) => {
        const item = photoItem('m', p.id, { bucket: 'memory-media', path: p.path, thumb: p.thumb });
        const img = h('img', { src: linkOf('memory-media', p.thumb) || '', alt: `Photo from “${m.title}”`, loading: 'lazy', draggable: 'false' });
        img.onload = () => { item.ar = img.naturalWidth / img.naturalHeight; };
        return h('button', { type: 'button', class: 'sc-lib-photo', title: 'Click to add, or drag onto the page', dataset: { testid: 'lib-photo' }, disabled: !canEdit, ...drag(item),
          ondragstart: (e) => { item.ar = img.naturalWidth ? img.naturalWidth / img.naturalHeight : item.ar; e.dataTransfer.setData('text/x-scrap', JSON.stringify(item)); }, onclick: () => onPick(item) }, img);
      })),
      h('div', { class: 'sc-row wrap' }, textBtn('+ Title', m.title, { font: 'playfair', size: 26, weight: 700 }, 360, 44),
        m.body ? textBtn('+ Story', m.body.slice(0, 1200), { font: 'lora', size: 12, lh: 1.45 }, 320, Math.min(400, 40 + Math.ceil(m.body.length / 55) * 16)) : null,
        date ? textBtn('+ Date', date, { font: 'dmsans', size: 12, weight: 700, ls: 0.1, color: '#8C6A48' }, 200, 24) : null));
  }
  function render() {
    const sub = h('div', { class: 'sc-subtabs', role: 'tablist' }, (uploadsOnly ? [['uploads', 'Uploaded photos']] : [['memories', 'From my memories'], ['uploads', 'Uploaded photos']]).map(([id, label]) =>
      h('button', { type: 'button', role: 'tab', 'aria-selected': S.sub === id ? 'true' : 'false', class: `sc-subtab${S.sub === id ? ' on' : ''}`, dataset: { testid: `lib-${id}` },
        onclick: () => { S.sub = id; if (id === 'uploads' && !S.uploads) loadUploads(); render(); } }, label)));
    let body;
    if (S.sub === 'memories') {
      const q = h('input', { type: 'search', placeholder: 'Search memories', value: S.q, 'aria-label': 'Search memories', dataset: { testid: 'lib-search' },
        onkeydown: (e) => { if (e.key === 'Enter') { S.q = e.target.value.trim(); search(); } } });
      body = h('div', {},
        h('div', { class: 'sc-chips', role: 'group', 'aria-label': 'Memory Profiles' }, h('button', { type: 'button', class: `sc-chip${!S.selProfiles.size ? ' on' : ''}`, dataset: { testid: 'lib-all' }, onclick: () => { S.selProfiles.clear(); search(); } }, 'All profiles'),
          (S.profiles || []).map((p) => h('button', { type: 'button', class: `sc-chip${S.selProfiles.has(p.id) ? ' on' : ''}`, 'aria-pressed': S.selProfiles.has(p.id) ? 'true' : 'false', dataset: { testid: 'lib-profile' },
            onclick: () => { if (S.selProfiles.has(p.id)) S.selProfiles.delete(p.id); else S.selProfiles.add(p.id); search(); } }, `${p.name} (${p.photos})`))),
        h('select', { class: 'sc-year', 'aria-label': 'Year', dataset: { testid: 'lib-year' }, onchange: (e) => { S.year = e.target.value; search(); } },
          h('option', { value: '' }, 'All years'), S.years.map((y) => h('option', { value: y, selected: String(y) === S.year }, String(y)))),
        h('div', { class: 'sc-row' }, q, btn('', () => { S.q = q.value.trim(); search(); }, { ico: 'search', title: 'Search' })),
        h('p', { class: 'sc-muted sc-small', dataset: { testid: 'lib-count' } }, S.loading ? 'Loading…' : `${S.total} memor${S.total === 1 ? 'y' : 'ies'} with photos`),
        h('div', { class: 'sc-mem-list' }, S.items.map(memoryCard)),
        S.items.length < S.total ? btn('Show more', () => search(true), { kind: 'wide', disabled: S.loading }) : null);
    } else {
      const file = h('input', { type: 'file', accept: ACCEPT, multiple: true, hidden: true, dataset: { testid: 'upload-input' }, onchange: (e) => { addFiles([...e.target.files]); e.target.value = ''; } });
      body = h('div', {}, h('p', { class: 'sc-muted sc-small' }, `Photos you upload here are only for your scrapbooks: no DayCasion memory is made. ${TYPES_TEXT}, up to 30 MB each. You can also drag photo files from your computer onto this panel or onto the page.`),
        allow ? h('p', { class: `sc-small ${allow.ok ? 'sc-muted' : 'sc-error'}`, dataset: { testid: 'lib-allowance' } }, allow.text) : null,
        // Round 7: without a subscription (Gathering attendees, standalone ScrapCasion) photos never added to a scrapbook
        // are kept 30 days from upload, then removed automatically (scrapcasion.unused_photos; photos on a page, in an
        // approved book or an order are never removed)
        uploadsOnly ? h('p', { class: 'sc-muted sc-small', dataset: { testid: 'lib-unused-note' } }, standalone ? UNUSED_TEXT_STANDALONE : UNUSED_TEXT) : null,
        file, btn('Upload photos', () => file.click(), { kind: 'primary wide', ico: 'upload', disabled: !canEdit || (allow && !allow.ok), testid: 'upload' }),
        h('p', { class: 'sc-muted sc-small sc-phone-hint', dataset: { testid: 'upload-phone-hint' } }, h('strong', {}, 'Upload from your phone: '),
          'on your phone, go to DayCasion.com, choose ScrapCasion Studio, sign in and choose “Add photos”. They appear here when they’re ready.'),
        S.pending.length ? h('div', { class: 'sc-upload-grid sc-upload-pending', 'aria-label': 'Photos not ready yet' }, S.pending.map((u) => u.status === 'processing'
          ? h('div', { class: 'sc-upload sc-upload-wait', dataset: { testid: 'upload-processing' }, role: 'status', title: u.file_name || 'Uploaded photo' }, h('span', { class: 'sc-spinner', 'aria-hidden': 'true' }), h('span', { class: 'sc-small' }, 'Preparing…'))
          : h('div', { class: 'sc-upload sc-upload-failed', dataset: { testid: 'upload-failed' }, title: u.error || '' }, icon('x', 18), h('span', { class: 'sc-small' }, u.error || 'This photo couldn’t be prepared.'),
              canEdit ? h('button', { type: 'button', class: 'sc-x', title: 'Delete photo', 'aria-label': 'Delete this photo that couldn’t be prepared', onclick: () => delUpload(u) }, icon('x', 14)) : null))) : null,
        S.uploads == null ? h('p', { class: 'sc-muted' }, 'Loading…') : !S.uploads.length ? h('p', { class: 'sc-muted' }, S.pending.length ? 'No other uploaded photos yet.' : 'No uploaded photos yet.') :
          h('div', { class: 'sc-upload-grid' }, S.uploads.map((u) => {
            const item = photoItem('u', u.id, { bucket: 'scrapcasion', path: u.path, thumb: u.thumb, ar: u.width / u.height }, u.width / u.height);
            return h('div', { class: 'sc-upload' }, h('button', { type: 'button', class: 'sc-lib-photo', title: u.file_name || 'Uploaded photo', dataset: { testid: 'upload-photo' }, disabled: !canEdit, ...drag(item), onclick: () => onPick(item) },
              h('img', { src: linkOf('scrapcasion', u.thumb) || '', alt: u.file_name || 'Uploaded photo', loading: 'lazy', draggable: 'false' })),
              canEdit ? h('button', { type: 'button', class: 'sc-x', title: 'Delete photo', 'aria-label': 'Delete photo', onclick: () => delUpload(u) }, icon('x', 14)) : null);
          })));
    }
    node.replaceChildren(sub, body);
  }
  // photo files dropped on the library are uploaded like the Upload photos button
  node.addEventListener('dragover', (e) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); e.scZone = true; e.dataTransfer.dropEffect = canEdit ? 'copy' : 'none'; node.classList.add('drop'); } });
  node.addEventListener('dragleave', (e) => { if (!node.contains(e.relatedTarget)) node.classList.remove('drop'); });
  node.addEventListener('drop', (e) => { node.classList.remove('drop'); if (!e.dataTransfer.files?.length) return; e.preventDefault(); e.scZone = true; addFiles([...e.dataTransfer.files]); });
  if (uploadsOnly) loadUploads(); else loadProfiles().then(() => search());
  render();
  return { node, addFiles };
}
