// ScrapCasion Studio, Section 6 Phase 1: ACCOUNT-FIRST redemption of a gift code (#/gift) and of a Gathering / company
// registration code (#/join). The steps, for both:
//   1. the entry (landing "Redeem Your Gift" / "Enter a registration code", the home page, DayCasion.com's link);
//   2. an account: "Create a free account" or "Sign in" (signed in already: "Signed in as <email> · Use a different
//      account");
//   3. the email confirmed (the existing 6-digit code); the page moves on BY ITSELF once the email is confirmed, here,
//      after a refresh, or in another tab / browser (checked every few seconds and when the tab comes back);
//   4. the code, checked by the SIGNED-IN account (dc_gathering_code_preview): nothing is consumed;
//   5. the confirmation screen: the account email (prominent, "Not you? Switch account"), what the code gives (gift: one
//      hardcover, up to 50 pages, printing and standard shipping included, 45 days to make AND order it with the date it
//      would end if redeemed now; Gathering / company: name, dates and deadline, pages, what's sponsored vs paid), the
//      computer requirement, that it is permanently tied to this account, and the explicit confirm button;
//   6. only the confirm consumes (dc_gathering_join_confirm with the preview's one-time token); the Studio then opens on
//      the gift / Gathering.
// The intent (which flow, the code) survives sign-up, verification, refreshes, closed tabs and signing in in another
// tab: sessionStorage, plus localStorage for 24 hours. It is cleared after a confirmation and on Cancel (and by Sign
// out). Only the flow and the code are stored: the code is a bearer secret, so it is never sent anywhere but the
// DayCasion API (the page sends no referrer, loads nothing from other sites).
// Owner decision O4 (1 Dec 2026): the code NEVER stays in the browser's history. An entry link #/gift/<code> or
// #/join/<code> is still accepted, but the router (app.js) moves the code into the intent and rewrites that same
// history entry to #/gift or #/join at once (history.replaceState); every later address of the flow is #/gift[/...] or
// #/join[/...] without the code, and resuming always reads the stored intent, never the address.
import { h, btn, toast } from './ui.js?v=164c9164fd';
import { loadSession, rpc, ApiError } from './api.js?v=164c9164fd';
import { centered, logo, signOutNow, registerView, signInView, route, isPhone, recordTerms, termsCheck, TERMS_NEEDED, needsTerms, GIFT_INVALID, GIFT_REVOKED, openWorkspace, routeNow } from './app.js?v=164c9164fd';
import { attendanceChoice, ATTEND_NEEDED, isGift, giftMessage, zoneName, dayText, occasionText, FORMAT_LABEL } from './formats.js?v=164c9164fd';

// ---- the intent --------------------------------------------------------------------------------------------------
const KEY = 'dc-studio-intent', TTL = 24 * 3600 * 1000;
const FLOWS = ['gift', 'join'];
const clean = (c) => String(c || '').toUpperCase().replace(/[^0-9A-Z-]/g, '').slice(0, 20);
const valid = (x) => x && x.v === 1 && FLOWS.includes(x.flow) && typeof x.code === 'string' && x.code.length <= 20 && Number(x.at) > 0;
export const intent = {
  get() {
    for (const [st, ttl] of [[sessionStorage, Infinity], [localStorage, TTL]]) {
      try { const x = JSON.parse(st.getItem(KEY) || 'null'); if (valid(x) && Date.now() - x.at < ttl) return x; } catch (e) { /* storage off */ }
    }
    return null;
  },
  set(flow, code) {
    const x = { v: 1, flow, code: clean(code), at: Date.now() };
    for (const st of [sessionStorage, localStorage]) { try { st.setItem(KEY, JSON.stringify(x)); } catch (e) { /* private mode */ } }
    return x;
  },
  clear() { for (const st of [sessionStorage, localStorage]) { try { st.removeItem(KEY); } catch (e) { /* off */ } } },
};
/** The address of the flow's steps: #/gift or #/join, never with the code (O4: the code lives in the intent only). */
export const flowHash = (flow) => `#/${flow}`;
const setHash = (hash) => { if (location.hash !== hash) history.replaceState(null, '', location.pathname + location.search + hash); };
const T = (flow) => (flow === 'gift' ? 'Redeem Your Gift' : 'Enter a registration code');

