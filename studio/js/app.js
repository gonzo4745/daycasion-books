// ScrapCasion Studio (books.daycasion.com/studio/): sign in with the DayCasion account, your scrapbooks, a new one
// (blank or from a template), the editor and the preview. The editor needs a computer (a mouse or trackpad and a
// window at least 1024 px wide): elsewhere an editor link explains that (and opens by itself once the window is wide
// enough); phones and tablets keep the list, previews and joining a Gathering.
// Routes: #/ (scrapbooks) · #/p/<id> (editor) · #/p/<id>/preview (preview) · #/join[/<code>] (Join a Gathering) ·
// #/forgot (password reset email); a reset link opens the Studio with its one-time session (#...type=recovery).
// #/register (signed out): a new DayCasion account WITHOUT a code ("New to DayCasion? Create an account" next to Sign in):
// the same sign-up (18+, Terms; Supabase Auth's 18+ hook and the Terms trigger decide), then the email code, then the
// home page: "coming soon" with the gift / registration code entries (standalone on and eligible: the standalone Studio).
// Nothing opens beyond what dc_scrap_home and the join/code RPCs allow (the server stays the source of truth).
// Round 8: #/gift[/<code>] (Redeem a gift): a ScrapCasion gift code (GIFT-XXXX-XXXX) through the same code check and join
// (sign-in or a new account with the 18+ and Terms confirmations, email verification); the server's `gift: true` turns
// every Gathering / company wording into the gift's (nothing else opens while ScrapCasion and Gatherings are closed).
// ScrapCasion Gatherings: attendees join with an event code, with a new or existing DayCasion account, and make their
// Gathering scrapbook here on the web (no app needed). The scrapbook's event association decides its workflow:
// Gathering scrapbooks are approved and ordered here in the Studio (gorder.js); every other scrapbook keeps the app's
// approval and ordering.
import { h, btn, icon, toast, dialog, confirmDialog, htmlNode, uuid, money, fmtDate } from './ui.js?v=1bbc0b0a2e';
import { loadSession, signIn, signOut, onSignOut, rpc, currentEmail, signed, signUp, passwordProblem, requestReset, recoverySession,
  updatePassword, publicRpc, ApiError, TERMS_STATEMENT } from './api.js?v=1bbc0b0a2e';
import { Doc } from './doc.js?v=1bbc0b0a2e';
import { renderPage, baseCss } from './scrap/scene.js?v=1bbc0b0a2e';
import { pageBox } from './scrap/catalog.js?v=1bbc0b0a2e';
import { viewPath } from './assets.js?v=1bbc0b0a2e';
import { accountView, gatheringStatus, endedGatherings, lapsedRetained } from './account.js?v=1bbc0b0a2e'; // Account page; Gathering status/explanations
// Round 4: event formats (hybrid attendance, the meeting link), Corporate Gifting, the dedication page; standalone
import { formatIntro, attendanceChoice, formatBlock, headLine, isGifting, ATTEND_NEEDED, giftWindowText, dedicationMissing, DEDICATION_MISSING, isGift } from './formats.js?v=1bbc0b0a2e';
import { standaloneHomeNote, standaloneOn, windowNote, standaloneWindow } from './standalone.js?v=1bbc0b0a2e';

export const ASSET = (p) => `assets/${p}`;
/** Assets for pages drawn on screen (canvas, thumbnails): large raster files come as screen copies (assets.js viewPath). */
export const VIEW_ASSET = (p) => ASSET(viewPath(p));
const $app = document.getElementById('app');
let home = null, templates = null;
export const state = { home: null };

document.documentElement.classList.remove('dc-guard');
if (window.top !== window.self) throw new Error('framed'); // never inside a frame
const fontCss = document.createElement('style'); fontCss.textContent = baseCss(ASSET); document.head.append(fontCss);

export const MIN_WIDTH = 1024;
const finePointer = () => window.matchMedia('(pointer: fine)').matches;
export function isDesktop() {
  return finePointer() && window.innerWidth >= MIN_WIDTH; // a mouse or trackpad and a wide window (phones and tablets held in the hand don't qualify)
}
/** A PHONE: the Studio is only the Add photos screen there (plus signing in, joining a Gathering, a password reset
 *  and the payment return). Phone = a phone browser's user agent (iPhone, iPod, Android "Mobile", Windows Phone,
 *  Chromium's own mobile hint), OR a touch-first device (primary pointer coarse, no fine pointer such as a mouse or
 *  trackpad attached) whose screen's SHORTER side is under 600 px (every phone, in either orientation; tablets start
 *  at 744). Tablets (iPad, Android tablets) are not phones: they keep the list, previews and joining, and a tablet in
 *  landscape >= 1024 px with a mouse or trackpad gets the desktop Studio (isDesktop). Decided per screen, not per
 *  window, so turning the phone or resizing never switches mode; a narrow window on a computer is never a phone. */
const PHONE_UA = /iPhone|iPod|Android.+Mobile|Windows Phone|IEMobile|BlackBerry|BB10|Opera Mini|Mobile.+Firefox|\bMobi\b/i;
export function isPhone() {
  if (PHONE_UA.test(navigator.userAgent || '') || navigator.userAgentData?.mobile === true) return true;
  const mm = (q) => window.matchMedia(q).matches;
  const touchFirst = mm('(pointer: coarse)') && !mm('(any-pointer: fine)');
  const short = Math.min(window.screen?.width || window.innerWidth, window.screen?.height || window.innerHeight);
  return touchFirst && short < 600;
}
const DEVICE = () => (isPhone() ? 'this phone' : 'this computer');
// one resize watcher at a time (a narrow window waiting to be wide enough); any new view replaces it
let widthWatch = null;
function watchWidth(fn) { stopWidthWatch(); widthWatch = fn; window.addEventListener('resize', fn); }
function stopWidthWatch() { if (widthWatch) window.removeEventListener('resize', widthWatch); widthWatch = null; }
/** An editor link where the editor can't run: why, and what this device can do. A computer whose window is too narrow
 *  is told the width it needs (and its width now); the editor opens by itself once the window is wide enough. */
function needsComputerView(projectId) {
  const draw = () => {
    if (isDesktop()) { stopWidthWatch(); route(); return; }
    const desk = finePointer();
    $app.replaceChildren(shell(h('section', { class: 'sc-card sc-narrow', dataset: { testid: desk ? 'needs-wider' : 'needs-computer' } }, icon('lock', 28),
      h('h1', {}, desk ? 'Make this window wider to open the editor' : 'The editor needs a computer'),
      h('p', {}, `The ScrapCasion editor needs a computer with a mouse or trackpad and a browser window at least ${MIN_WIDTH} pixels wide.`),
      desk ? h('p', { dataset: { testid: 'window-width' } }, `This window is ${window.innerWidth} pixels wide. Make it wider (or zoom the page out with Ctrl or ⌘ and the minus key) and the editor opens by itself.`)
        : h('p', {}, 'On this phone or tablet you can see your scrapbooks and their previews, join a Gathering and order a Gathering book.'),
      h('div', { class: 'sc-row wrap' }, btn('Back to my scrapbooks', () => { stopWidthWatch(); location.hash = '#/'; }, { kind: desk ? '' : 'primary' }),
        projectId ? btn('See the preview', () => { stopWidthWatch(); location.hash = `#/p/${projectId}/preview`; }) : null))));
  };
  watchWidth(draw); draw();
}
export async function loadTemplates() { templates ||= fetch(ASSET('templates.json')).then((r) => r.json()); return templates; }

export function shell(...main) {
  const phone = isPhone(); // phones: no navigation, only Sign out (the Studio is the Add photos screen there)
  return h('div', { class: `sc-shell${phone ? ' sc-phone' : ''}` },
    h('header', { class: 'sc-top' }, h(phone ? 'span' : 'a', { class: 'sc-brand', href: phone ? null : '#/' }, h('img', { src: '../images/mark.png', alt: '', width: 28, height: 28 }),
      h('span', {}, 'ScrapCasion ', h('em', {}, 'Studio'))),
      h('div', { class: 'sc-top-right' }, h('span', { class: 'sc-muted sc-top-email' }, currentEmail()),
        phone ? null : h('a', { class: 'sc-btn ghost', href: '#/account', dataset: { testid: 'account-link' } }, 'Account'), btn('Sign out', () => signOutNow(), { kind: 'ghost', testid: 'signout' }))),
    h('main', { class: 'sc-main' }, ...main));
}

/** Signing out (shared and borrowed computers): an open scrapbook is saved first; unsaved changes still kept on this
 *  computer are mentioned before they are removed with the rest of this account's details (address, pending join). */
