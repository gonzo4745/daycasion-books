// ScrapCasion Studio: the open scrapbook - its pages (editable design data), undo/redo, autosave and recovery.
//  - Every change is recorded as a step (the touched pages before/after, the page order, name and settings), so undo
//    and redo restore exactly; quick repeated edits of the same thing (typing, a slider) become one step.
//  - Autosave sends only the pages that changed, with the page order, against the revision this editor started
//    from; another window's save (HTTP 409) stops autosave and asks to reload (nothing is overwritten).
//  - Until a save succeeds the unsaved changes are also kept in this browser (localStorage), so closing the tab, a
//    crash or a lost connection doesn't lose them: the next opening offers them back.
//  - Before saving, each changed page is checked against the server's limits (its size and number of items); a page
//    over a limit isn't sent: the problem names the page, autosave waits, and saving resumes by itself once the page
//    is fixed. A save the server refuses (4xx) is handled the same way (the changes stay in this browser, the page is
//    named, the next change tries again); a photo that is no longer available can be taken out of its frame.
//    Lost connections and server errors are retried as before.
import { rpc } from './api.js?v=03314ef06f';

const JOURNAL = (id) => `scrapcasion-unsaved-${id}`;
const clone = (o) => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
const DELAYS = [2000, 5000, 10000, 30000];
const utf8 = (t) => new TextEncoder().encode(t).length;
/** About the size the server measures for a page (octet_length of its jsonb text: ", " and ": " separators). */
export function pageBytes(v) {
  if (v === null || v === undefined) return 4;
  if (Array.isArray(v)) return v.length ? 2 + v.reduce((n, x) => n + pageBytes(x), 0) + 2 * (v.length - 1) : 2;
  if (typeof v === 'object') { const e = Object.entries(v).filter(([, x]) => x !== undefined);
    return e.length ? 2 + e.reduce((n, [k, x]) => n + utf8(JSON.stringify(k)) + 2 + pageBytes(x), 0) + 2 * (e.length - 1) : 2; }
  return utf8(JSON.stringify(v));
}
const kb = (n) => `${Math.round(n / 1000)} KB`;
/** The photo sources a page uses ({k, id}). */
const refsOf = (pages) => pages.flatMap((p) => (p.data.els || []).filter((e) => e.t === 'photo' && e.src && typeof e.src === 'object').map((e) => e.src));

export class Doc {
  constructor(project, { onChange = () => {}, onStatus = () => {}, onConflict = () => {}, onProblem = () => {}, limits = null } = {}) {
    this.id = project.id; this.revision = project.revision; this.title = project.title; this.settings = clone(project.settings || {});
    this.pages = project.pages.map((p) => ({ id: p.id, kind: p.kind, data: clone(p.data) }));
    this.onChange = onChange; this.onStatus = onStatus; this.onConflict = onConflict; this.onProblem = onProblem;
    // the server's limits (app_config scrapcasion.limits, from dc_scrap_home)
    this.limits = { page_bytes: Number(limits?.page_bytes) || 200000, elements_per_page: Number(limits?.elements_per_page) || 150 };
    this.undoStack = []; this.redoStack = []; this.last = null;
    this.markSaved(this.pages, this.order(), this.title, this.settings);
    this.timer = null; this.saving = null; this.fails = 0; this.stopped = false; this.status = 'saved';
    this.problem = null; // why saving is waiting: { kind: 'invalid' | 'server' | 'photo', pageIds, message, missing }
    this.changedAt = {}; // page id -> when it was last changed here (shown if another device saved meanwhile)
    this.onOnline = () => { if (this.status === 'offline') { this.fails = 0; this.schedule(50); } };
    window.addEventListener('online', this.onOnline);
  }
  dispose() { clearTimeout(this.timer); window.removeEventListener('online', this.onOnline);
    if (this.onHide) { document.removeEventListener('visibilitychange', this.onHide); window.removeEventListener('pagehide', this.onHide); } }
  /** "page 3" / "the cover", as the strip shows it. */
  pageName(id) { const i = this.pages.findIndex((p) => p.id === id); return i === 0 ? 'the cover' : i > 0 ? `page ${i}` : 'a page'; }
  /** A page over the server's limits: a message naming it, else null. */
  pageProblem(p) {
    const n = (p.data.els || []).length, name = this.pageName(p.id), Name = name[0].toUpperCase() + name.slice(1);
    if (n > this.limits.elements_per_page) return `${Name} has ${n} items; a page can hold up to ${this.limits.elements_per_page}. Move some items to another page to keep saving.`;
    const b = pageBytes(p.data);
    if (b > this.limits.page_bytes) return `${Name} holds too much to save (about ${kb(b)}; a page can hold about ${kb(this.limits.page_bytes)}). Move some items or text to another page to keep saving.`;
    return null;
  }
  setProblem(p) { this.problem = p; this.onProblem(p); }
  order() { return this.pages.map((p) => p.id); }
  page(id) { return this.pages.find((p) => p.id === id); }
  markSaved(pages, order, title, settings) {
    this.saved = new Map(pages.map((p) => [p.id, JSON.stringify(p.data)]));
    this.savedOrder = order.join(','); this.savedTitle = title; this.savedSettings = JSON.stringify(settings);
  }
  dirtyPages() { return this.pages.filter((p) => this.saved.get(p.id) !== JSON.stringify(p.data)); }
  isDirty() {
    return this.dirtyPages().length > 0 || this.order().join(',') !== this.savedOrder || this.title !== this.savedTitle || JSON.stringify(this.settings) !== this.savedSettings;
  }