// ---- shared parts ------------------------------------------------------------------------------------------------
/** Switch account (before confirming): signed out, the intent kept; the account step comes back. */
async function switchAccount() { await signOutNow({ keepIntent: true, quiet: true }); }
const accountBar = (email) => h('p', { class: 'sc-acct-bar', dataset: { testid: 'onboard-signed-in' } }, 'Signed in as ', h('strong', { dataset: { testid: 'onboard-email' } }, email), ' · ',
  h('a', { href: '#', dataset: { testid: 'onboard-switch' }, onclick: (e) => { e.preventDefault(); switchAccount(); } }, 'Use a different account'));
function cancel() { intent.clear(); stopWatch(); location.hash = '#/'; }
const cancelLink = () => h('p', { class: 'sc-small' }, h('a', { href: '#/', dataset: { testid: 'onboard-cancel' }, onclick: (e) => { e.preventDefault(); cancel(); } }, 'Cancel'));
const steps = (flow, at) => h('ol', { class: 'sc-steps', dataset: { testid: 'onboard-steps' } }, ...[
  'Create a free DayCasion account or sign in', 'Confirm your email address', flow === 'gift' ? 'Enter your gift code' : 'Enter your registration code',
  flow === 'gift' ? 'Check your gift and confirm' : 'Check the details and confirm'].map((s, i) => h('li', { class: i === at ? 'on' : i < at ? 'done' : '' }, s)));

// a watcher (the email confirmed elsewhere, a sign-in in another tab): one at a time, stopped by the next view
let watch = null;
function stopWatch() { if (watch) { clearInterval(watch.t); window.removeEventListener('storage', watch.s); window.removeEventListener('focus', watch.f); document.removeEventListener('visibilitychange', watch.f); watch = null; } }
function startWatch(check, ms) {
  stopWatch();
  const seq = routeNow(), f = () => { if (routeNow() !== seq) return stopWatch(); check(); };
  watch = { t: setInterval(f, ms), s: (e) => { if (!e.key || e.key === 'dc-books-session' || e.key === 'dc-studio-verified' || e.key === KEY) f(); }, f };
  window.addEventListener('storage', watch.s); window.addEventListener('focus', f); document.addEventListener('visibilitychange', f);
}

// ---- the route ---------------------------------------------------------------------------------------------------
let justSignedUp = false; // a new account: the first email code is sent by itself (once; never again on a refresh)
export function signedUp() { justSignedUp = true; }
/** #/gift[/<code>|/register|/signin] and #/join[/...]: the step this account is at. */
export async function onboardRoute(flow, arg = '') {
  stopWatch();
  const sub = ['register', 'signin'].includes(arg) ? arg : null;
  let it = intent.get();
  if (!sub && arg) { it = intent.set(flow, arg); setHash(flowHash(flow)); } // (app.js already did this for an entry link)
  else if (!it || it.flow !== flow) it = intent.set(flow, '');
  if (!loadSession()) {
    if (sub === 'register') return registerView({ flow });
    if (sub === 'signin') return signInView('', { flow });
    return accountStepView(flow);
  }
  if (sub) setHash(flowHash(flow));
  const seq = routeNow();
  let st;
  try { st = await rpc('dc_account_email_status'); } catch (e) { if (e.message !== 'signed-out' && seq === routeNow()) codeStepView(flow, '', { error: e.message }); return; }
  if (seq !== routeNow()) return;
  if (!st.verified) return verifyStepView(flow, st.email);
  if (it.code) return previewNow(flow, it.code, st.email);
  return codeStepView(flow, st.email);
}

