// ScrapCasion Studio, Round 4 (Section 4): standalone consumer ScrapCasion. Only while the switch is on
// (app_config scrapcasion.standalone.enabled) AND the account is eligible (dc_scrap_home(true).standalone: open to
// everyone or invited) can an account without a DayCasion subscription (and without the app) use the regular Studio:
// create a scrapbook, add photos within the standalone allowance (none configured: "not available yet"), preview it,
// approve it (dc_scrap_approve) and buy the printed hardcover through keepsake-checkout at the regular ScrapCasion
// price, returning to the Studio (keepsake-checkout `studio: true`, an allow-listed Studio origin). With the switch off
// (or for an account that isn't eligible) nothing here is shown and the Studio behaves exactly as before.
// Round 5: open to every DayCasion account (audience 'all') once switched on; a 2 GB storage allowance with NO limit on
// the number of photos (photo_limit null: only storage is shown); each scrapbook has 45 days from its creation to be
// completed and ordered (dc_scrap_home(true) projects: standalone_ends_at; "Complete and order by <date>"); after that
// (no plan) editing, previews and checkout are refused with the server's message (STANDALONE_ENDED).
import { h, btn, icon, toast, money, confirmDialog } from './ui.js?v=4568448c15';
import { rpc, authed, ApiError } from './api.js?v=4568448c15';
import { addressForm } from './gorder.js?v=4568448c15';
import { sizeOf } from './scrap/catalog.js?v=4568448c15';

const fmtBytes = (b) => (!b ? '0 MB' : b >= 1073741824 ? `${(b / 1073741824).toFixed(1).replace(/\.0$/, '')} GB` : `${Math.max(0.1, b / 1048576).toFixed(1).replace(/\.0$/, '')} MB`);
/** Standalone ScrapCasion is switched on and this account may use it. */
export const standaloneOn = (home) => !!(home?.standalone?.enabled && home.standalone.eligible);
/** Using it right now (no DayCasion plan). */
export const standaloneActive = (home) => standaloneOn(home) && home.standalone.active === true;
/** A regular (non-Gathering) scrapbook approved and ordered here on the web (the server's workflow 'web'). */
export const standaloneWeb = (project, home) => standaloneOn(home) && !project?.gathering_id && project?.workflow === 'web';
/** The upload allowance in words, or the server's "not available yet". { ok, text } or null (not standalone).
 *  Round 5: storage only (no photo-count limit: photo_limit null); a configured photo limit is still honoured. */
export function allowanceInfo(home) {
  if (!standaloneActive(home)) return null;
  const a = home.standalone.allowance;
  if (!a || !a.uploads_available || a.storage_bytes == null) {
    return { ok: false, text: home.standalone.message || 'Photo uploads for ScrapCasion without a DayCasion subscription aren’t available yet.' };
  }
  const counted = a.photo_limit != null;
  const full = (counted && a.used_photos >= a.photo_limit) || a.used_bytes >= a.storage_bytes;
  return { ok: !full, text: (counted
    ? `ScrapCasion without a subscription allows ${a.photo_limit} photos and ${fmtBytes(a.storage_bytes)}: you’ve used ${a.used_photos} photo${a.used_photos === 1 ? '' : 's'} and ${fmtBytes(a.used_bytes)}.`
    : `ScrapCasion without a subscription includes ${fmtBytes(a.storage_bytes)} of photo storage (no limit on the number of photos): you’ve used ${fmtBytes(a.used_bytes)} of ${fmtBytes(a.storage_bytes)}.`)
    + (full ? ' To add more, delete photos you don’t need: choose the × on a photo in Uploaded photos (a photo that is on a page must be removed from the page first).' : '') };
}

// ---- Round 5: each standalone scrapbook's window (45 days; owner decision B, 2 Dec 2026: per account: a scrapbook that
// replaces a deleted one keeps the deadline, the server sets standalone_ends_at) ----------------------------------------
export const keepDays = (home) => Number(home?.standalone?.keep_days) || 45;
/** The server's refusal after the window (dc_scrap_edit_error / dc_scrap_proof_request / dc_keepsake_checkout_begin). */
export const STANDALONE_ENDED = (days = 45) => `The ${days} days to finish and order this scrapbook have ended. To keep making and ordering scrapbooks, subscribe in the DayCasion app with this email address.`;
const byText = (ms) => new Date(ms).toLocaleString(undefined, { year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });
/** A regular scrapbook's standalone window: { ends (ms), ended, days (left), text } or null (no window: a Gathering
 *  scrapbook, an account with a DayCasion plan, or a scrapbook made with a plan). */
