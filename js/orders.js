/* books.daycasion.com staff workspace: every physical book order (M15). Route #/staff/orders (optionally
 * #/staff/orders/<gathering id>, filtered to that event). One list of every printed book (Gathering sponsored books,
 * extra copies and family books, ScrapCasion scrapbooks, Keepsakes hardcovers and softcovers) with its payment,
 * printing and tracking, and the problems that need staff (failed, stuck at the printer step, held after a partial
 * refund). A held or printer-stopped book can be released back to printing only when the server says it is safe
 * (dc_admin_physical_order_release: never when the printer already has the order). Round 7: the DayCasion administrator
 * (scope gatherings) can cancel an approved order BEFORE it is sent to the printer (dc_admin_physical_order_cancel; the
 * server decides: fulfilment.cancel_blocked is null when it can be cancelled, else why not); a paid order is then marked
 * refund due (the full refund is issued in Stripe). There is no customer-facing cancellation. Every call goes to server
 * functions that refuse anyone without the 'hardcover_corrections' or 'gatherings' staff scope (cancelling: 'gatherings'
 * only). No browser dialogs are used. */
(function () {
  'use strict';
  if (window.DC_FRAMED) return;
  let X = null, seq = 0;
  const state = { product: '', status: '', event: '', mode: '', comp: '' };
  const events = new Map(); // every event seen so far: id -> { name, is_test } (the event filter's choices)
  // Round 8: an administrator's complimentary gift book (dc_admin_physical_orders type complimentary_gift; no payment, no revenue)
  const TYPE = { complimentary_gift: 'Complimentary gift hardcover', gathering_sponsored: 'Gathering: sponsored hardcover', gathering_copies: 'Gathering: extra copies', gathering_book: 'Gathering: family book',
    scrapbook: 'ScrapCasion scrapbook', keepsake_hardcover: 'Keepsakes hardcover', keepsake_softcover: 'Keepsakes softcover' };
  const STATUS = { queued: 'Preparing print files', generating: 'Preparing print files', print_ready: 'Ready for the printer', submitted: 'At the printer',
    in_production: 'Being printed', shipped: 'Shipped', cancelled: 'Cancelled', refunded: 'Refunded', failed: 'Failed' };
  const FILTER_STATUS = [['', 'Any status'], ['queued', 'Preparing print files (queued)'], ['generating', 'Preparing print files (in progress)'], ['print_ready', 'Ready for the printer'],
    ['submitted', 'At the printer'], ['in_production', 'Being printed'], ['shipped', 'Shipped'], ['cancelled', 'Cancelled'], ['refunded', 'Refunded'],
    ['failed', 'Failed (includes held)'], ['problems', 'Every problem (failed, stuck, held)'], ['stuck', 'Stuck (ready for the printer > 24 h)'], ['held', 'Held for review (partial refund)']];
  const el = (...a) => (X ? X.el(...a) : window.DcBooks.el(...a));
  const usd = (c) => (c == null ? '' : `$${(Number(c) / 100).toFixed(2)}`);
  const when = (iso) => (iso ? new Date(iso).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');
  const tag = (text, cls) => el('span', { class: `stag ${cls || ''}`, text });
  const denied = (r) => r && (r.status === 401 || r.status === 403 || /DayCasion staff/.test((r.data && r.data.message) || ''));
  const loading = () => X.show(X.page(el('div', { class: 'center' }, el('div', { class: 'spinner', role: 'status', 'aria-label': 'Loading' }))));
  function problem(title, text) {
    X.show(X.page(el('section', { class: 'card' }, el('h1', { text: title }), el('p', { class: 'muted', text }),
      el('div', { class: 'actions' }, el('a', { class: 'btn', href: '#/', text: 'My Keepsakes' })))));
  }

  function route(ctx, { gathering }) {
    X = ctx; seq++;
    document.querySelectorAll('dialog[open]').forEach((d) => { d.dataset.force = '1'; d.close(); d.remove(); });
    // a Gathering's link opens on its orders; the plain page then shows every event again
    if (gathering) { state.event = gathering; state.linked = true; } else if (state.linked) { state.event = ''; state.linked = false; }
    document.title = 'Physical book orders · DayCasion staff';
    return view();
  }

  // ------------------------------------------------------------ an in-page dialog with a note (stays open until its buttons)
  function ask({ title, text = [], noteLabel, ok, run, danger = false, missing = 'Say why this book can now be printed (the note is kept with the order).', cancelText = 'Cancel' }) {
    return new Promise((resolve) => {
      let finished = false;
      const dlg = el('dialog', { class: 'dlg staff gmodal', 'aria-labelledby': 'po-h', 'data-testid': 'po-modal', closedby: 'none' });
      const note = el('textarea', { rows: 3, maxlength: 500, id: 'po-note', 'data-testid': 'po-note' });
      const err = el('p', { class: 'err', role: 'alert', 'data-testid': 'po-error' });
      const okBtn = el('button', { type: 'submit', class: `btn${danger ? ' danger' : ''}`, text: ok, 'data-testid': 'po-ok' });
      const cancelBtn = el('button', { type: 'button', class: 'btn secondary', text: cancelText, 'data-testid': 'po-cancel', onclick: () => done(null) });
      const done = (v) => { finished = true; dlg.close(); dlg.remove(); resolve(v); };
      const form = el('form', { class: 'inner gform', novalidate: true, onsubmit: async (e) => {
        e.preventDefault(); err.textContent = '';
        if (!note.value.trim()) { err.textContent = missing; note.focus(); return; }
        okBtn.disabled = true; cancelBtn.disabled = true; okBtn.textContent = 'Working…';
        let res; try { res = await run(note.value.trim()); } catch (e2) { res = { error: 'That didn\'t work. Please try again.' }; }
        okBtn.disabled = false; cancelBtn.disabled = false; okBtn.textContent = ok;
        if (res && res.error) { err.textContent = res.error; return; } // the note stays
        done(res);
      } }, ...text.filter(Boolean).map((t) => el('p', { text: t })),
      el('label', { class: 'field', for: 'po-note' }, el('span', { class: 'flabel', text: noteLabel }), note), err, el('div', { class: 'actions' }, cancelBtn, okBtn));
      dlg.append(el('div', { class: 'dhead' }, el('h2', { id: 'po-h', text: title })), form);
      dlg.addEventListener('cancel', (e) => e.preventDefault());
      dlg.addEventListener('close', () => { if (!finished && !dlg.dataset.force && dlg.isConnected) dlg.showModal(); });
      document.body.append(dlg); dlg.showModal(); note.focus();
    });
  }

  // ------------------------------------------------------------ the list
  const payText = (p, i) => {
    if (!p || p.status === 'none') return 'Not paid';
    const mode = p.livemode === false ? ' · test' : p.livemode ? ' · live' : '';
    if (p.status === 'sponsored' && i?.complimentary) return `Complimentary: no charge, no revenue${mode}`;
    if (p.status === 'sponsored') return `Employer (sponsored)${mode}`;
    if (p.status === 'paid') return `Paid ${usd(p.total_cents)}${mode}`;
    if (p.status === 'partially_refunded') return `Paid ${usd(p.total_cents)}, ${usd(p.refunded_cents)} refunded${mode}`;
    if (p.status === 'refunded') return `Refunded ${usd(p.refunded_cents || p.total_cents)}${mode}`;
    if (p.status === 'refund_due') return `Refund due${mode}`;
    return p.status + mode;
  };
  const held = (i) => i.flags?.held;
  const printerErr = (i) => /^printer/.test(i.fulfilment?.last_error || '');
  const statusText = (i) => { const f = i.fulfilment || {};
    if (f.status === 'failed' && held(i)) return 'Held for review (partial refund)';
    if (f.status === 'failed' && /^printer_submission/.test(f.last_error || '')) return 'Stopped: the printer didn\'t accept it';
    if (f.status === 'failed' && printerErr(i)) return `Printer problem (${f.last_error.replace(/^printer:\s*/, '')})`;
    return STATUS[f.status] || f.status; };
  function filtered(items) {
    return items.filter((i) => (!state.product || i.type === state.product) && (!state.mode || (state.mode === 'test') === !!i.flags?.test)
      && (state.event !== 'none' || !i.event) && (state.status !== 'stuck' || i.flags?.stuck) && (state.status !== 'held' || held(i)));
  }
  async function fetchPage(offset) {
    const f = { limit: 500, offset };
    if (['problems', 'stuck', 'held'].includes(state.status)) f.only_problems = true; else if (state.status) f.status = state.status;
    if (state.event && state.event !== 'none') f.gathering_id = state.event;
    if (state.comp) f.complimentary = state.comp === 'yes'; // Round 8 (server filter)
    return X.rpc('dc_admin_physical_orders', { p_filter: f });
  }
  async function view(keep, focus) {
    const my = seq;
    if (!keep) loading();
    const r = await fetchPage(0);
    if (my !== seq) return;
    if (denied(r)) return problem('This area is for DayCasion staff', 'Sign in with a DayCasion staff account to see physical book orders.');
    if (!r.ok) return problem('We couldn\'t load the orders', X.plainErr(r, 'Please try again.'));
    let items = r.data.items || [], total = r.data.total || 0;
    for (const i of items) if (i.event) events.set(i.event.id, i.event);
    const host = el('div', { 'data-testid': 'po-results' });
    const select = (key, testid, label, options) => {
      const s = el('select', { 'data-testid': testid, 'aria-label': label, onchange: () => { state[key] = s.value; seq++; view(false, testid); } },
        options.map(([v, t]) => el('option', { value: v, text: t, selected: state[key] === v })));
      return el('label', { class: 'field' }, el('span', { class: 'flabel', text: label }), s);
    };
    const evOpts = [['', 'Every event and order'], ['none', 'Not a Gathering (ScrapCasion, Keepsakes)'],
      ...[...events.values()].sort((a, b) => a.name.localeCompare(b.name)).map((e) => [e.id, `${e.name}${e.is_test ? ' (test)' : ''}`])];
    if (state.event && state.event !== 'none' && !events.has(state.event)) evOpts.push([state.event, 'This event']);
    const filters = el('form', { class: 'gform pofilters', 'data-testid': 'po-filters', onsubmit: (e) => e.preventDefault() },
      select('product', 'po-product', 'Product', [['', 'Every product'], ...Object.entries(TYPE)]), select('status', 'po-status', 'Status', FILTER_STATUS),
      select('event', 'po-event', 'Event', evOpts), select('mode', 'po-mode', 'Live or test', [['', 'Live and test'], ['live', 'Live only'], ['test', 'Test only']]),
      select('comp', 'po-comp', 'Complimentary gifts', [['', 'Every order'], ['yes', 'Complimentary gifts only'], ['no', 'Not complimentary']]));
    const draw = () => {
      const list = filtered(items);
      const more = items.length < total ? el('div', { class: 'actions' }, el('button', { type: 'button', class: 'btn secondary', text: 'Show more', 'data-testid': 'po-more',
        onclick: async (e) => { e.currentTarget.disabled = true; const r2 = await fetchPage(items.length); if (r2.ok) { items = items.concat(r2.data.items || []); total = r2.data.total || total; draw(); } } })) : null;
      host.replaceChildren(...[
        el('p', { class: 'small muted', 'data-testid': 'po-count', text: `${list.length} order${list.length === 1 ? '' : 's'} shown${items.length < total ? ` (the newest ${items.length} of ${total} loaded)` : ''}.` }),
        list.length ? el('div', { class: 'gtable-wrap' }, el('table', { class: 'gtable potable', 'data-testid': 'po-table' },
          el('thead', {}, el('tr', {}, ['Date', 'Customer', 'Product', 'Event', 'Copies', 'Payment', 'Printing', 'Tracking', 'Flags', ''].map((t) => el('th', { text: t })))),
          el('tbody', {}, list.map(row)))) : el('p', { class: 'muted', 'data-testid': 'po-empty', text: 'No orders match these filters.' }), more].filter(Boolean));
    };
    const row = (i) => {
      const f = i.fulfilment || {}, t = i.tracking;
      const details = [f.shipment_status && f.shipment_status !== f.status ? `Printer status: ${f.shipment_status}` : null, f.environment ? `RPI ${f.environment}` : null,
        f.vendor_order_id ? `Printer order ${f.vendor_order_id}` : null, f.submit_failures ? `${f.submit_failures} failed submission${f.submit_failures === 1 ? '' : 's'}` : null,
        f.last_error ? `Error: ${f.last_error}` : null, f.last_submit_error && f.last_submit_error !== f.last_error ? `Last submission: ${f.last_submit_error}` : null,
        f.delivery_state ? `Ships to ${f.delivery_state}` : null, f.delivered_at ? `Delivered ${when(f.delivered_at)} (recorded from tracking)` : null].filter(Boolean);
      const releasable = f.status === 'failed' && (held(i) || printerErr(i));
      return el('tr', { 'data-testid': 'po-row', 'data-id': i.order_id, tabindex: '-1' },
        el('td', { text: when(i.created_at) }),
        el('td', {}, el('div', { text: i.customer || '(account deleted)' }), i.email && i.email !== i.customer ? el('div', { class: 'small muted', text: i.email }) : null),
        el('td', {}, el('div', { text: TYPE[i.type] || i.type }), el('div', { class: 'small muted', text: [i.format, i.pages ? `${i.pages} pages` : null, i.title || null].filter(Boolean).join(' · ') })),
        el('td', {}, i.event?.complimentary ? el('a', { href: `#/staff/gifts/${i.event.id}`, 'data-testid': 'po-gift-link', text: 'Complimentary gift' })
          : i.event ? `${i.event.name}${i.event.is_test ? ' (test event)' : ''}` : '—'),
        el('td', { text: String(i.quantity ?? 1) }),
        el('td', { class: 'small', 'data-testid': 'po-pay', text: payText(i.payment, i) }),
        el('td', {}, el('div', { 'data-testid': 'po-status', text: statusText(i) }), details.map((x) => el('div', { class: 'small muted', text: x }))),
        el('td', { class: 'small', 'data-testid': 'po-tracking' }, t && (t.number || t.url) ? [t.url ? el('a', { href: t.url, target: '_blank', rel: 'noopener noreferrer', text: t.number || 'Track the parcel' })
          : el('span', { text: t.number }), t.carrier ? el('div', { class: 'muted', text: t.carrier }) : null] : '—'),
        el('td', { 'data-testid': 'po-flags' }, [i.complimentary ? el('span', { class: 'stag comp', 'data-testid': 'po-comp-badge', text: 'Complimentary' }) : null,
          i.flags?.failed && !held(i) ? tag('Failed', 'not_applied') : null, i.flags?.stuck ? tag('Stuck', 'not_applied') : null,
          held(i) ? tag('Held: partial refund', 'not_applied') : null, i.flags?.test ? tag('Test') : null,
          // printed-book claims (staffclaims.js): an open one is flagged; any claim links to the order's claims
          i.flags?.claim_open && i.claim_id ? el('a', { href: `#/staff/claims/${i.claim_id}`, class: 'stag not_applied', 'data-testid': 'po-claim', text: 'Open claim' })
            : i.claim_id ? el('a', { href: `#/staff/claims/order/${i.order_id}`, class: 'small', 'data-testid': 'po-claims', text: 'Claims' }) : null].filter(Boolean)),
        el('td', {}, releasable && f.vendor_order_id ? el('div', { class: 'small', 'data-testid': 'po-rpi-note', text: 'The printer already has this order: resolve it with RPI (it is never sent twice).' })
          : releasable ? el('button', { type: 'button', class: 'btn secondary', text: 'Release to printing', 'data-testid': 'po-release', 'data-id': i.order_id, onclick: () => release(i) }) : null,
          // Round 7: the administrator's cancellation before printer submission (shown only when the server allows it)
          f.cancel_blocked === null ? el('button', { type: 'button', class: 'btn danger', text: 'Cancel order', 'data-testid': 'po-cancel-order', 'data-id': i.order_id, onclick: () => cancelOrder(i) }) : null));
    };
    async function cancelOrder(i) {
      const p = i.payment || {};
      const res = await ask({ title: 'Cancel this order before printing?', ok: 'Cancel the order', danger: true, cancelText: 'Keep the order',
        noteLabel: 'Why it is cancelled (kept with the order)', missing: 'Say why this order is being cancelled (the note is kept with the order).',
        text: [`${TYPE[i.type] || i.type} for ${i.customer || 'a deleted account'}: ${statusText(i)}.`,
          'Only the DayCasion administrator can cancel, and only before the book is sent to the printer: it will never be sent. This can\'t be undone.',
          p.status === 'paid' || p.status === 'partially_refunded' ? `Paid by the customer: the payment is marked “refund due”. Issue the full refund in Stripe${p.livemode === false ? ' (test mode)' : ''}; it is then recorded here automatically.`
            : p.status === 'sponsored' ? 'Sponsored (no payment): if the attendee’s access window is still open they may approve and order their book again; a Corporate Gifting credit stays used.' : null],
        run: async (note) => { const x = await X.rpc('dc_admin_physical_order_cancel', { p_order_id: i.order_id, p_note: note });
          return x.ok ? { data: x.data } : { error: X.plainErr(x, 'The order couldn\'t be cancelled. Please try again.') }; } });
      if (!res) return;
      const y = window.scrollY;
      await view(true);
      window.scrollTo(0, y);
      const tr = document.querySelector(`[data-testid=po-row][data-id="${i.order_id}"]`); if (tr) tr.focus({ preventScroll: true });
    }
    async function release(i) {
      const res = await ask({ title: 'Release this book to printing?', ok: 'Release to printing', noteLabel: 'Why it can now be printed (kept with the order)',
        text: [`${TYPE[i.type] || i.type} for ${i.customer || 'a deleted account'}: ${statusText(i)}.`,
          'It goes back to the start of printing: its print files are made and checked again, then it is sent to the printer once.',
          held(i) ? 'Only release a book held after a partial refund when the customer should still receive it (the server refuses if the refund leaves the book unpaid).'
            : 'Only release it once the printing problem is resolved. A book the printer already has is never sent again.'],
        run: async (note) => { const x = await X.rpc('dc_admin_physical_order_release', { p_order_id: i.order_id, p_note: note });
          return x.ok ? { data: x.data } : { error: X.plainErr(x, 'The book couldn\'t be released. Please try again.') }; } });
      if (!res) return;
      const y = window.scrollY;
      await view(true);
      window.scrollTo(0, y);
      const tr = document.querySelector(`[data-testid=po-row][data-id="${i.order_id}"]`); if (tr) tr.focus({ preventScroll: true });
    }
    draw();
    X.show(X.page(el('p', { class: 'backline' }, el('a', { class: 'backlink', href: '#/staff', text: 'Book Revision Requests' }), ' · ',
      el('a', { class: 'backlink', href: '#/staff/gatherings', text: 'Gatherings' }), ' · ',
      el('a', { class: 'backlink', href: '#/staff/claims', 'data-testid': 'po-claims-link', text: 'Printed-book claims' })),
    el('section', { class: 'card' }, el('h1', { text: 'Physical book orders' }),
      el('p', { class: 'muted', text: 'Every printed book: Gathering books and copies, ScrapCasion scrapbooks and Keepsakes. Failed, stuck (ready for the printer for more than 24 hours) and held books need staff; DayCasion support is emailed about each one.' }),
      filters, host)));
    if (focus) document.querySelector(`[data-testid=${focus}]`)?.focus();
  }

  // the staff landing page (Book Revision Requests, staff.js) links here, next to its Gatherings link
  function landingLink() {
    const a = document.querySelector('[data-testid=staff-gatherings]');
    if (!a || document.querySelector('[data-testid=staff-orders]')) return;
    a.closest('p').after(el('p', { class: 'small' }, el('a', { href: '#/staff/orders', 'data-testid': 'staff-orders', text: 'Physical book orders' }),
      ' (every printed book: payment, printing and tracking)'));
    if (window.DcStaffClaims) window.DcStaffClaims.landingLink();
  }

  window.DcOrders = { route, landingLink };
})();
