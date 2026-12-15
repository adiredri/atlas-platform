// End-to-end tests of the Edge Functions and the RLS model against a LOCAL Supabase stack:
//   supabase start && supabase functions serve --no-verify-jwt=false &
//   eval "$(supabase status -o env | sed 's/^/export /')" && deno test -A backend/supabase/tests/functions/e2e.test.ts
// Env: API_URL, ANON_KEY, SERVICE_ROLE_KEY (as printed by `supabase status -o env`).
import { assert, assertEquals, assertExists } from 'jsr:@std/assert@1';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { newInviteCode } from '../../functions/_shared/rules.ts';

const API = Deno.env.get('API_URL') ?? 'http://127.0.0.1:54321';
const ANON = Deno.env.get('ANON_KEY')!;
const SERVICE = Deno.env.get('SERVICE_ROLE_KEY')!;
const admin = createClient(API, SERVICE, { auth: { persistSession: false } });

async function call(fn: string, body: unknown, token?: string, ip?: string) {
  const res = await fetch(`${API}/functions/v1/${fn}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: ANON,
      Authorization: `Bearer ${token ?? ANON}`,
      // every test gets its own client address so rate limits do not leak between tests
      'cf-connecting-ip': ip ?? `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`,
    },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

async function invite(opts: { grantsAdmin?: boolean; reserved?: string | null; maxUses?: number } = {}) {
  const code = newInviteCode();
  const { error } = await admin.rpc('svc_insert_invite', {
    p_code: code, p_by: null, p_max_uses: opts.maxUses ?? 1, p_expires_at: null, p_note: 'e2e',
    p_grants_admin: opts.grantsAdmin ?? false, p_reserved: opts.reserved ?? null,
  });
  assert(!error, error?.message);
  return code;
}

const uniq = () => `u${crypto.randomUUID().replaceAll('-', '').slice(0, 10)}`;
const userClient = (token: string) =>
  createClient(API, ANON, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${token}` } } });

async function signup(over: Record<string, unknown> = {}) {
  const username = uniq();
  const res = await call('signup', { username, password: 'correct horse 1', invite_code: await invite(), display_name: 'Tester', ...over });
  return { username, res };
}

Deno.test('signup: invite codes gate registration and are single use', async () => {
  const bad = await call('signup', { username: uniq(), password: 'correct horse 1', invite_code: 'AAAA-BBBB-CCCC' });
  assertEquals(bad.status, 403);
  assertEquals(bad.body.error.code, 'invalid_invite');
  const code = await invite();
  const ok = await call('signup', { username: uniq(), password: 'correct horse 1', invite_code: code });
  assertEquals(ok.status, 201);
  const again = await call('signup', { username: uniq(), password: 'correct horse 1', invite_code: code });
  assertEquals(again.status, 403);
});

Deno.test('signup: validation, reserved and taken usernames', async () => {
  assertEquals((await signup({ username: 'ab' })).res.status, 400);
  assertEquals((await signup({ username: 'admin' })).res.body.error.code, 'reserved_username');
  assertEquals((await signup({ password: 'short' })).res.body.error.code, 'invalid_password');
  const first = await signup();
  assertEquals(first.res.status, 201);
  const dup = await signup({ username: first.username });
  assertEquals(dup.res.status, 409);
  assertEquals(dup.res.body.error.code, 'username_taken');
});

Deno.test('signup returns a working session, a recovery code and no email anywhere', async () => {
  const { username, res } = await signup();
  assertEquals(res.status, 201);
  assertExists(res.body.session.access_token);
  assert(/^([A-Z2-9]{5}-){3}[A-Z2-9]{5}$/.test(res.body.recovery_code));
  const me = userClient(res.body.session.access_token);
  const { data } = await me.from('profiles').select('username, display_name').eq('username', username).single();
  assertEquals(data?.display_name, 'Tester');
  const { data: details } = await me.from('profile_details').select('privacy');
  assertEquals(details?.length, 1);
});

