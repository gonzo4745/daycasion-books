// ScrapCasion Studio: the Account page (#/account, phones and computers) and the Gathering status lines on the home
// page. Web-only accounts (people who joined a Gathering here and never installed the app) see who they are, whether
// their email is confirmed, their DayCasion plan, each Gathering with its access end (in the event's time zone) and
// what happens after it, how to keep their Gathering scrapbooks (subscribe in the DayCasion app with the same email:
// there is no purchase on the web), and "Delete my account".
// Everything comes from what the server already returns: dc_scrap_home (Gatherings, notices, orders), dc_account_email_status,
// dc_account_plan (the app's plan read), dc_gathering_studio_info / dc_gathering_order_options (sponsored book), and
// dc_keepsake_my_keepsakes (books on their way). Deleting calls the existing delete-account function exactly as the
// app does (POST {confirm: 'DELETE'} with the member's own sign-in); its protections and refusals are the server's.
import { h, btn, icon, toast, fmtDate } from './ui.js?v=133ae49ed0';
import { rpc, authed, signOut, currentEmail } from './api.js?v=133ae49ed0';
import { shell, state, lastDay } from './app.js?v=133ae49ed0';
import { verifyEmailBox } from './gorder.js?v=133ae49ed0';
import { Doc } from './doc.js?v=133ae49ed0';
import { formatBlock, headLine, isGifting, isGift } from './formats.js?v=133ae49ed0'; // Round 4: formats, Corporate Gifting; Round 8: ScrapCasion gifts
import { standaloneOn, allowanceInfo, keepDays } from './standalone.js?v=133ae49ed0';

const LEGAL_DELETE = 'https://legal.daycasion.com/delete-account.html';
const SUPPORT = 'info@daycasion.com';
// The cleanup grace after a Gathering's access ends (app_config.gatherings.cleanup_after_hours, the setting the cleanup
// uses): dc_scrap_home gives it with each Gathering (cleanup_grace_hours, and cleanup_at: when its content is removed).
// An older server without them: the hours its notice states, else the default.
const GRACE_DEFAULT_H = 24;
/** Round 7 (owner decision): ordering closes at the end of the access window; the grace after it is cleanup only. */
export const ORDER_CUTOFF = (last, hours) => `Ordering closes at the end of ${last} too: approve and order your book by then. The ${hours} hours after that are only for removing the scrapbook; books can’t be ordered then.`;
const DAY = 86400000;

// ---- dates in the event's time zone -------------------------------------------------------------------------------
export function tzLabel(tz, at = new Date()) {
  for (const timeZoneName of ['longGeneric', 'long']) {
    try { const p = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName }).formatToParts(at).find((x) => x.type === 'timeZoneName'); if (p) return p.value; }
    catch (e) { /* older browsers */ }
  }
  return tz || '';
}
const whenIn = (ms, tz) => new Date(ms).toLocaleString(undefined, { year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: tz });
const dayIn = (ms, tz) => new Date(ms).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric', timeZone: tz });
/** The grace (hours) after access ends: the server's (per Gathering), else what its notice states, else the default. */
export const graceHours = (g) => {
  if (Number.isFinite(g?.cleanup_grace_hours)) return g.cleanup_grace_hours;
  const home = state.home || {};
  for (const n of [g?.notice, ...(home.gatherings || []).map((x) => x.notice), ...(home.ended_gatherings || []).map((x) => x.notice)]) {
    const m = /removed (\d+) hours later/.exec(n || ''); if (m) return Number(m[1]); // every Gathering uses the same setting
  }
  return GRACE_DEFAULT_H;
};
const endMs = (g) => Date.parse(g.access_ends_at);
/** "the end of December 28, 2026 (Central Time)" */
const endText = (g) => `the end of ${lastDay(g)} (${tzLabel(g.time_zone, new Date(endMs(g) - 1000))})`;
const graceEnd = (g) => (g.cleanup_at && Number.isFinite(Date.parse(g.cleanup_at)) ? Date.parse(g.cleanup_at) : endMs(g) + graceHours(g) * 3600000);
/** Corporate events (an employer, its event organiser, a sponsored hardcover) and family Gatherings (a host; books paid
 *  by card) are worded for what they are; an older server without event_type gets the neutral wording. */
