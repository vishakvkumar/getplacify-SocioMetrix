import multer from 'multer';
import { q, one, tx, inDemo, enter } from './db.js';
import { demoLink, newDemoLink, stopDemo } from './demosite.js';
import { need, say, refuse, makeCode, cleanEmail, canMail } from './auth.js';
import { hashPassword, randomText } from './crypto.js';
import { html, page, field, check, select, when, day, today, localInput, num, plural, para, icon, initials, item, head, empty } from './html.js';
import { cover } from './art.js';
import { youtubeId, protectedReady } from './video.js';
import { sweep, regrade } from './exam.js';
import { parse, build } from './csv.js';
import { addDemo, removeDemo, demoStudent } from './demo.js';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 4 * 1024 * 1024, files: 1 } });
const id = (v) => /^\d{1,9}$/.test(v) ? Number(v) : 0;
const text = (v, n) => String(v ?? '').replace(/\r\n/g, '\n').trim().slice(0, n);
const line = (v, n = 150) => text(v, n).replace(/\s+/g, ' ');
const whole = (v, lo, hi, d) => { const n = Math.round(Number(v)); return v !== '' && Number.isFinite(n) && n >= lo && n <= hi ? n : d; };
const marks = (v, d) => { const n = Number(v); return v !== '' && Number.isFinite(n) && n >= 0 && n <= 100 ? n : d; };
const ist = (v) => /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(v || '') ? new Date(`${v}:00+05:30`) : null;
const dup = (e) => e.code === '23505';
const state = (on) => on ? html`<span class="tag on">Published</span>` : html`<span class="tag">Draft</span>`;

const subjectOptions = async (all) => [...(all ? [['', 'All subjects']] : []), ...(await q('SELECT s.id,c.name course,s.name FROM subjects s JOIN courses c ON c.id=s.course_id ORDER BY c.name,s.name')).map((s) => [s.id, `${s.course}: ${s.name}`])];
const validSubject = async (v) => (await one('SELECT id FROM subjects WHERE id=$1', [id(v)]))?.id;

async function savePdf(file) {
  if (!file) return null;
  if (file.buffer.subarray(0, 5).toString('latin1') !== '%PDF-') throw Object.assign(new Error('not a pdf'), { notPdf: true });
  return (await one('INSERT INTO files (name,size,data) VALUES ($1,$2,$3) RETURNING id', [line(file.originalname), file.size, file.buffer])).id;
}

function readQuestion(b) {
  const options = ['a', 'b', 'c', 'd', 'e'].map((k) => text(b[k], 1000));
  while (options.length && !options.at(-1)) options.pop();
  const answer = 'ABCDE'.indexOf(String(b.answer || '').trim().toUpperCase().slice(0, 1));
  const body = text(b.question, 4000);
  if (!body) return { error: 'the question is empty' };
  if (options.length < 2 || options.some((o) => !o)) return { error: 'fill at least options A and B, with no gaps' };
  if (new Set(options.map((o) => o.toLowerCase())).size < options.length) return { error: 'two options are the same' };
  if (!String(b.answer || '').trim() || answer < 0 || answer >= options.length) return { error: 'the answer must be the letter of one of the options' };
  return { body, options, answer, topic: line(b.topic, 80), explanation: text(b.explanation, 4000) };
}
const sameText = (s) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();

