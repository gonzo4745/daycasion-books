// ScrapCasion Studio, Round 4 (Section 4): what an attendee sees about a Gathering's FORMAT (in person, virtual,
// hybrid: how they attend, the Zoom / Microsoft Teams link), a Corporate Gifting recipient's program and occasion line,
// and the corporate DEDICATION page (an approximation for the editor; the book engine renders the real one).
// Everything comes from the server: dc_gathering_code_check (before joining: the format, never the link),
// dc_scrap_home(true) Gathering entries (`format`: dc_gathering_format_info, `dedication`, `max_editable_pages`) and
// dc_gathering_attendance_set (returns the new format info).
// Round 5: a hybrid attendee can switch until the END of the event day (attendance_changeable_until = midnight after
// it, event time zone); the dedication page's text (occasion line, message) is set by the company, never by the
// recipient (dc_gathering_occasion_line_set always refuses, so it isn't used); corporate events and gifting print at
// most 50 pages INCLUDING the dedication page (49 of the member's own); a corporate program without a company name has
// no dedication page yet and can't be previewed (the server's message, DEDICATION_MISSING).
// The meeting link is shown only when the server gives it (registered attendees only) and only if it is an https link
// to Zoom (zoom.us, *.zoom.us) or Microsoft Teams (teams.microsoft.com, teams.live.com), opened in a new tab.
import { h, btn, toast, htmlNode } from './ui.js?v=03314ef06f';
import { rpc } from './api.js?v=03314ef06f';
import { pageBox } from './scrap/catalog.js?v=03314ef06f';

export const FORMAT_LABEL = { in_person: 'In person', virtual: 'Virtual', hybrid: 'Hybrid (in person and online)' };
export const ATTEND_LABEL = { onsite: 'In person (on site)', remote: 'Remotely (online)' };
export const OCCASION_LABEL = { birthday: 'Birthday', work_anniversary: 'Work anniversary', retirement: 'Retirement', holiday: 'Holiday',
  recognition: 'Recognition', other: 'Special occasion' };
export const ATTEND_QUESTION = 'Will you attend in person or remotely?';
export const ATTEND_NEEDED = 'Please choose whether you’ll attend in person or remotely.';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// ---- dates (the event's time zone) ---------------------------------------------------------------------------------
export function zoneName(tz, at = new Date()) {
  for (const timeZoneName of ['longGeneric', 'long']) {
    try { const p = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName }).formatToParts(at).find((x) => x.type === 'timeZoneName'); if (p) return p.value; }
    catch (e) { /* older browsers */ }
  }
  return tz || '';
}
/** The day that ends at `iso` (midnight after it), in the event's time zone: "March 12, 2027". */
const endOfDay = (iso, tz) => { const at = new Date(Date.parse(iso) - 1000); try { return at.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric', ...(tz ? { timeZone: tz } : {}) }); } catch (e) { return at.toLocaleDateString(); } };
/** A calendar date (YYYY-MM-DD) as words ("March 12, 2027"), never shifted by the browser's time zone. */
export const dayText = (d) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }) : '');
/** The dedication page's date line for a date, as the server writes it (dc_gathering_date_text: "12 March 2027"). */
export const dedicationDate = (d) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d || ''); return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : ''; };

// ---- what a program is -----------------------------------------------------------------------------------------
/** Corporate Gifting: each recipient has 45 days from redeeming the gift (registering with the code) to make and order
 *  the book. Round 6: redeeming uses one of the company's gift credits for good; a gift not ordered in time EXPIRES (it
 *  can't be redeemed again or replaced). With the recipient's own access end (a joined program), the date is given.
 *  Each gift (program) is shown on its own card, so several gifts from one company each say their own date. */
