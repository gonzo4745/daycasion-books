/* RETIRED (owner decision, 2 Dec 2026): damage and defect claims are handled only by email to info@daycasion.com; this
 * customer claim page is no longer loaded (index.html) or linked; #/claims and #/claim/<order> show the email route
 * (owner.js). Kept for reference; the staff claim tools (staffclaims.js) and the claims data are unchanged. */
/* books.daycasion.com: reporting a problem with a printed book (Section 3 round 2 claims). Phones are the main device
 * (people photograph the damage with their phone; ScrapCasion Studio on a phone only adds photos), so this lives here,
 * for every printed book the customer can see: Keepsakes hardcovers/softcovers, ScrapCasion scrapbooks and Gathering
 * books (sponsored, family, extra copies).
 *   #/claims            the customer's shipped printed books (report a problem) and every problem they reported
 *   #/claim/<order id>  one book: what happened (damaged in delivery / printing defect / never arrived), a description,
 *                       photos (required for damage and defects: 1-6, JPEG/PNG/WebP/HEIC/HEIF up to 15 MB, uploaded first
 *                       to the private 'book-claims' bucket under <uid>/<order>/ with per-photo progress, remove, retry),
 *                       for a missing delivery the carrier tracking and what staff will do, then the status of each
 *                       report with DayCasion's message.
 * Server functions only (dc_book_claim_options, dc_book_claim_create, dc_book_claims; the books themselves from
 * dc_keepsake_my_keepsakes and dc_scrap_home): the server decides eligibility and re-checks everything. No browser
 * dialogs. Window and refusal reasons are in plain English; dates in the customer's own time. */
