// ScrapCasion Studio: the preview. The pages shown are images made from the book's print files (the same files the
// DayCasion app shows for the final approval and RPI prints), so what you see here is what will be printed.
// Section 6 Phase 3: until the book is paid for or placed, the pages carry a repeated "PREVIEW" watermark (screen
// copies); afterwards the server names the clean proof (clean_manifest_path) and the same pages show without it. The
// print files themselves are never shown or downloadable; page links are short-lived (PAGE_LINK_S).
// Anything that needs attention (a photo that may print soft, text that doesn't fit its box, an item near the edge
// that may be trimmed, blank pages added) is listed with its page. Regular scrapbooks are approved and ordered in the
// app; Gathering scrapbooks are approved and ordered here (gorder.js).
import { h, btn, icon, toast, money, fmtDate } from './ui.js?v=4568448c15';
import { rpc, signed, linkOf } from './api.js?v=4568448c15';
import { isDesktop, state } from './app.js?v=4568448c15';
import { gatheringPanel } from './gorder.js?v=4568448c15';
import { standalonePanel, standaloneWeb, standaloneWindow } from './standalone.js?v=4568448c15';
import { DEDICATION_LABEL } from './formats.js?v=4568448c15';
import { sizeOf } from './scrap/catalog.js?v=4568448c15';

const WARN = {
  photo_soft: (w) => `A photo may print slightly soft (about ${w.ppi} pixels per inch). A larger version of the photo, or a smaller photo box, prints sharper.`,
  photo_blurry: (w) => `A photo will print blurry (about ${w.ppi} pixels per inch). Make its box smaller or use a larger photo.`,
  text_overflow: () => 'Some text doesn’t fit its box and is cut off. Make the box bigger or the text smaller.',
  near_edge: () => 'Text or a sticker is close to the edge of the page and may be trimmed. Move it inside the dotted safe line.',
  logo_overlap: (w) => w.kind === 'text' ? 'Text on the front cover is under the area at the top where your company’s logo prints. Move the text away from the logo area in the editor, then make a new preview: this book can’t be approved until then.'
    : 'Something on the front cover is under the area at the top where your company’s logo prints, so the logo will cover it. You can move it in the editor.',
  blank_pages_added: (w) => `${w.count} blank page${w.count === 1 ? ' was' : 's were'} added at the end: printed books have at least 20 pages and an even number of pages.`
    + (blankShown ? ` ${w.count === 1 ? 'It is' : 'They are'} shown at the end of this preview.` : ''),
};
// printed pages (the preview's images): with a corporate dedication page (printed page 1, added automatically) the
// member's page k is printed page k + 1, and is named "Page k" as in the editor
let dedicated = false;
let blankShown = false; // Section 7: the preview includes the blank pages added at the end (standalone books)
const pageName = (p) => (p == null ? '' : p === 0 ? 'Cover' : dedicated && p === 1 ? DEDICATION_LABEL : `Page ${dedicated ? p - 1 : p}`);
// waiting for a preview: every 3 s; after 10 minutes "taking longer than usual" (with Check again) and every 15 s;
// after 30 minutes polling stops (Check again starts it again). Checking only reads the same preview (dc_scrap_proof):
// it never asks for a new one. window.__scPreviewTiming overrides these for tests.
const PAGE_LINK_S = 600; // proof page links: 10 minutes (signed again before they run out)
const TIMING = () => ({ fast: 3000, slow: 15000, slowAfter: 10 * 60000, stopAfter: 30 * 60000, ...(window.__scPreviewTiming || {}) });

