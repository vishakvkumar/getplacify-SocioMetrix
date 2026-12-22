// The demo for meetings: made-up people and sample content, on its own address and in its own part of the database.
// It opens only with a private link that an admin creates in the app. Each new link starts the demo fresh.
import { inDemo, enter, q, one, tx, DEMO_HOST } from './db.js';
import { sha, token } from './crypto.js';

const DAYS = 3;
export const people = [
  ['admin', 'Meera Nair', 'admin', 'Admin: sees and manages everything'],
  ['thomas', 'Thomas Jacob', 'faculty', 'Faculty: classes, questions, tests and doubts'],
  ['lakshmi', 'Lakshmi Pillai', 'faculty', 'Faculty: checks questions added by others'],
  ['anjali', 'Anjali Menon', 'student', 'ICDS Supervisor student, doing well'],
  ['rahul', 'Rahul Krishnan', 'student', 'Probation Officer student, halfway through'],
  ['fathima', 'Fathima Basheer', 'student', 'CDPO student, just joined'],
  ['arun', 'Arun Varghese', 'student', 'ICDS Supervisor student'],
  ['sneha', 'Sneha Raj', 'student', 'ICDS and CDPO student'],
  ['vivek', 'Vivek Das', 'student', 'Free account, no course yet'],
];
const mail = (k) => `${k}@demo.test`;
const OTHERS = ['Aiswarya Mohan', 'Nikhil Suresh', 'Devika Rajan', 'Jithin Paul', 'Reshma Babu', 'Akhil George', 'Gopika Sasi', 'Haritha Kumar', 'Manu Thampi', 'Neethu Joseph', 'Sreejith Nambiar', 'Amina Rahman', 'Bibin Mathew', 'Keerthana Unni', 'Roshan Peter'];

