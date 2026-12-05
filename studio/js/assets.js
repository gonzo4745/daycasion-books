// ScrapCasion Studio: the creative asset library (stickers, lettering, shapes, frames, patterns, backgrounds, textures).
// The library's compact index (assets/library/index.json, built by scrapcasion-v3/studio-assets/build_manifest.mjs) is
// fetched once, the first time a panel needs it, never at editor start. Thumbnails come from sprite sheets (up to 64
// per WebP), and grids show one page at a time (more as the list is scrolled), so opening a panel costs a few requests.
// Asset ids are the keys saved in pages (sticker `s`, shape `s`, photo `frame`, bg `pattern`/`texture`/`art`): they
// never change, and every original asset keeps its original id and file.
import { h } from './ui.js?v=164c9164fd';

let indexP = null;
export const libraryStats = { loads: 0, ms: null, bytes: null };
/** The library index (memoised). `asset`: the Studio's asset path function. */
export function loadLibrary(asset) {
  if (!indexP) {
    const t0 = performance.now();
    indexP = fetch(asset('library/index.json')).then((r) => { if (!r.ok) throw new Error('The design library couldn’t be loaded. Check your connection and try again.'); return r.text(); })
      .then((txt) => { libraryStats.loads++; libraryStats.ms = Math.round(performance.now() - t0); libraryStats.bytes = txt.length; return prepare(JSON.parse(txt)); })
      .catch((e) => { indexP = null; throw e; });
  }
  return indexP;
}
function prepare(ix) {
  for (const list of [ix.stickers, ix.shapes, ix.frames, ix.patterns, ix.textures, ix.backgrounds]) for (const r of list || []) r._s = norm(`${r.l} ${r.t || ''} ${r.c} ${r.u || ''} ${r.y || ''} ${r.i}`);
  // ix.hidden: assets taken out of the panels (never listed, searched or featured) whose ids still resolve, so a copy
  // already placed on a page keeps its name and print-size cap
  ix.byId = { sticker: new Map([...ix.stickers, ...(ix.hidden?.stickers || [])].map((r) => [r.i, r])), shape: new Map(ix.shapes.map((r) => [r.i, r])) };
  return ix;
}
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, '');
/** Rows matching every word of `q` (prefix match on label, tags, category, subcategory, style) and the filters. */
export function filterRows(rows, { q = '', cat = '', sub = '', style = '' } = {}) {
  const ws = norm(q).split(/[^a-z0-9&]+/).filter(Boolean);
  return rows.filter((r) => (!cat || r.c === cat) && (!sub || r.u === sub) && (!style || r.y === style)
    && ws.every((w) => r._s.includes(` ${w}`) || r._s.startsWith(w)));
}
/** Distinct values of `key` in rows, in first-seen order, with counts. */
export function facets(rows, key) { const m = new Map(); for (const r of rows) if (r[key]) m.set(r[key], (m.get(r[key]) || 0) + 1); return [...m]; }

/** A thumbnail from the row's sprite sheet (a div sized by CSS; the sprite cell is scaled to fit). */
export function spriteThumb(ix, row, asset, cls = 'sc-lthumb') {
  const el = h('span', { class: cls, 'aria-hidden': 'true' });
  const sp = row.p && ix.sprites[row.p[0]];
  if (!sp) return el;
  const rows = Math.ceil(sp.n / sp.cols), i = row.p[1], cx = i % sp.cols, cy = Math.floor(i / sp.cols);
  Object.assign(el.style, { backgroundImage: `url("${asset(sp.file)}")`, backgroundSize: `${sp.cols * 100}% ${rows * 100}%`,
    backgroundPosition: `${sp.cols > 1 ? (cx / (sp.cols - 1)) * 100 : 0}% ${rows > 1 ? (cy / (rows - 1)) * 100 : 0}%` });
  return el;
}

/** A grid that shows `pageSize` items, then the next page when its end scrolls into view (or "Show more" is clicked). */
export function pagedGrid(items, make, { cls, pageSize = 48, testid } = {}) {
  const grid = h('div', { class: cls, dataset: testid ? { testid } : null });
  let shown = 0, io = null;
  const more = h('button', { type: 'button', class: 'sc-btn wide sc-more', dataset: { testid: `${testid || 'grid'}-more` }, onclick: () => next() }, 'Show more');
  const wrap = h('div', {}, grid);
  function next() {
    const part = items.slice(shown, shown + pageSize); shown += part.length;
    grid.append(...part.map(make));
    if (shown >= items.length) { more.remove(); io?.disconnect(); } else if (!more.isConnected) wrap.append(more);
  }
  next();
  if (shown < items.length && 'IntersectionObserver' in window) {
    io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting) && wrap.isConnected) next(); }, { rootMargin: '300px' });
    io.observe(more);
  }
  return wrap;
}

// The original textures (their files are shown as they are); every newer raster asset has a screen copy.
const ORIGINAL_TEXTURES = new Set(['kraft', 'linen', 'cardstock', 'watercolor-blue', 'watercolor-pink', 'watercolor-green', 'chalkboard', 'cork']);
/** The editor canvas and thumbnails show screen copies of large raster files (library/view/...); the print render and
 *  the preview (made from the print files) always use the full-resolution originals. Same layout, same crop. */
export function viewPath(p) {
  let m = /^stickers\/([a-z0-9-]{1,40})\.(png|webp)$/.exec(p);
  if (m) return `library/view/stickers/${m[1]}.webp`;
  m = /^textures\/([a-z0-9-]{1,40})\.jpg$/.exec(p);
  if (m && !ORIGINAL_TEXTURES.has(m[1])) return `library/view/textures/${m[1]}.webp`;
  return p;
}