export async function previewView(projectId, $app) {
  let stopped = false; dedicated = false;
  window.__scLeave = async () => { stopped = true; window.__scLeave = null; return true; };
  const wrap = h('div', { class: 'sc-preview' });
  const topBar = h('header', { class: 'sc-ed-top' }, btn('', () => { location.hash = isDesktop() ? `#/p/${projectId}` : '#/'; }, { ico: 'back', title: isDesktop() ? 'Back to the editor' : 'Back', testid: 'back' }),
    h('strong', { class: 'sc-title-btn' }, 'Preview'), h('div', { class: 'sc-spacer' }));
  $app.replaceChildren(h('div', { class: 'sc-editor' }, topBar, wrap));
  const busy = (text) => wrap.replaceChildren(h('div', { class: 'sc-center sc-col' }, h('div', { class: 'sc-spinner' }), h('p', { dataset: { testid: 'preview-status' } }, text)));
  busy('Opening…');
  let home;
  try { home = state.home = await rpc('dc_scrap_home', { p_include_events: true }); } catch (e) { wrap.replaceChildren(h('p', { class: 'sc-error' }, e.message)); return; }
  const project = (home.projects || []).find((p) => p.id === projectId);
  if (!project) { wrap.replaceChildren(h('div', { class: 'sc-card sc-narrow' }, h('p', {}, 'This scrapbook isn’t available.'))); return; }
  topBar.querySelector('.sc-title-btn').textContent = `Preview · ${project.title}`;

  async function makeNew() {
    busy('Saving your latest changes…');
    try {
      const p = await rpc('dc_scrap_project_get', { p_project_id: projectId });
      const r = await rpc('dc_scrap_proof_request', { p_project_id: projectId, p_revision: p.revision });
      return r.order_id;
    } catch (e) {
      wrap.replaceChildren(h('div', { class: 'sc-card sc-narrow' }, h('h2', {}, 'The preview couldn’t be made'), h('p', { class: 'sc-error', dataset: { testid: 'preview-error' } }, e.message),
        btn('Back to the editor', () => { location.hash = `#/p/${projectId}`; }, { kind: 'primary' })));
      return null;
    }
  }
  // the current preview (being made, ready or approved); else a new one (an unchanged design reuses its preview);
  // where nothing can be made (phone, no plan) the latest one, marked out of date
  const pr = project.proof;
  const canEdit = project.can_edit ?? home.can_edit;
  const web = !!project.gathering_id; // a Gathering scrapbook: approved and ordered here (web), never in the app
  const sweb = !web && standaloneWeb(project, home); // standalone ScrapCasion (switch on, eligible): approved and bought here too
  let orderId = null;
  // a Gathering book that was already ordered: that book (its status, tracking and extra copies) unless the
  // scrapbook was changed since and a new preview is current
  let ordered = null;
  if ((web || sweb) && !(pr && pr.current && pr.status !== 'failed')) {
    for (const o of (home.orders || []).filter((x) => x.project_id === projectId && x.stage === 'print').sort((a, b) => (a.created_at < b.created_at ? 1 : -1))) {
      try { const p = await rpc('dc_scrap_proof', { p_order_id: o.id }); if (p.current) { ordered = o.id; break; } } catch (e) { /* a copies order has no proof */ }
    }
  }
  if (ordered) orderId = ordered;
  else if (pr && pr.current && pr.status !== 'failed') orderId = pr.order_id;
  else if (isDesktop() && canEdit) orderId = await makeNew();
  else if (pr) orderId = pr.order_id;
  else if (sweb && standaloneWindow(project, home)?.ended) { // Round 5: the 45 days are over (the server refuses a preview)
    wrap.replaceChildren(h('div', { class: 'sc-card sc-narrow' }, h('p', { class: 'sc-error', dataset: { testid: 'preview-error' } }, standaloneWindow(project, home).text))); return;
  }
  else { wrap.replaceChildren(h('div', { class: 'sc-card sc-narrow' }, h('p', {}, 'There\u2019s no preview of this scrapbook yet. Make one in ScrapCasion Studio on a computer.'))); return; }
  if (!orderId) return;
  // wait for the render (a few minutes: the worker runs on a schedule)
  let proof;
  const T = TIMING(), done = (x) => ['proof_ready', 'approved'].includes(x.status) || x.stage !== 'preview' || ['failed', 'expired', 'cancelled'].includes(x.status);
  const waiting = (secs, slow, stoppedNow) => {
    const checkAgain = btn('Check again', () => { if (wake) wake(true); }, { kind: stoppedNow ? 'primary' : '', testid: 'preview-check' });
    wrap.replaceChildren(h('div', { class: 'sc-center sc-col' }, stoppedNow ? null : h('div', { class: 'sc-spinner' }),
      h('p', { dataset: { testid: 'preview-status' } }, stoppedNow ? 'Your preview still isn’t ready.'
        : slow ? `This is taking longer than usual (${Math.round(secs / 60)} minutes). We’ll keep checking.`
          : `Making your preview with the print files… ${secs} s (this usually takes a few minutes; you can keep this page open or come back later)`),
      slow || stoppedNow ? h('p', { class: 'sc-small sc-muted', dataset: { testid: 'preview-slow' } }, stoppedNow
        ? 'We stopped checking for now. Your preview is still being made: check again in a few minutes, or come back later. If it isn’t ready within an hour, contact us at info@daycasion.com.'
        : 'Previews are made in order and some take longer. You can leave this page and come back later: your preview keeps being made.') : null,
      slow || stoppedNow ? checkAgain : null));
  };
  let wake = null;
  const pause = (ms) => new Promise((r) => { const t = setTimeout(() => { wake = null; r(false); }, ms); wake = (now) => { clearTimeout(t); wake = null; r(now); }; });
  let t0 = Date.now(), problems = 0;
  for (;;) {
    if (stopped) return;
    try { proof = await rpc('dc_scrap_proof', { p_order_id: orderId }); problems = 0; } catch (e) {
      if (e.message === 'signed-out') return;
      // a lost connection or a server hiccup: keep checking; anything else is shown
      if (!(e.offline || e.status >= 500) || ++problems > 20) { wrap.replaceChildren(h('div', { class: 'sc-card sc-narrow' }, h('p', { class: 'sc-error', dataset: { testid: 'preview-error' } }, e.message),
        btn('Try again', () => previewView(projectId, $app), { kind: 'primary' }))); return; }
      proof = null;
    }
    if (proof && done(proof)) break;
    const el = Date.now() - t0;
    if (el >= T.stopAfter) {
      waiting(Math.round(el / 1000), true, true);
      await new Promise((r) => { wake = () => { wake = null; r(); }; }); // until Check again
      if (stopped) return;
      t0 = Date.now() - T.slowAfter; // checking again: at the slower pace, for another while
      continue;
    }
    const slow = el >= T.slowAfter;
    waiting(Math.round(el / 1000), slow, false);
    await pause(slow ? T.slow : T.fast);
  }
  if (proof.status === 'failed') {
    wrap.replaceChildren(h('div', { class: 'sc-card sc-narrow' }, h('h2', {}, 'The preview couldn’t be made'),
      h('p', { dataset: { testid: 'preview-failed' } }, (() => { const m = /^photo_(missing|unreadable):page:(\d+)/.exec(proof.last_error || '');
        return m ? `A photo on ${pageName(Number(m[2]))} couldn\u2019t be ${m[1] === 'missing' ? 'found' : 'read'} (it may have been deleted from its memory). Replace it in the editor, then make a new preview.`
          : 'Something went wrong while making the print files. Please try again; if it keeps happening, contact us at info@daycasion.com.'; })()),
      btn('Try again', async () => { const id = await makeNew(); if (id) previewView(projectId, $app); }, { kind: 'primary' })));
    return;
  }
  // the pages, from the proof's manifest: the clean proof once the book is ordered, else the watermarked preview
  const clean = !!proof.clean_manifest_path, manPath = proof.clean_manifest_path || proof.manifest_path;
  let manifest;
  try {
    const u = await signed('keepsakes', [manPath], PAGE_LINK_S);
    manifest = await (await fetch(u[manPath], { cache: 'no-store', referrerPolicy: 'no-referrer' })).json();
  } catch (e) { wrap.replaceChildren(h('p', { class: 'sc-error' }, 'The preview pages couldn’t be opened. Please try again.')); return; }
  dedicated = !!manifest.dedication || manifest.pages.some((p) => p.kind === 'dedication');
  blankShown = manifest.pages.some((p) => p.kind === 'blank');
  const nameOf = (i) => (manifest.pages[i]?.kind === 'blank' ? `${pageName(i)} (blank page added)` : pageName(i));
  const folder = manPath.replace(/\/(reader|clean)\/manifest\.json$/, '');
  const paths = manifest.pages.map((p) => `${folder}/${p.file}`);
  const urls = await signed('keepsakes', paths, PAGE_LINK_S);
  let at = 0, spread = true;
  const viewer = h('div', { class: 'sc-viewer', dataset: { testid: 'viewer' } });
  const counter = h('span', { class: 'sc-muted' });
  let showing = 0;
  const show = async () => {
    const pages = manifest.pages.length, my = ++showing;
    // cover alone; then facing pages 1|2? Books open with page 1 on the right: spreads are (1), (2,3), (4,5)...
    let idx = [at];
    if (spread && at > 0) { const left = at % 2 === 0 ? at : at - 1; idx = left === 0 ? [1] : [left, left + 1].filter((i) => i < pages); }
    // the pages' links: signed again when they are about to run out (cached while fresh)
    const fresh = await signed('keepsakes', idx.map((i) => paths[i]), PAGE_LINK_S).catch(() => ({}));
    if (my !== showing) return; // a later page turn won
    viewer.replaceChildren(...idx.map((i) => h('figure', { class: `sc-proof-page${dedicated && i === 1 ? ' sc-proof-ded' : ''}`, dataset: dedicated && i === 1 ? { testid: 'proof-dedication' } : null }, h('img', { src: fresh[paths[i]] || linkOf('keepsakes', paths[i]) || urls[paths[i]], alt: manifest.pages[i].text ? `${pageName(i)}: ${manifest.pages[i].text.slice(0, 120)}` : nameOf(i), dataset: { testid: `proof-${i}` } }),
      h('figcaption', { dataset: manifest.pages[i]?.kind === 'blank' ? { testid: 'proof-blank' } : null }, nameOf(i)))));
    counter.textContent = idx.map(pageName).join(' and ') + ` of ${pages - 1} pages${dedicated ? ' (including the dedication page)' : ''}`;
  };
  const step = (d) => { const pages = manifest.pages.length; if (spread) { at = at === 0 ? (d > 0 ? 1 : 0) : at === 1 && d < 0 ? 0 : Math.max(0, Math.min(pages - 1, (at % 2 ? at - 1 : at) + 2 * d)); if (at < 0) at = 0; } else at = Math.max(0, Math.min(pages - 1, at + d)); show(); };
  const warnings = (proof.warnings || []);
  const total = proof.price_cents != null ? proof.price_cents + (proof.shipping_cents || 0) : null;
  const rerender = () => previewView(projectId, $app);
  const side = h('aside', { class: 'sc-proof-side' },
    !proof.current ? h('div', { class: 'sc-note warn', dataset: { testid: 'outdated' } }, h('div', {}, h('strong', {}, 'This preview is out of date.'),
      h('p', {}, 'The scrapbook was changed after this preview was made. Make a new preview before approving.'),
      isDesktop() && canEdit ? btn('Make a new preview', async () => { const id = await makeNew(); if (id) previewView(projectId, $app); }, { kind: 'primary', testid: 'remake' }) : null)) : null,
    web ? null : h('h2', {}, 'Printed hardcover'), web ? null : h('p', { dataset: { testid: 'price' } }, `${sizeOf(proof.book_size).label} hardcover, ${proof.page_count} pages: ${money(proof.price_cents)}`, h('br'), `Standard shipping ${money(proof.shipping_cents)} (contiguous US and Washington, DC)`),
    !web && total ? h('p', {}, h('strong', {}, `Total ${money(total)}`)) : null,
    h('p', { class: 'sc-small sc-muted' }, web ? `Preview made ${fmtDate(proof.created_at)}.` : `Preview made ${fmtDate(proof.created_at)}. The price is guaranteed until ${fmtDate(proof.quote_expires_at)}.`),
    clean ? h('p', { class: 'sc-small sc-muted', dataset: { testid: 'proof-mode', mode: 'clean' } }, 'Your book is ordered, so these pages are shown without the watermark. They are screen copies for checking; your book is printed from the full-resolution print files.')
      : proof.preview_watermarked ? h('p', { class: 'sc-small sc-muted', dataset: { testid: 'proof-mode', mode: 'watermarked' } }, 'Preview pages carry a “PREVIEW” watermark. Your printed book has no watermark. Once your book is ordered, this page shows it without the watermark.') : null,
    h('h3', {}, warnings.length ? 'Please check' : 'Ready to print'),
    warnings.length ? h('ul', { class: 'sc-warnings', dataset: { testid: 'warnings' } }, warnings.map((w) => h('li', {}, w.page != null ? h('button', { type: 'button', class: 'sc-link', onclick: () => { at = w.page; show(); } }, pageName(w.page)) : null, ' ', (WARN[w.code] || (() => w.code))(w))))
      : h('p', { class: 'sc-muted' }, 'Nothing needs attention.'),
    dedicated ? h('p', { class: 'sc-small sc-muted', dataset: { testid: 'preview-dedication-note' } }, 'The first page after the cover is your company’s dedication page. It is added automatically and counts as one of the book’s pages.') : null,
    web ? h('div', {}, gatheringPanel({ proof, orderId, rerender }),
      proof.stage === 'preview' ? h('p', { class: 'sc-small sc-muted' }, 'Want to change something? Edit the scrapbook, then make a new preview.') : null)
    : sweb ? h('div', {}, standalonePanel({ proof, orderId, rerender, project, home }),
      proof.stage === 'preview' ? h('p', { class: 'sc-small sc-muted' }, 'Want to change something? Edit the scrapbook, then make a new preview. A changed scrapbook always needs a new preview and approval.') : null)
    : h('div', { class: 'sc-note', role: 'note' }, icon('book'), h('div', {}, h('strong', {}, 'Approve and order in the DayCasion app'),
      h('p', {}, 'Open the DayCasion app, go to ScrapCasion and choose this scrapbook to review the final proof, approve it and order your printed hardcover.'),
      h('p', { class: 'sc-small sc-muted' }, 'Want to change something? Edit the scrapbook here, then make a new preview. A changed scrapbook always needs a new preview and approval.'))),
    !web && !sweb && proof.approved && proof.current ? h('p', { class: 'sc-badge ok' }, 'You approved this preview in the app.') : null);
  wrap.replaceChildren(h('div', { class: 'sc-preview-body' }, h('div', { class: 'sc-preview-main' },
    h('div', { class: 'sc-row center' }, btn('', () => step(-1), { ico: 'left', title: 'Previous', testid: 'prev' }), counter, btn('', () => step(1), { ico: 'right', title: 'Next', testid: 'next' }),
      h('span', { class: 'sc-sep' }), btn(spread ? 'Single pages' : 'Two-page spreads', (e) => { spread = !spread; e.currentTarget.querySelector('span').textContent = spread ? 'Single pages' : 'Two-page spreads'; show(); }, { kind: 'ghost' })),
    viewer), side));
  document.onkeydown = (e) => { if (!document.body.contains(viewer)) { document.onkeydown = null; return; } if (e.key === 'ArrowRight') step(1); if (e.key === 'ArrowLeft') step(-1); };
  show();
  if (!project.proof?.current && proof.current) toast('Your preview is ready.');
}