const contactText = (g) => `If you think this is a mistake, please contact ${isGift(g) ? 'info@daycasion.com' : g.event_type === 'corporate' ? 'your company’s event organiser' : 'your host'}.`;
/** Round 8: a ScrapCasion gift's scrapbook is the recipient's "gift scrapbook" (never a Gathering's). */
const gw = (g) => (isGift(g) ? 'gift scrapbook' : 'Gathering scrapbook');
const kindText = (g) => (isGifting(g) ? '' : g.event_type === 'corporate' ? 'Corporate event · ' : g.event_type === 'family' ? 'Family Gathering · ' : '');
const graceText = (g) => `${whenIn(graceEnd(g), g.time_zone)} (${tzLabel(g.time_zone, new Date(graceEnd(g)))})`;
const daysLeft = (g) => Math.max(0, Math.ceil((endMs(g) - Date.now()) / DAY));
const expired = (g) => g.member_status === 'active' && g.open === false && g.deadline_applies !== false;
/** A member KEPT after the Gathering's window ('retained': a subscriber, comp or protected account at cleanup) whose
 *  plan has since ended (account audit D). The existing DayCasion policy: the account is read-only, nothing is
 *  deleted; renew to edit again. Never "being removed". The database decides (dc_scrap_home(true) read_only, from
 *  dc_gathering_read_only); an older server without the field: the same rule worked out here. */
export const lapsedRetained = (g, home) => (typeof g.read_only === 'boolean' ? g.read_only
  : g.member_status === 'retained' && !(home?.subscriber === true || g.deadline_applies === false));
export const READ_ONLY_TEXT = 'Your DayCasion subscription has ended, so your Gathering scrapbook is read-only: it’s kept, and you can still view it and download its photos. Nothing is deleted. Renew in the DayCasion app with this email to edit it again.';
/** The read-only explanation: the server's notice for this member when it gives one, else the default wording. */
export const readOnlyText = (g) => (g.read_only === true && g.notice ? `${g.notice} Nothing is deleted.` : READ_ONLY_TEXT);
const subscribeText = (g, email) => `To keep your Gathering scrapbooks after ${endText(g)}, subscribe in the DayCasion app using this same email (${email}).`;
const storesText = 'Get DayCasion from the App Store (iPhone and iPad) or Google Play (Android), sign in with this email and choose a Photo or Video plan. There’s nothing to buy here on the web.';

