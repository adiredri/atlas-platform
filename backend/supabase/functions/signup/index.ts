// POST {username, password, invite_code, display_name?}
//   -> {session, recovery_code, user: {id, username}}
// Creates the account with the admin API (synthetic random alias email, already confirmed) and signs the user in.
import {
  adminClient, anonClient, clientIp, guard, hit, HttpError, json, rpc, serve, sessionPayload,
} from '../_shared/http.ts';
import {
  newAlias, newRecoveryCode, normalizeInviteCode, normalizeUsername, sha256Hex, validateDisplayName, validatePassword, validateUsername,
} from '../_shared/rules.ts';

serve(async (body, req) => {
  const username = normalizeUsername(body.username);
  const password = body.password;
  const invite = normalizeInviteCode(body.invite_code);

  const uErr = validateUsername(username);
  if (uErr) throw new HttpError(400, uErr);
  const pErr = validatePassword(password, username);
  if (pErr) throw new HttpError(400, pErr);
  const pw = password as string;

  const admin = adminClient();
  const ip = clientIp(req);
  // Every attempt counts: 10 signup attempts per hour per address, then a one hour lock.
  await guard(admin, [`signup:ip:${ip}`]);
  await hit(admin, `signup:ip:${ip}`, 10, 3600, 3600);

  if (!invite) throw new HttpError(403, 'invalid_invite');
  if (await rpc<string | null>(admin, 'svc_find_user', { p_username: username })) throw new HttpError(409, 'username_taken');

  const claim = await rpc<{ ok: boolean }>(admin, 'svc_claim_invite', { p_code: invite, p_username: username });
  if (!claim.ok) throw new HttpError(403, 'invalid_invite');

  const alias = newAlias();
  // GoTrue writes app_metadata in a second step, after the INSERT, so the guard trigger cannot see it. A one-time ticket
  // in user_metadata (written with the INSERT) is what lets this one user through; public GoTrue /signup has none.
  const ticket = await rpc<string>(admin, 'svc_issue_signup_ticket', { p_username: username });
  const created = await admin.auth.admin.createUser({
    email: alias,
    password: pw,
    email_confirm: true,
    // the database trigger refuses any auth user without a valid ticket, so GoTrue's public /signup stays closed
    user_metadata: { username, display_name: validateDisplayName(body.display_name, username), atlas_ticket: ticket },
  });
  if (created.error || !created.data.user) {
    await rpc(admin, 'svc_release_invite', { p_code: invite });
    console.error('createUser failed', created.error?.message);
    // a concurrent signup with the same username hits the unique index inside the trigger
    if (/duplicate|unique|already/i.test(created.error?.message ?? '')) throw new HttpError(409, 'username_taken');
    throw new HttpError(500, 'server_error');
  }
  const userId = created.data.user.id;

  const recovery = newRecoveryCode();
  try {
    await rpc(admin, 'svc_register_user', { p_user: userId, p_alias: alias, p_hash: await sha256Hex(recovery), p_code: invite });
  } catch (e) {
    await admin.auth.admin.deleteUser(userId);
    await rpc(admin, 'svc_release_invite', { p_code: invite });
    throw e;
  }

  const signedIn = await anonClient().auth.signInWithPassword({ email: alias, password: pw });
  if (signedIn.error || !signedIn.data.session) {
    console.error('post-signup sign-in failed', signedIn.error?.message);
    // the account exists; the client can still log in normally
    return json(201, { session: null, recovery_code: recovery, user: { id: userId, username } });
  }
  return json(201, { session: sessionPayload(signedIn.data.session), recovery_code: recovery, user: { id: userId, username } });
});
