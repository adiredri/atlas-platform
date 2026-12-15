// POST {action: 'list'} | {action: 'create', count?, max_uses?, expires_days?, note?} | {action: 'revoke', code}
// (admin only, Bearer access token)
import { adminClient, HttpError, json, requireAdmin, rpc, serve } from '../_shared/http.ts';
import { newInviteCode, normalizeInviteCode } from '../_shared/rules.ts';

const int = (v: unknown, min: number, max: number, dflt: number) =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : dflt;

serve(async (body, req) => {
  const admin = adminClient();
  const adminId = await requireAdmin(admin, req);
  switch (body.action) {
    case 'list':
      return json(200, { invites: await rpc(admin, 'svc_list_invites') });
    case 'create': {
      const count = int(body.count, 1, 20, 1);
      const maxUses = int(body.max_uses, 1, 100, 1);
      const days = int(body.expires_days, 1, 365, 0);
      const note = typeof body.note === 'string' ? body.note.slice(0, 120) : null;
      const expiresAt = days > 0 ? new Date(Date.now() + days * 86400_000).toISOString() : null;
      const codes: string[] = [];
      for (let i = 0; i < count; i++) {
        const code = newInviteCode();
        await rpc(admin, 'svc_insert_invite', {
          p_code: code, p_by: adminId, p_max_uses: maxUses, p_expires_at: expiresAt, p_note: note, p_grants_admin: false, p_reserved: null,
        });
        codes.push(code);
      }
      return json(201, { codes });
    }
    case 'revoke': {
      const code = normalizeInviteCode(body.code);
      if (!code) throw new HttpError(400, 'invalid_invite');
      await rpc(admin, 'svc_revoke_invite', { p_code: code });
      return json(200, { ok: true });
    }
    default:
      throw new HttpError(400, 'invalid_json');
  }
});
