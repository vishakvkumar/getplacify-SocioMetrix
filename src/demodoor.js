// Who may open the demo, and the page for choosing a demo person.
import express from 'express';
import { sha } from './crypto.js';
import { q } from './db.js';
import { html, page, initials, icon, poweredBy } from './html.js';
import { loadUser, signInStudent, signInStaff, refuse } from './auth.js';
import { people, demoLink, personId } from './demosite.js';

const door = express.Router();
const shut = (req, res) => res.status(403).send(page(req, { title: 'Demo', plain: true, body: html`<div class="lone"><h1>This demo needs its link</h1><p>The link may have ended. Ask SocioMatrix for a new one.</p></div>` }));
const keyOf = (req) => ((req.headers.cookie || '').match(/(?:^|; )demo=([\w-]+)/) || [])[1] || '';

door.get('/open/:key', async (req, res) => {
  const link = await demoLink();
  if (!link || sha(req.params.key) !== link.hash) return shut(req, res);
  res.cookie('demo', req.params.key, { httpOnly: true, sameSite: 'lax', secure: req.secure, maxAge: link.until - Date.now(), path: '/' });
  res.redirect(303, '/login');
});
door.use(async (req, res, next) => {
  const link = await demoLink();
  link && sha(keyOf(req)) === link.hash ? next() : shut(req, res);
});
door.use(loadUser);
door.get(['/login', '/staff/login'], (req, res, next) => {
  if (req.query.form) return next();
  const part = (title, role) => html`<h2>${title}</h2><ul class="rows">${people.filter((p) => (p[2] === 'student') === (role === 'student')).map(([k, name, , about]) => html`<li><form method="post" action="/enter/${k}"><button class="item">${initials(name)}<span><b>${name}</b><small>${about}</small></span>${icon('next')}</button></form></li>`)}</ul>`;
  res.send(page(req, { title: 'Demo', plain: true, body: html`<section class="hero wide"><img src="/mark-white.svg?v=3" alt=""><img class="door-logo" src="/logo-white.svg?v=3" alt="SocioMatrix" width="200" height="45"><h1>Choose who to log in as</h1><p>Everyone here is made up. Try anything: the demo starts fresh with every new link.</p></section>
    <div class="choose"><section>${part('Staff', 'staff')}</section><section>${part('Students', 'student')}</section></div><p class="choose dim">Each person can be logged in on one device at a time, so pick different students in a group. <a href="/login?form=1">Log in with an email instead</a></p><div class="choose">${poweredBy}</div>` }));
});
door.post('/enter/:who', async (req, res) => {
  const u = await personId(req.params.who);
  if (!u) return refuse(res, '/login', 'That demo person is not available. Ask for a new demo link.');
  if (req.user) await q('DELETE FROM sessions WHERE token_hash=$1', [req.user.token_hash]);
  if (u.role !== 'student') { await signInStaff(req, res, u.id); return res.redirect(303, '/staff'); }
  await q('DELETE FROM device_log WHERE user_id=$1', [u.id]);
  const problem = await signInStudent(req, res, u.id);
  return problem ? refuse(res, '/login', problem) : res.redirect(303, '/');
});
export default door;
