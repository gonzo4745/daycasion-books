// ScrapCasion decorative shapes and photo frames added by the studio-assets library expansion. Original vector art
// drawn in code (DayCasion owns it). Pure data and pure functions (no DOM, no Node APIs); shared, like catalog.mjs and
// scene.mjs, by the Studio editor (copied by web-reader/build.mjs) and the print worker.
//
// Shape entry: { key, label, cat, aspect (w/h of the default size), draw(w, h, { F, S, SW, uid }) -> SVG markup in a
//   w x h (pt) box }. F: the element's fill colour (main colour), S: its outline colour (second colour, used as the accent
//   for two-colour designs), SW: outline width (pt, may be 0), uid: a prefix for any <defs> ids (unique per element).
//   Shapes are recolourable through F and S; "gilded" designs derive their light/dark gradient stops from F.
// Frame entry: { key, label, cat, color (default frame colour), area(w, h) -> {x, y, w, h} photo area,
//   backing(w, h, fc, uid) -> SVG under the photo (optional), overlay(w, h, area, fc, uid) -> SVG over it (optional),
//   round (CSS border-radius for the photo, optional), clip(wPx, hPx) -> CSS clip-path for the photo (optional) }.
// Keys are unique across catalog.mjs's built-in lists (lower-case letters, digits, hyphens; <= 40 characters) and are
// never renamed or removed once published (saved pages refer to them).
// Extra entry fields (for the editor and the manifest, not the renderer): tags, fill / stroke (suggested colours when the
// shape is added), opacity (suggested opacity, for ink-stamp looks), fit ('stretch': drawn to any box; 'contain': fixed artwork centred in the box).
// No text, no filters, no external references: everything prints as vector art. Gold/"gilded" designs are a printed
// colour effect (gradients), not foil.

const n = (v) => +(+v).toFixed(2);
const P = (x, y) => `${n(x)} ${n(y)}`;
const TAU = Math.PI * 2;
const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const hex = (a) => '#' + a.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase();
/** k > 0 mixes towards white, k < 0 towards black. */
export const shade = (c, k) => hex(rgb(/^#[0-9A-Fa-f]{6}$/.test(c) ? c : '#C99A1E').map((v) => (k >= 0 ? v + (255 - v) * k : v * (1 + k))));
const ol = (S, SW) => (SW > 0 ? ` stroke="${S}" stroke-width="${n(SW)}" stroke-linejoin="round"` : '');
const line = (c, sw, extra = '') => `fill="none" stroke="${c}" stroke-width="${n(sw)}" stroke-linecap="round" stroke-linejoin="round"${extra}`;
/** Deterministic pseudo-random numbers (the same shape looks the same everywhere). */
function rng(s) { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 100000) / 100000; }; }
/** A gold-effect gradient from F (printed colour, not foil). */
const gold = (id, F, x2 = 0.35, y2 = 1) => `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}"><stop offset="0" stop-color="${shade(F, 0.55)}"/><stop offset=".28" stop-color="${F}"/><stop offset=".5" stop-color="${shade(F, -0.38)}"/><stop offset=".72" stop-color="${shade(F, 0.35)}"/><stop offset="1" stop-color="${shade(F, -0.25)}"/></linearGradient>`;
const radial = (id, F) => `<radialGradient id="${id}" cx=".38" cy=".32" r=".75"><stop offset="0" stop-color="${shade(F, 0.35)}"/><stop offset=".55" stop-color="${F}"/><stop offset="1" stop-color="${shade(F, -0.42)}"/></radialGradient>`;
/** Fixed artwork authored in a vw x vh box, centred and scaled to fit w x h. fn gets the options plus k (scale). */
const fit = (vw, vh, fn) => (w, h, o) => { const k = Math.min(w / vw, h / vh);
  return `<g transform="translate(${n((w - vw * k) / 2)} ${n((h - vh * k) / 2)}) scale(${+k.toFixed(4)})">${fn({ ...o, SW: o.SW / k, k })}</g>`; };

// ---- path helpers
const rect = (x, y, w, h) => `M${P(x, y)}H${n(x + w)}V${n(y + h)}H${n(x)}Z`;
const rrect = (x, y, w, h, r) => { r = Math.min(r, w / 2, h / 2);
  return `M${P(x + r, y)}H${n(x + w - r)}A${n(r)} ${n(r)} 0 0 1 ${P(x + w, y + r)}V${n(y + h - r)}A${n(r)} ${n(r)} 0 0 1 ${P(x + w - r, y + h)}H${n(x + r)}A${n(r)} ${n(r)} 0 0 1 ${P(x, y + h - r)}V${n(y + r)}A${n(r)} ${n(r)} 0 0 1 ${P(x + r, y)}Z`; };
const ell = (cx, cy, rx, ry = rx) => `M${P(cx - rx, cy)}A${n(rx)} ${n(ry)} 0 1 0 ${P(cx + rx, cy)}A${n(rx)} ${n(ry)} 0 1 0 ${P(cx - rx, cy)}Z`;
const poly = (pts) => `M${pts.map(([x, y]) => P(x, y)).join('L')}Z`;
const star = (cx, cy, R, r, k = 5, rot = -90) => poly(Array.from({ length: 2 * k }, (_, i) => { const a = ((rot + (i * 180) / k) * Math.PI) / 180, rr = i % 2 ? r : R; return [cx + rr * Math.cos(a), cy + rr * Math.sin(a)]; }));
/** A ring of k round bumps (scalloped circle) of radius R, bump depth d. */
const scallop = (cx, cy, R, k, d) => { let s = ''; for (let i = 0; i < k; i++) { const a0 = (i / k) * TAU, a1 = ((i + 1) / k) * TAU, am = (a0 + a1) / 2;
  const p0 = [cx + (R - d) * Math.cos(a0), cy + (R - d) * Math.sin(a0)], p1 = [cx + (R - d) * Math.cos(a1), cy + (R - d) * Math.sin(a1)], c = [cx + (R + d * 0.9) * Math.cos(am), cy + (R + d * 0.9) * Math.sin(am)];
  s += `${i ? '' : `M${P(...p0)}`}Q${P(...c)} ${P(...p1)}`; } return s + 'Z'; };
/** Concave-cornered (scalloped corner) rectangle. */
const notchRect = (x, y, w, h, r) => `M${P(x + r, y)}H${n(x + w - r)}A${n(r)} ${n(r)} 0 0 0 ${P(x + w, y + r)}V${n(y + h - r)}A${n(r)} ${n(r)} 0 0 0 ${P(x + w - r, y + h)}H${n(x + r)}A${n(r)} ${n(r)} 0 0 0 ${P(x, y + h - r)}V${n(y + r)}A${n(r)} ${n(r)} 0 0 0 ${P(x + r, y)}Z`;
/** Classic bracket (ogee) label: concave corners and pointed curved ends. */
const bracket = (x, y, w, h) => { const e = Math.min(h * 0.16, w * 0.12), r = h * 0.2, m = y + h / 2;
  return `M${P(x + e + r, y)}H${n(x + w - e - r)}A${n(r)} ${n(r)} 0 0 0 ${P(x + w - e, y + r)}C${P(x + w - e, m - h * 0.12)} ${P(x + w, m - h * 0.1)} ${P(x + w, m)}C${P(x + w, m + h * 0.1)} ${P(x + w - e, m + h * 0.12)} ${P(x + w - e, y + h - r)}`
    + `A${n(r)} ${n(r)} 0 0 0 ${P(x + w - e - r, y + h)}H${n(x + e + r)}A${n(r)} ${n(r)} 0 0 0 ${P(x + e, y + h - r)}C${P(x + e, m + h * 0.12)} ${P(x, m + h * 0.1)} ${P(x, m)}C${P(x, m - h * 0.1)} ${P(x + e, m - h * 0.12)} ${P(x + e, y + r)}A${n(r)} ${n(r)} 0 0 0 ${P(x + e + r, y)}Z`; };
/** Curly-brace ended label. */
const brace = (x, y, w, h) => { const e = Math.min(h * 0.32, w * 0.16), m = y + h / 2, q = h * 0.18;
  return `M${P(x + e, y)}H${n(x + w - e)}C${P(x + w - e * 0.35, y)} ${P(x + w - e * 0.55, m - q)} ${P(x + w, m)}C${P(x + w - e * 0.55, m + q)} ${P(x + w - e * 0.35, y + h)} ${P(x + w - e, y + h)}`
    + `H${n(x + e)}C${P(x + e * 0.35, y + h)} ${P(x + e * 0.55, m + q)} ${P(x, m)}C${P(x + e * 0.55, m - q)} ${P(x + e * 0.35, y)} ${P(x + e, y)}Z`; };
const octa = (x, y, w, h, c) => poly([[x + c, y], [x + w - c, y], [x + w, y + c], [x + w, y + h - c], [x + w - c, y + h], [x + c, y + h], [x, y + h - c], [x, y + c]]);
const archP = (x, y, w, h) => { const r = Math.min(w / 2, h); return `M${P(x, y + h)}V${n(y + r)}A${n(w / 2)} ${n(r)} 0 0 1 ${P(x + w, y + r)}V${n(y + h)}Z`; };
const hexP = (x, y, w, h) => { const c = Math.min(w * 0.25, h * 0.58); return poly([[x + c, y], [x + w - c, y], [x + w, y + h / 2], [x + w - c, y + h], [x + c, y + h], [x, y + h / 2]]); };
/** A spiral curl (scroll end) from its outer start point, as a smooth polyline. */
const curl = (cx, cy, r, a0, dir = 1, turns = 1.15, steps = 28) => { let d = '';
  for (let i = 0; i <= steps; i++) { const t = i / steps, a = a0 + dir * t * turns * TAU, rr = r * (1 - 0.78 * t);
    d += `${i ? 'L' : 'M'}${P(cx + rr * Math.cos(a), cy + rr * Math.sin(a))}`; } return d; };
/** A pointed leaf from (x, y) along angle a (rad). */
const leaf = (x, y, len, a, wd = 0.36) => { const c = Math.cos(a), s = Math.sin(a), tx = x + c * len, ty = y + s * len, mx = x + c * len * 0.5, my = y + s * len * 0.5, ox = -s * len * wd, oy = c * len * wd;
  return `M${P(x, y)}Q${P(mx + ox, my + oy)} ${P(tx, ty)}Q${P(mx - ox, my - oy)} ${P(x, y)}Z`; };
/** Leaves along a quadratic stem from p0 to p2 (control p1), alternating sides. */
const branch = (p0, p1, p2, k, len, side = 1) => { let d = ''; for (let i = 1; i <= k; i++) { const t = i / (k + 1);
  const x = (1 - t) ** 2 * p0[0] + 2 * t * (1 - t) * p1[0] + t * t * p2[0], y = (1 - t) ** 2 * p0[1] + 2 * t * (1 - t) * p1[1] + t * t * p2[1];
  const tx = 2 * (1 - t) * (p1[0] - p0[0]) + 2 * t * (p2[0] - p1[0]), ty = 2 * (1 - t) * (p1[1] - p0[1]) + 2 * t * (p2[1] - p1[1]), a = Math.atan2(ty, tx);
  for (const sg of [1, -1]) d += leaf(x, y, len * (0.7 + 0.3 * t), a + sg * side * 0.7, 0.34); } return d; };
/** An irregular (torn / deckled) edge from (x0, y) to (x1, y): jagged with fibres. */
const tornEdge = (r, x0, x1, y, amp, step, dir = 1) => { const pts = []; let v = r(); const len = Math.abs(x1 - x0); let t = 0;
  while (t < len) { v = v * 0.55 + r() * 0.45; const j = r() < 0.18 ? r() * 0.9 : 0; pts.push([x0 + Math.sign(x1 - x0) * t, y + dir * amp * Math.min(1, 0.15 + 0.7 * v + j * 0.5)]); t += step * (0.45 + r() * 0.9); }
  pts.push([x1, y + dir * amp * 0.5]); return pts; };
/** A perforated (postage stamp) outline: rect with semicircle bites along every edge. */
const perf = (x, y, w, h, r) => { const nx = Math.max(3, Math.round(w / (r * 3.2))), ny = Math.max(3, Math.round(h / (r * 3.2))); let d = `M${P(x, y)}`;
  const bite = (ex, ey, sx, sy) => `L${P(ex - sx * r, ey - sy * r)}A${n(r)} ${n(r)} 0 0 0 ${P(ex + sx * r, ey + sy * r)}`;
  for (let i = 1; i < nx; i++) d += bite(x + (w * i) / nx, y, 1, 0); d += `L${P(x + w, y)}`;
  for (let j = 1; j < ny; j++) d += bite(x + w, y + (h * j) / ny, 0, 1); d += `L${P(x + w, y + h)}`;
  for (let i = nx - 1; i > 0; i--) d += bite(x + (w * i) / nx, y + h, -1, 0); d += `L${P(x, y + h)}`;
  for (let j = ny - 1; j > 0; j--) d += bite(x, y + (h * j) / ny, 0, -1); return d + 'Z'; };
/** Zigzag-ended tape strip. */
const tapeP = (w, h, z, rough = null) => { let d = 'M0 0'; const zz = Math.max(2, z);
  for (let y = 0; y < h; y += zz) d += `L${n(rough ? rough() * zz : (y / zz) % 2 ? zz * 0.6 : 0)} ${n(Math.min(h, y + zz))}`;
  d += `H${n(w)}`; for (let y = h; y > 0; y -= zz) d += `L${n(w - (rough ? rough() * zz : ((h - y) / zz) % 2 ? zz * 0.6 : 0))} ${n(Math.max(0, y - zz))}`; return d + 'Z'; };
const clip = (id, d) => `<clipPath id="${id}"><path d="${d}"/></clipPath>`;

