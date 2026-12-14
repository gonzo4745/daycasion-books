// ScrapCasion Studio: approving and ordering a Gathering scrapbook (web only; regular scrapbooks are approved and
// ordered in the DayCasion app). Everything is decided on the server (dc_gathering_*):
//   corporate event: approve the final proof -> confirm your email -> confirm your shipping address. Confirming the
//     address IS the print authorization: the sponsored hardcover is ordered at once (no price, no payment). When
//     sponsorship isn't active yet or every sponsored book is claimed, a clear explanation and the event coordinator,
//     never a payment.
//   family event: approve -> address and copies -> Stripe ($34.99 + $7.99 shipping per copy).
//   Round 8, a ScrapCasion gift (the server's gift: true): the same sponsored path (no payment for the first book), worded
//     as the recipient's gift (printing and standard shipping included; help from info@daycasion.com), never a company.
//   afterwards: the order's status and tracking, and more copies of the same approved book (Stripe), until the
//     attendee's access ends.
//   copies after the book's print files were removed (60 days after it shipped; dc_gathering_copies_info): the
//     customer makes a NEW preview of the scrapbook ("Make a new preview for copies"), checks and approves it, and the
//     copies are printed from it. If the scrapbook's pages are no longer kept, a plain explanation instead.
import { h, btn, icon, toast, money, fmtDate, confirmDialog } from './ui.js?v=4568448c15';
import { rpc, authed, ApiError } from './api.js?v=4568448c15';
import { state, isDesktop } from './app.js?v=4568448c15';
import { isGift } from './formats.js?v=4568448c15';
import { sizeOf } from './scrap/catalog.js?v=4568448c15';

const STATES = 'AL AZ AR CA CO CT DE DC FL GA ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' ');
const STATUS = { approved: 'Waiting for payment', queued: 'Ordered: preparing print files', generating: 'Ordered: preparing print files', print_ready: 'Sent to the printer',
  submitted: 'At the printer', in_production: 'Being printed', shipped: 'Shipped', refunded: 'Refunded', cancelled: 'Cancelled', failed: 'Print files couldn’t be made: we’ll contact you' };
const ADDR_KEY = 'dc-studio-ship-to';
const field = (id, label, attrs = {}) => [h('label', { for: id }, label), h('input', { id, ...attrs })];

/** Tells this browser's other Studio tabs that the email was just confirmed (Section 6: a tab waiting on the email step
 *  moves on at once; it also checks the server every few seconds, for another browser). No personal data: a time. */
const verifiedSignal = () => { try { localStorage.setItem('dc-studio-verified', String(Date.now())); } catch (e) { /* storage off */ } };
/** Email confirmation (a 6-digit code by email). Calls done() once confirmed. */
export function verifyEmailBox(done, { intro } = {}) {
  const err = h('p', { class: 'sc-error', role: 'alert', dataset: { testid: 'verify-error' } });
  const code = h('input', { id: 'vcode', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 7, placeholder: '123456', dataset: { testid: 'verify-code' } });
  const info = h('p', { class: 'sc-small sc-muted', dataset: { testid: 'verify-sent' } });
  const send = btn('Email me a code', async () => {
    err.textContent = ''; send.disabled = true;
    try { const r = await rpc('dc_account_email_code_send'); if (r.verified) return done(); info.textContent = `We sent a 6-digit code to ${r.email}. It works for 15 minutes.`; code.focus(); }
    catch (e) { err.textContent = e.message; } finally { send.disabled = false; }
  }, { kind: 'primary', testid: 'verify-send' });
  const ok = btn('Confirm', null, { kind: 'primary', testid: 'verify-submit' }); ok.type = 'submit';
  return h('form', { class: 'sc-note', dataset: { testid: 'verify-email' }, onsubmit: async (e) => {
    e.preventDefault(); err.textContent = ''; ok.disabled = true;
    try { const r = await rpc('dc_account_email_code_verify', { p_code: code.value }); if (r.ok) { verifiedSignal(); toast('Your email address is confirmed.'); done(); } else err.textContent = r.error; }
    catch (e2) { err.textContent = e2.message; } finally { ok.disabled = false; }
  } }, icon('lock'), h('div', {}, h('strong', {}, 'Confirm your email address'),
    h('p', {}, intro || 'We’ll email you a 6-digit code to confirm this is your email address.'), send, info,
    h('div', { class: 'sc-row' }, h('label', { for: 'vcode', class: 'sc-label' }, 'Code'), code, ok), err));
}

