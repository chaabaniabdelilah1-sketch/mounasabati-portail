import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

// Same settings and same format as shopify/secrets.ts.
const COST = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const derive = (password: string, salt: Buffer) => new Promise<Buffer>((ok, ko) => scrypt(password.normalize('NFKC'), salt, 32, COST, (e, k) => (e ? ko(e) : ok(k))));
export const hashPassword = async (password: string) => { const salt = randomBytes(16); return `scrypt$${salt.toString('base64url')}$${(await derive(password, salt)).toString('base64url')}`; };
export const verifyPassword = async (password: string, stored: string) => {
  const [, salt, key] = stored.split('$');
  const got = await derive(password, salt ? Buffer.from(salt, 'base64url') : Buffer.alloc(16));
  return !!key && timingSafeEqual(got, Buffer.from(key, 'base64url'));
};
export const newToken = () => randomBytes(32).toString('base64url');
export const digest = async (s: string) => createHash('sha256').update(s).digest('hex');