(function () {
  'use strict';
  if (window.DC_FRAMED) return;
  let X = null, seq = 0;
  const el = (...a) => (X ? X.el(...a) : window.DcBooks.el(...a));
  const SUPPORT = 'info@daycasion.com';
  const BUCKET = 'book-claims';
  const MAX_BYTES = 15728640, MAX_PHOTOS = 6;
  const KINDS = {
    damage: { label: 'Damaged in delivery', text: 'The book or its packaging was damaged when it arrived.' },
    defect: { label: 'Printing defect', text: 'Something is wrong with the printing or binding, for example missing, repeated, smudged or loose pages.' },
    missing: { label: 'Never arrived', text: 'The book shipped but never reached you.' },
  };
  const STATUS = {
    open: ['Received', 'We’ve received your report. Our team will look into it and email you.'],
    investigating: ['Being looked into', 'Our team is looking into it and will email you.'],
    approved: ['Approved', 'Our team approved your report.'],
    denied: ['Not approved', 'Our team looked into your report and couldn’t approve it.'],
    resolved: ['Resolved', 'This report is resolved.'],
  };
  const REPLACEMENT = { awaiting_files: 'Being prepared', queued: 'Being prepared', generating: 'Being prepared', print_ready: 'With the printer', submitted: 'With the printer',
    in_production: 'Being printed', shipped: 'Shipped', cancelled: 'Cancelled', failed: 'Being looked into' };
  const day = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }) : '');
  const when = (iso) => (iso ? new Date(iso).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');
  const track = (t) => (t ? { number: t.number || t.trackingNumber || '', url: t.url || t.trackingUrl || '', carrier: t.carrier || t.carrierName || '' } : null);
  const safeUrl = (u) => (/^https:\/\//i.test(u || '') ? u : '');

  // ------------------------------------------------------------ the customer's printed books (Keepsakes + ScrapCasion)
  const familyTitle = (f) => (f === 'biography' ? 'Life Story Biography' : 'Year in Review');
  const formatText = (f) => (f === 'softcover' ? 'Softcover' : 'Hardcover');
  async function printedBooks() {
    const [k, s] = await Promise.all([X.rpc('dc_keepsake_my_keepsakes'), X.rpc('dc_scrap_home', { p_include_events: true }).catch(() => null)]);
    if (!k.ok) throw Object.assign(new Error('load'), { r: k });
    const out = [];
    for (const b of k.data || []) {
      if (b.kind !== 'book' || b.stage !== 'print') continue;
      out.push({ id: b.id, title: `${b.profile_name || ''} · ${familyTitle(b.family)}`.replace(/^ · /, ''), format: b.format, status: b.status, created_at: b.created_at,
        tracking: track(b.shipment && b.shipment.tracking), shipStatus: b.shipment && b.shipment.status });
    }
    // ScrapCasion and Gathering books (an account without ScrapCasion: none)
    for (const o of (s && s.ok && s.data && s.data.orders) || []) {
      if (o.stage !== 'print' || out.some((x) => x.id === o.id)) continue;
      out.push({ id: o.id, title: o.title || 'Scrapbook', format: o.format, status: o.status, created_at: o.created_at, scrapbook: true,
        tracking: track(o.shipment && o.shipment.tracking), shipStatus: o.shipment && o.shipment.status });
    }
    return out.sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  }
  const bookName = (b) => `${b.title} · ${b.scrapbook ? 'Printed scrapbook' : formatText(b.format)}`;

  // ------------------------------------------------------------ shared pieces
  function problemPage(title, text) {
    X.show(X.page(backLinks(), el('section', { class: 'card narrow', 'data-testid': 'claim-problem' }, el('h1', { class: 'page', text: title }), el('p', { class: 'muted', text }),
      el('div', { class: 'actions' }, el('a', { class: 'btn', href: '#/claims', text: 'Your printed books' })))));
  }
  const backLinks = (order) => el('p', { class: 'backline' }, el('a', { class: 'backlink', href: '#/', text: 'My Keepsakes' }),
    order ? ' · ' : null, order ? el('a', { class: 'backlink', href: '#/claims', text: 'Your printed books' }) : null);
  function trackingBox(t) {
    if (!t || !(t.number || t.url)) return null;
    const url = safeUrl(t.url);
    return el('div', { class: 'note claim-track', 'data-testid': 'claim-tracking' },
      el('p', {}, el('strong', { text: 'Carrier tracking' })),
      el('p', { class: 'claim-tnum' }, [t.carrier ? `${t.carrier}: ` : '', t.number || ''].join('')),
      url ? el('p', {}, el('a', { href: url, target: '_blank', rel: 'noopener noreferrer', 'data-testid': 'claim-tracking-link', text: 'Track the parcel' })) : null);
  }
  /** One report as the customer sees it. */
  function claimCard(c, book) {
    const [label, text] = STATUS[c.status] || [c.status, ''];
    const rep = c.replacement_order_id ? el('div', { class: 'note', 'data-testid': 'claim-replacement' },
      el('p', {}, el('strong', { text: 'A free replacement is on its way' })),
      el('p', { text: `Replacement: ${REPLACEMENT[c.replacement_status] || 'Being prepared'}. There’s nothing to pay.` }),
      trackingBox(track(c.replacement_tracking))) : null;
    return el('article', { class: 'claim-card', 'data-testid': 'claim-card', 'data-id': c.id, 'data-status': c.status },
      el('div', { class: 'claim-head' }, el('h3', { text: (KINDS[c.kind] || {}).label || c.kind }),
        el('span', { class: `claim-st st-${c.status}`, 'data-testid': 'claim-status', text: label })),
      book ? el('p', { class: 'small muted', text: bookName(book) }) : null,
      el('p', { class: 'small muted', text: `Reported ${when(c.created_at)}${c.photos && c.photos.length ? ` · ${c.photos.length} photo${c.photos.length === 1 ? '' : 's'}` : ''}` }),
      el('p', { text }),
      c.message ? el('div', { class: 'note claim-msg', 'data-testid': 'claim-message' }, el('p', {}, el('strong', { text: 'Message from DayCasion' })), el('p', { text: c.message })) : null,
      rep,
      el('details', { class: 'claim-desc' }, el('summary', { text: 'What you told us' }), el('p', { text: c.description })));
  }

  // ------------------------------------------------------------ #/claims
  async function listView() {
    const my = ++seq;
    document.title = 'Your printed books · DayCasion';
    X.show(X.page(backLinks(), el('div', { class: 'card' }, el('p', { class: 'muted', text: 'Loading your printed books…' }))));
    let books, claims;
    try {
      const c = X.rpc('dc_book_claims', {});
      books = await printedBooks();
      const r = await c; if (!r.ok) throw Object.assign(new Error('load'), { r }); claims = r.data || [];
    } catch (e) {
      if (e.message === 'signed-out' || my !== seq) return;
      return problemPage('We couldn’t load your printed books', X.plainErr(e.r, 'Please try again.'));
    }
    if (my !== seq) return;
    const byOrder = new Map(); for (const c of claims) if (!byOrder.has(c.order_id)) byOrder.set(c.order_id, c);
    const shipped = books.filter((b) => b.status === 'shipped');
    const row = (b) => {
      const c = byOrder.get(b.id), open = c && ['open', 'investigating', 'approved'].includes(c.status);
      return el('li', { class: 'claim-book', 'data-testid': 'claim-book', 'data-id': b.id },
        el('div', {}, el('strong', { text: bookName(b) }), el('div', { class: 'small muted', text: `Ordered ${day(b.created_at)}${b.tracking && b.tracking.number ? ` · tracking ${b.tracking.number}` : ''}` }),
          c ? el('div', { class: 'small' }, 'Your report: ', el('span', { class: `claim-st st-${c.status}`, text: (STATUS[c.status] || [c.status])[0] })) : null),
        el('a', { class: `btn small${open ? ' secondary' : ''}`, href: `#/claim/${b.id}`, 'data-testid': 'claim-open', text: open ? 'See your report' : 'Report a problem' }));
    };
    const name = new Map(books.map((b) => [b.id, b]));
    X.show(X.page(backLinks(),
      el('h1', { class: 'page', text: 'Your printed books' }),
      el('p', { class: 'lede', text: 'Did a printed book arrive damaged, with a printing problem, or not at all? Tell us here and our team will make it right. Please report damage or a printing problem within 30 days of delivery, and a book that never arrived within 60 days of shipping. Keep the book and its packaging until we’ve answered.' }),
      el('section', { class: 'card', 'aria-labelledby': 'cb-h' }, el('h2', { id: 'cb-h', text: 'Shipped books' }),
        shipped.length ? el('ul', { class: 'claim-books', 'data-testid': 'claim-books' }, shipped.map(row))
          : el('p', { class: 'muted', 'data-testid': 'claim-no-books', text: books.length ? 'None of your printed books has shipped yet. You can report a problem once a book has shipped.' : 'You don’t have any printed books yet.' })),
      claims.length ? el('section', { class: 'card', 'aria-labelledby': 'cr-h', 'data-testid': 'claim-list' }, el('h2', { id: 'cr-h', text: 'Problems you reported' }),
        claims.map((c) => claimCard(c, name.get(c.order_id)))) : null,
      el('p', { class: 'small muted', text: `Questions? Email ${SUPPORT}.` })));
  }

  // ------------------------------------------------------------ photos: checking and uploading
  const EXT = { jpg: 'image/jpeg', jpeg: 'image/jpeg', jpe: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif', hif: 'image/heif' };
  const OUT_EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heif' };
  const extOf = (name) => ((/\.([a-z0-9]+)$/i.exec(name || '') || [])[1] || '').toLowerCase();
  /** The photo's type from its first bytes (authoritative), else its MIME type or name; null when it isn't a usable photo. */
  async function photoType(file) {
    let b = new Uint8Array(0);
    try { b = new Uint8Array(await file.slice(0, 32).arrayBuffer()); } catch (e) { /* unreadable: decided below */ }
    const s = (i, n) => String.fromCharCode(...b.slice(i, i + n));
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
    if (s(0, 8) === '\x89PNG\r\n\x1a\n') return 'image/png';
    if (s(0, 4) === 'RIFF' && s(8, 4) === 'WEBP') return 'image/webp';
    if (s(4, 4) === 'ftyp') {
      const brands = [s(8, 4), ...Array.from({ length: 5 }, (_, i) => s(16 + i * 4, 4))];
      if (brands.some((x) => ['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis'].includes(x))) return 'image/heic';
      if (brands.some((x) => ['mif1', 'msf1'].includes(x)) && !brands.includes('avif')) return 'image/heif';
      return null;
    }
    if (b.length >= 12) return null;
    const t = (file.type || '').toLowerCase();
    return OUT_EXT[t] ? t : EXT[extOf(file.name)] || null;
  }
  const newName = (mime) => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}.${OUT_EXT[mime]}`;
  /** The photo to private storage with progress (XMLHttpRequest: fetch has no upload progress). Resolves true/false. */
  async function send(item, onProgress) {
    const attempt = (token) => new Promise((resolve) => {
      const x = new XMLHttpRequest();
      item.xhr = x;
      x.open('POST', `${X.API}/storage/v1/object/${BUCKET}/${item.path.split('/').map(encodeURIComponent).join('/')}`);
      x.setRequestHeader('apikey', X.publishableKey); x.setRequestHeader('Authorization', `Bearer ${token}`);
      x.setRequestHeader('Content-Type', item.mime); x.setRequestHeader('x-upsert', 'false');
      x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
      x.onload = () => { item.xhr = null; let d = {}; try { d = JSON.parse(x.responseText || '{}'); } catch (e) { /* not JSON */ } resolve({ status: x.status, d }); };
      x.onerror = x.ontimeout = () => { item.xhr = null; resolve({ status: 0, d: {} }); };
      x.onabort = () => { item.xhr = null; resolve({ status: -1, d: {} }); };
      x.send(item.file);
    });
    let token = await X.token();
    if (!token) return { error: 'Please sign in again.' };
    let r = await attempt(token);
    if (r.status === 401 && (await X.refreshToken())) { token = await X.token(); r = await attempt(token); }
    if (r.status >= 200 && r.status < 300) return { ok: true };
    if (r.status === -1) return { aborted: true };
    const msg = String(r.d.message || r.d.error || '');
    if (/duplicate|already exists/i.test(msg) || String(r.d.statusCode) === '409') return { ok: true };
    if (r.status === 413 || /too large|maximum allowed size/i.test(msg)) return { error: 'This photo is larger than 15 MB.' };
    if (r.status === 415 || /mime/i.test(msg)) return { error: 'This kind of photo can’t be uploaded. Please use a JPEG, PNG or HEIC photo.' };
    if (r.status === 0 || r.status >= 500) return { error: 'The connection was interrupted. Check your connection and try again.', retry: true };
    return { error: 'The photo couldn’t be uploaded. Please try again.', retry: true };
  }

  // ------------------------------------------------------------ #/claim/<order>
  async function orderView(orderId, { submitted } = {}) {
    const my = ++seq;
    document.title = 'Report a problem · DayCasion';
    X.show(X.page(backLinks(true), el('div', { class: 'card' }, el('p', { class: 'muted', text: 'Loading…' }))));
    let opts, claims, book;
    try {
      const [o, c, books] = await Promise.all([X.rpc('dc_book_claim_options', { p_order_id: orderId }), X.rpc('dc_book_claims', { p_order_id: orderId }), printedBooks().catch(() => [])]);
      if (my !== seq) return;
      if (!o.ok) {
        if (o.status === 404 || /wasn.t found/.test(X.plainErr(o, ''))) return problemPage('This printed book wasn’t found', 'It may belong to another DayCasion account. Sign in with the account you ordered it with.');
        throw Object.assign(new Error('opts'), { r: o });
      }
      opts = o.data; claims = (c.ok && c.data) || [];
      book = books.find((b) => b.id === orderId) || null;
    } catch (e) {
      if (e.message === 'signed-out' || my !== seq) return;
      return problemPage('We couldn’t load this book', X.plainErr(e.r, 'Please try again.'));
    }
    const head = [backLinks(true), el('h1', { class: 'page', text: 'Report a problem' }),
      book ? el('p', { class: 'lede', 'data-testid': 'claim-book-name', text: `${bookName(book)}${opts.shipped_at ? ` · shipped ${day(opts.shipped_at)}` : ''}` }) : null];
    const status = claims.length ? el('section', { class: 'card', 'aria-labelledby': 'cs-h', 'data-testid': 'claim-list' }, el('h2', { id: 'cs-h', text: claims.length === 1 ? 'Your report' : 'Your reports' }),
      submitted ? el('p', { class: 'ok', role: 'status', 'data-testid': 'claim-thanks', text: 'Thank you. We’ve received your report and emailed DayCasion support. We’ll be in touch by email.' }) : null,
      claims.map((c) => claimCard(c))) : null;
    if (!opts.ok) {
      X.show(X.page(...head, status, reasonCard(opts, book)));
      return;
    }
    X.show(X.page(...head, status, form(orderId, opts, book)));
  }
  function reasonCard(o, book) {
    let title = 'This book can’t be reported here', text = o.error || 'Please contact DayCasion support.';
    if (o.reason === 'not_shipped') { title = 'Your book hasn’t shipped yet'; text = 'You can report a problem here once your book has shipped. If it’s taking longer than expected, email ' + SUPPORT + '.'; }
    else if (o.reason === 'claim_open') { title = 'You’ve already reported a problem with this book'; text = 'Our team is looking into it and will email you. You’ll see their answer above.'; }
    else if (o.reason === 'window_closed') {
      title = 'The time to report a problem has passed';
      // Round 7: damage / printing problems within 30 days of delivery; a book that never arrived within 60 days of shipping
      text = `Damage and printing problems can be reported here within 30 days of delivery, and a book that never arrived within 60 days of shipping${o.window_ends_at ? `; for this book that was until ${day(o.window_ends_at)}` : ''}. Please email ${SUPPORT} and we’ll do our best to help.`;
    } else if (o.reason === 'not_physical') { title = 'This printed book wasn’t found'; text = 'Only printed books can be reported here.'; }
    return el('section', { class: 'card', 'data-testid': 'claim-ineligible', 'data-reason': o.reason || '' }, el('h2', { text: title }), el('p', { text }),
      book && book.tracking ? trackingBox(book.tracking) : null);
  }

  // Round 7: the deadlines. Damage or a printing problem: within 30 days of delivery (the delivery date staff record from
  // the carrier's tracking; until it's recorded the report is accepted and its delivery date is checked); a book that
  // never arrived: within 60 days of shipping. The server decides each kind (dc_book_claim_options.kinds[].allowed).
  function windowNote(o) {
    // (a Section 3 server: one window, 60 days from shipping, as before)
    if (o.damage_claim_days == null) return o.window_ends_at ? el('p', { class: 'small muted', 'data-testid': 'claim-window', text: `You can report a problem with this book until ${day(o.window_ends_at)}.` }) : null;
    const days = o.damage_claim_days || 30, missDays = o.missing_claim_days || 60;
    const damage = o.delivered_at && o.damage_window_ends_at
      ? `Damage or a printing problem: within ${days} days of delivery (delivered ${day(o.delivered_at)}), so by ${day(o.damage_window_ends_at)}.`
      : `Damage or a printing problem: within ${days} days of delivery. We check the delivery date with the carrier’s tracking.`;
    const missing = o.missing_window_ends_at ? `A book that never arrived: within ${missDays} days of shipping, so by ${day(o.missing_window_ends_at)}.` : null;
    return el('div', { class: 'small muted', 'data-testid': 'claim-window' },
      el('p', { 'data-testid': 'claim-window-damage', text: damage }), missing ? el('p', { 'data-testid': 'claim-window-missing', text: missing }) : null,
      !o.damage_window_ends_at && o.window_ends_at ? el('p', { text: `You can report a problem with this book until ${day(o.window_ends_at)}.` }) : null);
  }

  function form(orderId, opts, book) {
    const kinds = (opts.kinds || []).length ? opts.kinds : Object.keys(KINDS).map((k) => ({ kind: k, allowed: true }));
    const state = { kind: null, photos: [] };
    const err = el('p', { class: 'err', role: 'alert', 'data-testid': 'claim-error' });
    const radios = kinds.map((k) => {
      const info = KINDS[k.kind] || {};
      const input = el('input', { type: 'radio', name: 'claim-kind', value: k.kind, id: `ck-${k.kind}`, 'data-testid': `claim-kind-${k.kind}`, disabled: k.allowed === false });
      input.addEventListener('change', () => { state.kind = k.kind; err.textContent = ''; paintKind(); });
      return el('label', { class: `claim-kind${k.allowed === false ? ' off' : ''}`, for: `ck-${k.kind}` }, input,
        el('span', {}, el('strong', { text: k.label || info.label || k.kind }), el('span', { class: 'small muted', text: info.text || '' }),
          k.allowed === false && k.reason ? el('span', { class: 'small err', text: k.reason }) : null));
    });
    // the description
    const desc = el('textarea', { id: 'claim-desc', rows: 5, maxlength: 2000, 'data-testid': 'claim-desc', placeholder: 'For example: the corner of the cover is crushed and pages 4 to 8 are torn.' });
    const count = el('span', { class: 'small muted', text: '0 / 2,000' });
    desc.addEventListener('input', () => { count.textContent = `${desc.value.length.toLocaleString()} / 2,000`; err.textContent = ''; });
    // photos
    const input = el('input', { type: 'file', id: 'claim-files', class: 'claim-input', multiple: true, accept: 'image/*,.heic,.heif', 'data-testid': 'claim-input' });
    const grid = el('div', { class: 'claim-photos', 'data-testid': 'claim-photos' });
    const photoNote = el('p', { class: 'small muted' });
    const photoErr = el('p', { class: 'err small', role: 'alert', 'data-testid': 'claim-photo-error' });
    const addBtn = el('label', { class: 'btn secondary claim-add', for: 'claim-files', 'data-testid': 'claim-add' }, 'Add photos');
    const photoSec = el('div', { class: 'claim-step', 'data-sec': 'photos' }, el('h2', { text: '3. Photos' }), photoNote, grid, input, el('div', { class: 'actions' }, addBtn), photoErr);
    const missingSec = el('div', { class: 'claim-step', 'data-sec': 'missing', hidden: true }, el('h2', { text: 'Your tracking' }),
      trackingBox(book && book.tracking) || el('p', { class: 'small muted', text: 'Your book has carrier tracking: our team will check it.' }),
      el('p', { text: 'Before you report it: please check with neighbours, your building’s mailroom and anywhere a parcel could have been left. Sometimes the carrier shows a parcel as delivered a day or two before it arrives.' }),
      el('p', { 'data-testid': 'claim-missing-explain', text: 'Our team will check the carrier’s tracking and proof of delivery, ask the carrier where needed, and email you with what they find. Photos are optional.' }));
    const submit = el('button', { type: 'submit', class: 'btn', 'data-testid': 'claim-submit', text: 'Send my report' });
    const busy = () => state.photos.some((p) => ['waiting', 'uploading', 'removing'].includes(p.state));
    function paintKind() {
      const missing = state.kind === 'missing';
      missingSec.hidden = !missing;
      photoNote.textContent = missing ? 'Optional. Add a photo if it helps, for example of where parcels are usually left.'
        : 'Required: add 1 to 6 photos that show the problem (the damaged book, the box it came in, the pages with a defect). JPEG, PNG, WebP or HEIC, up to 15 MB each. You can take them with your phone’s camera.';
      paintPhotos();
    }
    function paintPhotos() {
      grid.replaceChildren(...state.photos.map(tile));
      const n = state.photos.length;
      addBtn.classList.toggle('disabled', n >= MAX_PHOTOS); input.disabled = n >= MAX_PHOTOS;
      addBtn.textContent = n ? (n >= MAX_PHOTOS ? '6 photos added' : 'Add more photos') : 'Add photos';
      submit.disabled = busy();
      submit.textContent = busy() ? 'Waiting for photos…' : 'Send my report';
    }
    function tile(p) {
      const img = p.url ? el('img', { alt: '', src: p.url }) : null;
      if (img) img.addEventListener('error', () => img.replaceWith(el('span', { class: 'claim-ph-type', text: (OUT_EXT[p.mime] || 'photo').toUpperCase() })));
      const stateText = { waiting: 'Waiting…', uploading: `Uploading ${Math.round((p.progress || 0) * 100)}%`, done: 'Added', failed: p.error || 'Didn’t upload', removing: 'Removing…' }[p.state];
      return el('div', { class: `claim-photo s-${p.state}`, 'data-testid': 'claim-photo', 'data-state': p.state, 'data-name': p.name },
        el('div', { class: 'claim-ph' }, img || el('span', { class: 'claim-ph-type', text: (OUT_EXT[p.mime] || 'photo').toUpperCase() })),
        p.state === 'uploading' ? el('div', { class: 'claim-bar' }, el('span', { style: `width:${Math.round((p.progress || 0) * 100)}%` })) : null,
        el('p', { class: `small ${p.state === 'failed' ? 'err' : 'muted'}`, 'data-testid': 'claim-photo-status', text: stateText }),
        el('p', { class: 'tiny muted claim-ph-name', text: p.name }),
        el('div', { class: 'claim-ph-act' },
          p.state === 'failed' && p.retry ? el('button', { type: 'button', class: 'textlink', 'data-testid': 'claim-photo-retry', text: 'Try again', onclick: () => upload(p) }) : null,
          el('button', { type: 'button', class: 'textlink danger', 'data-testid': 'claim-photo-remove', 'aria-label': `Remove ${p.name}`, text: 'Remove', disabled: p.state === 'removing', onclick: () => remove(p) })));
    }
    let running = 0; const waiting = [];
    async function upload(p) {
      if (running >= 2) { if (!waiting.includes(p)) waiting.push(p); p.state = 'waiting'; p.progress = 0; paintPhotos(); return; }
      running++; p.state = 'uploading'; p.progress = 0; p.error = ''; paintPhotos();
      let last = 0;
      const r = await send(p, (f) => { p.progress = f; if (Date.now() - last > 120) { last = Date.now(); paintPhotos(); } });
      running--;
      if (state.photos.includes(p)) {
        if (r.ok) p.state = 'done'; else if (!r.aborted) { p.state = 'failed'; p.error = r.error; p.retry = !!r.retry; }
        paintPhotos();
      }
      const next = waiting.shift(); if (next && state.photos.includes(next)) upload(next);
    }
    async function remove(p) {
      if (p.xhr) p.xhr.abort();
      const i = waiting.indexOf(p); if (i >= 0) waiting.splice(i, 1);
      if (p.state === 'done') { // an uploaded photo that no report uses yet: deleted from storage
        p.state = 'removing'; paintPhotos();
        await X.authed(`/storage/v1/object/${BUCKET}`, { method: 'DELETE', body: { prefixes: [p.path] } }).catch(() => null);
      }
      state.photos = state.photos.filter((x) => x !== p);
      if (p.url) URL.revokeObjectURL(p.url);
      photoErr.textContent = ''; paintPhotos();
    }
    input.addEventListener('change', async () => {
      const files = [...input.files]; input.value = ''; photoErr.textContent = ''; err.textContent = '';
      const problems = [];
      for (const file of files) {
        if (state.photos.length >= MAX_PHOTOS) { problems.push(`You can add up to ${MAX_PHOTOS} photos.`); break; }
        const mime = await photoType(file);
        if (!mime) { problems.push(`“${file.name}” isn’t a photo we can use. Please choose JPEG, PNG, WebP or HEIC photos.`); continue; }
        if (file.size > (opts.max_photo_bytes || MAX_BYTES)) { problems.push(`“${file.name}” is larger than 15 MB.`); continue; }
        if (state.photos.some((x) => x.file.name === file.name && x.file.size === file.size && x.file.lastModified === file.lastModified)) continue; // chosen twice
        let url = null; try { url = URL.createObjectURL(file); } catch (e) { /* no preview */ }
        const p = { file, name: file.name, mime, size: file.size, path: `${opts.photo_folder}${newName(mime)}`, state: 'waiting', progress: 0, url };
        state.photos.push(p); upload(p);
      }
      photoErr.textContent = [...new Set(problems)].join(' ');
      paintPhotos();
    });
    const f = el('form', { class: 'card claim-form', novalidate: true, 'data-testid': 'claim-form', onsubmit: async (e) => {
      e.preventDefault(); err.textContent = '';
      const done = state.photos.filter((p) => p.state === 'done');
      const problem = !state.kind ? 'Choose what happened.'
        : !desc.value.trim() ? 'Please tell us what happened.'
          : busy() ? 'Please wait until your photos have uploaded.'
            : state.photos.some((p) => p.state === 'failed') ? 'One of your photos didn’t upload. Try it again or remove it.'
              : state.kind !== 'missing' && !done.length ? 'Please add at least one photo that shows the problem.' : null;
      if (problem) { err.textContent = problem; err.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
      submit.disabled = true; submit.textContent = 'Sending…';
      const r = await X.rpc('dc_book_claim_create', { p_order_id: orderId, p_kind: state.kind, p_description: desc.value.trim(), p_photos: done.map((p) => p.path) }).catch(() => null);
      if (!r || !r.ok) { submit.disabled = false; submit.textContent = 'Send my report'; err.textContent = X.plainErr(r, 'Your report couldn’t be sent. Please try again.'); return; }
      for (const p of state.photos) if (p.url) URL.revokeObjectURL(p.url);
      orderView(orderId, { submitted: true });
    } },
    el('div', { class: 'claim-step' }, el('h2', { text: '1. What happened?' }),
      windowNote(opts),
      el('div', { class: 'claim-kinds', role: 'radiogroup', 'aria-label': 'What happened?' }, radios)),
    el('div', { class: 'claim-step' }, el('h2', {}, el('label', { for: 'claim-desc', text: '2. Tell us what happened' })), desc, count),
    missingSec, photoSec, err,
    el('p', { class: 'small muted', text: 'Please keep the book and its packaging until we’ve answered. Replacements are free; nothing is charged here.' }),
    el('div', { class: 'actions' }, submit));
    paintKind();
    return f;
  }

  function route(ctx, { orderId }) {
    X = ctx;
    document.querySelectorAll('dialog[open]').forEach((d) => { d.dataset.force = '1'; d.close(); d.remove(); });
    return orderId ? orderView(orderId) : listView();
  }
  window.DcClaims = { route };
})();