export function addressForm(testid) {
  let saved = {}; try { saved = JSON.parse(localStorage.getItem(ADDR_KEY) || '{}'); } catch (e) { /* storage off */ }
  const [nl, name] = field(`${testid}-name`, 'Recipient’s full name', { autocomplete: 'name', maxlength: 100, value: saved.name || '', dataset: { testid: `${testid}-name` } });
  const [al, a1] = field(`${testid}-a1`, 'Street address', { autocomplete: 'address-line1', maxlength: 50, value: saved.address1 || '', dataset: { testid: `${testid}-address1` } });
  const [bl, a2] = field(`${testid}-a2`, 'Apartment, suite (optional)', { autocomplete: 'address-line2', maxlength: 50, value: saved.address2 || '' });
  const [cl, city] = field(`${testid}-city`, 'City', { autocomplete: 'address-level2', maxlength: 50, value: saved.city || '', dataset: { testid: `${testid}-city` } });
  const state = h('select', { id: `${testid}-state`, autocomplete: 'address-level1', dataset: { testid: `${testid}-state` } }, h('option', { value: '' }, 'State'),
    STATES.map((s) => h('option', { value: s, selected: saved.state === s }, s)));
  const [zl, zip] = field(`${testid}-zip`, 'ZIP code', { autocomplete: 'postal-code', inputmode: 'numeric', maxlength: 10, value: saved.postal || '', dataset: { testid: `${testid}-zip` } });
  const [pl, phone] = field(`${testid}-phone`, 'Phone (optional, for the carrier)', { autocomplete: 'tel', type: 'tel', maxlength: 20, value: saved.phone || '' });
  const el = h('fieldset', { class: 'sc-address' }, h('legend', {}, 'Ship to'), nl, name, al, a1, bl, a2, cl, city,
    h('div', { class: 'sc-row' }, h('div', {}, h('label', { for: `${testid}-state` }, 'State'), state), h('div', {}, zl, zip)), pl, phone,
    h('p', { class: 'sc-small sc-muted' }, 'Contiguous United States and Washington, DC only.'));
  return { el, value() {
    const a = { name: name.value.trim(), address1: a1.value.trim(), address2: a2.value.trim() || undefined, city: city.value.trim(), state: state.value,
      postal: zip.value.trim(), country: 'US', phone: phone.value.trim() || undefined };
    if (a.name.length < 2) return [null, 'Please enter the recipient’s full name.'];
    if (a.address1.length < 3 || !a.city || !a.state) return [null, 'Please enter the street address, city and state.'];
    if (!/^\d{5}(-\d{4})?$/.test(a.postal)) return [null, 'Please enter a 5-digit ZIP code.'];
    try { localStorage.setItem(ADDR_KEY, JSON.stringify(a)); } catch (e) { /* storage off */ }
    return [a, null];
  } };
}
function copiesPicker(o, onchange) {
  const sel = h('select', { id: 'copies', dataset: { testid: 'copies' }, onchange }, Array.from({ length: o.max_copies || 10 }, (_, i) => h('option', { value: i + 1 }, String(i + 1))));
  return { el: h('div', { class: 'sc-row' }, h('label', { for: 'copies', class: 'sc-label' }, 'Copies'), sel), n: () => Number(sel.value) };
}
async function payWithStripe(orderId, address, quantity) {
  const r = await authed('/functions/v1/keepsake-checkout', { method: 'POST', body: { order_id: orderId, address, gathering: true, quantity } });
  if (!r.ok || !r.data?.url) throw new ApiError(r, r.data?.error || 'We couldn’t open the payment page. Please try again.');
  location.href = r.data.url;
}
// M7: Gathering checkout (a family event's book and extra copies) needs a confirmed email; the server refuses it with
// "Please confirm your email address first." (dc_gathering_checkout_begin, through keepsake-checkout).
const needsEmail = (e) => /confirm your email/i.test(e?.message || '');
/** Pays with Stripe once the email is confirmed: when it isn't (known beforehand, or refused by the server), the
 *  6-digit code box is shown in `slot` and the checkout is retried by itself after the confirmation. */
