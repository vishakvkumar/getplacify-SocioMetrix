import { one, tx } from './db.js';

export const DEMO_COURSE = 'Demo course', DEMO_EMAIL = 'student@sociomatrix.test';
const QUESTIONS = [
  ['In which year was the ICDS scheme launched in India?', ['1965', '1975', '1985', '1995'], 1, 'The scheme was launched on 2 October 1975.'],
  ['Who wrote the book Social Diagnosis?', ['Jane Addams', 'Mary Richmond', 'Gordon Hamilton', 'Helen Perlman'], 1, 'Mary Richmond published it in 1917.'],
  ['The Probation of Offenders Act was passed in which year?', ['1948', '1958', '1968', '1986'], 1, ''],
  ['The POCSO Act was passed in which year?', ['2005', '2009', '2012', '2015'], 2, ''],
];
export const demoStudent = () => one(`SELECT id FROM users WHERE email=$1 AND role='student'`, [DEMO_EMAIL]);

export const addDemo = (adminId) => tx(async (run) => {
  await run('SELECT pg_advisory_xact_lock(724002)');
  const [old] = await run('SELECT id FROM users WHERE email=$1', [DEMO_EMAIL]);
  if (old) return old.id;
  const [c] = await run(`INSERT INTO courses (name,about,published) VALUES ($1,'Sample content for testing the app.',true) RETURNING id`, [DEMO_COURSE]);
  const [s] = await run(`INSERT INTO subjects (course_id,name) VALUES ($1,'Sample subject') RETURNING id`, [c.id]);
  await run(`INSERT INTO classes (subject_id,title,notes,published,created_by) VALUES ($1,'Sample class','These are sample class notes.\n\nYour name and phone number appear across notes, tests and papers.',true,$2)`, [s.id, adminId]);
  const [t] = await run(`INSERT INTO tests (course_id,title,minutes,retakes,published) VALUES ($1,'Sample test',10,true,true) RETURNING id`, [c.id]);
  for (const [i, [body, options, answer, why]] of QUESTIONS.entries()) {
    const [x] = await run(`INSERT INTO questions (subject_id,body,options,answer,explanation,status,created_by) VALUES ($1,$2,$3::jsonb,$4,$5,'approved',$6) RETURNING id`, [s.id, body, JSON.stringify(options), answer, why, adminId]);
    await run('INSERT INTO test_questions VALUES ($1,$2,$3)', [t.id, x.id, i + 1]);
  }
  const [u] = await run(`INSERT INTO users (role,name,email,phone) VALUES ('student','Demo Student',$1,'0000000000') RETURNING id`, [DEMO_EMAIL]);
  await run(`INSERT INTO enrolments VALUES ($1,$2,(now()+interval '90 days')::date)`, [u.id, c.id]);
  return u.id;
});

export const removeDemo = () => tx(async (run) => {
  await run('DELETE FROM users WHERE email=$1', [DEMO_EMAIL]);
  const ids = (await run('SELECT id FROM courses WHERE name=$1', [DEMO_COURSE])).map((c) => c.id);
  await run('DELETE FROM tests WHERE course_id=ANY($1::int[])', [ids]);
  await run('DELETE FROM courses WHERE id=ANY($1::int[])', [ids]);
});
