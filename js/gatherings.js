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
    reminder_queued: 'Reminder email queued', retained_subscriber: 'Kept (subscriber)', cleaned_up: 'Removed after the deadline' };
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

  function route(ctx, { id }) {
    X = ctx; seq++;
    document.querySelectorAll('dialog[open]').forEach((d) => d.close());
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

  // ------------------------------------------------------------ one Gathering
  function showCode(code, g) {
    const dlg = el('dialog', { class: 'dlg staff', 'aria-labelledby': 'gc-h' });
    const copied = el('span', { class: 'small ok', role: 'status' });
    dlg.append(el('div', { class: 'dhead' }, el('h2', { id: 'gc-h', text: 'Event code' })), el('div', { class: 'inner' },
      el('p', { text: `Give this code to the host of ${g.name}. Attendees enter it at books.daycasion.com/studio (Join a Gathering).` }),
      el('p', { class: 'gcode', 'data-testid': 'g-code', text: code }),
      el('p', { class: 'small muted', text: 'This is the only time the code is shown: DayCasion keeps only a fingerprint of it. If it\'s lost, issue a new code (the old one stops working).' }),
      el('div', { class: 'actions' }, el('button', { type: 'button', class: 'btn secondary', text: 'Copy code', onclick: async () => {
        try { await navigator.clipboard.writeText(code); copied.textContent = 'Copied'; } catch (e) { copied.textContent = 'Select the code to copy it.'; } } }), copied,
        el('button', { type: 'button', class: 'btn', text: 'Done', 'data-testid': 'g-code-done', onclick: () => dlg.close() }))));
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg); dlg.showModal();
  }
  async function act(fn, args, then) {
    const r = await X.rpc(fn, args);
    if (denied(r)) return notAdmin();
    if (!r.ok) { alert(X.plainErr(r, 'That didn\'t work. Please try again.')); return; }
    then && then(r.data);
  }
  async function detailView(id, quiet) {
    if (!quiet) loading();
    const my = seq;
    const r = await X.rpc('dc_gathering_admin_detail', { p_id: id });
    if (my !== seq) return;
    if (denied(r)) return notAdmin();
    if (!r.ok) return problem('We couldn\'t open this Gathering', X.plainErr(r, 'Please try again.'));
    const g = r.data;
    document.title = `${g.name} · Gatherings · DayCasion administration`;
    const reload = () => detailView(id, true);
    const confirmDo = (q, fn, args, then) => { if (confirm(q)) act(fn, args, then || reload); };
    const buttons = [];
    if (g.status === 'draft') buttons.push(el('button', { type: 'button', class: 'btn', text: 'Authorize and issue the code', 'data-testid': 'g-authorize',
      onclick: () => confirmDo(`Authorize ${g.name}? Its event code is shown once, next.`, 'dc_gathering_admin_authorize', { p_id: id }, (d) => { showCode(d.code, g); reload(); }) }));
    if (g.status === 'authorized' || g.status === 'closed') {
      buttons.push(el('button', { type: 'button', class: 'btn secondary', text: g.code_active ? 'Issue a new code' : 'Issue a code', 'data-testid': 'g-newcode',
        onclick: () => confirmDo(g.code_active ? 'Issue a new code? The current code stops working immediately (attendees who already joined keep their access).' : 'Issue a code?',
          'dc_gathering_admin_new_code', { p_id: id }, (d) => { showCode(d.code, g); reload(); }) }));
      if (g.code_active) buttons.push(el('button', { type: 'button', class: 'btn secondary', text: 'Turn off the code', 'data-testid': 'g-revoke',
        onclick: () => confirmDo('Turn off the code? Nobody new can join with it (attendees keep their access).', 'dc_gathering_admin_revoke_code', { p_id: id }) }));
      buttons.push(g.status === 'authorized'
        ? el('button', { type: 'button', class: 'btn secondary', text: 'Close joining', 'data-testid': 'g-close', onclick: () => confirmDo('Close joining? Attendees keep their access.', 'dc_gathering_admin_set_status', { p_id: id, p_status: 'closed' }) })
        : el('button', { type: 'button', class: 'btn secondary', text: 'Reopen joining', 'data-testid': 'g-reopen', onclick: () => act('dc_gathering_admin_set_status', { p_id: id, p_status: 'authorized' }, reload) }));
    }
    if (g.status !== 'cancelled') buttons.push(el('button', { type: 'button', class: 'btn danger', text: 'Cancel Gathering', 'data-testid': 'g-cancel',
      onclick: () => confirmDo(`Cancel ${g.name}? This can't be undone: the code stops working and attendees without a subscription can no longer edit their scrapbooks.`, 'dc_gathering_admin_set_status', { p_id: id, p_status: 'cancelled' }) }));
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
      el('section', { class: 'card' }, el('h1', { text: g.name }), g.host_name ? el('p', { class: 'muted', text: `Host: ${g.host_name}` }) : null, dl,
        el('div', { class: 'actions' }, buttons)),
      el('section', { class: 'card' }, el('h2', { text: 'Attendees' }),
        el('p', { class: 'small muted', text: 'Scrapbooks and photos are private to each attendee and aren\'t shown here.' }), table),
      g.status !== 'cancelled' ? el('section', { class: 'card' }, el('h2', { text: 'Settings' }), form(g, () => reload())) : null,
      el('section', { class: 'card' }, el('h2', { text: 'History' }), history.length ? el('ul', { class: 'ghistory' }, history) : el('p', { class: 'muted', text: 'Nothing yet.' }))));
  }

  window.DcGatherings = { route };
})();
