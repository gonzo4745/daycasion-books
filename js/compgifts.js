/* books.daycasion.com staff workspace, Round 8 (Section 5): Complimentary Gifts (DayCasion ADMINISTRATORS only). Routes
 * #/staff/gifts (issue a gift, every gift with filters and counts) and #/staff/gifts/<gift id> (one gift: its code, dates,
 * recipient, scrapbook, book, tracking, RPI cost, copies, history; revoke an unredeemed code). Each gift is one
 * personalized ScrapCasion hardcover (up to 50 pages, printing and standard shipping included) redeemable ONCE with its
 * GIFT-XXXX-XXXX code until it expires; it is funded by the administrator's audited waiver: no invoice, no payment, no
 * revenue. Every call goes to dc_admin_comp_gift_issue / dc_admin_comp_gifts / dc_admin_comp_gift_revoke, which refuse
 * everyone who isn't an administrator ("This area is for DayCasion administrators."); this page then shows only that
 * refusal. Only these functions return the code, so it can be copied again later. No browser dialogs are used.
 * RPI production gate (Dec 2026): every gift book is HELD until the administrator decides (dc_admin_rpi_printing):
 * "Authorize real printing" (step 1: a note; the worker fetches RPI's PRODUCTION price; step 2: type the last 4
 * characters of the gift code and PRINT), "Send to the RPI sandbox (test)", or "Cancel authorization". The status,
 * the price, the proof, RPI's order and the tracking are shown on the gift's page; waiting books are listed first. */