const COURSES = [
  ['ICDS Supervisor', 'Coaching for the ICDS Supervisor exam.', {
    'Child development': [
      ['Importance of Kangaroo Mother Care', 'o4mVGjs2dnI', 'Kangaroo mother care means holding a newborn, mainly one born early or small, skin to skin on the chest.\n\nIt keeps the baby warm, supports breastfeeding and helps bonding.\n\nVideo: Ministry of Women and Child Development, Government of India.'],
      ['Child development through stories', 'HZJUUnVqIDM', 'Stories build language, memory and imagination in the preschool years.\n\nAn anganwadi worker can use pictures, voices and questions to keep every child involved.\n\nVideo: ICDS Gujarat, in Gujarati.'],
      ['Stages of development: Piaget and Erikson', '', 'Piaget named four stages: sensorimotor, preoperational, concrete operational and formal operational.\n\nErikson named eight stages across life. The first is trust against mistrust, in the first year or so.\n\nFor the exam, learn the order of the stages and the age each one covers.'],
      ['Right surroundings for early learning', 'uz678k59AVk', 'Young children learn through play, talk and safe space to explore.\n\nVideo: ICDS Gujarat, in Gujarati.'],
    ],
    'Nutrition and health': [
      ['Vitamins, minerals and their deficiencies', '', 'Vitamin A deficiency can cause night blindness.\n\nIron deficiency can cause anaemia.\n\nIodine deficiency can cause goitre.\n\nVitamin D deficiency can cause rickets in children.'],
      ['Feeding in the first two years', '', 'The World Health Organization recommends only breast milk for the first six months.\n\nAfter six months, soft foods are added while breastfeeding continues up to two years or beyond.'],
    ],
    'ICDS and schemes': [
      ['The ICDS scheme in one class', '', 'Integrated Child Development Services began on 2 October 1975.\n\nIt serves children under six years, and pregnant and nursing mothers, through anganwadi centres.\n\nIts services include supplementary nutrition, preschool education, health check-ups, immunisation, referral, and nutrition and health education.'],
    ],
  }],
  ['Probation Officer', 'Coaching for the Probation Officer exam.', {
    'Laws': [
      ['Probation of Offenders Act, 1958', '', 'The Act lets a court release certain offenders on probation of good conduct, or after an admonition, in place of a prison sentence.\n\nA probation officer reports to the court, supervises the person and helps them settle back into the community.'],
      ['Juvenile Justice Act, 2015', '', 'The Act treats a person below eighteen years as a child.\n\nIt speaks of two groups: children in conflict with law, and children in need of care and protection.\n\nThe Juvenile Justice Board deals with the first group and the Child Welfare Committee with the second.'],
      ['Acts and years to remember', '', 'Dowry Prohibition Act: 1961.\n\nProtection of Women from Domestic Violence Act: 2005.\n\nProhibition of Child Marriage Act: 2006.\n\nProtection of Children from Sexual Offences Act: 2012.'],
    ],
    'Social work methods': [
      ['Social case work', '', 'Social case work helps one person or family at a time.\n\nHelen Perlman described four parts: person, problem, place and process.\n\nMary Richmond wrote Social Diagnosis in 1917.'],
      ['Research terms for the exam', '', 'Mean is the average, median is the middle value, and mode is the most frequent value.\n\nA questionnaire is filled in by the respondent. An interview schedule is filled in by the interviewer.'],
    ],
  }],
  ['Child Development Project Officer', 'Coaching for the CDPO exam.', {
    'Child rights': [
      ['Rights of the child', '', 'The United Nations adopted the Convention on the Rights of the Child in 1989. India accepted it in 1992.\n\nArticle 21A of the Constitution makes education a fundamental right for children from six to fourteen years.'],
      ['Planning and supervising a project', '', 'A project officer guides supervisors and anganwadi workers, checks records and visits centres.\n\nGood supervision means clear goals, regular visits and helpful feedback.'],
    ],
  }],
];
// Course, subject, topic, question, options, answer, explanation
const Q = [
  [0, 'Child development', 'Theories', 'Which is the first stage in Piaget’s theory of cognitive development?', ['Preoperational', 'Sensorimotor', 'Concrete operational', 'Formal operational'], 1, 'It covers roughly birth to two years.'],
  [0, 'Child development', 'Theories', 'Who is best known for attachment theory?', ['John Bowlby', 'B. F. Skinner', 'Carl Rogers', 'Abraham Maslow'], 0, ''],
  [0, 'Child development', 'Theories', 'What is the first stage in Erikson’s theory?', ['Autonomy against shame', 'Initiative against guilt', 'Trust against mistrust', 'Industry against inferiority'], 2, ''],
  [0, 'Nutrition and health', 'Nutrition', 'Night blindness is linked to the lack of which vitamin?', ['Vitamin A', 'Vitamin B12', 'Vitamin C', 'Vitamin K'], 0, ''],
  [0, 'Nutrition and health', 'Nutrition', 'Goitre is linked to the lack of which mineral?', ['Iron', 'Calcium', 'Zinc', 'Iodine'], 3, ''],
  [0, 'Nutrition and health', 'Infant feeding', 'For how long does WHO recommend only breast milk?', ['Three months', 'Four months', 'Six months', 'Twelve months'], 2, 'Soft foods are added after six months, with breastfeeding continued.'],
  [0, 'Nutrition and health', 'Immunisation', 'The BCG vaccine protects against which disease?', ['Measles', 'Tuberculosis', 'Polio', 'Tetanus'], 1, ''],
  [0, 'ICDS and schemes', 'Schemes', 'In which year was the ICDS scheme launched?', ['1965', '1975', '1985', '1995'], 1, 'It began on 2 October 1975.'],
  [0, 'ICDS and schemes', 'Schemes', 'Which of these is not an ICDS service?', ['Supplementary nutrition', 'Preschool education', 'Health check-ups', 'College scholarships'], 3, ''],
  [0, 'ICDS and schemes', 'Schemes', 'POSHAN Abhiyaan was launched in which year?', ['2008', '2012', '2018', '2021'], 2, ''],
  [1, 'Laws', 'Acts and years', 'The Probation of Offenders Act was passed in which year?', ['1948', '1958', '1968', '1986'], 1, ''],
  [1, 'Laws', 'Acts and years', 'The POCSO Act was passed in which year?', ['2005', '2009', '2012', '2015'], 2, ''],
  [1, 'Laws', 'Acts and years', 'The Protection of Women from Domestic Violence Act was passed in which year?', ['1995', '2001', '2005', '2012'], 2, ''],
  [1, 'Laws', 'Juvenile justice', 'Under the Juvenile Justice Act, 2015, a child is a person below what age?', ['14 years', '16 years', '18 years', '21 years'], 2, ''],
  [1, 'Laws', 'Juvenile justice', 'Which body deals with children in need of care and protection?', ['Juvenile Justice Board', 'Child Welfare Committee', 'Sessions Court', 'Lok Adalat'], 1, ''],
  [1, 'Social work methods', 'Case work', 'Who wrote the book Social Diagnosis?', ['Jane Addams', 'Mary Richmond', 'Gordon Hamilton', 'Helen Perlman'], 1, 'It was published in 1917.'],
  [1, 'Social work methods', 'Case work', 'Hull House in Chicago was co-founded by whom?', ['Jane Addams', 'Octavia Hill', 'Mary Richmond', 'Beatrice Webb'], 0, 'She started it with Ellen Gates Starr in 1889.'],
  [1, 'Social work methods', 'Research', 'Which measure is the middle value of ordered data?', ['Mean', 'Mode', 'Median', 'Range'], 2, ''],
  [1, 'Social work methods', 'Research', 'Who fills in a questionnaire?', ['The interviewer', 'The respondent', 'The supervisor', 'The observer'], 1, ''],
  [2, 'Child rights', 'Rights', 'Which Article makes education a fundamental right for children of 6 to 14 years?', ['Article 14', 'Article 19', 'Article 21A', 'Article 32'], 2, ''],
  [2, 'Child rights', 'Rights', 'The UN adopted the Convention on the Rights of the Child in which year?', ['1959', '1979', '1989', '1999'], 2, ''],
  [2, 'Child rights', 'Rights', 'What is the national child helpline number in India?', ['100', '108', '181', '1098'], 3, ''],
  [2, 'Child rights', 'Rights', 'The Right of Children to Free and Compulsory Education Act was passed in which year?', ['2002', '2005', '2009', '2014'], 2, ''],
];
const PENDING = [
  [0, 'Nutrition and health', 'Nutrition', 'Rickets in children is linked to the lack of which vitamin?', ['Vitamin A', 'Vitamin C', 'Vitamin D', 'Vitamin K'], 2, ''],
  [1, 'Laws', 'Acts and years', 'The Dowry Prohibition Act was passed in which year?', ['1951', '1961', '1971', '1981'], 1, ''],
  [1, 'Social work methods', 'Research', 'Which measure is the most frequent value?', ['Mean', 'Mode', 'Median', 'Variance'], 1, ''],
];