// ---- the sponsored hardcover (corporate events): availability and deadline, as the server reports them ----------
const sponsorCache = new Map(); // gathering + order -> { at, p: Promise<{corporate, employer, state, deadline} | null> } (a few seconds)
export function sponsorInfo(g, home) {
  if (g.member_status === 'removed') return Promise.resolve(null);
  if (g.event_type === 'family') return Promise.resolve({ corporate: false }); // no sponsored book at family Gatherings
  // the book's order: its current preview, else the book already ordered from it (its print order)
  const orderId = (g.project_id && ((home.projects || []).find((p) => p.id === g.project_id)?.proof?.order_id
    || (home.orders || []).find((o) => o.project_id === g.project_id && o.stage === 'print')?.id)) || '';
  const key = `${g.id}:${orderId}`;
  const hit = sponsorCache.get(key);
  if (hit && Date.now() - hit.at < 5000) return hit.p;
  const p = (async () => {
    const info = await rpc('dc_gathering_studio_info', { p_gathering: g.id }).catch(() => null);
    if (!info || info.event_type !== 'corporate') return info ? { corporate: false } : null;
    let st = null, deadline = g.access_ends_at;
    if (orderId) {
      const o = await rpc('dc_gathering_order_options', { p_order_id: orderId }).catch(() => null);
      if (o?.sponsored) { st = o.sponsored.state; deadline = o.sponsored.deadline || deadline; }
    }
    if (!st && Date.parse(deadline) <= Date.now()) st = 'expired';
    return { corporate: true, gift: isGift(info), employer: info.employer_name, state: st, deadline };
  })();
  sponsorCache.set(key, { at: Date.now(), p });
  return p;
}
/** One line about the sponsored hardcover (null when the event has none or nothing is left to say). */
function sponsorLine(g, s) {
  if (!s?.corporate) return null;
  const who = s.employer || 'Your company';
  const by = `the end of ${dayIn(Date.parse(s.deadline) - 1000, g.time_zone)} (${tzLabel(g.time_zone, new Date(Date.parse(s.deadline) - 1000))})`;
  // Round 8: a ScrapCasion gift (printing and standard shipping included; no company, no offer "for everyone")
  if (s.gift) return ({
    redeemed: 'Your gift hardcover is ordered.',
    expired: `Your gift hardcover could be ordered until ${by}. That time has passed.`,
  }[s.state] || `Your gift includes one printed hardcover with standard shipping: there’s nothing to pay. Approve your final proof and confirm your shipping address by ${by} to receive it.`);
  const t = {
    redeemed: 'Your sponsored hardcover is ordered.',
    expired: `The sponsored hardcover could be ordered until ${by}. That offer has ended for everyone, subscribers included.`,
    all_claimed: 'All sponsored hardcovers for this Gathering have been claimed.',
    not_active: `${who}’s sponsored books aren’t available to order yet. If they become available, order yours by ${by}.`,
    available: `${who} is covering one printed hardcover for you. Approve your final proof and confirm your shipping address by ${by} to receive it. This offer ends then for everyone, subscribers included.`,
  }[s.state] || `${who} is covering one printed hardcover for each attendee while sponsored books last. Approve your book and confirm your shipping address by ${by} to receive yours. This offer ends then for everyone, subscribers included.`;
  return t;
}
function fillSponsor(el, g, home) {
  sponsorInfo(g, home).then((s) => { const t = sponsorLine(g, s); if (t) { el.textContent = t; el.hidden = false; } }).catch(() => {});
  return el;
}

/** The status block of a Gathering on the home page: open (deadline, days left, how to keep it, the sponsored book),
 *  kept by a subscription, ended (why, what remains), or removed by the organiser. */