// ---- ornaments reused by shapes and frames
/** A filigree corner in a unit square (corner at 0,0, arms along +x and +y), size s, stroke width sw. */
const filigree = (s, c, sw) => { const a = s;
  return `<path d="M${P(0, a)}V0H${n(a)}" ${line(c, sw * 1.3)}/>`
    + `<path d="${curl(a * 0.42, a * 0.17, a * 0.13, Math.PI, 1)}M${P(a * 0.17, a * 0.17)}Q${P(a * 0.3, a * 0.02)} ${P(a * 0.42, a * 0.04)}" ${line(c, sw)}/>`
    + `<path d="${curl(a * 0.17, a * 0.42, a * 0.13, -Math.PI / 2, -1)}M${P(a * 0.17, a * 0.17)}Q${P(a * 0.02, a * 0.3)} ${P(a * 0.04, a * 0.42)}" ${line(c, sw)}/>`
    + `<path d="M${P(a * 0.12, a * 0.12)}C${P(a * 0.32, a * 0.32)} ${P(a * 0.5, a * 0.22)} ${P(a * 0.66, a * 0.08)}M${P(a * 0.12, a * 0.12)}C${P(a * 0.32, a * 0.32)} ${P(a * 0.22, a * 0.5)} ${P(a * 0.08, a * 0.66)}" ${line(c, sw * 0.8)}/>`
    + `<path d="${leaf(a * 0.2, a * 0.2, a * 0.2, Math.PI / 4, 0.42)}${ell(a * 0.66, a * 0.08, a * 0.025)}${ell(a * 0.08, a * 0.66, a * 0.025)}${ell(a * 0.08, a * 0.08, a * 0.035)}" fill="${c}"/>`; };
/** A gilded flourish corner (filled, uses paint p for strokes). */
const flourish = (s, p, sw) => { const a = s;
  return `<path d="M${P(a * 0.04, a * 0.96)}C${P(a * 0.04, a * 0.4)} ${P(a * 0.4, a * 0.04)} ${P(a * 0.96, a * 0.04)}" ${line(p, sw * 1.6)}/>`
    + `<path d="${curl(a * 0.3, a * 0.3, a * 0.16, Math.PI * 1.25, 1, 1.3)}" ${line(p, sw)}/>`
    + `<path d="M${P(a * 0.18, a * 0.5)}C${P(a * 0.1, a * 0.72)} ${P(a * 0.26, a * 0.86)} ${P(a * 0.18, a * 0.96)}M${P(a * 0.5, a * 0.18)}C${P(a * 0.72, a * 0.1)} ${P(a * 0.86, a * 0.26)} ${P(a * 0.96, a * 0.18)}" ${line(p, sw * 0.9)}/>`
    + `<path d="${curl(a * 0.24, a * 0.74, a * 0.08, 0, -1, 1.1, 16)}${curl(a * 0.74, a * 0.24, a * 0.08, Math.PI / 2, 1, 1.1, 16)}" ${line(p, sw * 0.8)}/>`
    + `<path d="${leaf(a * 0.11, a * 0.11, a * 0.18, Math.PI / 4, 0.45)}${leaf(a * 0.34, a * 0.12, a * 0.14, -0.2, 0.4)}${leaf(a * 0.12, a * 0.34, a * 0.14, Math.PI / 2 + 0.2, 0.4)}" fill="${p}"/>`; };
/** A classic album photo corner (triangle pocket) at (0,0), size s. */
const paperCorner = (s, F, S) => `<path d="M0 0H${n(s)}L0 ${n(s)}Z" fill="${F}"/><path d="M${P(s * 0.86, s * 0.1)}L${P(s * 0.1, s * 0.86)}" ${line(S, Math.max(0.5, s * 0.025))} opacity=".55"/>`;
const decoCorner = (s, c, sw) => `<path d="M0 ${n(s)}V0H${n(s)}M${P(s * 0.18, s * 0.8)}V${n(s * 0.18)}H${n(s * 0.8)}M${P(s * 0.36, s * 0.55)}V${n(s * 0.36)}H${n(s * 0.55)}" ${line(c, sw)} stroke-linecap="square"/><path d="M${P(s * 0.06, s * 0.06)}h${n(s * 0.07)}v${n(s * 0.07)}h${n(-s * 0.07)}Z" fill="${c}"/>`;
/** Draws `one(s)` (a corner at 0,0) in all four corners of w x h. */
const corners = (w, h, s, one) => [[0, 0, 1, 1], [w, 0, -1, 1], [0, h, 1, -1], [w, h, -1, -1]].map(([x, y, sx, sy]) => `<g transform="translate(${n(x)} ${n(y)}) scale(${sx} ${sy})">${one(s)}</g>`).join('');
/** Wax seal blob outline (irregular circle). */
const blob = (cx, cy, R, seed, k = 22, j = 0.07) => { const r = rng(seed); return `M${Array.from({ length: k }, (_, i) => { const a = (i / k) * TAU, rr = R * (1 - j + r() * j * 2); return P(cx + rr * Math.cos(a), cy + rr * Math.sin(a)); }).join('L')}Z`; };
const heartD = (cx, cy, s) => `M${P(cx, cy + s * 0.42)}C${P(cx - s * 0.62, cy + s * 0.02)} ${P(cx - s * 0.56, cy - s * 0.5)} ${P(cx - s * 0.24, cy - s * 0.5)}C${P(cx - s * 0.1, cy - s * 0.5)} ${P(cx - s * 0.02, cy - s * 0.42)} ${P(cx, cy - s * 0.3)}C${P(cx + s * 0.02, cy - s * 0.42)} ${P(cx + s * 0.1, cy - s * 0.5)} ${P(cx + s * 0.24, cy - s * 0.5)}C${P(cx + s * 0.56, cy - s * 0.5)} ${P(cx + s * 0.62, cy + s * 0.02)} ${P(cx, cy + s * 0.42)}Z`;
const flower = (cx, cy, r, k = 6) => Array.from({ length: k }, (_, i) => leaf(cx, cy, r, (i / k) * TAU - Math.PI / 2, 0.42)).join('');

// ---- shapes
const S_ = [];
const add = (key, label, cat, aspect, draw, extra = {}) => S_.push({ key, label, cat, aspect, draw, fit: 'stretch', ...extra });
const art = (key, label, cat, vw, vh, fn, extra = {}) => S_.push({ key, label, cat, aspect: vw / vh, draw: fit(vw, vh, fn), fit: 'contain', ...extra });
const GOLD = { fill: '#C99A1E', stroke: '#FFFFFF' };

// Banners & ribbons
add('ribbon-fold', 'Folded ribbon banner', 'Banners & ribbons', 4, (w, h, { F, S, SW }) => { const t = h * 0.24, e = Math.min(w * 0.16, h * 0.9), bh = h - t, cut = e * 0.35;
  const tail = (x0, dir) => `M${P(x0, t)}H${n(x0 - dir * e)}L${P(x0 - dir * (e - cut), t + bh / 2)}L${P(x0 - dir * e, h)}H${n(x0)}Z`;
  return `<path d="${tail(e * 0.95, 1)}${tail(w - e * 0.95, -1)}" fill="${shade(F, -0.28)}"${ol(S, SW)}/><path d="M${P(e * 0.6, bh)}L${P(e * 0.95, h)}V${n(bh)}ZM${P(w - e * 0.6, bh)}L${P(w - e * 0.95, h)}V${n(bh)}Z" fill="${shade(F, -0.5)}"/>`
    + `<path d="${rect(e * 0.6, 0, w - e * 1.2, bh)}" fill="${F}"${ol(S, SW)}/><path d="M${P(e * 0.6 + bh * 0.12, bh * 0.14)}H${n(w - e * 0.6 - bh * 0.12)}M${P(e * 0.6 + bh * 0.12, bh * 0.86)}H${n(w - e * 0.6 - bh * 0.12)}" ${line(S, Math.max(0.6, bh * 0.035))} stroke-dasharray="${n(bh * 0.08)} ${n(bh * 0.06)}" opacity=".8"/>`; }, { tags: ['ribbon', 'banner', 'title', 'classic'], fill: '#B83A4B', stroke: '#FFFFFF' });
add('ribbon-arched', 'Arched ribbon banner', 'Banners & ribbons', 3.2, (w, h, { F, S, SW }) => { const bh = h * 0.42, sag = h - bh - h * 0.06, e = Math.min(w * 0.14, h * 0.7);
  const top = (y) => `M${P(e, y + sag * 0.55)}Q${P(w / 2, y - sag * 0.55)} ${P(w - e, y + sag * 0.55)}`;
  const band = `${top(0)}V${n(bh + sag * 0.55)}Q${P(w / 2, bh - sag * 0.55)} ${P(e, bh + sag * 0.55)}Z`;
  const tail = (x, d) => `M${P(x, sag * 0.55 + bh * 0.3)}H${n(x - d * e)}L${P(x - d * e * 0.62, sag * 0.55 + bh * 0.8 + h * 0.04)}L${P(x - d * e, h - h * 0.02)}H${n(x)}Z`;
  return `<path d="${tail(e * 1.05, 1)}${tail(w - e * 1.05, -1)}" fill="${shade(F, -0.3)}"${ol(S, SW)}/><path d="${band}" fill="${F}"${ol(S, SW)}/><path d="M${P(e * 1.2, sag * 0.55 + bh * 0.16)}Q${P(w / 2, -sag * 0.55 + bh * 0.16)} ${P(w - e * 1.2, sag * 0.55 + bh * 0.16)}" ${line(S, Math.max(0.6, bh * 0.04))} opacity=".7"/>`; }, { tags: ['ribbon', 'banner', 'curved', 'title'], fill: '#1D4E6E', stroke: '#F5C842' });
add('banner-scroll', 'Parchment scroll', 'Banners & ribbons', 3.6, (w, h, { F, S, SW, uid }) => { const r = Math.min(h * 0.22, w * 0.08), y0 = h * 0.12, y1 = h * 0.88;
  const roll = (x) => `<path d="${rrect(x - r, 0, 2 * r, h, r)}" fill="url(#${uid}r)"${ol(S, SW)}/><path d="${ell(x, h - r * 0.9, r * 0.62, r * 0.55)}" fill="${shade(F, -0.35)}"/><path d="${curl(x, h - r * 0.9, r * 0.5, 0, 1, 1, 12)}" ${line(shade(F, -0.55), Math.max(0.4, r * 0.08))}/>`;
  return `<defs><linearGradient id="${uid}r" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${shade(F, -0.3)}"/><stop offset=".45" stop-color="${shade(F, 0.25)}"/><stop offset="1" stop-color="${shade(F, -0.25)}"/></linearGradient></defs>`
    + `<path d="M${P(r, y0)}H${n(w - r)}V${n(y1)}H${n(r)}Z" fill="${F}"${ol(S, SW)}/><path d="M${P(r * 2, y0 + (y1 - y0) * 0.14)}H${n(w - r * 2)}M${P(r * 2, y1 - (y1 - y0) * 0.14)}H${n(w - r * 2)}" ${line(shade(F, -0.25), Math.max(0.4, h * 0.012))}/>` + roll(r) + roll(w - r); },
  { tags: ['scroll', 'parchment', 'vintage', 'title', 'certificate'], fill: '#EFE3CF', stroke: '#8C6A48' });
add('bunting', 'Bunting flags', 'Banners & ribbons', 4.5, (w, h, { F, S, SW }) => { const k = Math.max(3, Math.round(w / (h * 0.85))), fw = w / k, sag = h * 0.16; let s = '';
  const y = (x) => sag * 4 * (x / w) * (1 - x / w) + h * 0.06;
  for (let i = 0; i < k; i++) { const x0 = i * fw + fw * 0.06, x1 = (i + 1) * fw - fw * 0.06, xm = (x0 + x1) / 2;
    s += `<path d="M${P(x0, y(x0))}L${P(x1, y(x1))}L${P(xm, y(xm) + h * 0.72)}Z" fill="${i % 2 ? S : F}"${ol(shade(F, -0.4), SW)}/>`; }
  return `<path d="M0 ${n(h * 0.06)}Q${P(w / 2, h * 0.06 + sag * 2)} ${P(w, h * 0.06)}" ${line(shade(F, -0.45), Math.max(0.6, h * 0.025))}/>` + s; }, { tags: ['bunting', 'party', 'flags', 'birthday', 'garden'], fill: '#2C7DA0', stroke: '#F5C842' });
add('banner-fishtail', 'Fishtail banner', 'Banners & ribbons', 4.2, (w, h, { F, S, SW }) => { const c = Math.min(h * 0.45, w * 0.12);
  return `<path d="M0 0H${n(w)}L${P(w - c, h / 2)}L${P(w, h)}H0Z" fill="${F}"${ol(S, SW)}/><path d="M${P(h * 0.12, h * 0.15)}V${n(h * 0.85)}" ${line(S, Math.max(0.8, h * 0.06))}/>`; }, { tags: ['banner', 'modern', 'title', 'flag'], fill: '#0A1640', stroke: '#F5C842' });
add('pennant', 'Pennant flag', 'Banners & ribbons', 2.6, (w, h, { F, S, SW }) => `<path d="M${P(h * 0.08, 0)}L${P(w, h * 0.5)}L${P(h * 0.08, h)}Z" fill="${F}"${ol(S, SW)}/><path d="M${P(h * 0.08, 0)}V${n(h)}" ${line(S, Math.max(1, h * 0.12))} stroke-linecap="butt"/><path d="M${P(h * 0.3, h * 0.2)}L${P(w * 0.82, h * 0.5)}L${P(h * 0.3, h * 0.8)}" ${line(S, Math.max(0.5, h * 0.02))} opacity=".6"/>`,
  { tags: ['pennant', 'sports', 'team', 'retro', 'flag'], fill: '#B83A4B', stroke: '#FBF7F0' });
art('ribbon-bow', 'Ribbon bow', 'Banners & ribbons', 120, 90, ({ F, S, SW }) => `<path d="M60 44C46 70 40 80 30 88L44 88L50 80L56 88C60 74 62 60 60 44ZM60 44C74 70 80 80 90 88L76 88L70 80L64 88C60 74 58 60 60 44Z" fill="${shade(F, -0.2)}"${ol(S, SW)}/>`
  + `<path d="M60 40C44 18 14 6 8 22C4 36 20 54 60 46ZM60 40C76 18 106 6 112 22C116 36 100 54 60 46Z" fill="${F}"${ol(S, SW)}/><path d="M56 40C40 28 22 22 16 26M64 40C80 28 98 22 104 26" ${line(shade(F, -0.35), 1.8)}/>`
  + `<path d="${rrect(52, 34, 16, 16, 4)}" fill="${shade(F, -0.12)}"${ol(S, SW)}/>`, { tags: ['bow', 'gift', 'ribbon', 'christmas', 'elegant'], fill: '#B83A4B', stroke: '#7A2336' });