  // ---- changes and history
  snap(ids) { const m = {}; for (const id of ids) { const p = this.page(id); m[id] = p ? { kind: p.kind, data: clone(p.data) } : null; }
    return { pages: m, order: this.order(), title: this.title, settings: clone(this.settings) }; }
  /** Applies `fn` (which edits this.pages / title / settings) as one undoable step touching `ids` (page ids). */
  change(ids, fn, { key = null } = {}) {
    const before = this.snap(ids);
    fn();
    const after = this.snap([...new Set([...ids, ...this.order().filter((id) => !before.order.includes(id))])]);
    for (const id of Object.keys(after.pages)) if (!(id in before.pages)) before.pages[id] = null;
    const now = Date.now();
    // while a slider is held the whole drag is one step, however long it pauses
    if (key && this.last && this.last.key === key && (this.held || now - this.last.at < 1200) && this.undoStack.length) {
      const top = this.undoStack[this.undoStack.length - 1]; top.after = after; this.last.at = now; // same edit continued
    } else { this.undoStack.push({ before, after }); if (this.undoStack.length > 200) this.undoStack.shift(); this.last = { key, at: now }; }
    this.redoStack = [];
    const at = new Date(now).toISOString(); for (const id of Object.keys(after.pages)) this.changedAt[id] = at;
    this.changed();
  }
  restore(s) {
    const map = new Map(this.pages.map((p) => [p.id, p]));
    for (const [id, v] of Object.entries(s.pages)) { if (v) map.set(id, { id, kind: v.kind, data: clone(v.data) }); else map.delete(id); }
    this.pages = s.order.filter((id) => map.has(id)).map((id) => map.get(id));
    this.title = s.title; this.settings = clone(s.settings);
  }
  undo() { const s = this.undoStack.pop(); if (!s) return false; this.restore(s.before); this.redoStack.push(s); this.last = null; this.changed(); return true; }
  redo() { const s = this.redoStack.pop(); if (!s) return false; this.restore(s.after); this.undoStack.push(s); this.last = null; this.changed(); return true; }
  changed() { this.writeJournal(); this.onChange(); this.schedule(); }

