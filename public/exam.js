import { ask } from './ask.js';

const { id, secs, qs } = JSON.parse(document.getElementById('data').textContent);
const $ = (x) => document.getElementById(x);
let at = 0, ends = performance.now() + secs * 1000, done = false;
const unsaved = new Map();

const post = (path, body = {}) => fetch(`/api/exam/${id}/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), keepalive: true });
const state = (t) => { $('state').textContent = t; };

let busy = false;
async function flush() {
  if (busy || !unsaved.size) return;
  busy = true;
  try {
    for (const [q, c] of [...unsaved]) {
      const r = await post('save', { q, c });
      if (r.status === 401) { state('You are logged out here. Log in again to continue: your saved answers are safe.'); return; }
      if (r.status === 409) return finish(true);
      if (!r.ok) throw new Error();
      if (unsaved.get(q) === c) unsaved.delete(q);
    }
    state(unsaved.size ? 'Saving…' : 'All answers saved');
  } catch { state('No connection. Your answers will be saved when it returns.'); } finally { busy = false; }
}
function choose(c) {
  const q = qs[at];
  q.choice = c;
  unsaved.set(q.id, c);
  state('Saving…'); draw(); flush();
}
function el(tag, props = {}, ...kids) { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; }
function draw() {
  const q = qs[at];
  const opts = q.options.map((o, i) => {
    const r = el('input', { type: 'radio', name: 'o', checked: q.choice === i });
    r.addEventListener('change', () => choose(i));
    return el('label', { className: 'opt' }, r, el('span', { className: 'k', textContent: 'ABCDE'[i] }), el('span', { textContent: o }));
  });
  const btn = (t, fn, off) => { const b = el('button', { textContent: t, className: t === 'Next' ? 'btn' : 'btn quiet', disabled: off }); b.addEventListener('click', fn); return b; };
  $('q').replaceChildren(el('h1', { textContent: `Question ${at + 1} of ${qs.length}` }), el('p', { className: 'qtext', textContent: q.body }), el('div', { className: 'opts', role: 'radiogroup' }, ...opts),
    el('div', { className: 'acts' }, btn('Previous', () => go(at - 1), at === 0), btn('Clear', () => choose(null), q.choice === null), btn('Next', () => go(at + 1), at === qs.length - 1)));
  $('bar').style.width = `${qs.filter((x) => x.choice !== null).length / qs.length * 100}%`;
  $('grid').replaceChildren(...qs.map((x, i) => {
    const b = el('button', { textContent: i + 1, className: x.choice === null ? '' : 'on' });
    if (i === at) b.setAttribute('aria-current', 'true');
    b.setAttribute('aria-label', `Question ${i + 1}, ${x.choice === null ? 'not answered' : 'answered'}`);
    b.addEventListener('click', () => go(i));
    return b;
  }));
}
const go = (i) => { at = i; draw(); scrollTo(0, 0); };

async function finish(auto) {
  if (done) return;
  if (!auto) {
    const left = qs.filter((q) => q.choice === null).length;
    if (!(await ask(left ? `${left} of ${qs.length} questions are not answered. You cannot come back after submitting.` : 'You have answered every question. You cannot come back after submitting.', 'Submit test', 'Keep working'))) return;
    await flush();
    if (unsaved.size && !(await ask('Some answers are not saved because there is no connection.', 'Submit without them', 'Keep working'))) return;
  }
  done = true; state('Submitting…');
  for (;;) {
    try { const r = await post('submit'); if (r.ok) { location.replace((await r.json()).to); return; } if (r.status === 401) { location.href = '/login'; return; } } catch { /* offline */ }
    state('No connection. The test will be submitted when it returns.');
    await new Promise((r) => setTimeout(r, 4000));
  }
}
function tick() {
  const s = Math.max(0, Math.ceil((ends - performance.now()) / 1000));
  $('time').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  $('clock').classList.toggle('low', s <= 60);
  if (!s) { flush().then(() => finish(true)); clearInterval(timer); }
}
async function ping(left) {
  try { const r = await post('ping', { left }); if (r.ok) { const d = await r.json(); if (d.over) finish(true); else ends = performance.now() + d.secs * 1000; } } catch { /* offline */ }
}
$('submit').addEventListener('click', () => finish(false));
// Counted when the student comes back, so refreshing the page is not counted.
let away = false;
document.addEventListener('visibilitychange', () => { if (done) return; if (document.hidden) away = true; else { ping(away); away = false; } });
for (const ev of ['copy', 'cut', 'contextmenu']) document.addEventListener(ev, (e) => e.preventDefault());
const timer = setInterval(tick, 500);
setInterval(() => { if (!done) { ping(false); flush(); } }, 25000);
addEventListener('online', flush);
addEventListener('keydown', (e) => {
  if (done || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog') || e.target.matches('input')) return;
  const i = 'abcde'.indexOf(e.key.toLowerCase());
  if (e.key.length === 1 && i >= 0 && i < qs[at].options.length) choose(i);
  else if (e.key === 'ArrowRight' && at < qs.length - 1) go(at + 1);
  else if (e.key === 'ArrowLeft' && at > 0) go(at - 1);
});
draw(); tick(); state('Answers save as you go.');
