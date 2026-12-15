// Admin inbox for the gaps notebook (WS-Q). Admin only (Bearer access token); everything goes through svc_gap_* functions.
//   POST {action: 'list', status?}                              -> {items}
//   POST {action: 'set_status', id, status, note?, ref?}        -> {changed}   status: sent | in_progress | added | rejected
//   POST {action: 'merge', ids: string[], target}               -> {changed}   groups duplicates under `target`
//   POST {action: 'unmerge', ids: string[]}                     -> {changed}
import { adminClient, HttpError, json, requireAdmin, rpc, serve } from '../_shared/http.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATUSES = ['sent', 'in_progress', 'added', 'rejected'];

const uuid = (v: unknown): string => {
  if (typeof v !== 'string' || !UUID.test(v)) throw new HttpError(400, 'invalid_request');
  return v.toLowerCase();
};
const uuids = (v: unknown): string[] => {
  if (!Array.isArray(v) || v.length === 0 || v.length > 50) throw new HttpError(400, 'invalid_request');
  return v.map(uuid);
};
const text = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

/** The SQL functions raise short codes for bad input; turn them into 400s instead of leaking a 500. */
async function call<T>(admin: ReturnType<typeof adminClient>, fn: string, args: Record<string, unknown>): Promise<T> {
  try {
    return await rpc<T>(admin, fn, args);
  } catch (e) {
    const m = e instanceof Error ? e.message : '';
    if (/invalid_status|invalid_target|too_many/.test(m)) throw new HttpError(400, 'invalid_request');
    throw e;
  }
}

serve(async (body, req) => {
  const admin = adminClient();
  await requireAdmin(admin, req);
  switch (body.action) {
    case 'list': {
      const status = body.status === undefined || body.status === null ? null : String(body.status);
      if (status !== null && !STATUSES.includes(status)) throw new HttpError(400, 'invalid_request');
      return json(200, { items: await call(admin, 'svc_gap_list', { p_status: status }) });
    }
    case 'set_status': {
      const status = String(body.status ?? '');
      if (!STATUSES.includes(status)) throw new HttpError(400, 'invalid_request');
      const changed = await call<number>(admin, 'svc_gap_set_status', {
        p_id: uuid(body.id), p_status: status, p_note: text(body.note, 500), p_ref: text(body.ref, 200),
      });
      return json(200, { changed });
    }
    case 'merge':
      return json(200, { changed: await call<number>(admin, 'svc_gap_merge', { p_ids: uuids(body.ids), p_target: uuid(body.target) }) });
    case 'unmerge':
      return json(200, { changed: await call<number>(admin, 'svc_gap_unmerge', { p_ids: uuids(body.ids) }) });
    default:
      throw new HttpError(400, 'invalid_json');
  }
});