  // ---- autosave
  setStatus(s) { if (this.status !== s) { this.status = s; this.onStatus(s); } }
  schedule(ms = 1200) {
    if (this.stopped) return;
    // while a problem is shown its status stays (the save below checks again)
    this.setStatus(this.isDirty() ? (this.problem && ['invalid', 'error'].includes(this.status) ? this.status : 'unsaved') : 'saved');
    clearTimeout(this.timer);
    if (this.held) return; // a slider is being dragged: saved when it is let go (release)
    this.timer = setTimeout(() => this.save(), ms);
  }
  /** A slider is pressed (mouse, trackpad, touch): its changes are shown and kept in this browser (the journal) as
   *  usual, but autosave waits until it is let go, and the whole drag is one undo step. */
  hold() {
    if (this.held) return;
    this.held = true; this.last = null; clearTimeout(this.timer);
    // the safety net: leaving or hiding the window counts as letting go (the change is kept and saved)
    this.onHide = (e) => { if (e.type === 'pagehide' || document.visibilityState === 'hidden') this.release(0); };
    document.addEventListener('visibilitychange', this.onHide); window.addEventListener('pagehide', this.onHide);
  }
  /** The slider was let go (or the window was left): kept now and saved after `ms`, as any other change. */
  release(ms = 0) {
    if (!this.held) return;
    this.held = false;
    document.removeEventListener('visibilitychange', this.onHide); window.removeEventListener('pagehide', this.onHide);
    if (this.isDirty()) this.writeJournalNow();
    this.schedule(ms);
  }
  async save() {
    if (this.stopped) return false;
    if (this.saving) { await this.saving; return this.isDirty() ? this.save() : true; }
    if (!this.isDirty()) { this.setStatus('saved'); this.clearJournal(); if (this.problem) this.setProblem(null); return true; }
    // checked here first: a page over the limits isn't sent (the server would refuse the whole save)
    for (const p of this.dirtyPages()) {
      const m = this.pageProblem(p);
      if (m) { this.writeJournalNow(); this.setProblem({ kind: 'invalid', pageIds: [p.id], message: m }); this.setStatus('invalid'); return false; }
    }
    const pages = this.dirtyPages().map((p) => ({ id: p.id, kind: p.kind, data: clone(p.data) }));
    const order = this.order(), title = this.title, settings = clone(this.settings);
    this.setStatus('saving');
    this.saving = (async () => {
      try {
        const r = await rpc('dc_scrap_project_save', { p_project_id: this.id, p_base_revision: this.revision, p_order: order, p_pages: pages,
          p_title: title !== this.savedTitle ? title : null, p_settings: JSON.stringify(settings) !== this.savedSettings ? settings : null });
        this.revision = r.revision; this.fails = 0;
        // what was sent is now saved (later edits stay dirty)
        for (const p of pages) this.saved.set(p.id, JSON.stringify(p.data));
        for (const id of [...this.saved.keys()]) if (!order.includes(id)) this.saved.delete(id);
        this.savedOrder = order.join(','); this.savedTitle = title; this.savedSettings = JSON.stringify(settings);
        if (this.problem) this.setProblem(null);
        if (r.proofs_expired) this.onChange({ proofsExpired: r.proofs_expired });
        // later edits: kept in this browser against the new revision (it's this computer's own save, not a conflict)
        if (this.isDirty()) { this.writeJournalNow(); this.schedule(400); } else { this.setStatus('saved'); this.clearJournal(); }
        return true;
      } catch (e) {
        if (e.status === 409) { this.stopped = true; this.writeJournalNow(); this.setStatus('conflict'); this.onConflict(); return false; }
        if (e.status && e.status < 500 && !e.offline) {
          // refused: the changes stay in this browser; the page is named and the next change tries again
          this.writeJournalNow(); this.error = e.message;
          this.setProblem(await this.explain(e.message, pages));
          this.setStatus('error'); this.onStatus('error', e.message);
          clearTimeout(this.timer); this.timer = setTimeout(() => this.save(), 60000); // and again in a minute
          return false;
        }
        this.setStatus('offline');
        clearTimeout(this.timer); this.timer = setTimeout(() => this.save(), DELAYS[Math.min(this.fails++, DELAYS.length - 1)]);
        return false;
      } finally { this.saving = null; }
    })();
    return this.saving;
  }
  /** Which page a refused save is about: "page N" / "cover" in the server's message, else a photo that is no longer
   *  available (asked of the server), else this computer's own checks. */
  async explain(message, sent) {
    const ids = [];
    const m = /\bpage\s+(\d+)\b/i.exec(message || '');
    if (m && this.pages[Number(m[1])]) ids.push(this.pages[Number(m[1])].id);
    else if (/\bcover\b/i.test(message || '') && !/cover stays/i.test(message)) ids.push(this.pages[0].id);
    if (/photo_not_available|isn.t available any more|no longer available/i.test(message || '')) {
      let missing = [];
      try {
        const refs = refsOf(sent.length ? sent : this.pages);
        const rows = refs.length ? await rpc('dc_scrap_media', { p_refs: refs }) : [];
        missing = rows.filter((x) => !x.ok).map((x) => `${x.k}:${x.id}`);
      } catch (e) { /* asked again on the next save */ }
      const has = (p) => (p.data.els || []).some((e) => e.t === 'photo' && e.src && missing.includes(`${e.src.k}:${e.src.id}`));
      const pageIds = ids.length ? ids : this.pages.filter(has).map((p) => p.id);
      const where = pageIds.length ? pageIds.map((id) => this.pageName(id)).join(', ') : 'a page';
      return { kind: 'photo', pageIds, missing, message: `A photo on ${where} isn’t available any more (it may have been deleted from its memory or your uploads). Your changes are kept on this computer. Remove the missing photo to keep saving.` };
    }
    if (!ids.length) { const p = [...this.dirtyPages(), ...this.pages].find((x) => this.pageProblem(x)); if (p) ids.push(p.id); }
    const where = ids.length ? ` (${this.pageName(ids[0])})` : '';
    return { kind: 'server', pageIds: ids, message: `This change couldn’t be saved${where}: ${message} Your changes are kept on this computer; saving starts again by itself after the next change.` };
  }
  /** Takes the missing photos out of their frames (the frame stays as an empty photo spot); saving resumes. */
  removeMissing(missing) {
    const set = new Set(missing || []);
    const ids = this.pages.filter((p) => (p.data.els || []).some((e) => e.t === 'photo' && e.src && set.has(`${e.src.k}:${e.src.id}`))).map((p) => p.id);
    if (!ids.length) { this.schedule(50); return 0; }
    let n = 0;
    this.change(ids, () => { for (const p of this.pages) if (ids.includes(p.id)) for (const e of p.data.els || []) if (e.t === 'photo' && e.src && set.has(`${e.src.k}:${e.src.id}`)) { delete e.src; e.crop = { s: 1, cx: 0.5, cy: 0.5 }; n++; } });
    return n;
  }
  /** Saves now (before a preview, or leaving). Resolves true when everything is saved. */
  async flush() { clearTimeout(this.timer); const ok = await this.save(); return ok && !this.isDirty(); }