add('banner-deco', 'Art deco banner', 'Banners & ribbons', 4.5, (w, h, { F, S, SW }) => { const s = Math.min(h * 0.3, w * 0.06);
  const d = `M${P(s * 2, 0)}H${n(w - s * 2)}V${n(h * 0.18)}H${n(w - s)}V${n(h * 0.34)}H${n(w)}V${n(h * 0.66)}H${n(w - s)}V${n(h * 0.82)}H${n(w - s * 2)}V${n(h)}H${n(s * 2)}V${n(h * 0.82)}H${n(s)}V${n(h * 0.66)}H0V${n(h * 0.34)}H${n(s)}V${n(h * 0.18)}H${n(s * 2)}Z`;
  const fan = (x, dir) => Array.from({ length: 4 }, (_, i) => `M${P(x, h / 2)}L${P(x + dir * s * 0.9, h * (0.3 + i * 0.133))}`).join('');
  return `<path d="${d}" fill="${F}"${ol(S, SW)}/><path d="M${P(s * 2.5, h * 0.12)}H${n(w - s * 2.5)}M${P(s * 2.5, h * 0.88)}H${n(w - s * 2.5)}" ${line(S, Math.max(0.6, h * 0.03))}/><path d="M${P(s * 2.5, h * 0.2)}H${n(w - s * 2.5)}M${P(s * 2.5, h * 0.8)}H${n(w - s * 2.5)}" ${line(S, Math.max(0.4, h * 0.012))}/>`
    + `<path d="${fan(s * 0.35, 1)}${fan(w - s * 0.35, -1)}" ${line(S, Math.max(0.4, h * 0.02))}/>`; },
  { tags: ['art deco', 'gatsby', 'elegant', 'title', 'anniversary'], fill: '#1B1B1B', stroke: '#C99A1E' });

// Labels & tags
add('label-bracket', 'Bracket label', 'Labels & tags', 2.6, (w, h, { F, S, SW }) => { const i = Math.min(w, h) * 0.08;
  return `<path d="${bracket(0, 0, w, h)}" fill="${F}"${ol(S, SW)}/><path d="${bracket(i, i, w - 2 * i, h - 2 * i)}" ${line(S, Math.max(0.6, Math.min(w, h) * 0.018))}/>`; }, { tags: ['label', 'vintage', 'classic', 'title', 'apothecary'], fill: '#EFE3CF', stroke: '#8C6A48' });
add('label-notched', 'Notched-corner label', 'Labels & tags', 2.2, (w, h, { F, S, SW }) => { const s = Math.min(w, h), r = s * 0.18, i = s * 0.07;
  return `<path d="${notchRect(0, 0, w, h, r)}" fill="${F}"${ol(S, SW)}/><path d="${notchRect(i, i, w - 2 * i, h - 2 * i, r - i * 0.4)}" ${line(S, Math.max(0.6, s * 0.018))}/><path d="${notchRect(i * 1.8, i * 1.8, w - 3.6 * i, h - 3.6 * i, r - i * 0.9)}" ${line(S, Math.max(0.4, s * 0.008))} opacity=".7"/>`; },
  { tags: ['label', 'vintage', 'ticket', 'classic'], fill: '#FBF7F0', stroke: '#7A2336' });
add('label-brace', 'Curly brace label', 'Labels & tags', 3, (w, h, { F, S, SW }) => { const i = Math.min(w, h) * 0.09;
  return `<path d="${brace(0, 0, w, h)}" fill="${F}"${ol(S, SW)}/><path d="${brace(i * 1.3, i, w - 2.6 * i, h - 2 * i)}" ${line(S, Math.max(0.6, Math.min(w, h) * 0.02))}/>`; }, { tags: ['label', 'elegant', 'wedding', 'title'], fill: '#FFFFFF', stroke: '#C99A1E' });
add('label-octagon', 'Octagon label', 'Labels & tags', 2.4, (w, h, { F, S, SW }) => { const s = Math.min(w, h), c = s * 0.22, i = s * 0.07;
  return `<path d="${octa(0, 0, w, h, c)}" fill="${F}"${ol(S, SW)}/><path d="${octa(i, i, w - 2 * i, h - 2 * i, c * 0.8)}" ${line(S, Math.max(0.6, s * 0.022))}/>`; }, { tags: ['label', 'modern', 'masculine', 'industrial'], fill: '#1D4E6E', stroke: '#FFFFFF' });
add('label-oval', 'Oval label', 'Labels & tags', 1.8, (w, h, { F, S, SW }) => { const s = Math.min(w, h), i = s * 0.06;
  return `<path d="${ell(w / 2, h / 2, w / 2, h / 2)}" fill="${F}"${ol(S, SW)}/><path d="${ell(w / 2, h / 2, w / 2 - i, h / 2 - i)}" ${line(S, Math.max(0.7, s * 0.025))}/><path d="${ell(w / 2, h / 2, w / 2 - i * 1.8, h / 2 - i * 1.8)}" ${line(S, Math.max(0.4, s * 0.008))}/>`; },
  { tags: ['label', 'oval', 'elegant', 'classic'], fill: '#2E5E3A', stroke: '#F6EFE4' });
add('label-arch', 'Arched label', 'Labels & tags', 0.75, (w, h, { F, S, SW }) => { const s = Math.min(w, h), i = s * 0.07;
  return `<path d="${archP(0, 0, w, h)}" fill="${F}"${ol(S, SW)}/><path d="${archP(i, i, w - 2 * i, h - 2 * i)}" ${line(S, Math.max(0.6, s * 0.02))}/>`; }, { tags: ['arch', 'label', 'modern', 'boho', 'title'], fill: '#C9A47A', stroke: '#FFFFFF' });
add('ticket-stub', 'Ticket stub', 'Labels & tags', 2.3, (w, h, { F, S, SW }) => { const r = h * 0.14, px = w * 0.74;
  const d = `M0 0H${n(px - r)}A${n(r)} ${n(r)} 0 0 0 ${P(px + r, 0)}H${n(w)}V${n(h / 2 - r)}A${n(r)} ${n(r)} 0 0 0 ${P(w, h / 2 + r)}V${n(h)}H${n(px + r)}A${n(r)} ${n(r)} 0 0 0 ${P(px - r, h)}H0V${n(h / 2 + r)}A${n(r)} ${n(r)} 0 0 0 ${P(0, h / 2 - r)}Z`;
  return `<path d="${d}" fill="${F}"${ol(S, SW)}/><path d="M${P(px, r * 1.4)}V${n(h - r * 1.4)}" ${line(S, Math.max(0.8, h * 0.02))} stroke-dasharray="${n(h * 0.04)} ${n(h * 0.045)}"/><path d="${rect(h * 0.12, h * 0.12, px - r - h * 0.2, h * 0.76)}" ${line(S, Math.max(0.5, h * 0.012))} opacity=".7"/>`; },
  { tags: ['ticket', 'admission', 'concert', 'travel', 'movie'], fill: '#F5C842', stroke: '#1B1B1B' });
add('luggage-tag', 'Luggage tag', 'Labels & tags', 2, (w, h, { F, S, SW }) => { const c = h * 0.3, x0 = h * 0.18, r = h * 0.1, cx = x0 + c * 0.9;
  return `<path d="M${P(cx - r * 1.6, h * 0.5)}C${P(cx - h * 0.6, h * 0.05)} ${P(h * 0.02, h * 0.1)} ${P(0, h * 0.02)}" ${line(shade(S, -0.1), Math.max(0.8, h * 0.025))}/>`
    + `<path d="M${P(x0 + c, 0)}H${n(w)}V${n(h)}H${n(x0 + c)}L${P(x0, h - c)}V${n(c)}Z${ell(cx, h / 2, r)}" fill="${F}" fill-rule="evenodd"${ol(S, SW)}/><path d="${ell(cx, h / 2, r * 1.65)}${ell(cx, h / 2, r)}" fill="${S}" fill-rule="evenodd" opacity=".9"/>`
    + `<path d="M${P(x0 + c * 2.1, h * 0.38)}H${n(w - h * 0.12)}M${P(x0 + c * 2.1, h * 0.58)}H${n(w - h * 0.12)}M${P(x0 + c * 2.1, h * 0.78)}H${n(w - h * 0.12)}" ${line(S, Math.max(0.5, h * 0.015))} opacity=".55"/>`; },
  { tags: ['luggage', 'travel', 'tag', 'vacation', 'adventure'], fill: '#C9A47A', stroke: '#5A4636' });
add('tag-scalloped', 'Scalloped tag', 'Labels & tags', 0.6, (w, h, { F, S, SW }) => { const k = Math.max(4, Math.round(w / (Math.min(w, h) * 0.18))), r = w / k / 2, hr = w * 0.08; let d = `M0 ${n(w * 0.32)}L${P(w * 0.32, 0)}H${n(w * 0.68)}L${P(w, w * 0.32)}V${n(h - r)}`;
  for (let i = k - 1; i >= 0; i--) d += `A${n(r)} ${n(r)} 0 0 1 ${P(i * 2 * r, h - r)}`;
  return `<path d="${d}Z${ell(w / 2, w * 0.24, hr)}" fill="${F}" fill-rule="evenodd"${ol(S, SW)}/><path d="${ell(w / 2, w * 0.24, hr * 1.6)}${ell(w / 2, w * 0.24, hr)}" fill="${S}" fill-rule="evenodd"/><path d="M${P(w * 0.14, w * 0.5)}H${n(w * 0.86)}" ${line(S, Math.max(0.5, w * 0.02))} stroke-dasharray="${n(w * 0.04)} ${n(w * 0.03)}"/>`; },
  { tags: ['tag', 'gift', 'scalloped', 'vintage', 'christmas'], fill: '#FBF7F0', stroke: '#B83A4B' });

// Frames (empty decorative frames placed over photos)
const ring = (outer, inner) => `${outer}${inner}`;
add('frame-oval-gilt', 'Gilded oval frame', 'Frames', 0.8, (w, h, { F, SW, S, uid }) => { const s = Math.min(w, h), t = s * 0.085, cx = w / 2, cy = h / 2; let beads = '';
  const k = Math.round((Math.PI * (w + h)) / 2 / (s * 0.045)); for (let i = 0; i < k; i++) { const a = (i / k) * TAU; beads += ell(cx + (w / 2 - t * 0.78) * Math.cos(a), cy + (h / 2 - t * 0.78) * Math.sin(a), s * 0.011); }
  return `<defs>${gold(`${uid}g`, F)}${gold(`${uid}h`, F, 1, 0.2)}</defs><path d="${ring(ell(cx, cy, w / 2, h / 2), ell(cx, cy, w / 2 - t, h / 2 - t))}" fill="url(#${uid}g)" fill-rule="evenodd"${ol(S, SW)}/>`
    + `<path d="${ring(ell(cx, cy, w / 2 - t * 0.42, h / 2 - t * 0.42), ell(cx, cy, w / 2 - t * 0.56, h / 2 - t * 0.56))}" fill="url(#${uid}h)" fill-rule="evenodd"/><path d="${beads}" fill="${shade(F, 0.6)}"/>`
    + `<path d="${ell(cx, cy, w / 2 - t * 0.02, h / 2 - t * 0.02)}" ${line(shade(F, -0.5), Math.max(0.4, s * 0.006))}/><path d="${ell(cx, cy, w / 2 - t, h / 2 - t)}" ${line(shade(F, -0.55), Math.max(0.4, s * 0.008))}/>`; },
  { tags: ['oval', 'gold', 'gilded', 'ornate', 'wedding', 'vintage', 'frame'], ...GOLD });
add('frame-gilt', 'Gilded moulding frame', 'Frames', 0.8, (w, h, { F, S, SW, uid }) => { const s = Math.min(w, h), t = s * 0.08; let beads = ''; const bs = s * 0.032;
  for (let x = t; x <= w - t + 0.1; x += bs) beads += ell(x, t * 0.72, bs * 0.3) + ell(x, h - t * 0.72, bs * 0.3);
  for (let y = t + bs; y <= h - t - bs + 0.1; y += bs) beads += ell(t * 0.72, y, bs * 0.3) + ell(w - t * 0.72, y, bs * 0.3);
  return `<defs>${gold(`${uid}g`, F)}</defs><path d="${rect(0, 0, w, h)}${rect(t, t, w - 2 * t, h - 2 * t)}" fill="url(#${uid}g)" fill-rule="evenodd"${ol(S, SW)}/>`
    + `<path d="${rect(t * 0.3, t * 0.3, w - t * 0.6, h - t * 0.6)}" ${line(shade(F, -0.45), Math.max(0.4, s * 0.006))}/><path d="${beads}" fill="${shade(F, 0.55)}"/><path d="${rect(t, t, w - 2 * t, h - 2 * t)}" ${line(shade(F, -0.55), Math.max(0.5, s * 0.01))}/>`
    + corners(w, h, t * 1.15, (c) => `<path d="${ell(c * 0.5, c * 0.5, c * 0.26)}" fill="${shade(F, -0.3)}"/><path d="${star(c * 0.5, c * 0.5, c * 0.24, c * 0.1, 4, -90)}" fill="${shade(F, 0.55)}"/>`); },
  { tags: ['gold', 'gilded', 'ornate', 'traditional', 'frame', 'museum'], ...GOLD });
add('frame-deco', 'Art deco frame', 'Frames', 0.8, (w, h, { F, SW }) => { const s = Math.min(w, h), lw = Math.max(0.8, s * 0.012), c = s * 0.16, i = s * 0.035;
  return `<path d="${rect(i, i, w - 2 * i, h - 2 * i)}" ${line(F, lw)}/><path d="${rect(i * 2.2, i * 2.2, w - 4.4 * i, h - 4.4 * i)}" ${line(F, lw * 0.5)}/>` + corners(w, h, c, (q) => decoCorner(q, F, lw))
    + `<path d="M${P(w / 2 - s * 0.12, i)}L${P(w / 2, i + s * 0.07)}L${P(w / 2 + s * 0.12, i)}M${P(w / 2 - s * 0.12, h - i)}L${P(w / 2, h - i - s * 0.07)}L${P(w / 2 + s * 0.12, h - i)}" ${line(F, lw)}/>`; },
  { tags: ['art deco', 'gatsby', 'gold', 'elegant', 'frame', 'anniversary'], fill: '#C99A1E', stroke: '#FFFFFF' });
add('frame-double', 'Double-line frame', 'Frames', 0.8, (w, h, { F, SW }) => { const s = Math.min(w, h), lw = Math.max(0.8, s * 0.014);
  return `<path d="${rect(lw / 2, lw / 2, w - lw, h - lw)}" ${line(F, lw)}/><path d="${rect(s * 0.04, s * 0.04, w - s * 0.08, h - s * 0.08)}" ${line(F, lw * 0.45)}/>`; },
  { tags: ['frame', 'minimal', 'classic', 'modern', 'simple'], fill: '#1B1B1B', stroke: '#FFFFFF' });