export function standaloneWindow(project, home) {
  if (!project || project.gathering_id || !project.standalone_ends_at) return null;
  if (home?.subscriber === true || home?.standalone?.subscriber === true) return null; // a plan: no window (as on the server)
  const ends = Date.parse(project.standalone_ends_at);
  if (!Number.isFinite(ends)) return null;
  const ended = Date.now() >= ends;
  const days = Math.max(0, Math.ceil((ends - Date.now()) / 86400000));
  return { ends, ended, days, text: ended ? STANDALONE_ENDED(keepDays(home))
    : `Complete and order by ${byText(ends)} · ${days === 1 ? '1 day' : `${days} days`} left` };
}
/** The window as a line for a scrapbook card, the editor or the preview (null: no window). */
export function windowNote(project, home, where) {
  const w = standaloneWindow(project, home);
  if (!w) return null;
  return w.ended ? h('p', { class: 'sc-small sc-error', role: 'note', dataset: { testid: `${where}-window-ended` } }, w.text)
    : h('p', { class: 'sc-badge', dataset: { testid: `${where}-window` } }, w.text);
}

// ---- Section 6 Phase 2: create for free, pay when ready to print (hardcover only) -----------------------------------
/** The printed hardcover's price rule, from the server (dc_scrap_home(true).hardcover: the same config checkout uses). */
export function priceRule(home) {
  const hc = home?.hardcover, p = hc?.pricing;
  if (!p || p.base_cents == null || p.included_pages == null || p.per_page_cents == null) return null;
  return { base: Number(p.base_cents), included: Number(p.included_pages), perPage: Number(p.per_page_cents),
    max: p.max_pages != null ? Number(p.max_pages) : null, shipping: hc.shipping_cents != null ? Number(hc.shipping_cents) : null,
    min: hc.min_pages != null ? Number(hc.min_pages) : 20 };
}
/** `size`: the book size being described (a new scrapbook: the configured default, home.new_book_size). */
export const priceRuleText = (r, size) => `Your printed ${sizeOf(size).label} hardcover is ${money(r.base)} for up to ${r.included} pages, plus ${money(r.perPage)} for each additional page${r.max ? ` (up to ${r.max} pages)` : ''}${r.shipping != null ? `, and ${money(r.shipping)} standard shipping` : ''}.`;
/** Section 7: the final page count and the blank pages added, in words (from the server's preview: pages_designed is
 *  what the customer made, page_count what is printed and charged). */
export function pagesNote(proof, home) {
  const r = priceRule(home), designed = Number(proof.pages_designed), printed = Number(proof.page_count);
  if (!designed || !printed) return null;
  const blank = Math.max(0, printed - designed), charged = r ? Math.min(blank, Math.max(0, printed - r.included)) : 0;
  return h('p', { class: 'sc-small', dataset: { testid: 'pages-note', printed: String(printed), blank: String(blank) } },
    blank ? `Your scrapbook has ${designed} page${designed === 1 ? '' : 's'} and will be printed with ${printed} pages: ${blank} blank page${blank === 1 ? ' is' : 's are'} added at the end, because printed books have at least ${r?.min ?? 20} pages and an even number of pages. ${blank === 1 ? 'It is' : 'They are'} shown at the end of the preview.`
      + (charged ? ` ${charged === blank ? (blank === 1 ? 'It is' : 'They are') : `${charged} of them are`} above the ${r.included} included pages, so ${charged === 1 ? 'it is' : 'they are'} charged at ${money(r.perPage)} per page like every printed page.` : '')
      : `Your scrapbook will be printed with ${printed} pages, exactly as designed.`);
}
/** A preview's price, line by line: included pages, additional pages, shipping, tax, total. */
export function priceBreakdown(proof, home, tax = 'none') {
  const r = priceRule(home);
  if (!r || proof.price_cents == null || !proof.page_count) return null;
  const extra = Math.max(0, proof.page_count - r.included), ship = proof.shipping_cents ?? r.shipping ?? 0;
  const row = (label, amount, testid) => h('tr', { dataset: { testid } }, h('td', {}, label), h('td', { class: 'sc-num' }, amount));
  return h('table', { class: 'sc-price', dataset: { testid: 'price-breakdown' } }, h('tbody', {},
    row(`${sizeOf(proof.book_size).label} hardcover, ${proof.page_count} pages (up to ${r.included} pages included)`, money(r.base), 'price-base'),
    extra ? row(`${extra} additional page${extra === 1 ? '' : 's'} × ${money(r.perPage)}`, money(extra * r.perPage), 'price-extra') : null,
    row('Standard shipping', money(ship), 'price-shipping'),
    tax === 'stripe' ? row('Sales tax', 'Calculated on the payment page', 'price-tax') : null,
    row(h('strong', {}, tax === 'stripe' ? 'Total before tax' : 'Total'), h('strong', {}, money(proof.price_cents + ship)), 'price-total')));
}

