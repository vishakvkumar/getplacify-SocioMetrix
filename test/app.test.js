import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env, { DATA_DIR: 'memory', ADMIN_EMAIL: 'boss@test.in', ADMIN_PASSWORD: 'first-password' });
delete process.env.DATABASE_URL; delete process.env.SMTP_HOST; delete process.env.VDOCIPHER_SECRET;
const { default: app } = await import('../src/app.js');
const { q, one } = await import('../src/db.js');
const { youtubeId } = await import('../src/video.js');
const { parse, build } = await import('../src/csv.js');

let server, base;
before(async () => { await new Promise((r) => { server = app.listen(0, r); }); base = `http://localhost:${server.address().port}`; });
after(() => { server.close(); setTimeout(() => process.exit(process.exitCode || 0), 200); });

const PHONE = 'Mozilla/5.0 (Linux; Android 15) Chrome/140 Mobile', PC = 'Mozilla/5.0 (Windows NT 10.0) Chrome/140';
function browser(ua = PC) {
  const jar = {};
  const go = async (path, body, { origin = base, headers = {} } = {}) => {
    const h = { 'user-agent': ua, cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...headers };
    const opt = { headers: h, redirect: 'manual' };
    if (body !== undefined) {
      opt.method = 'POST'; if (origin) h.origin = origin;
      if (body instanceof FormData) opt.body = body;
      else if (path.startsWith('/api/')) { h['content-type'] = 'application/json'; opt.body = JSON.stringify(body); } else opt.body = new URLSearchParams(body);
    }
    const r = await fetch(base + path, opt);
    for (const c of r.headers.getSetCookie()) { const [k, v] = c.split(';')[0].split('='); if (v) jar[k] = v; else delete jar[k]; }
    const text = await r.text();
    return { status: r.status, to: decodeURIComponent(r.headers.get('location') || ''), text, headers: r.headers };
  };
  return Object.assign(go, { jar });
}
const form = (o) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.append(k, v); return f; };
const pdf = () => new File(['%PDF-1.4 test'], 'notes.pdf', { type: 'application/pdf' });
const idIn = (r) => Number(r.to.match(/\/(\d+)/)[1]);

const admin = browser(), faculty = browser();
let course, subject, stu;
async function login(b, email) {
  const u = await one('SELECT id FROM users WHERE email=$1', [email]);
  await b('/login', { email });
  const code = (await admin(`/staff/students/${u.id}/code`, {})).text.match(/class="score">(\d{6})</)[1];
  return b('/login/code', { code });
}

