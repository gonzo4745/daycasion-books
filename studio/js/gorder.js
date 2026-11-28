// ScrapCasion Studio: approving and ordering a Gathering scrapbook (web only; regular scrapbooks are approved and
// ordered in the DayCasion app). Everything is decided on the server (dc_gathering_*):
//   corporate event: approve the final proof -> confirm your email -> confirm your shipping address. Confirming the
//     address IS the print authorization: the sponsored hardcover is ordered at once (no price, no payment). When
//     sponsorship isn't active yet or every sponsored book is claimed, a clear explanation and the event coordinator,
//     never a payment.
//   family event: approve -> address and copies -> Stripe ($34.99 + $7.99 shipping per copy).
//   afterwards: the order's status and tracking, and more copies of the same approved book (Stripe), until the
//     attendee's access ends.
import { h, btn, icon, toast, money, fmtDate, confirmDialog } from './ui.js?v=6b6bf8c57e';
import { rpc, authed, ApiError } from './api.js?v=6b6bf8c57e';

const STATES = 'AL AZ AR CA CO CT DE DC FL GA ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' ');
const STATUS = { approved: 'Waiting for payment', queued: 'Ordered: preparing print files', generating: 'Ordered: preparing print files', print_ready: 'Sent to the printer',
  submitted: 'At the printer', in_production: 'Being printed', shipped: 'Shipped', refunded: 'Refunded', cancelled: 'Cancelled', failed: 'Print files couldn’t be made: we’ll contact you' };
const ADDR_KEY = 'dc-studio-ship-to';
const field = (id, label, attrs = {}) => [h('label', { for: id }, label), h('input', { id, ...attrs })];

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
    try { const r = await rpc('dc_account_email_code_verify', { p_code: code.value }); if (r.ok) { toast('Your email address is confirmed.'); done(); } else err.textContent = r.error; }
    catch (e2) { err.textContent = e2.message; } finally { ok.disabled = false; }
  } }, icon('lock'), h('div', {}, h('strong', {}, 'Confirm your email address'),
    h('p', {}, intro || 'We’ll email you a 6-digit code to confirm this is your email address.'), send, info,
    h('div', { class: 'sc-row' }, h('label', { for: 'vcode', class: 'sc-label' }, 'Code'), code, ok), err));
}