async function checkout(slot, err, verified, start) {
  const ask = () => slot.replaceChildren(verifyEmailBox(async () => {
    slot.replaceChildren(h('p', { class: 'sc-muted', dataset: { testid: 'checkout-retry' } }, 'Email confirmed. Opening the secure payment page…'));
    try { await start(); } catch (e) { slot.replaceChildren(); err.textContent = e.message; }
  }, { intro: 'Before you pay, we need to confirm your email address: your order confirmation and shipping updates are sent there. We’ll email you a 6-digit code.' }));
  if (!verified) { ask(); return 'verify'; }
  try { await start(); return 'paid'; }
  catch (e) { if (needsEmail(e)) { err.textContent = ''; ask(); return 'verify'; } throw e; }
}
/** The event's time zone (from the Studio's home data) for a sponsored-book deadline. */
const tzOf = (gid) => (state.home?.gatherings || []).find((x) => x.id === gid)?.time_zone;
const deadlineText = (iso, tz) => {
  if (!iso) return '';
  const at = new Date(Date.parse(iso) - 1000);
  let zone = ''; try { zone = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'long' }).formatToParts(at).find((p) => p.type === 'timeZoneName')?.value || ''; } catch (e) { /* no zone */ }
  return `the end of ${at.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric', ...(tz ? { timeZone: tz } : {}) })}${zone ? ` (${zone})` : ''}`;
};
/** Plain-English refusals of a sponsored book (dc_gathering_place_sponsored reasons). */
function sponsoredRefusal(r, o, coordinator) {
  // a gift: the server's own wording (it names info@daycasion.com, never a coordinator or company)
  if (isGift(o) && r?.error) return r.error;
  const by = deadlineText(o.sponsored?.deadline, tzOf(o.gathering?.id));
  return ({
    email_claimed: `This email address has already received this event’s sponsored book, so another one can’t be ordered with it. ${coordinator}`,
    expired: `The sponsored hardcover could be ordered until ${by || 'the end of the Gathering’s access period'}. That time has passed, for everyone, subscribers included. ${coordinator}`,
    all_claimed: `All sponsored hardcovers for this Gathering have been claimed. You haven’t been charged anything. ${coordinator}`,
    not_active: `Your company’s sponsored books aren’t available to order yet. You haven’t been charged anything. ${coordinator}`,
    closed: 'Your Gathering access has ended, so this book can’t be ordered.',
    not_approved: 'Please approve the current final proof first.',
    not_corporate: 'This Gathering doesn’t include sponsored books.',
    email_not_verified: 'Please confirm your email address first.',
  })[r?.reason] || r?.error || 'This book couldn’t be ordered.';
}

/** The orders of a Gathering book (the first book and every copies order) with status and tracking. */
const orderList = (orders, gift = false) => h('div', { class: 'sc-orders', dataset: { testid: 'order-list' } }, orders.map((x) => h('div', { class: 'sc-order', dataset: { testid: `order-${x.kind}` } }, icon('print'), h('div', {},
  h('strong', {}, `${x.kind === 'book' ? (x.payment === 'sponsored' ? (gift ? 'Your gift hardcover' : 'Sponsored hardcover') : 'Your hardcover') : 'Extra copies'} · ${x.copies} ${x.copies === 1 ? 'copy' : 'copies'}`),
  h('p', { class: 'sc-muted' }, [STATUS[x.status] || x.status, x.shipment?.tracking?.number ? `tracking ${x.shipment.tracking.number}` : null,
    x.ship_to ? `to ${x.ship_to.name}, ${x.ship_to.city}, ${x.ship_to.state}` : null, x.total_cents ? `paid ${money(x.total_cents)}` : null, fmtDate(x.created_at),
    x.from_new_proof ? 'printed from your new preview' : null].filter(Boolean).join(' · '))))));
/** "Order more copies" (Stripe): copies of the book (bookId) from its own print files, or from the new preview the
 *  customer approved once those were removed (the server decides: dc_gathering_reprint). */
