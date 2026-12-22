import nodemailer from 'nodemailer';
import { q, one, tx, TEST_ADMIN, inDemo } from './db.js';
import { sha, token, loginCode, checkPassword, hashPassword } from './crypto.js';
import { html, page, field, when, icon, initials } from './html.js';
import { addDemo } from './demo.js';

export const canMail = () => !!process.env.SMTP_HOST && !inDemo(); // the demo never sends email
const SWAPS = 2; // device changes a student may make alone in 90 days
const DAY = 864e5;

async function mail(to, subject, text) {
  const port = Number(process.env.SMTP_PORT || 587);
  const t = nodemailer.createTransport({ host: process.env.SMTP_HOST, port, secure: port === 465, auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined });
  await t.sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER, to, subject, text });
}

// true when the limit is passed. Counts are kept in the database, so they hold across servers.
export async function tooMany(key, max, minutes) {
  const r = await one(`INSERT INTO throttle (k,n,reset_at) VALUES ($1,1,now()+$2*interval '1 minute')
    ON CONFLICT (k) DO UPDATE SET n=CASE WHEN throttle.reset_at<now() THEN 1 ELSE throttle.n+1 END,
    reset_at=CASE WHEN throttle.reset_at<now() THEN now()+$2*interval '1 minute' ELSE throttle.reset_at END RETURNING n`, [key, minutes]);
  return r.n > max;
}

const cookies = (req) => Object.fromEntries((req.headers.cookie || '').split(';').map((c) => c.trim().split('=')).filter((x) => x[1]).map(([k, v]) => { try { return [k, decodeURIComponent(v)]; } catch { return [k, '']; } }));
const setCookie = (req, res, name, val, ms) => res.cookie(name, val, { httpOnly: true, sameSite: 'lax', secure: req.secure, maxAge: ms, path: '/' });

export async function loadUser(req, res, next) {
  req.cookies = cookies(req);
  if (!req.cookies.sid) return next();
  const s = await one(`SELECT u.id,u.role,u.name,u.email,u.phone,u.must_change,s.token_hash,s.device_id,s.last_seen < now()-interval '20 seconds' stale
    FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now() AND u.active`, [sha(req.cookies.sid)]);
  if (s) {
    req.user = s;
    if (s.stale) await q('UPDATE sessions SET last_seen=now() WHERE token_hash=$1', [s.token_hash]);
  } else {
    res.clearCookie('sid', { path: '/' });
    req.wasIn = true;
  }
  next();
}

const to = (res, path, msg, bad) => res.redirect(303, `${path}${path.includes('?') ? '&' : '?'}${bad ? 'e' : 'm'}=${encodeURIComponent(msg)}`);
export const say = (res, path, msg) => to(res, path, msg);
export const refuse = (res, path, msg) => to(res, path, msg, true);

export function need(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      if (req.path.startsWith('/api/')) return res.status(401).json({ error: 'You are logged out. Log in again to continue.' });
      return roles.includes('student') ? (req.wasIn ? refuse(res, '/login', 'You were logged out. Your account may have been opened on another device.') : res.redirect(303, '/login')) : res.redirect(303, '/staff/login');
    }
    if (!roles.includes(req.user.role)) return res.redirect(303, req.user.role === 'student' ? '/' : '/staff');
    if (req.user.must_change && req.path !== '/account') return res.redirect(303, '/account');
    next();
  };
}

const kindOf = (ua = '') => /Mobi|Android|iPhone|iPad|iPod/i.test(ua) ? 'phone' : 'computer';
function labelOf(ua = '') {
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /CrOS/.test(ua) ? 'Chromebook' : /Linux/.test(ua) ? 'Linux' : 'Unknown';
  const br = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'browser';
  return `${br} on ${os}`;
}

async function startSession(req, res, userId, deviceId, ms, run = q) {
  const t = token();
  await run('INSERT INTO sessions (token_hash,user_id,device_id,expires_at) VALUES ($1,$2,$3,$4)', [sha(t), userId, deviceId, new Date(Date.now() + ms)]);
  setCookie(req, res, 'sid', t, ms);
}