(function () {
  'use strict';
  if (window.DC_FRAMED) return;
  let X = null, seq = 0;
  const state = { status: '', q: '' };
  const DENIED = 'This area is for DayCasion administrators.';
  const STATUS = { issued: 'Issued (not redeemed)', redeemed: 'Redeemed', expired: 'Expired', fulfilled: 'Fulfilled (shipped)', revoked: 'Revoked' };
  const FILTERS = [['', 'Every gift'], ['issued', 'Issued (not redeemed)'], ['redeemed', 'Redeemed'], ['expired', 'Expired'], ['fulfilled', 'Fulfilled (shipped)'], ['revoked', 'Revoked']];
  const ORDER = { approved: 'Approved', queued: 'Preparing print files', generating: 'Preparing print files', print_ready: 'Ready for the printer', submitted: 'At the printer',
    in_production: 'Being printed', shipped: 'Shipped', cancelled: 'Cancelled', refunded: 'Refunded', failed: 'Failed' };
  const STATE = { in_progress: 'In progress (not ordered yet)', ordered: 'Book ordered', forfeited: 'Expired (not ordered in time)' };
  const ACTION = { complimentary_gift_issued: 'Gift issued (administrator waiver)', complimentary_gift_revoked: 'Code revoked', sponsorship_active: 'Book funded (waiver)',
    sponsorship_inactive: 'Funding inactive', joined: 'Redeemed (recipient registered)', scrapbook_started: 'Scrapbook started', sponsored_redeemed: 'Gift book ordered',
    reminder_queued: 'Reminder email queued', gift_redemption_forfeited: 'Expired (book not ordered in time)', attendee_removed: 'Recipient access removed',
    gift_reinstated: 'Gift reinstated (verified DayCasion error)', order_cancelled: 'Order cancelled before printing', cleaned_up: 'Scrapbook removed after the deadline',
    retained_subscriber: 'Kept (subscriber)', order_released: 'Held book released to printing', staff_alerted: 'DayCasion support alerted',
    rpi_production_requested: 'Real printing requested', rpi_production_price_refresh: 'New RPI price requested', rpi_production_estimated: 'RPI production price received',
    rpi_production_refused_cost: 'Real printing refused: RPI price over the limit', rpi_production_authorized: 'Real printing authorized',
    rpi_production_authorization_cancelled: 'Real printing authorization cancelled', rpi_production_authorization_expired: 'Real printing authorization expired',
    rpi_sandbox_released: 'Sent to the RPI sandbox (test)', rpi_production_submitting: 'Being sent to RPI (production)', rpi_production_submitted: 'Accepted by RPI (production)',
    rpi_production_submission_failed: 'Sending to RPI (production) failed', rpi_production_reconciled_found: 'Checked with RPI: it has the order',
    rpi_production_reconciled_not_found: 'Checked with RPI: it has no such order', rpi_production_released_again: 'Released to send once more' };
  const MESSAGE = 'You\'ve received a ScrapCasion gift! Create your own personalized hardcover scrapbook, with complimentary printing and standard shipping included.';
  const el = (...a) => X.el(...a);
  const usd = (n) => (n == null || n === '' || Number.isNaN(Number(n)) ? null : `$${Number(n).toFixed(2)}`);
  const cents = (c) => (c == null ? '' : `$${(Number(c) / 100).toFixed(2)}`);
  const when = (iso, tz) => (iso ? new Date(iso).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: tz || undefined, timeZoneName: tz ? 'short' : undefined }) : '');
  const day = (iso, tz) => (iso ? new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric', timeZone: tz || undefined }) : '');
  /** The last day of a window that ends at `iso` (midnight after it, in the program's time zone). */
  const lastDay = (iso, tz) => (iso ? day(new Date(Date.parse(iso) - 1000).toISOString(), tz) : '');
  const denied = (r) => r && (r.status === 401 || r.status === 403 || (r.data && r.data.message) === DENIED || r.data?.code === '42501');
  const loading = () => X.show(X.page(el('div', { class: 'center' }, el('div', { class: 'spinner', role: 'status', 'aria-label': 'Loading' }))));
  const tag = (s) => el('span', { class: `stag cgs-${s}`, 'data-testid': 'cg-status', text: STATUS[s] || s });
  const backline = () => el('p', { class: 'backline' }, el('a', { class: 'backlink', href: '#/staff', text: 'Book Revision Requests' }), ' · ',
    el('a', { class: 'backlink', href: '#/staff/gatherings', text: 'Gatherings' }), ' · ', el('a', { class: 'backlink', href: '#/staff/orders', 'data-testid': 'cg-orders-link', text: 'Physical book orders' }));
  function refusal(text) {
    X.show(X.page(el('section', { class: 'card narrow', 'data-testid': 'cg-denied' }, el('h1', { text: 'Complimentary Gifts' }), el('p', { text }),
      el('div', { class: 'actions' }, el('a', { class: 'btn', href: '#/', text: 'My Keepsakes' })))));
  }
  function problem(title, text) {
    X.show(X.page(backline(), el('section', { class: 'card', 'data-testid': 'cg-problem' }, el('h1', { text: title }), el('p', { class: 'muted', text }),
      el('div', { class: 'actions' }, el('a', { class: 'btn', href: '#/staff/gifts', text: 'Complimentary Gifts' })))));
  }

  function route(ctx, { id }) {
    X = ctx; seq++;
    document.querySelectorAll('dialog[open]').forEach((d) => { d.dataset.force = '1'; d.close(); d.remove(); });
    document.title = 'Complimentary Gifts · DayCasion administration';
    return id ? detail(id) : list();
  }

  // ------------------------------------------------------------ copying (the clipboard, else the text selected to copy)
  async function copyText(text, status) {
    let ok = false;
    try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); ok = true; } } catch (e) { ok = false; }
    if (!ok) {
      const t = el('textarea', { class: 'cg-offscreen', 'aria-hidden': 'true' }); t.value = text; document.body.append(t); t.select();
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      t.remove();
    }
    if (status) status.textContent = ok ? 'Copied.' : 'Select the code and copy it (Ctrl+C or ⌘C).';
    return ok;
  }
  const codeBox = (code, testid) => {
    const status = el('span', { class: 'small muted', role: 'status', 'data-testid': `${testid}-copied` });
    return el('div', { class: 'cg-codebox' }, el('code', { class: 'cg-code', 'data-testid': testid, text: code }),
      el('button', { type: 'button', class: 'btn secondary gsmall', text: 'Copy code', 'data-testid': `${testid}-copy`, onclick: () => copyText(code, status) }), status);
  };
  /** The print-friendly gift card (the page prints only this card while it is shown) and its text to copy. */
  function giftCard(g, message) {
    const by = day(g.expires_at, g.program?.time_zone);
    // where recipients redeem (owner, 30 Nov 2026): always DayCasion.com and its “Redeem Your Gift” button
    const how = `To redeem your gift by ${by}, go to DayCasion.com, select “Redeem Your Gift” and enter your gift code.`;
    const text = `${message}\n\nYour gift code: ${g.code}\n${how}\nQuestions? info@daycasion.com`;
    const status = el('span', { class: 'small muted', role: 'status', 'data-testid': 'cg-card-copied' });
    return el('div', { class: 'cg-cardwrap' },
      el('div', { class: 'cgcard', 'data-testid': 'cg-card' }, el('p', { class: 'cgcard-msg', text: message }),
        el('p', { class: 'cgcard-label', text: 'Your gift code' }), el('p', { class: 'cgcard-code', text: g.code }),
        el('p', { class: 'cgcard-how', text: how }),
        el('p', { class: 'cgcard-help', text: 'Questions? info@daycasion.com' })),
      el('div', { class: 'actions' }, el('button', { type: 'button', class: 'btn secondary', text: 'Copy the card text', 'data-testid': 'cg-copy-card', onclick: () => copyText(text, status) }), status),
      el('p', { class: 'small muted', text: 'To print the card, print this page (only the card is printed).' }));
  }

  // ------------------------------------------------------------ an in-page dialog with a required note
  function ask({ title, text = [], noteLabel, ok, run, missing, cancelText = 'Keep the code' }) {
    return new Promise((resolve) => {
      let finished = false;
      const dlg = el('dialog', { class: 'dlg staff gmodal', 'aria-labelledby': 'cg-h', 'data-testid': 'cg-modal', closedby: 'none' });
      const note = el('textarea', { rows: 3, maxlength: 500, id: 'cg-mnote', 'data-testid': 'cg-modal-note' });
      const err = el('p', { class: 'err', role: 'alert', 'data-testid': 'cg-modal-error' });
      const okBtn = el('button', { type: 'submit', class: 'btn danger', text: ok, 'data-testid': 'cg-modal-ok' });
      const cancelBtn = el('button', { type: 'button', class: 'btn secondary', text: cancelText, 'data-testid': 'cg-modal-cancel', onclick: () => done(null) });
      const done = (v) => { finished = true; dlg.close(); dlg.remove(); resolve(v); };
      const form = el('form', { class: 'inner gform', novalidate: true, onsubmit: async (e) => {
        e.preventDefault(); err.textContent = '';
        if (!note.value.trim()) { err.textContent = missing; note.focus(); return; }
        okBtn.disabled = true; cancelBtn.disabled = true; okBtn.textContent = 'Working…';
        let res; try { res = await run(note.value.trim()); } catch (e2) { res = { error: 'That didn\'t work. Please try again.' }; }
        okBtn.disabled = false; cancelBtn.disabled = false; okBtn.textContent = ok;
        if (res && res.error) { err.textContent = res.error; return; }
        done(res);
      } }, ...text.filter(Boolean).map((t) => el('p', { text: t })),
      el('label', { class: 'field', for: 'cg-mnote' }, el('span', { class: 'flabel', text: noteLabel }), note), err, el('div', { class: 'actions' }, cancelBtn, okBtn));
      dlg.append(el('div', { class: 'dhead' }, el('h2', { id: 'cg-h', text: title })), form);
      dlg.addEventListener('cancel', (e) => e.preventDefault());
      dlg.addEventListener('close', () => { if (!finished && !dlg.dataset.force && dlg.isConnected) dlg.showModal(); });
      document.body.append(dlg); dlg.showModal(); note.focus();
    });
  }
  async function revoke(g) {
    const res = await ask({ title: 'Revoke this gift code?', ok: 'Revoke the code', noteLabel: 'Why it is revoked (kept in the gift\'s history)',
      missing: 'Enter a note: why this gift code is being revoked.',
      text: [`${g.code}${g.reference ? ` (${g.reference})` : ''}: not redeemed.`, 'The code stops working at once: anyone who enters it is told it is no longer valid. This can\'t be undone (issue a new gift instead).'],
      run: async (note) => { const x = await X.rpc('dc_admin_comp_gift_revoke', { p_gift_id: g.gift_id, p_note: note });
        return x.ok ? { data: x.data } : { error: X.plainErr(x, 'The code couldn\'t be revoked. Please try again.') }; } });
    if (!res) return;
    const y = window.scrollY; await detail(g.gift_id, true); window.scrollTo(0, y);
    document.querySelector('[data-testid=cg-detail-status]')?.focus({ preventScroll: true });
  }

  // ------------------------------------------------------------ the page: issue, counts, filters, list
  async function list(keepIssued) {
    const my = seq;
    if (!keepIssued) loading();
    const f = { limit: 500 };
    if (state.status) f.status = state.status;
    if (state.q.trim()) f.q = state.q.trim();
    const [r, pr, pp] = await Promise.all([X.rpc('dc_admin_comp_gifts', { p_filter: f }), X.rpc('dc_admin_rpi_printing', { p_order: null }),
      X.rpc('dc_admin_rpi_paid_printing', {}).catch(() => null)]);
    if (my !== seq) return;
    if (denied(r)) return refusal(DENIED);
    if (!r.ok) return problem('We couldn\'t load the gifts', X.plainErr(r, 'Please try again.'));
    const printing = pr && pr.ok ? pr.data : null;
    const paid = pp && pp.ok ? pp.data : null; // Section 7 (an older database has no paid printing: nothing shown)
    const d = r.data, c = d.counts || {}, message = d.recipient_message || MESSAGE;
    // issue a gift
    const ref = el('input', { type: 'text', id: 'cg-ref', maxlength: 120, 'data-testid': 'cg-ref', autocomplete: 'off' });
    const note = el('textarea', { id: 'cg-note', rows: 2, maxlength: 500, 'data-testid': 'cg-note' });
    const err = el('p', { class: 'err', role: 'alert', 'data-testid': 'cg-issue-error' });
    const issued = el('div', { 'data-testid': 'cg-issued-slot' });
    const btn = el('button', { type: 'submit', class: 'btn', text: 'Issue a gift', 'data-testid': 'cg-issue' });
    const form = el('form', { class: 'gform', novalidate: true, 'data-testid': 'cg-issue-form', onsubmit: async (e) => {
      e.preventDefault(); err.textContent = '';
      if (ref.value.trim().length > 120) { err.textContent = 'Use up to 120 characters for the reference.'; return; }
      if (note.value.trim().length > 500) { err.textContent = 'Use up to 500 characters for the note.'; return; }
      btn.disabled = true; btn.textContent = 'Issuing…';
      const x = await X.rpc('dc_admin_comp_gift_issue', { p_reference: ref.value.trim() || null, p_note: note.value.trim() || null });
      btn.disabled = false; btn.textContent = 'Issue a gift';
      if (denied(x)) return refusal(DENIED);
      if (!x.ok) { err.textContent = X.plainErr(x, 'The gift couldn\'t be issued. Please try again.'); return; }
      ref.value = ''; note.value = '';
      showIssued(x.data, message);
      await list(true);
    } },
    el('div', { class: 'grow2' }, el('label', { class: 'field', for: 'cg-ref' }, el('span', { class: 'flabel', text: 'Internal reference (optional)' }), ref),
      el('label', { class: 'field', for: 'cg-note' }, el('span', { class: 'flabel', text: 'Note (optional, internal)' }), note)),
    el('p', { class: 'small muted', text: 'The reference and note are for DayCasion only: the recipient never sees them. No recipient name or email is needed.' }), err,
    el('div', { class: 'actions' }, btn));
    // counts, filters, list
    const count = (k, label) => el('div', { class: 'cg-count' }, el('strong', { 'data-testid': `cg-count-${k}`, text: String(c[k] ?? 0) }), el('span', { class: 'small muted', text: label }));
    const sel = el('select', { 'data-testid': 'cg-filter-status', 'aria-label': 'Status', onchange: () => { state.status = sel.value; seq++; list(true); } },
      FILTERS.map(([v, t]) => el('option', { value: v, text: t, selected: state.status === v })));
    const q = el('input', { type: 'search', 'data-testid': 'cg-q', 'aria-label': 'Search by code, reference, note or recipient email', placeholder: 'Code, reference, note or email', value: state.q });
    const filters = el('form', { class: 'gform pofilters cg-filters', 'data-testid': 'cg-filters', onsubmit: (e) => { e.preventDefault(); state.q = q.value; seq++; list(true); } },
      el('label', { class: 'field' }, el('span', { class: 'flabel', text: 'Status' }), sel),
      el('label', { class: 'field' }, el('span', { class: 'flabel', text: 'Search' }), q),
      el('div', { class: 'actions' }, el('button', { type: 'submit', class: 'btn secondary', text: 'Search', 'data-testid': 'cg-search' }),
        state.q || state.status ? el('button', { type: 'button', class: 'btn secondary', text: 'Clear', 'data-testid': 'cg-clear', onclick: () => { state.q = ''; state.status = ''; seq++; list(true); } }) : null));
    const items = d.items || [];
    const row = (g) => el('tr', { 'data-testid': 'cg-row', 'data-id': g.gift_id, 'data-status': g.status },
      el('td', { text: when(g.issued_at) }),
      el('td', {}, el('code', { class: 'cg-code-sm', 'data-testid': 'cg-row-code', text: g.code })),
      el('td', { text: g.reference || '—' }),
      el('td', {}, tag(g.status)),
      el('td', { class: 'small', 'data-testid': 'cg-row-recipient', text: g.recipient ? (g.recipient.account_deleted ? '(account deleted)' : g.recipient.email || '') : '—' }),
      el('td', { class: 'small', text: g.order ? `${ORDER[g.order.status] || g.order.status}${g.order.tracking?.number ? ` · ${g.order.tracking.number}` : ''}` : g.redemption ? STATE[g.redemption.state] || g.redemption.state : '—' }),
      el('td', { class: 'small', text: g.redemption?.access_ends_at ? `Order by ${lastDay(g.redemption.access_ends_at, g.program?.time_zone)}` : g.status === 'revoked' ? '' : `${g.code_expired ? 'Code expired' : 'Redeem by'} ${day(g.expires_at, g.program?.time_zone)}` }),
      el('td', {}, el('a', { class: 'btn secondary gsmall', href: `#/staff/gifts/${g.gift_id}`, 'data-testid': 'cg-open', text: 'Details' })));
    const content = [
      el('section', { class: 'card', 'data-testid': 'cg-page' }, el('h1', { text: 'Complimentary Gifts' }),
        el('p', { class: 'muted', text: `Administrator only. Each gift is one personalized ScrapCasion hardcover (up to 50 pages, printing and standard shipping included), redeemable once with its code within ${d.code_valid_months || 12} months. It is funded by your waiver: no invoice, no payment and no revenue. Extra copies are paid by the recipient as usual.` }),
        el('p', { class: 'small', 'data-testid': 'cg-printing', text: programText(printing) }),
        waitingPanel(printing),
        el('h2', { text: 'Issue a gift' }), form, issued),
      paid ? paidPanel(paid) : null,
      el('section', { class: 'card', 'data-testid': 'cg-list' }, el('h2', { text: 'Gifts' }),
        el('div', { class: 'cg-counts', 'data-testid': 'cg-counts' }, count('total', 'issued in all'), count('issued', 'not redeemed'), count('redeemed', 'redeemed'),
          count('expired', 'expired'), count('fulfilled', 'fulfilled'), count('revoked', 'revoked'), count('books_ordered', 'books ordered')),
        filters,
        el('p', { class: 'small muted', 'data-testid': 'cg-shown', text: `${items.length} gift${items.length === 1 ? '' : 's'} shown${d.total > items.length ? ` (the newest ${items.length} of ${d.total})` : ''}.` }),
        items.length ? el('div', { class: 'gtable-wrap' }, el('table', { class: 'gtable', 'data-testid': 'cg-table' },
          el('thead', {}, el('tr', {}, ['Issued', 'Code', 'Reference', 'Status', 'Recipient', 'Book', 'Date', ''].map((t) => el('th', { text: t })))),
          el('tbody', {}, items.map(row)))) : el('p', { class: 'muted', 'data-testid': 'cg-empty', text: state.status || state.q ? 'No gifts match these filters.' : 'No gifts issued yet.' })),
    ];
    // a gift just issued stays shown above the list while the list redraws
    const keep = keepIssued ? document.querySelector('[data-testid=cg-issued]') : null;
    X.refreshShow(X.page(backline(), ...content));
    if (keep) document.querySelector('[data-testid=cg-issued-slot]')?.replaceChildren(keep);
    if (keepIssued && keepIssued !== true) document.querySelector(`[data-testid=${keepIssued}]`)?.focus();
  }
  function showIssued(g, message) {
    const slot = document.querySelector('[data-testid=cg-issued-slot]'); if (!slot) return;
    slot.replaceChildren(el('div', { class: 'cg-issued', 'data-testid': 'cg-issued', role: 'status' },
      el('h3', { text: 'Gift issued' }), el('p', { class: 'small', text: `Valid until ${day(g.expires_at, g.program?.time_zone)}. You can copy the code again from the gift's details at any time.` }),
      codeBox(g.code, 'cg-new-code'), giftCard(g, message),
      el('p', {}, el('a', { href: `#/staff/gifts/${g.gift_id}`, 'data-testid': 'cg-new-open', text: 'Open this gift' }))));
  }

  // ------------------------------------------------------------ Section 7: paid standalone books (RPI production)
  // Paid ScrapCasion books go to RPI production automatically after a verified LIVE payment (standalone_sales.production)
  // when RPI's production price leaves the 20 % contribution margin; the others are HELD here (paid_review) for the
  // administrator: print anyway (an override of the margin only, never above what the customer paid; note required), or
  // cancel and refund in Physical book orders. Also the single-use exception for ONE approved order of a deny-listed
  // account (type AUTHORIZE; the deny list itself never changes).
  const PAIDSTATE = { requested: 'Waiting for RPI\'s production price', estimated: 'RPI price received', authorized: 'Authorized: sent on the next worker run',
    submitting: 'Being sent to RPI (production)', consumed: 'Accepted by RPI (production)', failed: 'Sending to RPI (production) failed: checked with RPI first' };
  function paidRow(it) {
    const a = it.authorization || {}, m = a.margin || {}, pay = it.payment || {};
    const state = it.hold === 'paid_review' ? `HELD for your review${it.blocked ? ` (${it.blocked})` : m.ok === false ? ' (margin below the minimum)' : ''}`
      : a.status ? PAIDSTATE[a.status] || a.status : it.exception && !it.exception.used_at && !it.exception.revoked_at ? 'Exception granted: waiting for the customer\'s payment' : ORDER[it.status] || it.status;
    const margin = m.rpi_estimate_cents != null ? `RPI ${money(m.rpi_estimate_cents)} + Stripe fee ${money(m.stripe_fee_cents)} (${m.stripe_fee_source === 'estimate' ? 'estimated' : 'actual'}): margin ${money(m.margin_cents)} (${m.margin_pct}% of ${money(m.revenue_ex_tax_cents)}; minimum ${money(m.min_margin_cents)})` : '';
    const approve = it.hold === 'paid_review' ? el('button', { type: 'button', class: 'btn danger gsmall', 'data-testid': 'cg-paid-approve', text: 'Print for real anyway', onclick: async () => {
      const res = await ask({ title: 'Print this paid book for real?', ok: 'Print for real', cancelText: 'Keep it held', noteLabel: 'Why (kept in the history)',
        missing: 'Enter a note: why this book is printed for real.', text: [`${it.customer || ''} · ${it.pages} pages · paid ${money(pay.total_cents)}.`, margin,
          'It is sent to RPI production on the next worker run. The margin minimum is overridden for this book only; it is never printed for more than the customer paid.'],
        run: async (note) => { const x = await X.rpc('dc_admin_rpi_paid_approve', { p_order: it.order_id, p_note: note }); return x.ok ? { data: x.data } : { error: X.plainErr(x, 'That didn\'t work. Please try again.') }; } });
      if (res) list(true);
    } }) : null;
    const revokeEx = it.exception && !it.exception.used_at && !it.exception.revoked_at ? el('button', { type: 'button', class: 'btn secondary gsmall', 'data-testid': 'cg-paid-exc-revoke', text: 'Revoke the exception', onclick: async () => {
      const res = await ask({ title: 'Revoke this exception?', ok: 'Revoke', cancelText: 'Keep it', noteLabel: 'Why (kept in the history)', missing: 'Enter a note.',
        text: ['The order goes back to the RPI sandbox and to a TEST checkout.'],
        run: async (note) => { const x = await X.rpc('dc_admin_rpi_paid_exception_revoke', { p_order: it.order_id, p_note: note }); return x.ok ? { data: x.data } : { error: X.plainErr(x, 'That didn\'t work.') }; } });
      if (res) list(true);
    } }) : null;
    return el('li', { 'data-testid': 'cg-paid-row', 'data-order': it.order_id }, el('code', { class: 'cg-code-sm', text: it.order_id.slice(0, 8).toUpperCase() }),
      ` · ${it.customer || (it.account_deleted ? '(account deleted)' : '')} · ${it.pages} pages · paid ${money(pay.total_cents)}${pay.livemode ? ' (LIVE)' : ' (test)'}${pay.tax_cents ? ` + tax ${money(pay.tax_cents)}` : ''} · `,
      el('span', { 'data-testid': 'cg-paid-state', text: state }), margin ? el('div', { class: 'small muted', 'data-testid': 'cg-paid-margin', text: margin }) : null,
      it.exception ? el('div', { class: 'small', text: `Single-order exception by ${it.exception.granted_by || 'an administrator'} on ${when(it.exception.granted_at)}${it.exception.used_at ? ', used by the payment' : it.exception.revoked_at ? ', revoked' : ''}.` }) : null,
      it.tracking?.number ? el('div', { class: 'small', text: `Tracking ${it.tracking.number}` }) : null, approve, revokeEx);
  }
  function paidPanel(pd) {
    const p = pd.program || {}, items = pd.items || [];
    const oid = el('input', { type: 'text', id: 'cg-exc-order', maxlength: 36, autocomplete: 'off', 'data-testid': 'cg-exc-order' });
    const err = el('p', { class: 'err', role: 'alert', 'data-testid': 'cg-exc-error' });
    const exc = el('form', { class: 'gform', novalidate: true, 'data-testid': 'cg-exc-form', onsubmit: async (e) => {
      e.preventDefault(); err.textContent = '';
      if (!/^[0-9a-f-]{36}$/i.test(oid.value.trim())) { err.textContent = 'Enter the order number (the full id shown in Physical book orders).'; return; }
      const res = await ask({ title: 'Allow THIS one order to be paid and printed for real?', ok: 'Grant the exception', cancelText: 'Cancel', noteLabel: 'Why (kept in the history)',
        missing: 'Enter a note.', text: ['Only for an approved, unpaid standalone book of an account that is on the deny list (e.g. the owner\'s first controlled purchase).',
          'The deny list doesn\'t change. Every other switch and check still applies. It can be used once, by this order\'s payment; at most one exception is open at a time.',
          'Type AUTHORIZE at the end of your note to confirm.'],
        run: async (note) => { const m = /\bAUTHORIZE\s*$/.exec(note); if (!m) return { error: 'End the note with the word AUTHORIZE.' };
          const x = await X.rpc('dc_admin_rpi_paid_exception_grant', { p_order: oid.value.trim(), p_note: note.slice(0, m.index).trim() || note, p_word: 'AUTHORIZE' });
          return x.ok ? { data: x.data } : { error: X.plainErr(x, 'That didn\'t work. Please try again.') }; } });
      if (res) list(true);
    } }, el('label', { class: 'field', for: 'cg-exc-order' }, el('span', { class: 'flabel', text: 'Order number' }), oid), err,
      el('div', { class: 'actions' }, el('button', { type: 'submit', class: 'btn secondary', text: 'Single-order exception…', 'data-testid': 'cg-exc-open' })));
    return el('section', { class: 'card', 'data-testid': 'cg-paid' }, el('h2', { text: 'Paid ScrapCasion books (RPI production)' }),
      el('p', { class: 'small', 'data-testid': 'cg-paid-program', text: `Live payments are ${p.live_payments ? 'ON' : 'OFF'}; paid production printing is ${p.production_enabled ? 'ON' : 'OFF'}; `
        + `Stripe Tax is ${p.tax_automatic ? 'ON' : 'OFF'}. Verified live payments go to RPI production automatically when RPI's price leaves at least ${(p.margin || {}).min_pct ?? 20}% of the book and shipping revenue (after the Stripe fee); the others wait here.` }),
      items.length ? el('ul', { 'data-testid': 'cg-paid-list' }, items.map(paidRow)) : el('p', { class: 'small muted', 'data-testid': 'cg-paid-none', text: 'No paid book or exception yet.' }),
      el('h3', { text: 'Single-order exception (deny-listed account)' }), exc);
  }

  // ------------------------------------------------------------ printing decisions (RPI production gate)
  const money = (c) => (c == null ? '—' : `$${(Number(c) / 100).toFixed(2)}`);
  const ACTIVE = ['requested', 'estimated', 'authorized', 'submitting', 'consumed', 'failed'];
  const ENDED = { cost_over_cap: 'RPI\'s price was over the limit', cost_over_cap_at_submit: 'RPI\'s price was over the limit when sending', approval_expired: 'the approval expired (72 hours)',
    request_expired: 'the request expired', account_deleted: 'the recipient deleted their account', order_cancelled: 'the order was cancelled', order_refunded: 'the order was refunded' };
  function programText(pg) {
    if (!pg) return 'Printing: every gift book waits for your decision before anything is sent to a printer.';
    const p = pg.program || {};
    return `Printing: every gift book waits for your decision before anything is sent to a printer. Real printing (RPI production) is ${p.enabled ? 'ON' : 'OFF (master switch)'}; `
      + `each book is limited to ${money(p.max_order_cents)} (printing, shipping and tax) and an approval is valid ${p.authorization_ttl_hours || 72} hours.`;
  }
  /** One line saying where a gift book stands. */
  function printState(it) {
    const a = it.authorization, st = a && ACTIVE.includes(a.status) ? a.status : null;
    if (st === 'consumed') return { key: 'printed', text: `Printed for real: accepted by RPI (production) as order ${a.vendor_order_id}${a.consumed_at ? ` on ${when(a.consumed_at)}` : ''}.` };
    if (st === 'submitting') return { key: 'sending', text: 'Being sent to RPI (production) right now.' };
    if (st === 'failed') return { key: 'failed', text: `Sending to RPI (production) failed${a.failure ? ` (${a.failure})` : ''}. ` + (a.reconcile_result === 'not_found' && (!a.submit_attempted_at || a.reconciled_at >= a.submit_attempted_at)
      ? 'RPI confirmed it doesn\'t have this order: it can be released once more from Physical book orders.' : 'It is being checked with RPI (production) first; nothing is sent again until then.') };
    if (st === 'authorized') return { key: 'authorized', text: `Authorized for real printing by ${a.confirmed_by || 'an administrator'} on ${when(a.confirmed_at)} (valid until ${when(a.expires_at)}). It is sent to RPI on the next worker run (within about 10 minutes).` };
    if (st === 'estimated') return { key: 'estimated', text: `RPI's production price: ${money(a.estimate_cents)} (limit ${money(a.cap_cents)}), received ${when(a.estimated_at)}. Confirm to print for real.` };
    if (st === 'requested') return { key: 'requested', text: `Real printing requested by ${a.requested_by || 'an administrator'}. Waiting for RPI's production price (the worker asks within about 10 minutes); reload this page to continue.` };
    if (it.hold) return { key: 'held', text: `Waiting for your printing decision${it.held_since ? ` since ${when(it.held_since)}` : ''}. Nothing has been sent to any printer.`
      + (a && !ACTIVE.includes(a.status) ? ` The last authorization ended: ${ENDED[a.end_reason] || a.end_reason || a.status}.` : '') };
    if (it.environment === 'sandbox') return { key: 'sandbox', text: `Sent to the RPI sandbox (a test: checked by RPI, never printed or shipped)${it.vendor_order_id ? `: order ${it.vendor_order_id}` : ''}.` };
    return { key: it.status, text: ORDER[it.status] || it.status };
  }
  function waitingPanel(pg) {
    const items = (pg && pg.items) || [];
    const open = items.filter((it) => it.hold || (it.authorization && ['requested', 'estimated', 'authorized', 'submitting', 'failed'].includes(it.authorization.status)));
    if (!open.length) return el('p', { class: 'small muted', 'data-testid': 'cg-held-none', text: 'No gift book is waiting for a printing decision.' });
    return el('div', { class: 'cg-held', 'data-testid': 'cg-held' }, el('h2', { text: 'Gift books waiting for your printing decision' }),
      el('ul', {}, open.map((it) => el('li', { 'data-testid': 'cg-held-row', 'data-order': it.order_id },
        el('code', { class: 'cg-code-sm', text: it.code || '' }), ` · ${it.recipient || (it.account_deleted ? '(account deleted)' : '')} · ${it.pages} pages · `,
        el('span', { 'data-testid': 'cg-held-state', text: printState(it).text }), ' ',
        it.gift_id ? el('a', { href: `#/staff/gifts/${it.gift_id}`, 'data-testid': 'cg-held-open', text: 'Decide' }) : null))));
  }
  /** Step 2: the administrator types the last 4 characters of the gift code and PRINT. */
  function confirmPrint(it) {
    return new Promise((resolve) => {
      let finished = false;
      const dlg = el('dialog', { class: 'dlg staff gmodal', 'aria-labelledby': 'cg-ph', 'data-testid': 'cg-print-modal', closedby: 'none' });
      const last4 = el('input', { type: 'text', id: 'cg-p4', maxlength: 4, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', 'data-testid': 'cg-print-last4' });
      const word = el('input', { type: 'text', id: 'cg-pw', maxlength: 5, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', 'data-testid': 'cg-print-word' });
      const err = el('p', { class: 'err', role: 'alert', 'data-testid': 'cg-print-error' });
      const okBtn = el('button', { type: 'submit', class: 'btn danger', text: 'Print for real', 'data-testid': 'cg-print-ok' });
      const cancelBtn = el('button', { type: 'button', class: 'btn secondary', text: 'Don\'t print', 'data-testid': 'cg-print-cancel-dialog', onclick: () => done(null) });
      const done = (v) => { finished = true; dlg.close(); dlg.remove(); resolve(v); };
      const a = it.authorization || {};
      const form = el('form', { class: 'inner gform', novalidate: true, onsubmit: async (e) => {
        e.preventDefault(); err.textContent = '';
        if (last4.value.trim().length !== 4 || word.value.trim() !== 'PRINT') { err.textContent = 'Type the last 4 characters of the gift code and the word PRINT exactly.'; return; }
        okBtn.disabled = true; cancelBtn.disabled = true; okBtn.textContent = 'Working…';
        const x = await X.rpc('dc_admin_rpi_production_confirm', { p_order: it.order_id, p_code_last4: last4.value.trim().toUpperCase(), p_word: word.value.trim() });
        okBtn.disabled = false; cancelBtn.disabled = false; okBtn.textContent = 'Print for real';
        if (!x.ok) { err.textContent = X.plainErr(x, 'That didn\'t work. Please try again.'); return; }
        done(x.data);
      } },
      el('p', { text: `This sends the book to RPI's REAL printer: it is printed and shipped to ${it.ship_to ? `${it.ship_to.city}, ${it.ship_to.state}` : 'the recipient'}, and RPI charges DayCasion's card about ${money(a.estimate_cents)} (limit ${money(a.cap_cents)}). Once RPI accepts it, it can only be cancelled in the RPI dashboard.` }),
      el('label', { class: 'field', for: 'cg-p4' }, el('span', { class: 'flabel', text: 'The last 4 characters of the gift code' }), last4),
      el('label', { class: 'field', for: 'cg-pw' }, el('span', { class: 'flabel', text: 'Type PRINT' }), word), err,
      el('div', { class: 'actions' }, cancelBtn, okBtn));
      dlg.append(el('div', { class: 'dhead' }, el('h2', { id: 'cg-ph', text: 'Print this gift book for real?' })), form);
      dlg.addEventListener('cancel', (e) => e.preventDefault());
      dlg.addEventListener('close', () => { if (!finished && !dlg.dataset.force && dlg.isConnected) dlg.showModal(); });
      document.body.append(dlg); dlg.showModal(); last4.focus();
    });
  }
  async function printAction(kind, it, giftId) {
    let res = null;
    if (kind === 'confirm') res = await confirmPrint(it);
    else {
      const cfg = {
        request: { title: 'Authorize real printing?', ok: 'Ask for RPI\'s price', noteLabel: 'Why this gift book is printed for real (kept in its history)', fn: 'dc_admin_rpi_production_request',
          missing: 'Enter a note: why this gift book is being printed for real.',
          text: ['Step 1 of 2. The worker asks RPI for its real (production) price within about 10 minutes. Nothing is printed yet: you confirm in step 2, by typing the last 4 characters of the gift code and PRINT.'] },
        reprice: { title: 'Ask RPI for a new price?', ok: 'Ask for a new price', noteLabel: 'Note (kept in its history)', fn: 'dc_admin_rpi_production_request', missing: 'Enter a note.',
          text: ['The current price is replaced; you confirm again once the new price arrives.'] },
        cancel: { title: 'Cancel this authorization?', ok: 'Cancel the authorization', noteLabel: 'Why (kept in its history)', fn: 'dc_admin_rpi_production_cancel',
          missing: 'Enter a note: why the authorization is cancelled.', text: ['Nothing has been sent to RPI yet. The book goes back to waiting for your decision.'] },
        sandbox: { title: 'Send this gift book to the RPI sandbox?', ok: 'Send to the sandbox', noteLabel: 'Why (kept in its history)', fn: 'dc_admin_rpi_sandbox_release',
          missing: 'Enter a note: why this gift book goes to the RPI sandbox (a test).',
          text: ['A test: RPI checks the book but never prints or ships it, and the recipient gets nothing. This book can then never be printed for real (a new gift would be needed).'] },
      }[kind];
      res = await ask({ title: cfg.title, ok: cfg.ok, noteLabel: cfg.noteLabel, missing: cfg.missing, text: cfg.text, cancelText: 'Go back',
        run: async (note) => { const x = await X.rpc(cfg.fn, { p_order: it.order_id, p_note: note });
          return x.ok ? { data: x.data } : { error: X.plainErr(x, 'That didn\'t work. Please try again.') }; } });
    }
    if (!res) return;
    const y = window.scrollY; await detail(giftId, true); window.scrollTo(0, y);
    document.querySelector(`[data-testid=cg-print][data-order="${it.order_id}"] [data-testid=cg-print-status]`)?.focus({ preventScroll: true });
  }
  async function openProof(path, status) {
    status.textContent = 'Opening…';
    try { const urls = await X.signUrls([path], 600); const u = urls[path]; if (!u) throw new Error('sign');
      status.replaceChildren(el('a', { href: u, target: '_blank', rel: 'noopener noreferrer', 'data-testid': 'cg-print-proof-link', text: 'Open the proof (valid 10 minutes)' })); }
    catch (e) { status.textContent = 'The proof couldn\'t be opened. Please try again.'; }
  }
  function printCard(it, giftId) {
    const a = it.authorization, st = printState(it), active = a && ACTIVE.includes(a.status) ? a.status : null;
    const row = (k, v, testid) => (v === null || v === undefined || v === '' ? null : [el('dt', { text: k }), el('dd', { 'data-testid': testid || null }, v)]);
    const proofStatus = el('span', { class: 'small muted', role: 'status' });
    const dl = el('dl', { class: 'cg-dl' }, ...[
      row('Book', `${it.kind === 'replacement' ? 'Replacement · ' : ''}${it.pages} pages · ${ORDER[it.status] || it.status}`, 'cg-print-book'),
      row('Ships to', it.ship_to ? `${it.ship_to.city}, ${it.ship_to.state}` : null),
      row('Proof', it.proof_pdf_path ? el('span', {}, el('button', { type: 'button', class: 'btn secondary gsmall', text: 'Open the proof (PDF)', 'data-testid': 'cg-print-proof',
        onclick: () => openProof(it.proof_pdf_path, proofStatus) }), ' ', proofStatus) : null),
      row('RPI price (production)', a && a.estimate_cents != null ? `${money(a.estimate_cents)} (limit ${money(a.cap_cents)})` : null, 'cg-print-price'),
      row('Printer', it.environment === 'production' ? 'RPI production (real printing)' : 'RPI sandbox (test)', 'cg-print-env'),
      row('RPI order', it.vendor_order_id, 'cg-print-vendor'),
      row('Tracking', it.tracking && (it.tracking.number || it.tracking.url) ? (it.tracking.url ? el('a', { href: it.tracking.url, target: '_blank', rel: 'noopener noreferrer', text: it.tracking.number || 'Track the parcel' }) : it.tracking.number) : null, 'cg-print-tracking'),
      row('Worker', a && a.worker_note && ['requested', 'authorized'].includes(a.status) ? a.worker_note : null, 'cg-print-note'),
    ].flat().filter(Boolean));
    const freeToDecide = it.hold && it.environment === 'sandbox' && !active;
    const btn = (kind, label, cls, testid) => el('button', { type: 'button', class: `btn ${cls}`, text: label, 'data-testid': testid, onclick: () => printAction(kind, it, giftId) });
    const buttons = [
      freeToDecide && !it.blocked ? btn('request', 'Authorize real printing', '', 'cg-print-request') : null,
      active === 'estimated' ? btn('confirm', 'Confirm real printing', 'danger', 'cg-print-confirm') : null,
      active === 'estimated' ? btn('reprice', 'Ask for a new price', 'secondary', 'cg-print-reprice') : null,
      ['requested', 'estimated', 'authorized'].includes(active) ? btn('cancel', 'Cancel authorization', 'secondary', 'cg-print-cancel') : null,
      freeToDecide ? btn('sandbox', 'Send to the RPI sandbox (test)', 'secondary', 'cg-print-sandbox') : null,
    ].filter(Boolean);
    const history = (it.history || []).length ? el('ul', { class: 'cg-history', 'data-testid': 'cg-print-history' }, it.history.map((e) => el('li', { 'data-action': e.action },
      el('span', { class: 'small muted', text: when(e.at) }), ' ', el('span', { text: `${ACTION[e.action] || e.action}${e.by ? ` (${e.by})` : e.actor !== 'admin' ? ' (automatic)' : ''}${e.details?.note ? `: ${e.details.note}` : ''}` })))) : null;
    return el('div', { class: 'cg-print', 'data-testid': 'cg-print', 'data-order': it.order_id, 'data-state': st.key },
      el('p', { tabindex: '-1', class: st.key === 'failed' ? 'err' : '', 'data-testid': 'cg-print-status', text: st.text }), dl,
      freeToDecide && it.blocked ? el('p', { class: 'small', 'data-testid': 'cg-print-blocked', text: `Real printing isn't possible for this book: ${it.blocked}` }) : null,
      buttons.length ? el('div', { class: 'actions' }, ...buttons) : null, history);
  }

  // ------------------------------------------------------------ one gift
  async function detail(id, keep) {
    const my = seq;
    if (!keep) loading();
    const [r, pr] = await Promise.all([X.rpc('dc_admin_comp_gifts', { p_filter: { gift_id: id } }), X.rpc('dc_admin_rpi_printing', { p_order: null })]);
    if (my !== seq) return;
    if (denied(r)) return refusal(DENIED);
    if (!r.ok) return problem('We couldn\'t load this gift', X.plainErr(r, 'Please try again.'));
    const g = (r.data.items || [])[0];
    const printing = pr && pr.ok ? pr.data : null, mine = ((printing && printing.items) || []).filter((it) => it.gift_id === id);
    if (!g) return problem('This gift isn\'t available', 'It may have been removed, or the link is wrong.');
    const tz = g.program?.time_zone, o = g.order, red = g.redemption;
    const row = (k, v, testid) => (v === null || v === undefined || v === '' ? null : [el('dt', { text: k }), el('dd', { 'data-testid': testid || null }, v)]);
    const expiredWhy = g.status === 'expired' ? (red ? 'Expired: the book wasn\'t ordered in time' : 'Expired: the code wasn\'t redeemed in time') : null;
    const dates = el('dl', { class: 'cg-dl', 'data-testid': 'cg-d-dates' }, ...[
      row('Issued', `${when(g.issued_at, tz)}${g.issued_by?.email ? ` by ${g.issued_by.email}` : ''}`, 'cg-d-issued'),
      row('Code valid until', `${when(g.expires_at, tz)}${g.code_expired ? ' (passed)' : ''}`, 'cg-d-expires'),
      row('Redeemed', g.redeemed_at ? when(g.redeemed_at, tz) : 'Not yet', 'cg-d-redeemed'),
      row('Completion deadline', red?.access_ends_at ? `Ordered by the end of ${lastDay(red.access_ends_at, tz)} (the scrapbook is removed after ${when(red.cleanup_at, tz)} if the book wasn't ordered)` : null, 'cg-d-deadline'),
      row('Revoked', g.revoked_at ? `${when(g.revoked_at, tz)}${g.revoked_by?.email ? ` by ${g.revoked_by.email}` : ''}${g.revoke_note ? `: ${g.revoke_note}` : ''}` : null, 'cg-d-revoked'),
      row('Reference', g.reference, 'cg-d-reference'), row('Note', g.note, 'cg-d-note'),
    ].flat().filter(Boolean));
    const recipient = el('dl', { class: 'cg-dl', 'data-testid': 'cg-d-recipient' }, ...[
      row('Recipient', g.recipient ? (g.recipient.account_deleted ? '(account deleted)' : g.recipient.email) : 'Not redeemed yet', 'cg-d-email'),
      row('Gift', red ? `${STATE[red.state] || red.state}${red.member_status && red.member_status !== 'active' ? ` · access ${red.member_status}` : ''}${red.reinstated_at ? ` · reinstated ${when(red.reinstated_at, tz)}` : ''}` : null, 'cg-d-state'),
      row('Scrapbook', g.scrapbook ? `“${g.scrapbook.title}” · ${g.scrapbook.page_count} page${g.scrapbook.page_count === 1 ? '' : 's'} · edited ${when(g.scrapbook.updated_at, tz)}` : red ? 'Not started' : null, 'cg-d-scrapbook'),
    ].flat().filter(Boolean));
    const cost = (x) => { const p = x?.pricing; if (!p) return null;
      const parts = [['items', p.itemsTotal], ['shipping', p.shippingTotal], ['taxes', p.taxesTotal]].map(([k, v]) => (usd(v) ? `${k} ${usd(v)}` : null)).filter(Boolean);
      return `${usd(p.orderTotal) || '—'}${parts.length ? ` (${parts.join(', ')})` : ''}${p.currency && p.currency !== 'USD' ? ` ${p.currency}` : ''}${x.selectedShipping?.methodName ? ` · ${x.selectedShipping.methodName}` : ''}`; };
    const book = o ? el('dl', { class: 'cg-dl', 'data-testid': 'cg-d-order' }, ...[
      row('Gift book', `${ORDER[o.status] || o.status} · ${o.pages} pages · ordered ${when(o.placed_at, tz)}`, 'cg-d-order-status'),
      row('Printer', `RPI ${o.environment || 'sandbox'}${o.livemode ? ' (live)' : ' (test: not printed or shipped)'}${o.vendor_order_id ? ` · order ${o.vendor_order_id}` : ''}${o.shipment_status ? ` · ${o.shipment_status}` : ''}`, 'cg-d-printer'),
      row('Tracking', o.tracking && (o.tracking.number || o.tracking.url) ? el('span', {}, o.tracking.url ? el('a', { href: o.tracking.url, target: '_blank', rel: 'noopener noreferrer', text: o.tracking.number || 'Track the parcel' }) : o.tracking.number,
        o.tracking.carrier ? ` (${o.tracking.carrier})` : '') : null, 'cg-d-tracking'),
      row('Shipped', o.shipped_at ? when(o.shipped_at, tz) : null), row('Delivered', o.delivered_at ? `${when(o.delivered_at, tz)} (recorded from tracking)` : null),
      row('RPI cost', cost(o.cost) || 'Not reported by RPI yet', 'cg-d-cost'),
      row('Print files', o.print_files_removed_at ? `Removed ${when(o.print_files_removed_at, tz)}` : null),
    ].flat().filter(Boolean)) : null;
    const copies = (g.copies || []).length ? el('div', { class: 'gtable-wrap' }, el('table', { class: 'gtable', 'data-testid': 'cg-d-copies' },
      el('thead', {}, el('tr', {}, ['Date', 'Kind', 'Copies', 'Status', 'Paid by the recipient', 'Printer', 'RPI cost'].map((t) => el('th', { text: t })))),
      el('tbody', {}, g.copies.map((x) => el('tr', { 'data-testid': 'cg-d-copy' }, el('td', { text: when(x.created_at, tz) }), el('td', { text: x.kind === 'replacement' ? 'Replacement' : 'Extra copies' }),
        el('td', { text: String(x.quantity ?? 1) }), el('td', { text: ORDER[x.status] || x.status }), el('td', { text: x.paid_cents != null ? `${cents(x.paid_cents)}${x.livemode ? '' : ' (test)'}` : '—' }),
        el('td', { text: `RPI ${x.environment || 'sandbox'}` }), el('td', { text: cost(x.cost) || '—' })))))) : el('p', { class: 'small muted', text: 'No extra copies.' });
    const waiver = g.waiver ? el('p', { class: 'small', 'data-testid': 'cg-d-waiver', text: `Funded by the administrator's waiver (${g.waiver.quantity} book${g.waiver.quantity === 1 ? '' : 's'}): ${g.waiver.waived_by?.email || 'administrator'}, ${when(g.waiver.waived_at, tz)}. No invoice, no payment, no revenue.` }) : null;
    const history = el('ul', { class: 'cg-history', 'data-testid': 'cg-d-history' }, (g.history || []).map((e) => el('li', { 'data-testid': 'cg-d-event', 'data-action': e.action },
      el('span', { class: 'small muted', text: when(e.at, tz) }), ' ',
      el('span', { text: `${ACTION[e.action] || e.action}${e.actor === 'admin' ? ` (${e.actor_email || 'administrator'})` : e.actor === 'system' ? ' (automatic)' : ''}${e.details?.note ? `: ${e.details.note}` : ''}` }))));
    const canRevoke = !g.revoked_at && !red && !g.recipient;
    X.show(X.page(el('p', { class: 'backline' }, el('a', { class: 'backlink', href: '#/staff/gifts', 'data-testid': 'cg-back', text: 'Complimentary Gifts' })),
      el('section', { class: 'card', 'data-testid': 'cg-detail', 'data-id': g.gift_id },
        el('h1', {}, 'Complimentary gift ', el('span', { tabindex: '-1', 'data-testid': 'cg-detail-status' }, tag(g.status))),
        expiredWhy ? el('p', { class: 'small', 'data-testid': 'cg-d-expired-why', text: expiredWhy }) : null,
        codeBox(g.code, 'cg-d-code'), dates,
        canRevoke ? el('div', { class: 'actions' }, el('button', { type: 'button', class: 'btn danger', text: 'Revoke this code', 'data-testid': 'cg-revoke', onclick: () => revoke(g) })) : null,
        !canRevoke && !g.revoked_at ? el('p', { class: 'small muted', 'data-testid': 'cg-no-revoke', text: 'This gift has been redeemed, so its code can\'t be revoked. To end the recipient\'s access, use “Remove access” on the gift\'s program page.' }) : null,
        red ? el('p', { class: 'small' }, el('a', { href: `#/staff/gatherings/${g.gathering_id}`, 'data-testid': 'cg-program-link', text: 'Recipient access (remove or reinstate)' })) : null),
      el('section', { class: 'card', 'data-testid': 'cg-d-printing' }, el('h2', { text: 'Printing' }), el('p', { class: 'small muted', text: programText(printing) }),
        mine.length ? mine.map((it) => printCard(it, g.gift_id)) : el('p', { class: 'muted', 'data-testid': 'cg-print-none', text: printing ? 'The gift book hasn\'t been ordered yet.' : 'The printing state couldn\'t be loaded. Reload the page.' })),
      el('section', { class: 'card' }, el('h2', { text: 'Recipient and scrapbook' }), recipient),
      el('section', { class: 'card' }, el('h2', { text: 'Book and copies' }), book || el('p', { class: 'muted', 'data-testid': 'cg-d-no-order', text: 'The gift book hasn\'t been ordered yet.' }),
        el('h3', { text: 'Extra copies (paid by the recipient)' }), copies, waiver),
      el('section', { class: 'card' }, el('h2', { text: 'Card' }), giftCard(g, r.data.recipient_message || MESSAGE)),
      el('section', { class: 'card' }, el('h2', { text: 'History' }), history)));
    document.title = `${g.code} · Complimentary Gifts · DayCasion administration`;
  }

  // the staff landing page links here for administrators only (the server decides: anyone else is refused, no link)
  let probing = false;
  async function landingLink(ctx) {
    if (ctx) X = ctx;
    if (probing || document.querySelector('[data-testid=staff-gifts]') || !X) return;
    const after = document.querySelector('[data-testid=staff-claims]') || document.querySelector('[data-testid=staff-orders]');
    if (!after) return;
    probing = true;
    const r = await X.rpc('dc_admin_comp_gifts', { p_filter: { limit: 1 } }).catch(() => null);
    probing = false;
    const a = document.querySelector('[data-testid=staff-claims]') || document.querySelector('[data-testid=staff-orders]');
    if (!r || !r.ok || !a || document.querySelector('[data-testid=staff-gifts]')) return;
    a.closest('p').after(el('p', { class: 'small' }, el('a', { href: '#/staff/gifts', 'data-testid': 'staff-gifts', text: 'Complimentary Gifts' }),
      ' (administrator: issue, copy and revoke complimentary ScrapCasion gift codes)'));
  }
  window.DcCompGifts = { route, landingLink };
})();