function copiesForm(o, bookId, { open = false } = {}) {
  const unit = o.unit_book_cents + o.unit_shipping_cents;
  const addr = addressForm('copy'), err = h('p', { class: 'sc-error', role: 'alert', dataset: { testid: 'copies-error' } });
  const total = h('p', { dataset: { testid: 'copies-total' } });
  const pick = copiesPicker(o, () => { total.textContent = `Total ${money(pick.n() * unit)} (${money(o.unit_book_cents)} + ${money(o.unit_shipping_cents)} shipping per copy)`; });
  total.textContent = `Total ${money(unit)} (${money(o.unit_book_cents)} + ${money(o.unit_shipping_cents)} shipping per copy)`;
  const slot = h('div', { dataset: { testid: 'copies-verify' } });
  const pay = btn('Continue to secure payment', async () => {
    err.textContent = ''; const [a, problem] = addr.value(); if (!a) { err.textContent = problem; return; }
    pay.disabled = true;
    const n = pick.n();
    try { const st = await checkout(slot, err, o.email_verified !== false, async () => { const r = await rpc('dc_gathering_reprint', { p_proof_order_id: bookId, p_quantity: n }); await payWithStripe(r.order_id, a, n); });
      if (st === 'verify') pay.disabled = false; }
    catch (e) { err.textContent = e.message; pay.disabled = false; }
  }, { kind: 'primary', testid: 'copies-pay' });
  const fromNew = !!o.copies?.from_new_proof;
  return h('details', { class: 'sc-copies', open, dataset: { testid: 'more-copies' } }, h('summary', {}, 'Order more copies'),
    h('p', { class: 'sc-small' }, `${fromNew ? 'Copies printed from the new preview you approved' : 'Identical copies of the book you approved'}, ${money(o.unit_book_cents)} each plus ${money(o.unit_shipping_cents)} shipping per copy, paid by card. They ship together in one package.`),
    pick.el, addr.el, total, pay, err, slot,
    o.access_ends_at ? h('p', { class: 'sc-small sc-muted' }, `Extra copies can be ordered until ${fmtDate(o.access_ends_at)}.`) : null);
}
/** The scrapbook's preview page (it shows the newest preview: the one for the copies). */
const go = (project, rerender) => { const to = `#/p/${project}/preview`; if (location.hash !== to) location.hash = to; else rerender(); };
/** More copies once the book's print files were removed: what is needed now, in plain English (o.copies). */
function copiesNeedNewProof(o, rerender) {
  const c = o.copies || {};
  if (c.state === 'content_removed') return h('div', { class: 'sc-note warn', role: 'note', dataset: { testid: 'copies-unavailable' } }, h('div', {},
    h('strong', {}, 'More copies can’t be made'), h('p', {}, c.message)));
  if (c.state === 'new_proof_making' || c.state === 'new_proof_ready') return h('div', { class: 'sc-note', dataset: { testid: 'copies-new-proof' } }, icon('book'), h('div', {},
    h('strong', {}, c.state === 'new_proof_ready' ? 'Your new preview for copies is ready' : 'Your new preview for copies is being made'), h('p', {}, c.message),
    btn('Open the new preview', () => { go(c.project_id, rerender); }, { kind: 'primary', testid: 'copies-open-proof' })));
  if (c.state !== 'new_proof_needed') return null;
  const err = h('p', { class: 'sc-error', role: 'alert', dataset: { testid: 'copies-proof-error' } });
  const make = c.can_request && isDesktop() ? btn('Make a new preview for copies', async () => {
    make.disabled = true; err.textContent = '';
    try { await rpc('dc_gathering_copies_preview', { p_book_order: c.book_order_id }); toast('Making your new preview…'); go(c.project_id, rerender); }
    catch (e) { err.textContent = e.message; make.disabled = false; }
  }, { kind: 'primary', testid: 'copies-make-proof' }) : null;
  return h('div', { class: 'sc-note', dataset: { testid: 'copies-need-proof' } }, icon('book'), h('div', {},
    h('strong', {}, 'More copies need a new preview'), h('p', {}, c.message),
    h('p', { class: 'sc-small' }, 'The new preview shows your scrapbook as it is now. Check every page: your copies are printed exactly as you approve it.'),
    make || h('p', { class: 'sc-small sc-muted', dataset: { testid: 'copies-proof-computer' } }, c.can_request
      ? 'Make the new preview in ScrapCasion Studio on a computer.' : 'This scrapbook can’t be changed or previewed right now, so a new preview can’t be made.'),
    err));
}

