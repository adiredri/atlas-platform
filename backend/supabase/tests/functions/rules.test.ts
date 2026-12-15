// Unit tests for the pure helpers. Run: deno test --allow-none backend/supabase/tests/functions/rules.test.ts
import { assert, assertEquals, assertNotEquals } from 'jsr:@std/assert@1';
import {
  newAlias, newInviteCode, newRecoveryCode, normalizeInviteCode, normalizeRecoveryCode, normalizeUsername, sha256Hex, timingSafeEqual,
  validateDisplayName, validatePassword, validateUsername,
} from '../../functions/_shared/rules.ts';

Deno.test('username: normalised and validated', () => {
  assertEquals(normalizeUsername('  Adir_7 '), 'adir_7');
  assertEquals(normalizeUsername(42), '');
  assertEquals(validateUsername('adir'), null);
  assertEquals(validateUsername('ab'), 'invalid_username');
  assertEquals(validateUsername('a'.repeat(21)), 'invalid_username');
  assertEquals(validateUsername('has space'), 'invalid_username');
  assertEquals(validateUsername('שלום'), 'invalid_username');
  assertEquals(validateUsername('admin'), 'reserved_username');
});

Deno.test('password: 8 chars minimum, 72 bytes maximum, not the username', () => {
  assertEquals(validatePassword('12345678', 'adir'), null);
  assertEquals(validatePassword('1234567', 'adir'), 'invalid_password');
  assertEquals(validatePassword('x'.repeat(73), 'adir'), 'invalid_password');
  assertEquals(validatePassword('ש'.repeat(37), 'adir'), 'invalid_password'); // 74 bytes
  assertEquals(validatePassword('ADIRADIR', 'adiradir'), 'weak_password');
  assertEquals(validatePassword(undefined, 'adir'), 'invalid_password');
});

Deno.test('display name: strips control characters, falls back, caps at 40', () => {
  assertEquals(validateDisplayName('  Adir\u0000  ', 'adir'), 'Adir');
  assertEquals(validateDisplayName('', 'adir'), 'adir');
  assertEquals(validateDisplayName('x'.repeat(100), 'adir').length, 40);
});

Deno.test('invite and recovery codes: shape, alphabet, normalisation', () => {
  const invite = newInviteCode();
  assert(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(invite), invite);
  assert(!/[01OIL]/.test(invite), 'ambiguous characters');
  assertEquals(normalizeInviteCode(invite.toLowerCase().replaceAll('-', ' ')), invite);
  assertEquals(normalizeInviteCode('too-short'), null);
  const recovery = newRecoveryCode();
  assert(/^([A-Z2-9]{5}-){3}[A-Z2-9]{5}$/.test(recovery), recovery);
  assertEquals(normalizeRecoveryCode(recovery.replaceAll('-', '').toLowerCase()), recovery);
  assertNotEquals(newRecoveryCode(), newRecoveryCode());
});

Deno.test('alias: random, synthetic, never derived from the username', () => {
  const a = newAlias();
  assert(/^[0-9a-f]{24}@users\.data-atlas\.invalid$/.test(a), a);
  assertNotEquals(a, newAlias());
});

Deno.test('hashing: sha256 hex and constant-time compare', async () => {
  assertEquals(await sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert(timingSafeEqual('abc', 'abc'));
  assert(!timingSafeEqual('abc', 'abd'));
  assert(!timingSafeEqual('abc', 'ab'));
});