// ---- step 2: an account ------------------------------------------------------------------------------------------
function accountStepView(flow) {
  // a sign-in in another tab of this browser (kept signed in): carry on here too
  startWatch(() => { if (loadSession()) route(); }, 4000);
  centered(h('section', { class: 'sc-card sc-signin', dataset: { testid: 'onboard-account' } }, logo(), h('h1', {}, T(flow)),
    h('p', { dataset: { testid: 'onboard-account-intro' } }, flow === 'gift'
      ? 'To redeem your ScrapCasion gift, first create a free DayCasion account or sign in. Your gift will belong to that account.'
      : 'To use your registration code, first create a free DayCasion account or sign in. Your scrapbook will belong to that account.'),
    steps(flow, 0),
    btn('Create a free account', () => { location.hash = `#/${flow}/register`; }, { kind: 'primary wide', testid: 'join-register' }),
    btn('Sign in', () => { location.hash = `#/${flow}/signin`; }, { kind: 'wide', testid: 'join-signin' }),
    h('p', { class: 'sc-small sc-muted' }, 'No app download or subscription needed. Nothing is redeemed until you confirm, after checking the details.'),
    cancelLink()));
}

// ---- step 3: the email -------------------------------------------------------------------------------------------
async function verifyStepView(flow, email) {
  const seq = routeNow();
  const { verifyEmailBox } = await import('./gorder.js?v=164c9164fd');
  if (seq !== routeNow()) return;
  const advance = () => { stopWatch(); route(); };
  const box = verifyEmailBox(advance, { intro: `We’ll email a 6-digit code to ${email}. Already have a code from us? Enter it below.` });
  centered(h('section', { class: 'sc-card sc-signin', dataset: { testid: 'join-verify' } }, logo(), accountBar(email), h('h1', {}, 'Confirm your email'),
    h('p', { class: 'sc-muted' }, flow === 'gift' ? 'Before you enter your gift code, please confirm your email address.' : 'Before you enter your registration code, please confirm your email address.'),
    steps(flow, 1), box, cancelLink()));
  // confirmed in another tab or browser (or this page was refreshed after the code was entered elsewhere): move on
  startWatch(async () => {
    try { const s = await rpc('dc_account_email_status'); if (s.verified && seq === routeNow()) advance(); } catch (e) { /* signed out: the sign-out view follows */ }
  }, 4000);
  if (justSignedUp) { justSignedUp = false; box.querySelector('[data-testid=verify-send]')?.click(); } // a new account: the code goes out by itself
}

