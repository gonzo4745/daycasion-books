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
 * only). No browser dialogs are used.
 * Fulfilment resilience (requirements 13/14, 5 Dec 2026): administration is exception-driven. The page opens on "Needs
 * attention" (orders with an open fulfilment incident, view 'attention'); "Awaiting printer payment" (RPI hasn't charged
 * yet), "Stalled at printer" (open stalled / payment / tracking / not-found incidents) and "All orders" (no view) are one
 * click away, and every order stays searchable (server-side search, which switches to All orders so every match is
 * found). A Gathering's link (#/staff/orders/<id>) opens on All orders, so nothing of that event is hidden. Paging is
 * keyset (the server's `next`), 100 orders a page. The "Open incidents" panel (dc_admin_fulfilment_incidents) keeps every
 * unresolved incident visible, test (sandbox) ones marked TEST, each closable with a required note
 * (dc_admin_fulfilment_incident_close; closing doesn't fix anything at RPI: if the condition is still there the monitor
 * opens a new incident). Each order row shows RPI's status, since when, RPI's estimated ship date and its open incidents. */
(function () {
  'use strict';
  if (window.DC_FRAMED) return;
  let X = null, seq = 0;
  const state = { product: '', status: '', event: '', mode: '', comp: '', view: 'attention', q: '', resolved: false };
  const PAGE = 100; // orders per page (keyset paging: "Load more")
  const VIEWS = [['attention', 'Needs attention'], ['awaiting_payment', 'Awaiting printer payment'], ['stalled', 'Stalled at printer'], ['', 'All orders']];
  const VIEW_NOTE = { attention: 'Orders with an open fulfilment incident.', awaiting_payment: 'At RPI, waiting for RPI to charge DayCasion\'s card (RPI doesn\'t print until it is paid).',
    stalled: 'Open incidents: no printer progress, payment failed or pending, tracking missing, or not found at RPI.', '': 'Every printed book, newest first.' };
  const EMPTY = { attention: 'Nothing needs attention: no order has an open incident.', awaiting_payment: 'No order is waiting for RPI\'s payment.',
    stalled: 'No order is stalled at the printer.', '': 'No orders match these filters.' };
  // incident kinds: the labels of the administrator alert email (supabase/functions/email-outbox-sender/templates.ts PRINT_PROBLEMS)
  const KIND = {
    rpi_payment_failed: 'RPI couldn\'t charge DayCasion\'s card for this order (RPI retries the next day)',
    rpi_payment_pending: 'RPI\'s charge for this order has been pending for 30 hours or more (RPI doesn\'t print it until it\'s paid)',
    printer_stalled: 'No printer progress for 5 calendar days or past RPI\'s estimated ship date',
    tracking_missing: 'RPI reported the order shipped 48 hours ago or more, but no tracking number has arrived',
    rpi_event_unmatched: 'RPI sent status updates for a printer order DayCasion doesn\'t know (unmatched for 24 hours or more)',
    rpi_order_not_found: 'RPI doesn\'t know this order (RPI answered Not Found for its printer order)',
    rpi_environment_mismatch: 'RPI\'s sandbox/production flag for this order doesn\'t match DayCasion\'s (RPI\'s answer was not applied)',
    printer_exception_after_shipped: 'The printer reported another status (such as EXCEPTION) after the order had shipped (needs checking at RPI)',
    rpi_unreachable: 'RPI can\'t be reached (errors or timeouts) for more than an hour; DayCasion keeps retrying',
    rpi_price_unavailable: 'RPI couldn\'t price this production order 3 times in a row; it stays held until a valid price is received',
    rpi_credentials_missing: 'The print worker has no RPI credentials for this environment, so nothing can be sent to or checked at RPI',
    worker_stopped: 'The print worker isn\'t running while orders are outstanding',
    rpi_reconciliation_backlog: 'The RPI status checks are falling behind (orders overdue for a check by 2 hours or more)' };
  // the same, short (the badges on an order's row)
  const KIND_SHORT = { rpi_payment_failed: 'RPI payment failed', rpi_payment_pending: 'RPI payment pending', printer_stalled: 'Stalled at printer',
    tracking_missing: 'Tracking missing', rpi_event_unmatched: 'Unmatched RPI updates', rpi_order_not_found: 'Not found at RPI',
    rpi_environment_mismatch: 'Sandbox/production mismatch', printer_exception_after_shipped: 'Printer exception after shipping', rpi_unreachable: 'RPI unreachable',
    rpi_price_unavailable: 'RPI price unavailable', rpi_credentials_missing: 'RPI credentials missing', worker_stopped: 'Print worker stopped',
    rpi_reconciliation_backlog: 'RPI checks behind' };
  const kindText = (k) => KIND[k] || String(k || 'Incident').replace(/_/g, ' ');
  // RPI's own order statuses (stored lower-case on the shipment)
  const PRINTER = { pending: 'Pending', submitted: 'Submitted', received: 'Received', validating: 'Validating', valid_awaiting_payment: 'Awaiting RPI payment',
    valid_holding_bin: 'Paid, waiting to print', printing: 'Printing', received_by_printer: 'Received by the printer', in_production: 'In production',
    ready_to_ship: 'Ready to ship', shipped: 'Shipped', cancelled: 'Cancelled', failed: 'Failed', rejected: 'Rejected', exception: 'Exception', error: 'Error' };
  const ordNo = (id) => String(id || '').slice(0, 8).toUpperCase(); // the order number in emails and on the customer's pages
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
  const day = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d || '') ? new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : (d || ''));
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
    // a Gathering's link opens on its orders (All orders: nothing of the event is hidden); the plain page then shows every
    // event again, on Needs attention
    if (gathering) { state.event = gathering; state.view = ''; state.q = ''; state.linked = true; }
    else if (state.linked) { state.event = ''; state.view = 'attention'; state.linked = false; }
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
  // one page of orders: the first (cursor null), or the next one from the previous page's `next` (keyset: before_created_at
  // + before_id). A server without keyset paging (no `next` in its answer) is paged by offset, as before.
  async function fetchPage(cursor) {
    const f = { limit: PAGE, ...(cursor || {}) };
    if (['problems', 'stuck', 'held'].includes(state.status)) f.only_problems = true; else if (state.status) f.status = state.status;
    if (state.event && state.event !== 'none') f.gathering_id = state.event;
    if (state.comp) f.complimentary = state.comp === 'yes'; // Round 8 (server filter)
    if (state.view) f.view = state.view;
    if (state.q) f.q = state.q;
    return X.rpc('dc_admin_physical_orders', { p_filter: f });
  }
  const nextOf = (d, loaded, total) => (d.next !== undefined ? d.next : loaded < total ? { offset: loaded } : null);
  async function view(keep, focus) {
    const my = seq;
    if (!keep) loading();
    const [r, ri] = await Promise.all([fetchPage(null), X.rpc('dc_admin_fulfilment_incidents', { p_filter: { include_resolved: state.resolved, limit: 100 } })]);
    if (my !== seq) return;
    if (denied(r)) return problem('This area is for DayCasion staff', 'Sign in with a DayCasion staff account to see physical book orders.');
    if (!r.ok) return problem('We couldn\'t load the orders', X.plainErr(r, 'Please try again.'));
    // the total is the first page's (the count of every match); later pages only add rows
    let items = r.data.items || [], next = nextOf(r.data, (r.data.items || []).length, r.data.total || 0);
    const total = r.data.total || 0, keyset = r.data.next !== undefined;
    for (const i of items) if (i.event) events.set(i.event.id, i.event);
    const host = el('div', { 'data-testid': 'po-results' });
    // what is shown: the views (toggle buttons; one is pressed), the search, then the filters
    const pick = (v) => { if (state.view === v) return; state.view = v; seq++; view(false, `po-view-${v || 'all'}`); };
    const views = el('div', { class: 'poviews', role: 'group', 'aria-label': 'Which orders', 'data-testid': 'po-views' },
      VIEWS.map(([v, t]) => el('button', { type: 'button', 'aria-pressed': String(state.view === v), 'data-testid': `po-view-${v || 'all'}`, 'data-view': v, text: t, onclick: () => pick(v) })));
    const qIn = el('input', { type: 'search', id: 'po-q', 'data-testid': 'po-q', maxlength: 200, value: state.q, autocomplete: 'off', 'aria-describedby': 'po-q-help' });
    const search = el('form', { class: 'gform posearch', role: 'search', 'data-testid': 'po-search-form', onsubmit: (e) => {
      e.preventDefault();
      const q = qIn.value.trim().replace(/^#/, '');
      // searching looks through every order (All orders), so no match is hidden by a view
      state.q = q; if (q) state.view = ''; seq++; view(false, 'po-q');
    } }, el('label', { class: 'field', for: 'po-q' }, el('span', { class: 'flabel', text: 'Search every order' }), qIn),
    el('div', { class: 'actions' }, el('button', { type: 'submit', class: 'btn small', 'data-testid': 'po-search', text: 'Search' }),
      state.q ? el('button', { type: 'button', class: 'btn small secondary', 'data-testid': 'po-clear', text: 'Clear',
        onclick: () => { state.q = ''; seq++; view(false, 'po-q'); } }) : null),
    el('p', { class: 'small muted', id: 'po-q-help', text: 'Order number (or its start), RPI order number, customer email, gift code or reference, or book title. Searching shows All orders.' }));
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
    const viewName = (VIEWS.find(([v]) => v === state.view) || VIEWS[3])[1];
    const anyFilter = !!(state.product || state.status || state.event || state.mode || state.comp);
    const draw = (focusRow) => {
      const list = filtered(items);
      const more = next ? el('div', { class: 'actions' }, el('button', { type: 'button', class: 'btn secondary', text: 'Load more', 'data-testid': 'po-more',
        onclick: async (e) => {
          const b = e.currentTarget, my2 = seq; b.disabled = true; b.textContent = 'Loading…';
          const r2 = await fetchPage(next);
          if (my2 !== seq) return;
          if (!r2.ok) { b.disabled = false; b.textContent = 'Load more'; moreErr.textContent = X.plainErr(r2, 'More orders couldn\'t be loaded. Please try again.'); return; }
          const add = r2.data.items || [];
          for (const i of add) if (i.event) events.set(i.event.id, i.event);
          const first = add[0] && add[0].order_id;
          items = items.concat(add); next = keyset ? r2.data.next : nextOf(r2.data, items.length, total);
          draw(first);
        } }), el('span', { class: 'err small', role: 'alert', 'data-testid': 'po-more-error' })) : null;
      const moreErr = more ? more.querySelector('[data-testid=po-more-error]') : null;
      host.replaceChildren(...[
        el('p', { class: 'small muted', 'data-testid': 'po-count', text: `${list.length} order${list.length === 1 ? '' : 's'} shown${next ? ` (the newest ${items.length} of ${total} loaded)` : ''}.` }),
        list.length ? el('div', { class: 'gtable-wrap' }, el('table', { class: 'gtable potable', 'data-testid': 'po-table' },
          el('caption', { class: 'po-sr', text:`Physical book orders: ${viewName}${state.q ? `, search “${state.q}”` : ''}` }),
          el('thead', {}, el('tr', {}, ['Date', 'Customer', 'Product', 'Event', 'Copies', 'Payment', 'Printing', 'Tracking', 'Flags', ''].map((t) => el('th', { scope: 'col', text: t })))),
          el('tbody', {}, list.map(row)))) : el('p', { class: 'muted', 'data-testid': 'po-empty', text: state.q ? `No orders match “${state.q}”${state.view ? ` in ${viewName}` : ''}${anyFilter ? ' with these filters' : ''}.`
            : !anyFilter ? EMPTY[state.view] : state.view ? `No orders in ${viewName} match these filters.` : EMPTY[''] }), more].filter(Boolean));
      // after Load more, keyboard focus moves to the first new order
      if (focusRow) host.querySelector(`[data-testid=po-row][data-id="${focusRow}"]`)?.focus();
    };
    const row = (i) => {
      const f = i.fulfilment || {}, t = i.tracking;
      // RPI's status, since when, RPI's estimated ship date (fulfilment resilience); an older server: its shipment status
      const pr = i.printer || null, prSt = pr ? pr.status : f.shipment_status;
      const printer = prSt && (pr || prSt !== f.status) ? el('div', { class: 'small', 'data-testid': 'po-printer' },
        `RPI status: ${PRINTER[prSt] || prSt}${pr && pr.since ? ` since ${when(pr.since)}` : ''}`,
        pr && pr.estimated_ship_date ? el('div', { class: 'muted', 'data-testid': 'po-est-ship', text: `RPI estimated ship date ${day(pr.estimated_ship_date)}` }) : null) : null;
      const incs = Array.isArray(i.incidents) ? i.incidents : [];
      const details = [f.environment ? `RPI ${f.environment}` : null,
        f.vendor_order_id ? `Printer order ${f.vendor_order_id}` : null, f.submit_failures ? `${f.submit_failures} failed submission${f.submit_failures === 1 ? '' : 's'}` : null,
        f.last_error ? `Error: ${f.last_error}` : null, f.last_submit_error && f.last_submit_error !== f.last_error ? `Last submission: ${f.last_submit_error}` : null,
        f.delivery_state ? `Ships to ${f.delivery_state}` : null, f.delivered_at ? `Delivered ${when(f.delivered_at)} (recorded from tracking)` : null].filter(Boolean);
      const releasable = f.status === 'failed' && (held(i) || printerErr(i));
      return el('tr', { 'data-testid': 'po-row', 'data-id': i.order_id, tabindex: '-1', class: incs.length ? 'poattn' : null },
        el('td', {}, el('div', { text: when(i.created_at) }), el('div', { class: 'small muted', 'data-testid': 'po-ordno', text: `Order ${ordNo(i.order_id)}` })),
        el('td', {}, el('div', { text: i.customer || '(account deleted)' }), i.email && i.email !== i.customer ? el('div', { class: 'small muted', text: i.email }) : null),
        el('td', {}, el('div', { text: TYPE[i.type] || i.type }), el('div', { class: 'small muted', text: [i.format, i.pages ? `${i.pages} pages` : null, i.title || null].filter(Boolean).join(' · ') })),
        el('td', {}, i.event?.complimentary ? el('a', { href: `#/staff/gifts/${i.event.id}`, 'data-testid': 'po-gift-link', text: 'Complimentary gift' })
          : i.event ? `${i.event.name}${i.event.is_test ? ' (test event)' : ''}` : '—'),
        el('td', { text: String(i.quantity ?? 1) }),
        el('td', { class: 'small', 'data-testid': 'po-pay', text: payText(i.payment, i) }),
        el('td', {}, el('div', { 'data-testid': 'po-status', text: statusText(i) }), printer, details.map((x) => el('div', { class: 'small muted', text: x }))),
        el('td', { class: 'small', 'data-testid': 'po-tracking' }, t && (t.number || t.url) ? [t.url ? el('a', { href: t.url, target: '_blank', rel: 'noopener noreferrer', text: t.number || 'Track the parcel' })
          : el('span', { text: t.number }), t.carrier ? el('div', { class: 'muted', text: t.carrier }) : null] : '—'),
        el('td', { 'data-testid': 'po-flags' }, [
          // the order's open fulfilment incidents (details in the Open incidents panel); a sandbox one is marked TEST
          ...incs.map((x) => el('span', { class: 'stag not_applied poinc-badge', 'data-testid': 'po-inc-badge', 'data-kind': x.kind, title: `${kindText(x.kind)} (open since ${when(x.opened_at)})`,
            text: `${KIND_SHORT[x.kind] || kindText(x.kind)}${x.test ? ' · TEST' : ''}` })),
          i.complimentary ? el('span', { class: 'stag comp', 'data-testid': 'po-comp-badge', text: 'Complimentary' }) : null,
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
    // ---------------------------------------------------------- the Open incidents panel (unresolved incidents stay visible)
    const DETAIL = [['printer_status', 'Printer status', (v) => PRINTER[String(v).toLowerCase()] || v], ['payment_status', 'RPI payment status'],
      ['pending_since', 'Payment pending since', when], ['since', null, when], ['estimated_ship_date', 'RPI estimated ship date', day], ['shipped_at', 'Shipped', when],
      ['vendor_order_id', 'Printer order'], ['first_received_at', 'First unmatched update', when], ['events', 'Unmatched updates'],
      ['rpi_sandbox', 'RPI sandbox flag', String], ['reason', 'Reason', (v) => ({ worker_disabled: 'the worker is switched off', no_recent_run: 'no recent worker run, and none is running' })[v] || v],
      ['last_run_at', 'Last worker run', when], ['failures', 'Consecutive failures'], ['authorization_status', 'Price authorization'], ['per_run', 'Orders checked per run'],
      ['last_error', 'Last error'], ['error', 'Error']];
    const incDetails = (x) => { const d = x.details && typeof x.details === 'object' ? x.details : {};
      return DETAIL.filter(([k]) => d[k] != null && d[k] !== '').map(([k, label, fmt]) => `${label || (x.kind === 'printer_stalled' ? 'No progress since' : 'Failing since')}: ${String((fmt || String)(d[k])).slice(0, 200)}`); };
    const incident = (x) => {
      const open = !x.resolved_at;
      return el('li', { class: `poinc-item${open ? '' : ' resolved'}`, 'data-testid': 'po-incident', 'data-id': x.id, 'data-kind': x.kind, 'data-open': String(open) },
        el('div', { class: 'poinc-head' }, el('strong', { 'data-testid': 'po-inc-label', text: kindText(x.kind) }),
          x.test ? el('span', { class: 'stag potest', 'data-testid': 'po-inc-test', title: 'A sandbox (test) incident: never emailed', text: 'TEST' }) : null,
          open ? null : el('span', { class: 'stag resolved', text: 'Resolved' })),
        el('div', { class: 'small muted' }, [`Opened ${when(x.opened_at)}`, x.last_seen_at && x.last_seen_at !== x.opened_at ? `last seen ${when(x.last_seen_at)}` : null,
          x.alerted_at ? `administrator emailed ${when(x.alerted_at)}` : null,
          x.environment ? `RPI ${x.environment}` : 'all environments'].filter(Boolean).join(' · ')),
        el('div', { class: 'small' }, x.order_id ? el('button', { type: 'button', class: 'textlink', 'data-testid': 'po-inc-order', 'data-id': x.order_id,
          'aria-label': `Show order ${ordNo(x.order_id)} (searches All orders)`, text: `Order ${ordNo(x.order_id)}`,
          onclick: () => { state.q = x.order_id; state.view = ''; seq++; view(false, 'po-q'); } })
          : el('span', { 'data-testid': 'po-inc-global', text: 'All orders (not one order)' })),
        incDetails(x).map((t) => el('div', { class: 'small muted', text: t })),
        open ? null : el('div', { class: 'small', 'data-testid': 'po-inc-resolution', text: `Resolved ${when(x.resolved_at)}${x.resolve_note ? `: ${x.resolve_note}` : ''}` }),
        open ? el('div', { class: 'actions' }, el('button', { type: 'button', class: 'btn small secondary', 'data-testid': 'po-inc-close', 'data-id': x.id,
          'aria-label': `Close with a note: ${KIND_SHORT[x.kind] || kindText(x.kind)}${x.order_id ? `, order ${ordNo(x.order_id)}` : ''}`, text: 'Close with a note', onclick: () => closeIncident(x) })) : null);
    };
    async function closeIncident(x) {
      const res = await ask({ title: 'Close this incident?', ok: 'Close the incident', noteLabel: 'What was done (kept with the incident)', missing: 'Enter a note: what was done.',
        text: [`${kindText(x.kind)}${x.order_id ? ` (order ${ordNo(x.order_id)})` : ''}${x.test ? ' · TEST (sandbox)' : ''}.`,
          'Closing records your note; it changes nothing at RPI and nothing for the customer. If the problem is still there, the monitor opens a new incident.'],
        run: async (note) => { const y = await X.rpc('dc_admin_fulfilment_incident_close', { p_id: x.id, p_note: note });
          return y.ok ? { data: y.data } : { error: X.plainErr(y, 'The incident couldn\'t be closed. Please try again.') }; } });
      if (!res) return;
      const y = window.scrollY;
      seq++; await view(true);
      window.scrollTo(0, y);
      document.querySelector('[data-testid=po-incidents] h2')?.focus({ preventScroll: true });
    }
    const incItems = ri.ok ? (ri.data.items || []) : [], openN = ri.ok ? ri.data.open || 0 : 0, openLive = ri.ok ? ri.data.open_live || 0 : 0;
    const openItems = incItems.filter((x) => !x.resolved_at), doneItems = incItems.filter((x) => x.resolved_at);
    const panel = el('section', { class: 'poinc', 'data-testid': 'po-incidents', 'aria-labelledby': 'po-inc-h' },
      el('h2', { id: 'po-inc-h', tabindex: '-1', text: 'Open incidents' }),
      !ri.ok ? el('p', { class: 'err', role: 'alert', 'data-testid': 'po-inc-error', text: `The incidents couldn't be loaded: ${X.plainErr(ri, 'Please try again.')}` })
        : el('p', { class: 'small muted', 'data-testid': 'po-inc-count', text: openN ? `${openN} open (${openLive} live, ${openN - openLive} test). Test (sandbox) incidents are never emailed.${openItems.length < openN ? ` The newest ${openItems.length} are listed.` : ''}`
          : 'No open incidents.' }),
      openItems.length ? el('ul', { class: 'poinc-list', 'data-testid': 'po-inc-open' }, openItems.map(incident)) : null,
      ri.ok ? el('label', { class: 'check small' }, el('input', { type: 'checkbox', 'data-testid': 'po-inc-resolved', checked: state.resolved,
        onchange: (e) => { state.resolved = e.currentTarget.checked; seq++; view(true, 'po-inc-resolved'); } }), ' Show recently resolved incidents') : null,
      state.resolved && ri.ok ? (doneItems.length ? el('ul', { class: 'poinc-list', 'data-testid': 'po-inc-done', 'aria-label': 'Recently resolved incidents' }, doneItems.map(incident))
        : el('p', { class: 'small muted', 'data-testid': 'po-inc-none-resolved', text: 'No resolved incidents.' })) : null);
    draw();
    const searchLine = state.q ? el('p', { class: 'small', 'data-testid': 'po-q-line' }, `Search: “${state.q}” in ${viewName}. `,
      el('button', { type: 'button', class: 'textlink', text: 'Clear the search', onclick: () => { state.q = ''; seq++; view(false, 'po-q'); } })) : null;
    X.show(X.page(el('p', { class: 'backline' }, el('a', { class: 'backlink', href: '#/staff', text: 'Book Revision Requests' }), ' · ',
      el('a', { class: 'backlink', href: '#/staff/gatherings', text: 'Gatherings' }), ' · ',
      el('a', { class: 'backlink', href: '#/staff/claims', 'data-testid': 'po-claims-link', text: 'Printed-book claims' })),
    el('section', { class: 'card' }, el('h1', { text: 'Physical book orders' }),
      el('p', { class: 'muted', text: 'Every printed book: Gathering books and copies, ScrapCasion scrapbooks and Keepsakes. The page opens on the orders that need attention; every order stays searchable under All orders. Failed, stuck (ready for the printer for more than 24 hours) and held books need staff; DayCasion support is emailed about each one.' }),
      panel, views, el('p', { class: 'small muted', 'data-testid': 'po-view-note', text: VIEW_NOTE[state.view] }),
      keyset ? null : el('p', { class: 'small err', 'data-testid': 'po-old-server', text: 'The server hasn\'t been updated for these views and search yet: every order is shown.' }),
      search, searchLine, filters, host)));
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
