/* books.daycasion.com staff workspace: printed-book claims (Section 3 round 2). Routes:
 *   #/staff/claims                 the queue (filters: open / status, problem, event)
 *   #/staff/claims/order/<order>   the claims of one order (linked from the physical orders page)
 *   #/staff/claims/<claim id>      one claim: order facts (product, quantity, payment, environment, tracking), the
 *                                  customer's description and photos (signed with the staff member's own session; HEIC
 *                                  may not show in this browser: a download link instead), the investigation notes, the
 *                                  tracking / proof-of-delivery check (required before deciding a missing delivery),
 *                                  approve / deny with an optional message to the customer, Authorize replacement (an
 *                                  in-page confirmation; the server refuses anything it shouldn't), resolve.
 * Every action goes to a server function that refuses anyone without the 'hardcover_corrections' or 'gatherings' staff
 * scope (dc_admin_claim_*) and returns the claim's new state with the actions it allows now; the page redraws in place
 * (same place on the screen, other notes being typed kept). Nothing is refunded or charged from here. No browser dialogs. */
(function () {
  'use strict';
  if (window.DC_FRAMED) return;
  let X = null, seq = 0;
  const state = { show: 'open_only', kind: '', event: '', order: '' };
  const events = new Map(); // events seen so far: id -> { name, is_test }
  const el = (...a) => (X ? X.el(...a) : window.DcBooks.el(...a));
  const KIND = { damage: 'Damaged in delivery', defect: 'Printing defect', missing: 'Never arrived' };
  const STATUS = { open: 'Open', investigating: 'Investigating', approved: 'Approved', denied: 'Denied', resolved: 'Resolved' };
  const TYPE = (o) => (o.family === 'scrapbook' ? (o.event ? 'Gathering scrapbook' : 'ScrapCasion scrapbook') : o.family === 'biography' ? 'Keepsakes Life Story' : o.family === 'yir' ? 'Keepsakes Year in Review' : o.family || 'Book');
  const FORMAT = { hardcover: 'hardcover', softcover: 'softcover' };
  const PAY = { stripe: 'Paid by card (Stripe)', sponsored: 'Sponsored by the employer', replacement: 'Replacement (no charge)', store: 'App store purchase', comp: 'Complimentary', test: 'Test' };
  const POD = [['none', 'None'], ['signature', 'Signature'], ['photo', 'Photo'], ['gps', 'GPS location'], ['other', 'Other']];
  const ORDER_STATUS = { awaiting_files: 'Waiting for its print files', queued: 'Preparing print files', generating: 'Preparing print files', print_ready: 'Ready for the printer',
    submitted: 'At the printer', in_production: 'Being printed', shipped: 'Shipped', cancelled: 'Cancelled', refunded: 'Refunded', failed: 'Failed' };
  const when = (iso) => (iso ? new Date(iso).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');
  const day = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '');
  const tag = (text, cls) => el('span', { class: `stag ${cls || ''}`, text });
  const stTag = (s) => tag(STATUS[s] || s, s === 'approved' || s === 'resolved' ? 'resolved' : s === 'denied' ? 'not_applied' : '');
  const denied = (r) => r && (r.status === 401 || r.status === 403 || /DayCasion staff/.test((r.data && r.data.message) || ''));
  const safeUrl = (u) => (/^https:\/\//i.test(u || '') ? u : '');
  const loading = () => X.show(X.page(el('div', { class: 'center' }, el('div', { class: 'spinner', role: 'status', 'aria-label': 'Loading' }))));
  const backline = () => el('p', { class: 'backline' }, el('a', { class: 'backlink', href: '#/staff', text: 'Book Revision Requests' }), ' · ',
    el('a', { class: 'backlink', href: '#/staff/orders', text: 'Physical book orders' }), ' · ', el('a', { class: 'backlink', href: '#/staff/claims', text: 'Claims' }));
  function problem(title, text) {
    X.show(X.page(backline(), el('section', { class: 'card' }, el('h1', { text: title }), el('p', { class: 'muted', text }))));
  }
  const notStaff = () => problem('This area is for DayCasion staff', 'Sign in with a DayCasion staff account to see claims.');

  function route(ctx, { id, order }) {
    X = ctx; seq++;
    document.querySelectorAll('dialog[open]').forEach((d) => { d.dataset.force = '1'; d.close(); d.remove(); });
    if (order) { state.order = order; } else if (!id) state.order = '';
    document.title = 'Claims · DayCasion staff';
    return id ? detail(id) : list();
  }

  // ------------------------------------------------------------ the queue
  async function list(focus) {
    const my = seq;
    loading();
    const f = { limit: 200 };
    if (state.show === 'open_only') f.open_only = true; else if (state.show) f.status = state.show;
    if (state.kind) f.kind = state.kind;
    if (state.event) f.gathering_id = state.event;
    if (state.order) f.order_id = state.order;
    const r = await X.rpc('dc_admin_claims', { p_filter: f });
    if (my !== seq) return;
    if (denied(r)) return notStaff();
    if (!r.ok) return problem('We couldn\'t load the claims', X.plainErr(r, 'Please try again.'));
    const items = r.data.items || [];
    for (const i of items) if (i.event) events.set(i.event.id, i.event);
    const select = (key, testid, label, options) => {
      const s = el('select', { 'data-testid': testid, 'aria-label': label, onchange: () => { state[key] = s.value; seq++; list(testid); } },
        options.map(([v, t]) => el('option', { value: v, text: t, selected: state[key] === v })));
      return el('label', { class: 'field' }, el('span', { class: 'flabel', text: label }), s);
    };
    const evOpts = [['', 'Every event and order'], ...[...events.values()].sort((a, b) => a.name.localeCompare(b.name)).map((e) => [e.id, `${e.name}${e.is_test ? ' (test)' : ''}`])];
    const filters = el('form', { class: 'gform pofilters', 'data-testid': 'cl-filters', onsubmit: (e) => e.preventDefault() },
      select('show', 'cl-show', 'Show', [['open_only', 'Open claims (open, investigating, approved)'], ['', 'Every claim'], ...Object.entries(STATUS)]),
      select('kind', 'cl-kind', 'Problem', [['', 'Every problem'], ...Object.entries(KIND)]),
      select('event', 'cl-event', 'Event', evOpts));
    const row = (i) => el('tr', { 'data-testid': 'cl-row', 'data-id': i.id },
      el('td', { text: when(i.created_at) }),
      el('td', { text: i.deleted_account ? '(account deleted)' : i.customer || '—' }),
      el('td', { 'data-testid': 'cl-kind-cell', text: KIND[i.kind] || i.kind }),
      el('td', {}, el('div', { text: `${TYPE(i)} · ${FORMAT[i.format] || i.format}` }), el('div', { class: 'small muted', text: `${i.quantity || 1} cop${(i.quantity || 1) === 1 ? 'y' : 'ies'} · ${PAY[i.payment] || i.payment}` })),
      el('td', { text: i.event ? `${i.event.name}${i.event.is_test ? ' (test)' : ''}` : '—' }),
      el('td', { text: String(i.photos || 0) }),
      el('td', { 'data-testid': 'cl-status' }, stTag(i.status), i.kind === 'missing' ? el('div', { class: 'small muted', text: i.tracking_checked ? 'Tracking checked' : 'Tracking not checked yet' }) : null,
        i.replacement_order_id ? el('div', { class: 'small', text: `Replacement: ${ORDER_STATUS[i.replacement_status] || i.replacement_status}` }) : null),
      el('td', {}, el('a', { class: 'btn small', href: `#/staff/claims/${i.id}`, 'data-testid': 'cl-open', text: 'Open' })));
    X.show(X.page(backline(), el('section', { class: 'card' }, el('h1', { text: state.order ? 'Claims for one order' : 'Printed-book claims' }),
      el('p', { class: 'muted', text: 'Customers report damage, printing defects (with photos) and missing deliveries from books.daycasion.com. A missing delivery needs the tracking and proof-of-delivery check before it can be decided. Replacements are free reprints of the exact approved files and are only made when you authorize one. Nothing is refunded from here.' }),
      state.order ? el('p', { class: 'small' }, `Showing the claims of order ${state.order}. `, el('a', { href: '#/staff/claims', text: 'Show every claim' })) : null,
      filters,
      el('p', { class: 'small muted', 'data-testid': 'cl-count', text: `${items.length} claim${items.length === 1 ? '' : 's'} shown${r.data.total > items.length ? ` (the newest ${items.length} of ${r.data.total})` : ''}.` }),
      items.length ? el('div', { class: 'gtable-wrap' }, el('table', { class: 'gtable potable', 'data-testid': 'cl-table' },
        el('thead', {}, el('tr', {}, ['Reported', 'Customer', 'Problem', 'Book', 'Event', 'Photos', 'Status', ''].map((t) => el('th', { text: t })))),
        el('tbody', {}, items.map(row)))) : el('p', { class: 'muted', 'data-testid': 'cl-empty', text: 'No claims match these filters.' }))));
    if (focus) document.querySelector(`[data-testid=${focus}]`)?.focus();
  }

  // ------------------------------------------------------------ photos (signed with the staff member's session)
  // links already made are reused while they last (a redraw after an action shows the photos at once: nothing moves)
  const signedCache = new Map(); // path -> { url, until }
  const cachedUrl = (p) => { const x = signedCache.get(p); return x && x.until > Date.now() ? x.url : null; };
  async function signPhotos(paths) {
    const out = {}, need = [];
    for (const p of paths) { const u = cachedUrl(p); if (u) out[p] = u; else need.push(p); }
    if (!need.length) return out;
    const r = await X.authed('/storage/v1/object/sign/book-claims', { method: 'POST', body: { expiresIn: 900, paths: need } }).catch(() => null);
    if (r && r.ok && Array.isArray(r.data)) for (const x of r.data) if (x.signedURL) {
      out[x.path] = `${X.API}/storage/v1${x.signedURL.startsWith('/') ? '' : '/'}${x.signedURL}`;
      signedCache.set(x.path, { url: out[x.path], until: Date.now() + 600000 });
    }
    return out;
  }
  const fileName = (p) => p.split('/').pop();
  function enlarge(url, name) {
    let finished = false;
    const dlg = el('dialog', { class: 'dlg wide staff', 'aria-labelledby': 'clp-h', 'data-testid': 'cl-photo-dialog', closedby: 'none' });
    const img = el('img', { class: 'cl-big', alt: `Customer photo ${name}`, src: url, 'data-testid': 'cl-photo-big' });
    const fallback = el('p', { class: 'small', hidden: true, text: 'This browser can’t show this photo (HEIC photos only show in Safari). Download it to look at it.' });
    img.addEventListener('error', () => { img.hidden = true; fallback.hidden = false; });
    const close = el('button', { type: 'button', class: 'btn', text: 'Close', 'data-testid': 'cl-photo-close', onclick: () => { finished = true; dlg.close(); dlg.remove(); } });
    dlg.append(el('div', { class: 'dhead' }, el('h2', { id: 'clp-h', text: name })), el('div', { class: 'inner' }, img, fallback,
      el('div', { class: 'actions' }, el('a', { class: 'btn secondary', href: `${url}&download=${encodeURIComponent(name)}`, rel: 'noopener noreferrer', text: 'Download the original' }), close)));
    dlg.addEventListener('cancel', (e) => e.preventDefault());
    dlg.addEventListener('close', () => { if (!finished && dlg.isConnected) dlg.showModal(); });
    document.body.append(dlg); dlg.showModal(); close.focus();
  }

  // ------------------------------------------------------------ an in-page confirmation (stays open until its buttons)
  function confirmReplacement(c) {
    return new Promise((resolve) => {
      let finished = false;
      const q = c.order.quantity || 1;
      const dlg = el('dialog', { class: 'dlg staff gmodal', 'aria-labelledby': 'clr-h', 'data-testid': 'cl-modal', closedby: 'none' });
      const qty = el('input', { type: 'number', min: 1, max: q, value: q, id: 'clr-qty', 'data-testid': 'cl-rep-qty' });
      const note = el('textarea', { rows: 3, maxlength: 2000, id: 'clr-note', 'data-testid': 'cl-rep-note' });
      const err = el('p', { class: 'err', role: 'alert', 'data-testid': 'cl-modal-error' });
      const okBtn = el('button', { type: 'submit', class: 'btn', text: 'Authorize the replacement', 'data-testid': 'cl-modal-ok' });
      const cancelBtn = el('button', { type: 'button', class: 'btn secondary', text: 'Cancel', 'data-testid': 'cl-modal-cancel', onclick: () => done(null) });
      const done = (v) => { finished = true; dlg.close(); dlg.remove(); resolve(v); };
      const env = c.order.environment === 'production' && c.order.live ? 'live (production printer)' : 'test (RPI sandbox: nothing is printed)';
      const form = el('form', { class: 'inner gform', novalidate: true, onsubmit: async (e) => {
        e.preventDefault(); err.textContent = '';
        const n = Number(qty.value);
        if (!Number.isInteger(n) || n < 1 || n > q) { err.textContent = `Choose 1 to ${q} ${q === 1 ? 'copy' : 'copies'} (never more than the original order).`; qty.focus(); return; }
        if (!note.value.trim()) { err.textContent = 'Say why a replacement is being sent (the note is kept with the claim).'; note.focus(); return; }
        okBtn.disabled = true; cancelBtn.disabled = true; okBtn.textContent = 'Working…';
        const r = await X.rpc('dc_admin_claim_authorize_replacement', { p_claim: c.id, p_note: note.value.trim(), p_quantity: n }).catch(() => null);
        okBtn.disabled = false; cancelBtn.disabled = false; okBtn.textContent = 'Authorize the replacement';
        if (!r || !r.ok) { err.textContent = X.plainErr(r, 'The replacement couldn\'t be authorized. Please try again.'); return; } // the note stays
        done(r.data);
      } },
      el('p', { text: 'This sends the customer a FREE replacement print:' }),
      el('ul', { class: 'cl-terms', 'data-testid': 'cl-rep-terms' },
        el('li', { text: 'printed from the exact approved files of the original order (they are copied and checked, never remade);' }),
        el('li', { text: `in the same environment as the original: ${env};` }),
        el('li', { text: `${q === 1 ? '1 copy' : `up to ${q} copies (the original quantity)`}, shipped to the original address;` }),
        el('li', { text: 'no automatic charge and no refund: nothing is charged to or refunded to anyone.' })),
      el('label', { class: 'field', for: 'clr-qty' }, el('span', { class: 'flabel', text: 'Copies' }), qty),
      el('label', { class: 'field', for: 'clr-note' }, el('span', { class: 'flabel', text: 'Why a replacement is being sent (kept with the claim)' }), note),
      err, el('div', { class: 'actions' }, cancelBtn, okBtn));
      dlg.append(el('div', { class: 'dhead' }, el('h2', { id: 'clr-h', text: 'Authorize a free replacement?' })), form);
      dlg.addEventListener('cancel', (e) => e.preventDefault());
      dlg.addEventListener('close', () => { if (!finished && !dlg.dataset.force && dlg.isConnected) dlg.showModal(); });
      document.body.append(dlg); dlg.showModal(); note.focus();
    });
  }

  // ------------------------------------------------------------ one claim
  const ACTION = { opened: 'Reported by the customer', note: 'Note', tracking_checked: 'Tracking / proof of delivery checked', approved: 'Approved', denied: 'Denied',
    resolved: 'Resolved', replacement_authorized: 'Replacement authorized', delivery_recorded: 'Delivery date recorded' };
  async function detail(id, keep) {
    const my = seq;
    if (!keep) loading();
    const r = await X.rpc('dc_admin_claim_detail', { p_claim: id });
    if (my !== seq) return;
    if (denied(r)) return notStaff();
    if (!r.ok) return problem('We couldn\'t load this claim', X.plainErr(r, 'Please try again.'));
    return draw(r.data, keep);
  }
  /** Where the page is and what is being typed (other forms), to come back to after a redraw. */
  function capture(drop) {
    // the section whose form was used, when it is on screen (it stays at the same height); else the one at the top
    const secs = [...document.querySelectorAll('[data-sec]')], own = drop && document.querySelector(`[data-sec="${drop}"]`);
    const ob = own && own.getBoundingClientRect();
    const at = (ob && ob.top < window.innerHeight && ob.bottom > 0 ? own : null)
      || secs.filter((s) => { const r = s.getBoundingClientRect(); return r.top <= 96 && r.bottom > 96; }).pop() || secs.find((s) => s.getBoundingClientRect().top > 96) || null;
    const drafts = {};
    document.querySelectorAll('[data-sec] textarea, [data-sec] input[type=text], [data-sec] select, [data-sec] input[type=radio]').forEach((i) => {
      if (i.closest(`[data-sec="${drop}"]`) || !i.dataset.testid) return;
      drafts[i.dataset.testid + (i.type === 'radio' ? `:${i.value}` : '')] = i.type === 'radio' ? i.checked : i.value;
    });
    return { sec: at?.dataset.sec || null, offset: at ? at.getBoundingClientRect().top : 0, y: window.scrollY, drafts, focusSec: drop };
  }
  function restore(k) {
    for (const [key, v] of Object.entries(k.drafts)) {
      const [tid, val] = key.split(':');
      const i = document.querySelector(`[data-testid="${tid}"]${val ? `[value="${val}"]` : ''}`);
      if (!i) continue;
      if (i.type === 'radio') i.checked = v; else i.value = v;
    }
    const s = k.sec && document.querySelector(`[data-sec="${k.sec}"]`);
    window.scrollTo(0, s ? window.scrollY + s.getBoundingClientRect().top - k.offset : k.y);
    const f = document.querySelector(`[data-sec="${k.focusSec}"] h2`) || document.querySelector('[data-sec="summary"] h1');
    if (f) { f.setAttribute('tabindex', '-1'); f.focus({ preventScroll: true }); }
  }
  async function act(c, sec, fn, args, errEl, btns) {
    btns.forEach((b) => { b.disabled = true; });
    const r = await X.rpc(fn, args).catch(() => null);
    if (denied(r)) return notStaff();
    if (!r || !r.ok) { btns.forEach((b) => { b.disabled = false; }); errEl.textContent = X.plainErr(r, 'That didn\'t work. Please try again.'); return; } // what was typed stays
    const k = capture(sec);
    draw(r.data, k);
  }
  function draw(c, keep) {
    document.title = `Claim: ${KIND[c.kind] || c.kind} · DayCasion staff`;
    const o = c.order || {}, s = o.shipment || {}, t = s.tracking, a = c.actions || {};
    const tUrl = t && safeUrl(t.url);
    const fact = (k, v, testid) => (v == null || v === '' ? null : [el('dt', { text: k }), el('dd', { 'data-testid': testid || null }, v)]);
    const env = o.environment === 'production' ? 'Production printer (RPI)' : o.environment === 'sandbox' ? 'RPI sandbox (nothing is printed)' : o.environment || '—';
    const summary = el('section', { class: 'card', 'data-sec': 'summary', 'data-testid': 'cl-detail', 'data-status': c.status },
      el('h1', { text: `${KIND[c.kind] || c.kind}` }),
      el('p', {}, stTag(c.status), ' ', o.live ? tag('Live') : tag('Test'), c.kind === 'missing' && !c.pod_check ? ' ' : null,
        c.kind === 'missing' && !c.pod_check ? tag('Tracking not checked yet', 'not_applied') : null),
      el('dl', { class: 'gfacts' }, [
        fact('Reported', when(c.created_at)),
        fact('Customer', c.customer?.deleted_account ? '(account deleted)' : [c.customer?.name, c.customer?.email].filter(Boolean).join(' · '), 'cl-customer'),
        c.closed_at ? fact('Closed', when(c.closed_at)) : null,
        c.decision ? fact('Decision', `${when(c.decision.at)}: ${c.decision.note || ''}`) : null,
        c.customer_message ? fact('Message to the customer', c.customer_message, 'cl-customer-message') : null,
      ].filter(Boolean).flat()),
      el('h2', { text: 'What the customer told us' }), el('p', { class: 'pre', 'data-testid': 'cl-description', text: c.description }));
    const order = el('section', { class: 'card', 'data-sec': 'order', 'data-testid': 'cl-order' }, el('h2', { text: 'The order' }),
      el('dl', { class: 'gfacts' }, [
        fact('Product', `${TYPE(o)} · ${FORMAT[o.format] || o.format}${o.pages ? ` · ${o.pages} pages` : ''}`, 'cl-product'),
        fact('Quantity', String(o.quantity || 1), 'cl-quantity'),
        fact('Payment', PAY[o.payment] || o.payment, 'cl-payment'),
        fact('Environment', `${o.live ? 'Live' : 'Test'} · ${env}`, 'cl-env'),
        o.event ? fact('Event', `${o.event.name}${o.event.is_test ? ' (test event)' : ''}`) : null,
        fact('Order status', ORDER_STATUS[o.status] || o.status),
        fact('Shipment', [s.status, s.shipped_at ? `shipped ${when(s.shipped_at)}` : null, s.vendor_order_id ? `printer order ${s.vendor_order_id}` : null, s.delivery_state ? `to ${s.delivery_state}` : null].filter(Boolean).join(' · ')),
        // Round 7: the confirmed delivery (RPI sends none: staff record it from the carrier's tracking, below)
        'delivered_at' in s ? fact('Delivered', s.delivered_at ? `${day(s.delivered_at)} (recorded from the carrier's tracking)` : 'Not recorded yet', 'cl-delivered-at') : null,
        s.damage_window_ends_at ? fact('Damage / defect reports until', `${day(s.damage_window_ends_at)}${s.delivered_at ? ' (30 days after delivery)' : ' (no delivery recorded: the 60-day print-file period)'}`, 'cl-damage-window') : null,
        fact('Tracking', t && (t.number || tUrl) ? el('span', {}, tUrl ? el('a', { href: tUrl, target: '_blank', rel: 'noopener noreferrer', 'data-testid': 'cl-tracking-link', text: t.number || 'Track the parcel' }) : t.number,
          t.carrier ? ` (${t.carrier})` : '') : 'No carrier tracking', 'cl-tracking'),
        fact('Print files', o.print_files_removed_at ? `Removed ${when(o.print_files_removed_at)}` : `${o.print_files} kept`),
        fact('Order', el('span', {}, o.id, ' ', el('a', { href: '#/staff/orders', text: 'Physical book orders' }))),
        c.replacement ? fact('Replacement', `${ORDER_STATUS[c.replacement.status] || c.replacement.status} · ${c.replacement.quantity} cop${c.replacement.quantity === 1 ? 'y' : 'ies'} · order ${c.replacement.order_id}`, 'cl-replacement') : null,
      ].filter(Boolean).flat()));
    // photos
    const photos = c.photos || [];
    const grid = el('div', { class: 'cl-photos', 'data-testid': 'cl-photos' });
    const photoSec = el('section', { class: 'card', 'data-sec': 'photos' }, el('h2', { text: `Photos (${photos.length})` }),
      c.photos_removed_at ? el('p', { class: 'muted', text: `The photos were removed ${when(c.photos_removed_at)} (60 days after the claim closed).` })
        : photos.length ? grid : el('p', { class: 'muted', text: 'No photos.' }));
    const fill = (urls, final) => grid.replaceChildren(...photos.map((p) => {
        const u = urls[p], name = fileName(p);
        if (!u && !final) return el('div', { class: 'cl-photo-wrap' }, el('div', { class: 'cl-photo', 'aria-hidden': 'true' }), el('span', { class: 'small muted', text: 'Loading…' }));
        if (!u) return el('div', { class: 'cl-photo-wrap' }, el('div', { class: 'cl-photo', 'data-testid': 'cl-photo' }, el('p', { class: 'small err', text: `${name}: couldn't be opened.` })));
        const img = el('img', { alt: `Customer photo ${name}`, src: u, 'data-testid': 'cl-photo-img' });
        const tile = el('button', { type: 'button', class: 'cl-photo', 'data-testid': 'cl-photo', 'data-name': name, 'aria-label': `Enlarge ${name}`, onclick: () => enlarge(u, name) }, img);
        img.addEventListener('error', () => img.replaceWith(el('span', { class: 'cl-nopreview', 'data-testid': 'cl-photo-fallback', text: `${name.split('.').pop().toUpperCase()} photo: no preview in this browser` })));
        return el('div', { class: 'cl-photo-wrap' }, tile,
          el('a', { class: 'small', href: `${u}&download=${encodeURIComponent(name)}`, rel: 'noopener noreferrer', 'data-testid': 'cl-photo-download', text: `Download ${name}` }));
      }));
    // same-size placeholders first (or the photos at once when their links are known), so the page doesn't move
    const known = Object.fromEntries(photos.map((p) => [p, cachedUrl(p)]).filter(([, u]) => u));
    fill(known, false);
    if (Object.keys(known).length < photos.length) signPhotos(photos).then((urls) => fill(urls, true));
    // history
    const history = el('section', { class: 'card', 'data-sec': 'history' }, el('h2', { text: 'Investigation' }),
      el('ul', { class: 'ghistory', 'data-testid': 'cl-history' }, (c.investigation || []).map((e) => el('li', {},
        el('strong', { text: ACTION[e.action] || e.action }), ` · ${when(e.at)}${e.by === 'customer' ? ' · customer' : ''}`,
        e.action === 'tracking_checked' ? el('div', { class: 'small', text: [`Delivered: ${e.delivered ? 'yes' : 'no'}`, e.carrier_status ? `carrier: ${e.carrier_status}` : null,
          `proof of delivery: ${(POD.find(([v]) => v === e.proof_of_delivery) || [0, e.proof_of_delivery])[1]}`].filter(Boolean).join(' · ') }) : null,
        e.action === 'delivery_recorded' && e.delivered_at ? el('div', { class: 'small', text: `Delivered ${day(e.delivered_at)}${e.previous_delivered_at ? ` (was ${day(e.previous_delivered_at)})` : ''}` }) : null,
        e.quantity && e.action === 'replacement_authorized' ? el('div', { class: 'small', text: `${e.quantity} cop${e.quantity === 1 ? 'y' : 'ies'} · order ${e.replacement_order_id}` }) : null,
        e.note ? el('div', { class: 'small pre', text: e.note }) : null))));
    const sections = [summary, order, photoSec, history];
    // a note
    if (a.note) {
      const note = el('textarea', { rows: 3, maxlength: 2000, id: 'cl-note', 'data-testid': 'cl-note' });
      const err = el('p', { class: 'err', role: 'alert', 'data-testid': 'cl-note-error' });
      const btn = el('button', { type: 'submit', class: 'btn secondary', text: 'Add note', 'data-testid': 'cl-note-add' });
      sections.push(el('section', { class: 'card', 'data-sec': 'note' }, el('h2', { text: 'Add an investigation note' }),
        el('form', { class: 'gform', novalidate: true, onsubmit: (e) => { e.preventDefault(); err.textContent = '';
          if (!note.value.trim()) { err.textContent = 'Write the note first.'; note.focus(); return; }
          act(c, 'note', 'dc_admin_claim_note', { p_claim: c.id, p_note: note.value.trim() }, err, [btn]); } },
        el('label', { class: 'field', for: 'cl-note' }, el('span', { class: 'flabel', text: 'Note (staff only; the customer never sees it)' }), note), err, el('div', { class: 'actions' }, btn))));
    }
    // the tracking / proof-of-delivery check
    if (a.tracking_check) {
      const yes = el('input', { type: 'radio', name: 'cl-delivered', value: 'yes', 'data-testid': 'cl-delivered' });
      const no = el('input', { type: 'radio', name: 'cl-delivered', value: 'no', 'data-testid': 'cl-delivered' });
      const carrier = el('input', { type: 'text', maxlength: 200, id: 'cl-carrier', 'data-testid': 'cl-carrier', placeholder: 'For example: Delivered, front door' });
      const pod = el('select', { id: 'cl-pod', 'data-testid': 'cl-pod' }, POD.map(([v, l]) => el('option', { value: v, text: l })));
      const pnote = el('textarea', { rows: 2, maxlength: 2000, id: 'cl-pod-note', 'data-testid': 'cl-pod-note' });
      const err = el('p', { class: 'err', role: 'alert', 'data-testid': 'cl-pod-error' });
      const btn = el('button', { type: 'submit', class: 'btn secondary', text: 'Record the check', 'data-testid': 'cl-pod-save' });
      sections.push(el('section', { class: 'card', 'data-sec': 'tracking', 'data-testid': 'cl-pod-form' }, el('h2', { text: 'Tracking and proof of delivery' }),
        a.missing_needs_tracking_check ? el('p', { class: 'note', 'data-testid': 'cl-pod-required', text: 'Required before this missing delivery can be approved or denied: check the carrier’s tracking and proof of delivery, then record what it shows.' })
          : c.pod_check ? el('p', { class: 'small muted', text: `Last checked ${when(c.pod_check.at)}: delivered ${c.pod_check.delivered ? 'yes' : 'no'}.` }) : el('p', { class: 'small muted', text: 'Optional for damage and defects.' }),
        t && (t.number || tUrl) ? el('p', { class: 'small' }, 'Tracking: ', tUrl ? el('a', { href: tUrl, target: '_blank', rel: 'noopener noreferrer', text: t.number || 'Track the parcel' }) : t.number) : null,
        el('form', { class: 'gform', novalidate: true, onsubmit: (e) => { e.preventDefault(); err.textContent = '';
          if (!yes.checked && !no.checked) { err.textContent = 'Say whether the carrier shows the book as delivered.'; return; }
          act(c, 'tracking', 'dc_admin_claim_tracking_check', { p_claim: c.id, p: { delivered: yes.checked, carrier_status: carrier.value.trim() || null, proof_of_delivery: pod.value, note: pnote.value.trim() || null } }, err, [btn]); } },
        el('fieldset', { class: 'radios' }, el('legend', { class: 'flabel', text: 'Does the carrier show it as delivered?' }),
          el('label', { class: 'check' }, yes, ' Yes, delivered'), el('label', { class: 'check' }, no, ' No, not delivered')),
        el('label', { class: 'field', for: 'cl-carrier' }, el('span', { class: 'flabel', text: 'Carrier status' }), carrier),
        el('label', { class: 'field', for: 'cl-pod' }, el('span', { class: 'flabel', text: 'Proof of delivery the carrier has' }), pod),
        el('label', { class: 'field', for: 'cl-pod-note' }, el('span', { class: 'flabel', text: 'Note (staff only)' }), pnote), err, el('div', { class: 'actions' }, btn))));
    }
    // Round 7: record the confirmed delivery (from the carrier's tracking; audited). Damage and printing-defect claims are
    // accepted within 30 days of delivery: it must be recorded before such a claim can be approved.
    if (a.record_delivery) {
      const date = el('input', { type: 'date', id: 'cl-deliv-date', 'data-testid': 'cl-deliv-date', max: new Date().toISOString().slice(0, 10),
        value: s.delivered_at ? new Date(s.delivered_at).toISOString().slice(0, 10) : '' });
      const dsrc = el('input', { type: 'text', maxlength: 500, id: 'cl-deliv-note', 'data-testid': 'cl-deliv-note', placeholder: 'For example: USPS tracking shows delivered, front door' });
      const err = el('p', { class: 'err', role: 'alert', 'data-testid': 'cl-deliv-error' });
      const btn = el('button', { type: 'submit', class: 'btn secondary', text: s.delivered_at ? 'Correct the delivery date' : 'Record the delivery date', 'data-testid': 'cl-deliv-save' });
      sections.push(el('section', { class: 'card', 'data-sec': 'delivery', 'data-testid': 'cl-delivery' }, el('h2', { text: 'Delivery date' }),
        el('p', { class: 'small muted', text: 'The printer (RPI) sends no delivery event. Check the carrier’s tracking and record the date it shows as delivered: damage and printing-defect claims are accepted within 30 days of delivery, and the print files are kept at least until then.' }),
        el('form', { class: 'gform', novalidate: true, onsubmit: async (e) => { e.preventDefault(); err.textContent = '';
          if (!date.value) { err.textContent = 'Enter the delivery date.'; date.focus(); return; }
          if (!dsrc.value.trim()) { err.textContent = 'Say where the delivery date comes from (for example the carrier’s tracking page).'; dsrc.focus(); return; }
          btn.disabled = true;
          const r = await X.rpc('dc_admin_shipment_delivered', { p_order_id: o.id, p_delivered_at: new Date(`${date.value}T00:00:00`).toISOString(), p_note: dsrc.value.trim() }).catch(() => null);
          if (denied(r)) return notStaff();
          if (!r || !r.ok) { btn.disabled = false; err.textContent = X.plainErr(r, 'That didn\'t work. Please try again.'); return; }
          detail(c.id, capture('delivery')); } },
          el('label', { class: 'field', for: 'cl-deliv-date' }, el('span', { class: 'flabel', text: 'Delivered on (from the carrier’s tracking)' }), date),
          el('label', { class: 'field', for: 'cl-deliv-note' }, el('span', { class: 'flabel', text: 'Source (staff only, kept with the order)' }), dsrc), err, el('div', { class: 'actions' }, btn))));
    }
    // approve / deny
    if (['open', 'investigating'].includes(c.status)) {
      const can = a.approve || a.deny;
      const dnote = el('textarea', { rows: 2, maxlength: 2000, id: 'cl-decide-note', 'data-testid': 'cl-decide-note' });
      const msg = el('textarea', { rows: 2, maxlength: 1000, id: 'cl-decide-msg', 'data-testid': 'cl-decide-msg' });
      const err = el('p', { class: 'err', role: 'alert', 'data-testid': 'cl-decide-error' });
      const ap = el('button', { type: 'button', class: 'btn', text: 'Approve', 'data-testid': 'cl-approve', disabled: !a.approve || !!a.approve_blocker });
      const dn = el('button', { type: 'button', class: 'btn danger', text: 'Deny', 'data-testid': 'cl-deny', disabled: !a.deny });
      const go = (decision) => { err.textContent = '';
        if (!dnote.value.trim()) { err.textContent = 'Say why (the note is kept with the claim).'; dnote.focus(); return; }
        act(c, 'decide', 'dc_admin_claim_decide', { p_claim: c.id, p_decision: decision, p_note: dnote.value.trim(), p_customer_message: msg.value.trim() || null }, err, [ap, dn]); };
      ap.addEventListener('click', () => go('approve')); dn.addEventListener('click', () => go('deny'));
      sections.push(el('section', { class: 'card', 'data-sec': 'decide' }, el('h2', { text: 'Decision' }),
        !can && a.missing_needs_tracking_check ? el('p', { class: 'err', 'data-testid': 'cl-decide-blocked', text: 'Record the tracking and proof-of-delivery check above before deciding a missing delivery.' }) : null,
        a.approve_blocker ? el('p', { class: 'note', 'data-testid': 'cl-approve-blocked', text: a.approve_blocker }) : null,
        el('form', { class: 'gform', novalidate: true, onsubmit: (e) => e.preventDefault() },
          el('label', { class: 'field', for: 'cl-decide-note' }, el('span', { class: 'flabel', text: 'Why (staff only, kept with the claim)' }), dnote),
          el('label', { class: 'field', for: 'cl-decide-msg' }, el('span', { class: 'flabel', text: 'Message to the customer (optional; shown on their report)' }), msg),
          err, el('div', { class: 'actions' }, ap, dn)),
        el('p', { class: 'small muted', text: 'Approving doesn’t send anything by itself: authorize a replacement, or resolve the claim, afterwards. Nothing is refunded automatically.' })));
    }
    // replacement
    if (c.status === 'approved' || c.replacement) {
      const err = el('p', { class: 'err', role: 'alert', 'data-testid': 'cl-rep-error' });
      const btn = el('button', { type: 'button', class: 'btn', text: 'Authorize replacement…', 'data-testid': 'cl-authorize', disabled: !a.authorize_replacement });
      btn.addEventListener('click', async () => {
        err.textContent = '';
        const res = await confirmReplacement(c);
        if (!res) return;
        draw(res, capture('replacement'));
      });
      sections.push(el('section', { class: 'card', 'data-sec': 'replacement' }, el('h2', { text: 'Replacement print' }),
        c.replacement ? el('p', { 'data-testid': 'cl-rep-done', text: `A free replacement was authorized: order ${c.replacement.order_id}, ${c.replacement.quantity} cop${c.replacement.quantity === 1 ? 'y' : 'ies'}, ${ORDER_STATUS[c.replacement.status] || c.replacement.status}.` })
          : el('p', { class: 'muted', text: 'A free reprint of the exact approved files, in the same environment as the original. Only when you authorize it; never automatic.' }),
        !a.authorize_replacement && a.authorize_replacement_blocker && !c.replacement ? el('p', { class: 'small err', 'data-testid': 'cl-rep-blocker', text: a.authorize_replacement_blocker }) : null,
        c.replacement ? null : el('div', { class: 'actions' }, btn), err));
    }
    // resolve
    if (a.resolve) {
      const rnote = el('textarea', { rows: 2, maxlength: 2000, id: 'cl-resolve-note', 'data-testid': 'cl-resolve-note' });
      const msg = el('textarea', { rows: 2, maxlength: 1000, id: 'cl-resolve-msg', 'data-testid': 'cl-resolve-msg' });
      const err = el('p', { class: 'err', role: 'alert', 'data-testid': 'cl-resolve-error' });
      const btn = el('button', { type: 'submit', class: 'btn secondary', text: 'Mark resolved', 'data-testid': 'cl-resolve' });
      sections.push(el('section', { class: 'card', 'data-sec': 'resolve' }, el('h2', { text: 'Resolve' }),
        el('form', { class: 'gform', novalidate: true, onsubmit: (e) => { e.preventDefault(); err.textContent = '';
          if (!rnote.value.trim()) { err.textContent = 'Say how it was resolved (the note is kept with the claim).'; rnote.focus(); return; }
          act(c, 'resolve', 'dc_admin_claim_resolve', { p_claim: c.id, p_note: rnote.value.trim(), p_customer_message: msg.value.trim() || null }, err, [btn]); } },
        el('label', { class: 'field', for: 'cl-resolve-note' }, el('span', { class: 'flabel', text: 'How it was resolved (staff only)' }), rnote),
        el('label', { class: 'field', for: 'cl-resolve-msg' }, el('span', { class: 'flabel', text: 'Message to the customer (optional)' }), msg), err, el('div', { class: 'actions' }, btn))));
    }
    const view = X.page(backline(), ...sections);
    if (keep) { X.refreshShow(view); restore(keep); } else X.show(view);
  }

  // the staff landing page and the orders page link here
  function landingLink() {
    const a = document.querySelector('[data-testid=staff-orders]');
    if (!a || document.querySelector('[data-testid=staff-claims]')) return;
    a.closest('p').after(el('p', { class: 'small' }, el('a', { href: '#/staff/claims', 'data-testid': 'staff-claims', text: 'Printed-book claims' }),
      ' (damage, printing defects and missing deliveries reported by customers)'));
  }
  window.DcStaffClaims = { route, landingLink };
})();
