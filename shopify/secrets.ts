import { sha256 } from '@noble/hashes/sha2.js';
import { scrypt } from '@noble/hashes/scrypt.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';

export const toBase64 = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 32_768) s += String.fromCharCode(...b.subarray(i, i + 32_768)); return btoa(s); };
export const fromBase64 = (s: string) => { const raw = atob(s), out = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i); return out; };
const toUrl = (b: Uint8Array) => toBase64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromUrl = (s: string) => fromBase64(s.replace(/-/g, '+').replace(/_/g, '/'));
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));

// Same settings and same format as server/passwords.ts, so accounts can move from one hosting to the other.
const derive = (password: string, salt: Uint8Array) => scrypt(utf8ToBytes(password.normalize('NFKC')), salt, { N: 32768, r: 8, p: 3, dkLen: 32, maxmem: 64 * 1024 * 1024 });
export const hashPassword = async (password: string) => { const salt = random(16); return `scrypt$${toUrl(salt)}$${toUrl(derive(password, salt))}`; };
export const verifyPassword = async (password: string, stored: string) => {
  const [, salt, key] = stored.split('$'), got = derive(password, salt ? fromUrl(salt) : new Uint8Array(16));
  if (!key) return false;
  const want = fromUrl(key);
  let diff = want.length ^ got.length;
  for (let i = 0; i < got.length; i++) diff |= got[i] ^ (want[i] ?? 0);
  return diff === 0;
};
export const newToken = () => toUrl(random(32));
export const digest = async (s: string) => bytesToHex(sha256(utf8ToBytes(s)));