/** The home page's note (null while the switch is off: the page is as before). */
export function standaloneHomeNote(home) {
  const sa = home?.standalone;
  if (!sa?.enabled) return null;
  if (sa.eligible && sa.active) {
    const a = allowanceInfo(home);
    return h('div', { class: 'sc-note', role: 'note', dataset: { testid: 'standalone-note' } }, icon('book'), h('div', {},
      h('strong', {}, 'ScrapCasion without a DayCasion subscription'),
      h('p', {}, 'Make a scrapbook here with photos you upload, preview it and order the printed hardcover on this website. Creating it is free: you pay only when you order your book. You don’t need the app.'),
      priceRule(home) ? h('p', { class: 'sc-small', dataset: { testid: 'standalone-price' } }, priceRuleText(priceRule(home), home?.new_book_size)) : null,
      h('p', { class: 'sc-small', dataset: { testid: 'standalone-one' } }, 'You can work on one scrapbook at a time. Once you’ve ordered its hardcover, you can start another.'),
      h('p', { class: 'sc-small', dataset: { testid: 'standalone-allowance' } }, a.text),
      h('p', { class: 'sc-small', dataset: { testid: 'standalone-window-note' } }, `You have ${keepDays(home)} days from when you start your scrapbook to complete and order it. If you delete it and start again, the new scrapbook keeps the same deadline (deleting doesn’t restart the ${keepDays(home)} days); once you’ve ordered a book, your next scrapbook gets its own ${keepDays(home)} days. After that, scrapbooks that weren’t ordered are removed ${Number(sa.cleanup_grace_hours) || 24} hours later (books you ordered aren’t affected). Ordering closes when the ${keepDays(home)} days end: the ${Number(sa.cleanup_grace_hours) || 24} hours after them are only for the removal.`),
      h('p', { class: 'sc-small sc-muted' }, 'If you subscribe in the DayCasion app later with this same email, you keep this account and your scrapbooks.')));
  }
  if (!sa.eligible && !home.subscriber && !home.can_edit) {
    return h('div', { class: 'sc-note', role: 'note', dataset: { testid: 'standalone-not-eligible' } }, h('div', {},
      h('strong', {}, 'Making your own scrapbooks without a subscription isn’t open to your account yet.'),
      h('p', {}, (home.gatherings || []).length ? 'You can make your Gathering scrapbook here, and join another Gathering with an event code from its host.'
        : 'You can join a Gathering with an event code from its host.'),
      h('p', {}, 'To make scrapbooks from your DayCasion memories now, subscribe to a Photo or Video plan in the DayCasion app with this same email.')));
  }
  return null;
}

const STATUS = { approved: 'Approved: waiting for payment', queued: 'Paid: preparing print files', generating: 'Paid: preparing print files', print_ready: 'Sent to the printer',
  submitted: 'At the printer', in_production: 'Being printed', shipped: 'Shipped', refunded: 'Refunded', cancelled: 'Cancelled', failed: 'Print files couldn’t be made: we’ll contact you' };
/** Opens Stripe's checkout for the approved book; it comes back to the Studio (?r=paid|cancelled&o=<order>). */
async function payWithStripe(orderId, address) {
  const r = await authed('/functions/v1/keepsake-checkout', { method: 'POST', body: { order_id: orderId, address, studio: true } });
  if (!r.ok || !r.data?.url) throw new ApiError(r, r.data?.error || 'We couldn’t open the payment page. Please try again.');
  location.href = r.data.url;
}

/** The preview's order panel for a standalone scrapbook: approve, the shipping address, then Stripe (the price is the
 *  preview's: the regular ScrapCasion hardcover price plus standard shipping). */