export default function routes(app) {
  const T = need('faculty', 'admin'), A = need('admin');
  // Reading an upload can lose track of whose request it is, so the demo or real side is set again after it.
  const PDF = [T, (req, res, next) => { const d = inDemo(); upload.single('pdf')(req, res, (e) => enter(d, () => next(e))); }];

  app.get('/staff', T, async (req, res) => {
    const n = await one(`SELECT (SELECT count(*)::int FROM questions WHERE status='pending') pending,(SELECT count(*)::int FROM doubts WHERE reply IS NULL) doubts,
      (SELECT count(*)::int FROM users WHERE role='student') students,(SELECT count(*)::int FROM questions WHERE status='approved') bank,(SELECT count(*)::int FROM classes WHERE published) classes,
      (SELECT count(*)::int FROM tests t WHERE published AND (opens_at IS NULL OR opens_at<=now()) AND (closes_at IS NULL OR closes_at>now())) open,
      (SELECT count(*)::int FROM attempts WHERE submitted_at>now()-interval '7 days') week,(SELECT count(*)::int FROM users WHERE role='student' AND created_at>now()-interval '7 days') fresh`);
    const alerts = await q(`SELECT l.*,u.name FROM device_log l JOIN users u ON u.id=l.user_id WHERE l.event IN ('changed','refused') ORDER BY l.id DESC LIMIT 6`);
    const tests = await q(`SELECT t.id,t.title,c.name course,count(a.id)::int taken,avg(GREATEST(a.score,0)/NULLIF((a.correct+a.wrong+a.blank)*t.marks,0))*100 avg FROM tests t JOIN courses c ON c.id=t.course_id JOIN attempts a ON a.test_id=t.id AND a.submitted_at IS NOT NULL GROUP BY t.id,c.name ORDER BY max(a.submitted_at) DESC LIMIT 5`);
    const admin = req.user.role === 'admin', mailAlert = admin && !canMail() && !inDemo(), show = admin && !inDemo(), link = show ? await demoLink() : null, demo = show ? await demoStudent() : null, stat = (href, pic, label, value, note) => html`<li><a href="${href}">${icon(pic)}<b>${value}</b><span>${label}</span><small>${note}</small></a></li>`;
    res.send(page(req, { title: 'Overview', body: html`<section class="hero"><img src="/mark-white.svg?v=3" alt=""><h1>Hello, ${req.user.name.split(' ')[0]}</h1><p>${n.doubts || n.pending || mailAlert ? 'A few things are waiting for you below.' : 'Nothing is waiting for you.'}</p><div class="acts"><a class="btn gold" href="/staff/classes/new">${icon('plus')}Add a class</a><a class="btn ghost" href="/staff/tests/new">${icon('tests')}Create a test</a><a class="btn ghost" href="/staff/questions/import">${icon('upload')}Upload questions</a></div></section>
      <ul class="stats four">${stat('/staff/students', 'students', 'Students', n.students, `${n.fresh} joined this week`)}${stat('/staff/courses', 'classes', 'Classes shown', n.classes, 'In all courses')}${stat('/staff/tests', 'tests', 'Tests open now', n.open, `${n.week} taken this week`)}${stat('/staff/questions', 'questions', 'Questions ready', n.bank, 'Checked and approved')}</ul>
      ${n.doubts || n.pending || mailAlert ? html`<h2>Needs your attention</h2><ul class="rows">${n.doubts ? html`<li>${item('/staff/doubts', 'doubts', `${plural(n.doubts, 'doubt')} waiting for a reply`, 'Students see your reply in the class')}<a class="btn quiet" href="/staff/doubts">Reply</a></li>` : ''}${n.pending ? html`<li>${item('/staff/questions?status=pending', 'list', `${plural(n.pending, 'question')} waiting for a check`, 'Tests use approved questions only')}<a class="btn quiet" href="/staff/questions?status=pending">Check</a></li>` : ''}${mailAlert ? html`<li>${item('/staff/students', 'mail', 'Email is not connected', 'Set a temporary password on each student’s page until it is')}<a class="btn quiet" href="/staff/students">Students</a></li>` : ''}</ul>` : ''}
      <div class="split"><section><h2>Latest results</h2>${tests.length ? html`<ul class="rows">${tests.map((t) => html`<li>${item(`/staff/tests/${t.id}/results`, 'results', t.title, `${t.course}, taken ${plural(t.taken, 'time')}`)}<span>${Math.round(t.avg || 0)}% average</span></li>`)}</ul>` : empty('results', 'No results yet', 'Results appear here after students take a test.')}</section>
      <section><h2>Device changes</h2>${alerts.length ? html`<ul class="rows">${alerts.map((a) => html`<li>${item(`/staff/students/${a.user_id}`, 'device', a.name, a.event === 'refused' ? `Refused a new device: ${a.detail}` : `Changed ${a.detail}`)}<span>${when(a.at)}</span></li>`)}</ul>` : empty('device', 'No device changes', 'Frequent changes can mean a shared account.')}</section></div>
      ${show ? html`<section class="panel tryit"><div><h2>Demo for meetings</h2><p>${link ? `The demo link works until ${when(link.until)}. A new link replaces it and starts the demo fresh.` : 'A separate demo with made-up students, classes and results. Real data is never shown.'}</p></div><div class="acts"><form method="post" action="/staff/demo-link"><button class="btn">${link ? 'Make a new demo link' : 'Make a demo link'}</button></form>${link ? html`<form method="post" action="/staff/demo-link/stop"><button class="btn quiet" data-ok="Stop the demo" data-confirm="Stop the demo? The link will no longer open.">Stop the demo</button></form>` : ''}</div></section>` : ''}
      ${show ? html`<section class="panel tryit"><div><h2>Try it as a student</h2><p>${demo ? 'The demo student is ready. Remove it before real students join.' : 'Adds a demo student with sample classes, notes and tests.'}</p></div><div class="acts">${demo ? html`<form method="post" action="/staff/students/${demo.id}/${canMail() ? 'code' : 'password'}"><button class="btn">${canMail() ? 'Get a login code' : 'Get a password'}</button></form><form method="post" action="/staff/demo/remove"><button class="btn quiet" data-ok="Remove demo" data-confirm="Remove the demo student, course, test and results?">Remove demo</button></form>` : html`<form method="post" action="/staff/demo"><button class="btn quiet">Add a demo student</button></form>`}</div></section>` : ''}` }));
  });

  const real = (req, res, next) => inDemo() ? refuse(res, '/staff', 'This is not available in the demo.') : next();
  app.post('/staff/demo-link', A, real, async (req, res) => {
    const link = await newDemoLink();
    res.send(page(req, { title: 'Demo link', body: html`<p class="back"><a href="/staff">${icon('back')}Overview</a></p>${head('Your demo is ready', 'Share this link with the people in the meeting. It works for 3 days, and it is shown only once.')}<section class="panel"><p class="copy"><input value="${link}" readonly aria-label="Demo link"><button class="btn" type="button" data-copy>Copy link</button></p><p class="dim">Anyone with the link can use the demo as staff or as a student. They cannot reach the real app.</p><a class="btn quiet" href="${link}" target="_blank" rel="noopener">Open the demo</a></section>` }));
  });
  app.post('/staff/demo-link/stop', A, real, async (req, res) => { await stopDemo(); say(res, '/staff', 'The demo is stopped.'); });
  app.post('/staff/demo', A, real, async (req, res) => { await addDemo(req.user.id); say(res, '/staff', 'Demo student added. Get a password, then log in on your phone or in a private window.'); });
  app.post('/staff/demo/remove', A, real, async (req, res) => { await removeDemo(); say(res, '/staff', 'Demo removed.'); });

  // Courses, subjects and classes
  app.get('/staff/courses', T, async (req, res) => {
    const list = await q('SELECT c.*,(SELECT count(*)::int FROM classes k JOIN subjects s ON s.id=k.subject_id WHERE s.course_id=c.id) n FROM courses c ORDER BY name');
    res.send(page(req, { title: 'Classes', body: html`${head('Courses and classes', 'Open a course to add subjects, videos and notes.')}<ul class="courses">${list.map((c) => html`<li><a class="course" href="/staff/courses/${c.id}">${cover(c.id)}<div><h3>${c.name}</h3><p>${c.about}</p><p class="meta">${icon('classes')}${plural(c.n, 'class', 'classes')} ${state(c.published)}</p></div></a></li>`)}</ul>
      <details class="panel"><summary>${icon('plus')}Add a course</summary><form method="post" action="/staff/courses">${field('Course name', html`<input name="name" required maxlength="150">`)}<button class="btn">Add course</button></form></details>` }));
  });
  app.post('/staff/courses', T, async (req, res) => {
    const name = line(req.body.name);
    if (!name) return refuse(res, '/staff/courses', 'Enter a course name.');
    const c = await one('INSERT INTO courses (name) VALUES ($1) RETURNING id', [name]);
    say(res, `/staff/courses/${c.id}`, 'Course added. Add a subject, then your first class.');
  });
  app.get('/staff/courses/:id', T, async (req, res) => {
    const c = await one('SELECT * FROM courses WHERE id=$1', [id(req.params.id)]);
    if (!c) return refuse(res, '/staff/courses', 'That course does not exist.');
    const subs = await q('SELECT * FROM subjects WHERE course_id=$1 ORDER BY name', [c.id]);
    const ks = await q('SELECT k.* FROM classes k JOIN subjects s ON s.id=k.subject_id WHERE s.course_id=$1 ORDER BY k.position,k.id', [c.id]);
    const src = { none: 'Notes only', youtube: 'YouTube, free', protected: 'Protected video, paid' };
    res.send(page(req, { title: c.name, body: html`<p class="back"><a href="/staff/courses">${icon('back')}All courses</a></p><h1>${c.name}</h1>
      ${subs.map((s) => { const own = ks.filter((k) => k.subject_id === s.id); return html`<section><div class="sub"><h2>${s.name}</h2><a class="btn quiet" href="/staff/classes/new?subject=${s.id}">${icon('plus')}Add a class</a></div>${own.length ? html`<ul class="rows">${own.map((k) => html`<li>${item(`/staff/classes/${k.id}`, k.source === 'none' ? 'papers' : 'play', k.title, src[k.source])}<span>${state(k.published)}</span></li>`)}</ul>` : html`<p class="dim">No classes in this subject yet.</p>`}</section>`; })}
      <h2>Add a subject</h2><form method="post" action="/staff/courses/${c.id}/subjects" class="inline"><input name="name" aria-label="Subject name" required maxlength="150"><button class="btn quiet">Add subject</button></form>
      <h2>Course details</h2><form method="post" action="/staff/courses/${c.id}" class="narrow">${field('Name', html`<input name="name" value="${c.name}" required maxlength="150">`)}${field('Short description', html`<textarea name="about" rows="2" maxlength="300">${c.about}</textarea>`)}${check('published', 'Show this course to students', c.published)}<button class="btn">Save course</button></form>` }));
  });
  app.post('/staff/courses/:id', T, async (req, res) => {
    const name = line(req.body.name), back = `/staff/courses/${id(req.params.id)}`;
    if (!name) return refuse(res, back, 'Enter a course name.');
    await q('UPDATE courses SET name=$2,about=$3,published=$4 WHERE id=$1', [id(req.params.id), name, text(req.body.about, 300), !!req.body.published]);
    say(res, back, 'Course saved.');
  });
  app.post('/staff/courses/:id/subjects', T, async (req, res) => {
    const name = line(req.body.name), back = `/staff/courses/${id(req.params.id)}`;
    if (!name) return refuse(res, back, 'Enter a subject name.');
    await q('INSERT INTO subjects (course_id,name) SELECT id,$2 FROM courses WHERE id=$1', [id(req.params.id), name]);
    say(res, back, 'Subject added.');
  });

  const classForm = async (k) => html`<form method="post" action="/staff/classes/${k.id || 'new'}" enctype="multipart/form-data" class="narrow">
    ${field('Class title', html`<input name="title" value="${k.title}" required maxlength="150">`)}${field('Subject', select('subject', await subjectOptions(), k.subject_id))}
    ${field('Video', select('source', [['none', 'No video'], ['youtube', 'YouTube, free for every student'], ['protected', 'Protected video, for course students only']], k.source || 'none'))}
    ${field('YouTube link or protected video ID', html`<input name="video" value="${k.source === 'youtube' ? `https://youtu.be/${k.video_ref}` : k.video_ref}" maxlength="300">`, `YouTube does not allow charging for videos in its player, so these stay free after login. ${protectedReady() ? '' : 'Protected video is not connected yet.'}`)}
    ${field('Class notes', html`<textarea name="notes" rows="10" maxlength="50000">${k.notes}</textarea>`, 'Leave an empty line between paragraphs.')}
    ${field(k.file ? 'Replace the notes PDF' : 'Notes PDF', html`<input type="file" name="pdf" accept="application/pdf">`, k.file ? `Now: ${k.file}` : 'Up to 4 MB.')}${k.file ? check('drop', 'Remove the PDF', false) : ''}
    ${field('Order in the subject', html`<input type="number" name="position" value="${k.position ?? 0}" min="0" max="9999">`)}
    ${check('free_notes', 'Notes are free for every student', k.free_notes)}${check('published', 'Show this class to students', k.published)}<button class="btn">Save class</button></form>`;
  app.get('/staff/classes/new', T, async (req, res) => res.send(page(req, { title: 'New class', body: html`<h1>New class</h1>${await classForm({ subject_id: id(req.query.subject), title: '', video_ref: '', notes: '' })}` })));
  app.get('/staff/classes/:id', T, async (req, res) => {
    const k = await one('SELECT k.*,f.name file,s.course_id FROM classes k JOIN subjects s ON s.id=k.subject_id LEFT JOIN files f ON f.id=k.file_id WHERE k.id=$1', [id(req.params.id)]);
    if (!k) return refuse(res, '/staff/courses', 'That class does not exist.');
    res.send(page(req, { title: k.title, scripts: ['/ui.js'], body: html`<p class="back"><a href="/staff/courses/${k.course_id}">${icon('back')}Back to the course</a></p><h1>${k.title}</h1>${await classForm(k)}<form method="post" action="/staff/classes/${k.id}/delete"><button class="link bad" data-confirm="Delete this class with its notes and doubts? This cannot be undone.">Delete class</button></form>` }));
  });
  app.post('/staff/classes/:id', ...PDF, async (req, res) => {
    const b = req.body, isNew = req.params.id === 'new', kid = id(req.params.id), back = isNew ? `/staff/classes/new?subject=${id(b.subject)}` : `/staff/classes/${kid}`;
    const subject = await validSubject(b.subject), title = line(b.title);
    if (!title || !subject) return refuse(res, back, 'Enter a title and choose a subject.');
    const source = ['youtube', 'protected'].includes(b.source) ? b.source : 'none';
    const ref = source === 'youtube' ? youtubeId(b.video) : source === 'protected' ? (/^[\w-]{8,64}$/.test(String(b.video).trim()) ? b.video.trim() : '') : '';
    if (source !== 'none' && !ref) return refuse(res, back, source === 'youtube' ? 'That is not a YouTube video link. Copy it from the Share button on the video.' : 'Enter the video ID from the protected video service.');
    let file = null;
    try { file = await savePdf(req.file); } catch (e) { if (e.notPdf) return refuse(res, back, 'The notes file must be a PDF.'); throw e; }
    const vals = [subject, title, source, ref, text(b.notes, 50000), !!b.free_notes, !!b.published, whole(b.position, 0, 9999, 0)];
    let k;
    if (isNew) k = await one('INSERT INTO classes (subject_id,title,source,video_ref,notes,free_notes,published,position,file_id,created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id', [...vals, file, req.user.id]);
    else {
      const old = await one('SELECT file_id FROM classes WHERE id=$1', [kid]);
      if (!old) return refuse(res, '/staff/courses', 'That class does not exist.');
      const keep = file || (b.drop ? null : old.file_id);
      k = await one('UPDATE classes SET subject_id=$1,title=$2,source=$3,video_ref=$4,notes=$5,free_notes=$6,published=$7,position=$8,file_id=$9 WHERE id=$10 RETURNING id', [...vals, keep, kid]);
      if (old.file_id && old.file_id !== keep) await q('DELETE FROM files WHERE id=$1', [old.file_id]);
    }
    say(res, `/staff/classes/${k.id}`, b.published ? 'Class saved and shown to students.' : 'Class saved as a draft.');
  });
  app.post('/staff/classes/:id/delete', T, async (req, res) => {
    const k = await one('DELETE FROM classes WHERE id=$1 RETURNING file_id', [id(req.params.id)]);
    if (k?.file_id) await q('DELETE FROM files WHERE id=$1', [k.file_id]);
    say(res, '/staff/courses', 'Class deleted.');
  });

  // Question bank
  const paperOptions = async () => [['', 'None'], ...(await q('SELECT p.id,p.title,p.year,s.name FROM papers p JOIN subjects s ON s.id=p.subject_id ORDER BY p.year DESC,p.title')).map((p) => [p.id, `${p.title}, ${p.year} (${p.name})`])];
  const validPaper = async (v, subject) => (await one('SELECT id FROM papers WHERE id=$1 AND subject_id=$2', [id(v), subject]))?.id ?? null;
  app.get('/staff/questions', T, async (req, res) => {
    const st = ['pending', 'approved'].includes(req.query.status) ? req.query.status : '', sub = id(req.query.subject), find = line(req.query.find, 80), at = Math.max(0, id(req.query.page));
    const list = await q(`SELECT x.*,s.name subject,u.name author FROM questions x JOIN subjects s ON s.id=x.subject_id LEFT JOIN users u ON u.id=x.created_by WHERE ($1='' OR x.status=$1) AND ($2=0 OR x.subject_id=$2) AND ($3='' OR position(lower($3) in lower(x.body||' '||x.topic))>0) ORDER BY x.id DESC LIMIT 51 OFFSET $4`, [st, sub, find, at * 50]);
    const more = list.length > 50, qs = (p) => `/staff/questions?status=${st}&subject=${sub || ''}&find=${encodeURIComponent(find)}&page=${p}`;
    res.send(page(req, { title: 'Question bank', scripts: ['/ui.js'], body: html`${head('Question bank', 'Tests use approved questions only. Someone other than the author must check each one.', html`<a class="btn" href="/staff/questions/new">${icon('plus')}Add a question</a><a class="btn quiet" href="/staff/questions/import">${icon('upload')}Upload many</a>`)}
      <form class="inline" method="get">${select('subject', await subjectOptions(true), sub || '', 'data-go aria-label="Subject"')}${select('status', [['', 'All questions'], ['pending', 'Waiting for a check'], ['approved', 'Approved']], st, 'data-go aria-label="Status"')}<input type="search" name="find" value="${find}" placeholder="Search questions" aria-label="Search questions"><button class="btn quiet">Search</button></form>
      ${list.length ? html`<form method="post" action="/staff/questions/approve"><ul class="rows">${list.slice(0, 50).map((x) => html`<li><div class="pick">${x.status === 'pending' ? html`<input type="checkbox" name="q" value="${x.id}" aria-label="Select">` : ''}<a class="item" href="/staff/questions/${x.id}"><span><b>${x.body.slice(0, 160)}</b><small>${x.subject}${x.topic ? `, ${x.topic}` : ''}${x.author ? `, by ${x.author}` : ''}</small></span></a></div><span>${x.status === 'pending' ? html`<span class="tag warn">To check</span>` : html`<span class="tag on">Approved</span>`}</span></li>`)}</ul>${list.some((x) => x.status === 'pending') ? html`<p class="acts"><label class="check"><input type="checkbox" name="all"><span>Select all</span></label><button class="btn">Approve selected</button></p>` : ''}</form>` : empty('questions', 'No questions here', 'Add one, upload a file, or change the filters above.')}
      <p class="acts">${at ? html`<a href="${qs(at - 1)}">Newer</a>` : ''} ${more ? html`<a href="${qs(at + 1)}">Older</a>` : ''}</p>` }));
  });
  const questionForm = async (x) => html`<form method="post" action="/staff/questions/${x.id || 'new'}" class="narrow">${field('Subject', select('subject', await subjectOptions(), x.subject_id))}${field('Topic', html`<input name="topic" value="${x.topic}" maxlength="80">`, 'Used to show students which topics to revise.')}
    ${field('Question', html`<textarea name="question" rows="4" required maxlength="4000">${x.body}</textarea>`)}${['A', 'B', 'C', 'D', 'E'].map((l, i) => field(`Option ${l}${i > 1 ? ' (optional)' : ''}`, html`<input name="${l.toLowerCase()}" value="${x.options?.[i] || ''}" maxlength="1000" ${i < 2 ? 'required' : ''}>`))}
    ${field('Correct answer', select('answer', ['A', 'B', 'C', 'D', 'E'].map((l) => [l, l]), 'ABCDE'[x.answer ?? 0]))}${field('Explanation', html`<textarea name="explanation" rows="3" maxlength="4000">${x.explanation}</textarea>`, 'Shown to students after the test.')}${field('From a previous year paper', select('paper', await paperOptions(), x.paper_id))}<button class="btn">Save question</button></form>`;
  app.get('/staff/questions/new', T, async (req, res) => res.send(page(req, { title: 'New question', body: html`<h1>New question</h1>${await questionForm({ subject_id: id(req.query.subject) })}` })));
  app.get('/staff/questions/import', T, async (req, res) => res.send(page(req, { title: 'Add many questions', body: html`<h1>Upload many questions</h1><p>Use an Excel or Google Sheets file saved as <b>CSV UTF-8</b>, with these column names in the first row:</p><p><code>question, a, b, c, d, answer, topic, explanation</code></p><p>Write the answer as a letter, such as B. Questions already in the subject are skipped. <a href="/sample-questions.csv" download>Download a sample file</a></p>
    <form method="post" action="/staff/questions/import" enctype="multipart/form-data" class="narrow">${field('Subject', select('subject', await subjectOptions(), id(req.query.subject)))}${field('From a previous year paper', select('paper', await paperOptions(), id(req.query.paper)))}${field('CSV file', html`<input type="file" name="pdf" accept=".csv,text/csv" required>`)}<button class="btn">Add questions</button></form>` })));
  app.post('/staff/questions/import', ...PDF, async (req, res) => {
    const subject = await validSubject(req.body.subject);
    if (!subject || !req.file) return refuse(res, '/staff/questions/import', 'Choose a subject and a CSV file.');
    const paper = await validPaper(req.body.paper, subject);
    if (id(req.body.paper) && !paper) return refuse(res, '/staff/questions/import', 'That paper belongs to a different subject.');
    const rows = parse(req.file.buffer.toString('utf8'));
    if (!rows.length || !('question' in rows[0])) return refuse(res, '/staff/questions/import', 'The first row must have the column names shown below.');
    if (rows.length > 1000) return refuse(res, '/staff/questions/import', 'Add up to 1,000 questions at a time.');
    const have = new Set((await q('SELECT body FROM questions WHERE subject_id=$1', [subject])).map((x) => sameText(x.body)));
    const bad = [], good = [];
    let same = 0;
    rows.forEach((r, i) => {
      const x = readQuestion(r);
      if (x.error) return bad.push(`Row ${i + 2}: ${x.error}.`);
      const key = sameText(x.body);
      if (have.has(key)) { same++; return; }
      have.add(key); good.push(x);
    });
    await tx(async (run) => { for (const x of good) await run('INSERT INTO questions (subject_id,paper_id,topic,body,options,answer,explanation,created_by) VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8)', [subject, paper, x.topic, x.body, JSON.stringify(x.options), x.answer, x.explanation, req.user.id]); });
    res.send(page(req, { title: 'Questions added', body: html`<h1>${plural(good.length, 'question')} added</h1><p>They are waiting for another staff member to check them.</p>${same ? html`<p>${plural(same, 'question')} skipped because ${same === 1 ? 'it is' : 'they are'} already in this subject.</p>` : ''}${bad.length ? html`<h2>${plural(bad.length, 'row')} not added</h2><ul>${bad.slice(0, 50).map((b) => html`<li>${b}</li>`)}</ul>` : ''}<p><a href="/staff/questions?status=pending">See questions to check</a></p>` }));
  });
  app.post('/staff/questions/approve', T, async (req, res) => {
    const ids = [].concat(req.body.q || []).map(id).filter(Boolean);
    if (!ids.length) return refuse(res, '/staff/questions?status=pending', 'Select the questions you have checked.');
    const [{ n }] = await q(`SELECT count(*)::int n FROM users WHERE role<>'student' AND active`);
    const done = await q(`UPDATE questions SET status='approved',reviewed_by=$2 WHERE id=ANY($1::int[]) AND status='pending' AND (created_by IS DISTINCT FROM $2 OR $3) RETURNING id`, [ids, req.user.id, n === 1]);
    const own = ids.length - done.length;
    (done.length ? say : refuse)(res, '/staff/questions?status=pending', `${plural(done.length, 'question')} approved.${own ? ` ${own} not approved: another staff member must check questions you added.` : ''}`);
  });
  app.get('/staff/questions/:id', T, async (req, res) => {
    const x = await one('SELECT x.*,a.name author,r.name reviewer,(SELECT count(*)::int FROM test_questions WHERE question_id=x.id) used FROM questions x LEFT JOIN users a ON a.id=x.created_by LEFT JOIN users r ON r.id=x.reviewed_by WHERE x.id=$1', [id(req.params.id)]);
    if (!x) return refuse(res, '/staff/questions', 'That question does not exist.');
    res.send(page(req, { title: 'Question', scripts: ['/ui.js'], body: html`<p class="back"><a href="/staff/questions">${icon('back')}Question bank</a></p><h1>Question ${x.id}</h1><p class="dim">Added${x.author ? ` by ${x.author}` : ''} on ${when(x.created_at)}. ${x.status === 'approved' ? `Approved${x.reviewer ? ` by ${x.reviewer}` : ''}.` : 'Waiting for a check.'} ${x.used ? `Used in ${plural(x.used, 'test')}.` : ''}</p>
      ${x.status === 'pending' ? html`<form method="post" action="/staff/questions/approve"><input type="hidden" name="q" value="${x.id}"><button class="btn">Approve question</button></form>` : html`<p>Saving a change sends it for a check again.${x.used ? ' If you correct the answer, use “Mark again” on the test’s results.' : ''}</p>`}
      ${await questionForm(x)}${x.used ? '' : html`<form method="post" action="/staff/questions/${x.id}/delete"><button class="link bad" data-confirm="Delete this question? This cannot be undone.">Delete question</button></form>`}` }));
  });
  app.post('/staff/questions/:id', T, async (req, res) => {
    const isNew = req.params.id === 'new', qid = id(req.params.id), back = isNew ? '/staff/questions/new' : `/staff/questions/${qid}`;
    const subject = await validSubject(req.body.subject), x = readQuestion(req.body);
    if (!subject) return refuse(res, back, 'Choose a subject.');
    if (x.error) return refuse(res, back, `Not saved: ${x.error}.`);
    const paper = await validPaper(req.body.paper, subject);
    if (id(req.body.paper) && !paper) return refuse(res, back, 'That paper belongs to a different subject.');
    const v = [subject, paper, x.topic, x.body, JSON.stringify(x.options), x.answer, x.explanation, req.user.id];
    if (isNew) { await q('INSERT INTO questions (subject_id,paper_id,topic,body,options,answer,explanation,created_by) VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8)', v); return say(res, `/staff/questions/new?subject=${subject}`, 'Question saved. It now needs a check by another staff member.'); }
    // Whoever changes a question counts as its author, so someone else checks the change.
    await q(`UPDATE questions SET subject_id=$1,paper_id=$2,topic=$3,body=$4,options=$5::jsonb,answer=$6,explanation=$7,created_by=$8,status='pending',reviewed_by=NULL WHERE id=$9`, [...v, qid]);
    say(res, back, 'Question saved. It needs a check by another staff member.');
  });
  app.post('/staff/questions/:id/delete', T, async (req, res) => {
    const d = await q('DELETE FROM questions WHERE id=$1 AND NOT EXISTS (SELECT 1 FROM test_questions WHERE question_id=$1) RETURNING id', [id(req.params.id)]);
    (d.length ? say : refuse)(res, '/staff/questions', d.length ? 'Question deleted.' : 'That question is used in a test, so it was kept.');
  });

  // Tests
  app.get('/staff/tests', T, async (req, res) => {
    const list = await q('SELECT t.*,c.name course,(SELECT count(*)::int FROM test_questions WHERE test_id=t.id) n,(SELECT count(*)::int FROM attempts WHERE test_id=t.id) taken FROM tests t JOIN courses c ON c.id=t.course_id ORDER BY t.id DESC LIMIT 300');
    res.send(page(req, { title: 'Tests', body: html`${head('Tests', 'Create a test, add questions from the bank, then show it to students.', html`<a class="btn" href="/staff/tests/new">${icon('plus')}Create a test</a>`)}${list.length ? html`<ul class="rows">${list.map((t) => html`<li>${item(`/staff/tests/${t.id}`, 'tests', t.title, `${t.course}, ${plural(t.n, 'question')}, ${plural(t.minutes, 'minute')}`)}<span>${t.taken ? html`<a href="/staff/tests/${t.id}/results">Taken ${plural(t.taken, 'time')}</a>` : 'Not taken yet'} ${state(t.published)}</span></li>`)}</ul>` : empty('tests', 'No tests yet', 'Create your first test.')}` }));
  });
  const testForm = async (t) => html`<form method="post" action="/staff/tests/${t.id || 'new'}" class="narrow">${field('Test name', html`<input name="title" value="${t.title}" required maxlength="150">`)}${field('Course', select('course', (await q('SELECT id,name FROM courses ORDER BY name')).map((c) => [c.id, c.name]), t.course_id))}
    <div class="two">${field('Minutes', html`<input type="number" name="minutes" value="${t.minutes ?? 60}" min="1" max="600" required>`)}${field('Marks if right', html`<input type="number" step="any" name="marks" value="${t.marks ?? 1}" min="0" max="100" required>`)}${field('Marks off if wrong', html`<input type="number" step="any" name="negative" value="${t.negative ?? 0}" min="0" max="100" required>`)}</div>
    <div class="two">${field('Opens', html`<input type="datetime-local" name="opens" value="${localInput(t.opens_at)}">`, 'Leave empty to open at once.')}${field('Closes', html`<input type="datetime-local" name="closes" value="${localInput(t.closes_at)}">`, 'Leave empty to keep it open.')}</div>
    ${check('after_close', 'Show answers only after the test closes', t.answers_after_close)}${check('retakes', 'Students can take it more than once', t.retakes)}${check('free', 'Free for every student', t.free)}${check('published', 'Show this test to students', t.published)}<button class="btn">Save test</button></form>`;
  app.get('/staff/tests/new', T, async (req, res) => res.send(page(req, { title: 'New test', body: html`<h1>New test</h1><p>Save the details first. You can add questions next.</p>${await testForm({})}` })));
  app.get('/staff/tests/:id', T, async (req, res) => {
    const t = await one('SELECT * FROM tests WHERE id=$1', [id(req.params.id)]);
    if (!t) return refuse(res, '/staff/tests', 'That test does not exist.');
    const list = await q('SELECT x.id,x.body,x.status,s.name subject FROM test_questions tq JOIN questions x ON x.id=tq.question_id JOIN subjects s ON s.id=x.subject_id WHERE tq.test_id=$1 ORDER BY tq.position', [t.id]);
    const [{ taken }] = await q('SELECT count(*)::int taken FROM attempts WHERE test_id=$1', [t.id]);
    const stock = await q(`SELECT s.id,s.name,count(x.id)::int n FROM subjects s LEFT JOIN questions x ON x.subject_id=s.id AND x.status='approved' AND NOT EXISTS (SELECT 1 FROM test_questions WHERE test_id=$1 AND question_id=x.id) WHERE s.course_id=$2 GROUP BY s.id ORDER BY s.name`, [t.id, t.course_id]);
    res.send(page(req, { title: t.title, scripts: ['/ui.js'], body: html`<p class="back"><a href="/staff/tests">${icon('back')}All tests</a></p><h1>${t.title}</h1><p>${state(t.published)} <a href="/staff/tests/${t.id}/results">Results (${taken})</a></p>
      <h2>Questions (${list.length})</h2>${taken ? html`<p class="dim">Students have taken this test, so its questions are fixed.</p>` : html`<form method="post" action="/staff/tests/${t.id}/pick" class="inline"><label>Add <input type="number" name="n" value="10" min="1" max="200" aria-label="Number of questions"></label>${select('subject', stock.map((s) => [s.id, `${s.name} (${s.n} available)`]), '', 'aria-label="Subject"')}<button class="btn quiet">Add at random</button></form>`}
      ${list.length ? html`<ol class="qs">${list.map((x) => html`<li><a href="/staff/questions/${x.id}">${x.body.slice(0, 160)}</a> <span class="dim">${x.subject}</span> ${x.status === 'pending' ? html`<span class="tag warn">To check</span>` : ''}${taken ? '' : html`<form method="post" action="/staff/tests/${t.id}/remove"><button class="link" name="q" value="${x.id}">Remove</button></form>`}</li>`)}</ol>` : html`<p>No questions yet.</p>`}<h2>Details</h2>${await testForm(t)}` }));
  });
  app.post('/staff/tests/:id', T, async (req, res) => {
    const b = req.body, isNew = req.params.id === 'new', tid = id(req.params.id), back = isNew ? '/staff/tests/new' : `/staff/tests/${tid}`;
    const course = await one('SELECT id FROM courses WHERE id=$1', [id(b.course)]), title = line(b.title), minutes = whole(b.minutes, 1, 600, 0), opens = ist(b.opens), closes = ist(b.closes);
    if (!course || !title || !minutes) return refuse(res, back, 'Enter a name, a course and the minutes.');
    if (opens && closes && closes <= opens) return refuse(res, back, 'The closing time must be after the opening time.');
    if (b.after_close && !closes) return refuse(res, back, 'Set a closing time, or show answers straight after the test.');
    const cur = isNew ? null : await one('SELECT t.course_id,(SELECT count(*)::int FROM test_questions WHERE test_id=t.id) n FROM tests t WHERE id=$1', [tid]);
    if (!isNew && !cur) return refuse(res, '/staff/tests', 'That test does not exist.');
    if (cur?.n && cur.course_id !== course.id) return refuse(res, back, 'Remove the questions before moving the test to another course.');
    const pub = !!b.published && !!cur?.n;
    const v = [course.id, title, minutes, marks(b.marks, 1), marks(b.negative, 0), opens, closes, !!b.after_close, !!b.retakes, !!b.free, pub];
    const t = isNew ? await one('INSERT INTO tests (course_id,title,minutes,marks,negative,opens_at,closes_at,answers_after_close,retakes,free,published) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id', v)
      : await one('UPDATE tests SET course_id=$1,title=$2,minutes=$3,marks=$4,negative=$5,opens_at=$6,closes_at=$7,answers_after_close=$8,retakes=$9,free=$10,published=$11 WHERE id=$12 RETURNING id', [...v, tid]);
    say(res, `/staff/tests/${t.id}`, b.published && !pub ? 'Saved as a draft. Add questions, then publish it.' : 'Test saved.');
  });
  app.post('/staff/tests/:id/pick', T, async (req, res) => {
    const tid = id(req.params.id), back = `/staff/tests/${tid}`, n = whole(req.body.n, 1, 200, 0);
    if (!n) return refuse(res, back, 'Enter how many questions to add, up to 200.');
    if (await one('SELECT 1 FROM attempts WHERE test_id=$1', [tid])) return refuse(res, back, 'Students have taken this test, so its questions are fixed.');
    const added = await q(`INSERT INTO test_questions (test_id,question_id,position) SELECT $1,x.id,(SELECT COALESCE(max(position),0) FROM test_questions WHERE test_id=$1)+row_number() OVER () FROM
      (SELECT x.id FROM questions x JOIN subjects s ON s.id=x.subject_id JOIN tests t ON t.id=$1 AND t.course_id=s.course_id WHERE x.subject_id=$2 AND x.status='approved' AND NOT EXISTS (SELECT 1 FROM test_questions WHERE test_id=$1 AND question_id=x.id) ORDER BY random() LIMIT $3) x RETURNING question_id`, [tid, id(req.body.subject), n]);
    (added.length ? say : refuse)(res, back, added.length < n ? `${plural(added.length, 'question')} added. There are no more approved questions in that subject.` : `${plural(n, 'question')} added.`);
  });
  app.post('/staff/tests/:id/remove', T, async (req, res) => {
    const tid = id(req.params.id);
    await q('DELETE FROM test_questions WHERE test_id=$1 AND question_id=$2 AND NOT EXISTS (SELECT 1 FROM attempts WHERE test_id=$1)', [tid, id(req.body.q)]);
    say(res, `/staff/tests/${tid}`, 'Question removed from the test.');
  });
  const resultRows = (tid) => q('SELECT a.*,u.name,u.email,u.phone FROM attempts a JOIN users u ON u.id=a.user_id WHERE a.test_id=$1 ORDER BY a.score DESC NULLS LAST,a.submitted_at', [tid]);
  app.get('/staff/tests/:id/results', T, async (req, res) => {
    const t = await one('SELECT * FROM tests WHERE id=$1', [id(req.params.id)]);
    if (!t) return refuse(res, '/staff/tests', 'That test does not exist.');
    await sweep('test_id', t.id);
    const list = await resultRows(t.id);
    if (req.query.csv) return res.attachment(`${t.title.replace(/[^\w ]+/g, '').trim() || 'results'}.csv`).type('text/csv').send(build([['Name', 'Email', 'Phone', 'Score', 'Right', 'Wrong', 'Not answered', 'Left the screen', 'Started', 'Submitted'], ...list.map((a) => [a.name, a.email, a.phone, a.score, a.correct, a.wrong, a.blank, a.left_screen, when(a.started_at), when(a.submitted_at)])]));
    const hard = await q(`SELECT x.id,x.body,count(an.choice)::int n,count(*) FILTER (WHERE an.choice=x.answer)::int ok FROM test_questions tq JOIN questions x ON x.id=tq.question_id JOIN answers an ON an.question_id=x.id JOIN attempts a ON a.id=an.attempt_id AND a.test_id=tq.test_id AND a.submitted_at IS NOT NULL WHERE tq.test_id=$1 GROUP BY x.id HAVING count(*) FILTER (WHERE an.choice=x.answer)*2<count(*) ORDER BY count(*) FILTER (WHERE an.choice=x.answer)::float/count(*) LIMIT 5`, [t.id]);
    res.send(page(req, { title: 'Results', scripts: ['/ui.js'], body: html`<p class="back"><a href="/staff/tests/${t.id}">${icon('back')}${t.title}</a></p>${head('Results', '', list.length ? html`<a class="btn quiet" href="?csv=1">${icon('download')}Download for Excel</a>` : '')}${list.length ? html`<div class="scroll"><table><thead><tr><th>Student</th><th>Score</th><th>Right</th><th>Wrong</th><th>Left the screen</th><th>Submitted</th></tr></thead><tbody>${list.map((a) => html`<tr><td><a href="/staff/students/${a.user_id}">${a.name}</a></td><td>${a.submitted_at ? num(a.score) : 'In progress'}</td><td>${a.correct}</td><td>${a.wrong}</td><td>${a.left_screen}</td><td>${when(a.submitted_at)}</td></tr>`)}</tbody></table></div>
      ${hard.length ? html`<h2>Questions most students got wrong</h2><p class="dim">Teach these again, or check that the saved answer is right.</p><ul class="rows">${hard.map((x) => html`<li><a href="/staff/questions/${x.id}"><b>${x.body.slice(0, 160)}</b></a><span>${x.ok} of ${x.n} right</span></li>`)}</ul>` : ''}
      <h2>Corrected an answer?</h2><form method="post" action="/staff/tests/${t.id}/regrade"><button class="btn quiet" data-confirm="Mark every submitted test again with the current answers?">Mark again</button></form>` : empty('results', 'No results yet', 'Results appear here after students take this test.')}` }));
  });
  app.post('/staff/tests/:id/regrade', T, async (req, res) => { const n = await regrade(id(req.params.id)); say(res, `/staff/tests/${id(req.params.id)}/results`, `${plural(n, 'result')} marked again.`); });

  // Previous year papers
  app.get('/staff/papers', T, async (req, res) => {
    const list = await q('SELECT p.*,s.name subject,c.name course,(SELECT count(*)::int FROM questions WHERE paper_id=p.id) n FROM papers p JOIN subjects s ON s.id=p.subject_id JOIN courses c ON c.id=s.course_id ORDER BY p.year DESC,p.title');
    res.send(page(req, { title: 'Previous year papers', body: html`${head('Previous year papers', 'Upload the paper, type in its questions, then turn it into a practice test.', html`<a class="btn" href="/staff/papers/new">${icon('plus')}Add a paper</a>`)}${list.length ? html`<ul class="rows">${list.map((p) => html`<li>${item(`/staff/papers/${p.id}`, 'papers', `${p.title}, ${p.year}`, `${p.course}: ${p.subject}`)}<span>${plural(p.n, 'question')} typed in ${state(p.published)}</span></li>`)}</ul>` : empty('papers', 'No papers yet', 'Add the first previous year paper.')}` }));
  });
  const paperForm = async (p) => html`<form method="post" action="/staff/papers/${p.id || 'new'}" enctype="multipart/form-data" class="narrow">${field('Paper name', html`<input name="title" value="${p.title}" required maxlength="150">`)}${field('Subject', select('subject', await subjectOptions(), p.subject_id))}${field('Year', html`<input type="number" name="year" value="${p.year ?? today().slice(0, 4)}" min="1950" max="2100" required>`)}
    ${field(p.file ? 'Replace the PDF' : 'Question paper PDF', html`<input type="file" name="pdf" accept="application/pdf">`, p.file ? `Now: ${p.file}` : 'Up to 4 MB.')}${check('free', 'Free for every student', p.free)}${check('published', 'Show this paper to students', p.published)}<button class="btn">Save paper</button></form>`;
  app.get('/staff/papers/new', T, async (req, res) => res.send(page(req, { title: 'New paper', body: html`<h1>Add a previous year paper</h1>${await paperForm({})}` })));
  app.get('/staff/papers/:id', T, async (req, res) => {
    const p = await one(`SELECT p.*,f.name file,(SELECT count(*)::int FROM questions WHERE paper_id=p.id AND status='approved') ok,(SELECT count(*)::int FROM questions WHERE paper_id=p.id AND status='pending') wait,(SELECT id FROM tests WHERE paper_id=p.id LIMIT 1) test_id FROM papers p LEFT JOIN files f ON f.id=p.file_id WHERE p.id=$1`, [id(req.params.id)]);
    if (!p) return refuse(res, '/staff/papers', 'That paper does not exist.');
    res.send(page(req, { title: p.title, body: html`<p class="back"><a href="/staff/papers">${icon('back')}All papers</a></p><h1>${p.title}, ${p.year}</h1><h2>Practice test</h2><p>${plural(p.ok, 'approved question')} from this paper${p.wait ? `, ${p.wait} waiting for a check` : ''}. <a href="/staff/questions/import?subject=${p.subject_id}&paper=${p.id}">Add its questions from a file</a></p>
      ${p.test_id ? html`<p><a href="/staff/tests/${p.test_id}">Open the practice test</a></p>` : p.ok ? html`<form method="post" action="/staff/papers/${p.id}/test"><button class="btn quiet">Make a practice test</button></form>` : ''}<h2>Details</h2>${await paperForm(p)}` }));
  });
  app.post('/staff/papers/:id', ...PDF, async (req, res) => {
    const b = req.body, isNew = req.params.id === 'new', pid = id(req.params.id), back = isNew ? '/staff/papers/new' : `/staff/papers/${pid}`;
    const subject = await validSubject(b.subject), title = line(b.title), year = whole(b.year, 1950, 2100, 0);
    if (!subject || !title || !year) return refuse(res, back, 'Enter a name, a subject and the year.');
    const old = isNew ? {} : await one('SELECT subject_id,file_id FROM papers WHERE id=$1', [pid]);
    if (!old) return refuse(res, '/staff/papers', 'That paper does not exist.');
    if (!isNew && old.subject_id !== subject && await one('SELECT 1 FROM questions WHERE paper_id=$1', [pid])) return refuse(res, back, 'This paper has questions in its current subject, so the subject cannot change.');
    let file = null;
    try { file = await savePdf(req.file); } catch (e) { if (e.notPdf) return refuse(res, back, 'The question paper must be a PDF.'); throw e; }
    const v = [subject, title, year, !!b.free, !!b.published, file || old.file_id || null];
    const p = isNew ? await one('INSERT INTO papers (subject_id,title,year,free,published,file_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id', v) : await one('UPDATE papers SET subject_id=$1,title=$2,year=$3,free=$4,published=$5,file_id=$6 WHERE id=$7 RETURNING id', [...v, pid]);
    if (file && old.file_id) await q('DELETE FROM files WHERE id=$1', [old.file_id]);
    say(res, `/staff/papers/${p.id}`, 'Paper saved.');
  });
  app.post('/staff/papers/:id/test', T, async (req, res) => {
    const pid = id(req.params.id);
    const t = await tx(async (run) => {
      const [t] = await run(`INSERT INTO tests (course_id,paper_id,title,minutes,retakes) SELECT s.course_id,p.id,p.title||', '||p.year,(SELECT GREATEST(1,LEAST(600,count(*)))::int FROM questions WHERE paper_id=p.id AND status='approved'),true FROM papers p JOIN subjects s ON s.id=p.subject_id WHERE p.id=$1 AND NOT EXISTS (SELECT 1 FROM tests WHERE paper_id=p.id) RETURNING id`, [pid]);
      if (t) await run(`INSERT INTO test_questions SELECT $1,id,row_number() OVER (ORDER BY id) FROM questions WHERE paper_id=$2 AND status='approved'`, [t.id, pid]);
      return t;
    });
    if (!t) return refuse(res, `/staff/papers/${pid}`, 'This paper already has a practice test.');
    say(res, `/staff/tests/${t.id}`, 'Practice test made as a draft. Set the time and marks used in the real exam, then publish it.');
  });

  // Doubts
  app.get('/staff/doubts', T, async (req, res) => {
    const list = await q('SELECT d.*,u.name,k.title,s.name subject,r.name replier FROM doubts d JOIN users u ON u.id=d.user_id JOIN classes k ON k.id=d.class_id JOIN subjects s ON s.id=k.subject_id LEFT JOIN users r ON r.id=d.replied_by ORDER BY (d.reply IS NOT NULL),CASE WHEN d.reply IS NULL THEN d.id END,d.id DESC LIMIT 100');
    res.send(page(req, { title: 'Doubts', body: html`${head('Doubts', 'Questions students asked in class. They see your reply on the class page.')}${list.length ? html`<ul class="talk">${list.map((d) => html`<li><div class="about">${initials(d.name)}<span><b>${d.name}</b><small>${d.title} (${d.subject}), ${when(d.created_at)}</small></span>${d.reply ? html`<span class="tag on">Answered</span>` : html`<span class="tag warn">Waiting</span>`}</div><p class="mine">${d.body}</p>${d.reply ? html`<div class="reply">${para(d.reply)}<p class="dim">${d.replier || ''}</p></div>` : html`<form method="post" action="/staff/doubts/${d.id}"><textarea name="reply" rows="3" required maxlength="4000" aria-label="Reply to ${d.name}"></textarea><button class="btn">Send reply</button></form>`}</li>`)}</ul>` : empty('doubts', 'No doubts yet', 'Students ask them from a class page.')}` }));
  });
  app.post('/staff/doubts/:id', T, async (req, res) => {
    const reply = text(req.body.reply, 4000);
    if (!reply) return refuse(res, '/staff/doubts', 'Write a reply first.');
    await q('UPDATE doubts SET reply=$2,replied_by=$3,replied_at=now() WHERE id=$1', [id(req.params.id), reply, req.user.id]);
    say(res, '/staff/doubts', 'Reply sent.');
  });

  // Students. Faculty can look; only an admin can change accounts and course access.
  app.get('/staff/students', T, async (req, res) => {
    const find = line(req.query.find, 80);
    const list = await q(`SELECT u.*,(SELECT string_agg(c.name,', ' ORDER BY c.name) FROM enrolments e JOIN courses c ON c.id=e.course_id WHERE e.user_id=u.id AND e.expires_on>=(now() AT TIME ZONE 'Asia/Kolkata')::date) courses FROM users u WHERE u.role='student' AND ($1='' OR position(lower($1) in lower(u.name||' '||u.email||' '||u.phone))>0) ORDER BY u.id DESC LIMIT 200`, [find]);
    res.send(page(req, { title: 'Students', body: html`${head('Students', 'Open a student to set a password, give a course or reset devices.')}<form class="inline" method="get"><input type="search" name="find" value="${find}" placeholder="Name, email or phone" aria-label="Search students"><button class="btn quiet">Search</button></form>
      ${list.length ? html`<ul class="rows">${list.map((u) => html`<li>${item(`/staff/students/${u.id}`, initials(u.name), u.name, u.email)}<span>${u.courses || 'Free account'}${u.active ? '' : html` <span class="tag warn">Blocked</span>`}</span></li>`)}</ul>` : empty('students', 'No students found', 'Try another name, email or phone number.')}
      ${req.user.role === 'admin' ? html`<details class="panel"><summary>${icon('userplus')}Add a student</summary><form method="post" action="/staff/students">${field('Full name', html`<input name="name" required maxlength="80">`)}${field('Email', html`<input type="email" name="email" required>`)}${field('Phone', html`<input type="tel" name="phone" required>`)}<button class="btn">Add student</button></form></details>` : ''}` }));
  });
  app.post('/staff/students', A, async (req, res) => {
    const name = line(req.body.name, 80), email = cleanEmail(req.body.email), phone = line(req.body.phone, 20);
    if (!name || !email || phone.replace(/\D/g, '').length < 10) return refuse(res, '/staff/students', 'Enter a name, a valid email and a phone number with at least 10 digits.');
    const u = await one(`INSERT INTO users (role,name,email,phone) VALUES ('student',$1,$2,$3) ON CONFLICT (email) DO NOTHING RETURNING id`, [name, email, phone]);
    if (!u) return refuse(res, '/staff/students', 'An account with that email already exists.');
    say(res, `/staff/students/${u.id}`, 'Student added. Give them a course next.');
  });
  app.get('/staff/students/:id', T, async (req, res) => {
    const u = await one(`SELECT * FROM users WHERE id=$1 AND role='student'`, [id(req.params.id)]);
    if (!u) return refuse(res, '/staff/students', 'That student does not exist.');
    await sweep('user_id', u.id);
    const [en, devs, log, tests, courses] = await Promise.all([
      q('SELECT e.course_id,c.name,e.expires_on::text d FROM enrolments e JOIN courses c ON c.id=e.course_id WHERE e.user_id=$1 ORDER BY c.name', [u.id]), q('SELECT * FROM devices WHERE user_id=$1 ORDER BY kind', [u.id]),
      q('SELECT * FROM device_log WHERE user_id=$1 ORDER BY id DESC LIMIT 15', [u.id]), q('SELECT a.*,t.title FROM attempts a JOIN tests t ON t.id=a.test_id WHERE a.user_id=$1 AND a.submitted_at IS NOT NULL ORDER BY a.id DESC LIMIT 50', [u.id]), q('SELECT id,name FROM courses ORDER BY name')]);
    const admin = req.user.role === 'admin', act = (path, label, ask) => html`<form method="post" action="/staff/students/${u.id}/${path}"><button class="btn quiet" ${ask ? html`data-confirm="${ask}"` : ''}>${label}</button></form>`;
    res.send(page(req, { title: u.name, scripts: ['/ui.js'], body: html`<p class="back"><a href="/staff/students">${icon('back')}All students</a></p><div class="who">${initials(u.name)}<div><h1>${u.name}</h1><p>${u.email}, ${u.phone}. Joined ${when(u.created_at)}.</p></div></div>${u.active ? '' : html`<p class="flash bad">This account is blocked.</p>`}
      <h2>Courses</h2>${en.length ? html`<ul class="rows">${en.map((e) => html`<li><span class="item"><span class="pic">${icon('cap')}</span><b>${e.name}</b></span><span>${e.d < today() ? 'Ended' : 'Until'} ${day(e.d)}</span></li>`)}</ul>` : html`<p>Free account, no courses.</p>`}
      ${admin ? html`<form method="post" action="/staff/students/${u.id}/course" class="inline">${select('course', courses.map((c) => [c.id, c.name]), '', 'aria-label="Course"')}<label>until <input type="date" name="until" required></label><button class="btn quiet">Save access</button></form><p class="dim">To end access now, set a past date.</p>` : ''}
      <h2>Login and devices</h2>${devs.length ? html`<ul class="rows">${devs.map((d) => html`<li><span class="item"><span class="pic">${icon('device')}</span><b>${d.label}</b></span><span>Last login ${when(d.last_seen)}</span></li>`)}</ul>` : html`<p>No devices registered.</p>`}
      ${admin ? html`<div class="acts">${canMail() ? '' : act('password', 'Set a temporary password', 'Make a new password and log this student out?')}${act('code', 'Create a login code')}${act('devices', 'Reset devices', 'Log this student out and forget their devices?')}${act('block', u.active ? 'Block account' : 'Unblock account', u.active ? 'Block this student and log them out?' : '')}</div>` : ''}
      ${log.length ? html`<details><summary>Device history</summary><ul>${log.map((l) => html`<li>${when(l.at)}: ${{ added: 'Added', changed: 'Changed', refused: 'Refused', reset: 'Reset by staff' }[l.event]} ${l.detail}</li>`)}</ul></details>` : ''}
      <h2>Tests</h2>${tests.length ? html`<ul class="rows">${tests.map((a) => html`<li><span class="item"><span class="pic">${icon('tests')}</span><b>${a.title}</b></span><span>${num(a.score)} marks, ${a.correct} right, ${a.wrong} wrong</span></li>`)}</ul>` : html`<p>No tests taken.</p>`}` }));
  });
  const student = async (req, res) => { const u = await one(`SELECT * FROM users WHERE id=$1 AND role='student'`, [id(req.params.id)]); if (!u) refuse(res, '/staff/students', 'That student does not exist.'); return u; };
  app.post('/staff/students/:id/course', A, async (req, res) => {
    const u = await student(req, res); if (!u) return;
    const back = `/staff/students/${u.id}`, until = req.body.until;
    if (!/^\d{4}-\d\d-\d\d$/.test(until || '') || Number.isNaN(Date.parse(until)) || !(await one('SELECT 1 FROM courses WHERE id=$1', [id(req.body.course)]))) return refuse(res, back, 'Choose a course and an end date.');
    await q('INSERT INTO enrolments VALUES ($1,$2,$3) ON CONFLICT (user_id,course_id) DO UPDATE SET expires_on=$3', [u.id, id(req.body.course), until]);
    say(res, back, 'Course access saved.');
  });
  app.post('/staff/students/:id/code', A, async (req, res) => {
    const u = await student(req, res); if (!u) return;
    const code = await makeCode(u.id, 30);
    res.send(page(req, { title: 'Login code', body: html`<p class="back"><a href="/staff/students/${u.id}">${icon('back')}${u.name}</a></p><h1>Login code for ${u.name}</h1><p class="score">${code}</p><p>It works once, for 30 minutes. The student opens the login page, enters ${u.email}, then this code. Send it only to ${u.phone}.</p>` }));
  });
  app.post('/staff/students/:id/password', A, async (req, res) => {
    const u = await student(req, res); if (!u) return;
    if (canMail()) return refuse(res, `/staff/students/${u.id}`, 'Students now log in with codes sent by email.');
    const pw = randomText(10);
    await q('UPDATE users SET pass_hash=$1 WHERE id=$2', [await hashPassword(pw), u.id]);
    await q('DELETE FROM sessions WHERE user_id=$1', [u.id]);
    res.send(page(req, { title: 'Temporary password', body: html`<p class="back"><a href="/staff/students/${u.id}">${icon('back')}${u.name}</a></p><h1>Temporary password for ${u.name}</h1><p class="score">${pw}</p><p>Copy it now, as it is shown only once. The student logs in with ${u.email} and this password. It works until you set a new one or connect email for login codes.</p>` }));
  });
  app.post('/staff/students/:id/devices', A, async (req, res) => {
    const u = await student(req, res); if (!u) return;
    await tx(async (run) => { await run('DELETE FROM sessions WHERE user_id=$1', [u.id]); await run('DELETE FROM devices WHERE user_id=$1', [u.id]); await run(`INSERT INTO device_log (user_id,event) VALUES ($1,'reset')`, [u.id]); });
    say(res, `/staff/students/${u.id}`, 'Devices reset. The next phone and computer they use will be registered.');
  });
  app.post('/staff/students/:id/block', A, async (req, res) => {
    const u = await student(req, res); if (!u) return;
    await q('UPDATE users SET active=NOT active WHERE id=$1', [u.id]);
    await q('DELETE FROM sessions WHERE user_id=$1', [u.id]);
    say(res, `/staff/students/${u.id}`, u.active ? 'Account blocked.' : 'Account unblocked.');
  });

  // Staff accounts
  app.get('/staff/team', A, async (req, res) => {
    const list = await q(`SELECT * FROM users WHERE role<>'student' ORDER BY active DESC,name`);
    res.send(page(req, { title: 'Staff', scripts: ['/ui.js'], body: html`<h1>Staff</h1><ul class="rows">${list.map((u) => html`<li><span class="item">${initials(u.name)}<span><b>${u.name}</b><small>${u.email}, ${u.role}</small></span></span><div class="acts">${u.active ? '' : html`<span class="tag warn">Blocked</span>`}${u.id === req.user.id ? 'You' : html`<form method="post" action="/staff/team/${u.id}/password"><button class="link" data-confirm="Give ${u.name} a new password and log them out?">New password</button></form><form method="post" action="/staff/team/${u.id}/block"><button class="link">${u.active ? 'Block' : 'Unblock'}</button></form>`}</div></li>`)}</ul>
      <h2>Add staff</h2><form method="post" action="/staff/team" class="narrow">${field('Full name', html`<input name="name" required maxlength="80">`)}${field('Email', html`<input type="email" name="email" required>`)}${field('Role', select('role', [['faculty', 'Faculty: classes, questions, tests, papers and doubts'], ['admin', 'Admin: everything, with students and staff']], 'faculty'))}<button class="btn">Add staff member</button></form>` }));
  });
  const showPassword = (req, res, name, email, pw) => res.send(page(req, { title: 'Temporary password', body: html`<p class="back"><a href="/staff/team">${icon('back')}Staff</a></p><h1>Temporary password for ${name}</h1><p class="score">${pw}</p><p>Give it to them privately, with the login email ${email}. It is shown only once, and they must choose their own password when they log in.</p>` }));
  app.post('/staff/team', A, async (req, res) => {
    const name = line(req.body.name, 80), email = cleanEmail(req.body.email), role = req.body.role === 'admin' ? 'admin' : 'faculty', pw = randomText(12);
    if (!name || !email) return refuse(res, '/staff/team', 'Enter a name and a valid email.');
    try { await q('INSERT INTO users (role,name,email,pass_hash,must_change) VALUES ($1,$2,$3,$4,true)', [role, name, email, await hashPassword(pw)]); } catch (e) { if (dup(e)) return refuse(res, '/staff/team', 'An account with that email already exists.'); throw e; }
    showPassword(req, res, name, email, pw);
  });
  app.post('/staff/team/:id/password', A, async (req, res) => {
    const pw = randomText(12), u = await one(`UPDATE users SET pass_hash=$2,must_change=true WHERE id=$1 AND role<>'student' AND id<>$3 RETURNING name,email`, [id(req.params.id), await hashPassword(pw), req.user.id]);
    if (!u) return refuse(res, '/staff/team', 'That account cannot be changed here.');
    await q('DELETE FROM sessions WHERE user_id=$1', [id(req.params.id)]);
    showPassword(req, res, u.name, u.email, pw);
  });
  app.post('/staff/team/:id/block', A, async (req, res) => {
    const u = await one(`UPDATE users SET active=NOT active WHERE id=$1 AND role<>'student' AND id<>$2 RETURNING active`, [id(req.params.id), req.user.id]);
    await q('DELETE FROM sessions WHERE user_id=$1 AND user_id<>$2', [id(req.params.id), req.user.id]);
    (u ? say : refuse)(res, '/staff/team', u ? (u.active ? 'Account unblocked.' : 'Account blocked.') : 'You cannot block your own account.');
  });
}
