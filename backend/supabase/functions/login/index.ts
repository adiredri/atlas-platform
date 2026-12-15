// POST {username, password} -> {session}
// Password sign-in with a real lockout: 10 failures per username lock it for 15 minutes; 30 failures per address likewise.
// Signing in through this function is the only practical path because the GoTrue alias email is random and private.
import { adminClient, anonClient, clear, clientIp, guard, hit, HttpError, json, rpc, serve, sessionPayload } from '../_shared/http.ts';
import { normalizeUsername } from '../_shared/rules.ts';

serve(async (body, req) => {
  const username = normalizeUsername(body.username);
  const password = typeof body.password === 'string' ? body.password : '';
  if (!username || username.length > 20 || !password || password.length > 200) throw new HttpError(401, 'invalid_credentials');

  const admin = adminClient();
  const ip = clientIp(req);
  const userBucket = `login:u:${username}`;
  const ipBucket = `login:ip:${ip}`;
  await guard(admin, [userBucket, ipBucket]);

  const alias = await rpc<string | null>(admin, 'svc_login_alias', { p_username: username });
  if (!alias) {
    await hit(admin, ipBucket, 30, 900, 900);
    throw new HttpError(401, 'invalid_credentials');
  }

  const res = await anonClient().auth.signInWithPassword({ email: alias, password });
  if (res.error || !res.data.session) {
    const wait = await hit(admin, userBucket, 10, 900, 900);
    await hit(admin, ipBucket, 30, 900, 900);
    if (wait > 0) throw new HttpError(429, 'locked', { retry_after: wait });
    throw new HttpError(401, 'invalid_credentials');
  }
  await clear(admin, userBucket);
  return json(200, { session: sessionPayload(res.data.session) });
});
