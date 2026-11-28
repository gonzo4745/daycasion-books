// ScrapCasion Studio (books.daycasion.com/studio/): sign in with the DayCasion account, your scrapbooks, a new one
// (blank or from a template), the editor and the preview. Desktop and laptop only: on a phone-sized or touch-only
// screen the editor isn't offered (scrapbooks are listed, and the app is where proofs are approved).
// Routes: #/ (scrapbooks) · #/p/<id> (editor) · #/p/<id>/preview (preview) · #/join[/<code>] (Join a Gathering) ·
// #/forgot (password reset email); a reset link opens the Studio with its one-time session (#...type=recovery).
// ScrapCasion Gatherings: attendees join with an event code, with a new or existing DayCasion account, and make their
// Gathering scrapbook here on the web (no app needed). The scrapbook's event association decides its workflow:
// Gathering scrapbooks are approved and ordered in the Studio (coming in a later release); every other scrapbook
// keeps the app's approval and ordering.
import { h, btn, icon, toast, dialog, confirmDialog, htmlNode, uuid, money, fmtDate } from './ui.js?v=6b6bf8c57e';
import { loadSession, signIn, signOut, onSignOut, rpc, currentEmail, signed, signUp, passwordProblem, requestReset, recoverySession,
  updatePassword, publicRpc } from './api.js?v=6b6bf8c57e';
import { renderPage, baseCss } from './scrap/scene.js?v=6b6bf8c57e';
import { pageBox } from './scrap/catalog.js?v=6b6bf8c57e';

export const ASSET = (p) => `assets/${p}`;
const $app = document.getElementById('app');
let home = null, templates = null;
export const state = { home: null };

document.documentElement.classList.remove('dc-guard');
if (window.top !== window.self) throw new Error('framed'); // never inside a frame
const fontCss = document.createElement('style'); fontCss.textContent = baseCss(ASSET); document.head.append(fontCss);

export function isDesktop() {
  const fine = window.matchMedia('(pointer: fine)').matches;
  return fine && window.innerWidth >= 1024; // a mouse or trackpad and a wide window (phones and tablets held in the hand don't qualify)
}
export async function loadTemplates() { templates ||= fetch(ASSET('templates.json')).then((r) => r.json()); return templates; }