/** The Gathering order panel for a proof (or an ordered book). rerender() redraws the whole preview. */
export function gatheringPanel({ proof, orderId, rerender }) {
  const box = h('div', { class: 'sc-gorder', dataset: { testid: 'gathering-order' } }, h('div', { class: 'sc-spinner' }));
  (async () => {
    let o, orders = [];
    try {
      o = await rpc('dc_gathering_order_options', { p_order_id: orderId });
      if (o.first_order_placed) orders = await rpc('dc_gathering_orders', { p_proof_order_id: o.proof_order_id });
      else if (o.copies?.role === 'reprint_proof') orders = await rpc('dc_gathering_orders', { p_proof_order_id: o.copies.book_order_id });
    } catch (e) { box.replaceChildren(h('p', { class: 'sc-error' }, e.message)); return; }
    const g = o.gathering, corporate = g.event_type === 'corporate', unit = o.unit_book_cents + o.unit_shipping_cents;
    const gift = isGift(o) || isGift(g); // Round 8: a ScrapCasion gift
    const coordinator = gift ? 'If you need help, please contact info@daycasion.com.' : `If you need help, please contact your event coordinator${g.host_name ? ` (${g.host_name})` : ''}.`;
    const ENDED = gift ? 'The time to order your gift book has ended.' : 'Your Gathering access has ended.';
    const out = [h('h2', {}, 'Your printed hardcover'), h('p', {}, `${sizeOf(proof.book_size).label} hardcover, ${proof.page_count} pages`)];
    // a new preview made for extra copies after the book's print files were removed: approve it, then order copies
    if (o.copies?.role === 'reprint_proof') {
      out[0] = h('h2', {}, 'New preview for extra copies');
      out.push(h('div', { class: 'sc-note', dataset: { testid: 'reprint-proof' } }, icon('book'), h('div', {},
        h('strong', {}, 'Your book is already ordered'),
        h('p', {}, `Its print files were removed ${o.copies.retention_days || 60} days after it shipped, as we do for every printed book. This new preview shows your scrapbook as it is now: check every page and approve it, and your extra copies will be printed exactly as shown here.`))),
      orders.length ? orderList(orders, gift) : null);
      if (!o.approved) {
        if (!o.can_order) { out.push(h('div', { class: 'sc-note warn', dataset: { testid: 'order-closed' } }, h('div', {}, h('strong', {}, ENDED), h('p', {}, 'Copies can no longer be ordered.')))); box.replaceChildren(...out.filter(Boolean)); return; }
        if (!o.current || proof.status !== 'proof_ready') { box.replaceChildren(...out.filter(Boolean)); return; }
        const ack = h('input', { type: 'checkbox', id: 'approve-ack', dataset: { testid: 'approve-ack' } });
        const err = h('p', { class: 'sc-error', role: 'alert' });
        const go = btn('Approve this preview for my copies', async () => {
          if (!ack.checked) { err.textContent = 'Please confirm that you checked every page.'; return; }
          go.disabled = true;
          try { await rpc('dc_gathering_approve', { p_order_id: orderId, p_design_hash: proof.design_hash, p_pages: proof.page_count }); toast('Preview approved. You can order your copies now.'); rerender(); }
          catch (e) { err.textContent = e.message; go.disabled = false; }
        }, { kind: 'primary', testid: 'approve' });
        out.push(h('div', { class: 'sc-approve', dataset: { testid: 'approve-box' } }, h('h3', {}, 'Approve the preview for your copies'),
          h('label', { class: 'sc-check' }, ack, ' I checked every page, the photos, the spelling and the cover. My copies will be printed exactly as shown in this preview.'),
          go, err));
        box.replaceChildren(...out.filter(Boolean)); return;
      }
      out.push(h('p', { class: 'sc-badge ok', dataset: { testid: 'approved' } }, 'You approved this preview for your copies.'));
      if (o.can_order && o.copies.state === 'available') out.push(copiesForm(o, o.copies.book_order_id, { open: true }));
      else out.push(copiesNeedNewProof(o, rerender));
      box.replaceChildren(...out.filter(Boolean)); return;
    }
    const sponsoredNote = () => {
      const s = o.sponsored.state, by = deadlineText(o.sponsored.deadline, tzOf(g.id));
      if (gift) { // Round 8: the recipient's gift (printing and standard shipping included)
        if (s === 'available' || s === 'redeemed') return h('div', { class: 'sc-note', dataset: { testid: 'sponsored-note' } }, icon('book'), h('div', {},
          h('strong', {}, 'Your ScrapCasion gift includes this printed hardcover'), h('p', {}, 'Printing and standard shipping are included: there’s nothing to pay for this book.'),
          s === 'available' && by ? h('p', { dataset: { testid: 'sponsored-deadline' } }, `Approve your final proof and confirm your shipping address by ${by} to receive it.`) : null));
        return h('div', { class: 'sc-note warn', role: 'note', dataset: { testid: s === 'expired' ? 'sponsored-expired' : 'sponsored-unavailable' } }, h('div', {},
          h('strong', {}, s === 'expired' ? 'The time to order your gift book has ended.' : 'Your gift book can’t be ordered right now.'),
          s === 'expired' && by ? h('p', {}, `It could be ordered until ${by}. You haven’t been charged anything.`) : h('p', {}, 'You haven’t been charged anything.'),
          h('p', {}, coordinator)));
      }
      if (s === 'available' || s === 'redeemed') return h('div', { class: 'sc-note', dataset: { testid: 'sponsored-note' } }, icon('book'), h('div', {},
        h('strong', {}, `${g.employer_name || 'Your company'} is covering one printed hardcover for you`), h('p', {}, 'There’s nothing to pay for this book.'),
        s === 'available' && by ? h('p', { dataset: { testid: 'sponsored-deadline' } }, `Approve your final proof and confirm your shipping address by ${by} to receive it. The offer ends then for everyone, subscribers included.`) : null));
      if (s === 'expired') return h('div', { class: 'sc-note warn', role: 'note', dataset: { testid: 'sponsored-expired' } }, h('div', {},
        h('strong', {}, 'The sponsored hardcover offer for this Gathering has ended.'),
        h('p', {}, `It could be ordered until ${by || 'the end of the Gathering’s access period'}, for everyone, subscribers included. You haven’t been charged anything.`),
        h('p', {}, coordinator)));
      return h('div', { class: 'sc-note warn', role: 'note', dataset: { testid: 'sponsored-unavailable' } }, h('div', {},
        h('strong', {}, s === 'all_claimed' ? 'All sponsored hardcovers for this Gathering have been claimed.' : 'Your company’s sponsored books aren’t available to order yet.'),
        h('p', {}, s === 'all_claimed' ? 'No sponsored book is left for this Gathering, so this book can’t be ordered here. You haven’t been charged anything.'
          : 'You can approve your final proof now. Ordering opens when your company’s sponsorship is confirmed. You won’t be charged anything.'),
        h('p', {}, coordinator)));
    };
    if (o.first_order_placed) {
      out.push(h('div', { class: 'sc-note', dataset: { testid: 'ordered' } }, icon('check'), h('div', {}, h('strong', {}, 'Your book is ordered'),
        h('p', {}, 'It will be printed exactly as you approved it. We’ll email you with tracking when it ships.'))),
      orderList(orders, gift));
      if (o.can_order) {
        // copies from the book's own print files; once those were removed (60 days after shipping) a new preview first
        if (!o.copies || o.copies.state === 'available') out.push(copiesForm(o, o.proof_order_id));
        else out.push(copiesNeedNewProof(o, rerender));
      }
      box.replaceChildren(...out.filter(Boolean)); return;
    }
    if (!o.can_order) { out.push(h('div', { class: 'sc-note warn', dataset: { testid: 'order-closed' } }, h('div', {}, h('strong', {}, ENDED),
      h('p', {}, 'This book can no longer be approved or ordered.')))); box.replaceChildren(...out.filter(Boolean)); return; }
    if (corporate) out.push(sponsoredNote());
    else out.push(h('p', { dataset: { testid: 'price' } }, `${money(o.unit_book_cents)} per copy plus ${money(o.unit_shipping_cents)} standard shipping per copy (contiguous US and Washington, DC).`));
    // 1. approval
    if (!o.approved) {
      if (!o.current || proof.status !== 'proof_ready') { box.replaceChildren(...out.filter(Boolean)); return; }
      const ack = h('input', { type: 'checkbox', id: 'approve-ack', dataset: { testid: 'approve-ack' } });
      const err = h('p', { class: 'sc-error', role: 'alert' });
      const go = btn('Approve final proof', async () => {
        if (!ack.checked) { err.textContent = 'Please confirm that you checked every page.'; return; }
        go.disabled = true;
        try { await rpc('dc_gathering_approve', { p_order_id: orderId, p_design_hash: proof.design_hash, p_pages: proof.page_count }); toast('Final proof approved.'); rerender(); }
        catch (e) { err.textContent = e.message; go.disabled = false; }
      }, { kind: 'primary', testid: 'approve' });
      out.push(h('div', { class: 'sc-approve', dataset: { testid: 'approve-box' } }, h('h3', {}, 'Approve your final proof'),
        h('label', { class: 'sc-check' }, ack, ' I checked every page, the photos, the spelling and the cover. My book will be printed exactly as shown in this preview.'),
        go, err));
      box.replaceChildren(...out.filter(Boolean)); return;
    }
    out.push(h('p', { class: 'sc-badge ok', dataset: { testid: 'approved' } }, 'You approved this final proof.'));
    // 2. email confirmation (sponsored books and registration need a confirmed email)
    const VERIFY_INTRO = `Before your ${gift ? 'gift' : 'sponsored'} book is ordered, we need to confirm your email address. We’ll email you a 6-digit code.`;
    if (corporate && !o.email_verified) { out.push(verifyEmailBox(rerender, { intro: VERIFY_INTRO })); box.replaceChildren(...out.filter(Boolean)); return; }
    // 3a. corporate: the address confirmation is the print authorization
    if (corporate) {
      if (o.sponsored.state !== 'available') { box.replaceChildren(...out.filter(Boolean)); return; }
      const addr = addressForm('ship'), err = h('p', { class: 'sc-error', role: 'alert', dataset: { testid: 'order-error' } });
      const go = btn('Confirm address and print my book', async () => {
        err.textContent = ''; const [a, problem] = addr.value(); if (!a) { err.textContent = problem; return; }
        if (!(await confirmDialog('Print your book?', `Your book will be printed exactly as approved and shipped to ${a.name}, ${a.address1}, ${a.city}, ${a.state} ${a.postal}. This can’t be changed afterwards.`, 'Confirm and print'))) return;
        go.disabled = true;
        try {
          const r = await rpc('dc_gathering_place_sponsored', { p_order_id: orderId, p_address: a });
          if (r.ok) { toast('Your book is ordered.'); rerender(); return; }
          go.disabled = false;
          if (r.reason === 'email_not_verified') { err.textContent = ''; slotS.replaceChildren(verifyEmailBox(() => { slotS.replaceChildren(); go.click(); }, { intro: VERIFY_INTRO })); return; }
          err.textContent = sponsoredRefusal(r, o, coordinator);
          if (['email_claimed', 'expired', 'closed'].includes(r.reason)) go.disabled = true;
          if (['not_active', 'all_claimed'].includes(r.reason)) rerender();
        } catch (e) { err.textContent = e.message; go.disabled = false; }
      }, { kind: 'primary', testid: 'place-sponsored' });
      const slotS = h('div', { dataset: { testid: 'sponsored-verify' } });
      out.push(addr.el, h('p', { class: 'sc-small', dataset: { testid: 'authorization' } }, 'Confirming your address is your final approval to print. Your book will be printed exactly as approved and shipped directly to this address. There is nothing to pay.'),
        go, err, slotS);
      box.replaceChildren(...out.filter(Boolean)); return;
    }
    // 3b. family event: copies and payment
    const addr = addressForm('ship'), err = h('p', { class: 'sc-error', role: 'alert', dataset: { testid: 'order-error' } });
    const total = h('p', { dataset: { testid: 'total' } }, h('strong', {}, `Total ${money(unit)}`));
    const pick = copiesPicker(o, () => { total.replaceChildren(h('strong', {}, `Total ${money(pick.n() * unit)}`)); });
    const slot = h('div', { dataset: { testid: 'pay-verify' } });
    const pay = btn('Continue to secure payment', async () => {
      err.textContent = ''; const [a, problem] = addr.value(); if (!a) { err.textContent = problem; return; }
      pay.disabled = true;
      const n = pick.n();
      try { const st = await checkout(slot, err, o.email_verified !== false, () => payWithStripe(orderId, a, n)); if (st === 'verify') pay.disabled = false; }
      catch (e) { err.textContent = e.message; pay.disabled = false; }
    }, { kind: 'primary', testid: 'pay' });
    out.push(pick.el, addr.el, total,
      o.email_verified === false ? h('p', { class: 'sc-small', dataset: { testid: 'pay-email-note' } }, 'Paying needs a confirmed email address: we’ll ask you for a 6-digit code we email you, then take you to the payment page.') : null,
      pay, err, slot, h('p', { class: 'sc-small sc-muted' }, 'You’ll pay on Stripe’s secure page. Your book is printed after payment.'));
    box.replaceChildren(...out.filter(Boolean));
  })();
  return box;
}