export function standalonePanel({ proof, orderId, rerender, project = null, home = null }) {
  const box = h('div', { class: 'sc-gorder', dataset: { testid: 'standalone-order' } });
  const out = [h('h2', {}, 'Order your printed hardcover')];
  const win = proof.stage === 'preview' ? standaloneWindow(project, home) : null;
  if (win?.ended) { // Round 5: the 45 days are over: nothing can be approved or bought (the server refuses too)
    out.push(h('div', { class: 'sc-note warn', dataset: { testid: 'standalone-ended' } }, icon('lock'), h('div', {}, h('strong', {}, 'This scrapbook can’t be ordered any more'), h('p', {}, win.text))));
    box.replaceChildren(...out); return box;
  }
  if (win) out.push(windowNote(project, home, 'order'));
  if (proof.stage !== 'preview') {
    out.push(h('div', { class: 'sc-note', dataset: { testid: 'standalone-ordered' } }, icon('check'), h('div', {}, h('strong', {}, 'Your book is ordered'),
      h('p', { dataset: { testid: 'standalone-status' } }, STATUS[proof.status] || proof.status),
      h('p', {}, 'It will be printed exactly as you approved it. We’ll email you with tracking when it ships.'))));
    box.replaceChildren(...out); return box;
  }
  if (!proof.current) { box.replaceChildren(...out); return box; }
  const bd = priceBreakdown(proof, home); // Section 6 Phase 2: the price, line by line, before ordering
  if (bd) out.push(h('h3', {}, 'Your price'), pagesNote(proof, home), bd); // Section 7: final page count + blank pages first
  if (proof.status === 'proof_ready') {
    const ack = h('input', { type: 'checkbox', id: 'approve-ack', dataset: { testid: 'approve-ack' } });
    const err = h('p', { class: 'sc-error', role: 'alert', dataset: { testid: 'approve-error' } });
    const go = btn('Approve final proof', async () => {
      if (!ack.checked) { err.textContent = 'Please confirm that you checked every page.'; return; }
      go.disabled = true;
      try { await rpc('dc_scrap_approve', { p_order_id: orderId, p_design_hash: proof.design_hash, p_pages: proof.page_count, p_price_cents: proof.price_cents }); toast('Final proof approved.'); rerender(); }
      catch (e) { if (e.message !== 'signed-out') err.textContent = e.message; go.disabled = false; }
    }, { kind: 'primary', testid: 'approve' });
    out.push(h('div', { class: 'sc-approve', dataset: { testid: 'approve-box' } }, h('h3', {}, 'Approve your final proof'),
      h('label', { class: 'sc-check' }, ack, ' I checked every page, the photos, the spelling and the cover. My book will be printed exactly as shown in this preview.'), go, err));
    box.replaceChildren(...out); return box;
  }
  if (proof.status !== 'approved') { box.replaceChildren(...out); return box; }
  out.push(h('p', { class: 'sc-badge ok', dataset: { testid: 'approved' } }, 'You approved this final proof.'));
  const addr = addressForm('ship'), err = h('p', { class: 'sc-error', role: 'alert', dataset: { testid: 'order-error' } });
  const total = proof.price_cents + (proof.shipping_cents || 0);
  // Section 7: the mandatory acknowledgment before payment (the owner's text and its version come from the server, which
  // records it on the order and refuses the checkout without it)
  const ackBox = h('input', { type: 'checkbox', id: 'purchase-ack', dataset: { testid: 'purchase-ack' } });
  const ackText = h('span', { dataset: { testid: 'purchase-ack-text' } });
  const ackWrap = h('label', { class: 'sc-check', hidden: true, dataset: { testid: 'purchase-ack-box' } }, ackBox, ' ', ackText);
  let ack = null;
  rpc('dc_standalone_purchase_info', { p_order_id: orderId }).then((info) => {
    if (info?.acknowledgment?.required) { ack = info.acknowledgment; ackText.textContent = ack.text; ackWrap.hidden = false; ackBox.checked = false; }
    if (info?.tax === 'stripe') totalLine.replaceChildren(h('strong', {}, `Total ${money(total)} plus any sales tax`), ` (${money(proof.price_cents)} + ${money(proof.shipping_cents)} standard shipping; sales tax is calculated on Stripe’s secure page)`);
  }).catch(() => { /* an older server: no acknowledgment step */ });
  const pay = btn('Continue to secure payment', async () => {
    err.textContent = ''; const [a, problem] = addr.value(); if (!a) { err.textContent = problem; return; }
    if (ack && !ackBox.checked) { err.textContent = 'Please tick the box to confirm before paying.'; ackBox.focus(); return; }
    if (!(await confirmDialog('Go to payment?', `Your book will be printed exactly as approved and shipped to ${a.name}, ${a.address1}, ${a.city}, ${a.state} ${a.postal}. You’ll pay ${money(total)} on Stripe’s secure page.`, 'Continue to payment'))) return;
    pay.disabled = true;
    try {
      if (ack) await rpc('dc_standalone_purchase_ack', { p_order_id: orderId, p_version: ack.version, p_accepted: true });
      await payWithStripe(orderId, a);
    } catch (e) { if (e.message !== 'signed-out') err.textContent = e.message; pay.disabled = false; }
  }, { kind: 'primary', testid: 'pay' });
  const totalLine = h('p', { dataset: { testid: 'total' } }, h('strong', {}, `Total ${money(total)}`), ` (${money(proof.price_cents)} + ${money(proof.shipping_cents)} standard shipping)`);
  out.push(pagesNote(proof, home), addr.el, totalLine, ackWrap,
    pay, err, h('p', { class: 'sc-small sc-muted' }, 'You’ll pay on Stripe’s secure page and come back here. Your book is printed after payment.'));
  box.replaceChildren(...out);
  return box;
}