function addressForm(testid) {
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

/** The Gathering order panel for a proof (or an ordered book). rerender() redraws the whole preview. */
export function gatheringPanel({ proof, orderId, rerender }) {
  const box = h('div', { class: 'sc-gorder', dataset: { testid: 'gathering-order' } }, h('div', { class: 'sc-spinner' }));
  (async () => {
    let o, orders = [];
    try { o = await rpc('dc_gathering_order_options', { p_order_id: orderId }); if (o.first_order_placed) orders = await rpc('dc_gathering_orders', { p_proof_order_id: o.proof_order_id }); }
    catch (e) { box.replaceChildren(h('p', { class: 'sc-error' }, e.message)); return; }
    const g = o.gathering, corporate = g.event_type === 'corporate', unit = o.unit_book_cents + o.unit_shipping_cents;
    const coordinator = `If you need help, please contact your event coordinator${g.host_name ? ` (${g.host_name})` : ''}.`;
    const out = [h('h2', {}, 'Your printed hardcover'), h('p', {}, `8 × 10 in hardcover, ${proof.page_count} pages`)];
    const sponsoredNote = () => {
      const s = o.sponsored.state;
      if (s === 'available' || s === 'redeemed') return h('div', { class: 'sc-note', dataset: { testid: 'sponsored-note' } }, icon('book'), h('div', {},
        h('strong', {}, `${g.employer_name || 'Your company'} is covering one printed hardcover for you`), h('p', {}, 'There’s nothing to pay for this book.')));
      return h('div', { class: 'sc-note warn', role: 'note', dataset: { testid: 'sponsored-unavailable' } }, h('div', {},
        h('strong', {}, s === 'all_claimed' ? 'All sponsored hardcovers for this Gathering have been claimed.' : 'Your company’s sponsored books aren’t available to order yet.'),
        h('p', {}, s === 'all_claimed' ? 'No sponsored book is left for this Gathering, so this book can’t be ordered here. You haven’t been charged anything.'
          : 'You can approve your final proof now. Ordering opens when your company’s sponsorship is confirmed. You won’t be charged anything.'),
        h('p', {}, coordinator)));
    };
    if (o.first_order_placed) {
      out.push(h('div', { class: 'sc-note', dataset: { testid: 'ordered' } }, icon('check'), h('div', {}, h('strong', {}, 'Your book is ordered'),
        h('p', {}, 'It will be printed exactly as you approved it. We’ll email you with tracking when it ships.'))),
      h('div', { class: 'sc-orders', dataset: { testid: 'order-list' } }, orders.map((x) => h('div', { class: 'sc-order', dataset: { testid: `order-${x.kind}` } }, icon('print'), h('div', {},
        h('strong', {}, `${x.kind === 'book' ? (x.payment === 'sponsored' ? 'Sponsored hardcover' : 'Your hardcover') : 'Extra copies'} · ${x.copies} ${x.copies === 1 ? 'copy' : 'copies'}`),
        h('p', { class: 'sc-muted' }, [STATUS[x.status] || x.status, x.shipment?.tracking?.number ? `tracking ${x.shipment.tracking.number}` : null,
          x.ship_to ? `to ${x.ship_to.name}, ${x.ship_to.city}, ${x.ship_to.state}` : null, x.total_cents ? `paid ${money(x.total_cents)}` : null, fmtDate(x.created_at)].filter(Boolean).join(' · ')))))));
      if (o.can_order) {
        const addr = addressForm('copy'), err = h('p', { class: 'sc-error', role: 'alert', dataset: { testid: 'copies-error' } });
        const total = h('p', { dataset: { testid: 'copies-total' } });
        const pick = copiesPicker(o, () => { total.textContent = `Total ${money(pick.n() * unit)} (${money(o.unit_book_cents)} + ${money(o.unit_shipping_cents)} shipping per copy)`; });
        total.textContent = `Total ${money(unit)} (${money(o.unit_book_cents)} + ${money(o.unit_shipping_cents)} shipping per copy)`;
        const pay = btn('Continue to secure payment', async () => {
          err.textContent = ''; const [a, problem] = addr.value(); if (!a) { err.textContent = problem; return; }
          pay.disabled = true;
          try { const r = await rpc('dc_gathering_reprint', { p_proof_order_id: o.proof_order_id, p_quantity: pick.n() }); await payWithStripe(r.order_id, a, pick.n()); }
          catch (e) { err.textContent = e.message; pay.disabled = false; }
        }, { kind: 'primary', testid: 'copies-pay' });
        out.push(h('details', { class: 'sc-copies', dataset: { testid: 'more-copies' } }, h('summary', {}, 'Order more copies'),
          h('p', { class: 'sc-small' }, `Identical copies of the book you approved, ${money(o.unit_book_cents)} each plus ${money(o.unit_shipping_cents)} shipping per copy, paid by card. They ship together in one package.`),
          pick.el, addr.el, total, pay, err,
          o.access_ends_at ? h('p', { class: 'sc-small sc-muted' }, `Extra copies can be ordered until ${fmtDate(o.access_ends_at)}.`) : null));
      }
      box.replaceChildren(...out); return;
    }
    if (!o.can_order) { out.push(h('div', { class: 'sc-note warn', dataset: { testid: 'order-closed' } }, h('div', {}, h('strong', {}, 'Your Gathering access has ended.'),
      h('p', {}, 'This book can no longer be approved or ordered.')))); box.replaceChildren(...out); return; }
    if (corporate) out.push(sponsoredNote());
    else out.push(h('p', { dataset: { testid: 'price' } }, `${money(o.unit_book_cents)} per copy plus ${money(o.unit_shipping_cents)} standard shipping per copy (contiguous US and Washington, DC).`));
    // 1. approval
    if (!o.approved) {
      if (!o.current || proof.status !== 'proof_ready') { box.replaceChildren(...out); return; }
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
      box.replaceChildren(...out); return;
    }
    out.push(h('p', { class: 'sc-badge ok', dataset: { testid: 'approved' } }, 'You approved this final proof.'));
    // 2. email confirmation (sponsored books and registration need a confirmed email)
    if (corporate && !o.email_verified) { out.push(verifyEmailBox(rerender, { intro: 'Before your sponsored book is ordered, we need to confirm your email address. We’ll email you a 6-digit code.' })); box.replaceChildren(...out); return; }
    // 3a. corporate: the address confirmation is the print authorization
    if (corporate) {
      if (o.sponsored.state !== 'available') { box.replaceChildren(...out); return; }
      const addr = addressForm('ship'), err = h('p', { class: 'sc-error', role: 'alert', dataset: { testid: 'order-error' } });
      const go = btn('Confirm address and print my book', async () => {
        err.textContent = ''; const [a, problem] = addr.value(); if (!a) { err.textContent = problem; return; }
        if (!(await confirmDialog('Print your book?', `Your book will be printed exactly as approved and shipped to ${a.name}, ${a.address1}, ${a.city}, ${a.state} ${a.postal}. This can’t be changed afterwards.`, 'Confirm and print'))) return;
        go.disabled = true;
        try {
          const r = await rpc('dc_gathering_place_sponsored', { p_order_id: orderId, p_address: a });
          if (r.ok) { toast('Your book is ordered.'); rerender(); return; }
          err.textContent = r.error || 'This book couldn’t be ordered.'; go.disabled = false;
          if (['not_active', 'all_claimed'].includes(r.reason)) rerender();
        } catch (e) { err.textContent = e.message; go.disabled = false; }
      }, { kind: 'primary', testid: 'place-sponsored' });
      out.push(addr.el, h('p', { class: 'sc-small', dataset: { testid: 'authorization' } }, 'Confirming your address is your final approval to print. Your book will be printed exactly as approved and shipped directly to this address. There is nothing to pay.'),
        go, err);
      box.replaceChildren(...out); return;
    }
    // 3b. family event: copies and payment
    const addr = addressForm('ship'), err = h('p', { class: 'sc-error', role: 'alert', dataset: { testid: 'order-error' } });
    const total = h('p', { dataset: { testid: 'total' } }, h('strong', {}, `Total ${money(unit)}`));
    const pick = copiesPicker(o, () => { total.replaceChildren(h('strong', {}, `Total ${money(pick.n() * unit)}`)); });
    const pay = btn('Continue to secure payment', async () => {
      err.textContent = ''; const [a, problem] = addr.value(); if (!a) { err.textContent = problem; return; }
      pay.disabled = true;
      try { await payWithStripe(orderId, a, pick.n()); } catch (e) { err.textContent = e.message; pay.disabled = false; }
    }, { kind: 'primary', testid: 'pay' });
    out.push(pick.el, addr.el, total, pay, err, h('p', { class: 'sc-small sc-muted' }, 'You’ll pay on Stripe’s secure page. Your book is printed after payment.'));
    box.replaceChildren(...out);
  })();
  return box;
}