export function gatheringStatus(g, home) {
  const sub = home.subscriber === true || g.deadline_applies === false;
  const sponsor = fillSponsor(h('p', { class: 'sc-small', hidden: true, dataset: { testid: 'gathering-sponsored' } }), g, home);
  if (g.member_status === 'removed') {
    return h('div', { class: 'sc-note warn', dataset: { testid: 'gathering-removed' } }, h('div', {},
      h('strong', {}, isGift(g) ? 'Your access to this ScrapCasion gift was removed.' : `Your access to ${g.name} was removed by the organiser.`),
      h('p', {}, 'Books you’ve already ordered aren’t affected: they’re printed and shipped as usual and stay under Your books.'),
      g.project_started && !sub && g.access_ends_at ? h('p', {}, `Your ${gw(g)} and the photos you uploaded for it can’t be opened any more. They’re removed from ${graceText(g)}${isGift(g) ? '' : ', as for every attendee,'} unless you subscribe to DayCasion in the app with this email before then.`) : null,
      g.project_started && sub ? h('p', {}, `Your DayCasion subscription keeps your ${gw(g)} and its photos.`) : null,
      h('p', { class: 'sc-small sc-muted', dataset: { testid: 'gathering-contact' } }, contactText(g))));
  }
  if (lapsedRetained(g, home)) {
    return h('div', { class: 'sc-note', dataset: { testid: 'gathering-read-only' } }, h('div', {},
      h('strong', {}, 'Read-only: your Gathering scrapbook is kept.'), h('p', { dataset: { testid: 'gathering-read-only-text' } }, readOnlyText(g)),
      h('p', {}, 'Books you’ve already ordered aren’t affected and stay under Your books.'), sponsor));
  }
  if (!g.can_edit || expired(g)) {
    return h('div', { class: 'sc-note warn', dataset: { testid: 'gathering-ended' } }, h('div', {},
      h('strong', {}, `Your access to this ${gw(g)} has ended.`),
      g.access_ends_at ? h('p', { dataset: { testid: 'gathering-ended-why' } }, isGift(g) ? `Your gift’s time to make and order your book ended at ${endText(g)}.` : `Access for attendees without a DayCasion subscription ended at ${endText(g)}.`) : null,
      h('p', {}, g.project_started ? `Your ${gw(g)} and the photos you uploaded for it are being removed${g.access_ends_at && graceEnd(g) > Date.now() ? ` from ${graceText(g)}` : ''}. Subscribe to DayCasion now in the app, with this email, to keep them.`
        : isGift(g) ? 'This gift has ended for your account.' : 'This Gathering has ended for your account.'),
      h('p', {}, 'Books you’ve already ordered aren’t affected: they’re printed and shipped as usual and stay under Your books.'),
      sponsor));
  }
  if (!g.deadline_applies || sub) {
    return h('div', {}, h('p', { class: 'sc-badge ok', dataset: { testid: 'gathering-kept' } }, 'As a DayCasion subscriber, you keep this scrapbook with no deadline.'), sponsor);
  }
  const n = daysLeft(g);
  return h('div', {}, h('p', { class: 'sc-badge', dataset: { testid: 'gathering-deadline' } }, `You can work on it until the end of ${lastDay(g)} (${tzLabel(g.time_zone, new Date(endMs(g) - 1000))}) · ${n === 1 ? '1 day' : `${n} days`} left`),
    h('p', { class: 'sc-small sc-muted', dataset: { testid: 'gathering-keep' } }, `After that, your ${gw(g)} and its photos are removed ${graceHours(g)} hours later unless you subscribe in the DayCasion app with this email. See Account for details.`),
    // Round 7: ordering closes at the window end; the grace after it is for the removal only
    h('p', { class: 'sc-small sc-muted', dataset: { testid: 'gathering-order-cutoff' } }, ORDER_CUTOFF(lastDay(g), graceHours(g))),
    sponsor);
}

/** Gatherings whose content was cleaned up after access ended: what was removed and when (the home page). */
export function endedGatherings(home) {
  const list = home.ended_gatherings || [];
  if (!list.length) return null;
  return h('section', { class: 'sc-section', dataset: { testid: 'ended-gatherings' } }, h('h2', {}, 'Ended Gatherings'),
    h('div', { class: 'sc-gatherings' }, list.map((g) => h('article', { class: 'sc-gathering', dataset: { testid: 'gathering-cleaned' } },
      h('div', { class: 'sc-gathering-head' }, h('h2', {}, g.name), g.event_date ? h('p', { class: 'sc-muted' }, `Event date ${dayIn(Date.parse(`${g.event_date}T12:00:00Z`), 'UTC')}`) : null),
      h('p', {}, g.notice || 'Access to this Gathering has ended.'),
      g.cleaned_at ? h('p', { class: 'sc-small sc-muted' }, `Your Gathering scrapbook and the photos you uploaded for it were removed on ${whenIn(Date.parse(g.cleaned_at), g.time_zone)} (${tzLabel(g.time_zone, new Date(g.cleaned_at))}). Books you ordered aren’t affected and stay under Your books.`) : null))));
}