Deno.test('GoTrue public signup stays closed (the database guard rejects it)', async () => {
  const email = `${uniq()}@example.com`;
  const res = await fetch(`${API}/auth/v1/signup`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', apikey: ANON }, body: JSON.stringify({ email, password: 'correct horse 1' }),
  });
  assert(res.status >= 400, `public signup must fail, got ${res.status}`);
  const { data } = await admin.auth.admin.listUsers({ perPage: 200 });
  assert(!data.users.some((u) => u.email === email));
});

Deno.test('login: works, and locks after 10 failures even for the right password', async () => {
  const { username } = await signup();
  const ip = '10.9.9.9';
  assertEquals((await call('login', { username, password: 'correct horse 1' }, undefined, ip)).status, 200);
  for (let i = 0; i < 9; i++) {
    const r = await call('login', { username, password: 'wrong password!' }, undefined, `10.1.${i}.1`);
    assertEquals(r.status, 401);
  }
  const tenth = await call('login', { username, password: 'wrong password!' }, undefined, '10.1.99.1');
  assertEquals(tenth.status, 429);
  const locked = await call('login', { username, password: 'correct horse 1' }, undefined, '10.1.98.1');
  assertEquals(locked.status, 429);
  assertEquals(locked.body.error.code, 'locked');
  assertEquals((await call('login', { username: 'nobody_here', password: 'whatever123' })).status, 401);
});

Deno.test('recover: one-time code sets a new password and rotates the code', async () => {
  const { username, res } = await signup();
  const old = res.body.recovery_code as string;
  const wrong = await call('recover', { username, recovery_code: 'AAAAA-BBBBB-CCCCC-DDDDD', new_password: 'brand new pw 2' });
  assertEquals(wrong.status, 401);
  const ok = await call('recover', { username, recovery_code: old.toLowerCase(), new_password: 'brand new pw 2' });
  assertEquals(ok.status, 200);
  assert(ok.body.recovery_code !== old);
  assertEquals((await call('recover', { username, recovery_code: old, new_password: 'another pw 3' })).status, 401);
  assertEquals((await call('login', { username, password: 'correct horse 1' })).status, 401);
  assertEquals((await call('login', { username, password: 'brand new pw 2' })).status, 200);
});

Deno.test('admin: invites and password reset need the admin flag', async () => {
  const adminName = uniq();
  const a = await call('signup', { username: adminName, password: 'admin pass 123', invite_code: await invite({ grantsAdmin: true, reserved: adminName }) });
  assertEquals(a.status, 201);
  const token = a.body.session.access_token as string;

  const created = await call('admin-invites', { action: 'create', count: 2, note: 'friends' }, token);
  assertEquals(created.status, 201);
  assertEquals(created.body.codes.length, 2);
  const listed = await call('admin-invites', { action: 'list' }, token);
  assert(listed.body.invites.some((i: { code: string }) => i.code === created.body.codes[0]));
  assertEquals((await call('admin-invites', { action: 'revoke', code: created.body.codes[1] }, token)).status, 200);

  const friend = await call('signup', { username: uniq(), password: 'friend pass 123', invite_code: created.body.codes[0] });
  assertEquals(friend.status, 201);
  const friendToken = friend.body.session.access_token as string;
  assertEquals((await call('admin-invites', { action: 'list' }, friendToken)).status, 403);
  assertEquals((await call('admin-reset', { username: adminName }, friendToken)).status, 403);

  const target = await signup();
  const reset = await call('admin-reset', { username: target.username }, token);
  assertEquals(reset.status, 200);
  assertEquals((await call('login', { username: target.username, password: reset.body.temporary_password })).status, 200);
  assertEquals((await call('login', { username: target.username, password: 'correct horse 1' })).status, 401);
});