function shell(...main) {
  return h('div', { class: 'sc-shell' },
    h('header', { class: 'sc-top' }, h('a', { class: 'sc-brand', href: '#/' }, h('img', { src: '../images/mark.png', alt: '', width: 28, height: 28 }),
      h('span', {}, 'ScrapCasion ', h('em', {}, 'Studio'))),
      h('div', { class: 'sc-top-right' }, h('span', { class: 'sc-muted' }, currentEmail()), btn('Sign out', () => signOut('You’ve signed out.'), { kind: 'ghost' }))),
    h('main', { class: 'sc-main' }, ...main));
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

/** Signed out: Sign in (existing customers) and Join a Gathering (event code first). */
function signInView(message, { joining = null } = {}) {
  const email = h('input', { type: 'email', id: 'email', autocomplete: 'username', required: true, autofocus: true });
  const pass = h('input', { type: 'password', id: 'password', autocomplete: 'current-password', required: true });
  const keep = h('input', { type: 'checkbox', id: 'keep', checked: true });
  const err = h('p', { class: 'sc-error', role: 'alert' }, message || '');
  const go = btn('Sign in', null, { kind: 'primary wide', testid: 'signin' }); go.type = 'submit';
  const form = h('form', { class: 'sc-card sc-signin', onsubmit: async (e) => {
    e.preventDefault(); go.disabled = true; err.textContent = '';
    const r = await signIn(email.value.trim(), pass.value, keep.checked);
    go.disabled = false;
    if (!r.ok) { err.textContent = r.message; return; }
    if (pendingJoin) await joinNow(); else route();
  } },
  logo(), h('h1', {}, 'ScrapCasion Studio'),
  joining ? h('p', { class: 'sc-muted' }, `Sign in with your DayCasion email and password to join ${joining}.`)
    : h('p', { class: 'sc-muted' }, 'Design scrapbooks with your DayCasion memories. Sign in with your DayCasion email and password.'),
  h('label', { for: 'email' }, 'Email'), email, h('label', { for: 'password' }, 'Password'), pass,
  h('label', { class: 'sc-check' }, keep, ' Keep me signed in on this computer'), err, go,
  h('p', { class: 'sc-small' }, h('a', { href: '#/forgot', dataset: { testid: 'forgot' } }, 'Forgot your password?')));
  const join = joining ? h('p', { class: 'sc-small sc-muted' }, 'New to DayCasion? ', h('a', { href: '#/join/register' }, 'Create your account')) :
    h('section', { class: 'sc-card sc-signin sc-join-card' }, h('h2', {}, 'Join a Gathering'),
      h('p', { class: 'sc-muted' }, 'Were you invited to make a scrapbook of an event? Enter the event code from your host to get started. No app needed.'),
      btn('Join a Gathering', () => { location.hash = '#/join'; }, { kind: 'wide', testid: 'join-start' }));
  centered(h('div', { class: 'sc-col' }, form, join));
}
onSignOut((m) => signInView(m));

/** Join a Gathering: the event code first (checked before any account exists), then a new account or sign-in. */
function joinView(prefill = '') {
  const code = h('input', { id: 'gcode', type: 'text', autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, maxlength: 20, required: true,
    autofocus: true, placeholder: 'XXXXX-XXXXX', value: prefill, dataset: { testid: 'join-code' } });
  const err = h('p', { class: 'sc-error', role: 'alert' });
  const go = btn('Continue', null, { kind: 'primary wide', testid: 'join-continue' }); go.type = 'submit';
  centered(h('form', { class: 'sc-card sc-signin', onsubmit: async (e) => {
    e.preventDefault(); err.textContent = ''; go.disabled = true;
    try {
      const r = await publicRpc('dc_gathering_code_check', { p_code: code.value });
      if (!r?.ok) { err.textContent = r?.error || 'That Gathering code isn’t valid.'; return; }
      pendingJoin = { code: code.value, info: r };
      if (loadSession()) await joinNow(); else gatheringFoundView();
    } catch (x) { err.textContent = x.message; } finally { go.disabled = false; }
  } }, logo(), h('h1', {}, 'Join a Gathering'),
  h('p', { class: 'sc-muted' }, 'Enter the event code your host gave you. Codes have 10 letters and numbers, like K7Q2M-9XWPD.'),
  h('label', { for: 'gcode' }, 'Event code'), code, err, go,
  h('p', { class: 'sc-small' }, h('a', { href: '#/' }, loadSession() ? 'Back to my scrapbooks' : 'Back to sign in'))));
}
function gatheringFoundView() {
  const g = pendingJoin.info;
  centered(h('section', { class: 'sc-card sc-signin', dataset: { testid: 'gathering-found' } }, logo(), h('h1', {}, g.name),
    h('p', {}, `Event date: ${fmtDay(g.event_date)}`),
    h('p', { class: 'sc-muted' }, `Make your own private scrapbook of this Gathering with photos you upload. You can work on it until the end of ${lastDay(g)}.`),
    btn('Create my account', () => registerView(), { kind: 'primary wide', testid: 'join-register' }),
    btn('I already have a DayCasion account', () => signInView('', { joining: g.name }), { kind: 'wide', testid: 'join-signin' }),
    h('p', { class: 'sc-small' }, h('a', { href: '#/', onclick: () => { pendingJoin = null; } }, 'Cancel'))));
}
async function joinNow() {
  const { code, info } = pendingJoin;
  try {
    const r = await rpc('dc_gathering_join', { p_code: code });
    if (r?.needs_email_verification) {
      const { verifyEmailBox } = await import('./gorder.js?v=6b6bf8c57e');
      centered(h('div', { class: 'sc-card sc-signin', dataset: { testid: 'join-verify' } }, logo(), h('h1', {}, info?.name || 'Join a Gathering'),
        verifyEmailBox(() => joinNow(), { intro: 'To join, please confirm your email address first. We’ll email you a 6-digit code.' })));
      return;
    }
    if (!r?.ok) { pendingJoin = null; centered(h('div', { class: 'sc-card sc-signin' }, h('h1', {}, info?.name || 'Join a Gathering'),
      h('p', { class: 'sc-error', role: 'alert', dataset: { testid: 'join-error' } }, r?.error || 'You couldn’t join this Gathering.'), btn('Back', () => { location.hash = '#/'; route(); }, { kind: 'primary' }))); return; }
    pendingJoin = null;
    toast(r.already_member ? `You’re already part of ${r.name}.` : `You’ve joined ${r.name}.`);
    if (location.hash !== '#/') location.hash = '#/'; else route();
  } catch (e) { if (e.message !== 'signed-out') toast(e.message, 'error'); }
}
/** A new DayCasion account (Join a Gathering only): the app's password rules, 18+ and Terms/Privacy acceptance. */
function registerView() {
  if (!pendingJoin) { location.hash = '#/join'; return; }
  const [nl, name] = field('rname', 'Your name', { type: 'text', autocomplete: 'name', maxlength: 80, required: true, autofocus: true });
  const [el, email] = field('remail', 'Email', { type: 'email', autocomplete: 'email', required: true });
  const [pl, pass] = field('rpass', 'Password', { type: 'password', autocomplete: 'new-password', required: true, 'aria-describedby': 'rrules' });
  const [cl, pass2] = field('rpass2', 'Confirm password', { type: 'password', autocomplete: 'new-password', required: true });
  const adult = h('input', { type: 'checkbox', id: 'radult', dataset: { testid: 'reg-adult' } });
  const terms = h('input', { type: 'checkbox', id: 'rterms', dataset: { testid: 'reg-terms' } });
  const keep = h('input', { type: 'checkbox', id: 'rkeep', checked: true });
  const err = h('p', { class: 'sc-error', role: 'alert', dataset: { testid: 'reg-error' } });
  const go = btn('Create account and join', null, { kind: 'primary wide', testid: 'reg-submit' }); go.type = 'submit';
  const link = (file, text) => h('a', { href: LEGAL + file, target: '_blank', rel: 'noopener noreferrer' }, text);
  centered(h('form', { class: 'sc-card sc-signin', noValidate: true, onsubmit: async (e) => {
    e.preventDefault(); err.textContent = '';
    const n = name.value.trim(), em = email.value.trim(), pw = pass.value;
    if (!n) { err.textContent = 'Please enter your name.'; return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { err.textContent = 'Please enter a valid email address.'; return; }
    const pp = passwordProblem(pw); if (pp) { err.textContent = pp; return; }
    if (pw !== pass2.value) { err.textContent = 'The passwords don’t match.'; return; }
    if (!adult.checked) { err.textContent = 'Please confirm that you are 18 years of age or older to create a DayCasion account.'; return; }
    if (!terms.checked) { err.textContent = 'Please accept the Terms of Use and Privacy Policy to continue.'; return; }
    go.disabled = true;
    const r = await signUp({ email: em, password: pw, name: n, keep: keep.checked });
    go.disabled = false;
    if (!r.ok) { err.textContent = r.message; return; }
    if (r.confirm) { centered(h('div', { class: 'sc-card sc-signin' }, h('h1', {}, 'Check your email'),
      h('p', {}, `We sent a confirmation link to ${em}. Open it, then sign in here and enter your event code again.`))); return; }
    await joinNow();
  } }, logo(), h('h1', {}, 'Create your account'), h('p', { class: 'sc-muted' }, `To join ${pendingJoin.info.name}. You’ll use this account to sign in to ScrapCasion Studio.`),
  nl, name, el, email, pl, pass,
  h('p', { id: 'rrules', class: 'sc-small sc-muted' }, 'At least 12 characters, with upper- and lower-case letters, a number and a symbol.'),
  cl, pass2,
  h('label', { class: 'sc-check' }, adult, ' I confirm that I am 18 years of age or older.'),
  h('label', { class: 'sc-check' }, terms, ' I agree to the DayCasion ', link('terms.html', 'Terms of Use'), ' and ', link('privacy.html', 'Privacy Policy'), '.'),
  h('label', { class: 'sc-check' }, keep, ' Keep me signed in on this computer'), err, go,
  h('p', { class: 'sc-small sc-muted' }, 'Already have a DayCasion account? ', h('a', { href: '#/join/signin', onclick: (e) => { e.preventDefault(); signInView('', { joining: pendingJoin.info.name }); } }, 'Sign in'))));
}
function forgotView() {
  const email = h('input', { type: 'email', id: 'femail', autocomplete: 'username', required: true, autofocus: true });
  const err = h('p', { class: 'sc-error', role: 'alert' });
  const go = btn('Send reset link', null, { kind: 'primary wide', testid: 'forgot-send' }); go.type = 'submit';
  centered(h('form', { class: 'sc-card sc-signin', onsubmit: async (e) => {
    e.preventDefault(); err.textContent = ''; go.disabled = true;
    const r = await requestReset(email.value.trim(), STUDIO_URL());
    go.disabled = false;
    if (!r.ok) { err.textContent = r.message; return; }
    centered(h('div', { class: 'sc-card sc-signin', dataset: { testid: 'forgot-sent' } }, logo(), h('h1', {}, 'Check your email'),
      h('p', {}, 'If there’s a DayCasion account for that address, we’ve sent it a link to choose a new password. The link works once and expires soon.'),
      h('p', { class: 'sc-small' }, h('a', { href: '#/' }, 'Back to sign in'))));
  } }, logo(), h('h1', {}, 'Reset your password'), h('p', { class: 'sc-muted' }, 'Enter the email address of your DayCasion account. We’ll email you a link to choose a new password.'),
  h('label', { for: 'femail' }, 'Email'), email, err, go, h('p', { class: 'sc-small' }, h('a', { href: '#/' }, 'Back to sign in'))));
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
    location.hash = '#/';
  } }, logo(), h('h1', {}, 'Choose a new password'), h('p', { class: 'sc-muted' }, 'For your DayCasion account (the app and ScrapCasion Studio).'), pl, pass,
  h('p', { class: 'sc-small sc-muted' }, 'At least 12 characters, with upper- and lower-case letters, a number and a symbol.'), cl, pass2, err, go));
}


