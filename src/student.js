import { q, one } from './db.js';
import { need, say, refuse, tooMany } from './auth.js';
import { html, json, page, when, day, num, plural, para, icon, item, head, empty, back } from './html.js';
import { cover, bar, ring, pct } from './art.js';
import { youtube, protectedVideo } from './video.js';
import { OPEN, start, finish, sweep, saveAnswer, answersOpen, review } from './exam.js';

const IN = `EXISTS (SELECT 1 FROM enrolments e WHERE e.course_id=c.id AND e.user_id=$1 AND e.expires_on >= (now() AT TIME ZONE 'Asia/Kolkata')::date)`;
const id = (v) => /^\d{1,9}$/.test(v) ? Number(v) : 0;
const gone = (res) => refuse(res, '/', 'That page is not available. It may have been removed, or you may need to join the course.');
const mark = (u) => html`<div class="mark" aria-hidden="true">${Array.from({ length: 60 }, () => html`<span>${u.name} ${u.phone}</span>`)}</div>`;
const LOCK = html`<span class="tag lock">${icon('lock')}Course students only</span>`;
const pdf = (fileId, u) => html`<div class="doc"><div class="pdf" data-file="${fileId}"><p>Loading the document…</p></div>${mark(u)}</div>`;

export default function routes(app) {
  const S = need('student');

  const DONE = `(SELECT count(*)::int FROM views v JOIN classes k ON k.id=v.class_id JOIN subjects s ON s.id=k.subject_id WHERE s.course_id=c.id AND k.published AND v.done AND v.user_id=$1)`;
  const courseCard = (c) => html`<li><a class="course" href="/course/${c.id}">${cover(c.id)}<div><h3>${c.name}</h3><p>${c.about}</p>${c.mine ? html`<div class="prog">${bar(c.done, c.classes)}<span>${c.classes ? `${c.done} of ${plural(c.classes, 'class', 'classes')} done` : 'Classes coming soon'}</span></div><p class="meta">${icon('calendar')}Yours until ${day(c.until)}</p>` : html`<p class="meta">${icon('play')}${c.classes ? `${plural(c.classes, 'class', 'classes')}, free videos open` : 'Classes coming soon'}</p>`}</div></a></li>`;
  // A picture for a class: the video's own picture, or a pattern with an icon for notes.
  const thumb = (k) => html`<span class="thumb">${k.source === 'youtube' ? html`<img src="https://i.ytimg.com/vi/${k.video_ref}/mqdefault.jpg" alt="" loading="lazy" width="320" height="180">` : cover(k.id, 4, 3)}<span class="chip">${icon(k.done ? 'check' : k.source === 'none' ? 'papers' : 'play')}</span></span>`;
  const kind = (k) => k.source !== 'none' ? (k.has_notes ? 'Video and notes' : 'Video') : 'Notes';

  app.get('/', S, async (req, res) => {
    await sweep('user_id', req.user.id);
    const me = [req.user.id];
    const [list, live, last, open, score] = await Promise.all([
      q(`SELECT c.*,${IN} mine,(SELECT expires_on::text FROM enrolments e WHERE e.course_id=c.id AND e.user_id=$1) until,${DONE} done,
        (SELECT count(*)::int FROM classes k JOIN subjects s ON s.id=k.subject_id WHERE s.course_id=c.id AND k.published) classes FROM courses c WHERE c.published ORDER BY mine DESC,c.name`, me),
      one(`SELECT a.id,t.title FROM attempts a JOIN tests t ON t.id=a.test_id WHERE a.user_id=$1 AND a.submitted_at IS NULL AND a.ends_at>now()`, me),
      // The class to open next: the first one not done in the course used last.
      one(`SELECT k.id,k.title,s.name subject,c.name course,EXISTS (SELECT 1 FROM views v WHERE v.class_id=k.id AND v.user_id=$1) seen FROM classes k JOIN subjects s ON s.id=k.subject_id JOIN courses c ON c.id=s.course_id
        LEFT JOIN LATERAL (SELECT max(v.at) at FROM views v JOIN classes k2 ON k2.id=v.class_id JOIN subjects s2 ON s2.id=k2.subject_id WHERE s2.course_id=c.id AND v.user_id=$1) l ON true
        WHERE k.published AND c.published AND ${IN} AND NOT EXISTS (SELECT 1 FROM views v WHERE v.class_id=k.id AND v.user_id=$1 AND v.done) ORDER BY l.at DESC NULLS LAST,s.name,s.id,k.position,k.id LIMIT 1`, me),
      q(`${testSql} AND (t.free OR ${IN}) AND ${OPEN} AND NOT EXISTS (SELECT 1 FROM attempts a WHERE a.test_id=t.id AND a.user_id=$1) ORDER BY t.closes_at NULLS LAST,t.id DESC LIMIT 3`, me),
      one(`SELECT count(*)::int n,avg(GREATEST(a.score,0)/NULLIF((a.correct+a.wrong+a.blank)*t.marks,0))*100 avg FROM attempts a JOIN tests t ON t.id=a.test_id WHERE a.user_id=$1 AND a.submitted_at IS NOT NULL`, me)]);
    const mine = list.filter((c) => c.mine), rest = list.filter((c) => !c.mine), done = list.reduce((n, c) => n + c.done, 0), all = mine.reduce((n, c) => n + c.classes, 0);
    const next = live ? ['Test in progress', live.title, 'Your timer is still running.', `/exam/${live.id}`, 'Go back to the test'] : last ? [last.seen ? 'Continue learning' : 'Next class', last.title, `${last.subject}, ${last.course}`, `/class/${last.id}`, last.seen ? 'Continue' : 'Start class']
      : open[0] ? ['Try a test', open[0].title, open[0].course, '/tests', 'See tests'] : null;
    res.send(page(req, { title: 'Learn', body: html`<section class="hero"><img src="/mark-white.svg?v=3" alt=""><h1>Hello, ${req.user.name.split(' ')[0]}</h1>${next ? html`<div class="next"><p>${next[0]}</p><h2>${next[1]}</h2><p>${next[2]}</p><a class="btn gold" href="${next[3]}">${next[4]}${icon('next')}</a></div>` : html`<p>${mine.length ? 'You have finished every class. Practise with the tests and papers.' : 'Watch the free classes, or contact SocioMatrix to join a course.'}</p>`}</section>
      ${mine.length ? html`<ul class="stats"><li>${icon('classes')}<b>${done}<small> of ${all}</small></b><span>Classes done</span></li><li>${icon('tests')}<b>${score.n}</b><span>Tests taken</span></li><li>${icon('target')}<b>${score.n && score.avg !== null ? `${Math.round(score.avg)}%` : 'None yet'}</b><span>Average score</span></li></ul>` : ''}
      ${mine.length ? html`<h2>Your courses</h2><ul class="courses">${mine.map(courseCard)}</ul>` : ''}
      ${open.length ? html`<div class="sub"><h2>Tests open for you</h2><a href="/tests">All tests</a></div><ul class="rows">${open.map((t) => html`<li>${item(`/tests#t${t.id}`, 'tests', t.title, `${plural(t.n, 'question')}, ${plural(t.minutes, 'minute')}`)}<span>${t.closes_at ? `Closes ${when(t.closes_at)}` : 'Open any time'}</span></li>`)}</ul>` : ''}
      ${rest.length ? html`<h2>${mine.length ? 'More courses' : 'Courses'}</h2><ul class="courses">${rest.map(courseCard)}</ul>` : ''}
      ${list.length ? '' : empty('classes', 'No courses yet', 'Courses will appear here once SocioMatrix publishes them.')}` }));
  });

  const classList = (course, user) => q(`SELECT s.id sid,s.name subject,k.id,k.title,k.source,k.video_ref,k.free_notes,(k.notes<>'' OR k.file_id IS NOT NULL) has_notes,COALESCE(v.done,false) done FROM subjects s JOIN classes k ON k.subject_id=s.id AND k.published LEFT JOIN views v ON v.class_id=k.id AND v.user_id=$2 WHERE s.course_id=$1 ORDER BY s.name,s.id,k.position,k.id`, [course, user]);
  app.get('/course/:id', S, async (req, res) => {
    const c = await one(`SELECT c.*,${IN} mine FROM courses c WHERE c.id=$2 AND c.published`, [req.user.id, id(req.params.id)]);
    if (!c) return gone(res);
    const rows = await classList(c.id, req.user.id), done = rows.filter((k) => k.done).length;
    const subjects = [...new Map(rows.map((r) => [r.sid, r.subject]))], next = rows.find((k) => !k.done);
    res.send(page(req, { title: c.name, body: html`${back('/', 'All courses')}<section class="hero slim">${cover(c.id, 8, 3)}<div><h1>${c.name}</h1><p>${c.about}</p>${c.mine && rows.length ? html`<div class="prog">${bar(done, rows.length)}<span>${done} of ${plural(rows.length, 'class', 'classes')} done</span></div>` : ''}${c.mine && next ? html`<a class="btn gold" href="/class/${next.id}">${done ? 'Continue' : 'Start the course'}${icon('next')}</a>` : ''}</div></section>
      ${c.mine ? '' : html`<p class="flash note">${icon('info')}Free videos are open to you. Notes, tests and past papers are for students who have joined this course.</p>`}
      ${subjects.map(([sid, name]) => { const ks = rows.filter((r) => r.sid === sid); return html`<section><div class="sub"><h2>${name}</h2><span>${plural(ks.length, 'class', 'classes')}</span></div><ul class="vids">${ks.map((k) => html`<li class="${k.done ? 'done' : ''}"><a href="/class/${k.id}">${thumb(k)}<span><b>${k.title}</b><small>${!c.mine && k.source !== 'youtube' && !k.free_notes ? LOCK : html`${kind(k)}${k.done ? ', done' : ''}`}</small></span></a></li>`)}</ul></section>`; })}
      ${rows.length ? '' : empty('classes', 'No classes yet', 'Classes will appear here once they are published.')}` }));
  });

  app.get('/class/:id', S, async (req, res) => {
    const k = await one(`SELECT k.*,s.name subject,c.id course_id,c.name course,${IN} mine,u.name teacher FROM classes k JOIN subjects s ON s.id=k.subject_id JOIN courses c ON c.id=s.course_id LEFT JOIN users u ON u.id=k.created_by WHERE k.id=$2 AND k.published AND c.published`, [req.user.id, id(req.params.id)]);
    if (!k) return gone(res);
    const notes = k.mine || k.free_notes;
    // YouTube videos are never charged for: any logged-in student can watch them.
    const video = k.source === 'youtube' ? youtube(k.video_ref, k.title) : k.source === 'protected' ? (k.mine ? await protectedVideo(k.video_ref, k.title, req.user) : html`<div class="closed">${cover(k.id)}<p>${icon('lock')}This video is for students of ${k.course}. Contact SocioMatrix to join.</p></div>`) : '';
    const v = await one('INSERT INTO views (user_id,class_id) VALUES ($1,$2) ON CONFLICT (user_id,class_id) DO UPDATE SET at=now() RETURNING done', [req.user.id, k.id]);
    const [asked, rows] = [await q('SELECT * FROM doubts WHERE class_id=$1 AND user_id=$2 ORDER BY id DESC', [k.id, req.user.id]), await classList(k.course_id, req.user.id)];
    const at = rows.findIndex((r) => r.id === k.id), after = rows[at + 1];
    res.send(page(req, { title: k.title, scripts: k.file_id && notes ? ['/viewer.js'] : [], body: html`${back(`/course/${k.course_id}`, k.course)}<div class="watch"><div>${video}<div class="head"><div><h1>${k.title}</h1><p>${k.subject}${k.teacher ? `, with ${k.teacher}` : ''}</p></div>
        <div class="acts"><form method="post" action="/class/${k.id}/done"><button class="btn quiet ${v.done ? 'is-done' : ''}">${icon(v.done ? 'done' : 'check')}${v.done ? 'Done' : 'Mark as done'}</button></form>${after ? html`<a class="btn" href="/class/${after.id}">Next class${icon('next')}</a>` : ''}</div></div>
      ${k.notes || k.file_id ? html`<section><h2>Class notes</h2>${notes ? html`${k.notes ? html`<div class="doc text"><div class="prose">${para(k.notes)}</div>${mark(req.user)}</div>` : ''}${k.file_id ? pdf(k.file_id, req.user) : ''}` : html`<p class="flash note">${icon('lock')}Notes are for course students. Contact SocioMatrix to join ${k.course}.</p>`}</section>` : ''}
      <section><h2>Ask a doubt</h2>${k.mine ? html`<form method="post" action="/class/${k.id}/doubt" class="ask"><label><span class="hide">Your question about this class</span><textarea name="body" rows="3" required maxlength="1500" placeholder="What is not clear in this class?"></textarea></label><button class="btn">Send question</button></form>` : html`<p>${LOCK}</p>`}
      ${asked.length ? html`<ul class="talk">${asked.map(talk)}</ul>` : ''}</section></div>
      <aside><h2>In this course</h2><ol class="playlist">${rows.map((r, i) => html`${i === 0 || rows[i - 1].sid !== r.sid ? html`<li class="part">${r.subject}</li>` : ''}<li class="${r.done ? 'done' : ''}"><a href="/class/${r.id}"${r.id === k.id ? html` aria-current="page"` : ''}>${thumb(r)}<span><b>${r.title}</b><small>${kind(r)}${r.done ? ', done' : ''}</small></span></a></li>`)}</ol></aside></div>` }));
  });
  app.post('/class/:id/done', S, async (req, res) => {
    const k = await one('SELECT k.id FROM classes k JOIN subjects s ON s.id=k.subject_id JOIN courses c ON c.id=s.course_id WHERE k.id=$1 AND k.published AND c.published', [id(req.params.id)]);
    if (!k) return gone(res);
    await q('INSERT INTO views (user_id,class_id,done) VALUES ($1,$2,true) ON CONFLICT (user_id,class_id) DO UPDATE SET done=NOT views.done,at=now()', [req.user.id, k.id]);
    res.redirect(303, `/class/${k.id}`);
  });
  const talk = (d) => html`<li>${d.title ? html`<p class="about"><a href="/class/${d.class_id}">${icon('classes')}${d.title}</a>${d.reply ? html`<span class="tag on">Answered</span>` : html`<span class="tag warn">Waiting</span>`}</p>` : ''}<p class="mine">${d.body}</p>${d.reply ? html`<div class="reply">${para(d.reply)}</div>` : d.title ? '' : html`<p class="dim">Waiting for a reply</p>`}</li>`;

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
    res.send(page(req, { title: 'Doubts', body: html`${head('Your doubts', 'Questions you asked in class, with the replies.')}${list.length ? html`<ul class="talk">${list.map(talk)}</ul>` : empty('doubts', 'No doubts yet', 'Open a class and ask your question under the notes. Replies will appear here.', html`<a class="btn" href="/">Go to classes</a>`)}` }));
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
    res.send(page(req, { title: 'Previous year papers', body: html`${head('Previous year papers', 'Read the paper, or practise it as a timed test.')}${groups.map((g) => html`<section><h2>${g}</h2><ul class="papers">${list.filter((p) => `${p.course}: ${p.subject}` === g).map((p) => html`<li><b class="year">${p.year}</b><div><h3>${p.title}, ${p.year}</h3>${p.ok ? html`<div class="acts">${p.file_id ? html`<a class="btn quiet" href="/paper/${p.id}">${icon('papers')}Read paper</a>` : ''}${p.test_id ? html`<a class="btn" href="/tests#t${p.test_id}">${icon('clock')}Practise as a test</a>` : ''}</div>` : LOCK}</div></li>`)}</ul></section>`)}${list.length ? '' : empty('papers', 'No papers yet', 'Papers will appear here, by subject and year, once they are added.')}` }));
  });
  app.get('/paper/:id', S, async (req, res) => {
    const p = await one(`SELECT p.* FROM papers p JOIN subjects s ON s.id=p.subject_id JOIN courses c ON c.id=s.course_id WHERE p.id=$2 AND p.published AND c.published AND p.file_id IS NOT NULL AND (p.free OR ${IN})`, [req.user.id, id(req.params.id)]);
    if (!p) return gone(res);
    res.send(page(req, { title: p.title, scripts: ['/viewer.js'], body: html`${back('/papers', 'All papers')}<h1>${p.title}, ${p.year}</h1>${pdf(p.file_id, req.user)}` }));
  });

  const testSql = `SELECT t.*,c.name course,(t.free OR ${IN}) ok,${OPEN} open,(t.closes_at<=now()) IS TRUE closed,(SELECT count(*)::int FROM test_questions WHERE test_id=t.id) n FROM tests t JOIN courses c ON c.id=t.course_id WHERE t.published AND c.published`;
  app.get('/tests', S, async (req, res) => {
    await sweep('user_id', req.user.id);
    const list = await q(`${testSql} ORDER BY t.closes_at NULLS LAST,t.id DESC`, [req.user.id]);
    const mine = await q('SELECT DISTINCT ON (test_id) test_id,id,submitted_at FROM attempts WHERE user_id=$1 ORDER BY test_id,id DESC', [req.user.id]);
    const last = new Map(mine.map((a) => [a.test_id, a]));
    const card = (t) => {
      const a = last.get(t.id), can = t.open && (!a || t.retakes);
      const [tone, word] = !t.ok ? ['lock', 'Course students only'] : a && !a.submitted_at ? ['warn', 'In progress'] : a ? ['on', 'Taken'] : t.closed ? ['', 'Closed'] : t.open ? ['open', 'Open now'] : ['', `Opens ${when(t.opens_at)}`];
      const act = !t.ok ? '' : a && !a.submitted_at ? html`<a class="btn" href="/exam/${a.id}">Continue test${icon('next')}</a>`
        : html`${can ? html`<form method="post" action="/tests/${t.id}/start"><button class="btn ${a ? 'quiet' : ''}" data-ok="Start test" data-confirm="The timer starts now and does not stop: ${t.minutes} minutes for ${plural(t.n, 'question')}.">${a ? 'Try again' : 'Start test'}</button></form>` : ''}${a ? html`<a class="btn ${can ? 'quiet' : ''}" href="/results/${a.id}">See result</a>` : ''}`;
      return html`<li id="t${t.id}" class="test"><p class="about"><span>${t.course}</span><span class="tag ${tone}">${tone === 'lock' ? icon('lock') : ''}${word}</span></p><h3>${t.title}</h3>
        <ul class="facts"><li>${icon('list')}${plural(t.n, 'question')}</li><li>${icon('clock')}${plural(t.minutes, 'minute')}</li><li>${icon('done')}${num(t.marks)} for a right answer</li><li>${icon('wrong')}${t.negative ? `${num(t.negative)} off for a wrong one` : 'No negative marking'}</li></ul>
        ${t.closes_at && !t.closed ? html`<p class="dim">Closes ${when(t.closes_at)}</p>` : ''}<div class="acts">${act}</div></li>`;
    };
    const taken = (t) => last.get(t.id)?.submitted_at, now = list.filter((t) => t.ok && !t.closed && !taken(t)), did = list.filter((t) => t.ok && taken(t)), rest = list.filter((t) => !now.includes(t) && !did.includes(t));
    const part = (name, l) => l.length ? html`<h2>${name}</h2><ul class="tests">${l.map(card)}</ul>` : '';
    res.send(page(req, { title: 'Tests', body: html`${head('Tests', 'Your answers save as you go, even if the internet drops.')}${now.length ? html`<ul class="tests">${now.map(card)}</ul>` : empty('tests', 'No new tests now', 'Tests open for you will appear here.')}${part('Tests you have taken', did)}${part('Other tests', rest)}` }));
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
    res.send(page(req, { title: a.title, plain: true, scripts: ['/exam.js'], body: html`<div class="exam">${mark(req.user)}<div class="exam-top"><b>${a.title}</b><span id="clock">${icon('clock')}<span id="time" role="timer"></span></span><button class="btn gold" id="submit">Submit test</button><span class="bar"><i id="bar"></i></span></div>
      <p id="state" role="status" class="dim"></p><div class="exam-body"><section id="q" aria-live="polite"></section><aside><h2>Questions</h2><div id="grid"></div><p class="key"><span class="on"></span>Answered<span></span>Not answered</p></aside></div>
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
    const p = (a) => pct(a.score, a.n * a.marks), recent = list.slice(0, 8).reverse();
    res.send(page(req, { title: 'Results', body: html`${head('Your results')}${list.length ? html`<div class="split">${recent.length > 1 ? html`<section class="panel"><h2>Your last ${recent.length} tests</h2><ol class="cols">${recent.map((a) => html`<li><a href="/results/${a.id}" title="${a.title}"><b>${p(a)}%</b><i style="height:${Math.max(2, p(a))}%"></i></a></li>`)}</ol><p class="dim">Oldest to newest.</p></section>` : ''}
      ${topics.length ? html`<section class="panel"><h2>Topics to revise first</h2><ul class="bars">${topics.map((t) => html`<li><b>${t.topic}</b><span>${t.ok} of ${t.n} right</span>${bar(t.ok, t.n)}</li>`)}</ul></section>` : ''}</div>
      <h2>Tests taken</h2><ul class="rows">${list.map((a) => html`<li>${item(`/results/${a.id}`, html`<span class="pic pct">${p(a)}%</span>`, a.title, when(a.submitted_at))}<span>${num(a.score)} of ${num(a.n * a.marks)} marks</span></li>`)}</ul>` : empty('results', 'No results yet', 'Take a test and your score will appear here.', html`<a class="btn" href="/tests">See tests</a>`)}` }));
  });
  app.get('/results/:id', S, async (req, res) => {
    const a = await one(`SELECT a.*,t.title,t.marks,t.answers_after_close,t.closes_at FROM attempts a JOIN tests t ON t.id=a.test_id WHERE a.id=$1 AND a.user_id=$2 AND a.submitted_at IS NOT NULL`, [id(req.params.id), req.user.id]);
    if (!a) return gone(res);
    const show = answersOpen(a);
    const total = (a.correct + a.wrong + a.blank) * a.marks;
    res.send(page(req, { title: 'Result', body: html`${back('/results', 'All results')}<section class="panel result"><div class="dial">${ring(a.score, total)}<p><b>${num(a.score)}</b>of ${num(total)}</p></div><div><h1>${a.title}</h1><p class="dim">Submitted ${when(a.submitted_at)}</p><ul class="tally"><li class="ok">${icon('done')}<b>${a.correct}</b>right</li><li class="no">${icon('wrong')}<b>${a.wrong}</b>wrong</li><li>${icon('info')}<b>${a.blank}</b>not answered</li></ul></div></section>
      ${show ? html`<section class="doc text"><h2>Answers</h2>${reviewList(await review(a.id))}${mark(req.user)}</section>` : html`<p class="flash">Answers will be shown after the test closes on ${when(a.closes_at)}.</p>`}` }));
  });
}
export const reviewList = (qs) => html`<ol class="review">${qs.map((x) => html`<li><div class="qtext">${para(x.body)}</div><ul>${x.options.map((o, i) => html`<li class="${i === x.answer ? 'right' : i === x.choice ? 'wrong' : ''}"><span class="k">${'ABCDE'[i]}</span><span>${o}</span>${i === x.answer ? html` <b>Correct answer</b>` : ''}${i === x.choice ? html` <b>Your answer</b>` : ''}</li>`)}</ul>${x.choice === null ? html`<p class="dim">Not answered</p>` : ''}${x.explanation ? html`<div class="reply">${para(x.explanation)}</div>` : ''}</li>`)}</ol>`;