add('frame-notched', 'Notched-corner frame', 'Frames', 0.8, (w, h, { F, S, SW }) => { const s = Math.min(w, h), t = s * 0.06, r = s * 0.12;
  return `<path d="${notchRect(0, 0, w, h, r)}${notchRect(t, t, w - 2 * t, h - 2 * t, r - t * 0.3)}" fill="${F}" fill-rule="evenodd"${ol(S, SW)}/><path d="${notchRect(t * 0.45, t * 0.45, w - 0.9 * t, h - 0.9 * t, r - t * 0.15)}" ${line(S, Math.max(0.5, s * 0.008))} opacity=".8"/>`; },
  { tags: ['frame', 'vintage', 'classic', 'label'], fill: '#7A2336', stroke: '#F6EFE4' });
add('frame-arch', 'Arch frame', 'Frames', 0.72, (w, h, { F, S, SW }) => { const s = Math.min(w, h), t = s * 0.05;
  return `<path d="${archP(0, 0, w, h)}${archP(t, t, w - 2 * t, h - 2 * t)}" fill="${F}" fill-rule="evenodd"${ol(S, SW)}/><path d="${archP(t * 1.9, t * 1.9, w - 3.8 * t, h - 3.8 * t)}" ${line(F, Math.max(0.5, s * 0.008))}/>`; },
  { tags: ['arch', 'frame', 'modern', 'boho', 'wedding'], fill: '#C9A47A', stroke: '#FFFFFF' });
add('frame-hexagon', 'Hexagon frame', 'Frames', 1.15, (w, h, { F, S, SW }) => { const s = Math.min(w, h), t = s * 0.05;
  return `<path d="${hexP(0, 0, w, h)}${hexP(t, t, w - 2 * t, h - 2 * t)}" fill="${F}" fill-rule="evenodd"${ol(S, SW)}/><path d="${hexP(t * 1.9, t * 1.9, w - 3.8 * t, h - 3.8 * t)}" ${line(F, Math.max(0.5, s * 0.008))}/>`; },
  { tags: ['hexagon', 'geometric', 'modern', 'masculine', 'frame'], fill: '#3A3A3A', stroke: '#FFFFFF' });
add('frame-offset', 'Offset modern frame', 'Frames', 0.8, (w, h, { F, S }) => { const s = Math.min(w, h), o = s * 0.045, lw = Math.max(0.8, s * 0.012), t = s * 0.035;
  return `<path d="${rect(o, 0, w - o, h - o)}${rect(o + t, t, w - o - 2 * t, h - o - 2 * t)}" fill="${S}" fill-rule="evenodd"/><path d="${rect(lw / 2, o + lw / 2, w - o - lw, h - o - lw)}" ${line(F, lw)}/>`; },
  { tags: ['modern', 'minimal', 'frame', 'contemporary'], fill: '#1B1B1B', stroke: '#F4898D' });
add('frame-filigree', 'Filigree frame', 'Frames', 0.8, (w, h, { F, SW }) => { const s = Math.min(w, h), lw = Math.max(0.7, s * 0.008), i = s * 0.04;
  return `<path d="${rect(i, i, w - 2 * i, h - 2 * i)}" ${line(F, lw)}/>` + corners(w, h, s * 0.26, (c) => filigree(c, F, lw * 1.2)); },
  { tags: ['filigree', 'ornate', 'vintage', 'wedding', 'elegant', 'frame'], fill: '#8C6A48', stroke: '#FFFFFF' });
add('frame-instant', 'Instant photo frame', 'Frames', 0.84, (w, h, { F, S, SW }) => { const s = Math.min(w, h), p = s * 0.06;
  return `<path d="${rect(0, 0, w, h)}${rect(p, p, w - 2 * p, Math.max(1, h - p - s * 0.24))}" fill="${F}" fill-rule="evenodd"${ol(S, SW)}/>`; },
  { tags: ['polaroid', 'instant', 'retro', 'frame', 'snapshot'], fill: '#FFFFFF', stroke: '#D6D6D6' });
add('frame-stamp', 'Postage stamp frame', 'Frames', 0.82, (w, h, { F, S, SW }) => { const s = Math.min(w, h), r = s * 0.028, t = s * 0.09;
  return `<path d="${perf(0, 0, w, h, r)}${rect(t, t, w - 2 * t, h - 2 * t)}" fill="${F}" fill-rule="evenodd"${ol(S, SW)}/><path d="${rect(t * 0.6, t * 0.6, w - 1.2 * t, h - 1.2 * t)}" ${line(S, Math.max(0.5, s * 0.008))}/>`; },
  { tags: ['stamp', 'postage', 'travel', 'vintage', 'frame', 'mail'], fill: '#FBF7F0', stroke: '#B83A4B' });
add('frame-circle-dots', 'Dotted circle frame', 'Frames', 1, (w, h, { F, S }) => { const s = Math.min(w, h), cx = w / 2, cy = h / 2, rx = w / 2, ry = h / 2, lw = Math.max(0.8, s * 0.012); let d = '';
  const k = Math.round((Math.PI * (w + h)) / 2 / (s * 0.05)); for (let i = 0; i < k; i++) { const a = (i / k) * TAU; d += ell(cx + (rx - s * 0.075) * Math.cos(a), cy + (ry - s * 0.075) * Math.sin(a), s * 0.01); }
  return `<path d="${ell(cx, cy, rx - lw / 2, ry - lw / 2)}" ${line(F, lw)}/><path d="${ell(cx, cy, rx - s * 0.035, ry - s * 0.035)}" ${line(F, lw * 0.45)}/><path d="${d}" fill="${S}"/>`; },
  { tags: ['circle', 'round', 'frame', 'elegant', 'modern'], fill: '#2C7DA0', stroke: '#C99A1E' });
add('frame-viewfinder', 'Viewfinder corners', 'Frames', 1.4, (w, h, { F }) => { const s = Math.min(w, h), lw = Math.max(1, s * 0.022), c = s * 0.18;
  return corners(w, h, c, (q) => `<path d="M${P(lw / 2, q)}V${n(lw / 2)}H${n(q)}" ${line(F, lw)} stroke-linecap="square"/>`) + `<path d="M${P(w / 2 - s * 0.04, h / 2)}H${n(w / 2 + s * 0.04)}M${P(w / 2, h / 2 - s * 0.04)}V${n(h / 2 + s * 0.04)}" ${line(F, lw * 0.5)}/>`; },
  { tags: ['camera', 'viewfinder', 'modern', 'masculine', 'travel', 'frame'], fill: '#FFFFFF', stroke: '#1B1B1B' });