// ---- the Account page --------------------------------------------------------------------------------------------
const OPEN_PRINT = (o) => o && o.stage === 'print' && !['shipped', 'cancelled', 'refunded', 'expired'].includes(o.status);
function planText(plan, home) {
  if (plan && plan.source === 'comp') return { kind: 'comp', title: `Complimentary DayCasion account${plan.tier ? ` (${plan.tier === 'video' ? 'Video' : 'Photo'} plan)` : ''}`,
    text: 'Your account is protected: your memories and your Gathering scrapbooks are kept with no deadline. There’s nothing to buy.' };
  if (plan && plan.has_access) return { kind: 'sub', title: `DayCasion ${plan.tier === 'video' ? 'Video' : plan.tier === 'photo' ? 'Photo' : ''} subscription: active`.replace('  ', ' '),
    text: `${plan.expires_at ? `${plan.will_renew === false ? 'Ends' : 'Renews'} ${fmtDate(plan.expires_at)}. ` : ''}Your Gathering scrapbooks are kept with no deadline while your subscription is active. Manage or cancel it in the App Store or Google Play, wherever you subscribed.` };
  if (!plan && home?.subscriber) return { kind: 'sub', title: 'DayCasion plan: active', text: 'Your Gathering scrapbooks are kept with no deadline while your plan is active.' };
  if (standaloneOn(home) && home.standalone.active) return { kind: 'none', title: 'No DayCasion subscription', text: `You can make scrapbooks and order printed hardcovers here in ScrapCasion Studio without a subscription (each scrapbook has ${keepDays(home)} days from when you create it to be completed and ordered), and use it for your Gatherings during each Gathering’s access period.` };
  return { kind: 'none', title: 'No DayCasion subscription', text: 'You can use ScrapCasion Studio for your Gatherings during each Gathering’s access period.' };
}