export async function signOutNow() {
  if (window.__scDoc && window.__scDoc.isDirty()) await window.__scDoc.flush().catch(() => false);
  const left = Doc.journals();
  if (left.length && !(await confirmDialog('Sign out without saving?', `${left.length === 1 ? 'A scrapbook has' : `${left.length} scrapbooks have`} changes that haven’t reached DayCasion yet. They are kept only on this computer and will be removed when you sign out. To keep them, stay signed in, open the scrapbook and wait for “All changes saved”.`,
    'Sign out and remove them', { danger: true }))) return;
  for (const id of left) Doc.dropJournal(id);
  if (window.__scDoc) { window.__scDoc.stopped = true; window.__scDoc.dispose(); }
  window.__scLeave = null;
  pendingJoin = null; state.home = home = null;
  signOut('You’ve signed out.');
}
const LEGAL = 'https://legal.daycasion.com/';
const STUDIO_URL = () => location.origin + location.pathname;
let pendingJoin = null; // { code, info }: a checked Gathering code waiting for sign-in or a new account
const fmtDay = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }) : '');
/** The last day of a Gathering's access (the day before access_ends_at, in the event's time zone). */
export const lastDay = (g) => new Date(Date.parse(g.access_ends_at) - 1000).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric', timeZone: g.time_zone });
const field = (id, label, attrs = {}) => [h('label', { for: id }, label), h('input', { id, ...attrs })];
function centered(...kids) { $app.replaceChildren(h('div', { class: 'sc-center sc-signin-wrap' }, ...kids)); }
const logo = () => h('img', { src: '../images/mark.png', alt: '', width: 48, height: 48 });

// ---- Terms for an EXISTING account joining a Gathering (account audit B): the same required acceptance (checkbox, the
// same links and the same version as sign-up, api.js TERMS_STATEMENT), recorded by the server. Database names in one
// place each (the database agent's recording RPC and dc_gathering_join's refusal code):
export const TERMS_RPC = 'dc_account_terms_accept';
const termsArgs = (source) => ({ p_terms_version: TERMS_STATEMENT, p_source: source });
const TERMS_REFUSAL = 'terms_required';
const needsTerms = (r) => !!r && (r.error_code === TERMS_REFUSAL || r.code === TERMS_REFUSAL || r.needs_terms === true || r.needs_terms_acceptance === true);
/** Records the acceptance. A database without the RPC yet (PostgREST can't find it): the join itself still decides. */
async function recordTerms(source) {
  try { await rpc(TERMS_RPC, termsArgs(source)); }
  catch (e) { if (!(e instanceof ApiError && (e.data?.code === 'PGRST202' || e.status === 404))) throw e; }
}
const legalLink = (file, text) => h('a', { href: LEGAL + file, target: '_blank', rel: 'noopener noreferrer' }, text);
/** The Terms checkbox (unticked; required), as on sign-up. */
function termsCheck(id, testid) {
  const box = h('input', { type: 'checkbox', id, dataset: { testid } });
  return [box, h('label', { class: 'sc-check' }, box, ' I agree to the DayCasion ', legalLink('terms.html', 'Terms of Use'), ' and ', legalLink('privacy.html', 'Privacy Policy'), '.')];
}
const TERMS_NEEDED = 'Please accept the Terms of Use and Privacy Policy to join.';
/** Round 8: the code being redeemed is a ScrapCasion gift (the server's code check says gift: true). */
const giftJoin = () => isGift(pendingJoin?.info);
/** The "Have a gift code?" card / link (signed out, coming soon, the phone screen): opens #/gift. */
export const giftCard = () => h('section', { class: 'sc-card sc-signin sc-join-card sc-gift-card', dataset: { testid: 'gift-card' } }, h('h2', {}, 'Have a gift code?'),
  h('p', { class: 'sc-muted' }, 'Received a ScrapCasion gift? Redeem your unique gift code to create your own personalized hardcover scrapbook. No app download or subscription required.'),
  btn('Redeem Your Gift', () => { location.hash = '#/gift'; }, { kind: 'wide', testid: 'gift-start' }));
/** Signed in, but the server needs this account's Terms acceptance before joining (an existing account). */
function termsView() {
  const [box, label] = termsCheck('jterms', 'join-terms');
  const err = h('p', { class: 'sc-error', role: 'alert', dataset: { testid: 'join-terms-error' } });
  const go = btn(giftJoin() ? 'Accept and redeem' : 'Accept and join', null, { kind: 'primary wide', testid: 'join-terms-submit' }); go.type = 'submit';
  centered(h('form', { class: 'sc-card sc-signin', dataset: { testid: 'join-terms-card' }, onsubmit: async (e) => {
    e.preventDefault(); err.textContent = '';
    if (!box.checked) { err.textContent = TERMS_NEEDED; return; }
    go.disabled = true;
    try { await recordTerms('studio_join'); await joinNow({ termsDone: true }); }
    catch (x) { if (x.message !== 'signed-out') err.textContent = x.message; } finally { go.disabled = false; }
  } }, logo(), h('h1', {}, pendingJoin?.info?.name || 'Join a Gathering'),
  h('p', {}, giftJoin() ? 'To redeem your gift, please accept the DayCasion Terms of Use and Privacy Policy.' : 'To join, please accept the DayCasion Terms of Use and Privacy Policy.'), label, err, go,
  h('p', { class: 'sc-small' }, h('a', { href: '#/', onclick: () => { pendingJoin = null; } }, 'Cancel'))));
}

/** Signed out: Sign in (existing customers) and Join a Gathering (event code first). Signing in to JOIN asks for the
 *  Terms acceptance (required; recorded once signed in, before joining). */
function signInView(message, { joining = null } = {}) {
  const email = h('input', { type: 'email', id: 'email', autocomplete: 'username', required: true, autofocus: true });
  const pass = h('input', { type: 'password', id: 'password', autocomplete: 'current-password', required: true });
  const keep = h('input', { type: 'checkbox', id: 'keep', checked: true });
  const err = h('p', { class: 'sc-error', role: 'alert' }, message || '');
  const go = btn('Sign in', null, { kind: 'primary wide', testid: 'signin' }); go.type = 'submit';
  const [terms, termsLabel] = joining ? termsCheck('sterms', 'signin-terms') : [null, null];
  // a hybrid event: how the attendee will attend (required; dc_gathering_join p_attendance)
  const attend = joining && pendingJoin && hybridJoin() ? attendanceChoice('signin', pendingJoin.attendance) : null;
  const form = h('form', { class: 'sc-card sc-signin', onsubmit: async (e) => {
    e.preventDefault(); err.textContent = '';
    if (attend && !attend.value()) { err.textContent = ATTEND_NEEDED; return; }
    if (attend) pendingJoin.attendance = attend.value();
    if (terms && !terms.checked) { err.textContent = TERMS_NEEDED; return; }
    go.disabled = true;
    const r = await signIn(email.value.trim(), pass.value, keep.checked);
    go.disabled = false;
    if (!r.ok) { err.textContent = r.message; return; }
    if (pendingJoin && terms) {
      try { await recordTerms('studio_join_sign_in'); } catch (x) { if (x.message !== 'signed-out') err.textContent = x.message; return; }
      await joinNow({ termsDone: true });
    } else if (pendingJoin) await joinNow(); else route();
  } },
  // the landing page carries the page's h1 (the headline); the form is its "Sign in" section
  joining ? [logo(), h('h1', {}, 'ScrapCasion Studio')] : h('h2', { class: 'sc-lp-signin-title' }, 'Sign in'),
  joining ? [h('p', { class: 'sc-muted' }, giftJoin() ? 'Sign in with your DayCasion email and password to redeem your gift.' : `Sign in with your DayCasion email and password to join ${joining}.`), formatIntro(pendingJoin?.info)]
    : isPhone() ? h('p', { class: 'sc-muted', dataset: { testid: 'signin-phone' } }, 'Add photos from this phone for your scrapbooks. Sign in with your DayCasion email and password.')
      : h('p', { class: 'sc-muted' }, 'Already have a DayCasion account? Sign in with your DayCasion email and password.'),
  h('label', { for: 'email' }, 'Email'), email, h('label', { for: 'password' }, 'Password'), pass,
  attend ? attend.el : null, termsLabel, h('label', { class: 'sc-check' }, keep, ` Keep me signed in on ${DEVICE()}`), err, go,
  h('p', { class: 'sc-small' }, h('a', { href: '#/forgot', dataset: { testid: 'forgot' } }, 'Forgot your password?')),
  // new customers (no code needed): the Studio sign-up right next to Sign in (joining: the link below the card)
  joining ? null : h('div', { class: 'sc-new-acct', dataset: { testid: 'new-account' } }, h('p', { class: 'sc-new-acct-q' }, 'New to DayCasion?'),
    h('a', { class: 'sc-btn wide', href: '#/register', dataset: { testid: 'create-account' } }, 'Create an account'),
    h('p', { class: 'sc-small sc-muted' }, 'Free to create. No app download or subscription needed.')));
  if (joining) { centered(h('div', { class: 'sc-col' }, form, h('p', { class: 'sc-small sc-muted' }, 'New to DayCasion? ', h('a', { href: '#/join/register', dataset: { testid: 'join-create-account' } }, 'Create your account')))); return; }
  const join = h('section', { class: 'sc-card sc-signin sc-join-card', dataset: { testid: 'join-card' } }, h('h2', {}, 'Have a registration code?'),
    h('p', { class: 'sc-muted' }, 'Invited to a Gathering, or given a registration code by your company? Enter the code to get started. No app needed.'),
    btn('Enter a registration code', () => { location.hash = '#/join'; }, { kind: 'wide', testid: 'join-start' }));
  // computers: Sign in / Create an account on the left, the two code entries on the right; phones: one column
  landingView(h('div', { class: 'sc-landing' }, form, h('div', { class: 'sc-landing-codes' }, giftCard(), join)));
}

