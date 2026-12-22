import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
const kdf = promisify(scrypt);

export const token = () => randomBytes(32).toString('base64url');
export const sha = (t) => createHash('sha256').update(String(t)).digest('hex');
export const loginCode = () => String(randomInt(0, 1e6)).padStart(6, '0');
export function randomText(n) {
  const set = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
  return Array.from({ length: n }, () => set[randomInt(set.length)]).join('');
}
export async function hashPassword(p) {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await kdf(p, salt, 64)).toString('hex')}`;
}
export async function checkPassword(p, stored) {
  const [salt, hash] = (stored || `${'0'.repeat(32)}:${'0'.repeat(128)}`).split(':');
  const got = await kdf(String(p), Buffer.from(salt, 'hex'), 64);
  return timingSafeEqual(got, Buffer.from(hash, 'hex')) && !!stored;
}