// A one-page PDF with plain lines of text.
export function samplePdf(lines) {
  const esc = (s) => s.replace(/[\\()]/g, '\\$&').replace(/’/g, "'").replace(/[^\x20-\x7e]/g, '');
  const text = `BT /F1 12 Tf 56 780 Td 20 TL ${lines.map((l, i) => `${i ? 'T* ' : '/F2 17 Tf '}(${esc(l)}) Tj${i ? '' : ' /F1 12 Tf'}`).join('\n')} ET`;
  const obj = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R/F2 6 0 R>>>>>>',
    `<</Length ${text.length}>>stream\n${text}\nendstream`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>', '<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold>>'];
  let out = '%PDF-1.4\n';
  const at = obj.map((o, i) => { const p = out.length; out += `${i + 1} 0 obj${o}endobj\n`; return p; }), x = out.length;
  return Buffer.from(`${out}xref\n0 ${obj.length + 1}\n0000000000 65535 f \n${at.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}trailer<</Size ${obj.length + 1}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`, 'latin1');
}

// Everything is made here first and saved in a few large steps, because the database may be far away.
function make() {
  let s = 20261222;
  const R = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const now = Date.now(), DAY = 864e5, ago = (d) => new Date(now - d * DAY).toISOString(), date = (d) => ago(-d).slice(0, 10);
  const t = { users: [], courses: [], subjects: [], files: [], classes: [], papers: [], questions: [], tests: [], test_questions: [], enrolments: [], devices: [], device_log: [], attempts: [], answers: [], doubts: [], views: [] };
  const add = (name, row) => { row.id = t[name].length + 1; t[name].push(row); return row.id; };
  const phone = () => `00000${String(10000 + Math.floor(R() * 89999))}`; // not a real number
  const who = {}, skill = { anjali: 0.86, rahul: 0.6, fathima: 0.5, arun: 0.68, sneha: 0.74, vivek: 0.5 };
  for (const [k, name, role] of people) who[k] = add('users', { role, name, email: mail(k), phone: role === 'student' ? phone() : '', active: true, must_change: false, created_at: ago(k === 'fathima' ? 1 : k === 'vivek' ? 3 : 45) });
  const learners = [['anjali', [0]], ['rahul', [1]], ['fathima', [2]], ['arun', [0]], ['sneha', [0, 2]]].map(([k, c]) => ({ id: who[k], c, p: skill[k], k }));
  OTHERS.forEach((name, i) => learners.push({ id: add('users', { role: 'student', name, email: `${name.toLowerCase().replace(' ', '.')}@demo.test`, phone: phone(), active: true, must_change: false, created_at: ago(4 + i * 2) }), c: [i % 3 === 2 ? 1 : i % 5 === 4 ? 2 : 0], p: 0.4 + R() * 0.5 }));

  const sub = {}, classes = [[], [], []];
  COURSES.forEach(([name, about, subjects], c) => {
    const cid = add('courses', { name, about, published: true });
    for (const [sname, list] of Object.entries(subjects)) {
      sub[`${c}${sname}`] = add('subjects', { course_id: cid, name: sname });
      list.forEach(([title, video, notes], i) => classes[c].push(add('classes', { subject_id: sub[`${c}${sname}`], title, source: video ? 'youtube' : 'none', video_ref: video, notes, free_notes: false, published: true, position: i, created_by: i % 2 ? who.lakshmi : who.thomas, created_at: ago(30 - i) })));
    }
  });
  add('classes', { subject_id: sub['0ICDS and schemes'], title: 'Role of the ICDS Supervisor', source: 'none', video_ref: '', notes: 'Draft notes. Add the video before showing this class.', free_notes: false, published: false, position: 5, created_by: who.thomas, created_at: ago(1) });

  const question = ([c, sname, topic, body, options, answer, explanation], status) => add('questions', { subject_id: sub[`${c}${sname}`], paper_id: null, topic, body, options, answer, explanation, status, created_by: who.thomas, reviewed_by: status === 'approved' ? who.lakshmi : null, created_at: ago(status === 'approved' ? 25 : 1) });
  const bank = Q.map((x) => question(x, 'approved'));
  PENDING.forEach((x) => question(x, 'pending'));
  const of = (c) => bank.filter((_, i) => Q[i][0] === c);

  // Each paper's questions come from its own subject, as the app expects.
  const paper = (c, sname, title, year, free, qs) => {
    const data = samplePdf([`${title}, ${year} (for the demo only)`, 'This is not a real exam paper.', '', ...qs.flatMap((i, n) => [`${n + 1}. ${Q[i][3]}`, ...[0, 2].map((k) => `     ${'ABCD'[k]}) ${Q[i][4][k]}      ${'ABCD'[k + 1]}) ${Q[i][4][k + 1]}`), ''])]);
    const file_id = add('files', { name: 'sample-paper.pdf', size: data.length, data: `\\x${data.toString('hex')}` });
    const id = add('papers', { subject_id: sub[`${c}${sname}`], title, year, file_id, free, published: true });
    for (const i of qs) t.questions[bank[i] - 1].paper_id = id;
    return id;
  };
  const p1 = [3, 4, 5, 6], p2 = [10, 11, 12, 13, 14];
  const paper1 = paper(0, 'Nutrition and health', 'Sample ICDS Supervisor paper', 2024, true, p1), paper2 = paper(1, 'Laws', 'Sample Probation Officer paper', 2023, false, p2);

  const test = (title, c, qs, x = {}) => { const id = add('tests', { course_id: c + 1, paper_id: null, title, minutes: 10, marks: 1, negative: 0, opens_at: null, closes_at: null, answers_after_close: false, retakes: false, free: false, published: true, ...x }); qs.forEach((qid, i) => t.test_questions.push({ test_id: id, question_id: qid, position: i + 1 })); return { id, c, qs, ...t.tests[id - 1] }; };
  const [icds, laws, cdpo] = [of(0), of(1), of(2)];
  const past = [[test('Child development: weekly test', 0, icds.slice(0, 7)), 16], [test('ICDS and schemes: quick test', 0, icds.slice(5)), 11], [test('Nutrition and health: weekly test', 0, icds.slice(3, 8)), 8], [test('Laws: weekly test', 1, laws.slice(0, 5), { negative: 0.25 }), 7], [test('Child rights: quick test', 2, cdpo), 6], [test('ICDS Supervisor: mock test 1', 0, icds, { minutes: 15, negative: 0.25 }), 4], [test('Social work methods: weekly test', 1, laws.slice(5), { retakes: true }), 2]];
  test('ICDS Supervisor: mock test 2', 0, icds.slice().reverse(), { minutes: 15, negative: 0.25, closes_at: ago(-3) });
  test('Probation Officer: mock test', 1, laws, { minutes: 15, negative: 0.25, closes_at: ago(-4) });
  test('CDPO: practice test', 2, cdpo.slice().reverse(), { retakes: true });
  test('Free practice test', 0, [icds[7], laws[3], cdpo[2], laws[7], icds[5]], { free: true, retakes: true });
  test('ICDS Supervisor: final mock', 0, icds, { minutes: 15, opens_at: ago(-5), closes_at: ago(-6), answers_after_close: true });
  test('Sample ICDS Supervisor paper, 2024', 0, p1.map((i) => bank[i]), { paper_id: paper1, free: true, retakes: true });
  test('Sample Probation Officer paper, 2023', 1, p2.map((i) => bank[i]), { paper_id: paper2, retakes: true });

  for (const [x, days] of past) for (const u of learners) {
    if (!u.c.includes(x.c) || u.k === 'fathima' || (!u.k && R() < 0.12)) continue;
    const start = new Date(`${ago(days).slice(0, 10)}T09:00:00+05:30`).getTime() + R() * DAY * 0.45, end = start + x.minutes * 60e3, done = start + x.minutes * 60e3 * (0.4 + R() * 0.5);
    let ok = 0, wrong = 0;
    const id = t.attempts.length + 1;
    for (const qid of x.qs) {
      if (R() < 0.05) continue;
      const right = t.questions[qid - 1].answer, hit = R() < u.p, choice = hit ? right : (right + 1 + Math.floor(R() * 3)) % 4;
      hit ? ok++ : wrong++;
      t.answers.push({ attempt_id: id, question_id: qid, choice });
    }
    add('attempts', { test_id: x.id, user_id: u.id, started_at: new Date(start).toISOString(), ends_at: new Date(end).toISOString(), submitted_at: new Date(done).toISOString(), score: ok * x.marks - wrong * x.negative, correct: ok, wrong, blank: x.qs.length - ok - wrong, left_screen: R() < 0.2 ? 1 + Math.floor(R() * 3) : 0 });
  }
  for (const u of learners) {
    for (const c of u.c) {
      t.enrolments.push({ user_id: u.id, course_id: c + 1, expires_on: date(u.k === 'arun' ? 6 : 150) });
      const n = u.k === 'fathima' ? 0 : u.k === 'anjali' ? 5 : u.k === 'rahul' ? 3 : Math.floor(R() * classes[c].length);
      classes[c].slice(0, n).forEach((class_id, i) => t.views.push({ user_id: u.id, class_id, done: true, at: ago(n - i) }));
    }
    if (!u.k) add('devices', { user_id: u.id, token_hash: sha(token()), kind: 'phone', label: 'Chrome on Android', created_at: ago(20), last_seen: ago(R() * 3) });
  }
  [[5, 'changed', 'Chrome on Android to Safari on iPhone', 1.2], [8, 'refused', 'Chrome on Windows', 0.6], [8, 'changed', 'Edge on Windows to Chrome on Windows', 2.4]].forEach(([i, event, detail, d]) => add('device_log', { user_id: learners[i].id, event, detail, at: ago(d) }));
  const doubt = (k, c, i, body, reply) => add('doubts', { user_id: typeof k === 'number' ? learners[k].id : who[k], class_id: classes[c][i], body, reply, replied_by: reply ? who.thomas : null, created_at: ago(reply ? 3 : 0.3), replied_at: reply ? ago(2.5) : null });
  doubt('anjali', 0, 2, 'How do I remember the order of Piaget’s stages?', 'Say it as a sentence: Some People Can Fly. Sensorimotor, Preoperational, Concrete operational, Formal operational.');
  doubt('rahul', 1, 1, 'What is the difference between the Board and the Committee?', 'The Juvenile Justice Board deals with children in conflict with law. The Child Welfare Committee deals with children in need of care and protection.');
  doubt('anjali', 0, 4, 'Can we get a chart of vitamins and deficiency diseases?', null);
  doubt('sneha', 2, 0, 'Is Article 21A asked often in the CDPO exam?', null);
  doubt(6, 0, 6, 'Does ICDS cover children above six years?', null);
  return t;
}