// ---- The signed-out landing page (books.daycasion.com/studio/): "ScrapCasion Studio by DayCasion", what the Studio
// makes, sample pages, how to start, and the entries above (Sign in, Create an account, Redeem Your Gift, Enter a
// registration code) next to the headline on computers and right under it on phones. Wording reflects today's access
// (standalone ScrapCasion is off): gift recipients and Gathering guests start with their code; everyone else sees that
// ScrapCasion for everyone is coming soon. Sample pages are self-hosted (CSP img-src 'self'), 600 px and 1200 px WebP.
const DAYCASION = 'https://daycasion.com/';
/** Sample pages (portrait, 4:5). `hero`: one of the overlapping pages beside the headline on computers. Add a page by
 *  adding its two WebP files (studio/img/<id>-600.webp, -1200.webp) and an entry here; both layouts take any number. */
export const LANDING_SAMPLES = [
  { id: 'sample-wedding-just-married', label: 'Wedding', hero: true,
    alt: 'Sample wedding scrapbook page, “Just Married”: two photos of a couple with a vintage car, rings, champagne, a wedding cake and a floral arch' },
  { id: 'sample-travel-wanderlust', label: 'Travel', hero: true,
    alt: 'Sample travel scrapbook page, “Wanderlust: go see the world”: a vineyard and a sunset beach with the Eiffel Tower, a gondola, Santorini and a signpost' },
  { id: 'sample-newborn-welcome', label: 'New baby', hero: true,
    alt: 'Sample new-baby scrapbook page, “Welcome Little One”: a mother holding her newborn with a mobile, a teddy bear, booties and alphabet blocks' },
  { id: 'sample-wedding-happily-ever-after', label: 'Wedding',
    alt: 'Sample wedding scrapbook page, “Happily ever after”: a couple in a gold frame with rings, roses, doves and their names and date' },
];
// loading / sizes / srcset are set before src (attributes go on in this order), so nothing is fetched before it is near
const sampleImg = (s, sizes, cls) => h('img', { loading: 'lazy', decoding: 'async', class: cls, width: 480, height: 600, sizes,
  srcset: `img/${s.id}-600.webp 481w, img/${s.id}-1200.webp 961w`, src: `img/${s.id}-600.webp`, alt: s.alt });
const tick = () => h('span', { class: 'sc-lp-tick', 'aria-hidden': 'true' }, '✓');
function landingView(entries) {
  const hero = LANDING_SAMPLES.filter((s) => s.hero);
  $app.replaceChildren(h('div', { class: 'sc-lp', dataset: { testid: 'landing' } },
    h('header', { class: 'sc-lp-top' },
      h('a', { class: 'sc-lp-logo', href: DAYCASION, 'aria-label': 'DayCasion home' }, h('img', { src: '../images/logo.png', alt: 'DayCasion', width: 160, height: 40 })),
      h('span', { class: 'sc-lp-product' }, 'ScrapCasion ', h('em', {}, 'Studio')),
      h('a', { class: 'sc-lp-toplink', href: DAYCASION }, 'DayCasion.com')),
    h('main', { class: 'sc-lp-main' },
      h('section', { class: 'sc-lp-hero', 'aria-labelledby': 'sc-lp-title' },
        h('div', { class: 'sc-lp-intro' },
          h('p', { class: 'sc-lp-eyebrow' }, 'ScrapCasion Studio by DayCasion'),
          h('h1', { id: 'sc-lp-title' }, h('span', {}, 'Your memories.'), ' ', h('span', {}, 'Your creativity.'), ' ', h('span', { class: 'sc-lp-accent' }, 'Your scrapbook.')),
          h('p', { class: 'sc-lp-lead' }, 'ScrapCasion is your personal digital scrapbooking studio. Bring your favorite photos and memories to life using beautiful backgrounds, stickers, frames, lettering and creative designs.'),
          h('p', { class: 'sc-lp-lead' }, 'Create your scrapbook on your computer and turn your finished creation into a professionally printed hardcover keepsake you’ll treasure for years to come.')),
        entries,
        h('div', { class: 'sc-lp-media' },
          h('ul', { class: 'sc-lp-points' },
            h('li', {}, tick(), 'Your own photos on every page, printed and bound as a hardcover keepsake'),
            h('li', {}, tick(), 'Over 1,300 design elements to make every page your own'),
            h('li', {}, tick(), 'Received a gift or invited to a Gathering? No app download or subscription required')),
          h('div', { class: `sc-lp-fan n${hero.length}`, 'aria-hidden': 'true' }, ...hero.map((s) => sampleImg(s, '(min-width: 1200px) 200px, 0px', 'sc-lp-page'))))),
      h('section', { class: 'sc-lp-gallery', 'aria-labelledby': 'sc-lp-gallery-title' },
        h('h2', { id: 'sc-lp-gallery-title' }, 'Every story deserves its own pages'),
        h('p', { class: 'sc-muted' }, 'Weddings, travels, new arrivals and every celebration in between. These sample pages show what the Studio’s elements can do with your photos.'),
        h('div', { class: 'sc-lp-grid' }, ...LANDING_SAMPLES.map((s) => h('figure', { class: 'sc-lp-shot' },
          sampleImg(s, '(min-width: 1200px) 270px, (min-width: 700px) 30vw, 45vw', ''), h('figcaption', {}, s.label))))),
      h('section', { class: 'sc-lp-how', 'aria-labelledby': 'sc-lp-how-title' },
        h('h2', { id: 'sc-lp-how-title' }, 'How it works'),
        h('ol', { class: 'sc-lp-steps' },
          h('li', {}, h('h3', {}, 'Start with your code'), h('p', {}, 'Redeem your ScrapCasion gift or enter your Gathering registration code, then sign in or create your free DayCasion account.')),
          h('li', {}, h('h3', {}, 'Design your pages'), h('p', {}, 'Add your photos and decorate each page with stickers, frames, backgrounds, textures and lettering. The editor works best on a computer.')),
          h('li', {}, h('h3', {}, 'Hold it in your hands'), h('p', {}, 'Review a preview of every page, then approve and order your printed hardcover.'))),
        h('p', { class: 'sc-lp-soon sc-muted', dataset: { testid: 'landing-soon' } }, 'ScrapCasion for everyone is coming soon. Today, the Studio is open to gift recipients and to guests with a registration code.'))),
    h('footer', { class: 'sc-lp-foot' },
      h('a', { href: DAYCASION, 'aria-label': 'DayCasion home' }, h('img', { src: '../images/logo.png', alt: 'DayCasion', width: 128, height: 32, loading: 'lazy' })),
      h('p', {}, 'ScrapCasion Studio is part of DayCasion, your personal life-story, biography and memory platform.'),
      h('nav', { 'aria-label': 'DayCasion links' }, h('a', { href: DAYCASION }, 'DayCasion.com'), legalLink('terms.html', 'Terms of Use'), legalLink('privacy.html', 'Privacy Policy'),
        legalLink('support.html', 'Support'), h('a', { href: 'mailto:info@daycasion.com' }, 'info@daycasion.com')))));
  window.scrollTo(0, 0);
}
onSignOut((m) => { state.home = home = null; stopWidthWatch(); signInView(m); }); // a pending join survives an expired sign-in (signOutNow clears it)

