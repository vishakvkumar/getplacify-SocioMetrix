import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
const run = async (port, env, fn) => {
  const e = { ...process.env, DATA_DIR: 'memory', PORT: port, ADMIN_EMAIL: 'boss@test.in', ADMIN_PASSWORD: 'first-password', ...env };
  delete e.DATABASE_URL; delete e.POSTGRES_URL;
  const p = spawn(process.execPath, ['server.js'], { env: e });
  try { await new Promise((ok, no) => { p.stdout.once('data', ok); p.once('exit', no); }); await fn(`http://localhost:${port}`); } finally { p.kill(); }
};
const post = (base, who) => fetch(`${base}/test-login/${who}`, { method: 'POST', headers: { origin: base }, redirect: 'manual' });
test('one-click login works in test mode', () => run(3981, { TEST_LOGIN: '1' }, async (base) => {
  assert.match(await (await fetch(`${base}/staff/login`)).text(), /Enter as admin/);
  for (const [who, home] of [['admin', '/staff'], ['student', '/']]) {
    const r = await post(base, who);
    assert.equal(r.headers.get('location'), home);
    const cookie = r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    assert.equal((await fetch(base + home, { headers: { cookie }, redirect: 'manual' })).status, 200);
  }
}));
test('one-click login does not exist normally', () => run(3982, { TEST_LOGIN: '' }, async (base) => {
  assert.doesNotMatch(await (await fetch(`${base}/staff/login`)).text(), /Enter as/);
  assert.equal((await post(base, 'admin')).status, 404);
}));