// Photo corners
art('corner-classic', 'Album photo corner', 'Photo corners', 60, 60, ({ F, S }) => paperCorner(60, F, S), { tags: ['photo corner', 'album', 'classic', 'vintage'], fill: '#1B1B1B', stroke: '#FFFFFF' });
add('corners-classic', 'Album photo corners (set of 4)', 'Photo corners', 0.8, (w, h, { F, S }) => corners(w, h, Math.min(w, h) * 0.16, (c) => paperCorner(c, F, S)), { tags: ['photo corners', 'album', 'classic', 'vintage', 'set'], fill: '#1B1B1B', stroke: '#FFFFFF' });
art('corner-filigree', 'Filigree corner', 'Photo corners', 100, 100, ({ F }) => filigree(100, F, 2.2), { tags: ['filigree', 'corner', 'ornate', 'vintage', 'wedding'], fill: '#8C6A48', stroke: '#FFFFFF' });
add('corners-filigree', 'Filigree corners (set of 4)', 'Photo corners', 0.8, (w, h, { F }) => { const s = Math.min(w, h); return corners(w, h, s * 0.3, (c) => filigree(c, F, Math.max(0.7, s * 0.009))); }, { tags: ['filigree', 'corners', 'ornate', 'wedding', 'set'], fill: '#8C6A48', stroke: '#FFFFFF' });
art('corner-gilded', 'Gilded flourish corner', 'Photo corners', 100, 100, ({ F, uid }) => `<defs>${gold(`${uid}g`, F, 1, 1)}</defs>${flourish(100, `url(#${uid}g)`, 3.2)}`, { tags: ['gold', 'gilded', 'flourish', 'corner', 'elegant'], ...GOLD });
add('corners-gilded', 'Gilded flourish corners (set of 4)', 'Photo corners', 0.8, (w, h, { F, uid }) => { const s = Math.min(w, h); return `<defs>${gold(`${uid}g`, F, 1, 1)}</defs>` + corners(w, h, s * 0.3, (c) => flourish(c, `url(#${uid}g)`, Math.max(0.8, s * 0.011))); },
  { tags: ['gold', 'gilded', 'flourish', 'corners', 'wedding', 'set'], ...GOLD });
art('corner-deco', 'Art deco corner', 'Photo corners', 80, 80, ({ F }) => decoCorner(80, F, 2.4), { tags: ['art deco', 'corner', 'gatsby', 'modern'], fill: '#C99A1E', stroke: '#FFFFFF' });
add('corners-deco', 'Art deco corners (set of 4)', 'Photo corners', 0.8, (w, h, { F }) => { const s = Math.min(w, h); return corners(w, h, s * 0.2, (c) => decoCorner(c, F, Math.max(0.8, s * 0.01))); }, { tags: ['art deco', 'corners', 'gatsby', 'set'], fill: '#C99A1E', stroke: '#FFFFFF' });
add('corners-tape', 'Tape corners (set of 4)', 'Photo corners', 0.8, (w, h, { F, S }) => { const s = Math.min(w, h), tw = s * 0.3, th = s * 0.085;
  const strip = (c) => `<g transform="translate(${n(c * 0.12)} ${n(c * 0.12)}) rotate(-45)"><path d="${tapeP(tw, th, th * 0.22)}" transform="translate(${n(-tw / 2)} ${n(-th / 2)})" fill="${F}" opacity=".82"/><path d="M${P(-tw / 2, -th * 0.12)}H${n(tw / 2)}" ${line(S, th * 0.2)} opacity=".25"/></g>`;
  return corners(w, h, s, strip); }, { tags: ['washi', 'tape', 'corners', 'scrapbook', 'set'], fill: '#E8D9C0', stroke: '#FFFFFF' });
add('corners-lace', 'Lace corners (set of 4)', 'Photo corners', 0.8, (w, h, { F }) => { const s = Math.min(w, h), c = s * 0.22;
  const one = (q) => { const k = 6; let d = `M0 0H${n(q)}`; for (let i = 0; i < k; i++) { const t0 = i / k, t1 = (i + 1) / k, tm = (t0 + t1) / 2, bulge = q * 0.07;
      d += `Q${P(q * (1 - tm) + bulge, q * tm + bulge)} ${P(q * (1 - t1), q * t1)}`; } d += 'Z';
    let holes = ''; for (let i = 0; i < k; i++) { const t = (i + 0.5) / k; holes += ell(q * (1 - t) * 0.86 + q * 0.02, q * t * 0.86 + q * 0.02, q * 0.028); }
    for (let i = 0; i < 4; i++) { const t = (i + 0.5) / 4; holes += ell(q * (1 - t) * 0.6, q * t * 0.6, q * 0.022); }
    holes += flower(q * 0.2, q * 0.2, q * 0.09, 5) + ell(q * 0.06, q * 0.42, q * 0.02) + ell(q * 0.42, q * 0.06, q * 0.02);
    return `<path d="${d}${holes}" fill="${F}" fill-rule="evenodd"/>`; };
  return corners(w, h, c, one); }, { tags: ['lace', 'corners', 'vintage', 'wedding', 'set'], fill: '#FFFFFF', stroke: '#FFFFFF' });

// Flourishes & dividers
add('divider-swash', 'Swash underline', 'Flourishes & dividers', 7, (w, h, { F }) => `<path d="M${P(0, h * 0.7)}C${P(w * 0.28, h * 0.0)} ${P(w * 0.6, h * 1.25)} ${P(w, h * 0.08)}C${P(w * 0.66, h * 0.62)} ${P(w * 0.38, h * 0.52)} ${P(w * 0.2, h * 0.55)}C${P(w * 0.1, h * 0.57)} ${P(w * 0.04, h * 0.64)} ${P(0, h * 0.7)}Z" fill="${F}"/>`,
  { tags: ['swash', 'underline', 'script', 'elegant', 'divider'], fill: '#1B1B1B', stroke: '#FFFFFF' });
art('divider-scroll', 'Scroll flourish', 'Flourishes & dividers', 240, 60, ({ F }) => { const half = `<path d="M118 30C100 30 92 16 76 16C58 16 54 34 66 38C76 41 80 30 72 27M118 30C98 34 86 48 66 48C40 48 30 26 14 30C6 32 4 40 10 42" ${line(F, 2.4)}/>`
  + `<path d="${curl(16, 36, 7, -Math.PI / 2, -1, 1, 14)}" ${line(F, 2)}/><path d="${leaf(96, 28, 14, -2.4, 0.4)}${leaf(92, 36, 12, 2.5, 0.4)}${ell(46, 26, 2.6)}" fill="${F}"/>`;
  return `${half}<g transform="translate(240 0) scale(-1 1)">${half}</g><path d="M120 18L128 30L120 42L112 30Z" fill="${F}"/>`; }, { tags: ['scroll', 'flourish', 'vintage', 'wedding', 'elegant', 'divider'], fill: '#5A4636', stroke: '#FFFFFF' });
add('divider-laurel', 'Laurel divider', 'Flourishes & dividers', 5, (w, h, { F }) => { const len = Math.min(w * 0.46, h * 4), k = Math.max(3, Math.round(len / (h * 0.55))), lf = h * 0.38;
  const side = (dir) => { const x0 = w / 2 - dir * h * 0.25, x1 = w / 2 - dir * len; return `<path d="M${P(x0, h / 2)}Q${P((x0 + x1) / 2, h * 0.62)} ${P(x1, h / 2)}" ${line(F, Math.max(0.6, h * 0.04))}/><path d="${branch([x0, h / 2], [(x0 + x1) / 2, h * 0.62], [x1, h / 2], k, lf, dir)}" fill="${F}"/>`; };
  return side(1) + side(-1) + `<path d="${ell(w / 2, h / 2, h * 0.09)}" fill="${F}"/>`; }, { tags: ['laurel', 'leaves', 'botanical', 'classic', 'achievement', 'divider'], fill: '#4A8F4A', stroke: '#FFFFFF' });
add('divider-deco', 'Art deco divider', 'Flourishes & dividers', 8, (w, h, { F, S }) => { const m = w / 2, lw = Math.max(0.6, h * 0.06), d = h * 0.42;
  return `<path d="M0 ${n(h / 2)}H${n(m - d * 1.8)}M${n(m + d * 1.8)} ${n(h / 2)}H${n(w)}M${P(w * 0.12, h / 2 - h * 0.18)}H${n(m - d * 2.2)}M${P(m + d * 2.2, h / 2 - h * 0.18)}H${n(w * 0.88)}M${P(w * 0.12, h / 2 + h * 0.18)}H${n(m - d * 2.2)}M${P(m + d * 2.2, h / 2 + h * 0.18)}H${n(w * 0.88)}" ${line(F, lw)} stroke-linecap="butt"/>`
    + `<path d="${poly([[m, h / 2 - d], [m + d, h / 2], [m, h / 2 + d], [m - d, h / 2]])}" fill="${F}"/><path d="${poly([[m, h / 2 - d * 0.45], [m + d * 0.45, h / 2], [m, h / 2 + d * 0.45], [m - d * 0.45, h / 2]])}" fill="${S}"/>`
    + `<path d="${ell(m - d * 1.5, h / 2, h * 0.07)}${ell(m + d * 1.5, h / 2, h * 0.07)}" fill="${F}"/>`; }, { tags: ['art deco', 'divider', 'gatsby', 'elegant'], fill: '#C99A1E', stroke: '#1B1B1B' });
add('divider-dots', 'Graduated dot rule', 'Flourishes & dividers', 10, (w, h, { F }) => { const k = Math.max(5, Math.round(w / (h * 1.1))) | 1; let d = '';
  for (let i = 0; i < k; i++) { const t = Math.abs(i - (k - 1) / 2) / ((k - 1) / 2); d += ell((w * (i + 0.5)) / k, h / 2, Math.min(h * 0.36, (w / k) * 0.32) * (1 - 0.72 * t)); } return `<path d="${d}" fill="${F}"/>`; },
  { tags: ['dots', 'divider', 'modern', 'minimal'], fill: '#3A3A3A', stroke: '#FFFFFF' });
add('divider-sprig', 'Botanical sprig divider', 'Flourishes & dividers', 6, (w, h, { F, S }) => { const m = w / 2, sl = Math.min(w * 0.2, h * 1.6);
  return `<path d="M0 ${n(h / 2)}H${n(m - sl)}M${n(m + sl)} ${n(h / 2)}H${n(w)}" ${line(S, Math.max(0.5, h * 0.03))}/><path d="M${P(m - sl, h / 2)}Q${P(m, h * 0.35)} ${P(m + sl, h / 2)}" ${line(F, Math.max(0.6, h * 0.04))}/>`
    + `<path d="${branch([m - sl, h / 2], [m, h * 0.35], [m + sl, h / 2], 4, h * 0.42)}" fill="${F}"/>`; }, { tags: ['botanical', 'leaves', 'sprig', 'divider', 'garden', 'spring'], fill: '#4A8F4A', stroke: '#8C6A48' });
add('divider-modern', 'Modern line divider', 'Flourishes & dividers', 10, (w, h, { F }) => { const r = h * 0.2, m = w / 2, lw = Math.max(0.6, h * 0.06);
  return `<path d="M0 ${n(h / 2)}H${n(m - r * 3)}M${n(m + r * 3)} ${n(h / 2)}H${n(w)}" ${line(F, lw)}/><path d="${ell(m, h / 2, r)}" ${line(F, lw)}/>`; }, { tags: ['modern', 'minimal', 'divider', 'simple', 'masculine'], fill: '#1B1B1B', stroke: '#FFFFFF' });
add('divider-diamonds', 'Diamond divider', 'Flourishes & dividers', 8, (w, h, { F, S }) => { const m = w / 2, d = h * 0.4, lw = Math.max(0.6, h * 0.05);
  const dia = (x, s) => poly([[x, h / 2 - s], [x + s * 0.7, h / 2], [x, h / 2 + s], [x - s * 0.7, h / 2]]);
  return `<path d="M0 ${n(h / 2)}H${n(m - d * 2.4)}M${n(m + d * 2.4)} ${n(h / 2)}H${n(w)}" ${line(F, lw)}/><path d="${dia(m, d)}" fill="${F}"/><path d="${dia(m - d * 1.6, d * 0.45)}${dia(m + d * 1.6, d * 0.45)}" fill="${S}"/>`; },
  { tags: ['diamond', 'divider', 'classic', 'elegant'], fill: '#1D4E6E', stroke: '#C99A1E' });
add('divider-stars', 'Three stars divider', 'Flourishes & dividers', 8, (w, h, { F }) => { const m = w / 2, r = h * 0.42, lw = Math.max(0.6, h * 0.05);
  return `<path d="M0 ${n(h / 2)}H${n(m - r * 3.6)}M${n(m + r * 3.6)} ${n(h / 2)}H${n(w)}" ${line(F, lw)}/><path d="${star(m, h / 2 + r * 0.08, r, r * 0.42)}${star(m - r * 2.2, h / 2 + r * 0.06, r * 0.6, r * 0.25)}${star(m + r * 2.2, h / 2 + r * 0.06, r * 0.6, r * 0.25)}" fill="${F}"/>`; },
  { tags: ['stars', 'divider', 'americana', 'fourth of july', 'achievement'], fill: '#1D4E6E', stroke: '#FFFFFF' });
add('divider-wave', 'Wave line', 'Flourishes & dividers', 10, (w, h, { F }) => { const k = Math.max(2, Math.round(w / (h * 2.2))), sw = w / k, a = h * 0.32; let d = `M0 ${n(h / 2)}`;
  for (let i = 0; i < k; i++) d += `C${P(i * sw + sw * 0.25, h / 2 - a * 1.3)} ${P(i * sw + sw * 0.25, h / 2 - a * 1.3)} ${P(i * sw + sw * 0.5, h / 2)}S${P(i * sw + sw * 0.75, h / 2 + a * 1.3)} ${P((i + 1) * sw, h / 2)}`;
  return `<path d="${d}" ${line(F, Math.max(0.8, h * 0.1))}/>`; }, { tags: ['wave', 'ocean', 'beach', 'playful', 'divider'], fill: '#2C7DA0', stroke: '#FFFFFF' });
add('divider-arrow', 'Feather arrow', 'Flourishes & dividers', 8, (w, h, { F }) => { const lw = Math.max(0.6, h * 0.05), hd = h * 0.4, fx = w * 0.05, k = 3; let f = '';
  for (let i = 0; i < k; i++) { const x = fx + i * h * 0.3; f += `M${P(x + h * 0.32, h / 2)}L${P(x, h * 0.12)}M${P(x + h * 0.32, h / 2)}L${P(x, h * 0.88)}`; }
  return `<path d="M${P(fx, h / 2)}H${n(w - hd * 0.6)}${f}" ${line(F, lw)}/><path d="M${P(w, h / 2)}L${P(w - hd * 1.3, h / 2 - hd * 0.75)}L${P(w - hd, h / 2)}L${P(w - hd * 1.3, h / 2 + hd * 0.75)}Z" fill="${F}"/>`; },
  { tags: ['arrow', 'boho', 'adventure', 'camping', 'masculine', 'divider'], fill: '#5A4636', stroke: '#FFFFFF' });
art('flourish-heart', 'Heart flourish', 'Flourishes & dividers', 200, 60, ({ F }) => `<path d="${heartD(100, 32, 30)}" fill="${F}"/><path d="M80 32C64 18 48 44 30 30C18 21 22 10 30 12M120 32C136 18 152 44 170 30C182 21 178 10 170 12M78 38C60 50 30 54 4 40M122 38C140 50 170 54 196 40" ${line(F, 2)}/><path d="${curl(28, 18, 6, Math.PI * 0.2, -1, 1, 12)}${curl(172, 18, 6, Math.PI * 0.8, 1, 1, 12)}" ${line(F, 1.8)}/>`,
  { tags: ['heart', 'flourish', 'love', 'wedding', 'valentine', 'divider'], fill: '#B83A4B', stroke: '#FFFFFF' });
art('flourish-ornament', 'Ornamental centrepiece', 'Flourishes & dividers', 160, 70, ({ F }) => { const half = `<path d="M80 35C70 20 54 16 44 24C36 30 40 42 50 40C56 39 56 32 51 31M80 35C66 46 44 58 24 50C10 44 8 30 18 26C26 23 30 32 24 34M44 24C34 14 20 14 10 20" ${line(F, 2.2)}/><path d="${leaf(62, 30, 13, -2.3)}${leaf(60, 42, 12, 2.4)}${leaf(12, 20, 9, -2.8)}" fill="${F}"/>`;
  return `${half}<g transform="translate(160 0) scale(-1 1)">${half}</g><path d="${ell(80, 35, 5)}" fill="${F}"/><path d="${leaf(80, 30, 16, -Math.PI / 2, 0.38)}${leaf(80, 40, 12, Math.PI / 2, 0.38)}" fill="${F}"/>`; },
  { tags: ['ornament', 'flourish', 'vintage', 'victorian', 'elegant'], fill: '#2E5E3A', stroke: '#FFFFFF' });

// Stamps & seals
const waxSeal = (motif) => ({ F, S, SW, uid }) => { const c = 60;
  return `<defs>${radial(`${uid}r`, F)}<radialGradient id="${uid}i" cx=".5" cy=".5" r=".5"><stop offset=".7" stop-color="${shade(F, -0.25)}"/><stop offset="1" stop-color="${shade(F, 0.15)}"/></radialGradient></defs>`
    + `<path d="${blob(c, c, 56, 'wax' + motif, 26, 0.06)}" fill="url(#${uid}r)"${ol(S, SW)}/><path d="${blob(c + 2, c + 3, 50, 'wax2' + motif, 18, 0.05)}" fill="${shade(F, -0.2)}" opacity=".35"/>`
    + `<path d="${ell(c, c, 38)}" fill="url(#${uid}i)"/><path d="${ell(c, c, 38)}" ${line(shade(F, -0.45), 1.6)}/><path d="${ell(c, c, 33)}" ${line(shade(F, 0.3), 1)} opacity=".7"/>`
    + `<g transform="translate(1.2 1.2)" fill="${shade(F, 0.35)}" opacity=".8">${motif === 'heart' ? `<path d="${heartD(c, c + 2, 34)}"/>` : motif === 'star' ? `<path d="${star(c, c + 1, 20, 8.5)}"/>` : `<path d="${flower(c, c, 16, 6)}"/>`}</g>`
    + `<g fill="${shade(F, -0.42)}">${motif === 'heart' ? `<path d="${heartD(c, c + 2, 34)}"/>` : motif === 'star' ? `<path d="${star(c, c + 1, 20, 8.5)}"/>` : `<path d="${flower(c, c, 16, 6)}"/><path d="${ell(c, c, 4)}" fill="${shade(F, 0.25)}"/>`}</g>`; };
art('seal-wax-heart', 'Wax seal with heart', 'Stamps & seals', 120, 120, waxSeal('heart'), { tags: ['wax seal', 'heart', 'love', 'wedding', 'letter', 'vintage'], fill: '#9B2335', stroke: '#FFFFFF' });
art('seal-wax-star', 'Wax seal with star', 'Stamps & seals', 120, 120, waxSeal('star'), { tags: ['wax seal', 'star', 'achievement', 'vintage', 'letter'], fill: '#1D4E6E', stroke: '#FFFFFF' });
art('seal-wax-flower', 'Wax seal with flower', 'Stamps & seals', 120, 120, waxSeal('flower'), { tags: ['wax seal', 'flower', 'botanical', 'wedding', 'vintage'], fill: '#C99A1E', stroke: '#FFFFFF' });
art('postmark', 'Postmark', 'Stamps & seals', 220, 100, ({ F }) => { let waves = ''; for (let i = 0; i < 5; i++) { const y = 22 + i * 14; waves += `M104 ${y}C120 ${y - 7} 136 ${y + 7} 152 ${y}S184 ${y - 7} 216 ${y}`; }
  return `<path d="${ell(52, 50, 46)}" ${line(F, 3)}/><path d="${ell(52, 50, 38)}" ${line(F, 1.4)}/><path d="${star(52, 30, 6, 2.6)}${star(52, 72, 6, 2.6)}${star(30, 51, 4, 1.8)}${star(74, 51, 4, 1.8)}" fill="${F}"/><path d="M30 44H74M30 58H74" ${line(F, 1.4)}/><path d="${waves}" ${line(F, 2.6)}/>`; },
  { tags: ['postmark', 'mail', 'travel', 'stamp', 'vintage', 'letter'], fill: '#1B1B1B', stroke: '#FFFFFF', opacity: 0.85 });
add('stamp-rubber', 'Rubber stamp frame', 'Stamps & seals', 2.4, (w, h, { F }) => { const s = Math.min(w, h), lw = Math.max(1, s * 0.05), i = s * 0.12, r = rng('rubber');
  const dash = Array.from({ length: 9 }, () => `${n(s * (0.4 + r() * 1.6))} ${n(s * (0.02 + r() * 0.05))}`).join(' ');
  return `<path d="${rrect(lw / 2, lw / 2, w - lw, h - lw, s * 0.06)}" ${line(F, lw)} stroke-dasharray="${dash}"/><path d="${rrect(i, i, w - 2 * i, h - 2 * i, s * 0.03)}" ${line(F, lw * 0.4)} stroke-dasharray="${dash}"/>`; },
  { tags: ['rubber stamp', 'stamp', 'office', 'approved', 'retro', 'masculine'], fill: '#B83A4B', stroke: '#FFFFFF', opacity: 0.85 });
art('stamp-rubber-round', 'Round rubber stamp', 'Stamps & seals', 120, 120, ({ F }) => { let st = ''; for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; st += star(60 + 43 * Math.cos(a), 60 + 43 * Math.sin(a), 3.4, 1.4); }
  const r = rng('rround'), dash = Array.from({ length: 7 }, () => `${n(20 + r() * 60)} ${n(2 + r() * 5)}`).join(' ');
  return `<path d="${ell(60, 60, 56)}" ${line(F, 4)} stroke-dasharray="${dash}"/><path d="${ell(60, 60, 49)}" ${line(F, 1.4)}/><path d="${ell(60, 60, 37)}" ${line(F, 1.4)}/><path d="${st}${star(60, 61, 16, 6.8)}" fill="${F}"/>`; },
  { tags: ['rubber stamp', 'round', 'stamp', 'vintage', 'approved'], fill: '#1D4E6E', stroke: '#FFFFFF', opacity: 0.85 });
add('stamp-postage', 'Blank postage stamp', 'Stamps & seals', 0.82, (w, h, { F, S, SW }) => { const s = Math.min(w, h), r = s * 0.035, t = s * 0.1;
  return `<path d="${perf(0, 0, w, h, r)}" fill="${F}"${ol(S, SW)}/><path d="${rect(t, t, w - 2 * t, h - 2 * t)}" fill="${S}"/><path d="${rect(t * 1.5, t * 1.5, w - 3 * t, h - 3 * t)}" ${line(F, Math.max(0.5, s * 0.01))}/>`; },
  { tags: ['stamp', 'postage', 'mail', 'travel', 'vintage'], fill: '#FBF7F0', stroke: '#2C7DA0' });

// Badges
art('rosette', 'Award rosette', 'Badges', 100, 140, ({ F, S, SW }) => `<path d="M34 70L18 134L36 124L46 138L56 80ZM66 70L82 134L64 124L54 138L44 80Z" fill="${shade(F, -0.22)}"${ol(S, SW)}/>`
  + `<path d="${scallop(50, 50, 46, 18, 4)}" fill="${F}"${ol(S, SW)}/><path d="${scallop(50, 50, 36, 14, 3)}" fill="${S}"/><path d="${ell(50, 50, 27)}" fill="${F}"/><path d="${ell(50, 50, 23)}" ${line(S, 1.2)} stroke-dasharray="2 2"/>`,
  { tags: ['rosette', 'award', 'winner', 'achievement', 'sports', 'first place'], fill: '#1D4E6E', stroke: '#F5C842' });
art('starburst', 'Starburst badge', 'Badges', 120, 120, ({ F, S, SW }) => `<path d="${star(60, 60, 58, 49, 24, -90)}" fill="${F}"${ol(S, SW)}/><path d="${ell(60, 60, 40)}" ${line(S, 2)}/><path d="${ell(60, 60, 35)}" ${line(S, 0.8)} stroke-dasharray="1.5 2.5"/>`,
  { tags: ['starburst', 'badge', 'sale', 'retro', 'announcement', 'celebrate'], fill: '#E07A2F', stroke: '#FFFFFF' });
art('shield', 'Crest shield', 'Badges', 100, 120, ({ F, S, SW }) => { const d = 'M50 4L94 16V56C94 86 74 106 50 116C26 106 6 86 6 56V16Z', di = 'M50 12L86 22V56C86 82 70 98 50 107C30 98 14 82 14 56V22Z';
  return `<path d="${d}" fill="${F}"${ol(S, SW)}/><path d="${di}" ${line(S, 2)}/><path d="M14 46L50 64L86 46V58L50 76L14 58Z" fill="${S}"/>`; },
  { tags: ['shield', 'crest', 'team', 'sports', 'masculine', 'college'], fill: '#7A2336', stroke: '#F5C842' });
art('laurel-wreath', 'Laurel wreath', 'Badges', 120, 110, ({ F, S }) => { const side = (dir) => { const p0 = [60 - dir * 8, 100], p1 = [60 - dir * 62, 86], p2 = [60 - dir * 40, 12];
  return `<path d="M${P(...p0)}Q${P(...p1)} ${P(...p2)}" ${line(F, 2.2)}/><path d="${branch(p0, p1, p2, 7, 13, dir)}" fill="${F}"/>`; };
  return side(1) + side(-1) + `<path d="M50 98C54 104 66 104 70 98L74 108L60 103L46 108Z" fill="${S}"/>`; },
  { tags: ['laurel', 'wreath', 'award', 'graduation', 'achievement', 'retirement', 'classic'], fill: '#4A8F4A', stroke: '#C99A1E' });
art('badge-rings', 'Concentric emblem', 'Badges', 120, 120, ({ F, S, SW }) => { let d = ''; for (let i = 0; i < 36; i++) { const a = (i / 36) * TAU; d += ell(60 + 47 * Math.cos(a), 60 + 47 * Math.sin(a), 1.3); }
  return `<path d="${ell(60, 60, 58)}" fill="${F}"${ol(S, SW)}/><path d="${ell(60, 60, 53)}" ${line(S, 1.6)}/><path d="${d}" fill="${S}"/><path d="${ell(60, 60, 41)}" ${line(S, 1.6)}/><path d="${ell(60, 60, 37)}" ${line(S, 0.8)}/>`; },
  { tags: ['emblem', 'badge', 'circle', 'retro', 'modern', 'masculine'], fill: '#2E5E3A', stroke: '#F6EFE4' });
art('badge-retro', 'Retro banner emblem', 'Badges', 140, 120, ({ F, S, SW }) => `<path d="${ell(70, 60, 54)}" fill="${F}"${ol(S, SW)}/><path d="${ell(70, 60, 47)}" ${line(S, 1.8)}/>`
  + `<path d="M4 52H30V82H4L12 67ZM136 52H110V82H136L128 67Z" fill="${shade(S, -0.2)}"/><path d="M16 48H124V78H16Z" fill="${S}"${ol(F, SW)}/><path d="M22 53H118M22 73H118" ${line(F, 1)} opacity=".7"/>`
  + `<path d="${star(70, 30, 7, 3)}${star(52, 34, 4, 1.8)}${star(88, 34, 4, 1.8)}${star(70, 96, 5, 2.2)}" fill="${S}"/>`, { tags: ['retro', 'emblem', 'badge', 'americana', 'sports', 'title'], fill: '#1D4E6E', stroke: '#F6EFE4' });
art('seal-gilded', 'Gilded seal with ribbons', 'Badges', 100, 140, ({ F, S, SW, uid }) => `<defs>${gold(`${uid}g`, F)}${gold(`${uid}h`, F, 1, 0.3)}</defs>`
  + `<path d="M32 70L22 136L38 126L48 138L54 80ZM68 70L78 136L62 126L52 138L46 80Z" fill="${S}"${ol(shade(S, -0.3), SW)}/><path d="${star(50, 50, 48, 42, 30)}" fill="url(#${uid}g)"/><path d="${ell(50, 50, 36)}" fill="url(#${uid}h)"/>`
  + `<path d="${ell(50, 50, 36)}" ${line(shade(F, -0.5), 1)}/><path d="${ell(50, 50, 31)}" ${line(shade(F, 0.5), 1)} stroke-dasharray="1.6 2.2"/><path d="${star(50, 51, 14, 6)}" fill="${shade(F, -0.35)}"/>`,
  { tags: ['gold', 'seal', 'award', 'certificate', 'achievement', 'graduation', 'corporate'], fill: '#C99A1E', stroke: '#1D4E6E' });
art('badge-hex', 'Hexagon badge', 'Badges', 110, 120, ({ F, S, SW }) => { const hx = (r) => poly(Array.from({ length: 6 }, (_, i) => [55 + r * Math.cos(((i * 60 - 90) * Math.PI) / 180), 60 + r * Math.sin(((i * 60 - 90) * Math.PI) / 180)]));
  return `<path d="${hx(56)}" fill="${F}"${ol(S, SW)}/><path d="${hx(48)}" ${line(S, 2)}/><path d="M37 66L55 54L73 66M37 78L55 66L73 78" ${line(S, 3.2)}/>`; },
  { tags: ['hexagon', 'badge', 'rank', 'masculine', 'sports', 'modern'], fill: '#3A3A3A', stroke: '#F5C842' });

// Washi & tape
const washi = (key, label, tags, fill, stroke, inner) => add(key, label, 'Washi & tape', 6, (w, h, o) => { const id = `${o.uid}c`, d = tapeP(w, h, Math.min(6, h * 0.25));
  return `<defs>${clip(id, d)}</defs><path d="${d}" fill="${o.F}" opacity=".86"/><g clip-path="url(#${id})" opacity=".9">${inner(w, h, o)}</g>`; }, { tags: ['washi', 'tape', ...tags], fill, stroke });
washi('washi-stripes', 'Striped washi tape', ['stripes', 'playful'], '#A9DCE3', '#FFFFFF', (w, h, { S }) => { let d = ''; const g = h * 0.55; for (let x = -h; x < w + h; x += g * 2) d += `M${P(x, h)}L${P(x + h, 0)}`; return `<path d="${d}" ${line(S, g * 0.7)} stroke-linecap="butt"/>`; });
washi('washi-grid', 'Grid washi tape', ['grid', 'graph', 'journal'], '#FBF7F0', '#4A8F4A', (w, h, { S }) => { const g = h / 4; let d = ''; for (let x = g / 2; x < w; x += g) d += `M${n(x)} 0V${n(h)}`; for (let y = g / 2; y < h; y += g) d += `M0 ${n(y)}H${n(w)}`; return `<path d="${d}" ${line(S, Math.max(0.4, h * 0.03))}/>`; });
washi('washi-dots', 'Polka dot washi tape', ['dots', 'playful', 'kids'], '#F9C6CF', '#FFFFFF', (w, h, { S }) => { const g = h * 0.5; let d = ''; for (let x = g / 2, i = 0; x < w + g; x += g, i++) d += ell(x, h * (i % 2 ? 0.3 : 0.7), h * 0.1); return `<path d="${d}" fill="${S}"/>`; });
washi('washi-gingham', 'Gingham washi tape', ['gingham', 'picnic', 'country'], '#FFFFFF', '#E05A63', (w, h, { S }) => { const g = h / 3; let a = '', b = ''; for (let x = 0; x < w; x += g * 2) a += rect(x, 0, g, h); for (let y = 0; y < h; y += g * 2) b += rect(0, y, w, g); return `<path d="${a}" fill="${S}" opacity=".45"/><path d="${b}" fill="${S}" opacity=".45"/>`; });
add('tape-kraft', 'Kraft paper tape', 'Washi & tape', 5, (w, h, { F, S, uid }) => { const r = rng('kraft'), d = tapeP(w, h, Math.min(5, h * 0.18), r);
  return `<defs>${clip(`${uid}c`, d)}</defs><path d="${d}" fill="${F}" opacity=".95"/><g clip-path="url(#${uid}c)"><path d="M0 ${n(h * 0.18)}H${n(w)}M0 ${n(h * 0.82)}H${n(w)}" ${line(shade(F, -0.15), Math.max(0.4, h * 0.03))} opacity=".6"/><path d="M0 ${n(h * 0.45)}H${n(w)}" ${line(S, Math.max(0.4, h * 0.06))} opacity=".18"/></g>`; },
  { tags: ['kraft', 'tape', 'packing', 'rustic', 'neutral', 'masculine'], fill: '#B98A5A', stroke: '#FFFFFF' });
add('tape-masking', 'Masking tape', 'Washi & tape', 5, (w, h, { F, S, uid }) => { const r = rng('masking'), d = tapeP(w, h, Math.min(4, h * 0.14), r); let fib = ''; const r2 = rng('mfib');
  for (let i = 0; i < Math.round(w / (h * 0.35)); i++) { const x = r2() * w, y = h * (0.1 + r2() * 0.8); fib += `M${P(x, y)}h${n(h * (0.15 + r2() * 0.35))}`; }
  return `<defs>${clip(`${uid}c`, d)}</defs><path d="${d}" fill="${F}" opacity=".9"/><path d="${fib}" ${line(shade(F, -0.25), Math.max(0.3, h * 0.012))} opacity=".45" clip-path="url(#${uid}c)"/>`; },
  { tags: ['masking tape', 'tape', 'neutral', 'journal', 'scrapbook'], fill: '#EFE3CF', stroke: '#FFFFFF' });
add('tape-clear', 'Clear tape', 'Washi & tape', 5, (w, h, { F, S, uid }) => { const d = tapeP(w, h, Math.min(3, h * 0.1));
  return `<defs>${clip(`${uid}c`, d)}</defs><path d="${d}" fill="${F}" opacity=".3"/><path d="${d}" ${line(S, Math.max(0.3, h * 0.02))} opacity=".55"/><path d="M0 ${n(h * 0.3)}H${n(w)}" ${line(S, h * 0.12)} stroke-linecap="butt" opacity=".4" clip-path="url(#${uid}c)"/>`; },
  { tags: ['clear tape', 'tape', 'minimal', 'scrapbook'], fill: '#DDF1F4', stroke: '#FFFFFF' });

// Torn paper
const tornShape = (key, label, aspect, tags, fill, stroke, top, bottom, sides) => add(key, label, 'Torn paper', aspect, (w, h, { F, S, SW }) => { const r = rng(key), s = Math.min(w, h), amp = s * 0.07, st = Math.max(3, s * 0.04);
  const T = top ? tornEdge(r, 0, w, amp, amp, st, -1) : [[0, 0], [w, 0]], B = bottom ? tornEdge(r, w, 0, h - amp, amp, st, 1) : [[w, h], [0, h]];
  const ks = Math.max(2, Math.round(h / st));
  const L = sides ? Array.from({ length: ks }, (_, i) => [amp * 0.5 * r(), h - ((i + 1) * h) / (ks + 1)]) : [];
  const R = sides ? Array.from({ length: ks }, (_, i) => [w - amp * 0.5 * r(), ((i + 1) * h) / (ks + 1)]) : [];
  const pts = [...T, ...R, ...B, ...L], edge = poly(pts);
  // the paper's white torn fibre edge shows just outside the coloured face
  const inner = poly(pts.map(([x, y]) => [x + (w / 2 - x) * (amp * 0.9 / w), y + (h / 2 - y) * (amp * 0.9 / h)]));
  return `<path d="${edge}" fill="${S}"${ol(shade(S, -0.15), SW)}/><path d="${inner}" fill="${F}"/>`; }, { tags: ['torn paper', 'paper', ...tags], fill, stroke });
tornShape('torn-strip', 'Torn paper strip', 5, ['strip', 'scrapbook', 'title'], '#E8D9C0', '#FBF7F0', true, true, false);
tornShape('torn-note', 'Torn paper note', 1.3, ['note', 'journal', 'scrapbook'], '#FFF4C7', '#FFFFFF', true, true, true);
tornShape('torn-band', 'Torn edge band', 4, ['edge', 'band', 'page edge'], '#C9A47A', '#FBF7F0', false, true, false);
add('torn-notebook', 'Torn notebook paper', 'Torn paper', 1.4, (w, h, { F, S }) => { const r = rng('nb'), s = Math.min(w, h), amp = s * 0.05, st = Math.max(3, s * 0.035), lh = s * 0.11;
  const pts = [...tornEdge(r, 0, w, amp, amp, st, -1), [w, h], [0, h]], hole = (y) => ell(s * 0.09, y, s * 0.035); let lines = '', holes = '';
  for (let y = amp * 2 + lh; y < h - lh * 0.3; y += lh) lines += `M${P(0, y)}H${n(w)}`; for (let y = h * 0.25; y < h; y += h * 0.33) holes += hole(y);
  return `<path d="${poly(pts)}${holes}" fill="${F}" fill-rule="evenodd"/><path d="${lines}" ${line(S, Math.max(0.4, s * 0.006))} opacity=".7"/><path d="M${P(s * 0.2, amp)}V${n(h)}" ${line('#E05A63', Math.max(0.4, s * 0.006))} opacity=".7"/>`; },
  { tags: ['notebook', 'lined paper', 'school', 'journal', 'torn paper'], fill: '#FFFFFF', stroke: '#5BB6C9' });

// Lace & fabric
art('lace-doily', 'Lace doily', 'Lace & fabric', 120, 120, ({ F }) => { let holes = ''; for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU; holes += ell(60 + 50 * Math.cos(a), 60 + 50 * Math.sin(a), 2.2); }
  for (let i = 0; i < 12; i++) { const a = ((i + 0.5) / 12) * TAU; holes += leaf(60 + 26 * Math.cos(a), 60 + 26 * Math.sin(a), 15, a, 0.3); } for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU; holes += ell(60 + 41 * Math.cos(a), 60 + 41 * Math.sin(a), 3.2); }
  return `<path d="${scallop(60, 60, 57, 24, 3.2)}${holes}${ell(60, 60, 12)}" fill="${F}" fill-rule="evenodd"/><path d="${ell(60, 60, 34)}${ell(60, 60, 46)}" ${line(F === '#FFFFFF' ? '#E8D9C0' : shade(F, -0.2), 0.8)}/>`; },
  { tags: ['lace', 'doily', 'vintage', 'wedding', 'tea party'], fill: '#FFFFFF', stroke: '#FFFFFF' });
