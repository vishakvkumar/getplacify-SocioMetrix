import { ask } from './ask.js';

document.addEventListener('submit', async (e) => {
  const b = e.submitter, m = b?.dataset.confirm;
  if (!m || b.dataset.sure) return;
  e.preventDefault();
  if (await ask(m, b.dataset.ok || b.textContent.trim())) { b.dataset.sure = '1'; e.target.requestSubmit(b); delete b.dataset.sure; }
});
document.addEventListener('change', (e) => {
  if (e.target.matches('[data-go]')) e.target.form.submit();
  if (e.target.name === 'all') document.querySelectorAll('input[name=q]').forEach((b) => { b.checked = e.target.checked; });
});
for (const i of document.querySelectorAll('input[type=password]')) {
  const b = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Show', className: 'peek' });
  const w = Object.assign(document.createElement('span'), { className: 'pass' });
  i.replaceWith(w); w.append(i, b);
  b.addEventListener('click', () => { const show = i.type === 'password'; i.type = show ? 'text' : 'password'; b.textContent = show ? 'Hide' : 'Show'; });
}
// Bring the open class and the open page into view in long lists.
for (const a of document.querySelectorAll('.playlist [aria-current], body.staff nav [aria-current]')) { const l = a.closest('ol, nav'); l.scrollTop = a.offsetTop - l.offsetTop - 80; l.scrollLeft = a.offsetLeft - 60; }
// The video address is asked for only when the class has a video.
const source = document.querySelector('select[name=source]');
if (source) {
  const show = () => { document.querySelector('input[name=video]').closest('label').hidden = source.value === 'none'; };
  source.addEventListener('change', show); show();
}
for (const b of document.querySelectorAll('[data-copy]')) b.addEventListener('click', async () => { const i = b.previousElementSibling; i.select(); try { await navigator.clipboard.writeText(i.value); b.textContent = 'Copied'; } catch { /* the text is selected, so it can be copied by hand */ } });