export const GIFT_DAYS = 45;
export const giftDays = (x) => Number(x?.access_days) || GIFT_DAYS;
export const giftWindowText = (x) => {
  const end = x?.access_ends_at ? endOfDay(x.access_ends_at, x.time_zone) : '';
  if (end && Date.parse(x.access_ends_at) <= Date.now()) {
    return `Your ${giftDays(x)} days to make and order your book ended on ${end}. A gift that wasn’t ordered by then has expired: it can’t be redeemed again or replaced.`;
  }
  return end
    ? `You have ${giftDays(x)} days from redeeming your gift to make and order your book. If it isn’t ordered by the end of ${end}, the gift expires: it can’t be redeemed again or replaced.`
    : `You’ll have ${giftDays(x)} days from redeeming your gift (registering with this code) to make and order your book. If it isn’t ordered in time, the gift expires: it can’t be redeemed again or replaced.`;
};
export const isGifting = (g) => g?.kind === 'gifting' || g?.format?.kind === 'gifting';
// Round 8 (Section 5): a ScrapCasion GIFT (the server's `gift: true` with its `gift_message`, on the code check, the join,
// dc_scrap_home(true) entries, dc_gathering_studio_info and dc_gathering_order_options). It is a gifting program inside,
// but the recipient sees only the gift: no company, no dedication page, no program or coordinator wording.
export const isGift = (g) => g?.gift === true;
export const GIFT_NAME = 'ScrapCasion gift';
export const GIFT_MESSAGE = 'You\'ve received a ScrapCasion gift! Create your own personalized hardcover scrapbook, with complimentary printing and standard shipping included.';
/** The wording the recipient is shown: the server's (gift_message) when it gives one. */
export const giftMessage = (x) => (typeof x?.gift_message === 'string' && x.gift_message.trim() ? x.gift_message.trim() : GIFT_MESSAGE);
export const GIFT_HELP = 'If you need help, please contact info@daycasion.com.';
/** "Work anniversary" / the program's own occasion name. */
export const occasionText = (x) => x?.occasion_label || OCCASION_LABEL[x?.occasion] || 'Corporate Gifting';
/** The line under a Gathering's name: the event date, or (Corporate Gifting) the program and occasion. */
export function headLine(g) {
  if (isGift(g)) return 'Your personalized hardcover scrapbook';
  if (isGifting(g)) {
    const f = g.format || g;
    return `Corporate Gifting · ${occasionText(f)}${f.program_date ? ` · ${dayText(f.program_date)}` : ''}`;
  }
  const fmt = g.format?.format || (typeof g.format === 'string' ? g.format : null);
  return `Event date ${dayText(g.event_date)}${fmt && FORMAT_LABEL[fmt] ? ` · ${fmt === 'hybrid' ? 'Hybrid' : FORMAT_LABEL[fmt]}` : ''}`;
}