add('lace-strip', 'Lace trim', 'Lace & fabric', 7, (w, h, { F }) => { const k = Math.max(3, Math.round(w / (h * 0.7))), sw = w / k, band = h * 0.42; let d = `M0 0H${n(w)}V${n(band)}`, holes = '';
  for (let i = k - 1; i >= 0; i--) { const x0 = (i + 1) * sw, x1 = i * sw; d += `C${P(x0, h * 1.02)} ${P(x1, h * 1.02)} ${P(x1, band)}`; holes += ell((x0 + x1) / 2, band + (h - band) * 0.42, h * 0.1) + ell(x1 + sw * 0.5, band * 0.55, h * 0.06); }
  for (let i = 0; i < k * 2; i++) holes += ell((i + 0.5) * sw / 2, band * 0.2, h * 0.035);
  return `<path d="${d}Z${holes}" fill="${F}" fill-rule="evenodd"/>`; }, { tags: ['lace', 'trim', 'vintage', 'wedding', 'border'], fill: '#FFFFFF', stroke: '#FFFFFF' });
add('ribbon-stitched', 'Stitched ribbon', 'Lace & fabric', 8, (w, h, { F, S }) => `<path d="${rect(0, 0, w, h)}" fill="${F}"/><path d="M0 ${n(h * 0.18)}H${n(w)}M0 ${n(h * 0.82)}H${n(w)}" ${line(S, Math.max(0.5, h * 0.06))} stroke-dasharray="${n(h * 0.22)} ${n(h * 0.14)}"/><path d="M0 ${n(h * 0.42)}H${n(w)}" ${line('#FFFFFF', h * 0.1)} opacity=".18"/>`,
  { tags: ['ribbon', 'stitched', 'fabric', 'sewing', 'border'], fill: '#2C7DA0', stroke: '#FFFFFF' });
