import { q, one } from './db.js';
import { need, say, refuse, tooMany } from './auth.js';
import { html, json, page, when, day, num, plural, para } from './html.js';
import { youtube, protectedVideo } from './video.js';
import { OPEN, start, finish, sweep, saveAnswer, answersOpen, review } from './exam.js';

const IN = `EXISTS (SELECT 1 FROM enrolments e WHERE e.course_id=c.id AND e.user_id=$1 AND e.expires_on >= (now() AT TIME ZONE 'Asia/Kolkata')::date)`;
const id = (v) => /^\d{1,9}$/.test(v) ? Number(v) : 0;
const gone = (res) => refuse(res, '/', 'That page is not available. It may have been removed, or you may need to join the course.');
const mark = (u) => html`<div class="mark" aria-hidden="true">${Array.from({ length: 60 }, () => html`<span>${u.name} ${u.phone}</span>`)}</div>`;
const LOCK = html`<span class="tag lock">Course students only</span>`;
const pdf = (fileId, u) => html`<div class="doc"><div class="pdf" data-file="${fileId}"><p>Loading the document…</p></div>${mark(u)}</div>`;

export default function routes(app) {
  const S = need('student');

  app.get('/', S, async (req, res) => {
    const list = await q(`SELECT c.*,${IN} mine,(SELECT expires_on::text FROM enrolments e WHERE e.course_id=c.id AND e.user_id=$1) until,
      (SELECT count(*)::int FROM classes k JOIN subjects s ON s.id=k.subject_id WHERE s.course_id=c.id AND k.published) classes FROM courses c WHERE c.published ORDER BY mine DESC,c.name`, [req.user.id]);
    const live = await one(`SELECT a.id,t.title FROM attempts a JOIN tests t ON t.id=a.test_id WHERE a.user_id=$1 AND a.submitted_at IS NULL AND a.ends_at>now()`, [req.user.id]);
    res.send(page(req, { title: 'Learn', body: html`${live ? html`<p class="flash">You have a test in progress: ${live.title}. <a href="/exam/${live.id}">Go back to it</a></p>` : ''}
      <h1>Hello, ${req.user.name.split(' ')[0]}</h1>
      ${list.length ? html`<ul class="courses">${list.map((c) => html`<li><a href="/course/${c.id}"><h2>${c.name}</h2><p>${c.about}</p><p class="meta">${plural(c.classes, 'class', 'classes')}, ${c.mine ? `yours until ${day(c.until)}` : 'free classes open'}</p></a></li>`)}</ul>` : html`<p>Courses will appear here once SocioMatrix publishes them.</p>`}` }));
  });

  app.get('/course/:id', S, async (req, res) => {
    const c = await one(`SELECT c.*,${IN} mine FROM courses c WHERE c.id=$2 AND c.published`, [req.user.id, id(req.params.id)]);
    if (!c) return gone(res);
    const rows = await q(`SELECT s.id sid,s.name subject,k.id,k.title,k.source,k.free_notes,(k.notes<>'' OR k.file_id IS NOT NULL) has_notes FROM subjects s JOIN classes k ON k.subject_id=s.id AND k.published WHERE s.course_id=$1 ORDER BY s.name,s.id,k.position,k.id`, [c.id]);
    const subjects = [...new Map(rows.map((r) => [r.sid, r.subject]))];
    res.send(page(req, { title: c.name, body: html`<p class="back"><a href="/">All courses</a></p><h1>${c.name}</h1><p>${c.about}</p>${c.mine ? '' : html`<p class="flash">Free videos are open to you. Notes, tests and past papers are for students who have joined this course.</p>`}
      ${subjects.map(([sid, name]) => html`<section><h2>${name}</h2><ul class="rows">${rows.filter((r) => r.sid === sid).map((k) => html`<li><a href="/class/${k.id}"><b>${k.title}</b></a><span>${k.source !== 'none' ? 'Video' : ''}${k.source !== 'none' && k.has_notes ? ' and notes' : k.has_notes ? 'Notes' : ''} ${!c.mine && k.source !== 'youtube' && !k.free_notes ? LOCK : ''}</span></li>`)}</ul></section>`)}
      ${rows.length ? '' : html`<p>Classes will appear here once they are published.</p>`}` }));
  });

  app.get('/class/:id', S, async (req, res) => {
    const k = await one(`SELECT k.*,s.name subject,c.id course_id,c.name course,${IN} mine,u.name teacher FROM classes k JOIN subjects s ON s.id=k.subject_id JOIN courses c ON c.id=s.course_id LEFT JOIN users u ON u.id=k.created_by WHERE k.id=$2 AND k.published AND c.published`, [req.user.id, id(req.params.id)]);
    if (!k) return gone(res);
    const notes = k.mine || k.free_notes;
    // YouTube videos are never charged for: any logged-in student can watch them.
    const video = k.source === 'youtube' ? youtube(k.video_ref, k.title) : k.source === 'protected' ? (k.mine ? await protectedVideo(k.video_ref, k.title, req.user) : html`<p class="flash">This video is for students of ${k.course}. Contact SocioMatrix to join.</p>`) : '';
    const asked = await q('SELECT * FROM doubts WHERE class_id=$1 AND user_id=$2 ORDER BY id DESC', [k.id, req.user.id]);
    res.send(page(req, { title: k.title, scripts: k.file_id && notes ? ['/viewer.js'] : [], body: html`<p class="back"><a href="/course/${k.course_id}">${k.course}</a></p><h1>${k.title}</h1><p class="dim">${k.subject}${k.teacher ? `, with ${k.teacher}` : ''}</p>${video}
      ${k.notes || k.file_id ? html`<section><h2>Class notes</h2>${notes ? html`${k.notes ? html`<div class="doc text"><div class="prose">${para(k.notes)}</div>${mark(req.user)}</div>` : ''}${k.file_id ? pdf(k.file_id, req.user) : ''}` : html`<p>${LOCK} Contact SocioMatrix to join ${k.course}.</p>`}</section>` : ''}
      <section><h2>Ask a doubt</h2>${k.mine ? html`<form method="post" action="/class/${k.id}/doubt" class="narrow"><label class="field"><span>Your question about this class</span><textarea name="body" rows="3" required maxlength="1500"></textarea></label><button class="btn">Send question</button></form>` : html`<p>${LOCK}</p>`}
      ${asked.length ? html`<ul class="talk">${asked.map(talk)}</ul>` : ''}</section>` }));
  });
  const talk = (d) => html`<li><p>${d.body}</p>${d.reply ? html`<div class="reply">${para(d.reply)}</div>` : html`<p class="dim">Waiting for a reply</p>`}</li>`;

  app.post('/class/:id/doubt', S, async (req, res) => {
    const k = await one(`SELECT k.id FROM classes k JOIN subjects s ON s.id=k.subject_id JOIN courses c ON c.id=s.course_id WHERE k.id=$2 AND k.published AND ${IN}`, [req.user.id, id(req.params.id)]);
    const body = String(req.body.body || '').trim().slice(0, 1500);
    if (!k) return gone(res);
    if (!body) return refuse(res, `/class/${k.id}`, 'Write your question first.');
    if (await tooMany(`doubt:${req.user.id}`, 20, 1440)) return refuse(res, `/class/${k.id}`, 'You have reached 20 questions today. Ask more tomorrow.');
    await q('INSERT INTO doubts (user_id,class_id,body) VALUES ($1,$2,$3)', [req.user.id, k.id, body]);
    say(res, `/class/${k.id}`, 'Question sent. The reply will appear here and under Doubts.');
  });
  app.get('/doubts', S, async (req, res) => {
    const list = await q('SELECT d.*,k.title FROM doubts d JOIN classes k ON k.id=d.class_id WHERE d.user_id=$1 ORDER BY d.id DESC LIMIT 100', [req.user.id]);
    res.send(page(req, { title: 'Doubts', body: html`<h1>Your doubts</h1>${list.length ? html`<ul class="talk">${list.map((d) => html`<li><p class="dim"><a href="/class/${d.class_id}">${d.title}</a></p><p>${d.body}</p>${d.reply ? html`<div class="reply">${para(d.reply)}</div>` : html`<p class="dim">Waiting for a reply</p>`}</li>`)}</ul>` : html`<p>Open a class and ask a question there. Replies will appear here.</p>`}` }));
  });

  // Documents are sent only to our own viewer, and only to students allowed to read them.
  app.get('/file/:id', S, async (req, res) => {
    if (req.get('X-Viewer') !== '1') return gone(res);
    const f = await one(`SELECT f.data FROM files f WHERE f.id=$2 AND (EXISTS (SELECT 1 FROM classes k JOIN subjects s ON s.id=k.subject_id JOIN courses c ON c.id=s.course_id WHERE k.file_id=f.id AND k.published AND c.published AND (k.free_notes OR ${IN}))
      OR EXISTS (SELECT 1 FROM papers p JOIN subjects s ON s.id=p.subject_id JOIN courses c ON c.id=s.course_id WHERE p.file_id=f.id AND p.published AND c.published AND (p.free OR ${IN})))`, [req.user.id, id(req.params.id)]);
    if (!f) return res.status(404).end();
    res.type('application/octet-stream').send(Buffer.from(f.data));
  });

  app.get('/papers', S, async (req, res) => {
    const list = await q(`SELECT p.*,s.name subject,c.name course,(p.free OR ${IN}) ok,(SELECT t.id FROM tests t WHERE t.paper_id=p.id AND t.published LIMIT 1) test_id FROM papers p JOIN subjects s ON s.id=p.subject_id JOIN courses c ON c.id=s.course_id WHERE p.published AND c.published ORDER BY c.name,s.name,p.year DESC,p.title`, [req.user.id]);
    const groups = [...new Set(list.map((p) => `${p.course}: ${p.subject}`))];
    res.send(page(req, { title: 'Previous year papers', body: html`<h1>Previous year papers</h1>${groups.map((g) => html`<section><h2>${g}</h2><ul class="rows">${list.filter((p) => `${p.course}: ${p.subject}` === g).map((p) => html`<li><b>${p.title}, ${p.year}</b><span>${p.ok ? html`${p.file_id ? html`<a href="/paper/${p.id}">Read paper</a>` : ''} ${p.test_id ? html`<a href="/tests#t${p.test_id}">Practise as a test</a>` : ''}` : LOCK}</span></li>`)}</ul></section>`)}${list.length ? '' : html`<p>Papers will appear here, by subject and year, once they are added.</p>`}` }));
  });
  app.get('/paper/:id', S, async (req, res) => {
    const p = await one(`SELECT p.* FROM papers p JOIN subjects s ON s.id=p.subject_id JOIN courses c ON c.id=s.course_id WHERE p.id=$2 AND p.published AND c.published AND p.file_id IS NOT NULL AND (p.free OR ${IN})`, [req.user.id, id(req.params.id)]);
    if (!p) return gone(res);
    res.send(page(req, { title: p.title, scripts: ['/viewer.js'], body: html`<p class="back"><a href="/papers">All papers</a></p><h1>${p.title}, ${p.year}</h1>${pdf(p.file_id, req.user)}` }));
  });

  const testSql = `SELECT t.*,c.name course,(t.free OR ${IN}) ok,${OPEN} open,(t.closes_at<=now()) IS TRUE closed,(SELECT count(*)::int FROM test_questions WHERE test_id=t.id) n FROM tests t JOIN courses c ON c.id=t.course_id WHERE t.published AND c.published`;
  app.get('/tests', S, async (req, res) => {
    await sweep('user_id', req.user.id);
    const list = await q(`${testSql} ORDER BY t.closes_at NULLS LAST,t.id DESC`, [req.user.id]);
    const mine = await q('SELECT DISTINCT ON (test_id) test_id,id,submitted_at FROM attempts WHERE user_id=$1 ORDER BY test_id,id DESC', [req.user.id]);
    const last = new Map(mine.map((a) => [a.test_id, a]));
    const row = (t) => {
      const a = last.get(t.id);
      const act = !t.ok ? LOCK : a && !a.submitted_at ? html`<a class="btn" href="/exam/${a.id}">Continue</a>`
        : html`${a ? html`<a href="/results/${a.id}">See result</a>` : ''} ${t.open && (!a || t.retakes) ? html`<form method="post" action="/tests/${t.id}/start"><button class="btn" data-confirm="The timer starts now and does not stop: ${t.minutes} minutes for ${plural(t.n, 'question')}. Start?">${a ? 'Try again' : 'Start test'}</button></form>` : !a ? html`<span class="dim">${t.closed ? 'Closed' : `Opens ${when(t.opens_at)}`}</span>` : ''}`;
      return html`<li id="t${t.id}"><div><b>${t.title}</b><p class="dim">${t.course}. ${plural(t.n, 'question')}, ${plural(t.minutes, 'minute')}, ${num(t.marks)} for each right answer${t.negative ? `, ${num(t.negative)} off for each wrong one` : ', no negative marking'}.${t.closes_at && !t.closed ? ` Closes ${when(t.closes_at)}.` : ''}</p></div><div class="acts">${act}</div></li>`;
    };
    const now = list.filter((t) => t.ok && !t.closed), rest = list.filter((t) => !now.includes(t));
    res.send(page(req, { title: 'Tests', scripts: ['/ui.js'], body: html`<h1>Tests</h1>${now.length ? html`<ul class="rows wide">${now.map(row)}</ul>` : html`<p>No tests are open for you now.</p>`}${rest.length ? html`<h2>Other tests</h2><ul class="rows wide">${rest.map(row)}</ul>` : ''}` }));
  });
  app.post('/tests/:id/start', S, async (req, res) => {
    const t = await one(`${testSql} AND t.id=$2`, [req.user.id, id(req.params.id)]);
    if (!t || !t.ok) return refuse(res, '/tests', 'This test is not available to you.');
    if (!t.open) return refuse(res, '/tests', 'This test is not open now.');
    if (!t.n) return refuse(res, '/tests', 'This test has no questions yet.');
    await sweep('user_id', req.user.id);
    const a = await start(t, req.user.id);
    if (!a) return refuse(res, '/tests', 'You have already taken this test.');
    res.redirect(303, `/exam/${a}`);
  });

  app.get('/exam/:id', S, async (req, res) => {
    const a = await one(`SELECT a.*,t.title,EXTRACT(EPOCH FROM a.ends_at-now())::float8 AS secs FROM attempts a JOIN tests t ON t.id=a.test_id WHERE a.id=$1 AND a.user_id=$2`, [id(req.params.id), req.user.id]);
    if (!a) return gone(res);
    if (a.secs <= 0) await finish(a.id);
    if (a.submitted_at || a.secs <= 0) return res.redirect(303, `/results/${a.id}`);
    const qs = (await review(a.id)).map((x) => ({ id: x.id, body: x.body, options: x.options, choice: x.choice }));
    res.send(page(req, { title: a.title, plain: true, scripts: ['/exam.js'], body: html`<div class="exam">${mark(req.user)}<div class="exam-top"><b>${a.title}</b><span id="time" role="timer"></span><button class="btn" id="submit">Submit test</button></div>
      <p id="state" role="status" class="dim"></p><div class="exam-body"><section id="q" aria-live="polite"></section><aside><h2>Questions</h2><div id="grid"></div><p class="dim">Filled numbers are answered.</p></aside></div>
      <script type="application/json" id="data">${json({ id: a.id, secs: a.secs, qs })}</script></div>` }));
  });
  app.post('/api/exam/:id/save', S, async (req, res) => {
    const out = await saveAnswer(id(req.params.id), req.user.id, Number(req.body?.q) || 0, req.body?.c === null ? null : req.body?.c);
    if (out === 'over') await finish(id(req.params.id));
    res.status(out === 'ok' ? 200 : out === 'over' ? 409 : 400).json({ ok: out === 'ok', over: out === 'over' });
  });
  app.post('/api/exam/:id/ping', S, async (req, res) => {
    const left = req.body?.left ? 1 : 0;
    const a = await one(`UPDATE attempts SET left_screen=left_screen+$3 WHERE id=$1 AND user_id=$2 AND submitted_at IS NULL RETURNING EXTRACT(EPOCH FROM ends_at-now())::float8 AS secs`, [id(req.params.id), req.user.id, left]);
    await q('UPDATE sessions SET last_seen=now() WHERE token_hash=$1', [req.user.token_hash]);
    res.json(a ? { secs: a.secs } : { over: true });
  });
  app.post('/api/exam/:id/submit', S, async (req, res) => {
    const a = await one('SELECT id FROM attempts WHERE id=$1 AND user_id=$2', [id(req.params.id), req.user.id]);
    if (!a) return res.status(404).json({ error: 'Test not found.' });
    await finish(a.id);
    res.json({ to: `/results/${a.id}` });
  });

  app.get('/results', S, async (req, res) => {
    await sweep('user_id', req.user.id);
    const list = await q(`SELECT a.*,t.title,t.marks,(SELECT count(*)::int FROM test_questions WHERE test_id=t.id) n FROM attempts a JOIN tests t ON t.id=a.test_id WHERE a.user_id=$1 AND a.submitted_at IS NOT NULL ORDER BY a.id DESC LIMIT 200`, [req.user.id]);
    const topics = await q(`SELECT COALESCE(NULLIF(qu.topic,''),s.name) topic,count(*)::int n,count(*) FILTER (WHERE an.choice=qu.answer)::int ok FROM answers an JOIN attempts a ON a.id=an.attempt_id JOIN tests t ON t.id=a.test_id JOIN questions qu ON qu.id=an.question_id JOIN subjects s ON s.id=qu.subject_id
      WHERE a.user_id=$1 AND a.submitted_at IS NOT NULL AND (NOT t.answers_after_close OR t.closes_at IS NULL OR t.closes_at<=now()) GROUP BY 1 HAVING count(*)>=3 ORDER BY count(*) FILTER (WHERE an.choice=qu.answer)::float/count(*) LIMIT 5`, [req.user.id]);
    res.send(page(req, { title: 'Results', body: html`<h1>Your results</h1>${topics.length ? html`<section><h2>Topics to revise first</h2><ul class="bars">${topics.map((t) => html`<li><span>${t.topic}</span><meter min="0" max="${t.n}" value="${t.ok}">${t.ok} of ${t.n}</meter><span>${t.ok} of ${t.n} right</span></li>`)}</ul></section>` : ''}
      ${list.length ? html`<h2>Tests taken</h2><ul class="rows">${list.map((a) => html`<li><a href="/results/${a.id}"><b>${a.title}</b></a><span>${num(a.score)} of ${num(a.n * a.marks)}, ${when(a.submitted_at)}</span></li>`)}</ul>` : html`<p>Take a test and your score will appear here.</p>`}` }));
  });
  app.get('/results/:id', S, async (req, res) => {
    const a = await one(`SELECT a.*,t.title,t.marks,t.answers_after_close,t.closes_at FROM attempts a JOIN tests t ON t.id=a.test_id WHERE a.id=$1 AND a.user_id=$2 AND a.submitted_at IS NOT NULL`, [id(req.params.id), req.user.id]);
    if (!a) return gone(res);
    const show = answersOpen(a);
    const total = (a.correct + a.wrong + a.blank) * a.marks;
    res.send(page(req, { title: 'Result', body: html`<p class="back"><a href="/results">All results</a></p><h1>${a.title}</h1><p class="score">${num(a.score)} <small>of ${num(total)}</small></p><p>${a.correct} right, ${a.wrong} wrong, ${a.blank} not answered.</p>
      ${show ? html`<section class="doc text"><h2>Answers</h2>${reviewList(await review(a.id))}${mark(req.user)}</section>` : html`<p class="flash">Answers will be shown after the test closes on ${when(a.closes_at)}.</p>`}` }));
  });
}
export const reviewList = (qs) => html`<ol class="review">${qs.map((x) => html`<li><div class="qtext">${para(x.body)}</div><ul>${x.options.map((o, i) => html`<li class="${i === x.answer ? 'right' : i === x.choice ? 'wrong' : ''}">${o}${i === x.answer ? html` <b>Correct answer</b>` : ''}${i === x.choice ? html` <b>Your answer</b>` : ''}</li>`)}</ul>${x.choice === null ? html`<p class="dim">Not answered</p>` : ''}${x.explanation ? html`<div class="reply">${para(x.explanation)}</div>` : ''}</li>`)}</ol>`;
