// Pure validation and code helpers (no I/O): unit-tested in backend/supabase/tests/functions/rules.test.ts.

export const USERNAME_RE = /^[a-z0-9_]{3,20}$/;
export const RESERVED_USERNAMES = new Set([
  'admin', 'administrator', 'root', 'system', 'support', 'atlas', 'moderator', 'mod', 'null', 'undefined', 'anonymous', 'me',
]);
export const SYNTHETIC_DOMAIN = 'users.data-atlas.invalid';

// No 0/O/1/I/L: codes are read aloud and typed on phones.
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';

export function normalizeUsername(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().toLowerCase() : '';
}

export function validateUsername(u: string): string | null {
  if (!USERNAME_RE.test(u)) return 'invalid_username';
  if (RESERVED_USERNAMES.has(u)) return 'reserved_username';
  return null;
}

// bcrypt (used by GoTrue) ignores everything after 72 bytes, so refuse longer passwords instead of truncating silently.
export function validatePassword(p: unknown, username: string): string | null {
  if (typeof p !== 'string') return 'invalid_password';
  const bytes = new TextEncoder().encode(p).length;
  if (p.length < 8 || bytes > 72) return 'invalid_password';
  if (p.toLowerCase() === username) return 'weak_password';
  return null;
}

export function validateDisplayName(raw: unknown, fallback: string): string {
  // deno-lint-ignore no-control-regex
  const v = typeof raw === 'string' ? raw.replace(/[\u0000-\u001f\u007f]/g, '').trim() : '';
  return (v || fallback).slice(0, 40);
}

function randomIndex(n: number): number {
  // rejection sampling: unbiased index in [0, n)
  const limit = Math.floor(256 / n) * n;
  const buf = new Uint8Array(1);
  while (true) {
    crypto.getRandomValues(buf);
    if (buf[0] < limit) return buf[0] % n;
  }
}

export function randomCode(length: number, groupSize: number): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    if (i > 0 && i % groupSize === 0) out += '-';
    out += CODE_ALPHABET[randomIndex(CODE_ALPHABET.length)];
  }
  return out;
}

/** Invite code, 12 chars in 3 groups: XXXX-XXXX-XXXX (~58 bits). */
export const newInviteCode = () => randomCode(12, 4);
/** Recovery code, 20 chars in 4 groups: XXXXX-XXXXX-XXXXX-XXXXX (~98 bits). */
export const newRecoveryCode = () => randomCode(20, 5);

function regroup(raw: unknown, length: number, groupSize: number): string | null {
  if (typeof raw !== 'string') return null;
  const clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (clean.length !== length) return null;
  const groups: string[] = [];
  for (let i = 0; i < clean.length; i += groupSize) groups.push(clean.slice(i, i + groupSize));
  return groups.join('-');
}
export const normalizeInviteCode = (raw: unknown) => regroup(raw, 12, 4);
export const normalizeRecoveryCode = (raw: unknown) => regroup(raw, 20, 5);

export function randomHex(bytes: number): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Random sign-in alias for GoTrue. Never derived from the username (see ADR 0016). */
export const newAlias = () => `${randomHex(12)}@${SYNTHETIC_DOMAIN}`;

export async function sha256Hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** 16-char temporary password for admin resets (no ambiguous characters). */
export const newTemporaryPassword = () => randomCode(16, 4).replaceAll('-', '') + 'a';
