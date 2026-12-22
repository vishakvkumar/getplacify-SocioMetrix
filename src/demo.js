import { one, tx } from './db.js';

export const DEMO_COURSE = 'Demo course', DEMO_EMAIL = 'student@sociomatrix.test';
const SUBJECTS = {
  'Social work methods': [
    ['Sample class: social case work', 'Social case work is a method of helping one person or family at a time.\n\nThe worker studies the situation, makes an assessment, plans the help with the person, and reviews how it went.\n\nMary Richmond described this approach in her book Social Diagnosis, published in 1917.'],
    ['Sample class: social group work', 'Social group work helps people through a small group with a shared purpose.\n\nThe worker plans the group, guides its activities, and helps members support each other.'],
    ['Sample class: community organisation', 'Community organisation brings people together to understand a local need and act on it.\n\nThe worker supports local leaders and links the community with services.'],
  ],
  'Laws and schemes': [
    ['Sample class: the ICDS scheme', 'Integrated Child Development Services began on 2 October 1975.\n\nIt serves children under six years, and pregnant and nursing mothers, mainly through anganwadi centres.'],
    ['Sample class: laws to remember', 'Probation of Offenders Act: 1958.\n\nProtection of Children from Sexual Offences Act: 2012.\n\nWrite each act with its year on a card and test yourself every day.'],
  ],
};
const Q = [
  ['Laws and schemes', 'Schemes', 'In which year was the ICDS scheme launched in India?', ['1965', '1975', '1985', '1995'], 1, 'The scheme was launched on 2 October 1975.'],
  ['Social work methods', 'Case work', 'Who wrote the book Social Diagnosis?', ['Jane Addams', 'Mary Richmond', 'Gordon Hamilton', 'Helen Perlman'], 1, 'Mary Richmond published it in 1917.'],
  ['Laws and schemes', 'Laws', 'The Probation of Offenders Act was passed in which year?', ['1948', '1958', '1968', '1986'], 1, ''],
  ['Laws and schemes', 'Laws', 'The POCSO Act was passed in which year?', ['2005', '2009', '2012', '2015'], 2, ''],
];
const TESTS = [['Sample test', 10, 0, [0, 1, 2, 3]], ['Sample test: laws and schemes', 5, 0.25, [0, 2, 3]]];
export const demoStudent = () => one(`SELECT id FROM users WHERE email=$1 AND role='student'`, [DEMO_EMAIL]);

// Adds whatever sample content is missing, so it can be run again safely.
export const addDemo = (adminId) => tx(async (run) => {
  await run('SELECT pg_advisory_xact_lock(724002)');
  const get = async (find, args, add, vals) => ((await run(find, args))[0] || (await run(add, vals || args))[0]).id;
  const course = await get('SELECT id FROM courses WHERE name=$1', [DEMO_COURSE], `INSERT INTO courses (name,about,published) VALUES ($1,'Sample content for testing the app.',true) RETURNING id`);
  const subject = {};
  for (const [name, classes] of Object.entries(SUBJECTS)) {
    subject[name] = await get('SELECT id FROM subjects WHERE course_id=$1 AND name=$2', [course, name], 'INSERT INTO subjects (course_id,name) VALUES ($1,$2) RETURNING id');
    for (const [i, [title, notes]] of classes.entries()) await get('SELECT id FROM classes WHERE subject_id=$1 AND title=$2', [subject[name], title], 'INSERT INTO classes (subject_id,title,notes,published,position,created_by) VALUES ($1,$2,$3,true,$4,$5) RETURNING id', [subject[name], title, notes, i, adminId]);
  }
  for (const [title, minutes, negative, picks] of TESTS) {
    if ((await run('SELECT id FROM tests WHERE course_id=$1 AND title=$2', [course, title])).length) continue;
    const [t] = await run('INSERT INTO tests (course_id,title,minutes,negative,retakes,published) VALUES ($1,$2,$3,$4,true,true) RETURNING id', [course, title, minutes, negative]);
    for (const [i, n] of picks.entries()) {
      const [sub, topic, body, options, answer, why] = Q[n];
      const x = await get('SELECT q.id FROM questions q JOIN subjects s ON s.id=q.subject_id WHERE s.course_id=$1 AND q.body=$2 LIMIT 1', [course, body], `INSERT INTO questions (subject_id,topic,body,options,answer,explanation,status,created_by) VALUES ($1,$2,$3,$4::jsonb,$5,$6,'approved',$7) RETURNING id`, [subject[sub], topic, body, JSON.stringify(options), answer, why, adminId]);
      await run('INSERT INTO test_questions VALUES ($1,$2,$3)', [t.id, x, i + 1]);
    }
  }
  const user = await get('SELECT id FROM users WHERE email=$1', [DEMO_EMAIL], `INSERT INTO users (role,name,email,phone) VALUES ('student','Demo Student',$1,'0000000000') RETURNING id`);
  await run(`INSERT INTO enrolments VALUES ($1,$2,(now()+interval '90 days')::date) ON CONFLICT DO NOTHING`, [user, course]);
  return user;
});

export const removeDemo = () => tx(async (run) => {
  await run('DELETE FROM users WHERE email=$1', [DEMO_EMAIL]);
  const ids = (await run('SELECT id FROM courses WHERE name=$1', [DEMO_COURSE])).map((c) => c.id);
  await run('DELETE FROM tests WHERE course_id=ANY($1::int[])', [ids]);
  await run('DELETE FROM courses WHERE id=ANY($1::int[])', [ids]);
});
