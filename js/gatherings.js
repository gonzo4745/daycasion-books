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
    invoice_issued: 'Invoice issued', invoice_paid: 'Invoice payment recorded', invoice_void: 'Invoice voided', sponsored_redeemed: 'Sponsored book ordered',
    attendee_removed: 'Attendee access removed', sponsorship_active: 'Sponsored books open (fully funded)', sponsorship_inactive: 'Sponsored books closed (no longer fully funded)',
    invoice_card_link_requested: 'Card payment link requested', invoice_card_link_sent: 'Card payment link sent (Stripe)', invoice_card_payment_failed: 'Card payment failed',
    invoice_card_voided: 'Stripe invoice voided', invoice_card_marked_uncollectible: 'Stripe invoice marked uncollectible', invoice_refunded: 'Invoice refunded',
    invoice_partially_refunded: 'Invoice partly refunded', invoice_card_duplicate_payment: 'Second card payment received (not applied)',
    invoice_card_paid_after_void: 'Card payment after void (not applied)', invoice_card_amount_mismatch: 'Card payment of a different amount (not applied)',
    staff_alerted: 'DayCasion support alerted', order_released: 'Held book released to printing',
    invoice_split: 'Invoice split into a deposit (+ balance)', invoice_plan_void: 'Deposit plan cancelled (voided)', attendance_set: 'Attendance changed (hybrid)',
    recipient_line_set: 'Recipient occasion line set', gift_redemption_forfeited: 'Gift expired (not ordered in time; the credit is not returned)',
    // Round 7
    gift_reinstated: 'Gift reinstated by the administrator (verified DayCasion error)', order_cancelled: 'Order cancelled by the administrator (before printing)',
    // Round 8
    complimentary_gift_issued: 'Complimentary gift issued (administrator waiver)', complimentary_gift_revoked: 'Complimentary gift code revoked' };
  // Round 7: why staff removed someone (required) and the internal-only label of every per-person list
  const REMOVAL = { organizer_request: 'At the organizer\'s request', unauthorized_participation: 'Unauthorized participation', terms_violation: 'Terms of Use violation' };
  const INTERNAL = 'Internal — DayCasion staff only';
  const internalTag = () => el('span', { class: 'stag internal', 'data-testid': 'g-internal', text: INTERNAL });
  // Round 5: the company name is mandatory for corporate Gatherings and Corporate Gifting (the server's messages)
  const COMPANY_REQUIRED = 'Enter the company name: it\'s required for corporate Gatherings and Corporate Gifting (it appears on the cover branding and the dedication page).';
  const COMPANY_BEFORE_AUTH = 'Enter the company name under Settings before authorizing: it\'s required for corporate Gatherings and Corporate Gifting (it appears on the cover branding and the dedication page).';
  const MSG_MAX = 400, LINE_MAX = 120;
  // the Round 5 server: its summaries carry the company-controlled dedication fields (Section 3 databases don't)
  const r5 = (g) => !!g && Object.prototype.hasOwnProperty.call(g, 'dedication_message');
  const depPct = (i) => (Number.isInteger(i?.deposit_percent) ? i.deposit_percent : 50);
  // Round 4: event formats, Corporate Gifting occasions, the meeting-link rule (the server's, exactly: https, Zoom or
  // Microsoft Teams hosts, no port / user info / spaces) and the dedication page's date line (dc_gathering_date_text)
  const FORMAT = { in_person: 'In person', virtual: 'Virtual', hybrid: 'Hybrid (in person and remote)' };
  const OCCASION = { birthday: 'Birthday', work_anniversary: 'Work anniversary', retirement: 'Retirement', holiday: 'Holiday', recognition: 'Recognition', other: 'Other' };
  const ATTEND = { onsite: 'On site', remote: 'Remote' };
  const meetingOk = (u) => u.length <= 1000 && /^https:\/\/(([a-z0-9-]+\.)*zoom\.us|teams\.microsoft\.com|teams\.live\.com)(\/[^\s]*)?$/i.test(u);
  const MEETING_ERR = 'Use a Zoom or Microsoft Teams meeting link that starts with https:// (zoom.us, teams.microsoft.com or teams.live.com).';
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const dateText = (d) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d || ''); return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : null; };
  const gifting = (g) => g && g.kind === 'gifting';
  const ORDER = { queued: 'Preparing print files', generating: 'Preparing print files', print_ready: 'Sent to the printer', submitted: 'At the printer',
    in_production: 'Being printed', shipped: 'Shipped', refunded: 'Refunded', cancelled: 'Cancelled', failed: 'Print files failed' };
  // a stopped book says why (a partial refund holds it for review; the printer or repeated submission failures stop it)
  const orderStatus = (status, err) => (status === 'failed' && /^payment_partially_refunded/.test(err || '') ? 'Held for review (partial refund)'
    : status === 'failed' && /^printer_submission/.test(err || '') ? 'Stopped: the printer didn\'t accept it' : status === 'failed' && /^printer/.test(err || '') ? `Printer problem (${String(err).replace(/^printer:\s*/, '')})`
      : ORDER[status] || status);
  const PAY = { sponsored: 'Employer (sponsored)', paid: 'Paid', partially_refunded: 'Paid, partly refunded', refunded: 'Refunded', refund_due: 'Refund due', none: 'Not paid' };
  const KIND = { hosting_fee: 'Hosting fee', sponsored_books: 'Sponsored hardcovers', sponsored_shipping: 'Shipping for sponsored hardcovers', other: 'Other' };
  const LINEKIND = { ...KIND, deposit: 'Deposit (non-refundable)', balance: 'Balance' }; // (deposit / balance lines are made by the split only)
  const usd = (c) => (c == null ? '' : `$${(Number(c) / 100).toFixed(2)}`);
  const cents = (v) => Math.round(Number(String(v).replace(/[$,\s]/g, '')) * 100);
  const ZONES = ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix', 'America/Los_Angeles', 'America/Anchorage', 'Pacific/Honolulu'];
  const el = (...a) => X.el(...a);
  const fill = (host, ...nodes) => host.replaceChildren(...nodes.flat().filter(Boolean));
  const denied = (r) => r && (r.status === 401 || r.status === 403 || /DayCasion administration/.test((r.data && r.data.message) || ''));
  const day = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '');
  const lastDay = (g) => new Date(Date.parse(g.access_ends_at) - 1000).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric', timeZone: g.time_zone });
  const when = (iso, tz) => (iso ? new Date(iso).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: tz || undefined, timeZoneName: tz ? 'short' : undefined }) : '');
  // M5: times entered for an event are in the EVENT's time zone (not this computer's). Intl gives the zone's wall clock
  // for an instant; the reverse tries the zone's offsets around that day (daylight saving time changes included).
  const zparts = (ms, tz) => { const o = {}; for (const p of new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit',
    day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(ms))) o[p.type] = p.value; return o; };
  const zoffset = (ms, tz) => { const p = zparts(ms, tz); return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - Math.floor(ms / 1000) * 1000; };
  // an instant -> 'YYYY-MM-DDTHH:MM' on the zone's clock (a datetime-local value)
  const toZoned = (iso, tz) => { const p = zparts(Date.parse(iso), tz); return `${p.year}-${p.month}-${p.day}T${String(+p.hour % 24).padStart(2, '0')}:${p.minute}`; };
  // 'YYYY-MM-DDTHH:MM' on the zone's clock -> the instant (ISO). A time that happens twice (clocks go back) is its first
  // occurrence; a time that doesn't exist (clocks go forward) moves forward by the change (2:30 -> 3:30).
  function fromZoned(local, tz) {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(local || ''); if (!m) return null;
    const t = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
    const offs = [...new Set([zoffset(t - 86400000, tz), zoffset(t, tz), zoffset(t + 86400000, tz)])];
    const ok = offs.map((o) => t - o).filter((u) => toZoned(new Date(u).toISOString(), tz) === m[0]).sort((a, b) => a - b);
    return new Date(ok.length ? ok[0] : t - zoffset(t - 86400000, tz)).toISOString();
  }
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
    // C1: what the server won't allow now (field -> reason): event type and test flag are fixed (disabled); the date,
    // time zone and sponsored allocation have limits (the reason is shown; the server refuses anything outside them).
    // Round 4: the format is fixed on and after the event date; a Corporate Gifting program's time zone once recipients
    // registered; the kind (event / gifting) like the event type.
    const L = (g && g.locks && g.locks.fields) || {};
    const lockNote = (k) => (L[k] ? el('span', { class: 'small lockmsg', 'data-testid': `g-lock-${k}`, text: L[k] }) : null);
    const inp = (attrs) => el('input', attrs);
    const name = inp({ type: 'text', maxlength: 120, required: true, value: g?.name || '', 'data-testid': 'g-name' });
    const date = inp({ type: 'date', required: true, value: g?.event_date || '', 'data-testid': 'g-date' });
    const tz = el('select', { 'data-testid': 'g-tz', disabled: !!(gifting(g) && L.time_zone), title: gifting(g) ? L.time_zone || null : null },
      [...new Set([...(g ? [g.time_zone] : []), ...ZONES])].map((z) => el('option', { value: z, text: z.replace('_', ' '), selected: (g ? g.time_zone : 'America/Chicago') === z })));
    const host = inp({ type: 'text', maxlength: 120, value: g?.host_name || '', 'data-testid': 'g-host' });
    const max = inp({ type: 'number', min: 1, max: 5000, required: true, value: g?.max_attendees ?? '', 'data-testid': 'g-max' });
    const typeLock = L.event_type || L.kind || null;
    const kind = el('select', { 'data-testid': 'g-type', disabled: !!typeLock, title: typeLock },
      [['family', 'Family or private event'], ['corporate', 'Corporate event (employer-sponsored books)'], ['gifting', 'Corporate Gifting (company-sponsored books, no event)']]
        .map(([v, t]) => el('option', { value: v, text: t, selected: (gifting(g) ? 'gifting' : g?.event_type || 'family') === v })));
    const isGift = () => kind.value === 'gifting';
    // events: the format (in person / virtual / hybrid) and, for virtual or hybrid, the Zoom / Teams link
    const format = el('select', { 'data-testid': 'g-format', disabled: !!L.format, title: L.format || null },
      Object.entries(FORMAT).map(([v, t]) => el('option', { value: v, text: t, selected: (g?.format || 'in_person') === v })));
    const meeting = inp({ type: 'text', inputmode: 'url', spellcheck: 'false', maxlength: 1000, value: g?.meeting_url || '', placeholder: 'https://acme.zoom.us/j/…', 'data-testid': 'g-meeting', autocomplete: 'off' });
    const meetingField = field('Meeting link (optional)', meeting, 'A Zoom or Microsoft Teams link (https). Shown only to registered attendees; DayCasion doesn\'t connect to the meeting.');
    const formatRow = el('div', { class: 'grow2', 'data-testid': 'g-format-row' }, el('div', {}, field('Format', format, 'Hybrid: each attendee says whether they attend on site or remotely, and can switch until the end of the event day (event time zone). The format itself locks when the event day starts.'), lockNote('format')), meetingField);
    // Corporate Gifting: the occasion (and the name the books show), an optional program date, no event date or format
    const occasion = el('select', { 'data-testid': 'g-occasion' }, [el('option', { value: '', text: 'Choose the occasion', selected: !g?.occasion }),
      ...Object.entries(OCCASION).map(([v, t]) => el('option', { value: v, text: t, selected: g?.occasion === v }))]);
    const occLabel = inp({ type: 'text', maxlength: 80, value: g?.occasion_label || '', placeholder: 'e.g. 10 Years at Acme', 'data-testid': 'g-occasion-label' });
    const pdate = inp({ type: 'date', value: g?.program_date || '', 'data-testid': 'g-program-date' });
    // Round 5: the company name is REQUIRED for corporate events and Corporate Gifting (before authorizing; never the
    // event name instead) and, with the optional dedication message (and a gifting program's occasion line), is set by
    // DayCasion staff here: attendees / recipients can't change the dedication page. (A Section 3 database: the new
    // Gathering's company name only, as before; existing Gatherings' employer name under Orders and billing.)
    const R5 = !g || r5(g);
    const company = R5 ? inp({ type: 'text', maxlength: 120, value: g?.employer_name || '', 'data-testid': 'g-company', autocomplete: 'off' }) : null;
    const companyField = company ? field('Company name (required)', company, g
      ? 'Required for corporate Gatherings and Corporate Gifting: it appears on the cover branding and the dedication page. The program can\'t be authorized without it, and it can\'t be removed afterwards.'
      : 'Required before the program is authorized: it appears on the cover branding and the dedication page. The logo is uploaded once the program is created.') : null;
    const message = R5 ? el('textarea', { rows: 4, maxlength: MSG_MAX, 'data-testid': 'g-ded-message', placeholder: 'e.g. With gratitude for everything you bring to our team.' }) : null;
    if (message) message.value = g?.dedication_message || '';
    const msgCount = el('span', { class: 'small muted', role: 'status', 'aria-live': 'polite', 'data-testid': 'g-ded-message-count' });
    const countMsg = () => { if (message) msgCount.textContent = `${[...message.value].length} / ${MSG_MAX} characters`; };
    if (message) { message.addEventListener('input', countMsg); countMsg(); }
    const messageField = message ? el('label', { class: 'field', 'data-testid': 'g-ded-message-field' }, el('span', { class: 'flabel', text: 'Dedication message (optional)' }), message, msgCount,
      el('span', { class: 'small muted', text: 'Printed on the dedication page under the title and date, up to 400 characters (line breaks kept). Set by the company through DayCasion: attendees and recipients can\'t change it.' })) : null;
    const oline = R5 ? inp({ type: 'text', maxlength: LINE_MAX, value: g?.occasion_line || '', placeholder: 'e.g. Celebrating your work anniversary', 'data-testid': 'g-occasion-line', autocomplete: 'off' }) : null;
    const giftRows = el('div', { 'data-testid': 'g-gift-fields' },
      el('div', { class: 'grow2' }, field('Occasion', occasion), field('Occasion name on the books (optional)', occLabel, 'Up to 80 characters; the program name is used without one.')),
      el('div', { class: 'grow2' }, field('Program date (optional)', pdate, 'The dedication page\'s date line when neither the recipient nor the program has an occasion line.'),
        oline ? field('Program occasion line (optional)', oline, 'Up to 120 characters: the dedication page\'s date line for every recipient (a recipient\'s own line, set under Recipients, replaces it).') : el('div')));
    const dateCol = el('div', {}, field('Event date', date, null));
    const dateZone = el('span', { class: 'small muted', 'data-testid': 'g-date-tz' });
    dateCol.append(dateZone); if (L.event_date) dateCol.append(lockNote('event_date'));
    const maxField = field('Authorized attendees', max, 'Required. Nobody can join once this many have joined (removed attendees don\'t count).');
    const sponsored = inp({ type: 'number', min: 1, max: 5000, value: g?.sponsored_hardcovers ?? '', 'data-testid': 'g-sponsored' });
    const sponsoredField = field('Employer-sponsored hardcovers', sponsored, 'One per eligible employee; no more than the authorized attendees. No additional employer-paid books beyond this number.');
    if (L.sponsored_hardcovers) sponsoredField.append(lockNote('sponsored_hardcovers'));
    if (companyField) companyField.dataset.testid = 'g-company-field';
    const productNote = el('p', { class: 'small muted', 'data-testid': 'g-product-note' });
    // Round 5: corporate events and Corporate Gifting books print at most 50 pages including the dedication page
    const pageNote = el('p', { class: 'small', 'data-testid': 'g-page-limit',
      text: 'Page limit: up to 50 printed pages incl. the dedication page (the company\'s page comes first, so each person makes up to 49 pages after the cover). No paid extra pages; extra copies can still be bought.' });
    const shown = (node, on) => { if (node) node.hidden = !on; };
    const label = (f, t) => { const s = f.querySelector('.flabel'); if (s) s.textContent = t; };
    const help = (f, t) => { const s = f.querySelector('.small.muted'); if (s) s.textContent = t; };
    const showKind = () => {
      const gift = isGift(), corp = gift || kind.value === 'corporate';
      shown(sponsoredField, corp); shown(dateCol, !gift); shown(formatRow, !gift); shown(giftRows, gift);
      date.required = !gift; // (a hidden required field would block the form without a message)
      shown(meetingField, !gift && format.value !== 'in_person'); shown(companyField, corp); shown(messageField, corp); shown(pageNote, corp && R5);
      if (company) company.required = false; // (checked below with the server's message: required before / once authorized)
      label(sponsoredField, gift ? 'Company-sponsored hardcovers' : 'Employer-sponsored hardcovers');
      help(sponsoredField, gift ? 'One per eligible recipient; no more than the authorized recipients.' : 'One per eligible employee; no more than the authorized attendees. No additional employer-paid books beyond this number.');
      label(maxField, gift ? 'Authorized recipients' : 'Authorized attendees');
      help(maxField, gift ? 'Required. Nobody can register once this many have registered (removed recipients don\'t count).' : 'Required. Nobody can join once this many have joined (removed attendees don\'t count).');
      const days = gift ? (gifting(g) && g.access_days) || 45 : (g && !gifting(g) && g.access_days) || 30;
      productNote.textContent = gift
        ? `Product: hardcover scrapbook only, company-sponsored and paid in full upfront (no hosting fee, no event date, no deposit plan). Each recipient redeems one gift credit when they register with the code and has ${days} days from that redemption (in this time zone) to complete and order their scrapbook (ordering closes at the end of day ${days}), with reminder emails before the end; 24 hours later a non-subscriber's scrapbook and uploads are removed (subscribers keep theirs). Gift credits never expire while unredeemed; a redeemed gift expires ${days} days after redemption if the book isn't ordered; expired gifts are not returned. For another gift to the same people (another occasion), create a separate program.`
        : 'Product: hardcover scrapbook only. Non-subscribers can work on and order their scrapbook until the end of day 30 after the event date (ordering closes then), with reminder emails on days 20, 25 and 29; 24 hours later their Gathering scrapbook and uploads are removed (that grace is for the cleanup only). Subscribers keep theirs.';
      showZone();
    };
    kind.addEventListener('change', showKind);
    format.addEventListener('change', () => shown(meetingField, !isGift() && format.value !== 'in_person'));
    const photos = inp({ type: 'number', min: 1, max: 2000, value: g?.upload_count_limit ?? 300, 'data-testid': 'g-photos' });
    const size = inp({ type: 'number', min: 1, max: 10, step: 0.5, value: g ? gb(g.upload_bytes_limit) : 2, 'data-testid': 'g-size' });
    // M5: "Extend joining until" is entered and shown on the event's clock (the zone chosen above), never this computer's
    const closesInit = g?.join_closes_custom && g.join_closes_at ? toZoned(g.join_closes_at, g.time_zone) : '';
    const closes = inp({ type: 'datetime-local', value: closesInit, 'data-testid': 'g-closes' });
    const closesLabel = el('span', { class: 'flabel', 'data-testid': 'g-closes-label' });
    const closesWhen = el('span', { class: 'small muted', role: 'status', 'data-testid': 'g-closes-when' });
    function showZone() {
      const gift = isGift();
      closesLabel.textContent = gift ? `Close registration at (optional) (${tz.value} time)` : `Extend joining until (optional) (${tz.value} time)`;
      dateZone.textContent = `Event time zone: ${tz.value}`;
      const iso = closes.value ? fromZoned(closes.value, tz.value) : null;
      closesWhen.textContent = !iso ? (gift ? 'Recipients can register while the program is authorized, unless you set a closing time here.' : 'Joining closes at the end of the event day unless you extend it here.')
        : `${gift ? 'Registration' : 'Joining'} will close ${when(iso, tz.value)} (${tz.value} time).${toZoned(iso, tz.value) !== closes.value.slice(0, 16) ? ' The clocks go forward that night, so the time you typed doesn\'t exist: this is the time used.' : ''}`
          + (!gift && g && g.access_ends_at && date.value === g.event_date && tz.value === g.time_zone && Date.parse(iso) > Date.parse(g.access_ends_at)
            ? ` That is after access ends (${when(g.access_ends_at, tz.value)}), so joining closes then.` : '');
    }
    closes.addEventListener('input', showZone); closes.addEventListener('change', showZone); tz.addEventListener('change', showZone);
    const notes = el('textarea', { rows: 3, maxlength: 2000, 'data-testid': 'g-notes' }); notes.value = g?.notes || '';
    const test = inp({ type: 'checkbox', checked: !!g?.is_test, 'data-testid': 'g-test', disabled: !!L.is_test, title: L.is_test || null });
    const err = el('p', { class: 'err', role: 'alert', 'data-testid': 'g-save-error' });
    const save = el('button', { type: 'submit', class: 'btn', text: g ? 'Save changes' : 'Create', 'data-testid': 'g-save' });
    if (!g) kind.addEventListener('change', () => { save.textContent = isGift() ? 'Create the program' : 'Create Gathering'; });
    if (!g) save.textContent = 'Create Gathering';
    const f = el('form', { class: 'gform', onsubmit: async (e) => {
      e.preventDefault(); err.textContent = '';
      const gift = isGift(), corp = gift || kind.value === 'corporate';
      const fail = (t, at) => { err.textContent = t; if (at) at.focus(); };
      if (name.value.trim().length < 3) return fail(`Give the ${gift ? 'program' : 'Gathering'} a name (3 to 120 characters).`, name);
      if (!gift && !date.value) return fail('Choose the event date.', date);
      if (gift && !occasion.value) return fail('Choose the occasion: birthday, work anniversary, retirement, holiday, recognition or other.', occasion);
      if (gift && occLabel.value.trim().length > 80) return fail('Use up to 80 characters for the occasion name.', occLabel);
      const url = meeting.value.trim();
      if (!gift && format.value !== 'in_person' && url && !meetingOk(url)) return fail(MEETING_ERR, meeting);
      if (!(Number(max.value) >= 1)) return fail(`Enter the number of authorized ${gift ? 'recipients' : 'attendees'}.`, max);
      if (corp && !(Number(sponsored.value) >= 1)) return fail(gift ? 'Enter the number of company-sponsored hardcovers (one per eligible recipient).' : 'Enter the number of employer-sponsored hardcovers (one per eligible employee).', sponsored);
      if (corp && Number(sponsored.value) > Number(max.value)) return fail(`Sponsored hardcovers can't be more than the authorized ${gift ? 'recipients' : 'attendees'}.`, sponsored);
      const cname = company ? company.value.trim() : '';
      if (company && corp && cname.length > 120) return fail('Use up to 120 characters for the company name.', company);
      if (company && corp && !cname && g && g.status !== 'draft') return fail(COMPANY_REQUIRED, company);
      if (message && corp && [...message.value.trim()].length > MSG_MAX) return fail('Use up to 400 characters for the dedication message.', message);
      if (oline && gift && oline.value.trim().length > LINE_MAX) return fail('Use up to 120 characters for the occasion line.', oline);
      const p = { name: name.value.trim(), time_zone: tz.value, host_name: host.value.trim(), notes: notes.value.trim(),
        max_attendees: Number(max.value), event_type: corp ? 'corporate' : 'family', sponsored_hardcovers: corp ? Number(sponsored.value) : '', upload_count_limit: Number(photos.value) || 300,
        upload_bytes_limit: Math.round((Number(size.value) || 2) * 1073741824), is_test: test.checked,
        // unchanged (same time on the same zone's clock): the stored instant, exactly
        join_closes_at: !closes.value ? '' : g && closes.value === closesInit && tz.value === g.time_zone ? g.join_closes_at : fromZoned(closes.value, tz.value) };
      if (gift) Object.assign(p, { kind: 'gifting', occasion: occasion.value, occasion_label: occLabel.value.trim(), program_date: pdate.value || '' });
      else Object.assign(p, { kind: 'event', event_date: date.value, format: format.value, meeting_url: format.value === 'in_person' ? '' : url });
      // Round 5: the company-controlled dedication content (only for corporate events and gifting: the server refuses it
      // elsewhere and clears it when a Gathering stops being corporate)
      if (R5 && corp) Object.assign(p, { employer_name: cname, dedication_message: message.value.trim() });
      if (R5 && gift) p.occasion_line = oline.value.trim();
      save.disabled = true;
      const r = await X.rpc('dc_gathering_admin_save', { p_id: g ? g.id : null, p });
      // (a Section 3 database ignores employer_name in the save: the new Gathering's name is set as before)
      if (r.ok && !g && corp && cname && !r5(r.data)) await X.rpc('dc_gathering_admin_sponsor_save', { p_id: r.data.id, p: { employer_name: cname } });
      save.disabled = false;
      if (denied(r)) return notAdmin();
      if (!r.ok) { err.textContent = X.plainErr(r, `The ${gift ? 'program' : 'Gathering'} couldn't be saved.`); return; }
      onSaved(r.data);
    } },
    field(g && gifting(g) ? 'Program name' : 'Event name', name),
    el('div', {}, field('Type', kind, g ? null : 'Corporate Gifting: a company sponsors a hardcover for each recipient (birthdays, anniversaries, retirements, holidays, recognition) without hosting an event.'), lockNote(L.event_type ? 'event_type' : 'kind')),
    companyField, messageField,
    el('div', { class: 'grow2' }, dateCol, el('div', {}, field('Time zone', tz, 'Access, reminders and the deadline follow this time zone.'), lockNote('time_zone'))),
    formatRow, giftRows,
    field('Host (optional)', host),
    el('div', { class: 'grow2' }, maxField, sponsoredField),
    el('label', { class: 'field' }, closesLabel, closes, closesWhen),
    el('div', { class: 'grow2' }, field('Photos per attendee', photos, 'For attendees without a DayCasion subscription.'), field('Upload space per attendee (GB)', size)),
    field('Notes for DayCasion (optional)', notes),
    el('label', { class: 'check' }, test, ' Test event (can be joined before Gatherings open to everyone)'), lockNote('is_test'),
    productNote, pageNote, err, el('div', { class: 'actions' }, save));
    showKind();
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
    // events and Corporate Gifting programs are listed apart; a program carries a "Gifting" badge (and its occasion)
    const events = list.filter((g) => !gifting(g)), programs = list.filter(gifting);
    const row = (g) => el('li', {}, el('a', { href: `#/staff/gatherings/${g.id}`, class: 'reqbook', 'data-testid': 'g-row', 'data-id': g.id, 'data-kind': g.kind || 'event' },
      el('span', { class: 'rtitle' }, `${g.name}${g.is_test ? ' (test)' : ''}`, gifting(g) ? el('span', { class: 'stag gift', 'data-testid': 'g-gifting-badge', text: 'Gifting' }) : null,
        !gifting(g) && g.format && g.format !== 'in_person' ? el('span', { class: 'stag', 'data-testid': 'g-format-badge', text: g.format === 'virtual' ? 'Virtual' : 'Hybrid' }) : null),
      el('span', { class: 'small muted', text: gifting(g)
        ? `${OCCASION[g.occasion] || g.occasion}${g.occasion_label ? `: ${g.occasion_label}` : ''}${g.program_date ? ` · program date ${day(g.program_date)}` : ''} · ${g.time_zone}${g.host_name ? ` · host ${g.host_name}` : ''}`
        : `${day(g.event_date)} · ${g.time_zone}${g.host_name ? ` · host ${g.host_name}` : ''}` }),
      el('span', { class: 'small' }, tag(STATUS[g.status] || g.status, g.status === 'authorized' ? 'applied' : g.status === 'cancelled' ? 'not_applied' : ''),
        gifting(g) ? ` ${g.attendees} recipient${g.attendees === 1 ? '' : 's'} of ${g.max_attendees} · ${g.sponsored_hardcovers} company-sponsored · ${g.scrapbooks} scrapbook${g.scrapbooks === 1 ? '' : 's'}`
          + `${g.code_active ? ` · code …${g.code_hint}` : ''} · access ${g.access_days || 30} days from each registration`
        : ` ${g.attendees} attendee${g.attendees === 1 ? '' : 's'}${` of ${g.max_attendees}`}${g.event_type === 'corporate' ? ` · corporate, ${g.sponsored_hardcovers} sponsored` : ''} · ${g.scrapbooks} scrapbook${g.scrapbooks === 1 ? '' : 's'}`
        + `${g.code_active ? ` · code …${g.code_hint}` : ''} · access until ${lastDay(g)}`)));
    fill(host, el('section', { class: 'card' }, el('h1', { text: 'Gatherings' }),
      el('p', { class: 'muted', text: 'Hosted events whose attendees make their own private scrapbook in ScrapCasion Studio on the web. Create a Gathering, authorize it to issue its event code, then give the code to the host.' }),
      r.data.enabled ? null : el('p', { class: 'small', text: 'Gatherings aren\'t open to customers yet: only events marked as test events can be joined.' }),
      el('p', { class: 'small' }, el('a', { href: '#/staff/orders', 'data-testid': 'staff-orders', text: 'Physical book orders' }), ' (every printed book, with payment, printing and tracking) · ',
        el('a', { href: '#/staff/claims', 'data-testid': 'staff-claims-list', text: 'Printed-book claims' }), ' · ',
        // Round 8: the administrator's complimentary gifts (compgifts.js; not listed here: each is its own program)
        el('a', { href: '#/staff/gifts', 'data-testid': 'staff-gifts-list', text: 'Complimentary Gifts' })),
      events.length ? el('ul', { class: 'reqbooks', 'data-testid': 'g-list' }, events.map(row)) : el('p', { text: 'No Gatherings yet.' })),
    el('section', { class: 'card', 'data-testid': 'g-gift-section' }, el('h2', { text: 'Corporate Gifting programs' }),
      el('p', { class: 'muted', text: 'A company sponsors a hardcover scrapbook for each recipient (birthdays, work anniversaries, retirements, holidays, recognition) without hosting an event: no event date, no format, no hosting fee. Recipients register with the program\'s code; each one\'s access starts when they register.' }),
      programs.length ? el('ul', { class: 'reqbooks', 'data-testid': 'g-gift-list' }, programs.map(row)) : el('p', { 'data-testid': 'g-gift-none', text: 'No Corporate Gifting programs yet. Create one below (Type: Corporate Gifting).' })),
    el('section', { class: 'card' }, el('h2', { text: 'New Gathering or Corporate Gifting program' }), form(null, (g) => { location.hash = `#/staff/gatherings/${g.id}`; })));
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
      const inputs = fields.map((f) => [f, f.options
        ? el('select', { id: `gm-${f.key}`, 'data-testid': `gm-${f.key}` }, [['', f.placeholder || 'Choose…'], ...f.options].map(([v, t]) => el('option', { value: v, text: t, selected: (f.value ?? '') === v })))
        : el('input', { type: f.type || 'text', id: `gm-${f.key}`, value: f.value ?? '', maxlength: f.maxlength, max: f.max,
        min: f.min, step: f.step, inputmode: f.inputmode, placeholder: f.placeholder, autocomplete: 'off', 'data-testid': `gm-${f.key}` })]);
      // (a field can update the dialog's text as it is typed, e.g. the deposit split's amounts)
      for (const [f, i] of inputs) if (f.onInput) { i.addEventListener('input', () => f.onInput(i.value)); i.addEventListener('change', () => f.onInput(i.value)); }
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
      } }, ...[].concat(text).filter(Boolean).map((t) => (t instanceof Node ? t : el('p', { text: t }))), ...inputs.map(([f, i]) => field(f.label, i, f.help)), err,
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
    const secs = [...document.querySelectorAll('[data-sec]')].filter((s) => !(s.matches('details') && drop.includes(s.dataset.sec))); // (a panel just saved closes: not an anchor)
    const line = 96; // just below the top of the screen
    const at = secs.filter((s) => { const r = s.getBoundingClientRect(); return r.top <= line && r.bottom > line; }).pop()
      || secs.find((s) => s.getBoundingClientRect().top > line) || null;
    const dropped = (i) => drop.some((d) => i.closest(`[data-sec="${d}"]`));
    const drafts = {};
    document.querySelectorAll('[data-sec] input:not([type=file]), [data-sec] select, [data-sec] textarea').forEach((i) => {
      if (keyOf(i) && drawn.has(i) && drawn.get(i) !== valueOf(i) && !dropped(i)) drafts[keyOf(i)] = valueOf(i); });
    // invoice lines being typed (the new invoice and any draft being edited), unless that form was just saved
    const lines = Object.fromEntries([...document.querySelectorAll('.glines[data-k]')]
      .filter((l) => !drop.includes(l.dataset.k.replace(/-lines$/, '')) && l.dataset.drawn !== JSON.stringify(l.read())).map((l) => [l.dataset.k, l.read()]));
    return { sec: at?.dataset.sec ?? null, offset: at ? at.getBoundingClientRect().top : 0, y: window.scrollY, drafts, lines,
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
    dlg.append(el('div', { class: 'dhead' }, el('h2', { id: 'gc-h', text: gifting(g) ? 'Registration code' : 'Event code' })), el('div', { class: 'inner' },
      el('p', { text: gifting(g) ? `Give this code to ${g.name}'s company contact for its recipients. Recipients enter it at books.daycasion.com/studio (Join a Gathering) to register.`
        : `Give this code to the host of ${g.name}. Attendees enter it at books.daycasion.com/studio (Join a Gathering).` }),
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
    const [r, o, es] = await Promise.all([X.rpc('dc_gathering_admin_detail', { p_id: id }), X.rpc('dc_gathering_admin_orders_detail', { p_id: id }),
      X.rpc('dc_gathering_admin_employer_summary', { p_id: id }).catch(() => ({ ok: false }))]);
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
    const R5 = r5(g), corpProgram = g.event_type === 'corporate';
    // Round 5: a corporate event / gifting program can't be authorized (registration can't open) without its company name
    const noCompany = R5 && corpProgram && !(g.employer_name || '').trim();
    if (g.status === 'draft') buttons.push(el('button', { type: 'button', class: 'btn', text: 'Authorize and issue the code', 'data-testid': 'g-authorize',
      disabled: noCompany, title: noCompany ? COMPANY_BEFORE_AUTH : null, 'aria-describedby': noCompany ? 'g-authorize-why' : null,
      onclick: () => ask({ title: gifting(g) ? 'Authorize this program?' : 'Authorize this Gathering?', text: `Authorize ${g.name}? Its ${gifting(g) ? 'registration' : 'event'} code is shown once, next.`, ok: 'Authorize' }, 'dc_gathering_admin_authorize', { p_id: id }, (d) => showCode(d.code, g)) }));
    const authWhy = g.status === 'draft' && noCompany ? el('p', { class: 'small lockmsg', id: 'g-authorize-why', 'data-testid': 'g-authorize-note', text: COMPANY_BEFORE_AUTH }) : null;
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
    if (g.status !== 'cancelled') buttons.push(el('button', { type: 'button', class: 'btn danger', text: gifting(g) ? 'Cancel the program' : 'Cancel Gathering', 'data-testid': 'g-cancel',
      onclick: () => ask({ title: `Cancel ${g.name}?`, danger: true, ok: gifting(g) ? 'Cancel the program' : 'Cancel the Gathering', cancel: 'Keep it',
        text: `This can't be undone: the code stops working and ${gifting(g) ? 'recipients' : 'attendees'} without a subscription can no longer edit their scrapbooks.` }, 'dc_gathering_admin_set_status', { p_id: id, p_status: 'cancelled' }) }));
    const people = g.attendee_list || [];
    const corpEvent = g.event_type === 'corporate';
    const gift = gifting(g), hybrid = !gift && g.format === 'hybrid';
    const who1 = gift ? 'recipient' : 'attendee';
    // removing an attendee: access revoked (stated in full before anything happens; the server's refusal is shown here)
    async function removeAttendee(a) {
      const who = a.name || a.email || `this ${who1}`;
      const res = await modal({ title: `Remove ${who}'s access?`, danger: true, ok: 'Remove access', cancel: 'Keep their access',
        text: [`${who}${a.name && a.email ? ` (${a.email})` : ''} will no longer be able to open or edit this ${gift ? 'program' : 'Gathering'}'s scrapbook, upload photos to it or order books from it, and can't join this ${gift ? 'program' : 'Gathering'} again with this account (not even with the ${gift ? 'registration' : 'event'} code).`,
          corpEvent ? `If they haven't ordered their sponsored hardcover, they can't any more; it stays available to other ${who1}s.` : null,
          `Books already ordered aren't affected: submitted orders and their approved print files are printed and delivered as usual. Content kept by an active DayCasion subscription isn't affected either; otherwise their ${gift ? '' : 'Gathering '}scrapbook and photos are removed in the normal cleanup after ${gift ? 'their access ends' : 'the event'}.`,
          gift ? 'A redeemed gift stays used: removing a recipient never returns their credit to the pool.' : null,
          `Their place is freed: ${Math.max(g.attendees - 1, 0)} of ${g.max_attendees} authorized places will be taken.`],
        // Round 7: the reason is required (kept with the membership and in the history); the note is optional (a server
        // before Round 7, whose attendee rows have no removal_reason: the optional free-text reason, as before)
        fields: !Object.prototype.hasOwnProperty.call(a, 'removal_reason') ? [{ key: 'reason', label: 'Reason (optional, kept in the history)', maxlength: 500 }] : [{ key: 'reason', label: 'Reason (required)', options: Object.entries(REMOVAL), placeholder: 'Choose the reason…', required: true,
            missing: 'Choose why this access is being removed: at the organizer\'s request, unauthorized participation, or a Terms of Use violation.' },
          { key: 'note', label: 'Note (optional, staff only, kept in the history)', maxlength: 500 }],
        run: async (v) => { const x = await call('dc_gathering_admin_remove_attendee', Object.prototype.hasOwnProperty.call(a, 'removal_reason')
          ? { p_gathering: id, p_user: a.user_id, p_reason: v.reason, p_note: v.note || null } : { p_gathering: id, p_user: a.user_id, p_reason: v.reason || null }); return x.denied ? { denied: true } : x; } });
      if (res && res.data !== undefined) await refresh();
    }
    // Round 7: the administrator resolves a VERIFIED DayCasion error for one forfeited gift (audited; note required): the
    // same redemption gets a fresh window; no credit is added or used. Never for anything else.
    async function reinstateGift(a) {
      const who = a.name || a.email || 'this recipient';
      const res = await modal({ title: `Reinstate ${who}'s gift?`, ok: 'Reinstate the gift', cancel: 'Keep it expired',
        text: [el('p', { class: 'note', 'data-testid': 'g-reinstate-warning', text: 'Only for a VERIFIED DayCasion error (for example reminders that weren\'t sent, or a recipient removed by mistake). An expired gift is otherwise final: it isn\'t returned, replaced or extended.' }),
          `${who}'s gift gets a fresh ${g.access_days || 45} days from today to make and order their book${a.status === 'removed' ? ', and their access is restored' : ''}. It is the same redemption: no credit is added, returned or used. Their earlier scrapbook isn't restored if it was already removed.`,
          'This is recorded in the history with your note.'],
        fields: [{ key: 'note', label: 'The verified DayCasion error (required, kept in the history)', maxlength: 500, required: true,
          missing: 'Describe the verified DayCasion error this resolves (the note is kept in the history).' }],
        run: async (v) => { const x = await call('dc_gathering_admin_gift_reinstate', { p_gathering: id, p_user: a.user_id, p_note: v.note }); return x.denied ? { denied: true } : x; } });
      if (res && res.data !== undefined) await refresh();
    }
    // Round 5: a Corporate Gifting recipient's own occasion line (the dedication page's date line) is set by staff here;
    // empty = the program's line (or its date). Recipients can't change it. A preview already made keeps its line.
    async function editLine(a) {
      const who = a.name || a.email || 'this recipient';
      const res = await modal({ title: `Occasion line for ${who}`, ok: 'Save the line',
        text: [`Printed as the date line of ${who}'s dedication page, e.g. "Celebrating 10 years with ${(g.employer_name || '').trim() || 'the company'}". Leave it empty to use the program's ${g.occasion_line ? `line ("${g.occasion_line}")` : g.program_date ? `date (${dateText(g.program_date)})` : 'line or date (none is set)'}.`,
          'If they already made a preview, they make a new one before approving to get the new line.'],
        fields: [{ key: 'line', label: 'Occasion line', value: a.occasion_line || '', maxlength: LINE_MAX,
          check: (v) => (v.length > LINE_MAX ? 'Use up to 120 characters for the occasion line.' : null) }],
        run: async (v) => { const x = await call('dc_gathering_admin_recipient_line_set', { p_gathering: id, p_user: a.user_id, p_line: v.line || null }); return x.denied ? { denied: true } : x; } });
      if (res && res.data !== undefined) await refresh();
    }
    const lineCell = (a) => el('td', { class: 'gwrap' }, el('span', { 'data-testid': 'g-att-line', text: a.occasion_line || '—' }),
      R5 && a.status !== 'removed' && a.user_id && g.status !== 'cancelled'
        ? [' ', el('button', { type: 'button', class: 'btn secondary gsmall', text: a.occasion_line ? 'Edit' : 'Set', 'aria-label': `Occasion line for ${a.name || a.email || 'this recipient'}`,
          'data-testid': 'g-att-line-edit', 'data-id': a.user_id, onclick: () => editLine(a) })] : null);
    const access = (a) => (a.status === 'active' ? 'Active' : a.status === 'retained' ? 'Kept (subscriber)' : a.status === 'removed' ? `Access removed ${when(a.removed_at)}${a.removal_reason ? ` (${REMOVAL[a.removal_reason] || a.removal_reason})` : ''}`
      : `Removed after the deadline ${when(a.cleaned_at)}`) + (gift && a.gift_state === 'forfeited' ? ' · gift expired' : '') + (a.reinstated_at ? ` · gift reinstated ${when(a.reinstated_at)}` : '');
    // Corporate Gifting: each recipient's own window (from their registration), shown as its last day on the program's clock
    const memberEnd = (a) => (a.access_ends_at ? `End of ${lastDay({ access_ends_at: a.access_ends_at, time_zone: g.time_zone })}${Date.parse(a.access_ends_at) <= Date.now() ? ' (ended)' : ''}` : '—');
    const cols = ['Name', 'Email', gift ? 'Registered' : 'Joined', ...(gift ? ['Access ends', 'Occasion line'] : []), ...(hybrid ? ['Attendance'] : []),
      'Subscriber', 'Scrapbook', 'Photos', 'Reminders', 'Status', ''];
    const table = people.length ? el('div', { class: 'gtable-wrap' }, el('table', { class: 'gtable', 'data-testid': 'g-attendees' },
      el('thead', {}, el('tr', {}, cols.map((t) => el('th', { text: t })))),
      el('tbody', {}, people.map((a) => el('tr', { 'data-testid': 'g-attendee', 'data-id': a.user_id, class: a.status === 'removed' ? 'gremoved' : null }, el('td', { text: a.name || '—' }), el('td', { text: a.email || '' }),
        el('td', { 'data-testid': 'g-att-joined', text: when(a.joined_at, gift ? g.time_zone : undefined) }),
        gift ? el('td', { 'data-testid': 'g-att-access', text: memberEnd(a) }) : null,
        gift ? lineCell(a) : null,
        hybrid ? el('td', { 'data-testid': 'g-att-attendance', text: ATTEND[a.attendance] || 'Not chosen yet' }) : null,
        el('td', { text: a.subscriber ? 'Yes' : a.subscriber_at_join ? 'Not now' : 'No' }), el('td', { text: a.started ? 'Started' : 'Not started' }),
        el('td', { text: String(a.photos) }), el('td', { text: Object.keys(a.reminders || {}).sort((x, y) => x - y).map((k) => `day ${k}`).join(', ') || '—' }),
        el('td', { text: access(a) }),
        el('td', {}, (a.status === 'active' || a.status === 'retained') && a.user_id && g.status !== 'cancelled' ? el('button', { type: 'button', class: 'btn secondary', text: 'Remove access',
          'data-testid': 'g-remove', 'data-id': a.user_id, onclick: () => removeAttendee(a) }) : null,
          gift && a.gift_state === 'forfeited' && a.user_id && g.status !== 'cancelled' && g.status !== 'draft' ? el('button', { type: 'button', class: 'btn secondary gsmall', text: 'Reinstate gift (DayCasion error)',
            'data-testid': 'g-reinstate', 'data-id': a.user_id, onclick: () => reinstateGift(a) }) : null)))))) : el('p', { class: 'muted', text: gift ? 'Nobody has registered yet.' : 'Nobody has joined yet.' });
    // M2: who is where (removed attendees hold no place); corporate: the sponsored allocation; hybrid: how they attend
    const att = o.ok ? o.data.attendees : null;
    const attCounts = (c) => (c ? `${c.onsite} on site · ${c.remote} remote · ${c.undecided} not chosen yet` : '');
    const breakdown = att ? el('dl', { class: 'gfacts', 'data-testid': 'g-att-breakdown' }, [
      ['Registered', `${att.registered} of ${g.max_attendees} places`],
      ...(hybrid ? [['Attendance (hybrid)', attCounts(att.attendance || g.attendance)]] : []),
      ['Not started', String(people.filter((a) => a.status !== 'removed' && !a.started).length)],
      ...(corpEvent ? [['Approved, address not confirmed', String(att.approved_awaiting_address)]] : []),
      ['Ordered a book', String(att.ordered)], ['Not ordered yet', String(att.not_ordered)], ['Access removed', String(att.removed)],
      ...(gift && att.credits ? [['Sponsored books can be ordered until', `the end of each recipient's own window: ${g.access_days || 45} days from their registration (${g.time_zone} time); see each recipient below`]]
        : gift ? [['Sponsored hardcovers', `allocation ${g.sponsored_hardcovers} · ${att.claimed} claimed · ${att.remaining} remaining · ${att.expired} expired (recipients whose window ended unclaimed)`],
        ['Sponsored books can be ordered until', `the end of each recipient's own window: ${g.access_days || 30} days from their registration (${g.time_zone} time); see each recipient below`]]
        : corpEvent ? [['Sponsored hardcovers', `${att.claimed} claimed · ${att.remaining} remaining · ${att.expired} expired (unclaimed after the deadline)`],
          ['Sponsored books can be ordered until', `${when(att.deadline, g.time_zone)} (${g.time_zone} time)`]] : [])]
      .flatMap(([k, v]) => [el('dt', { text: k }), el('dd', { text: v })])) : null;
    // Corporate Gifting credits (fully prepaid; unredeemed credits never expire). Round 6: a registration with the code
    // REDEEMS (uses) one credit for good; a redemption not ordered in time is forfeited, its credit is not returned.
    const cr = gift && att && att.credits;
    const gdays = g.access_days || 45;
    const CREDIT_ROWS = [['allocation', 'Allocation', 'gift books the company paid for'],
      ['redeemed', 'Redeemed', 'credits used by recipients who registered with the code (each redemption uses one for good)'],
      ['ordered', 'Ordered', 'redeemed gifts whose sponsored book has been ordered (submitted)'],
      ['in_progress', 'In progress', `redeemed, not ordered yet: within their ${gdays} days (or the 24 h cleanup grace after them, when it can no longer be ordered)`],
      ['forfeited', 'Forfeited', 'redeemed but not ordered in time, or the recipient was removed or deleted their account: not returned'],
      ['available', 'Available', 'allocation minus redeemed: credits new recipients can still redeem']];
    const credits = cr ? el('div', { class: 'gcredits', 'data-testid': 'g-gift-credits' }, el('h3', { text: 'Gift credits' }),
      el('dl', { class: 'gfacts' }, CREDIT_ROWS.flatMap(([k, label, what]) => [el('dt', { text: label }),
        el('dd', { 'data-testid': `g-credit-${k.replace('_', '-')}` }, el('strong', { text: String(cr[k] ?? 0) }), ` · ${what}`)])),
      el('p', { class: 'small', 'data-testid': 'g-credits-never-expire', text: `Credits never expire while unredeemed. A redeemed gift expires ${gdays} days after redemption if the book isn't ordered; expired gifts are not returned to the pool, replaced or extended (removing a recipient doesn't return their credit either).` })) : null;
    // Round 5: hybrid attendees can switch between on site and remote until the END of the event day
    const hybridNote = hybrid ? el('p', { class: 'small muted', 'data-testid': 'g-hybrid-note',
      text: `Hybrid: attendees can switch between on site and remote until the end of the event day (${day(g.event_date)}, ${g.time_zone} time). The format itself can't change once the event day starts.` }) : null;
    // the event's format and its meeting link (a real link for staff; attendees see it only once registered)
    const meetingLink = g.meeting_url ? el('a', { href: g.meeting_url, target: '_blank', rel: 'noopener noreferrer', 'data-testid': 'g-meeting-link', text: g.meeting_url }) : null;
    const facts = gift
      ? [['Status', STATUS[g.status] || g.status], ['Program', `Corporate Gifting: ${g.sponsored_hardcovers} company-sponsored hardcovers (one per eligible recipient)`],
        ['Occasion', `${OCCASION[g.occasion] || g.occasion || '—'}${g.occasion_label ? ` · shown on the books as "${g.occasion_label}"` : ''}`],
        ['Program date', g.program_date ? `${day(g.program_date)} (optional date line of the dedication page)` : 'None (no event date: each recipient\'s access starts when they register)'],
        ['Product', 'Hardcover scrapbook'],
        ['Registration code', g.code_active ? `Active, ends in …${g.code_hint} (issued ${when(g.code_issued_at)})` : g.status === 'draft' ? 'Issued when authorized' : 'Off'],
        ['Registration closes', g.join_closes_at ? `${when(g.join_closes_at, g.time_zone)} (${g.time_zone} time)` : 'When you close registration (no closing time set)'],
        ['Non-subscriber access', `${g.access_days || 30} days from each recipient's registration, to the end of that day (${g.time_zone} time)${R5 ? ': the time to complete and order their scrapbook; a gift not ordered by then expires and isn\'t returned (unredeemed credits never expire)' : ''}`],
        ...(R5 ? [['Company', (g.employer_name || '').trim() || 'Missing: required before authorizing']] : []),
        ...(R5 && g.occasion_line ? [['Program occasion line', g.occasion_line]] : []),
        ...(R5 ? [['Payment', 'Paid in full upfront (Corporate Gifting has no deposit plan)']] : []),
        ['Recipients', `${g.attendees} of ${g.max_attendees} authorized${g.removed_attendees ? ` · ${g.removed_attendees} removed` : ''}`],
        ['Scrapbooks started', String(g.scrapbooks)],
        ['Uploads per recipient', `${g.upload_count_limit} photos, ${gb(g.upload_bytes_limit)} GB`], ['Test program', g.is_test ? 'Yes' : 'No']]
      : [['Status', STATUS[g.status] || g.status], ['Event date', `${day(g.event_date)} (${g.time_zone})`],
        ['Format', FORMAT[g.format] || FORMAT.in_person],
        ...(g.format && g.format !== 'in_person' ? [['Meeting link', meetingLink || 'None yet (optional)']] : []),
        ...(hybrid ? [['Attendance', attCounts(g.attendance)]] : []),
        ['Product', 'Hardcover scrapbook'],
        ['Event code', g.code_active ? `Active, ends in …${g.code_hint} (issued ${when(g.code_issued_at)})` : g.status === 'draft' ? 'Issued when authorized' : 'Off'],
        ['Joining closes', `${when(g.join_closes_at, g.time_zone)} (${g.time_zone} time)${g.join_closes_custom ? ', extended' : ''}`], ['Non-subscriber access until', `End of ${lastDay(g)} (${g.time_zone})`],
        ['Attendees', `${g.attendees} of ${g.max_attendees} authorized${g.removed_attendees ? ` · ${g.removed_attendees} removed` : ''}`], ['Event type', g.event_type === 'corporate' ? `Corporate: ${g.sponsored_hardcovers} employer-sponsored hardcovers (one per eligible employee)` : 'Family or private event'],
        ...(R5 && corpProgram ? [['Company', (g.employer_name || '').trim() || 'Missing: required before authorizing']] : []),
        ['Scrapbooks started', String(g.scrapbooks)],
        ['Uploads per attendee', `${g.upload_count_limit} photos, ${gb(g.upload_bytes_limit)} GB`], ['Test event', g.is_test ? 'Yes' : 'No']];
    const factId = { Format: 'g-fact-format', 'Meeting link': 'g-fact-meeting', Attendance: 'g-attendance', Occasion: 'g-fact-occasion', 'Program date': 'g-fact-program-date',
      'Non-subscriber access': 'g-fact-window', Program: 'g-fact-program', Company: 'g-fact-company', 'Program occasion line': 'g-fact-occasion-line', Payment: 'g-fact-payment' };
    const dl = el('dl', { class: 'gfacts', 'data-testid': 'g-facts' }, facts
      .flatMap(([k, v]) => [el('dt', { text: k }), v instanceof Node ? el('dd', { 'data-testid': factId[k] || null }, v) : el('dd', { text: v, 'data-testid': factId[k] || null })]));
    const history = (g.history || []).map((e) => el('li', {}, el('span', { class: 'small muted', text: when(e.at) }), ' ',
      el('span', { text: `${ACTION[e.action] || e.action}${e.actor === 'admin' ? ' (DayCasion)' : e.actor === 'system' ? ' (automatic)' : ''}${e.action === 'status' && e.details?.status ? `: ${e.details.status}` : ''}${e.details?.day ? `: day ${e.details.day}` : ''}${e.action === 'attendee_removed' && e.details?.reason ? `: ${REMOVAL[e.details.reason] || e.details.reason}` : ''}${(e.action === 'attendee_removed' || e.action === 'gift_reinstated') && e.details?.note ? ` (${e.details.note})` : ''}` })));
    X.show(X.page(back(),
      // Round 8: a complimentary gift's program (reached from an order or a link): its code, revocation and details are on
      // the Complimentary Gifts page; recipient removal and reinstatement stay here
      g.complimentary ? el('section', { class: 'card', 'data-testid': 'g-complimentary' }, el('p', {}, 'This is a complimentary gift. Its code, status and revocation are on the ',
        el('a', { href: `#/staff/gifts/${g.id}`, 'data-testid': 'g-complimentary-link', text: 'Complimentary Gifts page' }), '. Its settings can\'t be changed here.')) : null,
      el('section', { class: 'card', 'data-sec': 'summary' }, el('h1', {}, g.name, gift ? el('span', { class: 'stag gift', 'data-testid': 'g-gifting-badge', text: 'Corporate Gifting' }) : null),
        g.host_name ? el('p', { class: 'muted', text: `Host: ${g.host_name}` }) : null, dl, hybridNote,
        el('div', { class: 'actions' }, buttons), authWhy),
      dedicationCard(g, o),
      employerCard(g, es),
      el('section', { class: 'card', 'data-sec': 'attendees' }, el('h2', { text: gift ? 'Recipients' : 'Attendees' }),
        el('p', { class: 'small', 'data-testid': 'g-internal-note' }, internalTag(), ` Names, emails and each ${who1}'s progress are never shared with the employer (use the employer summary).`),
        el('p', { class: 'small muted', text: `Scrapbooks and photos are private to each ${who1} and aren't shown here.` }), breakdown, credits, table),
      ordersSection(g, o, { run, ask, refresh, keep }),
      g.status !== 'cancelled' ? el('section', { class: 'card', 'data-sec': 'settings' }, el('h2', { text: 'Settings' }), form(g, () => refresh({ drop: ['settings'] }))) : null,
      el('section', { class: 'card', 'data-sec': 'history' }, el('h2', { text: 'History' }), history.length ? el('ul', { class: 'ghistory' }, history) : el('p', { class: 'muted', text: 'Nothing yet.' }))));
    if (keep) restore(keep); else remember(document);
  }

  // ------------------------------------------------------------ Round 7: the employer summary (aggregate only)
  // What an employer may receive: counts only (dc_gathering_admin_employer_summary), never names, emails, per-person
  // progress, photos, scrapbook content, print files or addresses. With fewer than 5 participants only the allocation,
  // what is available and the overall status (small-count suppression). Staff copy the text and send it themselves.
  function employerCard(g, es) {
    if (g.event_type !== 'corporate' || !es || !es.ok || !es.data) return null;
    const s = es.data, f = s.figures || {}, gift = s.kind === 'gifting';
    const rows = [['Program', `${s.name}${s.company ? ` (${s.company})` : ''}`],
      ['Status', `${STATUS[s.status] || s.status}${s.ordering_open ? '' : gift ? '' : ' · the ordering period has ended'}`],
      ['Sponsored books purchased (allocation)', String(s.allocation)], ['Available', String(s.available)],
      ...(s.detailed ? (gift ? [['Registered (gifts redeemed)', String(f.redeemed)], ['Books ordered', String(f.books_ordered)], ['In progress', String(f.in_progress)],
          ['Forfeited (not ordered in time)', String(f.forfeited)]]
        : [['Registered', `${f.registered} of ${f.places} places`], ['Books ordered', String(f.books_ordered)], ['Allocation used', String(f.allocation_used)],
          ['Allocation available', String(f.allocation_available)], ['Unused after the deadline', String(f.allocation_unused_after_deadline)]]) : [])];
    const text = [`Employer summary (aggregate only): ${s.name}`, ...rows.slice(1).map(([k, v]) => `${k}: ${v}`),
      ...(s.detailed ? [] : [s.note || 'Detailed figures are shown for programs with 5 or more participants.']),
      'Counts only: no names or individual participation, redemption or order details.'].join('\n');
    const copied = el('span', { class: 'small ok', role: 'status', 'data-testid': 'g-employer-copied' });
    const box = el('textarea', { class: 'gcopy', rows: Math.min(rows.length + 3, 12), readonly: true, 'aria-label': 'Employer summary text', 'data-testid': 'g-employer-text' });
    box.value = text;
    return el('section', { class: 'card', 'data-sec': 'employer', 'data-testid': 'g-employer-summary' }, el('h2', { text: 'Employer summary (aggregate only)' }),
      el('p', { class: 'small muted', text: 'This is what may be shared with the employer: aggregate figures only. DayCasion sends the employee reminders itself; the per-person lists below are internal.' }),
      el('dl', { class: 'gfacts', 'data-testid': 'g-employer-facts' }, rows.flatMap(([k, v]) => [el('dt', { text: k }), el('dd', { text: v })])),
      s.detailed ? null : el('p', { class: 'small', 'data-testid': 'g-employer-suppressed', text: s.note || 'Detailed figures are shown for programs with 5 or more participants.' }),
      box,
      el('div', { class: 'actions' }, el('button', { type: 'button', class: 'btn secondary', text: 'Copy the summary', 'data-testid': 'g-employer-copy', onclick: async () => {
        try { await navigator.clipboard.writeText(text); copied.textContent = 'Copied'; } catch (e) { copied.textContent = 'Select the text to copy it.'; } } }), copied));
  }

  // ------------------------------------------------------------ the dedication page (Round 4), read-only
  // Corporate events and Corporate Gifting books print an automatic FIRST INTERIOR page: the company's logo, its name, the
  // event (or the program's occasion name) and the date line. This card shows it as the book will (the same data
  // dc_gathering_dedication builds: company = employer name, else the Gathering / program name; title = the event name,
  // or the occasion name for gifting; date = the event date, or for gifting each recipient's occasion line, else the
  // program date, written "12 March 2027"), so staff can check it before attendees approve. Each preview freezes it.
  // Round 5: everything on it is company-controlled (set here by staff): the company name is REQUIRED and never replaced
  // by the event name (without it the card shows the "company name missing" state: no preview can be made); the
  // optional dedication message is printed under the title and date; a gifting book's date line is the recipient's line
  // (set under Recipients), else the program's occasion line, else the program date.
  // ScrapCasion 8.5 x 11 (Dec 2026): each Gathering keeps the book size it was created with (dc_gathering_admin_detail.book_size)
  const BOOK_SIZE = { hc8x10: '8 × 10 in', hc85x11: '8.5 × 11 in' };
  const bookSize = (g) => BOOK_SIZE[g && g.book_size] || BOOK_SIZE.hc8x10;
  function dedicationCard(g, o) {
    if (g.event_type !== 'corporate') return null;
    const d = o.ok ? o.data : {}, gift = gifting(g), R5 = r5(g), pr = d.pricing || {};
    const company = ((R5 ? g.employer_name : d.employer_name) || d.employer_name || '').trim();
    const title = gift ? (g.occasion_label || g.name) : g.name;
    const progLine = R5 && gift ? (g.occasion_line || '').trim() : '';
    const date = gift ? progLine || dateText(g.program_date) : dateText(g.event_date);
    const message = R5 ? (g.dedication_message || '').trim() : '';
    const lines = (g.attendee_list || []).filter((a) => a.occasion_line && a.status !== 'removed');
    const printed = pr.corporate_max_pages || 50;
    const logoBox = el('div', { class: 'gded-logo', 'data-testid': 'g-ded-logo' });
    if (d.logo?.path) {
      logoBox.append(el('span', { class: 'small muted', text: 'Logo…' }));
      X.authed(`/storage/v1/object/sign/scrapcasion/${d.logo.path.split('/').map(encodeURIComponent).join('/')}`, { method: 'POST', body: { expiresIn: 600 } })
        .then((r) => { const u = r.ok && r.data && (r.data.signedURL || r.data.signedUrl);
          logoBox.replaceChildren(u ? el('img', { src: `${X.API}/storage/v1${u.startsWith('/') ? '' : '/'}${u}`, alt: `${company || 'Company'} logo`, 'data-testid': 'g-ded-logo-img' })
            : el('span', { class: 'small muted', text: 'Logo set (its preview couldn\'t be loaded here)' })); })
        .catch(() => logoBox.replaceChildren(el('span', { class: 'small muted', text: 'Logo set (its preview couldn\'t be loaded here)' })));
    }
    const ns = company.length <= 24 ? 24 : company.length <= 44 ? 20 : company.length <= 90 ? 17 : 15; // (the book engine's sizes, pt)
    const mlen = [...message].length, ms = mlen <= 160 ? 13 : mlen <= 280 ? 12 : 11; // (the engine prints 13 pt, stepping down to 11 pt to fit its box)
    const who = gift ? 'recipient' : 'attendee';
    const page = el('div', { class: `gded-page${g.book_size === 'hc85x11' ? ' letter' : ''}${company ? '' : ' gded-missing'}`, 'data-testid': 'g-dedication-page', role: 'img',
      'aria-label': company ? `Dedication page: ${company}, ${title}${date ? `, ${date}` : ''}${message ? `. ${message}` : ''}` : 'Dedication page not ready: the company name is missing' },
      el('div', { class: 'gded-inner' }, company && d.logo?.path ? logoBox : null,
        company ? el('div', { class: 'gded-company', 'data-testid': 'g-ded-company', style: `font-size:calc(${ns} * var(--gded-pt))`, text: company })
          : el('div', { class: 'gded-missing-note', 'data-testid': 'g-ded-missing', text: 'Company name missing' }),
        company ? el('div', { class: 'gded-rule' }) : null,
        company && title ? el('div', { class: 'gded-title', 'data-testid': 'g-ded-title', text: title }) : null,
        company && date ? el('div', { class: 'gded-date', 'data-testid': 'g-ded-date', text: date }) : null,
        company && message ? el('div', { class: 'gded-message', 'data-testid': 'g-ded-message', style: `font-size:calc(${ms} * var(--gded-pt))`, text: message }) : null));
    const notes = [
      !company ? el('p', { class: 'small lockmsg', 'data-testid': 'g-ded-warning', text: `The company name is missing. It's required for corporate Gatherings and Corporate Gifting and no other name is printed instead: enter it under Settings. Until then the ${gift ? 'program' : 'Gathering'} can't be authorized and ${who}s can't make a preview.` }) : null,
      !d.logo?.path ? el('p', { class: 'small muted', 'data-testid': 'g-ded-nologo', text: 'No logo: the page is printed with text only. Upload one under Orders and billing (it is used on the front cover too).' }) : null,
      R5 ? el('p', { class: 'small muted', 'data-testid': 'g-ded-msgnote', text: message ? `Dedication message: ${mlen} of ${MSG_MAX} characters, printed under the title and date.` : 'No dedication message (optional; add one under Settings, up to 400 characters).' }) : null,
      gift ? el('p', { class: 'small muted', 'data-testid': 'g-ded-giftnote', text: `Date line: a recipient's own occasion line (for example "Celebrating 10 years with ${company || 'the company'}") when you set one under Recipients, otherwise ${progLine ? `the program's occasion line ("${progLine}")` : dateText(g.program_date) ? `the program date (${dateText(g.program_date)})` : 'nothing (no program line or date is set)'}.`
        + (lines.length ? ` ${lines.length} recipient${lines.length === 1 ? ' has' : 's have'} their own line (see Recipients).` : '') }) : null,
      el('p', { class: 'small muted', 'data-testid': 'g-ded-pages', text: R5 ? `It is the first interior page of every ${who}'s book and counts within the ${printed} printed pages (${who}s make up to ${printed - 1} pages after the cover). Each preview keeps the page as it was when the preview was made; after a change, ${who}s make a new preview before approving.`
        : `It is the first interior page of every ${who}'s book and counts within the 80 pages (customers make up to 79). Each preview keeps the page as it was when the preview was made; after a change, ${who}s make a new preview before approving.` })];
    return el('section', { class: 'card', 'data-sec': 'dedication', 'data-testid': 'g-dedication' }, el('h2', { text: 'Dedication page' }),
      el('p', { class: 'small muted', text: `Preview of the page as the book will show it (the printed page uses the book fonts at ${bookSize(g)}). The company sets all of its text through DayCasion (Settings${gift ? ', and each recipient\'s line under Recipients' : ''}); ${who}s can't change it.` }),
      el('div', { class: 'gded' }, page, el('div', { class: 'gded-notes' }, notes)));
  }

  // ------------------------------------------------------------ orders and billing (Section 2)
  // Corporate events: the employer, the front-cover logo, the employer's invoices (bank transfer; sponsored books open
  // when paid invoices cover exactly the allocation) and the sponsored books ordered. Every event: attendees' orders and
  // revenue. Live billing stays off until DayCasion enables it; test events always print in the RPI sandbox.
  function ordersSection(g, r, { run, ask, refresh, keep }) {
    if (denied(r)) return el('section', { class: 'card', 'data-sec': 'orders' }, el('h2', { text: 'Orders and billing' }), el('p', { class: 'err', text: 'Only the DayCasion administrator can see this.' }));
    if (!r.ok) return el('section', { class: 'card', 'data-sec': 'orders', 'data-testid': 'g-orders' }, el('h2', { text: 'Orders and billing' }), el('p', { class: 'err', text: X.plainErr(r, 'Please try again.') }));
    const d = r.data, corp = d.event_type === 'corporate', sp = d.sponsorship, rev = d.revenue, pr = d.pricing || {};
    const gift = gifting(g) || d.kind === 'gifting', boss = gift ? 'Company' : 'Employer';
    // Round 5: the company name is edited under Settings (required); deposits 50-100% (gifting: none, paid upfront)
    const R5 = r5(g), splitOk = d.deposit_allowed !== false && !gift;
    const parts = [el('h2', { text: 'Orders and billing' })];
    parts.push(el('dl', { class: 'gfacts', 'data-testid': 'g-billing-facts', 'data-sec': 'billing' }, [
      ['Billing mode', d.billing_mode === 'live' ? 'Live' : 'Test (sponsored books print in the RPI sandbox only)'],
      ...(corp ? [['Sponsorship', sp.status === 'active' ? `Active (confirmed ${when(sp.confirmed_at)})` : sp.status === 'void' ? 'Void' : 'Not confirmed: sponsored books can\'t be ordered yet'],
        ['Sponsored hardcovers', `${sp.redeemed} ordered of ${sp.allocation} · ${sp.remaining} ${gift && R5 ? 'credits available (unredeemed credits never expire)' : 'left'}${sp.expired ? ' · the 30-day window has ended (unused books expire)' : ''}`],
        // C1/M4: sponsored books open only while paid invoices fund the whole allocation
        ...(sp.funded != null ? [['Funding', `${sp.funded} sponsored hardcover${sp.funded === 1 ? '' : 's'} funded by paid invoices · allocation ${sp.allocation} · ${sp.redeemed} claimed · ${sp.remaining} remaining`
          + (sp.funded < (sp.allocation || 0) ? ` · ${sp.allocation - sp.funded} more must be paid for before attendees can order` : '')
          + (sp.funded < sp.redeemed ? ` · WARNING: ${sp.redeemed - sp.funded} claimed book${sp.redeemed - sp.funded === 1 ? ' is' : 's are'} no longer funded (a refund or void)` : '')]] : []),
        ...(sp.deadline ? [['Sponsored ordering deadline', `${when(sp.deadline, d.time_zone || g.time_zone)} (${d.time_zone || g.time_zone} time)`]] : []),
        ...(gift ? [['Sponsored ordering deadline', R5 ? `Each recipient's own window: ${g.access_days || 45} days from their redemption (registration). A gift not ordered by then expires: its credit is not returned. Unredeemed credits never expire.`
          : `Each recipient's own window: ${g.access_days || 30} days from their registration (unused books expire then)`]] : []),
        ...(gift && R5 ? [['Payment', 'Paid in full upfront: Corporate Gifting invoices can\'t be split into a deposit and a balance']] : []),
        // Round 4: a deposit plan funds the sponsored books only once BOTH its deposit and its balance are paid (Round 5:
        // a 100% deposit has no balance: the plan is paid with it)
        ...((d.invoices || []).some((i) => i.status === 'split') ? [['Deposit plans', (d.invoices || []).filter((i) => i.status === 'split')
          .map((i) => { const n = (i.split_into || []).length || 2;
            return `${i.invoice_number}: ${i.plan_paid ? (n === 1 ? 'paid in full upfront (counts as funded)' : 'deposit and balance paid (counts as funded)')
              : n === 1 ? 'the 100% deposit isn\'t paid yet (not funded until it is)' : `${(i.split_into || []).filter((c) => c.status === 'paid').length} of 2 parts paid (not funded until both are paid)`}`; }).join(' · ')]] : []),
        [R5 ? 'Company name' : boss, d.employer_name || (R5 ? 'Missing: required before authorizing (enter it under Settings)' : '—')], ['Front-cover logo', d.logo ? `${d.logo.width} × ${d.logo.height} px (set ${when(d.logo.updated_at)})` : 'None']] : []),
      ['Book price', `${usd(pr.book_cents)} + ${usd(pr.shipping_cents)} shipping per copy · ${bookSize(g)} · `
        + (corp && pr.corporate_max_pages ? `up to ${pr.corporate_max_pages} printed pages incl. the dedication page (no paid extra pages)` : `up to ${pr.max_pages} pages`)]]
      .flatMap(([k, v]) => [el('dt', { text: k }), el('dd', { text: v })])));
    if (corp) {
      // employer and billing mode
      const ename = el('input', { type: 'text', maxlength: 120, value: d.employer_name || '', 'data-testid': 'g-employer' });
      const mode = el('select', { 'data-testid': 'g-billing-mode' }, el('option', { value: 'test', text: 'Test (RPI sandbox only)', selected: d.billing_mode === 'test' }),
        el('option', { value: 'live', text: d.live_billing_enabled ? 'Live (real printing)' : 'Live (not enabled)', selected: d.billing_mode === 'live', disabled: !d.live_billing_enabled || g.is_test }));
      const save = el('button', { type: 'submit', class: 'btn secondary', text: 'Save employer', 'data-testid': 'g-employer-save' });
      if (gift) save.textContent = 'Save company';
      // Round 5: the company name is set under Settings (required, with the dedication message); here only its value
      // is shown and kept (the server refuses removing it once authorized), and the billing mode is saved
      if (R5) { ename.readOnly = true; ename.title = 'Change the company name under Settings.'; save.textContent = 'Save billing mode'; }
      parts.push(el('form', { class: 'gform', 'data-sec': 'employer', onsubmit: async (e) => { e.preventDefault(); save.disabled = true;
          await run('dc_gathering_admin_sponsor_save', { p_id: g.id, p: { employer_name: R5 ? (d.employer_name || '') : ename.value.trim(), billing_mode: mode.value } }, { drop: ['employer'] }); save.disabled = false; } },
        el('div', { class: 'grow2' }, field(gift || R5 ? 'Company name' : 'Employer name', ename, R5 ? 'Required. Printed on the cover branding and the dedication page (first interior page). Change it under Settings.' : 'Printed on the dedication page (first interior page).'),
          field('Billing mode', mode, 'Live billing is off until DayCasion approves real printing. Test events are always test.')),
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
        el('p', { class: 'small muted', text: `Printed on the front cover (and on the dedication page, the first interior page), centred at the top of the cover inside a ${((pr.logo?.box_w_pt || 144) / 72).toFixed(2)} × ${((pr.logo?.box_h_pt || 44) / 72).toFixed(2)} in area. Attendees see this area in the editor; a book with text under it can't be approved. It becomes part of each attendee's proof; books already approved keep the logo they were approved with. PNG with a transparent background works best.` }),
        file, el('div', { class: 'actions' }, upload, d.logo ? el('button', { type: 'button', class: 'btn danger', text: 'Remove logo', 'data-testid': 'g-logo-remove',
          onclick: () => ask({ title: 'Remove the logo?', text: 'New proofs won\'t carry it. Books already approved keep the logo they were approved with.', ok: 'Remove the logo', danger: true },
            'dc_gathering_admin_logo_set', { p_id: g.id, p_path: null, p_sha256: null, p_width: null, p_height: null }) }) : null), lmsg));
    }
    // invoices: drafts can be edited (all fields and lines); an issued invoice is paid by bank transfer (recorded here)
    // or by card through a Stripe invoice ("Send card payment link"; Stripe's payment is recorded by its webhook)
    const invs = d.invoices || [];
    const fdate = (t) => (t ? day(String(t).slice(0, 10)) : '');
    const PROBLEM = { duplicate_payment: 'A second payment arrived through Stripe and was NOT applied: review it in Stripe (refund it there if it isn\'t owed).',
      paid_after_void: 'A card payment arrived after this invoice was voided or replaced and was NOT applied: review it in Stripe.',
      amount_mismatch: 'A card payment of a different amount arrived and was NOT applied: review it in Stripe.',
      livemode_mismatch: 'A Stripe event in the wrong mode (live/test) was ignored: review it in Stripe.' };
    const invStatus = (i) => {
      const c = i.card;
      if (i.status === 'draft') return ['Draft', ''];
      if (i.status === 'issued') return c?.status === 'payment_failed' ? ['Issued · card payment failed', 'not_applied'] : c?.open ? ['Issued · card payment link open', '']
        : c && c.status === 'void' ? ['Issued · Stripe invoice voided', ''] : c && c.status === 'uncollectible' ? ['Issued · Stripe invoice uncollectible', 'not_applied'] : ['Issued (awaiting payment)', ''];
      if (i.status === 'paid') return i.refunded_cents > 0 ? [`Paid · ${usd(i.refunded_cents)} refunded`, 'not_applied'] : ['Paid', 'applied'];
      if (i.status === 'refunded') return [`Refunded${i.refunded_at ? ` ${fdate(i.refunded_at)}` : ''} (${usd(i.refunded_cents)})`, 'not_applied'];
      if (i.status === 'void') return [`Void${i.void_at ? ` ${fdate(i.void_at)}` : ''}`, 'not_applied'];
      const one = (i.split_into || []).length === 1; // Round 5: a 100% deposit plan (no balance)
      if (i.status === 'split') return i.plan_paid ? [one ? 'Split · 100% deposit paid' : 'Split · deposit and balance paid', 'applied'] : [one ? 'Split into a 100% deposit' : 'Split into deposit + balance', ''];
      return [i.status, ''];
    };
    // Round 4 deposit plans: the original (status split, its lines are the plan's content; it takes no payment) and its
    // two parts, the 50% NON-REFUNDABLE deposit (<number>-D) and the balance (<number>-B), listed together
    const byId = Object.fromEntries(invs.map((i) => [i.id, i]));
    const partsOf = (par) => invs.filter((c) => c.parent_invoice_id === par.id).sort((a, b) => (a.plan === 'deposit' ? 0 : 1) - (b.plan === 'deposit' ? 0 : 1));
    // the plan's deposit percentage (Round 5: 50-100; older plans 50) and whether it has a balance (100%: none)
    const planDep = (i) => invs.find((c) => c.parent_invoice_id === i.parent_invoice_id && c.plan === 'deposit');
    const planPct = (i) => depPct(i.plan === 'deposit' ? i : planDep(i));
    const noBalance = (i) => i.plan === 'deposit' && !invs.some((c) => c.parent_invoice_id === i.parent_invoice_id && c.plan === 'balance');
    const planRule = (i) => (noBalance(i) ? 'Sponsored books from this plan open when this 100% deposit (the whole invoice) is paid.'
      : 'Sponsored books from this plan open only when both the deposit and the balance are paid.');
    const partWord = (c) => (!c ? 'missing' : c.status === 'paid' ? 'paid' : c.status === 'void' ? 'voided' : c.status === 'refunded' ? 'refunded' : 'not paid');
    const planText = (par) => {
      const ps = partsOf(par), dep = ps.find((c) => c.plan === 'deposit'), bal = ps.find((c) => c.plan === 'balance');
      // Round 5: a 100% deposit plan has no balance invoice (the whole amount upfront, non-refundable)
      if (!bal && dep && depPct(dep) === 100) {
        if (par.status === 'void') return `Deposit plan cancelled (the 100% deposit ${dep.invoice_number} ${partWord(dep)}).`;
        return par.plan_paid ? `Paid in full upfront: the 100% non-refundable deposit ${dep.invoice_number} was received (no balance invoice).${corp ? ' Its sponsored books count as funded.' : ''}`
          : `100% deposit plan: ${dep.invoice_number} (the whole amount, non-refundable) ${partWord(dep)} · no balance invoice.${corp ? ' Sponsored books from this plan open when it is paid.' : ''}`;
      }
      if (par.status === 'void') return `Deposit plan cancelled (deposit ${partWord(dep)}, balance ${partWord(bal)}).`;
      return par.plan_paid ? `Deposit plan fully paid: deposit ${dep?.invoice_number} and balance ${bal?.invoice_number} received.${corp ? ' Its sponsored books count as funded.' : ''}`
        : `Deposit plan: deposit ${dep?.invoice_number || ''} ${partWord(dep)} · balance ${bal?.invoice_number || ''} ${partWord(bal)}.${corp ? ' Sponsored books from this plan open only when both are paid.' : ''}`;
    };
    const rows = [];
    for (const i of invs) {
      if (i.plan !== 'full') { if (!byId[i.parent_invoice_id]) rows.push(i); continue; }
      rows.push(i); if (i.parent_invoice_id == null && partsOf(i).length) rows.push(...partsOf(i));
    }
    const copyBtn = (text, attrs) => { const msg = el('span', { class: 'small ok', role: 'status' });
      return [el('button', { type: 'button', class: 'btn secondary', text: 'Copy', ...attrs, onclick: async () => {
        try { await navigator.clipboard.writeText(text); msg.textContent = 'Copied'; } catch (e) { msg.textContent = 'Select the link to copy it.'; } } }), msg]; };
    const payCell = (i) => {
      const c = i.card;
      if (i.status === 'split') return el('div', { class: 'small', 'data-testid': 'g-inv-method' }, `Paid through its ${partsOf(i).length === 1 ? '100% deposit' : 'deposit and balance'}: ${partsOf(i).map((x) => `${x.invoice_number} ${usd(x.total_cents)}`).join(' + ')}`);
      if (i.payment_method === 'bank_transfer') return el('div', { class: 'small', 'data-testid': 'g-inv-method' }, `Bank transfer · ref ${i.payment_reference || '—'}${i.paid_at ? ` · received ${fdate(i.paid_at)}` : ''}`);
      if (i.payment_method === 'card') return el('div', { class: 'small', 'data-testid': 'g-inv-method' }, `Card via Stripe · ${i.payment_reference || c?.stripe_invoice_id || ''}${i.paid_at ? ` · paid ${fdate(i.paid_at)}` : ''}`);
      if (c?.open && c.hosted_url) return el('div', { class: 'small', 'data-testid': 'g-inv-method' }, `Card payment link (Stripe ${c.stripe_invoice_id}${c.livemode === false ? ', test mode' : ''}): `,
        el('a', { href: c.hosted_url, target: '_blank', rel: 'noopener noreferrer', 'data-testid': 'g-inv-link', text: 'payment page' }), ' ', copyBtn(c.hosted_url, { 'data-testid': 'g-inv-copy', 'data-id': i.id }));
      return el('div', { class: 'small' }, i.issued_at ? `Issued ${fdate(i.issued_at)}` : '', c && !c.open ? ` · earlier Stripe invoice ${c.stripe_invoice_id} (${c.status})` : '');
    };
    const billCell = (i) => { const a = i.bill_to_address || {};
      return el('td', { class: 'small' }, el('div', { text: i.bill_to_name || '—' }), i.bill_to_email ? el('div', { class: 'muted', text: i.bill_to_email }) : null,
        [a.line1, a.line2, [a.city, a.state, a.postal].filter(Boolean).join(' ')].filter(Boolean).map((t) => el('div', { class: 'muted', text: t }))); };
    const editKey = (i) => `editinv-${i.id}`;
    const openEdit = (i) => { const det = document.querySelector(`details[data-k="${editKey(i)}"]`); if (!det) return; det.open = true;
      det.scrollIntoView({ block: 'start' }); det.querySelector('input')?.focus({ preventScroll: true }); };
    const actions = (i) => {
      const c = i.card, out = [];
      const why = (text, testid) => el('div', { class: 'small muted', 'data-testid': testid, 'data-id': i.id, text });
      if (i.status === 'split') { // the original of a deposit plan: it can only be cancelled as a whole, while nothing of it is paid
        const ps = partsOf(i), paidPart = ps.some((x) => ['paid', 'refunded'].includes(x.status)), cardOpen = ps.some((x) => x.card?.open);
        if (!paidPart) out.push(el('button', { type: 'button', class: 'btn danger', text: 'Cancel the plan', 'data-testid': 'g-inv-void', 'data-id': i.id, disabled: cardOpen,
          onclick: () => ask({ title: `Cancel the deposit plan of ${i.invoice_number}?`, ok: 'Void the plan', danger: true, cancel: 'Keep it',
            text: [`Voids ${i.invoice_number}, its deposit and its balance (${ps.map((x) => x.invoice_number).join(' and ')}). Nothing of it has been paid.`, 'A voided invoice can\'t be issued or paid again.'] },
          'dc_gathering_admin_invoice_status', { p_invoice_id: i.id, p_status: 'void' }) }));
        if (paidPart) out.push(why('Part of this plan is paid, so it can\'t be cancelled: the deposit is non-refundable. An unpaid balance can be voided on its own.', 'g-inv-plan-note'));
        else if (cardOpen) out.push(why('A card payment link is open for part of this plan. Void it in Stripe first.', 'g-inv-void-note'));
        return out;
      }
      if (i.plan === 'deposit' && ['paid', 'refunded'].includes(i.status)) { // non-refundable: shown, but refused here
        const reason = 'The deposit is non-refundable, so it can\'t be voided or refunded here. (A refund made in Stripe is recorded and DayCasion support is alerted.)';
        if (i.payment_method === 'bank_transfer') out.push(el('button', { type: 'button', class: 'btn secondary', text: 'Record refund', 'data-testid': 'g-inv-refund', 'data-id': i.id, disabled: true, title: reason, onclick: () => refund(i) }));
        out.push(el('button', { type: 'button', class: 'btn danger', text: 'Void', 'data-testid': 'g-inv-void', 'data-id': i.id, disabled: true, title: reason,
          onclick: () => ask({ title: `Void ${i.invoice_number}?`, ok: 'Void the invoice', danger: true, cancel: 'Keep it', text: [reason] }, 'dc_gathering_admin_invoice_status', { p_invoice_id: i.id, p_status: 'void' }) }));
        out.push(why(reason, 'g-inv-deposit-note'));
        return out;
      }
      if (splitOk && i.plan === 'full' && ['draft', 'issued'].includes(i.status) && !c?.open && i.total_cents >= 2) {
        out.push(el('button', { type: 'button', class: 'btn secondary', text: R5 ? 'Split into a deposit + balance' : 'Split into 50% deposit + balance', 'data-testid': 'g-inv-split', 'data-id': i.id, onclick: () => split(i) }));
      }
      if (i.status === 'draft') {
        out.push(el('button', { type: 'button', class: 'btn secondary', text: 'Edit', 'data-testid': 'g-inv-edit', 'data-id': i.id, onclick: () => openEdit(i) }));
        out.push(el('button', { type: 'button', class: 'btn secondary', text: 'Issue', 'data-testid': 'g-inv-issue', 'data-id': i.id,
          onclick: (e) => { const b = e.currentTarget; b.disabled = true; run('dc_gathering_admin_invoice_status', { p_invoice_id: i.id, p_status: 'issued' }).then((x) => { if (!x) b.disabled = false; }); } }));
      }
      if ((i.status === 'draft' || i.status === 'issued') && !c?.open) {
        out.push(el('button', { type: 'button', class: 'btn secondary', text: c ? 'Send a new card payment link' : 'Send card payment link', 'data-testid': 'g-inv-card', 'data-id': i.id,
          disabled: !i.bill_to_email || i.total_cents <= 0, onclick: () => cardLink(i) }));
        if (!i.bill_to_email) out.push(why(i.status === 'draft' ? 'Add the bill-to email (Edit) to pay by card: it appears on the Stripe invoice.'
          : 'No bill-to email: a card payment link needs one (it appears on the Stripe invoice).', 'g-inv-card-note'));
      }
      if (i.status === 'issued') {
        out.push(el('button', { type: 'button', class: 'btn', text: 'Record bank transfer', 'data-testid': 'g-inv-paid', 'data-id': i.id, disabled: !!c?.open, onclick: () => payment(i) }));
        if (c?.open) out.push(why(`A card payment link is open (Stripe ${c.stripe_invoice_id}). Void that invoice in Stripe first, then record the bank transfer: this prevents the employer paying twice.`, 'g-inv-paid-note'));
      }
      if (i.status === 'paid' && i.payment_method === 'bank_transfer') out.push(el('button', { type: 'button', class: 'btn secondary', text: 'Record refund', 'data-testid': 'g-inv-refund', 'data-id': i.id, onclick: () => refund(i) }));
      const voidText = i.plan === 'deposit' ? [`Voiding the unpaid deposit cancels the whole deposit plan: ${byId[i.parent_invoice_id]?.invoice_number || 'the original'}, this deposit and its balance are voided (allowed only while nothing of the plan is paid).`]
        : i.plan === 'balance' && i.status === 'issued' ? ['Only the balance is voided; the deposit stays as it is (non-refundable).', corp ? 'Sponsored books from this plan stay closed: they need both the deposit and the balance paid.' : null]
          : [];
      if (i.status === 'paid' && i.payment_method === 'card') out.push(why('Paid by card: a refund is made in Stripe and recorded here automatically.', 'g-inv-card-refund-note'));
      if (['draft', 'issued'].includes(i.status) || (i.status === 'paid' && i.payment_method === 'bank_transfer')) {
        out.push(el('button', { type: 'button', class: 'btn danger', text: 'Void', 'data-testid': 'g-inv-void', 'data-id': i.id, disabled: !!c?.open,
          onclick: () => ask({ title: `Void ${i.invoice_number}?`, ok: 'Void the invoice', danger: true, cancel: 'Keep it',
            text: [...voidText, 'A voided invoice can\'t be issued or paid again.', i.status === 'paid' ? 'Its payment no longer counts: if it funded sponsored books, they close unless other paid invoices cover the allocation (refused once books were ordered against it).' : null] },
          'dc_gathering_admin_invoice_status', { p_invoice_id: i.id, p_status: 'void' }) }));
        if (c?.open) out.push(why('Void the Stripe invoice in Stripe first.', 'g-inv-void-note'));
      }
      return out;
    };
    parts.push(el('div', { 'data-sec': 'invoices' }, el('h3', { text: gift ? 'Company invoices' : 'Employer invoices' }),
      el('p', { class: 'small muted', text: `${gift ? 'Companies' : 'Employers'} pay by bank transfer (recorded here) or by corporate card through a Stripe invoice (recorded automatically when Stripe confirms the payment). ${gift ? 'Recipients' : 'Attendees'} never see these.`
        + (!splitOk ? '' : R5 ? ' An unpaid invoice can be split into a non-refundable deposit (50% by default, up to 100%) and the balance; sponsored books open only once the whole invoice is paid. A 100% deposit is a single non-refundable invoice with no balance.'
          : ' An unpaid invoice can be split into a 50% non-refundable deposit and the balance; sponsored books open only once both are paid.') + (gift ? ' Corporate Gifting has no hosting fee.' : '') }),
      gift && R5 ? el('p', { class: 'small lockmsg', 'data-testid': 'g-gift-upfront', text: 'Corporate Gifting is paid in full upfront: there is no deposit plan, and invoices can\'t be split into a deposit and a balance. Sponsored books open once paid invoices cover the whole allocation.' }) : null,
      invs.length ? el('div', { class: 'gtable-wrap' }, el('table', { class: 'gtable', 'data-testid': 'g-invoices' },
        el('thead', {}, el('tr', {}, ['Invoice', 'Bill to', 'Status', 'Lines', 'Total', 'Payment', ''].map((t) => el('th', { text: t })))),
        el('tbody', {}, rows.map((i) => { const [st, cls] = invStatus(i), part = i.plan !== 'full', par = part ? byId[i.parent_invoice_id] : i.status === 'split' || (i.status === 'void' && partsOf(i).length) ? i : null;
          return el('tr', { 'data-testid': 'g-invoice', 'data-id': i.id, 'data-plan': i.plan || 'full', class: part ? 'gplanpart' : par ? 'gplanhead' : null },
            el('td', { text: `${part ? '↳ ' : ''}${i.invoice_number}${i.billing_mode === 'test' ? ' (test)' : ''}` }), billCell(i),
            el('td', {}, tag(st, cls),
              i.plan === 'deposit' ? [' ', tag(`Deposit ${depPct(i)}%`, 'plan'), ' ', el('span', { class: 'stag nonref', 'data-testid': 'g-inv-nonrefundable', 'data-id': i.id, text: 'Non-refundable' })] : null,
              i.plan === 'balance' ? [' ', tag('Balance', 'plan')] : null,
              par ? el('div', { class: 'small', 'data-testid': 'g-inv-plan', 'data-id': i.id, text: planText(par) }) : null,
              (i.problems || []).map((p) => el('div', { class: 'small err', 'data-testid': 'g-inv-problem', text: PROBLEM[p] || p }))),
            el('td', {}, i.lines.map((l) => el('div', { class: 'small', text: `${LINEKIND[l.kind] || l.kind}: ${l.quantity} × ${usd(l.unit_cents)} = ${usd(l.amount_cents)}` }))),
            el('td', { text: usd(i.total_cents) }), el('td', {}, payCell(i)), el('td', { class: 'gacts' }, actions(i))); })))) :
        el('p', { class: 'muted', text: 'No invoices yet.' })));
    // Round 4: an unpaid invoice becomes a 50% non-refundable deposit + the balance (both issued; the server rounds the
    // deposit half up to the cent, as here), after an in-page confirmation that says exactly what that means
    // Round 5: the deposit is 50% by default and the administrator may raise it up to 100% (never below 50). 100% is a
    // single non-refundable invoice for the whole amount and NO balance invoice. The text follows the percentage typed.
    async function split(i) {
      const num = String(i.invoice_number).slice(0, 38), who = gift ? 'recipients' : 'attendees';
      const amounts = (pct) => { const dep = Math.round((i.total_cents * pct) / 100); return { dep, bal: i.total_cents - dep }; };
      const summary = el('p', { 'data-testid': 'g-split-summary' }), rule = el('p', { 'data-testid': 'g-split-rule' });
      const show = (v) => {
        const pct = Number(v);
        if (!(Number.isInteger(pct) && pct >= 50 && pct <= 100)) { summary.textContent = 'The deposit must be 50% to 100% of the invoice.'; rule.textContent = ''; return; }
        const { dep, bal } = amounts(pct);
        summary.textContent = pct === 100
          ? `${i.invoice_number} (${usd(i.total_cents)}) becomes a single NON-REFUNDABLE invoice ${num}-D for the whole ${usd(dep)} (a 100% deposit). There is no balance invoice: the plan is paid when ${num}-D is paid, by bank transfer or a card payment link.`
          : `${i.invoice_number} (${usd(i.total_cents)}) becomes two invoices, both issued: a ${pct}% deposit ${num}-D of ${usd(dep)} and the balance ${num}-B of ${usd(bal)}. Each is paid by bank transfer or a card payment link.`;
        rule.textContent = !corp ? '' : pct === 100
          ? `Sponsored books activate when the 100% deposit is paid (the whole invoice): ${who} can't order their sponsored hardcover before that.`
          : `Sponsored books activate only when BOTH the deposit and the balance are paid: the deposit alone doesn't fund any book, so ${who} can't order their sponsored hardcover until the balance is paid too.`;
      };
      show(50);
      const res = await modal({ title: `Split ${i.invoice_number} into a deposit and a balance?`, ok: 'Split the invoice', cancel: 'Keep it as one invoice',
        text: [summary,
          'The deposit is NON-REFUNDABLE: once it is paid it can\'t be voided or refunded here (a refund made in Stripe is still recorded, and DayCasion support is alerted).',
          corp ? rule : null,
          `${i.status === 'draft' ? 'The draft is issued as part of the split (it can no longer be edited). ' : ''}The original keeps its lines and takes no payment itself. Until any part is paid, voiding the original or the deposit cancels the whole plan.`],
        fields: R5 ? [{ key: 'pct', label: 'Deposit (% of the invoice)', type: 'number', min: 50, max: 100, step: 1, inputmode: 'numeric', value: '50', required: true,
          help: '50% to 100% (default 50%). 100% = the whole amount upfront as one non-refundable invoice, with no balance.', missing: 'The deposit must be 50% to 100% of the invoice.',
          check: (v) => (/^\d+$/.test(v) && Number(v) >= 50 && Number(v) <= 100 ? null : 'The deposit must be 50% to 100% of the invoice.'), onInput: show }] : [],
        run: async (v) => { const x = await call('dc_gathering_admin_invoice_split', R5 ? { p_invoice: i.id, p_deposit_percent: Number(v.pct) } : { p_invoice: i.id }); return x.denied ? { denied: true } : x; } });
      if (res && res.data !== undefined) await refresh();
    }
    // recording a payment: the reference and date are typed in the dialog and kept there if the server refuses
    async function payment(i) {
      let note = null;
      const res = await modal({ title: `Record the bank transfer for ${i.invoice_number}`, ok: 'Record payment',
        text: [`Amount: ${usd(i.total_cents)} from ${i.bill_to_name}.`,
          i.plan === 'deposit' ? `This is the ${planPct(i)}% NON-REFUNDABLE deposit of ${byId[i.parent_invoice_id]?.invoice_number || 'the invoice'}: once recorded, it can't be voided or refunded here.` : null,
          i.plan === 'balance' ? `This is the balance of ${byId[i.parent_invoice_id]?.invoice_number || 'the invoice'} (after its ${planPct(i)}% deposit).` : null,
          corp && i.plan !== 'full' ? planRule(i) : null,
          corp && i.plan === 'full' ? `When paid invoices cover all ${sp.allocation} sponsored hardcovers, ${gift ? 'recipients' : 'attendees'} can order them.` : null],
        fields: [{ key: 'ref', label: 'Bank transfer reference', help: 'As shown on the bank statement.', required: true, maxlength: 200, missing: 'Enter the bank transfer reference.' },
          { key: 'on', label: 'Date received', type: 'date', value: today(), max: today(), required: true, missing: 'Enter the date the payment was received.',
            check: (v) => (!/^\d{4}-\d{2}-\d{2}$/.test(v) ? 'Enter the date as YYYY-MM-DD.' : v > today() ? 'The date received can\'t be in the future.' : null) }],
        run: async (v) => { const x = await call('dc_gathering_admin_invoice_status', { p_invoice_id: i.id, p_status: 'paid', p: { payment_reference: v.ref, paid_on: v.on } });
          if (x.denied) return { denied: true }; if (x.error) return x; note = x.data?.note || null; return x; } });
      if (res && res.data !== undefined) { await refresh(); if (note) await notice('Payment recorded', note); }
    }
    // a bank transfer returned to the employer (card payments are refunded in Stripe)
    async function refund(i) {
      const res = await modal({ title: `Record a refund of ${i.invoice_number}?`, ok: 'Record the refund', danger: true, cancel: 'Keep it paid',
        text: [`Records that the whole ${usd(i.total_cents)} was returned to ${i.bill_to_name} by bank transfer (nothing is sent from here).`,
          corp ? 'Its sponsored books stop counting as funded: refused once books were ordered against them; otherwise sponsored books close unless other paid invoices cover the allocation.' : null],
        fields: [{ key: 'ref', label: 'Refund reference (optional)', maxlength: 200 }],
        run: async (v) => { const x = await call('dc_gathering_admin_invoice_status', { p_invoice_id: i.id, p_status: 'refunded', p: { refund_reference: v.ref } }); return x.denied ? { denied: true } : x; } });
      if (res && res.data !== undefined) await refresh();
    }
    // "Send card payment link": the gathering-invoice edge function creates the Stripe invoice (customer = bill-to, items =
    // lines, sent by email) and records it; the page then shows its payment page link
    async function cardLink(i) {
      let out = null;
      const mode = i.billing_mode === 'live' && !g.is_test ? 'live' : 'test';
      const res = await modal({ title: `Send a card payment link for ${i.invoice_number}?`, ok: 'Create the payment link',
        text: [`Stripe creates an invoice for ${usd(i.total_cents)}${mode === 'test' ? ' in Stripe TEST mode (no real charge)' : ''}. Stripe doesn't email it: you copy its payment link and send it to ${i.bill_to_email}.`,
          i.plan === 'deposit' ? `This is the ${planPct(i)}% NON-REFUNDABLE deposit: once paid it can't be refunded from DayCasion's tools.` : i.plan === 'balance' ? `This is the balance (after the ${planPct(i)}% deposit).` : null,
          corp && i.plan !== 'full' ? planRule(i) : null,
          `The ${gift ? 'company' : 'employer'} pays by card on Stripe's page; the payment is recorded here automatically when Stripe confirms it.`,
          'While the link is open, a bank transfer can\'t be recorded for this invoice (void the Stripe invoice first).', i.status === 'draft' ? 'This also issues the invoice (it can no longer be edited).' : null],
        run: async () => {
          let resp; try { resp = await X.authed('/functions/v1/gathering-invoice', { method: 'POST', body: { action: 'create_stripe_invoice', invoice_id: i.id } }); } catch (e) { return { error: 'Please sign in again.' }; }
          if (resp.ok && resp.data && resp.data.hosted_invoice_url) { out = resp.data; return { data: resp.data }; }
          return { error: (resp.data && typeof resp.data === 'object' && (resp.data.error || resp.data.message)) || X.plainErr(resp, 'The payment link couldn\'t be created. Please try again.') };
        } });
      if (res && res.data) { await refresh(); showLink(out, i); }
    }
    function showLink(o2, i) {
      let finished = false;
      const dlg = el('dialog', { class: 'dlg staff gmodal', 'aria-labelledby': 'gl-h', 'data-testid': 'g-card-dialog' });
      const url = el('input', { type: 'text', readonly: true, value: o2.hosted_invoice_url, 'data-testid': 'g-card-url', 'aria-label': 'Payment page link', onfocus: (e) => e.target.select() });
      dlg.append(el('div', { class: 'dhead' }, el('h2', { id: 'gl-h', text: 'Card payment link created' })), el('div', { class: 'inner' },
        el('p', { text: `Copy this payment link and send it to ${i.bill_to_email}. Stripe doesn't send it.` }), url,
        el('p', { class: 'small muted', text: `Stripe invoice ${o2.stripe_invoice_id || ''} · amount due ${usd(o2.amount_due ?? i.total_cents)}. It is paid on Stripe's page; the payment is recorded here automatically.` }),
        el('div', { class: 'actions' }, copyBtn(o2.hosted_invoice_url, { 'data-testid': 'g-card-copy' }),
          el('button', { type: 'button', class: 'btn', text: 'Done', 'data-testid': 'g-card-done', onclick: () => { finished = true; dlg.close(); dlg.remove(); } }))));
      keepOpen(dlg, () => finished);
      document.body.append(dlg); dlg.showModal();
    }
    // the invoice form: a new invoice, or a draft being edited (separate lines; no tax is calculated or collected here)
    const NEWT = { number: 'g-inv-number', billto: 'g-inv-billto', email: 'g-inv-email', line1: 'g-inv-line1', line2: 'g-inv-line2', city: 'g-inv-city',
      astate: 'g-inv-astate', postal: 'g-inv-postal', state: 'g-inv-state', notes: 'g-inv-notes' };
    function invoiceForm(i) {
      const key = i ? editKey(i) : 'newinv';
      const at = (n) => ({ 'data-k': `${key}-${n}`, 'data-testid': i ? `g-einv-${n}` : NEWT[n] });
      const lines = el('div', { class: 'glines', 'data-k': `${key}-lines` });
      const addLine = (kind = 'hosting_fee', qty = 1, unit = '', description) => {
        const k = el('select', { 'aria-label': 'Kind' }, Object.entries(KIND).filter(([v]) => !(gift && v === 'hosting_fee') || v === kind).map(([v, t]) => el('option', { value: v, text: t, selected: v === kind })));
        const desc = el('input', { type: 'text', maxlength: 200, value: description ?? LINEKIND[kind] ?? '', 'aria-label': 'Description' });
        const q = el('input', { type: 'number', min: 1, value: qty, 'aria-label': 'Quantity' }), u = el('input', { type: 'text', inputmode: 'decimal', value: unit, placeholder: '0.00', 'aria-label': 'Unit price ($)' });
        k.addEventListener('change', () => { desc.value = KIND[k.value]; });
        const row = el('div', { class: 'gline', 'data-testid': i ? 'g-eline' : 'g-line' }, k, desc, q, u, el('button', { type: 'button', class: 'btn danger', text: '×', 'aria-label': 'Remove line', onclick: () => row.remove() }));
        row.value = () => ({ kind: k.value, description: desc.value.trim(), quantity: Number(q.value), unit_cents: cents(u.value) });
        row.raw = () => ({ kind: k.value, description: desc.value, qty: q.value, unit: u.value });
        lines.append(row);
      };
      lines.read = () => [...lines.children].map((x) => x.raw());
      const kept = keep?.lines?.[`${key}-lines`];
      if (kept) for (const l of kept) addLine(l.kind, l.qty, l.unit, l.description);
      else if (i) for (const l of i.lines) addLine(l.kind, l.quantity, (l.unit_cents / 100).toFixed(2), l.description);
      else if (gift) { addLine('sponsored_books', sp.allocation, pr.book_cents ? (pr.book_cents / 100).toFixed(2) : ''); addLine('sponsored_shipping', sp.allocation, pr.shipping_cents ? (pr.shipping_cents / 100).toFixed(2) : ''); }
      else if (corp) { addLine('hosting_fee', 1, ''); addLine('sponsored_books', sp.allocation, pr.book_cents ? (pr.book_cents / 100).toFixed(2) : ''); addLine('sponsored_shipping', sp.allocation, pr.shipping_cents ? (pr.shipping_cents / 100).toFixed(2) : ''); }
      else addLine('hosting_fee', 1, '');
      lines.dataset.drawn = kept ? '' : JSON.stringify(lines.read());
      const a = i?.bill_to_address || {};
      const text = (n, value, attrs = {}) => el('input', { type: 'text', value: value ?? '', ...attrs, ...at(n) });
      const num = text('number', i?.invoice_number, { maxlength: 40, placeholder: 'ACME-2026-001' });
      const billTo = text('billto', i ? i.bill_to_name : d.employer_name, { maxlength: 200 });
      const email = el('input', { type: 'email', maxlength: 320, value: i?.bill_to_email || '', placeholder: 'accounts@employer.com', autocomplete: 'off', title: 'Needed for a card payment link: it appears on the Stripe invoice.', ...at('email') });
      const line1 = text('line1', a.line1, { maxlength: 200 }), line2 = text('line2', a.line2, { maxlength: 200 }), city = text('city', a.city, { maxlength: 100 });
      const astate = text('astate', a.state, { maxlength: 2, placeholder: 'TN' }), postal = text('postal', a.postal, { maxlength: 10 });
      const bstate = text('state', i?.billing_state, { maxlength: 2, placeholder: 'TN' });
      const notes = el('textarea', { rows: 2, maxlength: 2000, ...at('notes') }); notes.value = i?.notes || '';
      const ierr = el('p', { class: 'err', role: 'alert', 'data-testid': i ? 'g-einv-error' : 'g-inv-error' });
      const isave = el('button', { type: 'submit', class: 'btn', text: i ? 'Save draft' : 'Save draft invoice', 'data-testid': i ? 'g-einv-save' : 'g-inv-save', 'data-id': i?.id || null });
      return el('details', { class: 'gnewinv', 'data-k': key, 'data-sec': key, 'data-id': i?.id || null },
        el('summary', { text: i ? `Edit draft ${i.invoice_number}` : 'New invoice', 'data-testid': i ? 'g-einv-open' : 'g-inv-new', 'data-id': i?.id || null }),
        el('form', { class: 'gform', novalidate: true, onsubmit: async (e) => {
          e.preventDefault(); ierr.textContent = '';
          const ls = [...lines.children].map((x) => x.value());
          if (!ls.length || ls.some((l) => !l.description || !(l.quantity >= 1) || !(l.unit_cents >= 0) || Number.isNaN(l.unit_cents))) { ierr.textContent = 'Check every line: a description, a quantity and a unit price.'; return; }
          if (email.value.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.value.trim())) { ierr.textContent = 'Enter a valid bill-to email address.'; email.focus(); return; }
          const addr = Object.fromEntries(Object.entries({ line1: line1.value.trim(), line2: line2.value.trim(), city: city.value.trim(), state: astate.value.trim().toUpperCase(), postal: postal.value.trim() }).filter(([, v]) => v));
          isave.disabled = true;
          const x = await call('dc_gathering_admin_invoice_save', { p_gathering: g.id, p_invoice_id: i ? i.id : null, p: { invoice_number: num.value, bill_to_name: billTo.value,
            bill_to_email: email.value.trim(), bill_to_address: addr, billing_state: bstate.value, notes: notes.value, lines: ls } });
          isave.disabled = false;
          if (x.denied) return;
          if (x.error) { ierr.textContent = x.error; return; } // everything typed stays
          refresh({ drop: [key] });
        } }, el('div', { class: 'grow4i' }, field('Invoice number', num), field('Bill to (company)', billTo), field('Bill-to email', email), field('Billing state', bstate)),
        el('p', { class: 'small muted', text: 'Billing state: for tax records (no sales tax is calculated). Bill-to email: needed for a card payment link.' }),
        // the postal address: folded away until needed (open when the invoice has one)
        el('details', { class: 'gaddr', 'data-k': `${key}-addr`, open: !!(a.line1 || a.city || a.postal) },
          el('summary', { text: 'Bill-to address', 'data-testid': i ? 'g-einv-addr' : 'g-inv-addr' }),
          el('div', { class: 'grow4' }, field('Address', line1), field('City', city), field('State', astate), field('ZIP code', postal)),
          field('Address line 2 (optional)', line2)),
        el('p', { class: 'flabel', text: 'Lines (kind, description, quantity, unit price $)' }), lines,
        el('div', { class: 'actions' }, el('button', { type: 'button', class: 'btn secondary', text: 'Add line', onclick: () => addLine('other', 1, '') }), isave),
        field('Notes (optional)', notes), ierr));
    }
    parts.push(invoiceForm(null));
    for (const i of invs) if (i.status === 'draft') parts.push(invoiceForm(i));
    // orders and revenue
    const os = d.orders || [];
    const payText = (o) => (o.kind === 'sponsored' || o.payment_status === 'sponsored' ? 'Employer (sponsored)'
      : `${PAY[o.payment_status] || (o.paid_cents ? 'Paid' : '—')}${o.paid_cents ? ` ${usd(o.paid_cents)}` : ''}${o.refunded_cents ? ` · ${usd(o.refunded_cents)} refunded` : ''}`)
      + (o.livemode === false ? ' · test' : '');
    const flags = (o) => [o.failed ? tag(/^payment_partially_refunded/.test(o.last_error || '') ? 'Held' : 'Failed', 'not_applied') : null, o.stuck ? tag('Stuck', 'not_applied') : null].filter(Boolean);
    const track = (t) => (t?.number || t?.url ? (t.url ? el('a', { href: t.url, target: '_blank', rel: 'noopener noreferrer', text: t.number || 'Track' }) : t.number) : '');
    parts.push(el('div', { 'data-sec': 'books' }, el('h3', { text: 'Books ordered' }), el('p', { class: 'small' }, internalTag()),
      el('p', { class: 'small' }, el('a', { href: `#/staff/orders/${g.id}`, 'data-testid': 'g-all-orders', text: gift ? 'This program in Physical book orders' : 'This event in Physical book orders' }), ' (printing details; release a held book) · ',
        el('a', { href: '#/staff/claims', 'data-testid': 'g-claims', text: 'Printed-book claims' }), ' (damage, defects, missing deliveries; filter by event)'),
      os.length ? el('div', { class: 'gtable-wrap' }, el('table', { class: 'gtable', 'data-testid': 'g-order-list' },
        el('thead', {}, el('tr', {}, ['Attendee', 'Book', 'Copies', 'Status', 'Paid', 'Ships to', 'Tracking', ''].map((t) => el('th', { text: t })))),
        el('tbody', {}, os.map((o) => el('tr', {}, el('td', { text: o.attendee || '(account deleted)' }), el('td', { text: o.kind === 'sponsored' ? 'Sponsored' : o.kind === 'copies' ? 'Extra copies' : 'Paid' }),
          el('td', { text: String(o.copies) }), el('td', { text: orderStatus(o.status, o.last_error) }), el('td', { text: o.payment_status !== undefined ? payText(o) : o.paid_cents ? usd(o.paid_cents) : o.kind === 'sponsored' ? 'Employer' : '' }),
          el('td', { text: o.delivery_state || '' }), el('td', {}, track(o.tracking)), el('td', {}, flags(o)))))))
        : el('p', { class: 'muted', text: 'No books ordered yet.' })));
    // M3: employer invoices and attendees' own purchases apart, live and test apart, each net of refunds
    const live = os.filter((o) => !['cancelled', 'refunded'].includes(o.status));
    const sponsoredBooks = live.filter((o) => o.kind === 'sponsored').length;
    const paidBooks = live.filter((o) => o.kind !== 'sponsored').reduce((n, o) => n + (o.copies || 0), 0);
    const copyOrders = live.filter((o) => o.kind === 'copies').length;
    const bm = rev.by_mode;
    const modeTable = bm ? el('div', { class: 'gtable-wrap' }, el('table', { class: 'gtable', 'data-testid': 'g-revenue-modes' },
      el('thead', {}, el('tr', {}, ['', 'Live', 'Test'].map((t) => el('th', { text: t })))),
      el('tbody', {}, [['Employer: invoiced', (m) => usd(m.employer?.invoiced_cents)], ['Employer: paid', (m) => usd(m.employer?.paid_cents)],
        ['Employer: refunded', (m) => usd(m.employer?.refunded_cents)], ['Employer: net', (m) => usd(m.employer?.net_cents)],
        ['Attendees (books and extra copies): paid', (m) => usd(m.attendees?.gross_cents)], ['Attendees: refunded', (m) => usd(m.attendees?.refunded_cents)],
        ['Attendees: net', (m) => usd(m.attendees?.net_cents)],
        ['Attendee payments', (m) => `${m.attendees?.payments ?? 0} (${m.attendees?.refunded_payments ?? 0} refunded, ${m.attendees?.refund_due_payments ?? 0} refund due)`]]
        .map(([label, f]) => el('tr', {}, el('th', { text: label }), el('td', { text: f(bm.live || {}) }), el('td', { text: f(bm.test || {}) })))))) : null;
    parts.push(el('div', { 'data-sec': 'revenue' }, el('h3', { text: 'Revenue' }), el('dl', { class: 'gfacts', 'data-testid': 'g-revenue' }, [
      [gift ? 'Company invoices' : 'Employer invoices', `${usd(rev.paid_invoice_cents)} paid of ${usd(rev.invoiced_cents)} invoiced`], ...(gift ? [] : [['Hosting fees (paid)', usd(rev.hosting_fee_cents)]]),
      ...(rev.deposit_cents !== undefined && (rev.deposit_cents || rev.balance_cents || invs.some((i) => i.plan !== 'full'))
        ? [['Deposits received (non-refundable)', usd(rev.deposit_cents)], ['Balances received', usd(rev.balance_cents)]] : []),
      ['Sponsored books (paid)', usd(rev.sponsored_books_cents)], ['Sponsored shipping (paid)', usd(rev.sponsored_shipping_cents)],
      ...(rev.refunded_invoice_cents !== undefined ? [['Employer refunds', usd(rev.refunded_invoice_cents)]] : []),
      ['Attendee book sales', usd(rev.attendee_books_cents)], ['Attendee shipping', usd(rev.attendee_shipping_cents)],
      ...(rev.attendee_refunded_cents !== undefined ? [['Attendee refunds', usd(rev.attendee_refunded_cents)]] : []),
      ['Books (not cancelled or refunded)', `${sponsoredBooks} employer-sponsored · ${paidBooks} paid by attendees${copyOrders ? ` (${copyOrders} extra-copy order${copyOrders === 1 ? '' : 's'})` : ''}`],
      ['Billing states', (rev.billing_states || []).join(', ') || '—'], ['Delivery states', Object.entries(rev.delivery_states || {}).map(([k, v]) => `${k} ${v}`).join(', ') || '—']]
      .flatMap(([k, v]) => [el('dt', { text: k }), el('dd', { text: v })])), modeTable,
      el('p', { class: 'small muted', text: 'Employer invoices and attendees\' own purchases are counted separately and net of refunds (book sales and shipping above are net too); live and test money never mix. Cancelled and refunded books aren\'t counted in deliveries. Stripe Tax is off and no sales tax is calculated. Hosting fees are recorded separately; their tax treatment hasn\'t been decided.' })));
    return el('section', { class: 'card', 'data-testid': 'g-orders', 'data-sec': 'orders' }, ...parts);
  }

  window.DcGatherings = { route };
})();
