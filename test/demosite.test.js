import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
Object.assign(process.env, { DATA_DIR: 'memory', ADMIN_EMAIL: 'boss@test.in', ADMIN_PASSWORD: 'first-password', DEMO_HOST: 'demo.localhost' });
if (process.env.PG_TEST) process.env.DATABASE_URL = process.env.PG_TEST; else { delete process.env.DATABASE_URL; delete process.env.DATABASE_URL_UNPOOLED; }
const { default: app } = await import('../src/app.js');
const { q, enter } = await import('../src/db.js');
const { resetDemo } = await import('../src/demosite.js');
let server, port;
before(async () => { await new Promise((r) => { server = app.listen(0, r); }); port = server.address().port; });
after(() => { server.close(); setTimeout(() => process.exit(process.exitCode || 0), 200); });
// fetch cannot set the Host header, so this uses plain http.
function browser(host) {
  const jar = {};
  return (path, body, type = 'application/x-www-form-urlencoded') => new Promise((ok, no) => {
    const data = body === undefined ? null : typeof body === 'string' ? body : new URLSearchParams(body).toString();
    const r = http.request({ port, path, method: data === null ? 'GET' : 'POST', headers: { host, cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...(data === null ? {} : { origin: `http://${host}`, 'content-type': type, 'content-length': Buffer.byteLength(data) }) } }, (res) => {
      let text = ''; res.setEncoding('utf8'); res.on('data', (d) => { text += d; });
      res.on('end', () => { for (const c of res.headers['set-cookie'] || []) { const [k, v] = c.split(';')[0].split('='); if (v) jar[k] = v; else delete jar[k]; } ok({ status: res.statusCode, to: decodeURIComponent(res.headers.location || ''), text }); });
    });
    r.on('error', no); r.end(data);
  });
}
const realCount = async () => (await enter(false, () => q('SELECT (SELECT count(*)::int FROM users) u,(SELECT count(*)::int FROM classes) k,(SELECT count(*)::int FROM questions) x')))[0];
let link, clean;

test('the demo is shut until an admin makes a link', async () => {
  assert.equal((await browser('demo.localhost')('/login')).status, 403);
  const boss = browser('app.localhost');
  await boss('/staff/login', { email: 'boss@test.in', password: 'first-password' });
  await boss('/account', { old: 'first-password', new: 'second-password' });
  clean = await realCount();
  link = (await boss('/staff/demo-link', {})).text.match(/value="http:\/\/demo\.localhost(\/open\/[\w-]+)"/)[1];
  assert.equal((await browser('demo.localhost')('/open/wrong')).status, 403);
  assert.equal((await browser('app.localhost')(link)).status, 404);
});
test('every demo person can log in and open their pages', async () => {
  const d = browser('demo.localhost');
  assert.equal((await d(link)).to, '/login');
  for (const who of ['admin', 'thomas', 'lakshmi']) {
    assert.equal((await d(`/enter/${who}`, {})).to, '/staff');
    for (const p of ['', '/courses', '/courses/1', '/questions', '/tests', '/tests/1', '/tests/1/results', '/papers', '/papers/1', '/doubts', '/students', '/students/4']) assert.equal((await d(`/staff${p}`)).status, 200, who + p);
  }
  for (const who of ['anjali', 'rahul', 'fathima', 'arun', 'sneha', 'vivek']) {
    assert.equal((await d(`/enter/${who}`, {})).to, '/');
    for (const p of ['/', '/course/1', '/class/1', '/tests', '/papers', '/paper/1', '/results', '/doubts', '/account']) assert.equal((await d(p)).status, 200, who + p);
  }
  await d('/enter/anjali', {});
  assert.match((await d('/')).text, /5 of 7 classes done/);
  assert.match((await d('/results/1')).text, /Correct answer|not available/);
});
test('stored scores match the answers', async () => {
  const bad = await enter(true, () => q(`SELECT a.id FROM attempts a WHERE a.correct<>(SELECT count(*) FROM answers x JOIN questions y ON y.id=x.question_id WHERE x.attempt_id=a.id AND x.choice=y.answer)`));
  assert.equal(bad.length, 0);
});
test('nothing done in the demo reaches the real app, uploads included', async () => {
  const d = browser('demo.localhost');
  await d(link); await d('/enter/thomas', {});
  const part = (n, v) => `--XX\r\nContent-Disposition: form-data; name="${n}"\r\n\r\n${v}\r\n`;
  const r = await d('/staff/classes/new', `${part('title', 'Demo only class')}${part('subject', '1')}${part('source', 'none')}--XX--\r\n`, 'multipart/form-data; boundary=XX');
  assert.match(r.to, /saved as a draft/);
  const csv = 'question,a,b,c,d,answer\nDemo only question?,1,2,3,4,A\n';
  assert.match((await d('/staff/questions/import', `${part('subject', '1')}--XX\r\nContent-Disposition: form-data; name="pdf"; filename="a.csv"\r\nContent-Type: text/csv\r\n\r\n${csv}\r\n--XX--\r\n`, 'multipart/form-data; boundary=XX')).text, /1 question added/);
  assert.match((await d('/staff')).to + (await d('/staff')).text, /Demo/);
  await d('/enter/admin', {});
  assert.match((await d('/staff/demo-link', {})).to, /not available in the demo/);
  assert.deepEqual(await realCount(), clean);
  await assert.rejects(enter(false, () => q(`SELECT 1/(CASE WHEN EXISTS (SELECT 1 FROM settings WHERE k='is_demo') THEN 1 ELSE 0 END)`)));
});
test('a reset starts fresh, and stopping shuts the link', async () => {
  await resetDemo();
  assert.equal((await enter(true, () => q(`SELECT 1 FROM classes WHERE title='Demo only class'`))).length, 0);
  assert.deepEqual(await realCount(), clean);
  const boss = browser('app.localhost');
  await boss('/staff/login', { email: 'boss@test.in', password: 'second-password' });
  assert.match((await boss('/staff/demo-link/stop', {})).to, /stopped/);
  assert.equal((await browser('demo.localhost')(link)).status, 403);
});
