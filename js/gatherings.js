/* books.daycasion.com staff workspace: ScrapCasion Gatherings (DayCasion administration only). Routes
 * #/staff/gatherings (every Gathering and a new one) and #/staff/gatherings/<id> (settings, authorization and the event
 * code, joining, attendees, history). Every call goes to the dc_gathering_admin_* server functions, which refuse anyone
 * without the 'gatherings' administrator scope (held by info@daycasion.com only). An event code is shown once, when
 * it is issued: the server keeps only its fingerprint and last four characters. Attendee scrapbooks and photos are
 * private and never shown here. */
(function () {
  'use strict';
  if (window.DC_FRAMED) return;
  let X = null, seq = 0;
  const STATUS = { draft: 'Draft (not authorized)', authorized: 'Authorized: open for joining', closed: 'Closed to new attendees', cancelled: 'Cancelled' };
  const ACTION = { created: 'Created', changed: 'Settings changed', authorized: 'Authorized and code issued', code_replaced: 'New code issued',
    code_revoked: 'Code turned off', status: 'Status changed', joined: 'Attendee joined', scrapbook_started: 'Scrapbook started',
    reminder_queued: 'Reminder email queued', retained_subscriber: 'Kept (subscriber)', cleaned_up: 'Removed after the deadline',
    sponsor_saved: 'Employer or billing changed', logo_set: 'Employer logo set', logo_removed: 'Employer logo removed', invoice_saved: 'Invoice saved',
    invoice_issued: 'Invoice issued', invoice_paid: 'Invoice payment recorded', invoice_void: 'Invoice voided', sponsored_redeemed: 'Sponsored book ordered' };
  const ORDER = { queued: 'Preparing print files', generating: 'Preparing print files', print_ready: 'Sent to the printer', submitted: 'At the printer',
    in_production: 'Being printed', shipped: 'Shipped', refunded: 'Refunded', cancelled: 'Cancelled', failed: 'Print files failed' };
  const KIND = { hosting_fee: 'Hosting fee', sponsored_books: 'Sponsored hardcovers', sponsored_shipping: 'Shipping for sponsored hardcovers', other: 'Other' };
  const usd = (c) => (c == null ? '' : `$${(Number(c) / 100).toFixed(2)}`);
  const cents = (v) => Math.round(Number(String(v).replace(/[$,\s]/g, '')) * 100);
  const ZONES = ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix', 'America/Los_Angeles', 'America/Anchorage', 'Pacific/Honolulu'];
  const el = (...a) => X.el(...a);
  const fill = (host, ...nodes) => host.replaceChildren(...nodes.flat().filter(Boolean));
  const denied = (r) => r && (r.status === 401 || r.status === 403 || /DayCasion administration/.test((r.data && r.data.message) || ''));
  const day = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '');
  const lastDay = (g) => new Date(Date.parse(g.access_ends_at) - 1000).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric', timeZone: g.time_zone });
  const when = (iso, tz) => (iso ? new Date(iso).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: tz || undefined, timeZoneName: tz ? 'short' : undefined }) : '');
  const gb = (b) => Math.round((Number(b) / 1073741824) * 10) / 10;
  const field = (label, input, help) => el('label', { class: 'field' }, el('span', { class: 'flabel', text: label }), input, help ? el('span', { class: 'small muted', text: help }) : null);
  const tag = (text, cls) => el('span', { class: `stag ${cls || ''}`, text });
  const back = () => el('p', { class: 'backline' }, el('a', { class: 'backlink', href: '#/staff/gatherings', text: 'Gatherings' }));
  const loading = () => X.show(X.page(el('div', { class: 'center' }, el('div', { class: 'spinner', role: 'status', 'aria-label': 'Loading' }))));
  function problem(title, text) {
    X.show(X.page(el('section', { class: 'card' }, el('h1', { text: title }), el('p', { class: 'muted', text }),
      el('div', { class: 'actions' }, el('a', { class: 'btn', href: '#/', text: 'My Keepsakes' })))));
  }
  const notAdmin = () => problem('This area is for DayCasion administration', 'Only the DayCasion administrator account can create and manage Gatherings.');

  let tracking = false;
  function route(ctx, { id }) {
    X = ctx; seq++;
    // leaving the page closes any dialog (the only time one closes without its buttons)
    document.querySelectorAll('dialog[open]').forEach((d) => { d.dataset.force = '1'; d.close(); d.remove(); });
    // the control that starts an action (keyboard focus returns to it after the page is redrawn)
    if (!tracking) { tracking = true; document.addEventListener('click', (e) => { const c = e.target.closest && e.target.closest('button[data-testid], summary[data-testid]');
      if (c && !c.closest('dialog')) lastControl = { testid: c.dataset.testid, id: c.dataset.id || null, sec: c.closest('[data-sec]')?.dataset.sec || null }; }, true); }
    return id ? detailView(id) : listView();
  }

  // ------------------------------------------------------------ the form (new and existing Gatherings)
  function form(g, onSaved) {
    const inp = (attrs) => el('input', attrs);
    const name = inp({ type: 'text', maxlength: 120, required: true, value: g?.name || '', 'data-testid': 'g-name' });
    const date = inp({ type: 'date', required: true, value: g?.event_date || '', 'data-testid': 'g-date' });
    const tz = el('select', { 'data-testid': 'g-tz' }, [...new Set([...(g ? [g.time_zone] : []), ...ZONES])].map((z) => el('option', { value: z, text: z.replace('_', ' '), selected: (g ? g.time_zone : 'America/Chicago') === z })));
    const host = inp({ type: 'text', maxlength: 120, value: g?.host_name || '', 'data-testid': 'g-host' });
    const max = inp({ type: 'number', min: 1, max: 5000, required: true, value: g?.max_attendees ?? '', 'data-testid': 'g-max' });
    const kind = el('select', { 'data-testid': 'g-type' }, [['family', 'Family or private event'], ['corporate', 'Corporate event (employer-sponsored books)']]
      .map(([v, t]) => el('option', { value: v, text: t, selected: (g?.event_type || 'family') === v })));
    const sponsored = inp({ type: 'number', min: 1, max: 5000, value: g?.sponsored_hardcovers ?? '', 'data-testid': 'g-sponsored' });
    const sponsoredField = field('Employer-sponsored hardcovers', sponsored, 'One per eligible employee; no more than the authorized attendees. No additional employer-paid books beyond this number.');
    const showSponsored = () => { sponsoredField.hidden = kind.value !== 'corporate'; };
    kind.addEventListener('change', showSponsored); showSponsored();
    const photos = inp({ type: 'number', min: 1, max: 2000, value: g?.upload_count_limit ?? 300, 'data-testid': 'g-photos' });
    const size = inp({ type: 'number', min: 1, max: 10, step: 0.5, value: g ? gb(g.upload_bytes_limit) : 2, 'data-testid': 'g-size' });
    const closes = inp({ type: 'datetime-local', value: g?.join_closes_custom && g.join_closes_at ? new Date(Date.parse(g.join_closes_at) - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '', 'data-testid': 'g-closes' });
    const notes = el('textarea', { rows: 3, maxlength: 2000, 'data-testid': 'g-notes' }); notes.value = g?.notes || '';
    const test = inp({ type: 'checkbox', checked: !!g?.is_test, 'data-testid': 'g-test' });
    const err = el('p', { class: 'err', role: 'alert' });
    const save = el('button', { type: 'submit', class: 'btn', text: g ? 'Save changes' : 'Create Gathering', 'data-testid': 'g-save' });
    const f = el('form', { class: 'gform', onsubmit: async (e) => {
      e.preventDefault(); err.textContent = '';
      if (name.value.trim().length < 3) { err.textContent = 'Give the Gathering a name (3 to 120 characters).'; return; }
      if (!date.value) { err.textContent = 'Choose the event date.'; return; }
      if (!(Number(max.value) >= 1)) { err.textContent = 'Enter the number of authorized attendees.'; return; }
      if (kind.value === 'corporate' && !(Number(sponsored.value) >= 1)) { err.textContent = 'Enter the number of employer-sponsored hardcovers (one per eligible employee).'; return; }
      if (kind.value === 'corporate' && Number(sponsored.value) > Number(max.value)) { err.textContent = 'Sponsored hardcovers can\'t be more than the authorized attendees.'; return; }
      const p = { name: name.value.trim(), event_date: date.value, time_zone: tz.value, host_name: host.value.trim(), notes: notes.value.trim(),
        max_attendees: Number(max.value), event_type: kind.value, sponsored_hardcovers: kind.value === 'corporate' ? Number(sponsored.value) : '', upload_count_limit: Number(photos.value) || 300,
        upload_bytes_limit: Math.round((Number(size.value) || 2) * 1073741824), join_closes_at: closes.value ? new Date(closes.value).toISOString() : '', is_test: test.checked };
      save.disabled = true;
      const r = await X.rpc('dc_gathering_admin_save', { p_id: g ? g.id : null, p });
      save.disabled = false;
      if (denied(r)) return notAdmin();
      if (!r.ok) { err.textContent = X.plainErr(r, 'The Gathering couldn\'t be saved.'); return; }
      onSaved(r.data);
    } },
    field('Event name', name), el('div', { class: 'grow2' }, field('Event date', date), field('Time zone', tz, 'Access, reminders and the deadline follow this time zone.')),
    field('Host (optional)', host),
    field('Event type', kind),
    el('div', { class: 'grow2' }, field('Authorized attendees', max, 'Required. Nobody can join once this many have joined.'), sponsoredField),
    field('Extend joining until (optional)', closes, 'Joining closes at the end of the event day unless you extend it here.'),
    el('div', { class: 'grow2' }, field('Photos per attendee', photos, 'For attendees without a DayCasion subscription.'), field('Upload space per attendee (GB)', size)),
    field('Notes for DayCasion (optional)', notes),
    el('label', { class: 'check' }, test, ' Test event (can be joined before Gatherings open to everyone)'),
    el('p', { class: 'small muted', text: 'Product: hardcover scrapbook only. Non-subscribers can work on their scrapbook until the end of day 30 after the event date, with reminder emails on days 20, 25 and 29; then their Gathering scrapbook and uploads are removed. Subscribers keep theirs.' }),
    err, el('div', { class: 'actions' }, save));
    return f;
  }

  // ------------------------------------------------------------ the list
  async function listView() {
    document.title = 'Gatherings · DayCasion administration';
    loading();
    const my = seq;
    const r = await X.rpc('dc_gathering_admin_list');
    if (my !== seq) return;
    if (denied(r)) return notAdmin();
    if (!r.ok) return problem('We couldn\'t load the Gatherings', X.plainErr(r, 'Please try again.'));
    const list = r.data.gatherings || [];
    const host = el('div');
    const row = (g) => el('li', {}, el('a', { href: `#/staff/gatherings/${g.id}`, class: 'reqbook', 'data-testid': 'g-row' },
      el('span', { class: 'rtitle', text: `${g.name}${g.is_test ? ' (test)' : ''}` }),
      el('span', { class: 'small muted', text: `${day(g.event_date)} · ${g.time_zone}${g.host_name ? ` · host ${g.host_name}` : ''}` }),
      el('span', { class: 'small' }, tag(STATUS[g.status] || g.status, g.status === 'authorized' ? 'applied' : g.status === 'cancelled' ? 'not_applied' : ''),
        ` ${g.attendees} attendee${g.attendees === 1 ? '' : 's'}${` of ${g.max_attendees}`}${g.event_type === 'corporate' ? ` · corporate, ${g.sponsored_hardcovers} sponsored` : ''} · ${g.scrapbooks} scrapbook${g.scrapbooks === 1 ? '' : 's'}`
        + `${g.code_active ? ` · code …${g.code_hint}` : ''} · access until ${lastDay(g)}`)));
    fill(host, el('section', { class: 'card' }, el('h1', { text: 'Gatherings' }),
      el('p', { class: 'muted', text: 'Hosted events whose attendees make their own private scrapbook in ScrapCasion Studio on the web. Create a Gathering, authorize it to issue its event code, then give the code to the host.' }),
      r.data.enabled ? null : el('p', { class: 'small', text: 'Gatherings aren\'t open to customers yet: only events marked as test events can be joined.' }),
      list.length ? el('ul', { class: 'reqbooks', 'data-testid': 'g-list' }, list.map(row)) : el('p', { text: 'No Gatherings yet.' })),
    el('section', { class: 'card' }, el('h2', { text: 'New Gathering' }), form(null, (g) => { location.hash = `#/staff/gatherings/${g.id}`; })));
    X.show(X.page(el('p', { class: 'backline' }, el('a', { class: 'backlink', href: '#/staff', text: 'Book Revision Requests' })), host));
  }

  // ------------------------------------------------------------ in-page dialogs
  // The browser's own confirm / prompt / alert boxes can close when the administrator clicks elsewhere (some browsers
  // and embedded views dismiss them), and what was typed is lost. These dialogs stay open until their Cancel or action
  // button is chosen: Esc and clicks outside do nothing. The action runs inside the dialog; if the server refuses, its
  // message is shown there and everything typed stays.
  function keepOpen(dlg, isDone) {
    dlg.setAttribute('closedby', 'none');
    dlg.addEventListener('cancel', (e) => e.preventDefault());
    // a browser that closes it anyway (a repeated Esc): open it again, as it was
    dlg.addEventListener('close', () => { if (!isDone() && !dlg.dataset.force && dlg.isConnected) dlg.showModal(); });
  }
  function modal({ title, text = [], fields = [], ok = 'OK', danger = false, cancel = 'Cancel', run }) {
    return new Promise((resolve) => {
      let finished = false;
      const dlg = el('dialog', { class: 'dlg staff gmodal', 'aria-labelledby': 'gm-h', 'data-testid': 'g-modal' });
      const err = el('p', { class: 'err', role: 'alert', 'data-testid': 'gm-error' });
      const inputs = fields.map((f) => [f, el('input', { type: f.type || 'text', id: `gm-${f.key}`, value: f.value ?? '', maxlength: f.maxlength, max: f.max,
        placeholder: f.placeholder, autocomplete: 'off', 'data-testid': `gm-${f.key}` })]);
      const okBtn = el('button', { type: 'submit', class: `btn${danger ? ' danger' : ''}`, text: ok, 'data-testid': 'gm-ok' });
      const cancelBtn = cancel ? el('button', { type: 'button', class: 'btn secondary', text: cancel, 'data-testid': 'gm-cancel', onclick: () => done(null) }) : null;
      const done = (v) => { finished = true; dlg.close(); dlg.remove(); resolve(v); };
      const busy = (on) => { okBtn.disabled = on; if (cancelBtn) cancelBtn.disabled = on; okBtn.textContent = on ? 'Working…' : ok; };
      const form = el('form', { class: 'inner gform', novalidate: true, onsubmit: async (e) => { // (the checks below, with their messages here)
        e.preventDefault(); err.textContent = '';
        const values = {};
        for (const [f, i] of inputs) {
          const v = i.value.trim();
          const problem = !v && f.required ? (f.missing || `Enter the ${f.label.toLowerCase()}.`) : f.check ? f.check(v) : null;
          if (problem) { err.textContent = problem; i.focus(); return; }
          values[f.key] = v;
        }
        if (!run) return done(values);
        busy(true);
        let res; try { res = await run(values); } catch (e2) { res = { error: 'That didn\'t work. Please try again.' }; }
        busy(false);
        if (res && res.error) { err.textContent = res.error; return; }
        done(res || values);
      } }, ...[].concat(text).filter(Boolean).map((t) => el('p', { text: t })), ...inputs.map(([f, i]) => field(f.label, i, f.help)), err,
        el('div', { class: 'actions' }, cancelBtn, okBtn));
      dlg.append(el('div', { class: 'dhead' }, el('h2', { id: 'gm-h', text: title })), form);
      keepOpen(dlg, () => finished);
      document.body.append(dlg); dlg.showModal();
      (inputs[0]?.[1] || okBtn).focus();
    });
  }
  const notice = (title, text) => modal({ title, text, cancel: null });
  const today = () => { const t = new Date(); return new Date(t.getTime() - t.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }; // local date
  // a server action: { data } or { error } (or { denied } after showing the not-an-administrator page)
  async function call(fn, args) {
    const r = await X.rpc(fn, args);
    if (denied(r)) { document.querySelectorAll('dialog[open]').forEach((d) => { d.dataset.force = '1'; d.close(); d.remove(); }); notAdmin(); return { denied: true }; }
    return r.ok ? { data: r.data } : { error: X.plainErr(r, 'That didn\'t work. Please try again.') };
  }

  // ------------------------------------------------------------ staying in place after an action
  // An action redraws the Gathering with the server's new state. The page then returns to where the administrator was:
  // the same section at the same height on the screen, the same panels open, keyboard focus on the same control, and
  // anything typed but not yet saved in OTHER forms kept (the form just saved shows what was saved).
  const drawn = new WeakMap(); // each field's value as drawn: only fields the administrator changed are carried over
  let lastControl = null; // the control that started the action (focus returns to it)
  const keyOf = (i) => i.dataset.k || i.dataset.testid;
  const valueOf = (i) => (i.type === 'checkbox' ? i.checked : i.value);
  function remember(root) { root.querySelectorAll('input:not([type=file]), select, textarea').forEach((i) => { if (keyOf(i)) drawn.set(i, valueOf(i)); }); }
  function capture({ drop = [] } = {}) {
    const secs = [...document.querySelectorAll('[data-sec]')];
    const line = 96; // just below the top of the screen
    const at = secs.filter((s) => { const r = s.getBoundingClientRect(); return r.top <= line && r.bottom > line; }).pop()
      || secs.find((s) => s.getBoundingClientRect().top > line) || null;
    const dropped = (i) => drop.some((d) => i.closest(`[data-sec="${d}"]`));
    const drafts = {};
    document.querySelectorAll('[data-sec] input:not([type=file]), [data-sec] select, [data-sec] textarea').forEach((i) => {
      if (keyOf(i) && drawn.has(i) && drawn.get(i) !== valueOf(i) && !dropped(i)) drafts[keyOf(i)] = valueOf(i); });
    const lines = document.querySelector('[data-k="newinv-lines"]');
    return { sec: at?.dataset.sec ?? null, offset: at ? at.getBoundingClientRect().top : 0, y: window.scrollY, drafts,
      lines: lines && !drop.includes('newinv') && lines.dataset.drawn !== JSON.stringify(lines.read()) ? lines.read() : null,
      open: [...document.querySelectorAll('details[data-k]')].filter((d) => d.open && !drop.includes(d.dataset.k)).map((d) => d.dataset.k),
      focus: lastControl };
  }
  function restore(k) {
    remember(document);
    for (const [key, v] of Object.entries(k.drafts)) {
      const i = document.querySelector(`[data-k="${key}"], [data-testid="${key}"]`);
      if (i && i.matches('input, select, textarea')) { if (i.type === 'checkbox') i.checked = v; else i.value = v; }
    }
    for (const key of k.open) { const d = document.querySelector(`details[data-k="${key}"]`); if (d) d.open = true; }
    const s = k.sec && document.querySelector(`[data-sec="${k.sec}"]`);
    window.scrollTo(0, s ? window.scrollY + s.getBoundingClientRect().top - k.offset : k.y);
    if (k.focus) {
      const f = document.querySelector(`[data-testid="${k.focus.testid}"]${k.focus.id ? `[data-id="${k.focus.id}"]` : ''}`)
        || document.querySelector(`[data-sec="${k.focus.sec || k.sec}"] h3, [data-sec="${k.focus.sec || k.sec}"] h2`);
      if (f) { if (!f.matches('button, a, input, select, textarea, summary')) f.setAttribute('tabindex', '-1'); f.focus({ preventScroll: true }); }
    }
  }

  // ------------------------------------------------------------ one Gathering
  function showCode(code, g) {
    let finished = false;
    const dlg = el('dialog', { class: 'dlg staff', 'aria-labelledby': 'gc-h' });
    const copied = el('span', { class: 'small ok', role: 'status' });
    dlg.append(el('div', { class: 'dhead' }, el('h2', { id: 'gc-h', text: 'Event code' })), el('div', { class: 'inner' },
      el('p', { text: `Give this code to the host of ${g.name}. Attendees enter it at books.daycasion.com/studio (Join a Gathering).` }),
      el('p', { class: 'gcode', 'data-testid': 'g-code', text: code }),
      el('p', { class: 'small muted', text: 'This is the only time the code is shown: DayCasion keeps only a fingerprint of it. If it\'s lost, issue a new code (the old one stops working).' }),
      el('div', { class: 'actions' }, el('button', { type: 'button', class: 'btn secondary', text: 'Copy code', onclick: async () => {
        try { await navigator.clipboard.writeText(code); copied.textContent = 'Copied'; } catch (e) { copied.textContent = 'Select the code to copy it.'; } } }), copied,
        el('button', { type: 'button', class: 'btn', text: 'Done', 'data-testid': 'g-code-done', onclick: () => { finished = true; dlg.close(); dlg.remove(); } }))));
    keepOpen(dlg, () => finished); // the code is shown once: only Done closes it
    document.body.append(dlg); dlg.showModal();
  }
  async function detailView(id, keep) {
    if (!keep) loading();
    const my = seq;
    const [r, o] = await Promise.all([X.rpc('dc_gathering_admin_detail', { p_id: id }), X.rpc('dc_gathering_admin_orders_detail', { p_id: id })]);
    if (my !== seq) return;
    if (denied(r)) return notAdmin();
    if (!r.ok) return problem('We couldn\'t open this Gathering', X.plainErr(r, 'Please try again.'));
    const g = r.data;
    document.title = `${g.name} · Gatherings · DayCasion administration`;
    const refresh = (opts) => detailView(id, capture(opts));
    // an action without a question first: its error in a dialog, then the page in place
    const run = async (fn, args, opts) => { const x = await call(fn, args); if (x.denied) return null; if (x.error) { await notice('That didn\'t work', x.error); return null; } await refresh(opts); return x.data; };
    // a question first: the action runs inside the dialog (an error keeps it open), then the page in place
    const ask = async (q, fn, args, after) => {
      const res = await modal({ ...q, run: async () => { const x = await call(fn, args); return x.denied ? { denied: true } : x; } });
      if (res && res.data !== undefined) { await refresh(); if (after) after(res.data); }
    };
    const buttons = [];
    if (g.status === 'draft') buttons.push(el('button', { type: 'button', class: 'btn', text: 'Authorize and issue the code', 'data-testid': 'g-authorize',
      onclick: () => ask({ title: 'Authorize this Gathering?', text: `Authorize ${g.name}? Its event code is shown once, next.`, ok: 'Authorize' }, 'dc_gathering_admin_authorize', { p_id: id }, (d) => showCode(d.code, g)) }));
    if (g.status === 'authorized' || g.status === 'closed') {
      buttons.push(el('button', { type: 'button', class: 'btn secondary', text: g.code_active ? 'Issue a new code' : 'Issue a code', 'data-testid': 'g-newcode',
        onclick: () => ask({ title: g.code_active ? 'Issue a new code?' : 'Issue a code?', ok: 'Issue the code',
          text: g.code_active ? 'The current code stops working immediately (attendees who already joined keep their access).' : 'The code is shown once, next.' },
          'dc_gathering_admin_new_code', { p_id: id }, (d) => showCode(d.code, g)) }));
      if (g.code_active) buttons.push(el('button', { type: 'button', class: 'btn secondary', text: 'Turn off the code', 'data-testid': 'g-revoke',
        onclick: () => ask({ title: 'Turn off the code?', text: 'Nobody new can join with it (attendees keep their access).', ok: 'Turn off the code' }, 'dc_gathering_admin_revoke_code', { p_id: id }) }));
      buttons.push(g.status === 'authorized'
        ? el('button', { type: 'button', class: 'btn secondary', text: 'Close joining', 'data-testid': 'g-close',
          onclick: () => ask({ title: 'Close joining?', text: 'Attendees keep their access.', ok: 'Close joining' }, 'dc_gathering_admin_set_status', { p_id: id, p_status: 'closed' }) })
        : el('button', { type: 'button', class: 'btn secondary', text: 'Reopen joining', 'data-testid': 'g-reopen', onclick: () => run('dc_gathering_admin_set_status', { p_id: id, p_status: 'authorized' }) }));
    }
    if (g.status !== 'cancelled') buttons.push(el('button', { type: 'button', class: 'btn danger', text: 'Cancel Gathering', 'data-testid': 'g-cancel',
      onclick: () => ask({ title: `Cancel ${g.name}?`, danger: true, ok: 'Cancel the Gathering', cancel: 'Keep it',
        text: 'This can\'t be undone: the code stops working and attendees without a subscription can no longer edit their scrapbooks.' }, 'dc_gathering_admin_set_status', { p_id: id, p_status: 'cancelled' }) }));
    const people = g.attendee_list || [];
    const table = people.length ? el('div', { class: 'gtable-wrap' }, el('table', { class: 'gtable', 'data-testid': 'g-attendees' },
      el('thead', {}, el('tr', {}, ['Name', 'Email', 'Joined', 'Subscriber', 'Scrapbook', 'Photos', 'Reminders', 'Status'].map((t) => el('th', { text: t })))),
      el('tbody', {}, people.map((a) => el('tr', {}, el('td', { text: a.name || '—' }), el('td', { text: a.email || '' }), el('td', { text: when(a.joined_at) }),
        el('td', { text: a.subscriber ? 'Yes' : a.subscriber_at_join ? 'Not now' : 'No' }), el('td', { text: a.started ? 'Started' : 'Not started' }),
        el('td', { text: String(a.photos) }), el('td', { text: Object.keys(a.reminders || {}).sort((x, y) => x - y).map((k) => `day ${k}`).join(', ') || '—' }),
        el('td', { text: a.status === 'active' ? 'Active' : a.status === 'retained' ? 'Kept (subscriber)' : `Removed ${when(a.cleaned_at)}` })))))) : el('p', { class: 'muted', text: 'Nobody has joined yet.' });
    const dl = el('dl', { class: 'gfacts', 'data-testid': 'g-facts' }, [['Status', STATUS[g.status] || g.status], ['Event date', `${day(g.event_date)} (${g.time_zone})`], ['Product', 'Hardcover scrapbook'],
      ['Event code', g.code_active ? `Active, ends in …${g.code_hint} (issued ${when(g.code_issued_at)})` : g.status === 'draft' ? 'Issued when authorized' : 'Off'],
      ['Joining closes', when(g.join_closes_at, g.time_zone)], ['Non-subscriber access until', `End of ${lastDay(g)}`],
      ['Attendees', `${g.attendees} of ${g.max_attendees} authorized`], ['Event type', g.event_type === 'corporate' ? `Corporate: ${g.sponsored_hardcovers} employer-sponsored hardcovers (one per eligible employee)` : 'Family or private event'],
      ['Scrapbooks started', String(g.scrapbooks)],
      ['Uploads per attendee', `${g.upload_count_limit} photos, ${gb(g.upload_bytes_limit)} GB`], ['Test event', g.is_test ? 'Yes' : 'No']]
      .flatMap(([k, v]) => [el('dt', { text: k }), el('dd', { text: v })]));
    const history = (g.history || []).map((e) => el('li', {}, el('span', { class: 'small muted', text: when(e.at) }), ' ',
      el('span', { text: `${ACTION[e.action] || e.action}${e.actor === 'admin' ? ' (DayCasion)' : e.actor === 'system' ? ' (automatic)' : ''}${e.action === 'status' && e.details?.status ? `: ${e.details.status}` : ''}${e.details?.day ? `: day ${e.details.day}` : ''}` })));
    X.show(X.page(back(),
      el('section', { class: 'card', 'data-sec': 'summary' }, el('h1', { text: g.name }), g.host_name ? el('p', { class: 'muted', text: `Host: ${g.host_name}` }) : null, dl,
        el('div', { class: 'actions' }, buttons)),
      el('section', { class: 'card', 'data-sec': 'attendees' }, el('h2', { text: 'Attendees' }),
        el('p', { class: 'small muted', text: 'Scrapbooks and photos are private to each attendee and aren\'t shown here.' }), table),
      ordersSection(g, o, { run, ask, refresh, keep }),
      g.status !== 'cancelled' ? el('section', { class: 'card', 'data-sec': 'settings' }, el('h2', { text: 'Settings' }), form(g, () => refresh({ drop: ['settings'] }))) : null,
      el('section', { class: 'card', 'data-sec': 'history' }, el('h2', { text: 'History' }), history.length ? el('ul', { class: 'ghistory' }, history) : el('p', { class: 'muted', text: 'Nothing yet.' }))));
    if (keep) restore(keep); else remember(document);
  }

  // ------------------------------------------------------------ orders and billing (Section 2)
  // Corporate events: the employer, the front-cover logo, the employer's invoices (bank transfer; sponsored books open
  // when paid invoices cover exactly the allocation) and the sponsored books ordered. Every event: attendees' orders and
  // revenue. Live billing stays off until DayCasion enables it; test events always print in the RPI sandbox.
  function ordersSection(g, r, { run, ask, refresh, keep }) {
    if (denied(r)) return el('section', { class: 'card', 'data-sec': 'orders' }, el('h2', { text: 'Orders and billing' }), el('p', { class: 'err', text: 'Only the DayCasion administrator can see this.' }));
    if (!r.ok) return el('section', { class: 'card', 'data-sec': 'orders', 'data-testid': 'g-orders' }, el('h2', { text: 'Orders and billing' }), el('p', { class: 'err', text: X.plainErr(r, 'Please try again.') }));
    const d = r.data, corp = d.event_type === 'corporate', sp = d.sponsorship, rev = d.revenue, pr = d.pricing || {};
    const parts = [el('h2', { text: 'Orders and billing' })];
    parts.push(el('dl', { class: 'gfacts', 'data-testid': 'g-billing-facts', 'data-sec': 'billing' }, [
      ['Billing mode', d.billing_mode === 'live' ? 'Live' : 'Test (sponsored books print in the RPI sandbox only)'],
      ...(corp ? [['Sponsorship', sp.status === 'active' ? `Active (confirmed ${when(sp.confirmed_at)})` : sp.status === 'void' ? 'Void' : 'Not confirmed: sponsored books can\'t be ordered yet'],
        ['Sponsored hardcovers', `${sp.redeemed} ordered of ${sp.allocation} · ${sp.remaining} left${sp.expired ? ' · the 30-day window has ended (unused books expire)' : ''}`],
        ['Employer', d.employer_name || '—'], ['Front-cover logo', d.logo ? `${d.logo.width} × ${d.logo.height} px (set ${when(d.logo.updated_at)})` : 'None']] : []),
      ['Book price', `${usd(pr.book_cents)} + ${usd(pr.shipping_cents)} shipping per copy · 8 × 10 in · up to ${pr.max_pages} pages`]]
      .flatMap(([k, v]) => [el('dt', { text: k }), el('dd', { text: v })])));
    if (corp) {
      // employer and billing mode
      const ename = el('input', { type: 'text', maxlength: 120, value: d.employer_name || '', 'data-testid': 'g-employer' });
      const mode = el('select', { 'data-testid': 'g-billing-mode' }, el('option', { value: 'test', text: 'Test (RPI sandbox only)', selected: d.billing_mode === 'test' }),
        el('option', { value: 'live', text: d.live_billing_enabled ? 'Live (real printing)' : 'Live (not enabled)', selected: d.billing_mode === 'live', disabled: !d.live_billing_enabled || g.is_test }));
      const save = el('button', { type: 'submit', class: 'btn secondary', text: 'Save employer', 'data-testid': 'g-employer-save' });
      parts.push(el('form', { class: 'gform', 'data-sec': 'employer', onsubmit: async (e) => { e.preventDefault(); save.disabled = true;
          await run('dc_gathering_admin_sponsor_save', { p_id: g.id, p: { employer_name: ename.value.trim(), billing_mode: mode.value } }, { drop: ['employer'] }); save.disabled = false; } },
        el('div', { class: 'grow2' }, field('Employer name', ename), field('Billing mode', mode, 'Live billing is off until DayCasion approves real printing. Test events are always test.')),
        el('div', { class: 'actions' }, save)));
      // logo
      const file = el('input', { type: 'file', accept: 'image/png,image/jpeg', 'data-testid': 'g-logo-file' });
      const lmsg = el('p', { class: 'small', role: 'status', 'data-testid': 'g-logo-msg' });
      const upload = el('button', { type: 'button', class: 'btn secondary', text: 'Upload logo', 'data-testid': 'g-logo-upload', onclick: async () => {
        const f = file.files[0]; lmsg.textContent = '';
        if (!f) { lmsg.textContent = 'Choose a PNG or JPEG file.'; return; }
        if (!['image/png', 'image/jpeg'].includes(f.type)) { lmsg.textContent = 'Use a PNG or JPEG logo.'; return; }
        if (f.size > (pr.logo?.max_bytes || 10485760)) { lmsg.textContent = 'The logo file is too large (10 MB at most).'; return; }
        let bmp; try { bmp = await createImageBitmap(f); } catch (e) { lmsg.textContent = 'This image couldn\'t be read.'; return; }
        if (bmp.width < (pr.logo?.min_px_w || 600)) { lmsg.textContent = `The logo must be at least ${pr.logo?.min_px_w || 600} pixels wide to print sharply.`; return; }
        upload.disabled = true; lmsg.textContent = 'Uploading…';
        const buf = await f.arrayBuffer();
        const sha = [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map((b) => b.toString(16).padStart(2, '0')).join('');
        const path = `_gatherings/${g.id}/logo-${Math.random().toString(36).slice(2, 10)}.${f.type === 'image/png' ? 'png' : 'jpg'}`;
        const up = await X.authed(`/storage/v1/object/scrapcasion/${path}`, { method: 'POST', raw: true, body: new Blob([buf], { type: f.type }), headers: { 'Content-Type': f.type, 'x-upsert': 'false' } });
        if (!up.ok) { upload.disabled = false; lmsg.textContent = 'The upload didn\'t work. Please try again.'; return; }
        const done = await run('dc_gathering_admin_logo_set', { p_id: g.id, p_path: path, p_sha256: sha, p_width: bmp.width, p_height: bmp.height });
        if (!done) { upload.disabled = false; lmsg.textContent = ''; }
      } });
      parts.push(el('div', { class: 'glogo', 'data-sec': 'logo' }, el('h3', { text: 'Front-cover logo' }),
        el('p', { class: 'small muted', text: `Printed on the FRONT cover only, centred at the top, inside a ${((pr.logo?.box_w_pt || 144) / 72).toFixed(2)} × ${((pr.logo?.box_h_pt || 44) / 72).toFixed(2)} in area. Attendees see this area in the editor; a book with text under it can't be approved. It becomes part of each attendee's proof; books already approved keep the logo they were approved with. PNG with a transparent background works best.` }),
        file, el('div', { class: 'actions' }, upload, d.logo ? el('button', { type: 'button', class: 'btn danger', text: 'Remove logo', 'data-testid': 'g-logo-remove',
          onclick: () => ask({ title: 'Remove the logo?', text: 'New proofs won\'t carry it. Books already approved keep the logo they were approved with.', ok: 'Remove the logo', danger: true },
            'dc_gathering_admin_logo_set', { p_id: g.id, p_path: null, p_sha256: null, p_width: null, p_height: null }) }) : null), lmsg));
    }
    // invoices
    const invs = d.invoices || [];
    parts.push(el('div', { 'data-sec': 'invoices' }, el('h3', { text: 'Employer invoices' }), invs.length ? el('div', { class: 'gtable-wrap' }, el('table', { class: 'gtable', 'data-testid': 'g-invoices' },
      el('thead', {}, el('tr', {}, ['Invoice', 'Status', 'Lines', 'Total', 'Payment', ''].map((t) => el('th', { text: t })))),
      el('tbody', {}, invs.map((i) => el('tr', { 'data-testid': 'g-invoice' }, el('td', { text: `${i.invoice_number}${i.billing_mode === 'test' ? ' (test)' : ''}` }),
        el('td', { text: i.status }), el('td', {}, i.lines.map((l) => el('div', { class: 'small', text: `${KIND[l.kind] || l.kind}: ${l.quantity} × ${usd(l.unit_cents)} = ${usd(l.amount_cents)}` }))),
        el('td', { text: usd(i.total_cents) }), el('td', { class: 'small', text: i.paid_at ? `Paid ${day(String(i.paid_at).slice(0, 10))} · ${i.payment_reference}` : i.issued_at ? `Issued ${day(String(i.issued_at).slice(0, 10))}` : '' }),
        el('td', {}, i.status === 'draft' ? el('button', { type: 'button', class: 'btn secondary', text: 'Issue', 'data-testid': 'g-inv-issue', 'data-id': i.id,
            onclick: (e) => { const b = e.currentTarget; b.disabled = true; run('dc_gathering_admin_invoice_status', { p_invoice_id: i.id, p_status: 'issued' }).then((x) => { if (!x) b.disabled = false; }); } }) : null,
          i.status === 'issued' ? el('button', { type: 'button', class: 'btn', text: 'Record bank transfer', 'data-testid': 'g-inv-paid', 'data-id': i.id, onclick: () => payment(i) }) : null,
          i.status !== 'void' ? el('button', { type: 'button', class: 'btn danger', text: 'Void', 'data-testid': 'g-inv-void', 'data-id': i.id,
            onclick: () => ask({ title: `Void ${i.invoice_number}?`, text: 'A voided invoice can\'t be issued or paid again.', ok: 'Void the invoice', danger: true, cancel: 'Keep it' },
              'dc_gathering_admin_invoice_status', { p_invoice_id: i.id, p_status: 'void' }) }) : null)))))) :
      el('p', { class: 'muted', text: 'No invoices yet.' })));
    // recording a payment: the reference and date are typed in the dialog and kept there if the server refuses
    async function payment(i) {
      let note = null;
      const res = await modal({ title: `Record the bank transfer for ${i.invoice_number}`, ok: 'Record payment',
        text: [`Amount: ${usd(i.total_cents)} from ${i.bill_to_name}.`, corp ? `When paid invoices cover all ${sp.allocation} sponsored hardcovers, attendees can order them.` : null],
        fields: [{ key: 'ref', label: 'Bank transfer reference', help: 'As shown on the bank statement.', required: true, maxlength: 200, missing: 'Enter the bank transfer reference.' },
          { key: 'on', label: 'Date received', type: 'date', value: today(), max: today(), required: true, missing: 'Enter the date the payment was received.',
            check: (v) => (!/^\d{4}-\d{2}-\d{2}$/.test(v) ? 'Enter the date as YYYY-MM-DD.' : v > today() ? 'The date received can\'t be in the future.' : null) }],
        run: async (v) => { const x = await call('dc_gathering_admin_invoice_status', { p_invoice_id: i.id, p_status: 'paid', p: { payment_reference: v.ref, paid_on: v.on } });
          if (x.denied) return { denied: true }; if (x.error) return x; note = x.data?.note || null; return x; } });
      if (res && res.data !== undefined) { await refresh(); if (note) await notice('Payment recorded', note); }
    }
    // a new invoice (separate lines; no tax is calculated or collected here)
    const lines = el('div', { class: 'glines', 'data-k': 'newinv-lines' });
    const addLine = (kind = 'hosting_fee', qty = 1, unit = '', description) => {
      const k = el('select', { 'aria-label': 'Kind' }, Object.entries(KIND).map(([v, t]) => el('option', { value: v, text: t, selected: v === kind })));
      const desc = el('input', { type: 'text', maxlength: 200, value: description ?? KIND[kind], 'aria-label': 'Description' });
      const q = el('input', { type: 'number', min: 1, value: qty, 'aria-label': 'Quantity' }), u = el('input', { type: 'text', inputmode: 'decimal', value: unit, placeholder: '0.00', 'aria-label': 'Unit price ($)' });
      k.addEventListener('change', () => { desc.value = KIND[k.value]; });
      const row = el('div', { class: 'gline', 'data-testid': 'g-line' }, k, desc, q, u, el('button', { type: 'button', class: 'btn danger', text: '×', 'aria-label': 'Remove line', onclick: () => row.remove() }));
      row.value = () => ({ kind: k.value, description: desc.value.trim(), quantity: Number(q.value), unit_cents: cents(u.value) });
      row.raw = () => ({ kind: k.value, description: desc.value, qty: q.value, unit: u.value });
      lines.append(row);
    };
    lines.read = () => [...lines.children].map((x) => x.raw());
    if (keep?.lines) for (const l of keep.lines) addLine(l.kind, l.qty, l.unit, l.description);
    else if (corp) { addLine('hosting_fee', 1, ''); addLine('sponsored_books', sp.allocation, pr.book_cents ? (pr.book_cents / 100).toFixed(2) : ''); addLine('sponsored_shipping', sp.allocation, pr.shipping_cents ? (pr.shipping_cents / 100).toFixed(2) : ''); }
    else addLine('hosting_fee', 1, '');
    lines.dataset.drawn = keep?.lines ? '' : JSON.stringify(lines.read());
    const num = el('input', { type: 'text', maxlength: 40, placeholder: 'ACME-2026-001', 'data-testid': 'g-inv-number' });
    const billTo = el('input', { type: 'text', maxlength: 200, value: d.employer_name || '', 'data-testid': 'g-inv-billto' });
    const bstate = el('input', { type: 'text', maxlength: 2, placeholder: 'TN', 'data-testid': 'g-inv-state' });
    const notes = el('textarea', { rows: 2, maxlength: 2000, 'data-testid': 'g-inv-notes' });
    const ierr = el('p', { class: 'err', role: 'alert', 'data-testid': 'g-inv-error' });
    const isave = el('button', { type: 'submit', class: 'btn', text: 'Save draft invoice', 'data-testid': 'g-inv-save' });
    parts.push(el('details', { class: 'gnewinv', 'data-k': 'newinv', 'data-sec': 'newinv' }, el('summary', { text: 'New invoice', 'data-testid': 'g-inv-new' }), el('form', { class: 'gform', onsubmit: async (e) => {
      e.preventDefault(); ierr.textContent = '';
      const ls = [...lines.children].map((x) => x.value());
      if (!ls.length || ls.some((l) => !l.description || !(l.quantity >= 1) || !(l.unit_cents >= 0) || Number.isNaN(l.unit_cents))) { ierr.textContent = 'Check every line: a description, a quantity and a unit price.'; return; }
      isave.disabled = true;
      const x = await call('dc_gathering_admin_invoice_save', { p_gathering: g.id, p_invoice_id: null, p: { invoice_number: num.value, bill_to_name: billTo.value, billing_state: bstate.value, notes: notes.value, lines: ls } });
      isave.disabled = false;
      if (x.denied) return;
      if (x.error) { ierr.textContent = x.error; return; } // everything typed stays
      refresh({ drop: ['newinv'] });
    } }, el('div', { class: 'grow2' }, field('Invoice number', num), field('Bill to', billTo)), field('Billing state (for tax records)', bstate, 'Sales tax is not calculated or collected here.'),
      el('p', { class: 'flabel', text: 'Lines (kind, description, quantity, unit price $)' }), lines,
      el('div', { class: 'actions' }, el('button', { type: 'button', class: 'btn secondary', text: 'Add line', onclick: () => addLine('other', 1, '') }), isave),
      field('Notes (optional)', notes), ierr)));
    // orders and revenue
    const os = d.orders || [];
    parts.push(el('div', { 'data-sec': 'books' }, el('h3', { text: 'Books ordered' }), os.length ? el('div', { class: 'gtable-wrap' }, el('table', { class: 'gtable', 'data-testid': 'g-order-list' },
      el('thead', {}, el('tr', {}, ['Attendee', 'Book', 'Copies', 'Status', 'Paid', 'Ships to', 'Tracking'].map((t) => el('th', { text: t })))),
      el('tbody', {}, os.map((o) => el('tr', {}, el('td', { text: o.attendee || '(account deleted)' }), el('td', { text: o.kind === 'sponsored' ? 'Sponsored' : o.kind === 'copies' ? 'Extra copies' : 'Paid' }),
        el('td', { text: String(o.copies) }), el('td', { text: ORDER[o.status] || o.status }), el('td', { text: o.paid_cents ? usd(o.paid_cents) : o.kind === 'sponsored' ? 'Employer' : '' }),
        el('td', { text: o.delivery_state || '' }), el('td', { text: o.tracking?.number || '' }))))))
      : el('p', { class: 'muted', text: 'No books ordered yet.' })));
    parts.push(el('div', { 'data-sec': 'revenue' }, el('h3', { text: 'Revenue' }), el('dl', { class: 'gfacts', 'data-testid': 'g-revenue' }, [
      ['Employer invoices', `${usd(rev.paid_invoice_cents)} paid of ${usd(rev.invoiced_cents)} invoiced`], ['Hosting fees (paid)', usd(rev.hosting_fee_cents)],
      ['Sponsored books (paid)', usd(rev.sponsored_books_cents)], ['Sponsored shipping (paid)', usd(rev.sponsored_shipping_cents)],
      ['Attendee book sales', usd(rev.attendee_books_cents)], ['Attendee shipping', usd(rev.attendee_shipping_cents)],
      ['Billing states', (rev.billing_states || []).join(', ') || '—'], ['Delivery states', Object.entries(rev.delivery_states || {}).map(([k, v]) => `${k} ${v}`).join(', ') || '—']]
      .flatMap(([k, v]) => [el('dt', { text: k }), el('dd', { text: v })])),
      el('p', { class: 'small muted', text: 'Stripe Tax is off and no sales tax is calculated. Hosting fees are recorded separately; their tax treatment hasn\'t been decided.' })));
    return el('section', { class: 'card', 'data-testid': 'g-orders', 'data-sec': 'orders' }, ...parts);
  }

  window.DcGatherings = { route };
})();