/** Join a Gathering: the event code first (checked before any account exists), then a new account or sign-in. */
function joinView(prefill = '', { gift = false } = {}) {
  const code = h('input', { id: 'gcode', type: 'text', autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, maxlength: 20, required: true,
    autofocus: true, placeholder: gift ? 'GIFT-XXXX-XXXX' : 'XXXXX-XXXXX', value: prefill, dataset: { testid: 'join-code' } });
  const err = h('p', { class: 'sc-error', role: 'alert' });
  const go = btn('Continue', null, { kind: 'primary wide', testid: 'join-continue' }); go.type = 'submit';
  centered(h('form', { class: 'sc-card sc-signin', onsubmit: async (e) => {
    e.preventDefault(); err.textContent = ''; go.disabled = true;
    try {
      const r = await publicRpc('dc_gathering_code_check', { p_code: code.value });
      // Redeem a gift: an unknown code is a gift code that isn't valid (the server's other refusals are the gift's own)
      if (!r?.ok) { err.textContent = gift && (!r?.error || /Gathering code isn.t valid/.test(r.error)) ? GIFT_INVALID : giftError(r) || 'That Gathering code isn’t valid.'; return; }
      pendingJoin = { code: code.value, info: r, attendance: null };
      if (loadSession()) { if (hybridJoin()) attendanceView(); else await joinNow(); } else gatheringFoundView();
    } catch (x) { err.textContent = x.message; } finally { go.disabled = false; }
  } }, logo(), h('h1', {}, gift ? 'Redeem Your Gift' : 'Join a Gathering'),
  gift ? h('p', { class: 'sc-muted', dataset: { testid: 'gift-intro' } }, 'Enter your unique gift code. Gift codes look like GIFT-7K2M-9QXP.')
    : h('p', { class: 'sc-muted' }, 'Enter the event code your host gave you. Codes have 10 letters and numbers, like K7Q2M-9XWPD.'),
  h('label', { for: 'gcode' }, gift ? 'Gift code' : 'Event code'), code, err, go,
  h('p', { class: 'sc-small' }, h('a', { href: '#/' }, loadSession() ? (isPhone() ? 'Back to adding photos' : 'Back to my scrapbooks') : 'Back to sign in'))));
}
const GIFT_INVALID = 'That gift code isn’t valid. Please check your gift code, or contact info@daycasion.com.';
/** The Studio's own wording for a revoked gift code (the server's text mentions a "gift card"; gifts are printed books). */
const GIFT_REVOKED = 'This gift code is no longer valid. Please check your gift code, or contact info@daycasion.com.';
const giftError = (r) => (r?.reason === 'gift_revoked' ? GIFT_REVOKED : r?.error);
/** A hybrid event's join (the code check's format): the attendee chooses how they'll attend before joining. */
const hybridJoin = () => pendingJoin?.info?.kind !== 'gifting' && pendingJoin?.info?.format === 'hybrid';
/** Signed in and joining a hybrid event: the required in-person / remote choice, then the join. */
function attendanceView() {
  const g = pendingJoin.info, attend = attendanceChoice('join', pendingJoin.attendance);
  const err = h('p', { class: 'sc-error', role: 'alert', dataset: { testid: 'join-attend-error' } });
  const go = btn('Join', null, { kind: 'primary wide', testid: 'join-attend-submit' }); go.type = 'submit';
  centered(h('form', { class: 'sc-card sc-signin', dataset: { testid: 'join-attend-card' }, onsubmit: async (e) => {
    e.preventDefault(); err.textContent = '';
    if (!attend.value()) { err.textContent = ATTEND_NEEDED; return; }
    pendingJoin.attendance = attend.value(); go.disabled = true;
    try { await joinNow(); } finally { go.disabled = false; }
  } }, logo(), h('h1', {}, g.name), h('p', {}, `Event date: ${fmtDay(g.event_date)}`), formatIntro(g), attend.el, err, go,
  h('p', { class: 'sc-small' }, h('a', { href: '#/', onclick: () => { pendingJoin = null; } }, 'Cancel'))));
}
/** The code's program before an account exists: an event (date, format) or a Corporate Gifting program. */
const foundDates = (g) => (isGift(g) ? [] : g.kind === 'gifting'
  ? [h('p', { dataset: { testid: 'found-program' } }, headLine({ kind: 'gifting', format: g })),
    h('p', { class: 'sc-muted', dataset: { testid: 'found-gift-window' } }, `Make your own private book with photos you upload. ${giftWindowText(g)}`)]
  : [h('p', {}, `Event date: ${fmtDay(g.event_date)}`),
    h('p', { class: 'sc-muted' }, `Make your own private scrapbook of this Gathering with photos you upload. You can work on it until the end of ${lastDay(g)}, which is also the last day to order your book.`)]);
function gatheringFoundView() {
  const g = pendingJoin.info;
  centered(h('section', { class: 'sc-card sc-signin', dataset: { testid: 'gathering-found' } }, logo(), h('h1', {}, g.name),
    ...foundDates(g), g.kind === 'gifting' && !isGift(g) ? null : formatIntro(g),
    btn('Create my account', () => registerView(), { kind: 'primary wide', testid: 'join-register' }),
    btn('I already have a DayCasion account', () => signInView('', { joining: g.name }), { kind: 'wide', testid: 'join-signin' }),
    h('p', { class: 'sc-small' }, h('a', { href: '#/', onclick: () => { pendingJoin = null; } }, 'Cancel'))));
}
async function joinNow({ termsDone = false } = {}) {
  const { code, info } = pendingJoin;
  try {
    // a hybrid event: the attendee's choice (onsite | remote) with the join; other events: the join as before
    const r = await rpc('dc_gathering_join', pendingJoin.attendance && hybridJoin() ? { p_code: code, p_attendance: pendingJoin.attendance } : { p_code: code });
    if (needsTerms(r) && !termsDone) { termsView(); return; } // an existing account that hasn't accepted the current Terms
    if (r?.needs_email_verification) {
      const { verifyEmailBox } = await import('./gorder.js?v=1bbc0b0a2e');
      centered(h('div', { class: 'sc-card sc-signin', dataset: { testid: 'join-verify' } }, logo(), h('h1', {}, info?.name || 'Join a Gathering'),
        verifyEmailBox(() => joinNow(), { intro: giftJoin() ? 'To redeem your gift, please confirm your email address first. We’ll email you a 6-digit code.' : 'To join, please confirm your email address first. We’ll email you a 6-digit code.' })));
      return;
    }
    if (!r?.ok) { pendingJoin = null; centered(h('div', { class: 'sc-card sc-signin' }, h('h1', {}, info?.name || 'Join a Gathering'),
      h('p', { class: 'sc-error', role: 'alert', dataset: { testid: 'join-error' } }, giftError(r) || (isGift(info) ? 'This gift couldn’t be redeemed. Please contact info@daycasion.com.' : 'You couldn’t join this Gathering.')), btn('Back', () => { location.hash = '#/'; route(); }, { kind: 'primary' }))); return; }
    pendingJoin = null;
    toast(isGift(r) || isGift(info) ? (r.already_member ? 'You’ve already redeemed this gift.' : 'Your ScrapCasion gift is redeemed.')
      : r.already_member ? `You’re already part of ${r.name}.` : `You’ve joined ${r.name}.`);
    if (location.hash !== '#/') location.hash = '#/'; else route();
  } catch (e) { if (e.message !== 'signed-out') toast(e.message, 'error'); }
}
const NAME_MAX = 20; // the app's display-name limit (dc_validate_sign_up); names already saved aren't touched
/** After a new account WITHOUT a code: its email is confirmed (the same 6-digit code as for joining), then the home
 *  page greets it once (welcomeNext): the code entries and, while standalone is off, "coming soon". */
let welcomeNext = false;
const takeWelcome = () => { const w = welcomeNext; welcomeNext = false; return w; };
function welcomeNow() { welcomeNext = true; if (location.hash !== '#/') location.hash = '#/'; else route(); }
async function newAccountVerifyView() {
  const { verifyEmailBox } = await import('./gorder.js?v=1bbc0b0a2e');
  centered(h('div', { class: 'sc-card sc-signin', dataset: { testid: 'new-verify' } }, logo(), h('h1', {}, 'Confirm your email'),
    h('p', { class: 'sc-muted' }, 'Your DayCasion account is created. One more step: confirm your email address.'),
    verifyEmailBox(() => welcomeNow(), { intro: 'We’ll email you a 6-digit code. A confirmed email is needed to redeem a gift or a registration code.' }),
    h('p', { class: 'sc-small' }, h('a', { href: '#/', dataset: { testid: 'new-verify-later' }, onclick: (e) => { e.preventDefault(); welcomeNow(); } }, 'I’ll do this later'))));
}
/** A new DayCasion account: inside Join a Gathering / Redeem a gift (pendingJoin: then the join), or on its own from
 *  the sign-in page (#/register: no code; then the email code and the welcome). The app's password rules, 18+ and
 *  Terms/Privacy acceptance; the server (Supabase Auth's 18+ hook, the Terms trigger) decides as for every sign-up. */