// ---- the meeting link ------------------------------------------------------------------------------------------
/** The link as a safe https Zoom / Microsoft Teams address (the server's rule), else null (never shown). */
export function safeMeetingUrl(raw) {
  if (typeof raw !== 'string' || raw.length > 1000 || /\s/.test(raw)) return null;
  let u; try { u = new URL(raw); } catch (e) { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return null;
  const host = u.hostname.toLowerCase();
  const ok = host === 'zoom.us' || host.endsWith('.zoom.us') || host === 'teams.microsoft.com' || host === 'teams.live.com';
  return ok ? u.href : null;
}
const serviceOf = (href) => (/zoom\.us$/i.test(new URL(href).hostname) ? 'Zoom' : 'Microsoft Teams');
export function meetingLink(raw, { testid = 'meeting-link' } = {}) {
  const href = safeMeetingUrl(raw);
  if (!href) return null;
  return h('a', { class: 'sc-btn primary sc-meet', href, target: '_blank', rel: 'noopener noreferrer', dataset: { testid } }, `Join the meeting on ${serviceOf(href)}`);
}

// ---- before joining (dc_gathering_code_check: the format, never the link) ---------------------------------------
/** A sentence about the format (or the gifting program) for the join screens; null for nothing to say. */
export function formatIntro(info) {
  if (!info) return null;
  if (isGift(info)) return h('div', { dataset: { testid: 'join-format' } }, h('p', { class: 'sc-gift-msg', dataset: { testid: 'gift-message' } }, giftMessage(info)),
    h('p', { class: 'sc-small sc-muted', dataset: { testid: 'gift-window' } }, giftWindowText(info)));
  if (info.kind === 'gifting') return h('p', { dataset: { testid: 'join-format' } }, `Corporate Gifting · ${occasionText(info)}. Your company is giving you a printed hardcover: registering redeems your gift. ${giftWindowText(info)}`);
  const f = info.format;
  if (f === 'virtual') return h('p', { dataset: { testid: 'join-format' } }, 'This is a virtual event: it takes place online. Once you’ve joined, the meeting link is on your Gathering in ScrapCasion Studio.');
  if (f === 'hybrid') return h('p', { dataset: { testid: 'join-format' } }, 'This is a hybrid event: you can attend in person or online. Once you’ve joined, the meeting link is on your Gathering in ScrapCasion Studio.');
  if (f === 'in_person') return h('p', { dataset: { testid: 'join-format' } }, 'This is an in-person event.');
  return null;
}
/** The required in-person / remote choice for a hybrid event (registration and signing in to join). */
export function attendanceChoice(prefix, current = null) {
  const radio = (v) => h('input', { type: 'radio', name: `${prefix}-attend`, value: v, checked: current === v, dataset: { testid: `${prefix}-attend-${v}` } });
  const r = { onsite: radio('onsite'), remote: radio('remote') };
  const el = h('fieldset', { class: 'sc-attend', dataset: { testid: `${prefix}-attendance` } }, h('legend', {}, ATTEND_QUESTION),
    h('label', { class: 'sc-check' }, r.onsite, ` ${ATTEND_LABEL.onsite}`), h('label', { class: 'sc-check' }, r.remote, ` ${ATTEND_LABEL.remote}`),
    h('p', { class: 'sc-small sc-muted' }, 'Your host sees your choice. You can change it later, until the end of the event day.'));
  return { el, value: () => (r.onsite.checked ? 'onsite' : r.remote.checked ? 'remote' : null) };
}

// ---- after joining: the Gathering card, the Account page and the phone screen ------------------------------------
/** The format block of a joined Gathering (g: a dc_scrap_home(true) Gathering entry; g.format = format info).
 *  Hybrid: how you attend, changeable until attendance_changeable_until. Virtual / hybrid: the meeting link (registered
 *  attendees only: the server gives it). Gifting: the program and the occasion line. compact: the phone screen. */
export function formatBlock(g, { compact = false, where = 'card' } = {}) {
  const box = h('div', { class: `sc-format${compact ? ' compact' : ''}`, dataset: { testid: `${where}-format` } });
  const draw = () => box.replaceChildren(...build().filter(Boolean));
  const build = () => {
    const f = g.format || {};
    if (g.member_status === 'removed') return [];
    if (isGifting(g)) return giftingParts(g, f, compact, where);
    const out = [];
    const link = (f.format === 'virtual' || f.format === 'hybrid') ? meetingLink(f.meeting_url, { testid: `${where}-meeting-link` }) : null;
    if (f.format === 'in_person') out.push(h('p', { class: 'sc-small', dataset: { testid: `${where}-format-text` } }, 'In-person event.'));
    if (f.format === 'virtual') out.push(h('p', { class: 'sc-small', dataset: { testid: `${where}-format-text` } }, 'Virtual event: it takes place online.'));
    if (f.format === 'hybrid') {
      out.push(h('p', { class: 'sc-small', dataset: { testid: `${where}-format-text` } }, 'Hybrid event: attend in person or online.'));
      out.push(attendanceBlock(g, f, compact, where, draw));
    }
    if (link) out.push(h('p', { class: 'sc-meet-row' }, link, compact ? null : h('span', { class: 'sc-small sc-muted' }, ' Opens in a new tab.')));
    else if ((f.format === 'virtual' || f.format === 'hybrid') && g.member_status !== 'removed' && !compact) out.push(h('p', { class: 'sc-small sc-muted', dataset: { testid: `${where}-no-link` } }, 'Your host hasn’t added the meeting link yet. It appears here when they do.'));
    return out;
  };
  draw();
  return box;
}
function attendanceBlock(g, f, compact, where, redraw) {
  const until = f.attendance_changeable_until;
  const now = f.attendance ? h('p', { class: 'sc-small', dataset: { testid: `${where}-attendance` } }, h('strong', {}, 'You’re attending: '), ATTEND_LABEL[f.attendance])
    : h('p', { class: 'sc-small', dataset: { testid: `${where}-attendance` } }, h('strong', {}, 'How you’ll attend: '), 'not chosen yet. Please let your host know.');
  if (!f.attendance_changeable) return h('div', {}, now, f.attendance && until ? h('p', { class: 'sc-small sc-muted', dataset: { testid: `${where}-attendance-locked` } }, 'This can’t be changed any more (the event day has ended). Please speak with your host.') : null);
  const sel = h('select', { 'aria-label': ATTEND_QUESTION, dataset: { testid: `${where}-attendance-select` } },
    !f.attendance ? h('option', { value: '' }, 'Choose…') : null,
    ['onsite', 'remote'].map((v) => h('option', { value: v, selected: f.attendance === v }, ATTEND_LABEL[v])));
  const err = h('p', { class: 'sc-error', role: 'alert', dataset: { testid: `${where}-attendance-error` } });
  const save = btn(f.attendance ? 'Change' : 'Save', async () => {
    err.textContent = '';
    if (!sel.value) { err.textContent = ATTEND_NEEDED; return; }
    if (sel.value === f.attendance) return;
    save.disabled = true;
    try { g.format = await rpc('dc_gathering_attendance_set', { p_gathering: g.id, p_attendance: sel.value }); toast(`Saved: you’re attending ${ATTEND_LABEL[g.format.attendance].toLowerCase()}.`); redraw(); }
    catch (e) { if (e.message !== 'signed-out') err.textContent = e.message; save.disabled = false; }
  }, { kind: compact ? 'sc-up-big' : 'mini', testid: `${where}-attendance-save` });
  return h('div', { class: 'sc-attend-now' }, now,
    h('div', { class: 'sc-row wrap' }, h('label', { class: 'sc-label' }, compact ? 'Change:' : 'Change how you attend:'), sel, save), err,
    until ? h('p', { class: 'sc-small sc-muted', dataset: { testid: `${where}-attendance-until` } }, `You can change this until the end of the event day: ${endOfDay(until, g.time_zone)} (${zoneName(g.time_zone, new Date(Date.parse(until) - 1000))}).`) : null);
}
/** Corporate Gifting: the program, the recipient's window and the dedication page's text, READ-ONLY (Round 5: the
 *  company sets the occasion line and the message; the recipient can't change them here). */
function giftingParts(g, f, compact, where) {
  // a ScrapCasion gift: the gift's own wording and the recipient's window (no program, occasion line or dedication page)
  if (isGift(g)) return [h('p', { class: 'sc-small sc-gift-msg', dataset: { testid: `${where}-gift-message` } }, giftMessage(g)),
    compact ? null : h('p', { class: 'sc-small sc-muted', dataset: { testid: `${where}-gift-window` } }, giftWindowText(g))];
  const title = g.dedication?.title || occasionText(f);
  const line = g.dedication ? g.dedication.date_text : (f.occasion_line || dedicationDate(f.program_date));
  const out = [h('p', { class: 'sc-small', dataset: { testid: `${where}-gifting` } }, `Corporate Gifting program: ${occasionText(f)}.`)];
  if (compact) {
    if (line) out.push(h('p', { class: 'sc-small', dataset: { testid: `${where}-occasion-line-text` } }, h('strong', {}, 'Occasion line: '), line));
    return out;
  }
  out.push(h('p', { class: 'sc-small sc-muted', dataset: { testid: `${where}-gift-window` } }, `${giftWindowText(g)}`));
  if (g.event_type === 'corporate' && !g.dedication) {
    out.push(h('p', { class: 'sc-small', dataset: { testid: `${where}-dedication-missing` } }, DEDICATION_MISSING));
    return out;
  }
  out.push(h('p', { class: 'sc-small sc-muted', dataset: { testid: `${where}-occasion-line-shows` } }, `Your book’s dedication page shows “${title}”${line ? ` and, under it, “${line}”` : ''}${g.dedication?.message ? ', with a message from your company' : ''}.`));
  out.push(h('p', { class: 'sc-small', dataset: { testid: `${where}-occasion-line-text` } }, h('strong', {}, 'Occasion line: '), line || 'none'));
  out.push(h('p', { class: 'sc-small sc-muted', dataset: { testid: `${where}-occasion-line-company` } }, COMPANY_SETS));
  return out;
}
export const COMPANY_SETS = 'Your company sets the text of your dedication page (the occasion line and any message), so it can’t be changed here. If it should change, please contact your program coordinator.';
/** The server's refusal while a corporate program has no company name yet (dc_scrap_proof_request; CONTRACTS R5). */
export const DEDICATION_MISSING = "Your company's dedication page isn't ready yet (the company name is missing). Please contact your event coordinator.";
/** A corporate event / Corporate Gifting book whose dedication page can't be made yet (no company name): the server
 * sends `dedication: null`. A database without Section 4 sends no `dedication` key at all (no dedication pages), so
 * nothing is missing there (the preview stays available, as before Round 4; the server still checks). */
export const dedicationMissing = (x) => !!x && !isGift(x) && x.event_type === 'corporate' && 'dedication' in x && !x.dedication;

// ---- the dedication page (an approximation of the book engine's dedication.mjs for the editor) --------------------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nameSize = (n) => (n <= 24 ? 24 : n <= 44 ? 20 : n <= 90 ? 17 : 15);
export const DEDICATION_LABEL = 'Dedication page (added automatically)';
/** The message as the engine prints it: line breaks kept (at most one blank line), spaces collapsed; empty -> ''. */
const cleanMessage = (m) => (typeof m !== 'string' ? '' : m.replace(/\r\n?|[\u2028\u2029]/g, '\n').replace(/[\u0000-\u0009\u000B-\u001F\u007F]+/g, ' ')
  .split('\n').map((l) => l.replace(/[^\S\n]+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim());
/** The engine picks the largest of 13-11 pt at which the message fits its box; here an estimate from its length and
 *  lines (the preview shows the exact page). */
const messageSize = (m) => { const lines = m.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil([...l].length / 52)), 0); return lines <= 6 ? 13 : lines <= 7 ? 12 : 11; };
/** The page at full size with bleed (printed page 1, a right-hand page), like a renderPage() page. The logo is shown as
 *  a labelled box (the printed page uses the company's logo file). */
export function dedicationHtml(d, size) {
  const b = pageBox('page', 1, size);
  const L = b.bleed.l + b.safe.l, T = b.bleed.t + b.safe.t, W = b.trimW - b.safe.l - b.safe.r, H = b.trimH - b.safe.t - b.safe.b;
  const name = String(d?.company_name || 'Your company'), msg = cleanMessage(d?.message);
  return `<div class="sc-page" data-kind="dedication" data-testid="dedication-page" style="width:${b.outW}pt;height:${b.outH}pt;background:#FFFFFF">`
    + `<div style="position:absolute;left:${L}pt;top:${T}pt;width:${W}pt;height:${H}pt;box-sizing:border-box;padding:0 36pt 72pt;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;overflow:hidden">`
    + (d?.logo ? `<div data-dd="logo" style="width:150pt;height:66pt;margin:0 auto 34pt;border:1.2pt dashed #9A9A9A;border-radius:6pt;display:flex;align-items:center;justify-content:center;font:500 11pt 'DM Sans',sans-serif;color:#6B6B6B">Company logo</div>` : '')
    + `<div data-dd="company" style="font-family:'Libre Baskerville';font-size:${nameSize(name.length)}pt;line-height:1.3;letter-spacing:.08em;text-transform:uppercase;color:#1B1B1B;max-width:100%;overflow-wrap:anywhere">${esc(name)}</div>`
    + `<div style="width:44pt;height:0;border-top:.6pt solid #8C8C8C;margin:20pt auto 18pt"></div>`
    + (d?.title ? `<div data-dd="title" style="font-family:'Lora';font-style:italic;font-size:19pt;line-height:1.35;color:#2A2A2A;max-width:100%;overflow-wrap:anywhere">${esc(d.title)}</div>` : '')
    + (d?.date_text ? `<div data-dd="date" style="font-family:'DM Sans';font-size:10pt;line-height:1.5;letter-spacing:.16em;text-transform:uppercase;color:#4A4A4A;margin-top:12pt;max-width:100%;overflow-wrap:anywhere">${esc(d.date_text)}</div>` : '')
    // Round 5: the company's optional message (dedication.mjs: Lora italic, centred, 13 pt stepping down to 11 pt for a
    // long one, line breaks kept, in a 380 x 117 pt box below the title and date)
    + (msg ? `<div data-dd="message" style="flex:none;box-sizing:border-box;width:380pt;max-width:100%;max-height:117pt;overflow:hidden;margin-top:26pt;font-family:'Lora';font-style:italic;font-size:${messageSize(msg)}pt;line-height:1.5;color:#3A3A3A;white-space:pre-line;overflow-wrap:anywhere">${esc(msg)}</div>` : '')
    + `</div></div>`;
}
/** The page scaled to `width` px (the page strip), trimmed like miniPage. */
export function dedicationMini(d, width, size) {
  const box = pageBox('page', 1, size), k = width / (box.trimW * 96 / 72);
  const node = htmlNode(dedicationHtml(d, size));
  node.style.transform = `translate(${-box.bleed.l * 96 / 72 * k}px, ${-box.bleed.t * 96 / 72 * k}px) scale(${k})`; node.style.transformOrigin = '0 0';
  return h('div', { class: 'sc-mini', style: { width: `${width}px`, height: `${box.trimH / box.trimW * width}px` } }, node);
}
/** The editor's page limit for a Gathering book: { max (printed after the cover), editable (the member's own), ded,
 *  corporate }. Round 5: corporate events and Corporate Gifting print at most 50 pages INCLUDING the dedication page
 *  (max_editable_pages 49); family Gatherings 80 of their own. */
export function pageCap(ginfo) {
  if (!ginfo) return null;
  // a ScrapCasion gift: 50 pages after the cover, all the recipient's own (no dedication page)
  if (isGift(ginfo)) { const n = Number(ginfo.max_editable_pages) || Number(ginfo.max_pages) || 50; return { max: n, editable: n, ded: false, corporate: false, gift: true }; }
  const corporate = ginfo.event_type === 'corporate' || !!ginfo.dedication;
  const max = Number(ginfo.max_pages) || null;
  const editable = Number(ginfo.max_editable_pages) || (max ? max - (corporate ? 1 : 0) : null);
  return editable ? { max: max || editable + (corporate ? 1 : 0), editable, ded: !!ginfo.dedication, corporate } : null;
}
/** The page-limit message (the server's wording). */
export const capMessage = (c) => (c.gift ? `Your gift scrapbook can have up to ${c.editable} pages after the cover.` : c.corporate
  ? `A company-sponsored scrapbook can have up to ${c.editable} pages after the cover (it prints ${c.max} pages: your company’s dedication page comes first).`
  : `A Gathering scrapbook can have up to ${c.max} pages after the cover.`);