/** A page drawn with the one renderer, scaled to `width` px (thumbnails). Photos fill in once their links are signed. */
export function miniPage(page, width, media, index = 1) {
  const box = pageBox(page.kind, index), k = width / (box.trimW * 96 / 72);
  const { html } = renderPage(page, { index, asset: ASSET, media, editing: false });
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
  $app.replaceChildren(shell(h('div', { class: 'sc-center' }, h('div', { class: 'sc-spinner' }))));
  try { home = state.home = await rpc('dc_scrap_home', { p_include_events: true }); } catch (e) { if (e.message !== 'signed-out') $app.replaceChildren(shell(errorBox(e.message, homeView))); return; }
  if (!home.visible) {
    $app.replaceChildren(shell(h('section', { class: 'sc-card sc-narrow' }, h('h1', {}, 'ScrapCasion is coming soon'),
      h('p', {}, 'ScrapCasion Studio isn’t available for your account yet. We’ll let you know when it’s ready.'),
      h('p', { class: 'sc-muted' }, 'Invited to a Gathering? Enter the event code from your host.'),
      btn('Join a Gathering', () => { location.hash = '#/join'; }, { testid: 'join-start' }))));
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
  const gSection = gatherings.length ? h('section', { class: 'sc-section', dataset: { testid: 'gatherings' } }, h('div', { class: 'sc-section-head' }, h('h1', {}, 'Your Gatherings'),
    h('p', { class: 'sc-muted' }, 'A private scrapbook of each event you joined. Gathering scrapbooks are made here in ScrapCasion Studio on the web: no app needed.')),
    h('div', { class: 'sc-gatherings' }, gatherings.map((g) => gatheringCard(g, desk)))) : null;
  const media = home.projects.length ? await mediaResolver(await rpc('dc_scrap_media', { p_refs: home.projects.flatMap((p) => (p.cover?.els || []).filter((e) => e.t === 'photo' && e.src).map((e) => e.src)) })).catch(() => () => null) : () => null;
  for (const card of [...grid.querySelectorAll('[data-cover]'), ...(gSection ? gSection.querySelectorAll('[data-cover]') : [])]) {
    const p = home.projects.find((x) => x.id === card.dataset.cover);
    card.prepend(miniPage({ kind: 'cover', data: p.cover || {} }, 168, media));
  }
  const orders = home.orders.length ? h('section', { class: 'sc-section' }, h('h2', {}, 'Your books'), h('div', { class: 'sc-orders' }, home.orders.map(orderRow))) : null;
  $app.replaceChildren(shell(
    !desk ? h('div', { class: 'sc-note', role: 'note' }, icon('lock'), h('div', {}, h('strong', {}, 'ScrapCasion Studio is designed for a computer.'),
      h('p', {}, regular ? 'Open books.daycasion.com/studio on a desktop or laptop to create and edit scrapbooks. To review a finished proof and order your book, use ScrapCasion in the DayCasion app.'
        : 'Open books.daycasion.com/studio on a desktop or laptop to make your Gathering scrapbook.'))) : null,
    regular && !home.can_edit ? h('div', { class: 'sc-note' }, h('div', {}, h('strong', {}, 'A DayCasion Photo or Video plan is needed to create and edit scrapbooks.'), h('p', {}, 'You can still view your scrapbooks and books.'))) : null,
    home.uat ? h('div', { class: 'sc-note test' }, h('div', {}, h('strong', {}, 'Test account.'), h('p', {}, 'Payments use Stripe test mode and books go to the RPI sandbox: nothing is charged or printed.'))) : null,
    gSection,
    regular ? h('section', { class: 'sc-section' }, h('div', { class: 'sc-section-head' }, h('h1', {}, 'Your scrapbooks'),
      h('p', { class: 'sc-muted' }, 'Combine photos and stories from all your Memory Profiles. Your memories are never changed.')), grid,
      !mine.length ? h('p', { class: 'sc-muted' }, desk ? 'Start your first scrapbook: a blank book or one of our templates.' : 'You haven’t made a scrapbook yet.') : null) : null,
    orders,
    h('p', { class: 'sc-small sc-muted sc-join-more' }, 'Invited to a Gathering? ', h('a', { href: '#/join', dataset: { testid: 'join-another' } }, 'Enter an event code'))));
}
/** One Gathering: its dates, the attendee's scrapbook (or a button to start it), the deadline and upload allowance. */
function gatheringCard(g, desk) {
  const p = g.project_id ? home.projects.find((x) => x.id === g.project_id) : null;
  const used = g.uploads || {};
  const ended = !g.can_edit;
  return h('article', { class: 'sc-gathering', dataset: { testid: 'gathering' } },
    h('div', { class: 'sc-gathering-head' }, h('h2', {}, g.name), h('p', { class: 'sc-muted' }, `Event date ${fmtDay(g.event_date)}`)),
    ended ? h('div', { class: 'sc-note warn', dataset: { testid: 'gathering-ended' } }, h('div', {}, h('strong', {}, 'Your access to this Gathering scrapbook has ended.'),
      h('p', {}, g.project_started ? 'Your Gathering scrapbook and the photos you uploaded for it are being removed. Subscribe to DayCasion now to keep them.'
        : 'This Gathering has ended for your account.'))) :
      g.deadline_applies ? h('p', { class: 'sc-badge', dataset: { testid: 'gathering-deadline' } }, `You can work on it until the end of ${lastDay(g)}`) :
        h('p', { class: 'sc-badge ok' }, 'As a DayCasion subscriber, you keep this scrapbook with no deadline.'),
    used.applies ? h('p', { class: 'sc-small sc-muted', dataset: { testid: 'gathering-uploads' } }, `${used.count} of ${used.count_limit} photos uploaded`) : null,
    p ? h('div', { class: 'sc-projects' }, projectCard(p, desk)) :
      desk && g.can_edit ? h('div', { class: 'sc-row sc-gathering-go' }, btn('Start my Gathering scrapbook', () => newProject(g), { kind: 'primary', testid: 'gathering-start' })) :
        g.can_edit ? h('p', { class: 'sc-muted' }, 'Open ScrapCasion Studio on a computer to start your scrapbook.') : null,
    h('p', { class: 'sc-small sc-muted' }, 'Gathering scrapbooks are reviewed and ordered as hardcover books here in ScrapCasion Studio. Ordering is coming soon.'));
}
function errorBox(message, retry) { return h('div', { class: 'sc-card sc-narrow' }, h('p', { class: 'sc-error' }, message), btn('Try again', retry, { kind: 'primary' })); }
const proofLabel = (pr) => !pr ? 'No preview yet' : !pr.current && pr.status !== 'failed' ? 'Preview out of date' : ({ queued: 'Preview being made', generating: 'Preview being made',
  proof_ready: 'Preview ready', approved: 'Approved', failed: 'Preview failed', expired: 'Preview out of date' }[pr.status] || pr.status);
function projectCard(p, desk) {
  const menu = async (e) => {
    e.stopPropagation();
    const a = await dialog((close) => h('div', { class: 'sc-dlg' }, h('h2', {}, p.title),
      h('div', { class: 'sc-menu' }, btn('Rename', () => close('rename')), p.gathering_id ? null : btn('Make a copy', () => close('copy')), btn('Delete…', () => close('delete'), { kind: 'danger-text' }), btn('Cancel', () => close(null)))), { label: 'Scrapbook options' });
    if (a === 'rename') {
      const t = await promptText('Rename scrapbook', 'Name', p.title); if (!t) return;
      try { await rpc('dc_scrap_project_rename', { p_project_id: p.id, p_title: t }); homeView(); } catch (er) { toast(er.message, 'error'); }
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
      h('div', { class: 'sc-row' }, desk ? btn('Open', () => { location.hash = `#/p/${p.id}`; }, { kind: 'primary', testid: 'open' }) : null,
        p.proof ? btn('Preview', () => { location.hash = `#/p/${p.id}/preview`; }) : null, desk && (p.can_edit ?? home.can_edit) ? btn('', menu, { ico: 'more', title: 'More options' }) : null)));
}
function orderRow(o) {
  const st = o.format === 'ebook' ? ({ queued: 'Being prepared', generating: 'Being prepared', ready: 'Ready to read', failed: 'Couldn’t be made' }[o.status] || o.status)
    : ({ queued: o.payment === 'sponsored' ? 'Ordered: preparing print files' : 'Paid: preparing print files', generating: o.payment === 'sponsored' ? 'Ordered: preparing print files' : 'Paid: preparing print files', print_ready: 'Sent to the printer', submitted: 'At the printer', in_production: 'Being printed',
      shipped: 'Shipped', refunded: 'Refunded', cancelled: 'Cancelled by the printer: we’ll contact you', failed: 'Print files couldn’t be made: we’ll contact you' }[o.status] || o.status);
  return h('div', { class: 'sc-order' }, icon(o.format === 'ebook' ? 'book' : 'print'), h('div', {}, h('strong', {}, `${o.title || 'Scrapbook'} · ${o.format === 'ebook' ? 'eBook' : 'Printed hardcover'}`),
    h('p', { class: 'sc-muted' }, `${st}${o.shipment?.tracking?.number ? ` · tracking ${o.shipment.tracking.number}` : ''} · ${fmtDate(o.created_at)}`)));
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
      h('h2', {}, gathering ? `Your ${gathering.name} scrapbook` : 'New scrapbook'), h('label', { for: 'new-title' }, 'Name'), name, h('p', { class: 'sc-label' }, 'Start from'), grid,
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

export async function route() {
  if (recoverySession(location.hash)) { history.replaceState(null, '', location.pathname + location.search + '#/new-password'); current = location.hash; }
  const j = location.hash.match(/^#\/join(?:\/([A-Za-z0-9-]{1,20}))?$/);
  if (location.hash === '#/new-password') { if (loadSession()) newPasswordView(); else signInView('This reset link has expired. Request a new one.'); return; }
  if (location.hash === '#/forgot' && !loadSession()) { forgotView(); return; }
  if (j) {
    if (j[1] === 'register' && pendingJoin && !loadSession()) return registerView();
    if (j[1] === 'signin' && pendingJoin && !loadSession()) return signInView('', { joining: pendingJoin.info.name });
    return joinView(j[1] && !['register', 'signin'].includes(j[1]) ? j[1] : '');
  }
  if (!loadSession()) { signInView(); return; }
  const back = new URLSearchParams(location.search);
  if (['paid', 'cancelled'].includes(back.get('r'))) {
    const oid = back.get('o') || '';
    history.replaceState(null, '', location.pathname + location.hash);
    toast(back.get('r') === 'paid' ? 'Thank you. Your payment was received and your order is being prepared.' : 'No payment was made.', back.get('r') === 'paid' ? '' : 'error');
    // the payment confirmation (Stripe's webhook) usually arrives within seconds
    for (let i = 0; i < 4 && back.get('r') === 'paid'; i++) {
      try {
        const home = state.home = await rpc('dc_scrap_home', { p_include_events: true });
        const p = (home.orders || []).find((x) => x.id === oid)?.project_id;
        if (p) { location.hash = `#/p/${p}/preview`; return; }
      } catch (e) { break; }
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
  const m = location.hash.match(/^#\/p\/([0-9a-f-]{36})(\/preview)?$/);
  if (m && m[2]) { const { previewView } = await import('./preview.js?v=6b6bf8c57e'); return previewView(m[1], $app); }
  if (m) {
    if (!isDesktop()) { location.hash = '#/'; return; }
    const { editorView } = await import('./editor.js?v=6b6bf8c57e'); return editorView(m[1], $app);
  }
  return homeView();
}
let current = location.hash;
window.addEventListener('hashchange', async () => {
  if (window.__scLeave && !(await window.__scLeave())) { history.replaceState(null, '', current); return; }
  current = location.hash; route();
});
route();
