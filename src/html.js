import ICONS from './icons.js';
import { inDemo } from './db.js';

// html`` escapes every value unless it is already html`` output.
class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
const ENT = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const put = (v) => v instanceof Safe ? v.s : Array.isArray(v) ? v.map(put).join('')
  : v === null || v === undefined || v === false || v === true ? '' : String(v).replace(/[&<>"']/g, (c) => ENT[c]);
export const html = (parts, ...vals) => new Safe(parts.reduce((a, p, i) => a + p + (i < vals.length ? put(vals[i]) : ''), ''));
export const raw = (s) => new Safe(s); // only for text this app makes itself
export const json = (o) => new Safe(JSON.stringify(o).replace(/</g, '\\u003c'));

const IST = 'Asia/Kolkata';
export const when = (d) => d ? new Date(d).toLocaleString('en-IN', { timeZone: IST, day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
export const day = (d) => d ? new Date(`${String(d).slice(0, 10)}T00:00:00+05:30`).toLocaleDateString('en-IN', { timeZone: IST, day: 'numeric', month: 'short', year: 'numeric' }) : '';
export const today = () => new Date().toLocaleDateString('en-CA', { timeZone: IST });
export const localInput = (d) => d ? new Date(new Date(d).getTime() + 330 * 60000).toISOString().slice(0, 16) : '';
export const num = (n) => n === null || n === undefined ? '' : String(Math.round(n * 100) / 100);
export const plural = (n, w, many) => `${n} ${n === 1 ? w : many || `${w}s`}`;
export const para = (t) => String(t || '').split(/\n{2,}/).map((p) => html`<p>${p.split('\n').map((l, i) => i ? html`<br>${l}` : l)}</p>`);

const STUDENT = [['/', 'Learn', 'classes'], ['/tests', 'Tests', 'tests'], ['/papers', 'Papers', 'papers'], ['/results', 'Results', 'results'], ['/doubts', 'Doubts', 'doubts']];
const STAFF = [['/staff', 'Overview', 'home'], ['/staff/courses', 'Classes', 'classes'], ['/staff/questions', 'Questions', 'questions'], ['/staff/tests', 'Tests', 'tests'], ['/staff/papers', 'Papers', 'papers'], ['/staff/doubts', 'Doubts', 'doubts'], ['/staff/students', 'Students', 'students']];

export const icon = (name) => new Safe(`<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`);
export const initials = (name) => html`<span class="ini" aria-hidden="true">${String(name).trim().split(/\s+/).slice(0, 2).map((w) => [...w][0]).join('').toUpperCase()}</span>`;
// A line in a list: a picture, a title that opens the page, and a short note under it.
export const item = (href, pic, title, note) => html`<a class="item" href="${href}">${typeof pic === 'string' ? html`<span class="pic">${icon(pic)}</span>` : pic}<span><b>${title}</b>${note ? html`<small>${note}</small>` : ''}</span></a>`;
export const head = (title, note, actions) => html`<div class="head"><div><h1>${title}</h1>${note ? html`<p>${note}</p>` : ''}</div>${actions ? html`<div class="acts">${actions}</div>` : ''}</div>`;
export const empty = (pic, title, note, action) => html`<div class="empty"><span class="pic">${icon(pic)}</span><h2>${title}</h2><p>${note}</p>${action || ''}</div>`;
export const back = (href, label) => html`<p class="back"><a href="${href}">${icon('back')}${label}</a></p>`;

export const poweredBy = html`<p class="by"><a href="https://getplacify.in" target="_blank" rel="noopener">Powered by <img src="/getplacify.svg" alt="GetPlacify" height="20"><span>getplacify.in</span></a></p>`;

export function page(req, { title, body, scripts = [], plain = false }) {
  const u = req.user;
  const staff = u && u.role !== 'student';
  const items = staff ? [...STAFF, ...(u.role === 'admin' ? [['/staff/team', 'Staff', 'team']] : [])] : STUDENT;
  const inside = { '/': /^\/(course|class)\//, '/staff/courses': /^\/staff\/classes\//, '/papers': /^\/paper\// };
  const active = (h) => req.path === h || inside[h]?.test(req.path) || (h !== '/' && h !== '/staff' && req.path.startsWith(h));
  const flash = req.query.m ? html`<p class="flash" role="status">${icon('done')}${String(req.query.m).slice(0, 300)}</p>` : req.query.e ? html`<p class="flash bad" role="alert">${icon('alert')}${String(req.query.e).slice(0, 300)}</p>` : '';
  return html`<!doctype html><html lang="en-IN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${title} | GetPlacify for SocioMatrix</title><meta name="robots" content="noindex"><meta name="theme-color" content="#3D1F63">
<link rel="icon" href="/favicon.svg"><link rel="stylesheet" href="/app.css?v=7"></head>
<body class="${!plain && inDemo() ? 'has-demo ' : ''}${plain ? 'plain' : staff ? 'app staff' : 'app student'}">
${!plain && inDemo() ? html`<div class="demo"><span><b>Demo</b> with made-up people</span><form method="post" action="/logout"><button class="link">Switch person</button></form></div>` : ''}${plain ? '' : html`<a class="skip" href="#main">Skip to content</a><header><a class="logo" href="${staff ? '/staff' : '/'}"><img src="/logo-white.svg?v=3" alt="SocioMatrix home" width="176" height="40"></a>
<nav aria-label="Main">${items.map(([h, l, i]) => html`<a href="${h}"${active(h) ? html` aria-current="page"` : ''}>${icon(i)}<span>${l}</span></a>`)}</nav>
<div class="me"><a href="/account"${req.path === '/account' ? html` aria-current="page"` : ''}>${initials(u.name)}<span>${u.name}<small>${staff ? (u.role === 'admin' ? 'Admin' : 'Faculty') : 'My account'}</small></span></a><form method="post" action="/logout"><button aria-label="Log out" title="Log out">${icon('logout')}</button></form></div></header>`}
<main id="main">${flash}${body}${plain ? '' : poweredBy}</main>
${['/ui.js', ...scripts.filter((s) => s !== '/ui.js')].map((s) => html`<script type="module" src="${s}?v=7"></script>`)}</body></html>`.toString();
}

export const field = (label, input, hint) => html`<label class="field"><span>${label}</span>${input}${hint ? html`<small>${hint}</small>` : ''}</label>`;
export const check = (name, label, on) => html`<label class="check"><input type="checkbox" name="${name}" value="1"${on ? html` checked` : ''}><span>${label}</span></label>`;
export const select = (name, opts, val, extra = '') => html`<select name="${name}" ${extra}>${opts.map(([v, l]) => html`<option value="${v}"${String(v) === String(val ?? '') ? html` selected` : ''}>${l}</option>`)}</select>`;