export async function accountView($app) {
  $app.replaceChildren(shell(h('div', { class: 'sc-center' }, h('div', { class: 'sc-spinner' }))));
  let home, email, plan = null, keepsakes = [];
  try {
    [home, email] = await Promise.all([rpc('dc_scrap_home', { p_include_events: true }), rpc('dc_account_email_status')]);
    state.home = home;
  } catch (e) {
    if (e.message === 'signed-out') return;
    $app.replaceChildren(shell(h('div', { class: 'sc-card sc-narrow' }, h('p', { class: 'sc-error' }, e.message), btn('Try again', () => accountView($app), { kind: 'primary' }))));
    return;
  }
  [plan, keepsakes] = await Promise.all([rpc('dc_account_plan').catch(() => null), rpc('dc_keepsake_my_keepsakes').catch(() => [])]);
  if (location.hash !== '#/account') return; // another page was opened meanwhile
  const addr = email?.email || currentEmail();
  const gatherings = home.gatherings || [];
  const p = planText(plan, home);
  const protectedPlan = p.kind !== 'none';

  // who you are
  const who = h('section', { class: 'sc-card sc-acct', dataset: { testid: 'acct-who' } }, h('h2', {}, 'Your account'),
    h('p', {}, 'Signed in as ', h('strong', { dataset: { testid: 'acct-email' } }, addr)),
    email?.verified ? h('p', { class: 'sc-badge ok', dataset: { testid: 'acct-verified' } }, 'Email confirmed')
      : h('div', {}, h('p', { class: 'sc-badge', dataset: { testid: 'acct-unverified' } }, 'Email not confirmed yet'),
        h('p', { class: 'sc-small sc-muted' }, 'A confirmed email is needed to join a Gathering, order a sponsored book and pay for a Gathering book.'),
        verifyEmailBox(() => accountView($app), { intro: 'We’ll email you a 6-digit code to confirm this is your email address.' })),
    h('p', { class: 'sc-small sc-muted' }, 'This is your DayCasion account: the same email and password work in the DayCasion app.'));

  // the plan
  const planCard = h('section', { class: 'sc-card sc-acct', dataset: { testid: 'acct-plan', plan: p.kind } }, h('h2', {}, 'Your DayCasion plan'),
    h('p', {}, h('strong', { dataset: { testid: 'acct-plan-title' } }, p.title)), h('p', { dataset: { testid: 'acct-plan-text' } }, p.text),
    allowanceInfo(home) ? h('p', { class: 'sc-small', dataset: { testid: 'acct-standalone-allowance' } }, allowanceInfo(home).text) : null);

  // Gatherings
  const gCards = gatherings.map((g) => {
    const s = h('p', { class: 'sc-small', hidden: true, dataset: { testid: 'acct-sponsored' } });
    fillSponsor(s, g, home);
    let body;
    if (g.member_status === 'removed') body = [h('p', { dataset: { testid: 'acct-g-removed' } }, `${isGift(g) ? 'Your access to this ScrapCasion gift was removed.' : `Your access to ${g.name} was removed by the organiser.`} Books you’ve already ordered aren’t affected.`),
      h('p', { class: 'sc-small sc-muted' }, contactText(g))];
    // (a lapsed retained member's Gathering has no deadline any more, but it is read-only, not "kept by a subscription")
    else if (lapsedRetained(g, home)) body = [h('p', { dataset: { testid: 'acct-g-read-only' } }, readOnlyText(g))];
    else if (protectedPlan || g.deadline_applies === false) body = [h('p', { class: 'sc-badge ok', dataset: { testid: 'acct-g-kept' } }, p.kind === 'comp' ? 'Protected by your complimentary account: kept with no deadline' : 'Kept with no deadline by your DayCasion subscription'),
      g.access_ends_at ? h('p', { class: 'sc-small sc-muted' }, `Attendees without a subscription have access until ${endText(g)}.`) : null];
    else if (!g.can_edit || expired(g)) body = [h('p', { dataset: { testid: 'acct-g-ended' } }, `Access ended at ${endText(g)}.`),
      g.notice ? h('p', { class: 'sc-small' }, g.notice) : null,
      graceEnd(g) > Date.now() && g.project_started ? h('p', { dataset: { testid: 'acct-g-subscribe' } }, `To keep your ${gw(g)}, subscribe in the DayCasion app using this same email (${addr}) before ${graceText(g)}. ${storesText}`) : null];
    else body = [h('p', { dataset: { testid: 'acct-g-access' } }, `Access until ${endText(g)}: ${daysLeft(g) === 1 ? '1 day' : `${daysLeft(g)} days`} left.`),
      h('p', { dataset: { testid: 'acct-g-grace' } }, `Your ${gw(g)} and the photos you uploaded for it are removed ${graceHours(g)} hours later, from ${graceText(g)}. Books can’t be ordered in those hours: ordering closes at ${endText(g)}.`),
      h('p', { dataset: { testid: 'acct-g-subscribe' } }, isGift(g) ? `To keep your gift scrapbook after ${endText(g)}, subscribe in the DayCasion app using this same email (${addr}).` : subscribeText(g, addr), ' ', storesText)];
    return h('article', { class: 'sc-acct-g', dataset: { testid: 'acct-gathering' } }, h('h3', {}, g.name),
      h('p', { class: 'sc-small sc-muted', dataset: { testid: 'acct-g-meta' } }, `${isGift(g) ? '' : kindText(g)}${headLine(g)} · times in ${tzLabel(g.time_zone)}`), ...body,
      formatBlock(g, { where: 'acct' }), // in person / virtual / hybrid (attendance, meeting link), gifting (occasion line)
      g.event_type === 'family' && g.member_status !== 'removed' ? h('p', { class: 'sc-small sc-muted', dataset: { testid: 'acct-g-family' } }, 'Your printed Gathering hardcover and any extra copies are ordered and paid for by card here in ScrapCasion Studio.') : null, s);
  });
  const ended = (home.ended_gatherings || []).map((g) => h('article', { class: 'sc-acct-g', dataset: { testid: 'acct-gathering-cleaned' } }, h('h3', {}, g.name),
    h('p', {}, g.notice || 'Access to this Gathering has ended.'),
    g.cleaned_at ? h('p', { class: 'sc-small sc-muted' }, `Removed on ${whenIn(Date.parse(g.cleaned_at), g.time_zone)}.`) : null));
  const giftsOnly = gatherings.length > 0 && gatherings.every(isGift) && !(home.ended_gatherings || []).length; // Round 8
  const gSection = h('section', { class: 'sc-card sc-acct', dataset: { testid: 'acct-gatherings' } }, h('h2', {}, giftsOnly ? (gatherings.length === 1 ? 'Your ScrapCasion gift' : 'Your ScrapCasion gifts') : 'Your Gatherings'),
    gCards.length || ended.length ? [...gCards, ...ended] : h('p', { class: 'sc-muted', dataset: { testid: 'acct-no-gatherings' } }, 'You haven’t joined a Gathering.'),
    gCards.length && !protectedPlan ? h('p', { class: 'sc-small sc-muted' }, 'Books you’ve already ordered are never affected when access ends.',
      giftsOnly ? ' Your gift hardcover can only be ordered until the date shown above, also with a DayCasion subscription.'
        : gatherings.some((g) => g.event_type !== 'family') ? ' A sponsored hardcover can only be ordered until the end of its Gathering’s access period, for everyone, subscribers included.' : '') : null);

  // books on their way (deleting the account no longer cancels or removes them: the database keeps paid and printing
  // orders, detached from the account, so they are still delivered)
  const seen = new Set(), open = [];
  for (const o of [...(home.orders || []), ...(Array.isArray(keepsakes) ? keepsakes : [])]) if (!seen.has(o.id) && OPEN_PRINT(o)) { seen.add(o.id); open.push(o); }

  $app.replaceChildren(shell(h('div', { class: 'sc-account', dataset: { testid: 'account' } },
    h('div', { class: 'sc-section-head' }, h('h1', {}, 'Account'), h('p', { class: 'sc-small' }, h('a', { href: '#/' }, 'Back to my scrapbooks'))),
    who, planCard, gSection, deleteSection($app, { email: addr, open, plan: p }))));
}