test('first admin must change the password', async () => {
  assert.match((await admin('/staff/login', { email: 'boss@test.in', password: 'nope' })).to, /Wrong email/);
  assert.equal((await admin('/staff/login', { email: 'Boss@test.in', password: 'first-password' })).to, '/staff');
  assert.equal((await admin('/staff')).to, '/account');
  assert.match((await admin('/account', { old: 'first-password', new: 'second-password' })).to, /Password changed/);
  assert.equal((await admin('/staff')).status, 200);
});
test('requests from other sites are refused', async () => {
  assert.equal((await admin('/staff/courses', { name: 'X' }, { origin: 'https://evil.test' })).status, 403);
  assert.equal((await admin('/staff/courses', { name: 'X' }, { origin: '' })).status, 403);
});
test('faculty can add content but not manage people', async () => {
  const pw = (await admin('/staff/team', { name: 'Faculty One', email: 'fac@test.in', role: 'faculty' })).text.match(/class="score">([^<]+)</)[1];
  await faculty('/staff/login', { email: 'fac@test.in', password: pw });
  await faculty('/account', { old: pw, new: 'faculty-password' });
  assert.equal((await faculty('/staff/team')).to, '/staff');
  assert.equal((await faculty('/staff/students', { name: 'A B', email: 'a@b.in', phone: '9999999999' })).to, '/staff');
  assert.equal((await one(`SELECT count(*)::int n FROM users WHERE email='a@b.in'`)).n, 0);
  course = (await one(`SELECT id FROM courses WHERE name='ICDS Supervisor'`)).id;
  await faculty(`/staff/courses/${course}`, { name: 'ICDS Supervisor', about: 'About', published: '1' });
  await faculty(`/staff/courses/${course}/subjects`, { name: 'Child Development' });
  subject = (await one('SELECT id FROM subjects')).id;
});
test('student login: one phone, one computer, one at a time', async () => {
  const phone = browser(PHONE), pc = browser(), friend = browser(PHONE);
  await phone('/signup', { name: 'Asha <b>K</b>', email: 'asha@test.in', phone: '9876543210' });
  stu = (await one(`SELECT id FROM users WHERE email='asha@test.in'`)).id;
  await phone('/login', { email: 'asha@test.in' });
  assert.match((await phone('/login/code', { code: '000000' })).to, /wrong or has expired/);
  assert.equal((await login(phone, 'asha@test.in')).to, '/');
  const home = await phone('/');
  assert.equal(home.status, 200);
  assert.ok(!home.text.includes('<b>K</b>'), 'names are escaped');
  assert.equal((await login(pc, 'asha@test.in')).to, '/');
  assert.match((await phone('/')).to, /logged out/);
  assert.equal((await pc('/')).status, 200);
  for (let i = 0; i < 2; i++) assert.equal((await login(browser(PHONE), 'asha@test.in')).to, '/');
  assert.match((await login(friend, 'asha@test.in')).to, /already registered to another phone/);
  await admin(`/staff/students/${stu}/devices`, {});
  assert.equal((await login(friend, 'asha@test.in')).to, '/');
  await admin(`/staff/students/${stu}/devices`, {});
});
test('a code stops working after five wrong tries', async () => {
  const b = browser();
  await b('/login', { email: 'asha@test.in' });
  const code = (await admin(`/staff/students/${stu}/code`, {})).text.match(/class="score">(\d{6})</)[1];
  for (let i = 0; i < 5; i++) await b('/login/code', { code: code === '111111' ? '222222' : '111111' });
  assert.match((await b('/login/code', { code })).to, /wrong or has expired/);
});
let yt, paid, asha;
test('YouTube videos are free; notes and protected videos need the course', async () => {
  assert.match((await faculty('/staff/classes/new', form({ title: 'Bad', subject, source: 'youtube', video: 'https://example.com/x' }))).to, /not a YouTube/);
  yt = idIn(await faculty('/staff/classes/new', form({ title: 'Free class', subject, source: 'youtube', video: 'https://youtu.be/dQw4w9WgXcQ?si=abc', notes: 'SECRET NOTES', published: '1', pdf: pdf() })));
  paid = idIn(await faculty('/staff/classes/new', form({ title: 'Paid class', subject, source: 'protected', video: 'abcdef1234567890', published: '1' })));
  asha = browser(); await login(asha, 'asha@test.in');
  const file = (await one('SELECT file_id FROM classes WHERE id=$1', [yt])).file_id;
  let r = await asha(`/class/${yt}`);
  assert.match(r.text, /youtube-nocookie\.com\/embed\/dQw4w9WgXcQ/);
  assert.ok(!r.text.includes('SECRET NOTES'));
  assert.equal((await asha(`/file/${file}`, undefined, { headers: { 'x-viewer': '1' } })).status, 404);
  assert.match((await asha(`/class/${paid}`)).text, /Contact SocioMatrix to join/);
  assert.match((await asha(`/class/${yt}/doubt`, { body: 'hi' })).to, /not available/);
  await admin(`/staff/students/${stu}/course`, { course, until: '2099-01-01' });
  assert.match((await asha(`/class/${yt}`)).text, /SECRET NOTES/);
  assert.equal((await asha(`/file/${file}`, undefined, { headers: { 'x-viewer': '1' } })).text, '%PDF-1.4 test');
  assert.equal((await asha(`/file/${file}`)).status, 303);
  await admin(`/staff/students/${stu}/course`, { course, until: '2020-01-01' });
  assert.ok(!(await asha(`/class/${yt}`)).text.includes('SECRET NOTES'), 'access ends on the end date');
  await admin(`/staff/students/${stu}/course`, { course, until: '2099-01-01' });
  assert.match((await faculty('/staff/classes/new', form({ title: 'x', subject, source: 'none', pdf: new File(['hello'], 'a.pdf') }))).to, /must be a PDF/);
});
test('protected video asks for a pass carrying the student name', async () => {
  const real = globalThis.fetch; let sent;
  process.env.VDOCIPHER_SECRET = 'k';
  globalThis.fetch = (u, o) => String(u).includes('vdocipher') ? (sent = { u, o }, Promise.resolve(new Response(JSON.stringify({ otp: 'OTP1', playbackInfo: 'PB1' })))) : real(u, o);
  try { assert.match((await asha(`/class/${paid}`)).text, /player\.vdocipher\.com\/v2\/\?otp=OTP1/); } finally { globalThis.fetch = real; delete process.env.VDOCIPHER_SECRET; }
  assert.match(sent.o.body, /9876543210/); assert.match(sent.u, /abcdef1234567890/);
});
test('questions need a check by another person', async () => {
  const csv = 'question,a,b,c,d,answer,topic\n"One, two?",1,2,3,4,B,T1\nTwo?,1,2,,,A,T1\nThree?,x,y,,,B,T2\nFour?,x,y,,,B,T2\nOne two,1,2,,,A,T1\nBad?,1,,,,A,\nWorse?,1,2,,,Z,\n';
  const r = await faculty('/staff/questions/import', form({ subject, paper: '', pdf: new File([csv], 'q.csv') }));
  assert.match(r.text, /4 questions added/); assert.match(r.text, /1 question skipped/); assert.match(r.text, /Row 7/); assert.match(r.text, /Row 8/);
  const ids = (await q('SELECT id FROM questions ORDER BY id')).map((x) => x.id);
  const all = () => new URLSearchParams(ids.map((i) => ['q', i]));
  assert.match((await faculty('/staff/questions/approve', all())).to, /0 questions approved/);
  assert.match((await admin('/staff/questions/approve', all())).to, /4 questions approved/);
});
let tid;
test('a test is timed and marked on the server', async () => {
  tid = idIn(await faculty('/staff/tests/new', { title: 'Mock 1', course, minutes: '30', marks: '2', negative: '0.5', published: '1' }));
  assert.equal((await one('SELECT published FROM tests WHERE id=$1', [tid])).published, false, 'an empty test stays a draft');
  await faculty(`/staff/tests/${tid}/pick`, { subject, n: '4' });
  await faculty(`/staff/tests/${tid}`, { title: 'Mock 1', course, minutes: '30', marks: '2', negative: '0.5', published: '1' });
  const at = idIn(await asha(`/tests/${tid}/start`, {}));
  const pg = await asha(`/exam/${at}`);
  const data = JSON.parse(pg.text.match(/id="data">(.*?)<\/script>/s)[1]);
  assert.equal(data.qs.length, 4); assert.ok(!('answer' in data.qs[0]) && !('explanation' in data.qs[0]), 'answers are not sent');
  const key = new Map((await q('SELECT id,answer FROM questions')).map((x) => [x.id, x.answer]));
  await asha(`/api/exam/${at}/save`, { q: data.qs[0].id, c: key.get(data.qs[0].id) });
  await asha(`/api/exam/${at}/save`, { q: data.qs[1].id, c: key.get(data.qs[1].id) });
  await asha(`/api/exam/${at}/save`, { q: data.qs[2].id, c: 1 - key.get(data.qs[2].id) });
  assert.equal((await asha(`/api/exam/${at}/save`, { q: data.qs[3].id, c: 9 })).status, 400);
  assert.equal((await asha(`/api/exam/${at}/save`, { q: 99999, c: 0 })).status, 400);
  const phone = browser(PHONE);
  assert.match((await login(phone, 'asha@test.in')).to, /test is in progress/, 'another login does not end a running test');
  await asha(`/api/exam/${at}/ping`, { left: true });
  await asha(`/api/exam/${at}/submit`, {});
  const a = await one('SELECT * FROM attempts WHERE id=$1', [at]);
  assert.deepEqual([a.score, a.correct, a.wrong, a.blank, a.left_screen], [3.5, 2, 1, 1, 1]);
  assert.equal((await asha(`/api/exam/${at}/save`, { q: data.qs[3].id, c: 0 })).status, 409);
  assert.match((await asha(`/tests/${tid}/start`, {})).to, /already taken/);
  assert.match((await asha(`/results/${at}`)).text, /Correct answer/);
  assert.equal((await login(phone, 'asha@test.in')).to, '/');
  await login(asha, 'asha@test.in');
});
test('time running out submits the saved answers', async () => {
  await q('UPDATE tests SET retakes=true WHERE id=$1', [tid]);
  const at = idIn(await asha(`/tests/${tid}/start`, {}));
  const qid = (await one('SELECT question_id q FROM test_questions WHERE test_id=$1 LIMIT 1', [tid])).q;
  await q(`UPDATE attempts SET ends_at=now()-interval '10 seconds' WHERE id=$1`, [at]);
  assert.equal((await asha(`/api/exam/${at}/save`, { q: qid, c: 0 })).status, 409);
  const a = await one('SELECT submitted_at,blank FROM attempts WHERE id=$1', [at]);
  assert.ok(a.submitted_at); assert.equal(a.blank, 4);
});
test('correcting an answer and marking again changes the score', async () => {
  const a = await one('SELECT id,score FROM attempts WHERE test_id=$1 ORDER BY id LIMIT 1', [tid]);
  await q('UPDATE questions SET answer=(SELECT choice FROM answers WHERE attempt_id=$1 AND question_id=questions.id) WHERE id IN (SELECT question_id FROM answers WHERE attempt_id=$1)', [a.id]);
  await faculty(`/staff/tests/${tid}/regrade`, {});
  assert.equal((await one('SELECT score FROM attempts WHERE id=$1', [a.id])).score, 6);
});
test('answers can wait until the test closes', async () => {
  await q(`UPDATE tests SET answers_after_close=true,closes_at=now()+interval '1 day' WHERE id=$1`, [tid]);
  const a = await one('SELECT id FROM attempts WHERE test_id=$1 LIMIT 1', [tid]);
  const r = await asha(`/results/${a.id}`);
  assert.match(r.text, /shown after the test closes/); assert.ok(!r.text.includes('Correct answer'));
});
test('a past paper becomes a practice test', async () => {
  const p = idIn(await faculty('/staff/papers/new', form({ title: 'Kerala PSC', subject, year: '2022', published: '1', pdf: pdf() })));
  await q('UPDATE questions SET paper_id=$1 WHERE id IN (SELECT id FROM questions ORDER BY id LIMIT 2)', [p]);
  const t = idIn(await faculty(`/staff/papers/${p}/test`, {}));
  assert.equal((await one('SELECT count(*)::int n FROM test_questions WHERE test_id=$1', [t])).n, 2);
  assert.match((await faculty(`/staff/papers/${p}/test`, {})).to, /already has/);
  assert.match((await asha('/papers')).text, /Kerala PSC, 2022/);
  assert.equal((await asha(`/paper/${p}`)).status, 200);
});
test('one student cannot see another student’s work', async () => {
  const b = browser();
  await b('/signup', { name: 'Binu', email: 'binu@test.in', phone: '9876500000' }); await login(b, 'binu@test.in');
  const a = await one('SELECT id FROM attempts WHERE user_id=$1 LIMIT 1', [stu]);
  assert.match((await b(`/results/${a.id}`)).to, /not available/);
  assert.equal((await b(`/api/exam/${a.id}/submit`, {})).status, 404);
  assert.match((await b(`/tests/${tid}/start`, {})).to, /not available to you/);
  assert.equal((await b('/staff')).to, '/');
});
test('doubts and blocking', async () => {
  assert.match((await asha(`/class/${yt}/doubt`, { body: 'Why <i>?' })).to, /Question sent/);
  const d = await one('SELECT id FROM doubts');
  await faculty(`/staff/doubts/${d.id}`, { reply: 'Because.' });
  assert.match((await asha('/doubts')).text, /Because\./);
  await admin(`/staff/students/${stu}/block`, {});
  assert.match((await asha('/')).to, /\/login/);
});
test('every staff page opens', async () => {
  const k = await one('SELECT id FROM questions LIMIT 1');
  for (const p of ['', '/courses', `/courses/${course}`, `/classes/${yt}`, `/classes/new?subject=${subject}`, '/questions', '/questions?status=approved&find=one', '/questions/new', '/questions/import', `/questions/${k.id}`, '/tests', '/tests/new', `/tests/${tid}`, `/tests/${tid}/results`, `/tests/${tid}/results?csv=1`, '/papers', '/papers/new', '/papers/1', '/doubts', '/students', `/students/${stu}`, '/team']) assert.equal((await admin(`/staff${p}`)).status, 200, p);
});
test('student logs in with a temporary password until email is connected', async () => {
  const b = browser(PHONE);
  assert.match((await b('/signup', { name: 'Temp Student', email: 'temp@test.in', phone: '9876500000' })).to, /Ask SocioMatrix for your password/);
  const u = await one(`SELECT id FROM users WHERE email='temp@test.in'`);
  assert.match((await b('/login/password', { email: 'temp@test.in', password: '' })).to, /Wrong email/);
  assert.equal((await faculty(`/staff/students/${u.id}/password`, {})).to, '/staff');
  const make = async () => (await admin(`/staff/students/${u.id}/password`, {})).text.match(/class="score">([^<]+)</)[1];
  const pw = await make();
  assert.equal((await b('/login/password', { email: 'temp@test.in', password: pw })).to, '/');
  assert.equal((await b('/')).status, 200);
  assert.match((await b('/staff/login', { email: 'temp@test.in', password: pw })).to, /Wrong email/);
  await make();
  assert.match((await b('/')).to, /login/);
  assert.match((await b('/login/password', { email: 'temp@test.in', password: pw })).to, /Wrong email/);
  process.env.SMTP_HOST = 'x';
  try { assert.match((await b('/login/password', { email: 'temp@test.in', password: await one('SELECT 1 a').then(() => pw) })).to, /code sent/); } finally { delete process.env.SMTP_HOST; }
});
test('demo student can be added, used and removed', async () => {
  await admin('/staff/demo', {}); await admin('/staff/demo', {});
  assert.equal((await one(`SELECT count(*)::int n FROM courses WHERE name='Demo course'`)).n, 1);
  assert.equal((await faculty('/staff/demo/remove', {})).to, '/staff');
  const d = browser(PHONE);
  assert.equal((await login(d, 'student@sociomatrix.test')).to, '/');
  const t = await one(`SELECT id FROM tests WHERE title='Sample test'`);
  const at = idIn(await d(`/tests/${t.id}/start`, {}));
  assert.equal((await d(`/exam/${at}`)).status, 200);
  await d(`/api/exam/${at}/submit`, {});
  await admin('/staff/demo/remove', {});
  assert.equal((await one(`SELECT count(*)::int n FROM courses WHERE name='Demo course'`)).n, 0);
  assert.match((await d('/')).to, /login/);
});
test('helpers', () => {
  for (const u of ['dQw4w9WgXcQ', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3', 'https://youtube.com/live/dQw4w9WgXcQ?x=1', 'https://m.youtube.com/shorts/dQw4w9WgXcQ']) assert.equal(youtubeId(u), 'dQw4w9WgXcQ');
  assert.equal(youtubeId('javascript:alert(1)'), '');
  assert.deepEqual(parse('\uFEFFa,b\r\n"x ""y""","1\n2"\r\n'), [{ a: 'x "y"', b: '1\n2' }]);
  assert.match(build([['=1+1', -2]]), /'=1\+1,-2/);
});
test('classes can be marked as done and the home page counts them', async () => {
  await admin('/staff/demo', {});
  const d = browser(); await login(d, 'student@sociomatrix.test');
  const k = await one(`SELECT k.id FROM classes k JOIN subjects s ON s.id=k.subject_id JOIN courses c ON c.id=s.course_id WHERE c.name='Demo course' ORDER BY k.id LIMIT 1`);
  assert.match((await d(`/class/${k.id}`)).text, /Mark as done/);
  await d(`/class/${k.id}/done`, {});
  assert.match((await d('/')).text, /1 of 5 classes done/);
  await d(`/class/${k.id}/done`, {});
  assert.match((await d('/')).text, /0 of 5 classes done/);
  assert.match((await d('/class/999999/done', {})).to, /not available/);
  await admin('/staff/demo/remove', {});
});
