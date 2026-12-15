import { describe, expect, it } from 'vitest';
import { ApiError, callFunction } from './api';
import { formatInviteCode, formatRecoveryCode, passwordError, usernameError } from './validators';

const reply = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe('callFunction', () => {
  it('returns the parsed body on success', async () => {
    await expect(callFunction('login', {}, { fetchImpl: reply(200, { session: null }) })).resolves.toEqual({ session: null });
  });

  it('turns an error body into an ApiError with the Hebrew message and retry hint', async () => {
    const f = reply(429, { error: { code: 'locked', message_he: 'נסה מאוחר יותר', retry_after: 90 } });
    const err = await callFunction('login', {}, { fetchImpl: f }).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 429, code: 'locked', messageHe: 'נסה מאוחר יותר', retryAfter: 90 });
  });

  it('survives a non-JSON error page', async () => {
    const f = (async () => new Response('<html>bad gateway</html>', { status: 502 })) as unknown as typeof fetch;
    const err = (await callFunction('login', {}, { fetchImpl: f }).catch((e) => e)) as ApiError;
    expect(err).toMatchObject({ status: 502, code: 'server_error' });
    expect(err.messageHe).toMatch(/\S/);
  });

  it('reports a network failure with its own code', async () => {
    const f = (async () => {
      throw new TypeError('fetch failed');
    }) as unknown as typeof fetch;
    expect(await callFunction('login', {}, { fetchImpl: f }).catch((e) => e)).toMatchObject({ status: 0, code: 'network' });
  });

  it('sends the admin bearer token only when given', async () => {
    let seen: Headers | undefined;
    const f = (async (_u: string, init: RequestInit) => {
      seen = new Headers(init.headers);
      return new Response('{}', { status: 200 });
    }) as unknown as typeof fetch;
    await callFunction('admin-invites', {}, { fetchImpl: f, token: 't0k' });
    expect(seen?.get('authorization')).toBe('Bearer t0k');
    await callFunction('login', {}, { fetchImpl: f });
    expect(seen?.get('authorization')).toBeNull();
  });
});

describe('validators mirror the server rules', () => {
  it('usernames', () => {
    expect(usernameError('adir_7')).toBeNull();
    expect(usernameError('Adir ')).toBeNull(); // normalised to lower case and trimmed
    expect(usernameError('ab')).not.toBeNull();
    expect(usernameError('a-b-c')).not.toBeNull();
    expect(usernameError('x'.repeat(21))).not.toBeNull();
  });
  it('passwords: length in characters and in bytes, and not equal to the username', () => {
    expect(passwordError('correct horse 1')).toBeNull();
    expect(passwordError('short')).not.toBeNull();
    expect(passwordError('א'.repeat(40))).not.toBeNull(); // 80 bytes
    expect(passwordError('adir_7777', 'ADIR_7777')).not.toBeNull();
  });
  it('codes accept spaces, dashes and lower case', () => {
    expect(formatInviteCode('abcd efgh-jkmn')).toBe('ABCD-EFGH-JKMN');
    expect(formatInviteCode('abc')).toBeNull();
    expect(formatRecoveryCode('abcde-fghjk-mnpqr-stvwx')).toBe('ABCDE-FGHJK-MNPQR-STVWX');
  });
});