  // ---- recovery
  journalData() {
    const dirty = this.dirtyPages();
    return { v: 2, revision: this.revision, at: new Date().toISOString(), order: this.order(), title: this.title, settings: this.settings,
      pages: Object.fromEntries(dirty.map((p) => [p.id, { kind: p.kind, data: p.data }])),
      changed: Object.fromEntries(dirty.map((p) => [p.id, this.changedAt[p.id] || new Date().toISOString()])) };
  }
  writeJournal() {
    if (this.held && this.jt) return; // dragging a slider: written every 250 ms while it moves (not only when it stops)
    clearTimeout(this.jt);
    this.jt = setTimeout(() => { this.jt = null; this.writeJournalNow(); }, 250);
  }
  writeJournalNow() {
    clearTimeout(this.jt); this.jt = null;
    if (!this.isDirty()) { this.clearJournal(); return; }
    try { localStorage.setItem(JOURNAL(this.id), JSON.stringify(this.journalData())); } catch (e) { /* full or off: the server copy is still there */ }
  }
  clearJournal() { clearTimeout(this.jt); this.jt = null; try { localStorage.removeItem(JOURNAL(this.id)); } catch (e) { /* off */ } }
  static journal(id) { try { return JSON.parse(localStorage.getItem(JOURNAL(id)) || 'null'); } catch (e) { return null; } }
  static dropJournal(id) { try { localStorage.removeItem(JOURNAL(id)); } catch (e) { /* off */ } }
  /** Scrapbooks with unsaved changes kept in this browser (their ids). */
  static journals() { const out = []; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(JOURNAL(''))) out.push(k.slice(JOURNAL('').length)); } } catch (e) { /* off */ } return out; }
  /** Puts unsaved changes kept in this browser back on top of the saved scrapbook (one undoable step), then saves. */
  recover(j) {
    const ids = [...new Set([...Object.keys(j.pages), ...this.order(), ...j.order])];
    this.change(ids, () => {
      const map = new Map(this.pages.map((p) => [p.id, p]));
      for (const [id, v] of Object.entries(j.pages)) map.set(id, { id, kind: v.kind, data: v.data });
      const order = j.order.filter((id) => map.has(id));
      // pages saved meanwhile (another window) that the kept changes don't know about stay, after the page before them
      const server = this.order();
      server.forEach((id, i) => { if (order.includes(id)) return; const prev = server.slice(0, i).reverse().find((x) => order.includes(x)); order.splice(prev ? order.indexOf(prev) + 1 : order.length, 0, id); });
      if (!order.length || map.get(order[0])?.kind !== 'cover') return;
      this.pages = order.map((id) => map.get(id)); this.title = j.title || this.title; this.settings = j.settings || this.settings;
    });
    for (const [id, at] of Object.entries(j.changed || {})) this.changedAt[id] = at;
  }
}
