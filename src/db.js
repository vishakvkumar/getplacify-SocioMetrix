import { AsyncLocalStorage } from 'node:async_hooks';
// PostgreSQL when DATABASE_URL is set; otherwise PGlite, the same database kept in ./data.
import { mkdirSync } from 'node:fs';
import { hashPassword, randomText } from './crypto.js';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  role TEXT NOT NULL CHECK (role IN ('student','faculty','admin')),
  name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, phone TEXT NOT NULL DEFAULT '',
  pass_hash TEXT, must_change BOOLEAN NOT NULL DEFAULT false, active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS login_codes (
  id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, user_id INT NOT NULL REFERENCES users ON DELETE CASCADE,
  code_hash TEXT NOT NULL, tries INT NOT NULL DEFAULT 0, expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS devices (
  id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, user_id INT NOT NULL REFERENCES users ON DELETE CASCADE,
  token_hash TEXT NOT NULL, kind TEXT NOT NULL, label TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), last_seen TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS device_log (
  id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, user_id INT NOT NULL REFERENCES users ON DELETE CASCADE,
  event TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '', at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY, user_id INT NOT NULL REFERENCES users ON DELETE CASCADE,
  device_id INT REFERENCES devices ON DELETE CASCADE,
  last_seen TIMESTAMPTZ NOT NULL DEFAULT now(), expires_at TIMESTAMPTZ NOT NULL);
CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS throttle (k TEXT PRIMARY KEY, n INT NOT NULL, reset_at TIMESTAMPTZ NOT NULL);
CREATE TABLE IF NOT EXISTS files (
  id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, name TEXT NOT NULL, size INT NOT NULL, data BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS courses (
  id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, name TEXT NOT NULL, about TEXT NOT NULL DEFAULT '',
  published BOOLEAN NOT NULL DEFAULT false);
CREATE TABLE IF NOT EXISTS subjects (
  id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, course_id INT NOT NULL REFERENCES courses ON DELETE CASCADE, name TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS enrolments (
  user_id INT NOT NULL REFERENCES users ON DELETE CASCADE, course_id INT NOT NULL REFERENCES courses ON DELETE CASCADE,
  expires_on DATE NOT NULL, PRIMARY KEY (user_id, course_id));
CREATE TABLE IF NOT EXISTS classes (
  id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, subject_id INT NOT NULL REFERENCES subjects ON DELETE CASCADE,
  title TEXT NOT NULL, source TEXT NOT NULL DEFAULT 'none' CHECK (source IN ('none','youtube','protected')),
  video_ref TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '', file_id INT REFERENCES files ON DELETE SET NULL,
  free_notes BOOLEAN NOT NULL DEFAULT false, published BOOLEAN NOT NULL DEFAULT false, position INT NOT NULL DEFAULT 0,
  created_by INT REFERENCES users ON DELETE SET NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS papers (
  id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, subject_id INT NOT NULL REFERENCES subjects ON DELETE CASCADE,
  title TEXT NOT NULL, year INT NOT NULL, file_id INT REFERENCES files ON DELETE SET NULL,
  free BOOLEAN NOT NULL DEFAULT false, published BOOLEAN NOT NULL DEFAULT false);
CREATE TABLE IF NOT EXISTS questions (
  id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, subject_id INT NOT NULL REFERENCES subjects ON DELETE CASCADE,
  paper_id INT REFERENCES papers ON DELETE SET NULL, topic TEXT NOT NULL DEFAULT '', body TEXT NOT NULL, options JSONB NOT NULL,
  answer INT NOT NULL, explanation TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved')),
  created_by INT REFERENCES users ON DELETE SET NULL, reviewed_by INT REFERENCES users ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS tests (
  id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, course_id INT NOT NULL REFERENCES courses ON DELETE CASCADE,
  paper_id INT REFERENCES papers ON DELETE SET NULL, title TEXT NOT NULL, minutes INT NOT NULL,
  marks DOUBLE PRECISION NOT NULL DEFAULT 1, negative DOUBLE PRECISION NOT NULL DEFAULT 0,
  opens_at TIMESTAMPTZ, closes_at TIMESTAMPTZ, answers_after_close BOOLEAN NOT NULL DEFAULT false,
  retakes BOOLEAN NOT NULL DEFAULT false, free BOOLEAN NOT NULL DEFAULT false, published BOOLEAN NOT NULL DEFAULT false);
CREATE TABLE IF NOT EXISTS test_questions (
  test_id INT NOT NULL REFERENCES tests ON DELETE CASCADE, question_id INT NOT NULL REFERENCES questions ON DELETE RESTRICT,
  position INT NOT NULL, PRIMARY KEY (test_id, question_id));
CREATE TABLE IF NOT EXISTS attempts (
  id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, test_id INT NOT NULL REFERENCES tests ON DELETE CASCADE,
  user_id INT NOT NULL REFERENCES users ON DELETE CASCADE, started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at TIMESTAMPTZ NOT NULL, submitted_at TIMESTAMPTZ, score DOUBLE PRECISION, correct INT, wrong INT, blank INT,
  left_screen INT NOT NULL DEFAULT 0);
CREATE UNIQUE INDEX IF NOT EXISTS one_open_attempt ON attempts (test_id, user_id) WHERE submitted_at IS NULL;
CREATE TABLE IF NOT EXISTS answers (
  attempt_id INT NOT NULL REFERENCES attempts ON DELETE CASCADE, question_id INT NOT NULL REFERENCES questions ON DELETE CASCADE,
  choice INT NOT NULL, PRIMARY KEY (attempt_id, question_id));
CREATE TABLE IF NOT EXISTS doubts (
  id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, user_id INT NOT NULL REFERENCES users ON DELETE CASCADE,
  class_id INT NOT NULL REFERENCES classes ON DELETE CASCADE, body TEXT NOT NULL, reply TEXT,
  replied_by INT REFERENCES users ON DELETE SET NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), replied_at TIMESTAMPTZ);
CREATE TABLE IF NOT EXISTS views (
  user_id INT NOT NULL REFERENCES users ON DELETE CASCADE, class_id INT NOT NULL REFERENCES classes ON DELETE CASCADE,
  done BOOLEAN NOT NULL DEFAULT false, at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (user_id, class_id));
`;

export const TEST_ADMIN = 'test-admin@sociomatrix.test'; // has no password, so it works only with one-click test login

// The meeting demo has its own address and its own tables. Each request says which one it belongs to.
export const DEMO_HOST = process.env.DEMO_HOST || 'sociomatrix-demo.vercel.app';
const side = new AsyncLocalStorage();
export const enter = (demo, fn) => side.run({ demo }, fn);
export const inDemo = () => !!side.getStore()?.demo;

const ready = {};
async function open(demo) {
  // Neon's shared address cannot switch tables per connection, so the demo uses the direct one.
  const url = demo ? process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL : process.env.DATABASE_URL || process.env.POSTGRES_URL;
  let api;
  if (url) {
    const { default: pg } = await import('pg');
    const pool = new pg.Pool({ connectionString: url, max: demo ? 3 : 5, ...(demo ? { options: '-c search_path=demo' } : {}) });
    const run = (c) => async (sql, args = []) => (await c.query(sql, args)).rows;
    api = {
      q: run(pool),
      async tx(fn) {
        const c = await pool.connect();
        try {
          await c.query('BEGIN');
          const out = await fn(run(c));
          await c.query('COMMIT');
          return out;
        } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); }
      },
      schema: () => api.tx(async (q) => { await q('SELECT pg_advisory_xact_lock(724001)'); if (demo) await q('CREATE SCHEMA IF NOT EXISTS demo'); await q(SCHEMA); }),
    };
  } else {
    if (process.env.VERCEL) throw new Error('DATABASE_URL is not set. Connect a Postgres database to this project in Vercel, then redeploy.');
    const { PGlite } = await import('@electric-sql/pglite');
    const base = process.env.DATA_DIR || './data', dir = demo && base !== 'memory' ? `${base}/demo` : base;
    if (dir !== 'memory') mkdirSync(dir, { recursive: true });
    const lite = dir === 'memory' ? new PGlite() : new PGlite(`${dir}/db`);
    const run = (c) => async (sql, args = []) => (await c.query(sql, args)).rows;
    api = { q: run(lite), tx: (fn) => lite.transaction((t) => fn(run(t))), schema: () => lite.exec(SCHEMA) };
  }
  await api.schema();
  if (demo) await api.q(`INSERT INTO settings (k,v) VALUES ('is_demo','1') ON CONFLICT DO NOTHING`);
  else await firstRun(api);
  return api;
}

// Creates the first admin. With no ADMIN_PASSWORD, a temporary one is made and written to the private server log.
// Until that admin has chosen their own password, each new deployment makes a fresh one, in case the log has expired.
async function firstRun({ q }) {
  if (process.env.VERCEL_ENV === 'preview') return; // the public deployment owns the first admin
  const email = (process.env.ADMIN_EMAIL || 'admin@sociomatrix.test').toLowerCase().trim();
  const given = process.env.ADMIN_PASSWORD, build = process.env.VERCEL_DEPLOYMENT_ID || 'local';
  const [{ n, waiting }] = await q(`SELECT count(*)::int n, count(*) FILTER (WHERE email=$1 AND must_change)::int waiting FROM users WHERE role='admin' AND email<>$2`, [email, TEST_ADMIN]);
  if (n && !(n === 1 && waiting && !given)) return;
  const [mine] = await q(`INSERT INTO settings (k,v) VALUES ('first_admin_build',$1) ON CONFLICT (k) DO UPDATE SET v=$1 WHERE settings.v<>$1 RETURNING k`, [build]);
  if (!mine) return;
  const password = given || randomText(14);
  await q(`INSERT INTO users (role,name,email,pass_hash,must_change) VALUES ('admin','Admin',$1,$2,true) ON CONFLICT (email) DO UPDATE SET pass_hash=$2 WHERE users.role='admin' AND users.must_change`, [email, await hashPassword(password)]);
  if (!given) console.log(`FIRST ADMIN LOGIN  email: ${email}  temporary password: ${password}`);
  if (n) return;
  await q(`INSERT INTO courses (name, about) SELECT * FROM (VALUES
    ('ICDS Supervisor','Coaching for the ICDS Supervisor exam.'),
    ('Probation Officer','Coaching for the Probation Officer exam.'),
    ('Child Development Project Officer','Coaching for the CDPO exam.')) v WHERE NOT EXISTS (SELECT 1 FROM courses)`);
}

const db = () => {
  const s = side.getStore();
  // A mix-up must stop here, never write demo data into the real tables.
  if (!s && process.env.VERCEL) throw new Error('No database was chosen for this request');
  const k = s?.demo ? 'demo' : 'main';
  return (ready[k] ??= open(k === 'demo').catch((e) => { delete ready[k]; throw e; }));
};
export const q = async (sql, args) => (await db()).q(sql, args);
export const one = async (sql, args) => (await q(sql, args))[0];
export const tx = async (fn) => (await db()).tx(fn);