export const signInStaff = (req, res, id) => startSession(req, res, id, null, DAY / 2);
// One phone and one computer per student, and only one of them logged in at a time.
export async function signInStudent(req, res, userId) {
  const ua = req.headers['user-agent'] || '';
  const kind = kindOf(ua);
  const known = req.cookies.did ? sha(req.cookies.did) : '';
  let problem = '', newToken = '';
  await tx(async (run) => {
    await run('SELECT id FROM users WHERE id=$1 FOR UPDATE', [userId]);
    let [dev] = await run('SELECT id FROM devices WHERE user_id=$1 AND token_hash=$2', [userId, known]);
    const [busy] = await run(`SELECT 1 FROM attempts a JOIN sessions s ON s.user_id=a.user_id WHERE a.user_id=$1 AND a.submitted_at IS NULL AND a.ends_at>now()
      AND s.last_seen>now()-interval '2 minutes' AND s.device_id IS DISTINCT FROM $2`, [userId, dev?.id ?? 0]);
    if (busy) { problem = 'A test is in progress on your other device. Finish it there. If that device has stopped working, wait 2 minutes and try again.'; return; }
    if (!dev) {
      const old = await run('SELECT id,label FROM devices WHERE user_id=$1 AND kind=$2', [userId, kind]);
      if (old.length) {
        const [{ n }] = await run(`SELECT count(*)::int n FROM device_log WHERE user_id=$1 AND event='changed' AND at>now()-interval '90 days'`, [userId]);
        if (n >= SWAPS) {
          await run(`INSERT INTO device_log (user_id,event,detail) VALUES ($1,'refused',$2)`, [userId, labelOf(ua)]);
          problem = `This account is already registered to another ${kind}. Ask SocioMatrix to reset your devices.`;
          return;
        }
        await run('DELETE FROM devices WHERE user_id=$1 AND kind=$2', [userId, kind]);
        await run(`INSERT INTO device_log (user_id,event,detail) VALUES ($1,'changed',$2)`, [userId, `${old[0].label} to ${labelOf(ua)}`]);
      } else await run(`INSERT INTO device_log (user_id,event,detail) VALUES ($1,'added',$2)`, [userId, labelOf(ua)]);
      newToken = token();
      [dev] = await run('INSERT INTO devices (user_id,token_hash,kind,label) VALUES ($1,$2,$3,$4) RETURNING id', [userId, sha(newToken), kind, labelOf(ua)]);
    } else await run('UPDATE devices SET last_seen=now() WHERE id=$1', [dev.id]);
    await run('DELETE FROM sessions WHERE user_id=$1', [userId]);
    await startSession(req, res, userId, dev.id, 30 * DAY, run);
  });
  if (!problem && newToken) setCookie(req, res, 'did', newToken, 365 * DAY);
  return problem;
}

export async function makeCode(userId, minutes) {
  const code = loginCode();
  await q('DELETE FROM login_codes WHERE user_id=$1', [userId]);
  await q(`INSERT INTO login_codes (user_id,code_hash,expires_at) VALUES ($1,$2,now()+$3*interval '1 minute')`, [userId, sha(`${userId}:${code}`), minutes]);
  return code;
}

const clean = (v, n = 120) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, n);
export const cleanEmail = (v) => { const e = clean(v, 160).toLowerCase(); return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) ? e : ''; };

// One-click login, for testing only. On Vercel it exists only in preview deployments, which need a Vercel login to open. Never on the public address.
const testMode = process.env.VERCEL ? process.env.VERCEL_ENV === 'preview' : process.env.TEST_LOGIN === '1';
const oneClick = () => testMode ? html`<h2>Testing only</h2><div class="acts"><form method="post" action="/test-login/admin"><button class="btn quiet">Enter as admin</button></form><form method="post" action="/test-login/student"><button class="btn quiet">Enter as student</button></form></div>` : '';

const door = (req, title, body) => page(req, { title, plain: true, body: html`<div class="door"><div class="door-brand"><img class="door-mark" src="/mark-white.svg?v=3" alt=""><img class="door-logo" src="/logo-white.svg?v=3" alt="SocioMatrix" width="230" height="52"><p>Building research and ranks.</p></div>
  <div class="door-form"><div><h1>${title}</h1>${body}</div><p class="by">Powered by <img src="/getplacify.svg" alt="GetPlacify" height="20"></p></div></div>` });

