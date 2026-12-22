import express from 'express';
import { fileURLToPath } from 'node:url';
import { loadUser } from './auth.js';
import auth from './auth.js';
import student from './student.js';
import staff from './staff.js';
import { html, page } from './html.js';
import { enter, inDemo, DEMO_HOST } from './db.js';
import demo from './demodoor.js';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use((req, res, next) => {
  res.set({
    'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://i.ytimg.com; worker-src 'self' blob:; frame-src https://www.youtube-nocookie.com https://player.vdocipher.com; frame-ancestors 'none'; form-action 'self'; base-uri 'none'; object-src 'none'",
    'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  });
  if (req.secure) res.set('Strict-Transport-Security', 'max-age=31536000');
  next();
});
app.use(express.static(fileURLToPath(new URL('../public', import.meta.url)), { maxAge: '1h' }));
app.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
app.use((req, res, next) => enter(req.headers.host === DEMO_HOST, next));
// Changes are accepted only from our own pages.
app.use((req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD') return next();
  let host = '';
  try { host = new URL(req.headers.origin).host; } catch { /* no origin */ }
  if (host !== req.headers.host) return res.status(403).send('This request did not come from the app.');
  next();
});
app.use(express.urlencoded({ extended: false, limit: '1mb', parameterLimit: 3000 }));
app.use(express.json({ limit: '100kb' }));
app.use((req, res, next) => inDemo() ? demo(req, res, next) : next());
app.use(loadUser);
auth(app);
student(app);
staff(app);

const note = (req, title, text) => page(req, { title, plain: !req.user, body: html`<div class="${req.user ? '' : 'lone'}"><h1>${title}</h1><p>${text}</p><p><a href="/">Go to the home page</a></p></div>` });
app.use((req, res) => res.status(404).send(note(req, 'Page not found', 'It may have been removed, or the link is wrong.')));
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const big = err.code === 'LIMIT_FILE_SIZE';
  if (!big) console.error(err);
  const msg = big ? 'The file is larger than 4 MB. Make it smaller and upload it again.' : 'The app could not finish that. Try again. If it keeps happening, tell SocioMatrix.';
  if (req.path.startsWith('/api/')) return res.status(500).json({ error: msg });
  res.status(big ? 413 : 500).send(note(req, big ? 'File too large' : 'Something went wrong', msg));
});
export default app;
