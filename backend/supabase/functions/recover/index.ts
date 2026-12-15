// POST {username, recovery_code, new_password} -> {recovery_code}
// Sets a new password with the one-time recovery code shown at signup, and issues a new code.
import { adminClient, clear, clientIp, guard, hit, HttpError, json, rpc, serve } from '../_shared/http.ts';
import { newRecoveryCode, normalizeRecoveryCode, normalizeUsername, sha256Hex, timingSafeEqual, validatePassword } from '../_shared/rules.ts';

serve(async (body, req) => {
  const username = normalizeUsername(body.username);
  const code = normalizeRecoveryCode(body.recovery_code);
  const pErr = validatePassword(body.new_password, username);
  if (pErr) throw new HttpError(400, pErr);

  const admin = adminClient();
  const ip = clientIp(req);
  const userBucket = `recover:u:${username}`;
  const ipBucket = `recover:ip:${ip}`;
  await guard(admin, [userBucket, ipBucket]);

  const fail = async () => {
    await hit(admin, userBucket, 5, 3600, 3600);
    await hit(admin, ipBucket, 20, 3600, 3600);
    throw new HttpError(401, 'invalid_recovery');
  };

  if (!username || !code) return await fail();
  const rows = await rpc<{ user_id: string; code_hash: string }[]>(admin, 'svc_recovery_lookup', { p_username: username });
  const row = rows?.[0];
  // hash even when the user is unknown so the response time does not reveal which usernames exist
  const given = await sha256Hex(code);
  if (!row || !timingSafeEqual(given, row.code_hash)) return await fail();

  const updated = await admin.auth.admin.updateUserById(row.user_id, { password: body.new_password as string });
  if (updated.error) {
    console.error('updateUserById failed', updated.error.message);
    throw new HttpError(500, 'server_error');
  }
  const fresh = newRecoveryCode();
  await rpc(admin, 'svc_set_recovery', { p_user: row.user_id, p_hash: await sha256Hex(fresh) });
  await clear(admin, userBucket);
  await clear(admin, `login:u:${username}`);
  return json(200, { recovery_code: fresh });
});
