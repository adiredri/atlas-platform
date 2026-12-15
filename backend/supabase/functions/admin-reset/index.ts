// POST {username, new_password?} (admin only, Bearer access token) -> {temporary_password}
// Resets a friend's password. Without new_password a random temporary one is generated and returned once.
import { adminClient, clear, HttpError, json, requireAdmin, rpc, serve } from '../_shared/http.ts';
import { newTemporaryPassword, normalizeUsername, validatePassword } from '../_shared/rules.ts';

serve(async (body, req) => {
  const admin = adminClient();
  await requireAdmin(admin, req);
  const username = normalizeUsername(body.username);
  const id = await rpc<string | null>(admin, 'svc_find_user', { p_username: username });
  if (!id) throw new HttpError(404, 'not_found');
  const password = typeof body.new_password === 'string' ? body.new_password : newTemporaryPassword();
  const pErr = validatePassword(password, username);
  if (pErr) throw new HttpError(400, pErr);
  const res = await admin.auth.admin.updateUserById(id, { password });
  if (res.error) {
    console.error('admin reset failed', res.error.message);
    throw new HttpError(500, 'server_error');
  }
  await clear(admin, `login:u:${username}`);
  return json(200, { temporary_password: password });
});
