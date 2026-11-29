/* DayCasion Keepsakes on the web: shared helpers (config, HTTP, labels as the app's DcKeepsakes). No dependencies. */
(function () {
  'use strict';
  window.DC_FRAMED = window.top !== window.self; // the pages stay hidden inside frames (no clickjacking)
  if (!window.DC_FRAMED) document.documentElement.classList.remove('dc-guard');
  const CFG = window.DC_BOOKS_CONFIG;

  /** fetch with JSON in/out; never throws (offline -> { ok: false, offline: true }). */
  async function call(url, { method = 'GET', headers = {}, body, token, raw } = {}) {
    const h = { apikey: CFG.publishableKey, ...headers };
    if (body !== undefined && !raw) h['Content-Type'] = 'application/json';
    if (token) h.Authorization = 'Bearer ' + token;
    let res;
    try {
      res = await fetch(url, { method, headers: h, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
        body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
    } catch (e) { return { ok: false, status: 0, data: null, offline: true }; }
    const text = await res.text();
    let data = null; try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
    return { ok: res.ok, status: res.status, data };
  }
  const familyTitle = (f) => (f === 'biography' ? 'Life Story Biography' : 'Year in Review');
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function periodLabel(type, start, end) {
    if (type === 'life_story') return 'Whole Life Story';
    if (!start || !end) return '';
    if (type === 'calendar') return start.slice(0, 4);
    const m = (iso) => `${MONTHS[+iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}`;
    return `${m(start)} – ${m(end)}`;
  }
  const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '');
  const errText = (r, fallback) => (r && r.data && (r.data.message || r.data.msg || r.data.error_description)) || fallback;
  const plainErr = (r, fallback) => (!r || r.offline || r.status >= 500 ? 'The connection was interrupted. Please try again.' : errText(r, fallback));
  function download(url) { // a signed link with ?download=: the browser saves (or, on iPhone, shows) the PDF
    const a = document.createElement('a'); a.href = url; a.rel = 'noopener noreferrer'; a.referrerPolicy = 'no-referrer';
    document.body.append(a); a.click(); a.remove();
  }
  /** An in-page dialog instead of the browser's confirm / alert (those can close when someone clicks elsewhere). It
   *  stays open until its own buttons are used (Esc and clicks outside do nothing). With run(), the action runs inside
   *  the dialog: { error } keeps it open with the message; otherwise it closes and resolves with the result.
   *  Cancel resolves null. testids: dc-modal, dcm-ok, dcm-cancel, dcm-error. */
  function modal({ title, text = [], ok = 'OK', cancel = 'Cancel', danger = false, run }) {
    const el = window.DcFlipbook.el;
    return new Promise((resolve) => {
      let finished = false;
      const dlg = el('dialog', { class: 'dlg gmodal', 'aria-labelledby': 'dcm-h', 'data-testid': 'dc-modal', closedby: 'none' });
      const err = el('p', { class: 'err', role: 'alert', 'data-testid': 'dcm-error' });
      const okBtn = el('button', { type: 'button', class: `btn${danger ? ' danger' : ''}`, text: ok, 'data-testid': 'dcm-ok' });
      const cancelBtn = cancel ? el('button', { type: 'button', class: 'btn secondary', text: cancel, 'data-testid': 'dcm-cancel' }) : null;
      const done = (v) => { finished = true; dlg.close(); dlg.remove(); resolve(v); };
      okBtn.addEventListener('click', async () => {
        err.textContent = '';
        if (!run) return done(true);
        okBtn.disabled = true; if (cancelBtn) cancelBtn.disabled = true; okBtn.textContent = 'Working…';
        let res; try { res = await run(); } catch (e) { res = { error: 'That didn\'t work. Please try again.' }; }
        okBtn.disabled = false; if (cancelBtn) cancelBtn.disabled = false; okBtn.textContent = ok;
        if (res && res.error) { err.textContent = res.error; return; }
        done(res || true);
      });
      if (cancelBtn) cancelBtn.addEventListener('click', () => done(null));
      dlg.append(el('div', { class: 'dhead' }, el('h2', { id: 'dcm-h', text: title })),
        el('div', { class: 'inner' }, ...[].concat(text).filter(Boolean).map((t) => el('p', { text: t })), err, el('div', { class: 'actions' }, cancelBtn, okBtn)));
      dlg.addEventListener('cancel', (e) => e.preventDefault());
      dlg.addEventListener('close', () => { if (!finished && dlg.isConnected) dlg.showModal(); }); // closed some other way: open again
      document.body.append(dlg); dlg.showModal(); okBtn.focus();
    });
  }
  const notice = (title, text) => modal({ title, text, cancel: null });
  window.DcBooks = { CFG, call, familyTitle, periodLabel, fmtDate, errText, plainErr, download, modal, notice, el: window.DcFlipbook.el, icon: window.DcFlipbook.icon };
})();