// ---- step 4: the code --------------------------------------------------------------------------------------------
function codeStepView(flow, email, { error = '', code = '' } = {}) {
  stopWatch();
  const input = h('input', { id: 'gcode', type: 'text', autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, maxlength: 20, required: true,
    autofocus: true, placeholder: flow === 'gift' ? 'GIFT-XXXX-XXXX' : 'XXXXX-XXXXX', value: code || intent.get()?.code || '', dataset: { testid: 'join-code' } });
  const err = h('p', { class: 'sc-error', role: 'alert', dataset: { testid: 'join-error' } }, error);
  const go = btn('Continue', null, { kind: 'primary wide', testid: 'join-continue' }); go.type = 'submit';
  setHash(flowHash(flow));
  centered(h('form', { class: 'sc-card sc-signin', dataset: { testid: 'onboard-code' }, onsubmit: async (e) => {
    e.preventDefault(); err.textContent = '';
    if (!clean(input.value)) { err.textContent = flow === 'gift' ? 'Please enter your gift code.' : 'Please enter your registration code.'; return; }
    go.disabled = true;
    try { intent.set(flow, input.value); await previewNow(flow, input.value, email, { from: 'form' }); } finally { go.disabled = false; }
  } }, logo(), email ? accountBar(email) : null, h('h1', {}, T(flow)),
  flow === 'gift' ? h('p', { class: 'sc-muted', dataset: { testid: 'gift-intro' } }, 'Enter your unique gift code. Gift codes look like GIFT-7K2M-9QXP.')
    : h('p', { class: 'sc-muted', dataset: { testid: 'join-intro' } }, 'Enter the registration code from your Gathering host or your company. Codes have 10 letters and numbers, like K7Q2M-9XWPD.'),
  steps(flow, 2), h('label', { for: 'gcode' }, flow === 'gift' ? 'Gift code' : 'Registration code'), input, err, go,
  h('p', { class: 'sc-small sc-muted' }, 'Nothing is redeemed yet: you’ll check the details and confirm on the next screen.'), cancelLink()));
}
/** The Studio's words for a refusal (the server's own, except an unknown gift code and a revoked one). */
function refusal(flow, r) {
  if (r.redeemed_by_other) return 'This gift code has already been redeemed with another DayCasion account. Each gift code can be used once. If you redeemed it yourself, choose “Use a different account” above and sign in with that account.';
  if (r.reason === 'gift_revoked') return GIFT_REVOKED;
  if (flow === 'gift' && (!r.error || /Gathering code isn.t valid/.test(r.error))) return GIFT_INVALID;
  if (!r.error || /Gathering code isn.t valid/.test(r.error)) return 'That registration code isn’t valid. Please check it with your host or company and try again.';
  return r.error;
}
async function previewNow(flow, code, email, { from = 'route', notice = '' } = {}) {
  const seq = routeNow();
  let r;
  try { r = await rpc('dc_gathering_code_preview', { p_code: code }); }
  catch (e) { if (e.message !== 'signed-out' && seq === routeNow()) codeStepView(flow, email, { error: e.message, code }); return; }
  if (seq !== routeNow()) return;
  if (r?.needs_email_verification) { route(); return; }
  if (r?.status === 'already_member') {
    intent.clear();
    toast(isGift(r) ? 'You’ve already redeemed this gift with this account. Here it is.' : `You’re already part of ${r.name}.`);
    openWorkspace(r.gathering_id); return;
  }
  if (r?.status === 'ready') { setHash(flowHash(flow)); confirmView(flow, code, r, notice); return; }
  intent.set(flow, ''); // a refused code isn't kept (nothing to resume); it stays in the field to correct
  codeStepView(flow, r?.account_email || email, { error: refusal(flow, r || {}), code });
}

