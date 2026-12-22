import { q, one, tx } from './db.js';

export const OPEN = `(t.opens_at IS NULL OR t.opens_at<=now()) AND (t.closes_at IS NULL OR t.closes_at>now())`;

export async function score(attemptId, run) {
  const [r] = await run(`SELECT t.marks,t.negative,count(*)::int n,count(a.choice)::int done,count(*) FILTER (WHERE a.choice=qu.answer)::int ok
    FROM attempts at JOIN tests t ON t.id=at.test_id JOIN test_questions tq ON tq.test_id=t.id JOIN questions qu ON qu.id=tq.question_id
    LEFT JOIN answers a ON a.attempt_id=at.id AND a.question_id=qu.id WHERE at.id=$1 GROUP BY t.id`, [attemptId]);
  const wrong = r.done - r.ok;
  await run(`UPDATE attempts SET score=$2,correct=$3,wrong=$4,blank=$5,submitted_at=COALESCE(submitted_at,LEAST(now(),ends_at)) WHERE id=$1`,
    [attemptId, r.ok * r.marks - wrong * r.negative, r.ok, wrong, r.n - r.done]);
}
export const finish = (id) => tx(async (run) => {
  const [a] = await run('SELECT submitted_at FROM attempts WHERE id=$1 FOR UPDATE', [id]);
  if (a && !a.submitted_at) await score(id, run);
});
// Marks tests whose time ran out while the student was away.
export async function sweep(where, id) {
  const late = await q(`SELECT id FROM attempts WHERE submitted_at IS NULL AND ends_at<=now() AND ${where}=$1`, [id]);
  for (const a of late) await finish(a.id);
}
export async function regrade(testId) {
  const all = await q('SELECT id FROM attempts WHERE test_id=$1 AND submitted_at IS NOT NULL', [testId]);
  for (const a of all) await tx((run) => score(a.id, run));
  return all.length;
}
export async function saveAnswer(attemptId, userId, questionId, choice) {
  return tx(async (run) => {
    const [a] = await run(`SELECT a.submitted_at,a.ends_at+interval '3 seconds'>now() live,jsonb_array_length(qu.options) n FROM attempts a
      JOIN test_questions tq ON tq.test_id=a.test_id AND tq.question_id=$3 JOIN questions qu ON qu.id=tq.question_id WHERE a.id=$1 AND a.user_id=$2 FOR UPDATE OF a`, [attemptId, userId, questionId]);
    if (!a) return 'missing';
    if (a.submitted_at || !a.live) return 'over';
    if (choice === null) await run('DELETE FROM answers WHERE attempt_id=$1 AND question_id=$2', [attemptId, questionId]);
    else if (Number.isInteger(choice) && choice >= 0 && choice < a.n) await run(`INSERT INTO answers VALUES ($1,$2,$3) ON CONFLICT (attempt_id,question_id) DO UPDATE SET choice=$3`, [attemptId, questionId, choice]);
    else return 'bad';
    return 'ok';
  });
}
export async function start(test, userId) {
  return tx(async (run) => {
    await run('SELECT id FROM users WHERE id=$1 FOR UPDATE', [userId]);
    const past = await run('SELECT id,submitted_at FROM attempts WHERE test_id=$1 AND user_id=$2', [test.id, userId]);
    const open = past.find((p) => !p.submitted_at);
    if (open) return open.id;
    if (past.length && !test.retakes) return null;
    const [a] = await run(`INSERT INTO attempts (test_id,user_id,ends_at) SELECT id,$2,LEAST(now()+minutes*interval '1 minute',COALESCE(closes_at,'infinity')) FROM tests WHERE id=$1 RETURNING id`, [test.id, userId]);
    return a.id;
  });
}
export const answersOpen = (a) => !a.answers_after_close || !a.closes_at || new Date(a.closes_at) <= new Date();
export const review = (attemptId) => q(`SELECT qu.id,qu.topic,qu.body,qu.options,qu.answer,qu.explanation,a.choice FROM attempts at JOIN test_questions tq ON tq.test_id=at.test_id
  JOIN questions qu ON qu.id=tq.question_id LEFT JOIN answers a ON a.attempt_id=at.id AND a.question_id=qu.id WHERE at.id=$1 ORDER BY tq.position`, [attemptId]);
export { one };