add('ribbon-gingham', 'Gingham ribbon', 'Lace & fabric', 6, (w, h, { F, S, uid }) => { const v = Math.min(h * 0.5, w * 0.1), d = `M0 0H${n(w)}L${P(w - v, h / 2)}L${P(w, h)}H0L${P(v, h / 2)}Z`, g = h / 4; let a = '', b = '';
  for (let x = 0; x < w; x += g * 2) a += rect(x, 0, g, h); for (let y = 0; y < h; y += g * 2) b += rect(0, y, w, g);
  return `<defs>${clip(`${uid}c`, d)}</defs><path d="${d}" fill="${S}"/><g clip-path="url(#${uid}c)"><path d="${a}" fill="${F}" opacity=".5"/><path d="${b}" fill="${F}" opacity=".5"/></g>`; },
  { tags: ['gingham', 'ribbon', 'picnic', 'country', 'fabric'], fill: '#2E5E3A', stroke: '#FFFFFF' });

// Journal cards
const card = (key, label, aspect, tags, fill, stroke, inner) => add(key, label, 'Journal cards', aspect, (w, h, o) => `<path d="${rect(0, 0, w, h)}" fill="${o.F}"${ol(shade(o.F, -0.12), o.SW || 0.5)}/>${inner(w, h, o, Math.min(w, h))}`, { tags: ['journal card', 'note', ...tags], fill, stroke });
card('card-lined', 'Lined journal card', 1.33, ['lined', 'writing', 'story'], '#FFFFFF', '#5BB6C9', (w, h, { S }, s) => { let d = ''; const lh = s * 0.1; for (let y = s * 0.22; y < h - lh * 0.4; y += lh) d += `M${P(s * 0.06, y)}H${n(w - s * 0.06)}`;
  return `<path d="${d}" ${line(S, Math.max(0.4, s * 0.007))} opacity=".75"/><path d="M${P(s * 0.06, s * 0.12)}H${n(w - s * 0.06)}" ${line(S, Math.max(0.6, s * 0.014))}/>`; });
card('card-grid', 'Grid journal card', 1.33, ['grid', 'graph paper'], '#FFFFFF', '#7FBF6A', (w, h, { S }, s) => { let d = ''; const g = s * 0.075; for (let x = g; x < w; x += g) d += `M${n(x)} 0V${n(h)}`; for (let y = g; y < h; y += g) d += `M0 ${n(y)}H${n(w)}`;
  return `<path d="${d}" ${line(S, Math.max(0.3, s * 0.005))} opacity=".7"/>`; });
card('card-index', 'Index card', 1.6, ['index card', 'recipe', 'school'], '#FFFFFF', '#5BB6C9', (w, h, { S }, s) => { let d = ''; const lh = s * 0.11; for (let y = s * 0.3; y < h - lh * 0.4; y += lh) d += `M0 ${n(y)}H${n(w)}`;
  return `<path d="M0 ${n(s * 0.19)}H${n(w)}" ${line('#E05A63', Math.max(0.6, s * 0.012))}/><path d="${d}" ${line(S, Math.max(0.4, s * 0.007))} opacity=".7"/>`; });
card('card-dots', 'Dot grid card', 0.75, ['dot grid', 'bullet journal', 'modern'], '#FBF7F0', '#3A3A3A', (w, h, { S }, s) => { let d = ''; const g = s * 0.08; for (let x = g; x < w - g * 0.4; x += g) for (let y = g; y < h - g * 0.4; y += g) d += ell(x, y, s * 0.006);
  return `<path d="${d}" fill="${S}" opacity=".5"/>`; });
add('card-tag', 'Manila tag with string', 'Journal cards', 0.55, (w, h, { F, S, SW }) => { const c = w * 0.22, r = w * 0.07, cy = c + r * 1.8;
  return `<path d="M${P(c, 0)}H${n(w - c)}L${P(w, c)}V${n(h)}H0V${n(c)}Z${ell(w / 2, cy, r)}" fill="${F}" fill-rule="evenodd"${ol(shade(F, -0.2), SW || 0.5)}/><path d="${ell(w / 2, cy, r * 1.8)}${ell(w / 2, cy, r)}" fill="${shade(F, -0.12)}" fill-rule="evenodd"/>`
    + `<path d="M${P(w / 2 - r * 0.6, cy - r * 0.6)}C${P(w * 0.2, -h * 0.02)} ${P(w * 0.1, h * 0.06)} ${P(0, h * 0.02)}M${P(w / 2 + r * 0.5, cy - r * 0.7)}C${P(w * 0.6, h * 0.02)} ${P(w * 0.3, -h * 0.01)} ${P(w * 0.06, 0)}" ${line(S, Math.max(0.6, w * 0.018))}/>`; },
  { tags: ['manila', 'tag', 'string', 'journal card', 'vintage', 'rustic'], fill: '#E8C98F', stroke: '#B83A4B' });
add('card-ticket', 'Ticket card', 'Journal cards', 2.2, (w, h, { F, S, SW }) => { const s = Math.min(w, h), r = s * 0.16, i = s * 0.09;
  return `<path d="${notchRect(0, 0, w, h, r)}" fill="${F}"${ol(S, SW)}/><path d="${notchRect(i, i, w - 2 * i, h - 2 * i, r - i * 0.5)}" ${line(S, Math.max(0.5, s * 0.014))} stroke-dasharray="${n(s * 0.04)} ${n(s * 0.03)}"/>`; },
  { tags: ['ticket', 'admission', 'journal card', 'movie', 'event', 'retro'], fill: '#E05A63', stroke: '#FBF7F0' });

// Geometric
art('geo-arcs', 'Rainbow arcs', 'Geometric', 140, 80, ({ F, S }) => [[64, F], [50, S], [36, shade(F, 0.45)], [22, shade(S, 0.4)]].map(([r, c]) => `<path d="M${70 - r} 76A${r} ${r} 0 0 1 ${70 + r} 76" ${line(c, 12)} stroke-linecap="butt"/>`).join(''),
  { tags: ['rainbow', 'arcs', 'boho', 'modern', 'kids', 'baby'], fill: '#C9A47A', stroke: '#E07A2F' });
add('geo-blob', 'Organic blob', 'Geometric', 1.25, (w, h, { F, S, SW }) => `<path d="M${P(w * 0.52, h * 0.02)}C${P(w * 0.82, h * 0.0)} ${P(w * 1.0, h * 0.28)} ${P(w * 0.97, h * 0.52)}C${P(w * 0.94, h * 0.8)} ${P(w * 0.7, h * 1.0)} ${P(w * 0.44, h * 0.97)}C${P(w * 0.16, h * 0.94)} ${P(w * 0.0, h * 0.72)} ${P(w * 0.04, h * 0.46)}C${P(w * 0.08, h * 0.2)} ${P(w * 0.26, h * 0.04)} ${P(w * 0.52, h * 0.02)}Z" fill="${F}"${ol(S, SW)}/>`,
  { tags: ['blob', 'organic', 'modern', 'abstract', 'background'], fill: '#E7E4F7', stroke: '#FFFFFF' });
art('geo-terrazzo', 'Terrazzo chips', 'Geometric', 160, 120, ({ F, S }) => { const r = rng('terrazzo'); let a = '', b = '', c = '';
  for (let i = 0; i < 22; i++) { const x = 10 + r() * 140, y = 10 + r() * 100, s = 3 + r() * 8, k = 3 + Math.floor(r() * 3), rot = r() * TAU;
    const d = poly(Array.from({ length: k }, (_, j) => { const an = rot + (j / k) * TAU, rr = s * (0.6 + r() * 0.5); return [x + rr * Math.cos(an), y + rr * Math.sin(an)]; })); if (i % 3 === 0) a += d; else if (i % 3 === 1) b += d; else c += d; }
  return `<path d="${a}" fill="${F}"/><path d="${b}" fill="${S}"/><path d="${c}" fill="${shade(F, -0.35)}"/>`; }, { tags: ['terrazzo', 'confetti', 'modern', 'abstract', 'playful'], fill: '#E07A2F', stroke: '#5BB6C9' });
art('geo-halves', 'Half circles', 'Geometric', 140, 100, ({ F, S }) => `<path d="M10 90A30 30 0 0 1 70 90Z" fill="${F}"/><path d="M60 90A40 40 0 0 1 140 90Z" fill="${S}"/><path d="M40 50A22 22 0 0 1 84 50Z" fill="${shade(F, -0.3)}" transform="rotate(180 62 50)"/><path d="M4 94H136" ${line(shade(F, -0.45), 1.6)}/>`,
  { tags: ['half circles', 'mid-century', 'modern', 'abstract', 'boho'], fill: '#C9A47A', stroke: '#2E5E3A' });
art('geo-triangles', 'Triangle cluster', 'Geometric', 140, 100, ({ F, S }) => `<path d="M10 92L50 20L90 92Z" fill="${F}"/><path d="M60 92L96 34L132 92Z" fill="${S}"/><path d="M40 92L60 58L80 92Z" fill="${shade(F, 0.45)}"/><path d="M96 34L104 47L88 47Z" fill="#FFFFFF" opacity=".85"/><path d="M50 20L58 34L42 34Z" fill="#FFFFFF" opacity=".85"/>`,
  { tags: ['triangles', 'mountains', 'geometric', 'outdoors', 'masculine', 'modern'], fill: '#2E5E3A', stroke: '#1D4E6E' });
art('geo-lineart', 'Abstract line art', 'Geometric', 140, 120, ({ F, S }) => `<path d="${ell(52, 56, 34)}" fill="${S}" opacity=".85"/><path d="M8 92C34 60 58 112 84 80S124 40 132 66" ${line(F, 2.4)}/><path d="M96 14A20 20 0 0 1 136 14" ${line(F, 2.4)}/><path d="${ell(108, 96, 4)}${ell(120, 96, 4)}${ell(132, 96, 4)}" fill="${F}"/>`,
  { tags: ['line art', 'abstract', 'modern', 'minimal', 'contemporary'], fill: '#1B1B1B', stroke: '#F9C6CF' });
add('geo-squiggle', 'Squiggle', 'Geometric', 5, (w, h, { F }) => { const k = Math.max(3, Math.round(w / (h * 0.9))), sw = w / k; let d = `M${P(h * 0.2, h / 2)}`;
  for (let i = 0; i < k; i++) d += `Q${P(i * sw + sw * 0.5, i % 2 ? h * 0.9 : h * 0.1)} ${P(Math.min(w - h * 0.2, (i + 1) * sw), h / 2)}`; return `<path d="${d}" ${line(F, Math.max(1, h * 0.18))}/>`; },
  { tags: ['squiggle', 'memphis', 'playful', 'kids', 'teen', 'modern'], fill: '#9183D4', stroke: '#FFFFFF' });