// ---- step 5: the confirmation ------------------------------------------------------------------------------------
const money = (c) => `$${(Number(c) / 100).toFixed(2)}`;
const lastDayText = (r) => `${dayText(r.last_day)} (${zoneName(r.time_zone, new Date(Date.parse(r.access_ends_at) - 1000))})`;
const li = (testid, ...kids) => h('li', { dataset: { testid } }, ...kids);
function details(r) {
  const gift = isGift(r), gifting = r.kind === 'gifting', corp = r.event_type === 'corporate' && !gift, f = r.funding || {};
  const copies = `Extra copies are ${money(f.book_cents)} each plus ${money(f.shipping_cents)} shipping, paid by card.`;
  const computer = li('confirm-computer', h('strong', {}, 'You’ll need a computer: '), 'making your scrapbook needs a desktop or laptop (with a mouse or trackpad and a browser window at least 1024 pixels wide). On a phone you can add photos.');
  if (gift) return [h('p', { class: 'sc-gift-msg', dataset: { testid: 'gift-message' } }, giftMessage(r)),
    h('ul', { class: 'sc-confirm-list', dataset: { testid: 'confirm-details' } },
      li('confirm-includes', h('strong', {}, 'Your gift includes: '), `one personalized hardcover scrapbook with up to ${r.max_editable_pages} pages after the cover, with printing and standard shipping included (to an address in the contiguous United States or Washington, DC).`),
      li('confirm-deadline', h('strong', {}, `${r.access_days} days to make and order it: `), `if you redeem your gift now, you can make your scrapbook and order your book until the end of ${lastDayText(r)}. A gift that isn’t ordered by then expires: it can’t be redeemed again or replaced.`),
      computer,
      li('confirm-permanent', h('strong', {}, 'Tied to this account: '), 'once you confirm, this gift belongs permanently to the account above. It can’t be moved to another account.'))];
  const out = [];
  if (gifting) {
    out.push(li('confirm-program', h('strong', {}, 'Corporate Gifting: '), `${occasionText(r)} gift from ${r.company_name || 'your company'}.`));
    out.push(li('confirm-funding', h('strong', {}, 'Your book: '), `your company’s gift covers your printed hardcover: there’s nothing to pay for it. ${copies}`));
    out.push(li('confirm-deadline', h('strong', {}, `${r.access_days} days to make and order it: `), `if you redeem it now, you can make your scrapbook and order your book until the end of ${lastDayText(r)}. A gift that isn’t ordered by then expires: it can’t be redeemed again or replaced.`));
  } else {
    out.push(li('confirm-event', h('strong', {}, 'Event date: '), `${dayText(r.event_date)}${r.format && FORMAT_LABEL[r.format] ? ` · ${FORMAT_LABEL[r.format]}` : ''}${r.host_name ? ` · Host: ${r.host_name}` : ''}`));
    if (corp) out.push(li('confirm-company', h('strong', {}, 'Company: '), r.company_name || 'not set yet'));
    out.push(li('confirm-deadline', h('strong', {}, 'Deadline: '), `you can make your scrapbook and order your book until the end of ${lastDayText(r)}, ${r.access_days} days after the event.`,
      r.subscriber_keeps_access ? ' With your DayCasion subscription you can keep your scrapbook after that.' : ''));
    out.push(li('confirm-funding', h('strong', {}, 'Your book: '), corp
      ? (f.sponsorship_active ? `your company sponsors your printed hardcover: there’s nothing to pay for it. ${copies}`
        : `if your company sponsors your printed hardcover, there’s nothing to pay for it (your company is still arranging this). ${copies}`)
      : `books for this Gathering are paid by card: ${money(f.book_cents)} per copy plus ${money(f.shipping_cents)} shipping.`));
  }
  out.push(li('confirm-pages', h('strong', {}, 'Pages: '), r.pages_text, r.dedication_page ? ' Your company’s dedication page is added at the start automatically.' : ''));
  out.push(computer);
  out.push(li('confirm-permanent', h('strong', {}, 'Your account: '), gifting
    ? 'confirming redeems one of your company’s gifts for the account above. It can’t be moved to another account.'
    : 'you join this Gathering with the account above. Your scrapbook is private to that account.'));
  return [h('ul', { class: 'sc-confirm-list', dataset: { testid: 'confirm-details' } }, ...out)];
}
function confirmView(flow, code, r, notice = '') {
  stopWatch();
  const gift = isGift(r), hybrid = r.kind === 'event' && r.format === 'hybrid';
  const attend = hybrid ? attendanceChoice('confirm') : null;
  const [terms, termsLabel] = r.needs_terms ? termsCheck('cterms', 'confirm-terms') : [null, null];
  const err = h('p', { class: 'sc-error', role: 'alert', dataset: { testid: 'confirm-error' } }, notice);
  const go = btn(gift ? 'Confirm and redeem my gift' : r.kind === 'gifting' ? 'Confirm and redeem' : 'Confirm and join', null, { kind: 'primary wide', testid: 'confirm-submit' }); go.type = 'submit';
  centered(h('form', { class: 'sc-card sc-signin sc-confirm', dataset: { testid: 'onboard-confirm' }, onsubmit: async (e) => {
    e.preventDefault(); err.textContent = '';
    if (attend && !attend.value()) { err.textContent = ATTEND_NEEDED; return; }
    if (terms && !terms.checked) { err.textContent = TERMS_NEEDED; return; }
    go.disabled = true;
    try {
      if (terms) await recordTerms('studio_join');
      let res = await rpc('dc_gathering_join_confirm', { p_code: code, p_token: r.confirmation_token, p_attendance: attend ? attend.value() : null });
      if (res?.needs_confirmation) {
        // the token was replaced (this code was opened in another tab) or ran out: check again; when the account, the
        // program and its deadline are exactly what this screen shows, the click stands (one retry), otherwise ask again
        const again = await rpc('dc_gathering_code_preview', { p_code: code });
        if (again?.status === 'ready' && again.account_email === r.account_email && again.name === r.name && again.kind === r.kind
            && again.access_ends_at === r.access_ends_at && !!again.needs_terms === !!r.needs_terms) {
          res = await rpc('dc_gathering_join_confirm', { p_code: code, p_token: again.confirmation_token, p_attendance: attend ? attend.value() : null });
        }
      }
      if (res?.ok) {
        intent.clear();
        toast(isGift(res) || gift ? (res.already_member ? 'You’ve already redeemed this gift.' : 'Your ScrapCasion gift is redeemed.')
          : res.already_member ? `You’re already part of ${res.name}.` : res.kind === 'gifting' ? 'Your gift is redeemed.' : `You’ve joined ${res.name}.`);
        openWorkspace(res.gathering_id); return;
      }
      if (res?.needs_email_verification) { route(); return; }
      if (needsTerms(res)) { confirmView(flow, code, { ...r, needs_terms: true }, TERMS_NEEDED); return; }
      if (res?.needs_confirmation) { await previewNow(flow, code, r.account_email, { notice: 'Please check the details again, then confirm.' }); return; }
      err.textContent = flow === 'gift' || gift ? refusal('gift', res || {}) : refusal(flow, res || {});
    } catch (x) { if (x.message !== 'signed-out') err.textContent = x instanceof ApiError || x.message ? x.message : String(x); }
    finally { go.disabled = false; }
  } }, logo(), h('h1', {}, gift ? 'Confirm your gift' : r.kind === 'gifting' ? `Confirm your gift from ${r.company_name || 'your company'}` : `Confirm: ${r.name}`),
  steps(flow, 3),
  h('p', { class: 'sc-small sc-muted', dataset: { testid: 'confirm-code' } }, `${gift ? 'Gift code' : 'Registration code'}: `, h('strong', {}, clean(code))),
  h('div', { class: 'sc-confirm-acct', dataset: { testid: 'confirm-account' } },
    h('p', { class: 'sc-small sc-muted' }, gift ? 'Your gift will be added to this DayCasion account:' : 'You’ll use this DayCasion account:'),
    h('p', { class: 'sc-confirm-email', dataset: { testid: 'confirm-email' } }, r.account_email),
    h('p', { class: 'sc-small' }, 'Not you? ', h('a', { href: '#', dataset: { testid: 'confirm-switch' }, onclick: (e) => { e.preventDefault(); switchAccount(); } }, 'Switch account'))),
  ...details(r), attend ? attend.el : null, termsLabel, err, go,
  h('p', { class: 'sc-small sc-muted' }, h('a', { href: '#', dataset: { testid: 'confirm-back' }, onclick: (e) => { e.preventDefault(); intent.set(flow, ''); codeStepView(flow, r.account_email); } }, 'Use a different code'),
    ' · ', h('a', { href: '#/', dataset: { testid: 'onboard-cancel' }, onclick: (e) => { e.preventDefault(); cancel(); } }, 'Cancel')),
  isPhone() ? h('p', { class: 'sc-small sc-muted', dataset: { testid: 'confirm-phone' } }, 'You can confirm on this phone. To make your scrapbook, on a computer go to DayCasion.com and choose ScrapCasion Studio.') : null));
}