/** "Delete my account": two steps in the page (what happens, then type DELETE), the existing delete-account function,
 *  the outcome in plain English; signs out after a deletion. */
function deleteSection($app, { email, open, plan }) {
  const box = h('section', { class: 'sc-card sc-acct sc-danger-zone', dataset: { testid: 'acct-delete' } }, h('h2', {}, 'Delete my account'));
  const intro = () => {
    box.replaceChildren(...[h('h2', {}, 'Delete my account'),
      h('p', {}, 'Deleting your DayCasion account permanently removes your sign-in and everything in it: your Gathering scrapbooks and uploaded photos, your ScrapCasion scrapbooks, and, if you also use the DayCasion app, your memory profiles, memories, photos, videos, Life Stories and Year in Review movies. It can’t be undone.'),
      plan.kind === 'sub' ? h('p', { class: 'sc-note warn', dataset: { testid: 'acct-delete-sub' } }, 'Deleting your account doesn’t cancel an App Store or Google Play subscription. Cancel it first in your Apple account or in Google Play so you aren’t charged again.') : null,
      h('p', { class: 'sc-small' }, 'Want a copy of your memories first? Use Download My Data in the DayCasion app before deleting. ', h('a', { href: LEGAL_DELETE, target: '_blank', rel: 'noopener noreferrer' }, 'What is deleted and what may remain')),
      open.length ? h('div', { class: 'sc-note', role: 'note', dataset: { testid: 'acct-delete-order-note' } }, h('div', {},
        h('strong', {}, `You have ${open.length === 1 ? 'a printed book' : `${open.length} printed books`} on the way.`),
        h('p', {}, `Your order will still be delivered if you delete your account. Order and payment records are kept for accounting without your personal details. The shipping address is kept only while it’s needed to deliver ${open.length === 1 ? 'it' : 'them'} and handle any delivery problem.`))) : null,
      btn('Delete my account…', () => confirmStep(), { kind: 'danger', testid: 'acct-delete-start' })].filter(Boolean));
  };
  const confirmStep = () => {
    const input = h('input', { type: 'text', id: 'acct-delete-word', autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, maxlength: 20, placeholder: 'DELETE', dataset: { testid: 'acct-delete-word' } });
    const err = h('p', { class: 'sc-error', role: 'alert', dataset: { testid: 'acct-delete-error' } });
    const go = btn('Delete permanently', null, { kind: 'danger', testid: 'acct-delete-confirm', disabled: true }); go.type = 'submit';
    input.addEventListener('input', () => { go.disabled = input.value.trim() !== 'DELETE'; err.textContent = ''; });
    // Enter with anything but DELETE explains (the disabled button would otherwise make Enter do nothing)
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && input.value.trim() !== 'DELETE') { e.preventDefault(); err.textContent = 'Type DELETE in capital letters to confirm. Nothing has been deleted.'; } });
    const form = h('form', { class: 'sc-delete-confirm', noValidate: true, onsubmit: async (e) => {
      e.preventDefault(); err.textContent = '';
      if (input.value.trim() !== 'DELETE') { err.textContent = 'Type DELETE in capital letters to confirm. Nothing has been deleted.'; input.focus(); return; }
      go.disabled = true; cancel.disabled = true; input.disabled = true; err.textContent = '';
      const status = h('p', { class: 'sc-muted', dataset: { testid: 'acct-delete-busy' } }, 'Deleting your account…'); form.append(status);
      const out = await deleteNow();
      status.remove();
      if (out.ok) return deletedView($app, email);
      err.textContent = out.message; go.disabled = false; cancel.disabled = false; input.disabled = false;
    } },
    h('p', {}, h('strong', {}, 'Delete your account permanently?')),
    h('p', {}, `This deletes the DayCasion account ${email} and everything in it. This can’t be undone.`),
    h('label', { for: 'acct-delete-word' }, 'Type DELETE to confirm'), input, err,
    h('div', { class: 'sc-row wrap' }));
    const cancel = btn('Cancel', () => { intro(); toast('Nothing was deleted.'); }, { testid: 'acct-delete-cancel' });
    form.lastChild.append(cancel, go);
    box.replaceChildren(h('h2', {}, 'Delete my account'), form);
    input.focus();
  };
  intro();
  return box;
}
async function deleteNow() {
  let r;
  try { r = await authed('/functions/v1/delete-account', { method: 'POST', body: { confirm: 'DELETE' } }); }
  catch (e) { return { ok: false, message: e.message === 'signed-out' ? 'Please sign in again, then try again.' : 'We couldn’t reach DayCasion. Check your connection and try again.' }; }
  if (r.ok && r.data?.deleted) return { ok: true };
  if (r.offline) return { ok: false, message: 'We couldn’t reach DayCasion. Check your connection and try again. Nothing has been deleted.' };
  const code = r.data?.error;
  if (code === 'account_protected') return { ok: false, message: `This account is protected and can’t be deleted here. Nothing has been deleted. If you need help, contact DayCasion support at ${SUPPORT}.` };
  if (code === 'confirmation_required') return { ok: false, message: 'Type DELETE in capital letters to confirm. Nothing has been deleted.' };
  if (r.status === 401) return { ok: false, message: 'Please sign in again, then try again.' };
  return { ok: false, message: `${r.data?.message || 'Your account could not be deleted.'} Please try again. If it keeps happening, contact ${SUPPORT}.`.replace('Please try again. Please try again.', 'Please try again.') };
}
function deletedView($app, email) {
  for (const id of Doc.journals()) Doc.dropJournal(id); // unsaved scrapbook changes on this computer belong to the deleted account
  if (window.__scDoc) { window.__scDoc.stopped = true; window.__scDoc.dispose?.(); }
  state.home = null;
  history.replaceState(null, '', location.pathname + '#/');
  signOut('Your account has been deleted.');
  $app.replaceChildren(h('div', { class: 'sc-center sc-signin-wrap' }, h('section', { class: 'sc-card sc-signin', dataset: { testid: 'acct-deleted' } },
    icon('check', 28), h('h1', {}, 'Your account has been deleted'),
    h('p', {}, `The DayCasion account ${email} is closed and you’ve been signed out. Your scrapbooks, photos and other data are being removed now; we’ll email you when everything is gone.`),
    h('p', { class: 'sc-small sc-muted' }, 'Deleting your account doesn’t cancel an App Store or Google Play subscription: cancel it there if you had one.'),
    h('p', { class: 'sc-small' }, h('a', { href: LEGAL_DELETE, target: '_blank', rel: 'noopener noreferrer' }, 'Account & Data Deletion policy')))));
}
