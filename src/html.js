// html`` escapes every value unless it is already html`` output.
class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
const ENT = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const put = (v) => v instanceof Safe ? v.s : Array.isArray(v) ? v.map(put).join('')
  : v === null || v === undefined || v === false || v === true ? '' : String(v).replace(/[&<>"']/g, (c) => ENT[c]);
export const html = (parts, ...vals) => new Safe(parts.reduce((a, p, i) => a + p + (i < vals.length ? put(vals[i]) : ''), ''));
export const json = (o) => new Safe(JSON.stringify(o).replace(/</g, '\\u003c'));

const IST = 'Asia/Kolkata';
export const when = (d) => d ? new Date(d).toLocaleString('en-IN', { timeZone: IST, day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
export const day = (d) => d ? new Date(`${String(d).slice(0, 10)}T00:00:00+05:30`).toLocaleDateString('en-IN', { timeZone: IST, day: 'numeric', month: 'short', year: 'numeric' }) : '';
export const today = () => new Date().toLocaleDateString('en-CA', { timeZone: IST });
export const localInput = (d) => d ? new Date(new Date(d).getTime() + 330 * 60000).toISOString().slice(0, 16) : '';
export const num = (n) => n === null || n === undefined ? '' : String(Math.round(n * 100) / 100);
export const plural = (n, w, many) => `${n} ${n === 1 ? w : many || `${w}s`}`;
export const para = (t) => String(t || '').split(/\n{2,}/).map((p) => html`<p>${p.split('\n').map((l, i) => i ? html`<br>${l}` : l)}</p>`);

const STUDENT = [['/', 'Learn'], ['/tests', 'Tests'], ['/papers', 'Papers'], ['/results', 'Results'], ['/doubts', 'Doubts']];
const STAFF = [['/staff', 'Overview'], ['/staff/courses', 'Classes'], ['/staff/questions', 'Questions'], ['/staff/tests', 'Tests'], ['/staff/papers', 'Papers'], ['/staff/doubts', 'Doubts'], ['/staff/students', 'Students']];

export function page(req, { title, body, scripts = [], plain = false }) {
  const u = req.user;
  const staff = u && u.role !== 'student';
  const items = staff ? [...STAFF, ...(u.role === 'admin' ? [['/staff/team', 'Staff']] : [])] : STUDENT;
  const active = (h) => h === '/' || h === '/staff' ? req.path === h || (h === '/' && /^\/(course|class)\//.test(req.path)) : req.path.startsWith(h);
  const flash = req.query.m ? html`<p class="flash" role="status">${String(req.query.m).slice(0, 300)}</p>` : req.query.e ? html`<p class="flash bad" role="alert">${String(req.query.e).slice(0, 300)}</p>` : '';
  return html`<!doctype html><html lang="en-IN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} | GetPlacify for SocioMatrix</title><meta name="robots" content="noindex"><meta name="theme-color" content="#173A42">
<link rel="icon" href="/favicon.svg"><link rel="stylesheet" href="/app.css"></head>
<body class="${plain ? 'plain' : staff ? 'staff' : 'student'}">
${plain ? '' : html`<a class="skip" href="#main">Skip to content</a><header><a class="logo" href="${staff ? '/staff' : '/'}"><img src="/logo-white.svg" alt="SocioMatrix home" width="150" height="34"></a>
<nav aria-label="Main">${items.map(([h, l]) => html`<a href="${h}"${active(h) ? html` aria-current="page"` : ''}>${l}</a>`)}</nav>
<div class="me"><a href="/account">${u.name}</a><form method="post" action="/logout"><button class="link">Log out</button></form></div></header>`}
<main id="main">${flash}${body}</main>
${scripts.map((s) => html`<script type="module" src="${s}"></script>`)}</body></html>`.toString();
}

export const field = (label, input, hint) => html`<label class="field"><span>${label}</span>${input}${hint ? html`<small>${hint}</small>` : ''}</label>`;
export const check = (name, label, on) => html`<label class="check"><input type="checkbox" name="${name}" value="1"${on ? html` checked` : ''}><span>${label}</span></label>`;
export const select = (name, opts, val, extra = '') => html`<select name="${name}" ${extra}>${opts.map(([v, l]) => html`<option value="${v}"${String(v) === String(val ?? '') ? html` selected` : ''}>${l}</option>`)}</select>`;