art('geo-sunrays', 'Sun rays', 'Geometric', 160, 90, ({ F, S }) => { let d = ''; for (let i = 0; i < 11; i++) { const a = Math.PI + ((i + 0.5) / 11) * Math.PI, a0 = a - 0.07, a1 = a + 0.07; d += poly([[80 + 34 * Math.cos(a), 84 + 34 * Math.sin(a)], [80 + 78 * Math.cos(a0), 84 + 78 * Math.sin(a0)], [80 + 78 * Math.cos(a1), 84 + 78 * Math.sin(a1)]]); }
  return `<path d="${d}" fill="${S}"/><path d="M52 84A28 28 0 0 1 108 84Z" fill="${F}"/>`; }, { tags: ['sun', 'sunrise', 'rays', 'summer', 'boho', 'retro'], fill: '#E07A2F', stroke: '#F5C842' });
add('geo-dotgrid', 'Dot grid', 'Geometric', 1, (w, h, { F }) => { const s = Math.min(w, h), g = s / 6.5; let d = ''; for (let x = g / 2; x < w; x += g) for (let y = g / 2; y < h; y += g) d += ell(x, y, g * 0.16); return `<path d="${d}" fill="${F}"/>`; },
  { tags: ['dots', 'grid', 'modern', 'minimal', 'texture'], fill: '#3A3A3A', stroke: '#FFFFFF' });
art('geo-confetti', 'Confetti burst', 'Geometric', 140, 110, ({ F, S }) => { const r = rng('confetti2'); let a = '', b = '', c = '';
  for (let i = 0; i < 26; i++) { const an = r() * TAU, dd = 10 + r() * 48, x = 70 + dd * Math.cos(an) * 1.15, y = 55 + dd * Math.sin(an) * 0.9, t = r();
    const piece = t < 0.4 ? `M${P(x, y)}l${n(6 * Math.cos(an * 3))} ${n(6 * Math.sin(an * 3))}` : t < 0.7 ? ell(x, y, 2.4) : star(x, y, 4, 1.8, 4, r() * 90);
    if (t < 0.4) c += piece; else if (i % 2) a += piece; else b += piece; }
  return `<path d="${a}" fill="${F}"/><path d="${b}" fill="${S}"/><path d="${c}" ${line(shade(F, -0.3), 2.4)}/>`; }, { tags: ['confetti', 'party', 'celebrate', 'birthday', 'new year'], fill: '#E05A63', stroke: '#F5C842' });

export const DECOR_SHAPES = S_;

// ---- photo frames
const F_ = [];
const frame = (key, label, cat, color, def) => F_.push({ key, label, cat, color, ...def });
const inset = (p) => (w, h) => { const s = Math.min(w, h), q = s * p; return { x: q, y: q, w: w - 2 * q, h: h - 2 * q }; };
frame('deckle', 'Deckled vintage print', 'Vintage', '#FBF7F0', { area: inset(0.07), backing: (w, h, fc, uid) => { const r = rng('deckle' + uid), s = Math.min(w, h), a = s * 0.012, st = Math.max(2.5, s * 0.014); const pts = [];
  for (let x = 0; x < w; x += st) pts.push([x, r() * a]); for (let y = 0; y < h; y += st) pts.push([w - r() * a, y]); for (let x = w; x > 0; x -= st) pts.push([x, h - r() * a]); for (let y = h; y > 0; y -= st) pts.push([r() * a, y]);
  return `<path d="${poly(pts)}" fill="${fc}"/>`; } });
frame('double-mat', 'Double mat', 'Classic', '#FBF7F0', { area: inset(0.12), backing: (w, h, fc) => { const s = Math.min(w, h), q = s * 0.12, m = s * 0.035;
  return `<path d="${rect(0, 0, w, h)}" fill="${fc}"/><path d="${rect(q - m, q - m, w - 2 * (q - m), h - 2 * (q - m))}" fill="${shade(fc, -0.22)}"/><path d="${rect(q - m * 0.25, q - m * 0.25, w - 2 * (q - m * 0.25), h - 2 * (q - m * 0.25))}" fill="${shade(fc, 0.5)}"/>`; } });
frame('gallery', 'Gallery frame', 'Classic', '#1B1B1B', { area: inset(0.15), backing: (w, h, fc) => { const s = Math.min(w, h), b = s * 0.035;
  return `<path d="${rect(0, 0, w, h)}" fill="${fc}"/><path d="${rect(b, b, w - 2 * b, h - 2 * b)}" fill="#FFFFFF"/><path d="${rect(s * 0.15 - 1, s * 0.15 - 1, w - 2 * (s * 0.15 - 1), h - 2 * (s * 0.15 - 1))}" fill="#E8E4DC"/>`; } });
frame('thin-line', 'Thin inset line', 'Modern', '#FFFFFF', { area: (w, h) => ({ x: 0, y: 0, w, h }), overlay: (w, h, a, fc) => { const s = Math.min(w, h), i = s * 0.05; return `<path d="${rect(i, i, w - 2 * i, h - 2 * i)}" ${line(fc, Math.max(0.8, s * 0.008))}/>`; } });
frame('gilded', 'Gilded moulding', 'Ornate', '#C99A1E', { area: inset(0.09), backing: (w, h, fc, uid) => { const s = Math.min(w, h), t = s * 0.09; let beads = ''; const bs = s * 0.03;
  for (let x = t * 0.8; x <= w - t * 0.8; x += bs) beads += ell(x, t * 0.62, bs * 0.28) + ell(x, h - t * 0.62, bs * 0.28); for (let y = t * 0.8 + bs; y <= h - t * 0.8 - bs; y += bs) beads += ell(t * 0.62, y, bs * 0.28) + ell(w - t * 0.62, y, bs * 0.28);
  return `<defs>${gold(`${uid}fg`, fc)}</defs><path d="${rect(0, 0, w, h)}" fill="url(#${uid}fg)"/><path d="${rect(t * 0.28, t * 0.28, w - t * 0.56, h - t * 0.56)}" ${line(shade(fc, -0.45), Math.max(0.4, s * 0.005))}/><path d="${beads}" fill="${shade(fc, 0.55)}"/>`
    + `<path d="${rect(t - s * 0.012, t - s * 0.012, w - 2 * t + s * 0.024, h - 2 * t + s * 0.024)}" fill="${shade(fc, -0.5)}"/>`; } });
frame('deco-gold', 'Art deco lines', 'Ornate', '#C99A1E', { area: (w, h) => ({ x: 0, y: 0, w, h }), overlay: (w, h, a, fc) => { const s = Math.min(w, h), lw = Math.max(0.8, s * 0.008), i = s * 0.04;
  return `<path d="${rect(i, i, w - 2 * i, h - 2 * i)}" ${line(fc, lw)}/>` + corners(w, h, s * 0.15, (c) => `<g transform="translate(${n(i * 1.8)} ${n(i * 1.8)})">${decoCorner(c, fc, lw)}</g>`); } });
frame('black-corners', 'Album photo corners', 'Vintage', '#1B1B1B', { area: (w, h) => ({ x: 0, y: 0, w, h }), overlay: (w, h, a, fc) => corners(w, h, Math.min(w, h) * 0.14, (c) => paperCorner(c, fc, '#FFFFFF')) });
frame('filigree-corners', 'Filigree corners', 'Ornate', '#C99A1E', { area: (w, h) => ({ x: 0, y: 0, w, h }), overlay: (w, h, a, fc) => { const s = Math.min(w, h); return corners(w, h, s * 0.24, (c) => `<g transform="translate(${n(s * 0.03)} ${n(s * 0.03)})">${filigree(c, fc, Math.max(0.8, s * 0.008))}</g>`); } });
frame('tape-corners', 'Tape corners', 'Scrapbook', '#E8D9C0', { area: (w, h) => ({ x: 0, y: 0, w, h }), overlay: (w, h, a, fc) => { const s = Math.min(w, h), tw = Math.min(90, s * 0.34), th = Math.max(10, tw * 0.28);
  return corners(w, h, s, () => `<g transform="translate(${n(tw * 0.18)} ${n(tw * 0.18)}) rotate(-45)"><path d="${tapeP(tw, th, th * 0.2)}" transform="translate(${n(-tw / 2)} ${n(-th / 2)})" fill="${fc}" opacity=".82"/></g>`); } });
frame('slide', '35mm slide mount', 'Retro', '#F6EFE4', { area: (w, h) => { const s = Math.min(w, h), px = s * 0.16, py = s * 0.12; return { x: px, y: py, w: w - 2 * px, h: h - 2 * py }; }, round: '4pt',
  backing: (w, h, fc) => { const s = Math.min(w, h); return `<path d="${rrect(0, 0, w, h, s * 0.06)}" fill="${fc}"/><path d="${rrect(s * 0.03, s * 0.03, w - s * 0.06, h - s * 0.06, s * 0.045)}" ${line(shade(fc, -0.12), Math.max(0.5, s * 0.006))}/><path d="${rrect(s * 0.16 - s * 0.012, s * 0.12 - s * 0.012, w - 2 * s * 0.16 + s * 0.024, h - 2 * s * 0.12 + s * 0.024, s * 0.03)}" fill="${shade(fc, -0.18)}"/>`; } });
frame('oval', 'Oval mat', 'Classic', '#FBF7F0', { area: inset(0.1), round: '50%', backing: (w, h, fc) => { const s = Math.min(w, h), q = s * 0.1;
  return `<path d="${rect(0, 0, w, h)}" fill="${fc}"/><path d="${ell(w / 2, h / 2, w / 2 - q + s * 0.018, h / 2 - q + s * 0.018)}" fill="${shade(fc, -0.25)}"/>`; },
  overlay: (w, h, a, fc) => { const s = Math.min(w, h); return `<path d="${ell(w / 2, h / 2, w / 2 - s * 0.055, h / 2 - s * 0.055)}" ${line(shade(fc, -0.3), Math.max(0.5, s * 0.006))}/>`; } });
frame('arch', 'Arch window', 'Modern', '#FBF7F0', { area: inset(0.07), clip: (W, H) => `path('M0 ${n(H)}V${n(Math.min(W / 2, H))}A${n(W / 2)} ${n(Math.min(W / 2, H))} 0 0 1 ${n(W)} ${n(Math.min(W / 2, H))}V${n(H)}Z')`,
  backing: (w, h, fc) => { const s = Math.min(w, h), q = s * 0.07, g = s * 0.035; return `<path d="${archP(q - g, q - g, w - 2 * (q - g), h - 2 * (q - g))}" fill="${fc}"/>`; } });
frame('hexagon', 'Hexagon', 'Modern', '#FFFFFF', { area: inset(0.06), clip: (W, H) => { const c = Math.min(W * 0.25, H * 0.58); return `polygon(${n(c)}px 0, ${n(W - c)}px 0, 100% 50%, ${n(W - c)}px 100%, ${n(c)}px 100%, 0 50%)`; },
  backing: (w, h, fc) => `<path d="${hexP(0, 0, w, h)}" fill="${fc}"/>` });
frame('ticket', 'Ticket', 'Retro', '#F5C842', { area: (w, h) => { const s = Math.min(w, h), p = s * 0.08; return { x: p, y: p, w: w * 0.76 - 2 * p, h: h - 2 * p }; },
  backing: (w, h, fc) => { const r = Math.min(w, h) * 0.07, px = w * 0.76;
    return `<path d="M0 0H${n(px - r)}A${n(r)} ${n(r)} 0 0 0 ${P(px + r, 0)}H${n(w)}V${n(h / 2 - r)}A${n(r)} ${n(r)} 0 0 0 ${P(w, h / 2 + r)}V${n(h)}H${n(px + r)}A${n(r)} ${n(r)} 0 0 0 ${P(px - r, h)}H0Z" fill="${fc}"/>`; },
  overlay: (w, h, a, fc) => { const s = Math.min(w, h), px = w * 0.76; let st = ''; for (let i = 0; i < 3; i++) st += star(px + (w - px) / 2, h * (0.3 + i * 0.2), s * 0.035, s * 0.015);
    return `<path d="M${P(px, s * 0.1)}V${n(h - s * 0.1)}" ${line(shade(fc, -0.5), Math.max(0.6, s * 0.008))} stroke-dasharray="${n(s * 0.025)} ${n(s * 0.025)}"/><path d="${st}" fill="${shade(fc, -0.5)}"/>`; } });
frame('rounded-mat', 'Rounded mat', 'Modern', '#FFFFFF', { area: inset(0.07), round: '12pt', backing: (w, h, fc) => `<path d="${rrect(0, 0, w, h, Math.min(w, h) * 0.1)}" fill="${fc}"/>` });
frame('scallop-circle', 'Scalloped circle', 'Playful', '#FFFFFF', { area: inset(0.1), round: '50%', backing: (w, h, fc) => { const s = Math.min(w, h), k = Math.max(16, Math.round(s / 14));
  return `<g transform="translate(${n(w / 2)} ${n(h / 2)}) scale(${+(w / s).toFixed(4)} ${+(h / s).toFixed(4)})"><path d="${scallop(0, 0, s / 2 - s * 0.03, k, s * 0.03)}" fill="${fc}"/></g>`; } });
frame('instant-tape', 'Instant photo with tape', 'Scrapbook', '#FFFFFF', { area: (w, h) => { const s = Math.min(w, h), p = s * 0.06; return { x: p, y: p, w: w - 2 * p, h: Math.max(1, h - p - s * 0.22) }; },
  backing: (w, h, fc) => `<path d="${rect(0, 0, w, h)}" fill="${fc}"/>`, overlay: (w, h, a, fc) => { const s = Math.min(w, h), tw = Math.min(120, w * 0.4), th = Math.max(12, s * 0.08);
    return `<g transform="translate(${n(w / 2)} ${n(th * 0.15)}) rotate(-3)"><path d="${tapeP(tw, th, th * 0.2)}" transform="translate(${n(-tw / 2)} ${n(-th / 2)})" fill="#E8D9C0" opacity=".85"/></g>`; } });
export const DECOR_FRAMES = F_;

export const DECOR_SHAPE = new Map(DECOR_SHAPES.map((d) => [d.key, d]));
export const DECOR_FRAME = new Map(DECOR_FRAMES.map((d) => [d.key, d]));