function registerView() {
  const plain = !pendingJoin; // #/register: a new account without a code
  const [nl, name] = field('rname', 'Your name (up to 20 characters)', { type: 'text', autocomplete: 'name', maxlength: NAME_MAX, required: true, autofocus: true });
  const [el, email] = field('remail', 'Email', { type: 'email', autocomplete: 'email', required: true });
  const [pl, pass] = field('rpass', 'Password', { type: 'password', autocomplete: 'new-password', required: true, 'aria-describedby': 'rrules' });
  const [cl, pass2] = field('rpass2', 'Confirm password', { type: 'password', autocomplete: 'new-password', required: true });
  const adult = h('input', { type: 'checkbox', id: 'radult', dataset: { testid: 'reg-adult' } });
  const terms = h('input', { type: 'checkbox', id: 'rterms', dataset: { testid: 'reg-terms' } });
  const keep = h('input', { type: 'checkbox', id: 'rkeep', checked: true });
  const attend = hybridJoin() ? attendanceChoice('reg', pendingJoin.attendance) : null; // hybrid: required
  const err = h('p', { class: 'sc-error', role: 'alert', dataset: { testid: 'reg-error' } });
  const go = btn(plain ? 'Create account' : giftJoin() ? 'Create account and redeem' : 'Create account and join', null, { kind: 'primary wide', testid: 'reg-submit' }); go.type = 'submit';
  const link = (file, text) => h('a', { href: LEGAL + file, target: '_blank', rel: 'noopener noreferrer' }, text);
  centered(h('form', { class: 'sc-card sc-signin', noValidate: true, onsubmit: async (e) => {
    e.preventDefault(); err.textContent = '';
    const n = name.value.trim(), em = email.value.trim(), pw = pass.value;
    if (!n) { err.textContent = 'Please enter your name.'; return; }
    if (n.length > NAME_MAX) { err.textContent = `Your name can be up to ${NAME_MAX} characters.`; return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { err.textContent = 'Please enter a valid email address.'; return; }
    const pp = passwordProblem(pw); if (pp) { err.textContent = pp; return; }
    if (pw !== pass2.value) { err.textContent = 'The passwords don’t match.'; return; }
    if (!adult.checked) { err.textContent = 'Please confirm that you are 18 years of age or older to create a DayCasion account.'; return; }
    if (attend && !attend.value()) { err.textContent = ATTEND_NEEDED; return; }
    if (!terms.checked) { err.textContent = 'Please accept the Terms of Use and Privacy Policy to continue.'; return; }
    if (attend) pendingJoin.attendance = attend.value();
    go.disabled = true;
    const r = await signUp({ email: em, password: pw, name: n, keep: keep.checked });
    go.disabled = false;
    if (!r.ok) { err.textContent = r.message; return; }
    if (r.confirm) { centered(h('div', { class: 'sc-card sc-signin' }, h('h1', {}, 'Check your email'),
      h('p', {}, plain ? `We sent a confirmation link to ${em}. Open it, then sign in here.` : `We sent a confirmation link to ${em}. Open it, then sign in here and enter your ${giftJoin() ? 'gift' : 'event'} code again.`))); return; }
    if (plain) { await newAccountVerifyView(); return; }
    await joinNow();
  } }, logo(), h('h1', {}, plain ? 'Create your DayCasion account' : 'Create your account'), h('p', { class: 'sc-muted', dataset: { testid: 'reg-intro' } }, plain
    ? 'Your account for ScrapCasion Studio and the DayCasion app. You don’t need to download the app or subscribe to create it.'
    : giftJoin() ? 'To redeem your ScrapCasion gift. You’ll use this account to sign in to ScrapCasion Studio.'
      : `To join ${pendingJoin.info.name}. You’ll use this account to sign in to ScrapCasion Studio.`),
  plain ? null : formatIntro(pendingJoin.info),
  nl, name, el, email, pl, pass,
  h('p', { id: 'rrules', class: 'sc-small sc-muted' }, 'At least 12 characters, with upper- and lower-case letters, a number and a symbol.'),
  cl, pass2, attend ? attend.el : null,
  h('label', { class: 'sc-check' }, adult, ' I confirm that I am 18 years of age or older.'),
  h('label', { class: 'sc-check' }, terms, ' I agree to the DayCasion ', link('terms.html', 'Terms of Use'), ' and ', link('privacy.html', 'Privacy Policy'), '.'),
  h('label', { class: 'sc-check' }, keep, ` Keep me signed in on ${DEVICE()}`), err, go,
  h('p', { class: 'sc-small sc-muted' }, 'Already have a DayCasion account? ', plain ? h('a', { href: '#/', dataset: { testid: 'reg-signin' } }, 'Sign in')
    : h('a', { href: '#/join/signin', onclick: (e) => { e.preventDefault(); signInView('', { joining: pendingJoin.info.name }); } }, 'Sign in'))));
}
// the password reset started on books.daycasion.com (Keepsakes): the reset link comes back to the Studio (the address
// allowed for resets) with ?back=books, and the new password takes the member back to their Keepsakes
const fromBooks = () => new URLSearchParams(location.search).get('back') === 'books';
const RESET_URL = () => STUDIO_URL() + (fromBooks() ? '?back=books' : '');
const backToSignIn = () => (fromBooks() ? h('a', { href: '../' }, 'Back to sign in') : h('a', { href: '#/' }, 'Back to sign in'));
function forgotView() {
  const email = h('input', { type: 'email', id: 'femail', autocomplete: 'username', required: true, autofocus: true });
  const err = h('p', { class: 'sc-error', role: 'alert' });
  const go = btn('Send reset link', null, { kind: 'primary wide', testid: 'forgot-send' }); go.type = 'submit';
  centered(h('form', { class: 'sc-card sc-signin', onsubmit: async (e) => {
    e.preventDefault(); err.textContent = ''; go.disabled = true;
    const r = await requestReset(email.value.trim(), RESET_URL());
    go.disabled = false;
    if (!r.ok) { err.textContent = r.message; return; }
    centered(h('div', { class: 'sc-card sc-signin', dataset: { testid: 'forgot-sent' } }, logo(), h('h1', {}, 'Check your email'),
      h('p', {}, 'If there’s a DayCasion account for that address, we’ve sent it a link to choose a new password. The link works once and expires soon.'),
      h('p', { class: 'sc-small' }, backToSignIn())));
  } }, logo(), h('h1', {}, 'Reset your password'), h('p', { class: 'sc-muted' }, 'Enter the email address of your DayCasion account. We’ll email you a link to choose a new password. The new password works in the DayCasion app too.'),
  h('label', { for: 'femail' }, 'Email'), email, err, go, h('p', { class: 'sc-small' }, backToSignIn())));
}
function newPasswordView() {
  const [pl, pass] = field('npass', 'New password', { type: 'password', autocomplete: 'new-password', required: true, autofocus: true });
  const [cl, pass2] = field('npass2', 'Confirm new password', { type: 'password', autocomplete: 'new-password', required: true });
  const err = h('p', { class: 'sc-error', role: 'alert', dataset: { testid: 'newpw-error' } });
  const go = btn('Save new password', null, { kind: 'primary wide', testid: 'newpw-save' }); go.type = 'submit';
  centered(h('form', { class: 'sc-card sc-signin', noValidate: true, onsubmit: async (e) => {
    e.preventDefault(); err.textContent = '';
    const pp = passwordProblem(pass.value); if (pp) { err.textContent = pp; return; }
    if (pass.value !== pass2.value) { err.textContent = 'The passwords don’t match.'; return; }
    go.disabled = true;
    const r = await updatePassword(pass.value);
    go.disabled = false;
    if (!r.ok) { err.textContent = r.message; return; }
    toast('Your password has been changed. Use it in the DayCasion app too.');
    if (fromBooks()) { location.href = '../'; return; } // back to Keepsakes, signed in (the same account session)
    location.hash = '#/';
  } }, logo(), h('h1', {}, 'Choose a new password'), h('p', { class: 'sc-muted' }, 'For your DayCasion account (the app and ScrapCasion Studio).'), pl, pass,
  h('p', { class: 'sc-small sc-muted' }, 'At least 12 characters, with upper- and lower-case letters, a number and a symbol.'), cl, pass2, err, go));
}


/** A page drawn with the one renderer, scaled to `width` px (thumbnails). Photos fill in once their links are signed. */
export function miniPage(page, width, media, index = 1) {
  const box = pageBox(page.kind, index), k = width / (box.trimW * 96 / 72);
  const { html } = renderPage(page, { index, asset: VIEW_ASSET, media, editing: false });
  const node = htmlNode(html);
  node.style.transform = `translate(${-box.bleed.l * 96 / 72 * k}px, ${-box.bleed.t * 96 / 72 * k}px) scale(${k})`; node.style.transformOrigin = '0 0';
  return h('div', { class: 'sc-mini', style: { width: `${width}px`, height: `${box.trimH / box.trimW * width}px` } }, node);
}
/** A media resolver for thumbnails from dc_scrap_media rows (signed lazily). */
export async function mediaResolver(rows) {
  const by = new Map(rows.filter((m) => m.ok).map((m) => [`${m.k}:${m.id}`, m]));
  const groups = {}; for (const m of by.values()) (groups[m.bucket] ||= []).push(m.thumb || m.path);
  const urls = {}; for (const [b, paths] of Object.entries(groups)) Object.assign(urls, Object.fromEntries(Object.entries(await signed(b, paths)).map(([p, u]) => [`${b}/${p}`, u])));
  return (src) => { const m = by.get(`${src.k}:${src.id}`); if (!m) return null; return { url: urls[`${m.bucket}/${m.thumb || m.path}`], aspect: m.ar || (m.width && m.height ? m.width / m.height : null) || 1.5 }; };
}

async function homeView() {
  const seq = routeSeq, moved = () => seq !== routeSeq; // another page was opened meanwhile: this one isn't drawn
  $app.replaceChildren(shell(h('div', { class: 'sc-center' }, h('div', { class: 'sc-spinner' }))));
  try { home = state.home = await rpc('dc_scrap_home', { p_include_events: true }); } catch (e) { if (e.message !== 'signed-out' && !moved()) $app.replaceChildren(shell(errorBox(e.message, homeView))); return; }
  if (moved()) return;
  // Round 5 (8a): an account ScrapCasion is otherwise hidden from still gets the standalone block. Standalone switched
  // on and this account eligible -> straight to the standalone Studio (its scrapbooks start empty: the server sent
  // none); switched off or not eligible -> the "coming soon" screen exactly as before.
  if (!home.visible && standaloneOn(home)) {
    const sa = home.standalone;
    home = state.home = { projects: [], orders: [], gatherings: [], ended_gatherings: [], regular: true, subscriber: sa.subscriber === true,
      can_edit: sa.active === true || sa.subscriber === true, ...home, visible: true, standalone_only: true };
  }
  const welcome = takeWelcome(); // a new account without a code: greeted once
  if (!home.visible) { // (dc_scrap_home says nothing more for an account that can't see ScrapCasion: exactly as before)
    $app.replaceChildren(shell(h('section', { class: 'sc-card sc-narrow', dataset: { testid: 'coming-soon' } },
      welcome ? h('p', { class: 'sc-badge ok', dataset: { testid: 'welcome' } }, 'Welcome! Your DayCasion account is ready.') : null,
      h('h1', {}, 'ScrapCasion is coming soon'),
      h('p', { dataset: { testid: 'coming-soon-text' } }, 'ScrapCasion for everyone is coming soon: making your own scrapbooks here isn’t open to every account yet. We’ll let you know when it’s ready.'),
      h('h2', { class: 'sc-codes-head' }, 'Have a code?'),
      h('p', { class: 'sc-muted' }, 'Received a ScrapCasion gift, or a registration code from a Gathering host or your company? You can use it now.'),
      h('div', { class: 'sc-row wrap' }, btn('Redeem Your Gift', () => { location.hash = '#/gift'; }, { kind: 'primary', testid: 'gift-start' }),
        btn('Enter a registration code', () => { location.hash = '#/join'; }, { testid: 'join-start' })))));
    return;
  }
  const desk = isDesktop();
  const gatherings = home.gatherings || [];
  const regular = home.regular !== false; // ScrapCasion itself (not only a Gathering)
  // regular scrapbooks: the app's approval and ordering, as before; Gathering scrapbooks are shown with their Gathering
  const mine = home.projects.filter((p) => !p.gathering_id);
  const grid = h('div', { class: 'sc-projects' });
  if (desk && regular) grid.append(h('button', { type: 'button', class: 'sc-new', onclick: () => newProject(), disabled: !home.can_edit, dataset: { testid: 'new-project' } }, icon('plus', 28), h('span', {}, 'New scrapbook')));
  for (const p of mine) grid.append(projectCard(p, desk));
  // Round 8: an account with only ScrapCasion gifts sees them as gifts (no Gathering wording)
  const giftsOnly = gatherings.length > 0 && gatherings.every(isGift);
  const gSection = gatherings.length ? h('section', { class: 'sc-section', dataset: { testid: 'gatherings' } }, h('div', { class: 'sc-section-head' }, h('h1', {}, giftsOnly ? (gatherings.length === 1 ? 'Your ScrapCasion gift' : 'Your ScrapCasion gifts') : 'Your Gatherings'),
    h('p', { class: 'sc-muted' }, giftsOnly ? 'Make your personalized hardcover scrapbook here in ScrapCasion Studio on the web: no app needed.'
      : 'A private scrapbook of each event you joined. Gathering scrapbooks are made here in ScrapCasion Studio on the web: no app needed.')),
    h('div', { class: 'sc-gatherings' }, gatherings.map((g) => gatheringCard(g, desk)))) : null;
  // the covers' photos: if they can't be looked up or signed, the page is shown without them (never a lasting spinner)
  let media = () => null;
  if (home.projects.length) {
    try { media = await mediaResolver(await rpc('dc_scrap_media', { p_refs: home.projects.flatMap((p) => (p.cover?.els || []).filter((e) => e.t === 'photo' && e.src).map((e) => e.src)) })); }
    catch (e) { if (e.message === 'signed-out') return; media = () => null; }
  }
  if (moved()) return;
  for (const card of [...grid.querySelectorAll('[data-cover]'), ...(gSection ? gSection.querySelectorAll('[data-cover]') : [])]) {
    const p = home.projects.find((x) => x.id === card.dataset.cover);
    card.prepend(miniPage({ kind: 'cover', data: p.cover || {} }, 168, media));
  }
  const orders = home.orders.length ? h('section', { class: 'sc-section' }, h('h2', {}, 'Your books'), h('div', { class: 'sc-orders' }, home.orders.map(orderRow))) : null;
  // a computer whose window is too narrow: how wide it needs to be (the page updates once it is); phones and tablets:
  // the editor is on a computer
  if (!desk && finePointer()) watchWidth(() => { if (isDesktop()) { stopWidthWatch(); homeView(); } });
  $app.replaceChildren(shell(
    !desk && finePointer() ? h('div', { class: 'sc-note', role: 'note', dataset: { testid: 'home-narrow' } }, icon('lock'), h('div', {}, h('strong', {}, 'Make this window wider to create and edit scrapbooks.'),
      h('p', {}, `The editor needs a browser window at least ${MIN_WIDTH} pixels wide; this one is ${window.innerWidth} pixels wide. This page updates by itself when the window is wide enough.`))) : null,
    !desk && !finePointer() ? h('div', { class: 'sc-note', role: 'note' }, icon('lock'), h('div', {}, h('strong', {}, 'ScrapCasion Studio is designed for a computer.'),
      h('p', {}, regular ? 'Open books.daycasion.com/studio on a desktop or laptop to create and edit scrapbooks. To review a finished proof and order your book, use ScrapCasion in the DayCasion app.'
        : `Open books.daycasion.com/studio on a desktop or laptop to make your ${giftsOnly ? 'gift' : 'Gathering'} scrapbook. Here you can see your scrapbook’s preview and order your book.`),
      h('p', {}, h('a', { class: 'sc-btn primary sc-up-home', href: '#/upload', dataset: { testid: 'home-upload' } }, 'Add photos from this phone')))) : null,
    regular && !home.can_edit ? h('div', { class: 'sc-note' }, h('div', {}, h('strong', {}, 'A DayCasion Photo or Video plan is needed to create and edit scrapbooks.'), h('p', {}, 'You can still view your scrapbooks and books.'))) : null,
    standaloneHomeNote(home), // standalone ScrapCasion (only while its switch is on): what this account can do
    home.uat ? h('div', { class: 'sc-note test' }, h('div', {}, h('strong', {}, 'Test account.'), h('p', {}, 'Payments use Stripe test mode and books go to the RPI sandbox: nothing is charged or printed.'))) : null,
    gSection, endedGatherings(home), // Gatherings whose content was cleaned up: what was removed and when
    regular ? h('section', { class: 'sc-section' }, h('div', { class: 'sc-section-head' }, h('h1', {}, 'Your scrapbooks'),
      h('p', { class: 'sc-muted' }, standaloneOn(home) && home.standalone.active ? 'Make a scrapbook with photos you upload, preview it and order the printed hardcover here.'
        : 'Combine photos and stories from all your Memory Profiles. Your memories are never changed.')), grid,
      !mine.length ? h('p', { class: 'sc-muted' }, desk ? 'Start your first scrapbook: a blank book or one of our templates.' : 'You haven’t made a scrapbook yet.') : null) : null,
    orders,
    h('p', { class: 'sc-small sc-muted sc-join-more' }, 'Have a registration code? ', h('a', { href: '#/join', dataset: { testid: 'join-another' } }, 'Enter a registration code'),
      ' · Have a gift code? ', h('a', { href: '#/gift', dataset: { testid: 'gift-another' } }, 'Redeem Your Gift'))));
}
/** One Gathering: its dates, the attendee's scrapbook (or a button to start it), the deadline and upload allowance. */
function gatheringCard(g, desk) {
  const p = g.project_id ? home.projects.find((x) => x.id === g.project_id) : null;
  const used = g.uploads || {};
  const removed = g.member_status === 'removed';
  return h('article', { class: 'sc-gathering', dataset: { testid: 'gathering' } },
    h('div', { class: 'sc-gathering-head' }, h('h2', {}, g.name), h('p', { class: 'sc-muted', dataset: { testid: 'gathering-head' } }, headLine(g))),
    gatheringStatus(g, home), // account.js: deadline and days left, kept by a subscription, ended (why, what remains), removed
    formatBlock(g, { where: 'card' }), // formats.js: in person / virtual / hybrid (attendance, meeting link), gifting (occasion line)
    used.applies ? h('p', { class: 'sc-small sc-muted', dataset: { testid: 'gathering-uploads' } }, `${used.count} of ${used.count_limit} photos uploaded`) : null,
    p ? h('div', { class: 'sc-projects' }, projectCard(p, desk)) :
      desk && g.can_edit ? h('div', { class: 'sc-row sc-gathering-go' }, btn(isGift(g) ? 'Start my gift scrapbook' : 'Start my Gathering scrapbook', () => newProject(g), { kind: 'primary', testid: 'gathering-start' })) :
        g.can_edit ? h('div', {}, h('p', { class: 'sc-muted' }, 'Open ScrapCasion Studio on a computer to start your scrapbook.'),
          g.open === true && g.member_status === 'active' ? h('p', { class: 'sc-small', dataset: { testid: 'gathering-upload-early' } }, 'You can already add photos for it from this phone: ',
            h('a', { href: '#/upload' }, 'Add photos'), '. They wait in its photo library.') : null) : null,
    // Round 5: a corporate program without a company name: no dedication page yet, so no preview (the server's message)
    !removed && dedicationMissing(g) && !isGifting(g) ? h('p', { class: 'sc-small sc-error', dataset: { testid: 'gathering-dedication-missing' } }, DEDICATION_MISSING) : null,
    removed ? null : h('p', { class: 'sc-small sc-muted', dataset: { testid: 'gathering-order-note' } }, 'Review your final proof and order your printed hardcover here in ScrapCasion Studio: open your scrapbook’s preview when it’s finished.',
      // event_type (dc_scrap_home): a corporate event's sponsored hardcover vs a family Gathering's card payment
      isGift(g) ? ' Your gift includes your hardcover with printing and standard shipping: there’s nothing to pay for it; extra copies are paid by card.'
      : isGifting(g) ? ' Your company’s gift credit covers your hardcover: there’s nothing to pay for it; extra copies are paid by card.'
      : g.event_type === 'corporate' ? ' If your company sponsors your hardcover there’s nothing to pay for it; extra copies are paid by card.'
        : g.event_type === 'family' ? ' Books for this Gathering are paid for by card.' : ''));
}
function errorBox(message, retry) { return h('div', { class: 'sc-card sc-narrow' }, h('p', { class: 'sc-error' }, message), btn('Try again', retry, { kind: 'primary' })); }
const proofLabel = (pr) => !pr ? 'No preview yet' : !pr.current && pr.status !== 'failed' ? 'Preview out of date' : ({ queued: 'Preview being made', generating: 'Preview being made',
  proof_ready: 'Preview ready', approved: 'Approved', failed: 'Preview failed', expired: 'Preview out of date' }[pr.status] || pr.status);
function projectCard(p, desk) {
  const editable = p.can_edit ?? home.can_edit;
  const menu = async (e) => {
    e.stopPropagation();
    const keptRO = p.gathering_id && (home.gatherings || []).some((g) => g.id === p.gathering_id && lapsedRetained(g, home));
    const win = standaloneWindow(p, home);
    const why = editable ? null : keptRO ? 'Your DayCasion subscription has ended, so this Gathering scrapbook is read-only: it’s kept and nothing is deleted. Renew in the DayCasion app to edit or rename it. You can still delete it.'
      : win?.ended ? `${win.text} You can still delete it.`
      : p.gathering_id ? 'Your Gathering access has ended, so this scrapbook can’t be renamed. You can still delete it.'
      : 'A DayCasion Photo or Video plan is needed to rename or copy this scrapbook. You can still delete it.';
    const a = await dialog((close) => h('div', { class: 'sc-dlg', dataset: { testid: 'project-menu' } }, h('h2', {}, p.title),
      why ? h('p', { class: 'sc-small sc-muted', dataset: { testid: 'menu-why' } }, why) : null,
      h('div', { class: 'sc-menu' }, editable ? btn('Rename', () => close('rename'), { testid: 'menu-rename' }) : null, p.gathering_id || !editable ? null : btn('Make a copy', () => close('copy')),
        btn('Delete…', () => close('delete'), { kind: 'danger-text', testid: 'menu-delete' }), btn('Cancel', () => close(null)))), { label: 'Scrapbook options' });
    if (a === 'rename') {
      const t = await promptText('Rename scrapbook', 'Name', p.title); if (!t) return;
      try { await rpc('dc_scrap_project_rename', { p_project_id: p.id, p_title: t }); homeView(); } catch (er) { toast(`This scrapbook couldn’t be renamed: ${er.message}`, 'error'); }
    } else if (a === 'copy') {
      try { await rpc('dc_scrap_project_duplicate', { p_project_id: p.id }); toast('Copy made'); homeView(); } catch (er) { toast(er.message, 'error'); }
    } else if (a === 'delete') {
      if (!(await confirmDialog('Delete this scrapbook?', p.gathering_id ? `“${p.title}” and its pages will be deleted. Your uploaded photos stay in your photos, and books you’ve already bought stay in Your books.`
        : `“${p.title}” and its pages will be deleted. Your memories and photos aren’t affected, and books you’ve already bought stay in Your books.`, 'Delete scrapbook', { danger: true }))) return;
      try { await rpc('dc_scrap_project_delete', { p_project_id: p.id }); toast('Scrapbook deleted'); homeView(); } catch (er) { toast(er.message, 'error'); }
    }
  };
  return h('article', { class: 'sc-project', dataset: { cover: p.id, testid: 'project' } },
    h('div', { class: 'sc-project-body' }, h('h3', {}, p.title), h('p', { class: 'sc-muted' }, `${p.page_count} page${p.page_count === 1 ? '' : 's'} · edited ${fmtDate(p.updated_at)}`),
      h('p', { class: `sc-badge ${p.proof?.current ? 'ok' : ''}` }, proofLabel(p.proof)),
      p.gathering_id ? null : windowNote(p, home, 'project'), // Round 5: standalone: "Complete and order by <date>", or ended
      h('div', { class: 'sc-row' }, desk ? btn('Open', () => { location.hash = `#/p/${p.id}`; }, { kind: 'primary', testid: 'open' }) : null,
        p.proof ? btn('Preview', () => { location.hash = `#/p/${p.id}/preview`; }) : null, desk || !editable ? btn('', menu, { ico: 'more', title: 'More options', testid: 'project-more' }) : null)));
}
/** A shipped Gathering book whose scrapbook is no longer kept: whether more copies can still be made (the server's
 *  dc_gathering_order_options copies state; nothing is shown for other books). */
function copiesNote(o) {
  const el = h('p', { class: 'sc-small sc-muted', dataset: { testid: 'order-copies-note' }, hidden: true });
  rpc('dc_gathering_order_options', { p_order_id: o.id }).then((x) => {
    if (x?.copies?.state === 'content_removed') { el.textContent = x.copies.message; el.hidden = false; }
  }).catch(() => { /* not a Gathering book */ });
  return el;
}
function orderRow(o) {
  const st = o.format === 'ebook' ? ({ queued: 'Being prepared', generating: 'Being prepared', ready: 'Ready to read', failed: 'Couldn’t be made' }[o.status] || o.status)
    : ({ queued: o.payment === 'sponsored' ? 'Ordered: preparing print files' : 'Paid: preparing print files', generating: o.payment === 'sponsored' ? 'Ordered: preparing print files' : 'Paid: preparing print files', print_ready: 'Sent to the printer', submitted: 'At the printer', in_production: 'Being printed',
      shipped: 'Shipped', refunded: 'Refunded', cancelled: 'Cancelled by the printer: we’ll contact you', failed: 'Print files couldn’t be made: we’ll contact you' }[o.status] || o.status);
  return h('div', { class: 'sc-order' }, icon(o.format === 'ebook' ? 'book' : 'print'), h('div', {}, h('strong', {}, `${o.title || 'Scrapbook'} · ${o.format === 'ebook' ? 'eBook' : 'Printed hardcover'}`),
    h('p', { class: 'sc-muted' }, `${st}${o.shipment?.tracking?.number ? ` · tracking ${o.shipment.tracking.number}` : ''} · ${fmtDate(o.created_at)}`),
    // damaged, misprinted or never arrived: reported on books.daycasion.com (works on a phone too; claims.js there)
    o.stage === 'print' && o.status === 'shipped' ? h('p', { class: 'sc-small' }, h('a', { href: `../#/claim/${o.id}`, dataset: { testid: 'order-claim' } }, 'Report a problem with this book'),
      // a Gathering book: more copies are ordered on its preview page (a new preview first once its print files were removed)
      isDesktop() && (state.home?.projects || []).some((p) => p.id === o.project_id && p.gathering_id) ? [' · ', h('a', { href: `#/p/${o.project_id}/preview`, dataset: { testid: 'order-copies' } }, 'Order more copies')] : null) : null,
    o.stage === 'print' && o.status === 'shipped' && o.format !== 'ebook' && !(state.home?.projects || []).some((p) => p.id === o.project_id) ? copiesNote(o) : null));
}
export function promptText(title, label, value = '') {
  return dialog((close) => { const i = h('input', { type: 'text', value, maxlength: 80, autofocus: true, 'aria-label': label });
    return h('form', { class: 'sc-dlg', onsubmit: (e) => { e.preventDefault(); const v = i.value.trim(); if (v) close(v); } }, h('h2', {}, title), h('label', {}, label), i,
      h('div', { class: 'sc-dlg-actions' }, btn('Cancel', () => close(null)), Object.assign(btn('Save', null, { kind: 'primary' }), { type: 'submit' }))); }, { label: title });
}

/** New scrapbook: name, then blank or a template (every template is fully editable). With a Gathering: the member's
 *  one scrapbook for it. */
async function newProject(gathering = null) {
  const list = await loadTemplates();
  const choice = await dialog((close) => {
    const name = h('input', { type: 'text', maxlength: 80, value: gathering ? gathering.name.slice(0, 80) : 'Our scrapbook', autofocus: true, id: 'new-title', 'aria-label': 'Scrapbook name' });
    let picked = null;
    const cards = [{ key: null, label: 'Blank scrapbook', description: 'A cover and one empty page. Add pages as you go.', category: 'Start from scratch' }, ...list].map((t) => {
      const c = h('button', { type: 'button', class: 'sc-tpl', dataset: { testid: `tpl-${t.key || 'blank'}` }, onclick: () => { picked = t; for (const x of grid.children) x.classList.toggle('on', x === c); } },
        t.pages ? miniPage(t.pages[0], 150, () => null) : h('div', { class: 'sc-mini sc-blank', style: { width: '150px', height: '186px' } }, icon('plus', 30)),
        h('strong', {}, t.label), h('span', { class: 'sc-muted' }, t.category));
      return c;
    });
    const grid = h('div', { class: 'sc-tpls' }, cards);
    cards[0].click();
    return h('form', { class: 'sc-dlg', onsubmit: (e) => { e.preventDefault(); if (name.value.trim()) close({ title: name.value.trim(), t: picked }); } },
      h('h2', {}, gathering ? (isGift(gathering) ? 'Your gift scrapbook' : `Your ${gathering.name} scrapbook`) : 'New scrapbook'), h('label', { for: 'new-title' }, 'Name'), name, h('p', { class: 'sc-label' }, 'Start from'), grid,
      h('p', { class: 'sc-small sc-muted' }, 'Templates are just a starting point: replace the photos, change the backgrounds and text, and move or delete anything.'),
      h('div', { class: 'sc-dlg-actions' }, btn('Cancel', () => close(null)), Object.assign(btn('Create scrapbook', null, { kind: 'primary', testid: 'create' }), { type: 'submit' })));
  }, { label: 'New scrapbook', wide: true });
  if (!choice) return;
  try {
    const pages = choice.t?.pages ? choice.t.pages.map((p) => ({ id: uuid(), kind: p.kind, data: p.data })) : null;
    const p = await rpc('dc_scrap_project_create', { p_title: choice.title, p_pages: pages, p_template_key: choice.t?.key || null, ...(gathering ? { p_gathering_id: gathering.id } : {}) });
    if (choice.t?.settings) await rpc('dc_scrap_project_save', { p_project_id: p.id, p_base_revision: p.revision, p_order: p.pages.map((x) => x.id), p_pages: [], p_settings: { ...choice.t.settings, spine: { ...choice.t.settings.spine, text: choice.title } } });
    location.hash = `#/p/${p.id}`;
  } catch (e) { toast(e.message, 'error'); }
}

/** Back from Stripe with ?r=paid: "payment received" only once the server has the payment (Stripe's signed event
 *  reaches it, usually within seconds): until then "Confirming your payment…", checked every few seconds; after about
 *  two minutes without it, an explanation (nothing is lost: the payment is recorded when the confirmation arrives). */
async function paymentView(orderId) {
  const limit = Number(window.__scPayTimeout) || 120000, t0 = Date.now(), seq = routeSeq;
  // a phone: the same confirmation; "Continue" goes to Add photos (orders and previews are on a computer)
  const phone = isPhone(), backLabel = phone ? 'Continue' : 'Back to my scrapbooks';
  const card = (...kids) => seq === routeSeq && $app.replaceChildren(shell(h('section', { class: 'sc-card sc-narrow', dataset: { testid: 'payment-return' } }, ...kids)));
  card(h('div', { class: 'sc-spinner' }), h('h1', { dataset: { testid: 'payment-state' } }, 'Confirming your payment…'),
    h('p', {}, 'We’re waiting for Stripe to confirm your payment. This usually takes a few seconds. Please keep this page open.'));
  for (let i = 0; seq === routeSeq; i++) { // until another page is opened
    let o = null;
    try { const hm = state.home = await rpc('dc_scrap_home', { p_include_events: true }); o = (hm.orders || []).find((x) => x.id === orderId) || null; }
    catch (e) { if (e.message === 'signed-out') return; }
    if (o && o.status === 'refunded') {
      card(h('h1', { dataset: { testid: 'payment-state' } }, 'This payment was refunded'), h('p', {}, 'This order couldn’t be accepted, so your payment was refunded to your card. If you have questions, contact us at info@daycasion.com.'),
        btn(backLabel, () => { location.hash = '#/'; route(); }, { kind: 'primary' }));
      return;
    }
    if (o && (o.payment_total_cents != null || o.payment === 'sponsored')) {
      card(icon('check', 28), h('h1', { dataset: { testid: 'payment-state' } }, 'Payment received'), h('p', {}, 'Thank you. Your payment was received and your book is being prepared for printing. We’ll email you when it ships.'),
        h('div', { class: 'sc-row wrap' }, o.project_id && !phone ? btn('See your order', () => { location.hash = `#/p/${o.project_id}/preview`; }, { kind: 'primary', testid: 'payment-open' }) : null,
          btn(backLabel, () => { location.hash = '#/'; route(); })));
      return;
    }
    if (Date.now() - t0 >= limit) {
      card(h('h1', { dataset: { testid: 'payment-state' } }, 'We haven’t received the payment confirmation yet'),
        h('p', {}, 'Stripe hasn’t confirmed this payment to us yet. If you completed the payment, it is usually confirmed within a few minutes and your order then appears under Your books. You won’t be charged twice.'),
        h('p', { class: 'sc-small sc-muted' }, 'If it doesn’t appear within 15 minutes, contact us at info@daycasion.com.'),
        h('div', { class: 'sc-row wrap' }, btn('Check again', () => paymentView(orderId), { kind: 'primary', testid: 'payment-check' }), btn(backLabel, () => { location.hash = '#/'; route(); })));
      return;
    }
    await new Promise((r) => setTimeout(r, Number(window.__scPayPoll) || (i < 10 ? 2000 : 5000)));
  }
}

/** Signed in on a PHONE (isPhone): the dedicated Add photos screen, whatever the address. A link to something made
 *  for a computer (the editor, a preview, ordering, the Account page) opens this screen with a short note saying it's
 *  on a computer; the address becomes #/upload. Signing in, creating an account, joining a Gathering, a password
 *  reset and the payment return are handled before this (route). */
const PHONE_ELSEWHERE = [
  [/^#\/p\/[0-9a-f-]{36}\/preview/, 'Scrapbook previews are'], [/^#\/p\//, 'The scrapbook editor is'], [/^#\/(order|orders|checkout)\b/, 'Ordering books is'],
  [/^#\/account\b/, 'Your account page is'], [/^#\/(?!$|upload$|forgot$|new-password$)./, 'That page is'],
];
async function phoneView() {
  const at = location.hash, hit = PHONE_ELSEWHERE.find(([re]) => re.test(at));
  const note = hit ? `${hit[1]} available on a computer: open books.daycasion.com/studio on a desktop or laptop. On this phone you can add photos.` : '';
  if (at !== '#/upload') { history.replaceState(null, '', location.pathname + location.search + '#/upload'); current = location.hash; }
  const { uploadView } = await import('./upload.js?v=1bbc0b0a2e');
  return uploadView($app, { signOutNow, phone: true, note, explain: endedGatherings, welcome: takeWelcome() });
}

let routeSeq = 0;
export async function route() {
  routeSeq++; stopWidthWatch();
  if (recoverySession(location.hash)) { history.replaceState(null, '', location.pathname + location.search + '#/new-password'); current = location.hash; }
  const j = location.hash.match(/^#\/join(?:\/([A-Za-z0-9-]{1,20}))?$/);
  const gj = location.hash.match(/^#\/gift(?:\/([A-Za-z0-9-]{1,20}))?$/); // Round 8: Redeem a gift (signed in or out, phones too)
  if (location.hash === '#/new-password') { if (loadSession()) newPasswordView(); else signInView('This reset link has expired. Request a new one.'); return; }
  if (location.hash === '#/forgot' && !loadSession()) { forgotView(); return; }
  // a new account without a code (the sign-in page's "Create an account"); signed in already: the home page
  if (location.hash === '#/register') { if (!loadSession()) { pendingJoin = null; return registerView(); } history.replaceState(null, '', location.pathname + location.search + '#/'); current = location.hash; }
  if (gj) return joinView(gj[1] || '', { gift: true });
  if (j) {
    if (j[1] === 'register' && pendingJoin && !loadSession()) return registerView();
    if (j[1] === 'signin' && pendingJoin && !loadSession()) return signInView('', { joining: pendingJoin.info.name });
    return joinView(j[1] && !['register', 'signin'].includes(j[1]) ? j[1] : '');
  }
  if (!loadSession()) { signInView(); return; }
  const back = new URLSearchParams(location.search);
  if (['paid', 'cancelled'].includes(back.get('r'))) {
    const oid = back.get('o') || '', paid = back.get('r') === 'paid';
    history.replaceState(null, '', location.pathname + location.hash);
    if (!paid) toast('Payment not completed. No payment was made.', 'error');
    else return paymentView(oid);
  }
  if (isPhone()) return phoneView(); // phones: only Add photos (any other address says where it is)
  if (location.hash === '#/account') return accountView($app); // Account: who you are, plan, Gatherings, delete (phones and computers)
  if (location.hash === '#/upload') { const { uploadView } = await import('./upload.js?v=1bbc0b0a2e'); return uploadView($app, { signOutNow }); } // Add photos: phones and computers
  const m = location.hash.match(/^#\/p\/([0-9a-f-]{36})(\/preview)?$/);
  if (m && m[2]) { const { previewView } = await import('./preview.js?v=1bbc0b0a2e'); return previewView(m[1], $app); }
  if (m) {
    if (!isDesktop()) return needsComputerView(m[1]); // explained (never a silent redirect); opens once the window qualifies
    const { editorView } = await import('./editor.js?v=1bbc0b0a2e'); return editorView(m[1], $app);
  }
  return homeView();
}
const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
window.addEventListener('dragover', (e) => { if (hasFiles(e) && !e.scZone) e.preventDefault(); }); // the drop below explains
window.addEventListener('drop', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault(); // never navigate away to the dropped file
  if (e.scZone) return;
  toast(document.querySelector('.sc-editor .sc-stage') ? 'To add photos, drop them onto the page or onto the Photos panel.'
    : 'To add photos, open a scrapbook on a computer and drop them onto the page or the Photos panel.', 'error');
});
let current = location.hash;
window.addEventListener('hashchange', async () => {
  if (window.__scLeave && !(await window.__scLeave())) { history.replaceState(null, '', current); return; }
  current = location.hash; route();
});
route();