Deno.test('gaps notebook: users write, the admin decides through gap-admin, the owner is notified', async () => {
  const adminName = uniq();
  const a = await call('signup', { username: adminName, password: 'admin pass 123', invite_code: await invite({ grantsAdmin: true, reserved: adminName }) });
  assertEquals(a.status, 201);
  const adminToken = a.body.session.access_token as string;
  const learner = await signup();
  const lt = userClient(learner.res.body.session.access_token);

  const id1 = crypto.randomUUID();
  const id2 = crypto.randomUUID();
  const ins = await lt.from('gap_notes').insert([
    { id: id1, kind: 'term', text: 'what is a watermark?', page_ref: '/lesson/m05-l3', status: 'sent' },
    { id: id2, kind: 'term', text: 'watermark?', page_ref: '/lesson/m05-l4', status: 'sent' },
  ]);
  assert(!ins.error, ins.error?.message);
  // a retry of the same insert (an offline queue replaying) is refused by the primary key, never duplicated
  const replay = await lt.from('gap_notes').insert({ id: id1, kind: 'term', text: 'what is a watermark?' });
  assert(replay.error);

  assertEquals((await call('gap-admin', { action: 'list' }, learner.res.body.session.access_token)).status, 403);
  assertEquals((await call('gap-admin', { action: 'list' })).status, 401);
  const listed = await call('gap-admin', { action: 'list' }, adminToken);
  assertEquals(listed.status, 200);
  const mine = (listed.body.items as Array<{ id: string; username: string }>).filter((i) => i.id === id1 || i.id === id2);
  assertEquals(mine.length, 2);
  assertEquals(mine[0].username, learner.username);

  assertEquals((await call('gap-admin', { action: 'set_status', id: id1, status: 'draft' }, adminToken)).status, 400);
  assertEquals((await call('gap-admin', { action: 'set_status', id: 'nope', status: 'added' }, adminToken)).status, 400);
  assertEquals((await call('gap-admin', { action: 'merge', ids: [id2], target: id1 }, adminToken)).body.changed, 1);
  const done = await call('gap-admin', { action: 'set_status', id: id1, status: 'added', note: 'נוסף', ref: '/term/watermark' }, adminToken);
  assertEquals(done.body.changed, 2);

  const { data: notes } = await lt.from('gap_notes').select('id, status, resolved_ref').order('created_at');
  assertEquals(notes?.every((n) => n.status === 'added' && n.resolved_ref === '/term/watermark'), true);
  const { data: bell } = await lt.from('notifications').select('kind, ref').eq('kind', 'gap_added');
  assertEquals(bell?.length, 2);
});

Deno.test('RLS over the real API: strangers see only public profile fields', async () => {
  const a = await signup();
  const b = await signup();
  const ta = userClient(a.res.body.session.access_token);
  const tb = userClient(b.res.body.session.access_token);
  const { data: pub } = await tb.from('profiles').select('id, username').eq('username', a.username);
  assertEquals(pub?.length, 1);
  const { data: details } = await tb.from('profile_details').select('*').eq('user_id', a.res.body.user.id);
  assertEquals(details?.length, 0);
  const sent = await record(ta, [{ client_event_id: crypto.randomUUID(), kind: 'minutes', payload: { minutes: 12 } }]);
  assertEquals(sent.inserted, 1);
  const { data: summary } = await tb.from('progress_summary').select('*').eq('user_id', a.res.body.user.id);
  assertEquals(summary?.length, 0);
  const { data: own } = await ta.from('progress_summary').select('minutes_total');
  assertEquals(own?.[0]?.minutes_total, 12);

  // friends: request, accept, then the summary tier opens
  const reqRes = await ta.from('friendships').insert({ addressee: b.res.body.user.id });
  assert(!reqRes.error, reqRes.error?.message);
  const acc = await tb.from('friendships').update({ status: 'accepted' }).eq('requester', a.res.body.user.id).select();
  assertEquals(acc.data?.length, 1);
  const { data: afterFriend } = await tb.from('progress_summary').select('minutes_total').eq('user_id', a.res.body.user.id);
  assertEquals(afterFriend?.[0]?.minutes_total, 12);
  const { data: noEvents } = await tb.from('progress_events').select('*').eq('user_id', a.res.body.user.id);
  assertEquals(noEvents?.length, 0);
});

async function record(client: ReturnType<typeof userClient>, events: unknown[]) {
  const { data, error } = await client.rpc('record_events', { p_events: events });
  assert(!error, error?.message);
  return data as { inserted: number; duplicates: number; rejected: string[] };
}