export default function routes(app) {
  app.get('/login', (req, res) => {
    if (req.user) return res.redirect(303, req.user.role === 'student' ? '/' : '/staff');
    // Until email is connected, students log in with a temporary password set by an admin.
    const byPassword = !canMail() && !req.query.code;
    res.send(door(req, 'Log in', html`<form method="post" action="${byPassword ? '/login/password' : '/login'}">${field('Email', html`<input type="email" name="email" required autocomplete="username" autofocus>`)}${byPassword ? field('Password', html`<input type="password" name="password" required autocomplete="current-password">`, 'SocioMatrix gives you this password.') : ''}<button class="btn">${byPassword ? 'Log in' : canMail() ? 'Get login code' : 'Continue'}</button></form>
      ${canMail() ? '' : byPassword ? html`<p><a href="/login?code=1">Use a login code</a></p>` : html`<p><a href="/login">Use a password</a></p>`}
      <p>New here? <a href="/signup">Create a free account</a></p><p><a href="/staff/login">Staff login</a></p>${oneClick()}`));
  });
  if (testMode) app.post('/test-login/:who', async (req, res) => {
    if (req.params.who === 'admin') {
      const u = await one(`INSERT INTO users (role,name,email) VALUES ('admin','Test Admin',$1) ON CONFLICT (email) DO UPDATE SET active=true RETURNING id`, [TEST_ADMIN]);
      await startSession(req, res, u.id, null, DAY / 2);
      return res.redirect(303, '/staff');
    }
    const student = await addDemo(null);
    await q('DELETE FROM device_log WHERE user_id=$1', [student]);
    const problem = await signInStudent(req, res, student);
    return problem ? refuse(res, '/login', problem) : res.redirect(303, '/');
  });
  app.get('/signup', (req, res) => res.send(door(req, 'Create your account', html`<form method="post" action="/signup">
    ${field('Full name', html`<input name="name" required maxlength="80" autocomplete="name">`)}${field('Email', html`<input type="email" name="email" required autocomplete="email">`)}
    ${field('Phone number', html`<input type="tel" name="phone" required autocomplete="tel" inputmode="tel">`, 'Your name and phone number appear on notes, tests and protected videos.')}<button class="btn">Create account</button></form><p>Have an account? <a href="/login">Log in</a></p>`)));

  async function sendCode(req, res, email) {
    setCookie(req, res, 'le', email, 30 * 60e3);
    const u = await one(`SELECT id FROM users WHERE email=$1 AND role='student' AND active`, [email]);
    if (u && canMail() && !(await tooMany(`code:${email}`, 5, 60))) {
      const code = await makeCode(u.id, 10);
      await mail(email, `${code} is your SocioMatrix login code`, `Your login code is ${code}. It works for 10 minutes.\n\nDo not share it. Logging in with it closes your account on any other device.`);
    }
    res.redirect(303, '/login/code');
  }
  app.post('/login', async (req, res) => {
    const email = cleanEmail(req.body.email);
    if (!email) return refuse(res, '/login', 'Enter a valid email address.');
    if (await tooMany(`ip:${req.ip}`, 40, 60)) return refuse(res, '/login', 'Too many attempts. Try again in an hour.');
    await sendCode(req, res, email);
  });
  app.post('/login/password', async (req, res) => {
    const email = cleanEmail(req.body.email);
    if (canMail()) return refuse(res, '/login', 'Log in with a code sent to your email.');
    if (await tooMany(`student:${email}`, 8, 15) || await tooMany(`ip:${req.ip}`, 40, 60)) return refuse(res, '/login', 'Too many attempts. Try again in 15 minutes.');
    const u = await one(`SELECT id,pass_hash FROM users WHERE email=$1 AND role='student' AND active`, [email]);
    if (!(await checkPassword(req.body.password || '', u?.pass_hash))) return refuse(res, '/login', 'Wrong email or password. If you have no password yet, ask SocioMatrix.');
    await q('DELETE FROM throttle WHERE k=$1', [`student:${email}`]);
    const problem = await signInStudent(req, res, u.id);
    return problem ? refuse(res, '/login', problem) : res.redirect(303, '/');
  });
  app.post('/signup', async (req, res) => {
    const email = cleanEmail(req.body.email), name = clean(req.body.name, 80), phone = clean(req.body.phone, 20);
    if (!email || name.length < 2) return refuse(res, '/signup', 'Enter your name and a valid email address.');
    if (phone.replace(/\D/g, '').length < 10) return refuse(res, '/signup', 'Enter a phone number with at least 10 digits.');
    if (await tooMany(`signup:${req.ip}`, 10, 60)) return refuse(res, '/signup', 'Too many attempts. Try again in an hour.');
    await q(`INSERT INTO users (role,name,email,phone) VALUES ('student',$1,$2,$3) ON CONFLICT (email) DO NOTHING`, [name, email, phone]);
    if (!canMail()) return say(res, '/login', 'Your details are saved. Ask SocioMatrix for your password, then log in here.');
    await sendCode(req, res, email);
  });
  app.get('/login/code', (req, res) => res.send(door(req, 'Enter your code', html`<p>${canMail() ? html`If ${req.cookies.le || 'your email'} is registered, a 6-digit code is on its way. It works for 10 minutes.` : 'Ask SocioMatrix for your 6-digit login code, then enter it here.'}</p>
    <form method="post" action="/login/code">${field('Login code', html`<input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required autofocus class="code">`)}<button class="btn">Log in</button></form>
    <p>This closes your account on any other device.</p><p><a href="/login">Use a different email</a></p>`)));
  app.post('/login/code', async (req, res) => {
    const email = cleanEmail(req.cookies.le);
    if (!email) return refuse(res, '/login', 'Enter your email first.');
    const c = await one(`UPDATE login_codes c SET tries=tries+1 FROM users u WHERE u.id=c.user_id AND u.email=$1 AND u.role='student' AND u.active AND c.expires_at>now() RETURNING c.*`, [email]);
    if (!c || c.tries > 5 || c.code_hash !== sha(`${c.user_id}:${String(req.body.code || '').trim()}`)) return refuse(res, '/login/code', 'That code is wrong or has expired.');
    const problem = await signInStudent(req, res, c.user_id);
    if (problem) return refuse(res, '/login', problem);
    await q('DELETE FROM login_codes WHERE user_id=$1', [c.user_id]);
    res.clearCookie('le', { path: '/' });
    res.redirect(303, '/');
  });

  // The query opens the database, so the first visit here also creates the first admin.
  app.get('/staff/login', async (req, res) => { await q('SELECT 1'); res.send(door(req, 'Staff login', html`<form method="post" action="/staff/login">${field('Email', html`<input type="email" name="email" required autocomplete="username" autofocus>`)}
    ${field('Password', html`<input type="password" name="password" required autocomplete="current-password">`)}<button class="btn">Log in</button></form><p><a href="/login">Student login</a></p>${oneClick()}`)); });
  app.post('/staff/login', async (req, res) => {
    const email = clean(req.body.email, 160).toLowerCase();
    if (await tooMany(`staff:${email}`, 8, 15) || await tooMany(`ip:${req.ip}`, 40, 60)) return refuse(res, '/staff/login', 'Too many attempts. Try again in 15 minutes.');
    const u = await one(`SELECT id,pass_hash FROM users WHERE email=$1 AND role<>'student' AND active`, [email]);
    if (!(await checkPassword(req.body.password || '', u?.pass_hash))) return refuse(res, '/staff/login', 'Wrong email or password.');
    await q('DELETE FROM throttle WHERE k=$1', [`staff:${email}`]);
    await startSession(req, res, u.id, null, DAY / 2);
    res.redirect(303, '/staff');
  });
  app.post('/logout', async (req, res) => {
    if (req.user) await q('DELETE FROM sessions WHERE token_hash=$1', [req.user.token_hash]);
    res.clearCookie('sid', { path: '/' });
    res.redirect(303, req.user && req.user.role !== 'student' ? '/staff/login' : '/login');
  });

  app.get('/account', need('student', 'faculty', 'admin'), async (req, res) => {
    const u = req.user, student = u.role === 'student';
    const devs = student ? await q('SELECT id,kind,label,last_seen FROM devices WHERE user_id=$1 ORDER BY kind', [u.id]) : [];
    const courses = student ? await q('SELECT c.name,e.expires_on::text d FROM enrolments e JOIN courses c ON c.id=e.course_id WHERE e.user_id=$1 ORDER BY c.name', [u.id]) : [];
    res.send(page(req, { title: 'Account', body: html`${u.must_change ? html`<h1>Choose your own password</h1>` : html`<div class="who">${initials(u.name)}<div><h1>${u.name}</h1><p>${u.email}${u.phone ? `, ${u.phone}` : ''}</p></div></div>`}
      ${student ? html`<h2>Your courses</h2>${courses.length ? html`<ul class="rows">${courses.map((c) => html`<li><span class="item"><span class="pic">${icon('cap')}</span><b>${c.name}</b></span><span>Until ${new Date(c.d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}</span></li>`)}</ul>` : html`<p>You have a free account. Contact SocioMatrix to join a course.</p>`}
        <h2>Your devices</h2><p>You can register one phone and one computer. Only one can be logged in at a time.</p><ul class="rows">${devs.map((d) => html`<li><span class="item"><span class="pic">${icon('device')}</span><b>${d.label}</b></span><span>${d.id === u.device_id ? html`<span class="tag on">This device</span>` : `Last used ${when(d.last_seen)}`}</span></li>`)}</ul>`
      : html`<form method="post" action="/account" class="narrow">${field('Current password', html`<input type="password" name="old" required autocomplete="current-password">`)}${field('New password', html`<input type="password" name="new" required minlength="10" autocomplete="new-password">`, 'At least 10 characters.')}<button class="btn">Change password</button></form>`}` }));
  });
  app.post('/account', need('faculty', 'admin'), async (req, res) => {
    const u = await one('SELECT pass_hash FROM users WHERE id=$1', [req.user.id]);
    if (!(await checkPassword(req.body.old || '', u.pass_hash))) return refuse(res, '/account', 'The current password is wrong.');
    if (String(req.body.new || '').length < 10 || req.body.new === req.body.old) return refuse(res, '/account', 'Choose a different password with at least 10 characters.');
    await q('UPDATE users SET pass_hash=$1,must_change=false WHERE id=$2', [await hashPassword(req.body.new), req.user.id]);
    await q('DELETE FROM sessions WHERE user_id=$1 AND token_hash<>$2', [req.user.id, req.user.token_hash]);
    say(res, '/staff', 'Password changed.');
  });
}