const COLS = { users: 0, courses: 0, subjects: 0, files: 0, classes: 0, papers: 0, questions: 0, tests: 0, test_questions: 0, enrolments: 0, devices: 0, device_log: 0, attempts: 0, answers: 0, doubts: 0, views: 0 };
export const resetDemo = () => enter(true, async () => {
  const t = make();
  await tx(async (run) => {
    await run('SELECT pg_advisory_xact_lock(724003)');
    if (!(await run(`SELECT 1 FROM settings WHERE k='is_demo'`)).length) throw new Error('This is not the demo database');
    await run(`TRUNCATE ${Object.keys(COLS).join(',')},sessions,login_codes,throttle RESTART IDENTITY CASCADE`);
    for (const name of Object.keys(COLS)) {
      const rows = t[name];
      if (!rows.length) continue;
      const keys = Object.keys(rows[0]).filter((k) => k !== 'id' || !['test_questions', 'answers', 'views', 'enrolments'].includes(name));
      await run(`INSERT INTO ${name} (${keys.join(',')}) ${keys.includes('id') ? 'OVERRIDING SYSTEM VALUE' : ''} SELECT ${keys.join(',')} FROM jsonb_populate_recordset(NULL::${name},$1::jsonb)`, [JSON.stringify(rows)]);
      if (keys.includes('id')) await run(`SELECT setval(pg_get_serial_sequence('${name}','id'),${rows.length})`);
    }
  });
});

// The link is kept only as a fingerprint, in the real app's settings.
const settings = (fn) => enter(false, fn);
export async function newDemoLink() {
  if (inDemo()) throw new Error('A demo link can only be made in the real app');
  await resetDemo();
  const key = token();
  await settings(() => q(`INSERT INTO settings (k,v) VALUES ('demo_link',$1) ON CONFLICT (k) DO UPDATE SET v=$1`, [JSON.stringify({ hash: sha(key), until: Date.now() + DAYS * 864e5 })]));
  return `${process.env.VERCEL ? 'https' : 'http'}://${DEMO_HOST}/open/${key}`;
}
export const stopDemo = () => settings(() => q(`DELETE FROM settings WHERE k='demo_link'`));
export async function demoLink() {
  const r = await settings(() => one(`SELECT v FROM settings WHERE k='demo_link'`));
  const v = r && JSON.parse(r.v);
  return v && v.until > Date.now() ? v : null;
}
export const personId = async (k) => people.some((p) => p[0] === k) ? one('SELECT id,role FROM users WHERE email=$1 AND active', [mail(k)]) : null;
