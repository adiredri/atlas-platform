import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type BrowserContext, type Page, type Route } from '@playwright/test';
import { hasHorizontalScroll, ready, useLocalFonts as loadLocalFonts } from './helpers';

/*
  The social layer with two people at once: one in-memory "database" answers the REST calls of two separate browser contexts, so a
  friend request, a chat message and a challenge made by one person really show up for the other. The fake knows only what these
  screens ask for. Who may read what is the backend's job and is tested in backend/supabase/tests/database (pgTAP), not here.
*/

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (sub: string) => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 7200 })}.sig`;

const DANA = '11111111-1111-4111-8111-111111111111';
const ELI = '22222222-2222-4222-8222-222222222222';
const PEOPLE = [
  { id: DANA, username: 'dana', display_name: 'דנה', avatar: 'a01' },
  { id: ELI, username: 'eli', display_name: 'אלי', avatar: 'a02' },
];

type Row = Record<string, unknown>;

class FakeDb {
  tables: Record<string, Row[]> = {
    profiles: PEOPLE.map((p) => ({ ...p })),
    profile_details: PEOPLE.map((p) => ({ user_id: p.id, privacy: 'all', bio: '', role_current: null, role_target: null, weekly_goal_minutes: 120, weekly_goal_lessons: 3, study_day: null, study_time: null, timezone: 'Asia/Jerusalem' })),
    friendships: [],
    threads: [],
    thread_members: [],
    messages: [],
    notifications: [],
    challenges: [],
    challenge_entries: [],
    shared_goals: [],
  };
  seq = 100;
  uuid = () => `00000000-0000-4000-8000-${String(++this.seq).padStart(12, '0')}`;

  /** the rows `me` may see, standing in for the RLS policies of the real tables */
  visible(table: string, me: string): Row[] {
    const rows = this.tables[table] ?? [];
    const myThreads = new Set(this.tables.thread_members!.filter((m) => m.user_id === me).map((m) => m.thread_id));
    switch (table) {
      case 'friendships':
        return rows.filter((r) => r.requester === me || r.addressee === me);
      case 'threads':
        return rows.filter((r) => myThreads.has(r.id));
      case 'thread_members':
        return rows.filter((r) => myThreads.has(r.thread_id));
      case 'messages':
        return rows.filter((r) => myThreads.has(r.thread_id));
      case 'notifications':
        return rows.filter((r) => r.user_id === me);
      case 'challenge_entries':
        return rows.filter((r) => this.tables.challenge_entries!.some((e) => e.challenge_id === r.challenge_id && e.user_id === me));
      case 'challenges':
        return rows.filter((r) => this.tables.challenge_entries!.some((e) => e.challenge_id === r.id && e.user_id === me));
      case 'shared_goals':
        return rows.filter((r) => r.created_by === me || r.partner_id === me);
      case 'profile_details':
        return rows.filter((r) => r.user_id === me || this.isFriend(me, r.user_id as string));
      default:
        return rows;
    }
  }
  isFriend(a: string, b: string) {
    return this.tables.friendships!.some((f) => f.status === 'accepted' && ((f.requester === a && f.addressee === b) || (f.requester === b && f.addressee === a)));
  }
}

function matches(row: Row, params: URLSearchParams): boolean {
  for (const [k, v] of params) {
    if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(k)) continue;
    const dot = v.indexOf('.');
    const op = v.slice(0, dot);
    const arg = v.slice(dot + 1);
    const cell = row[k];
    if (op === 'eq' && String(cell) !== arg) return false;
    if (op === 'in' && !arg.slice(1, -1).split(',').map((x) => x.replace(/^"|"$/g, '')).includes(String(cell))) return false;
    if (op === 'ilike' && !String(cell).toLowerCase().startsWith(arg.toLowerCase().replace(/%$/, '').replace(/\\/g, ''))) return false;
    if (op === 'is' && arg === 'null' && cell != null) return false;
  }
  return true;
}

function sortRows(rows: Row[], order: string | null): Row[] {
  if (!order) return rows;
  const [col, dir] = order.split('.');
  const out = [...rows].sort((a, b) => (String(a[col!]) < String(b[col!]) ? -1 : String(a[col!]) > String(b[col!]) ? 1 : 0));
  return dir === 'desc' ? out.reverse() : out;
}

async function connect(browser: Browser, db: FakeDb, me: (typeof PEOPLE)[number]): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ locale: 'he-IL', reducedMotion: 'reduce', viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await loadLocalFonts(page);
  const session = { access_token: jwt(me.id), refresh_token: 'r', token_type: 'bearer', expires_in: 7200, expires_at: Math.floor(Date.now() / 1000) + 7200, user: { id: me.id, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-12-01T00:00:00Z' } };
  await page.addInitScript((s) => localStorage.setItem('atlas.auth', JSON.stringify(s)), session);
  await page.route('**/realtime/**', (r) => r.abort());
  await page.route('**/auth/v1/user', (r) => r.fulfill({ json: session.user }));
  await page.route('**/auth/v1/token*', (r) => r.fulfill({ json: session }));
  await page.route('**/rest/v1/rpc/record_events', (r) => r.fulfill({ json: { inserted: 0, duplicates: 0, rejected: [] } }));
  await page.route('**/rest/v1/rpc/server_now', (r) => r.fulfill({ json: new Date().toISOString() }));
  await page.route('**/rest/v1/rpc/open_direct_thread', async (r) => {
    const friend = r.request().postDataJSON().p_friend as string;
    const key = [me.id, friend].sort().join(':');
    let t = db.tables.threads!.find((x) => x.direct_key === key);
    if (!t) {
      t = { id: db.uuid(), kind: 'direct', ref_kind: null, ref_id: null, direct_key: key };
      db.tables.threads!.push(t);
      db.tables.thread_members!.push({ thread_id: t.id, user_id: me.id, last_read_at: '1970-01-01T00:00:00Z' }, { thread_id: t.id, user_id: friend, last_read_at: '1970-01-01T00:00:00Z' });
    }
    return r.fulfill({ json: t.id });
  });
  await page.route('**/rest/v1/rpc/create_challenge', async (r) => {
    const b = r.request().postDataJSON();
    const id = db.uuid();
    db.tables.challenges!.push({ id, kind: b.p_kind, problem_id: b.p_problem, created_by: me.id, title: b.p_title, status: 'open', week_start: null, time_limit_s: b.p_time_limit, created_at: new Date().toISOString(), finished_at: null });
    const blank = { attempts: 0, passed: false, solve_ms: null, started_at: null, finished_at: null };
    db.tables.challenge_entries!.push({ challenge_id: id, user_id: me.id, status: 'accepted', ...blank }, { challenge_id: id, user_id: b.p_friend, status: 'invited', ...blank });
    return r.fulfill({ json: id });
  });
  await page.route('**/rest/v1/*', (r) => rest(r, db, me.id));
  return { context, page };
}

async function rest(route: Route, db: FakeDb, me: string) {
  const req = route.request();
  const url = new URL(req.url());
  const table = url.pathname.split('/').pop()!;
  if (table.startsWith('rpc') || !(table in db.tables) && !['progress_summary', 'weekly_stats', 'skill_mastery', 'lesson_state', 'attempts', 'weak_spots', 'activity_feed', 'kudos'].includes(table)) {
    return route.fulfill({ json: [] });
  }
  const wantsObject = (req.headers().accept ?? '').includes('vnd.pgrst.object');
  const reply = (rows: Row[]) => {
    if (!wantsObject) return route.fulfill({ json: rows });
    if (rows.length === 1) return route.fulfill({ json: rows[0] });
    return route.fulfill({ status: 406, json: { code: 'PGRST116', details: `The result contains ${rows.length} rows`, hint: null, message: 'JSON object requested, multiple (or no) rows returned' } });
  };
  const store = db.tables[table];
  if (!store) return reply([]);
  if (req.method() === 'GET') {
    const rows = sortRows(db.visible(table, me).filter((r) => matches(r, url.searchParams)), url.searchParams.get('order'));
    const limit = Number(url.searchParams.get('limit') ?? rows.length);
    return reply(rows.slice(0, limit));
  }
  if (req.method() === 'POST') {
    const body = req.postDataJSON() as Row | Row[];
    const made = (Array.isArray(body) ? body : [body]).map((b) => {
      const base: Row = { id: table === 'messages' ? ++db.seq : db.uuid(), created_at: new Date().toISOString(), ...b };
      if (table === 'friendships') Object.assign(base, { requester: me, status: 'pending' });
      if (table === 'messages') Object.assign(base, { sender_id: me, parent_id: b.parent_id ?? null });
      if (table === 'shared_goals') Object.assign(base, { created_by: me, status: 'pending' });
      return base;
    });
    store.push(...made);
    return reply(made);
  }
  const hit = store.filter((r) => matches(r, url.searchParams) && db.visible(table, me).includes(r));
  if (req.method() === 'PATCH') {
    const patch = req.postDataJSON() as Row;
    hit.forEach((r) => Object.assign(r, patch));
    return reply(hit);
  }
  if (req.method() === 'DELETE') {
    db.tables[table] = store.filter((r) => !hit.includes(r));
    return reply(hit);
  }
  return route.fulfill({ json: [] });
}

async function openAs(browser: Browser, db: FakeDb, me: (typeof PEOPLE)[number], path: string) {
  const c = await connect(browser, db, me);
  await c.page.goto(path);
  await ready(c.page);
  return c;
}

test('a friend request, then a chat message, travel between two people', async ({ browser }) => {
  const db = new FakeDb();
  const dana = await openAs(browser, db, PEOPLE[0]!, '/friends');
  const eli = await openAs(browser, db, PEOPLE[1]!, '/friends');

  // dana looks eli up by username and asks
  await dana.page.getByLabel('שם משתמש של חבר').fill('@Eli');
  await dana.page.getByRole('button', { name: 'חיפוש', exact: true }).click();
  await expect(dana.page.getByRole('list', { name: 'תוצאות החיפוש' })).toContainText('אלי');
  await dana.page.getByRole('button', { name: 'בקשת חברות' }).click();
  await expect(dana.page.getByText('ממתין לאישור')).toBeVisible();

  // eli sees the request and accepts it
  await eli.page.reload();
  await ready(eli.page);
  await expect(eli.page.getByRole('heading', { name: 'בקשות חברות שמחכות לך' })).toBeVisible();
  await eli.page.getByRole('button', { name: 'אישור', exact: true }).click();
  await expect(eli.page.getByRole('link', { name: /צ׳אט/ }).first()).toBeVisible();
  await expect(eli.page.getByText('דנה').first()).toBeVisible();

  // dana writes in the chat, eli reads it
  await dana.page.goto('/friends/chat/eli');
  await ready(dana.page);
  await dana.page.getByLabel('הודעה', { exact: true }).fill('היי אלי! תראה את /lesson/m05-l3');
  await dana.page.getByRole('button', { name: 'שליחה' }).click();
  await expect(dana.page.getByRole('log')).toContainText('היי אלי');

  await eli.page.goto('/friends/chat');
  await ready(eli.page);
  await expect(eli.page.getByText('1 חדשות')).toBeVisible();
  await eli.page.getByRole('link', { name: /דנה/ }).first().click();
  await expect(eli.page.getByRole('log')).toContainText('היי אלי');
  await expect(eli.page.getByRole('log').getByRole('link', { name: /שיעור/ })).toBeVisible();
  expect(await hasHorizontalScroll(eli.page)).toBe(false);

  await dana.context.close();
  await eli.context.close();
});

test('a challenge is sent, answered and shown to both sides', async ({ browser }) => {
  const db = new FakeDb();
  db.tables.friendships!.push({ id: db.uuid(), requester: DANA, addressee: ELI, status: 'accepted', created_at: new Date().toISOString() });
  const dana = await openAs(browser, db, PEOPLE[0]!, '/friends/challenges');
  await expect(dana.page.getByRole('heading', { name: 'שליחת אתגר' })).toBeVisible();

  // pick the first problem the arena offers and send it
  const options = dana.page.getByRole('list', { name: 'שאלות' }).getByRole('button');
  await expect(options.first()).toBeVisible();
  await options.first().click();
  await dana.page.getByRole('button', { name: 'שליחה' }).click();
  await expect(dana.page).toHaveURL(/\/friends\/challenges\/[0-9a-f-]{36}$/);
  await expect(dana.page.getByText('ממתין לתשובה')).toBeVisible();

  const eli = await openAs(browser, db, PEOPLE[1]!, '/friends/challenges');
  await expect(eli.page.getByRole('heading', { name: 'מחכים לתשובה שלך' })).toBeVisible();
  await eli.page.getByRole('link', { name: /דנה/ }).first().click();
  await eli.page.getByRole('button', { name: 'מקבל את האתגר' }).click();
  await expect(eli.page.getByRole('link', { name: /לפתור בזירה/ })).toBeVisible();

  await dana.page.reload();
  await ready(dana.page);
  await expect(dana.page.getByRole('link', { name: /לפתור בזירה/ })).toBeVisible();
  await dana.context.close();
  await eli.context.close();
});

for (const scheme of ['light', 'dark'] as const) {
  test(`social pages have no serious accessibility issues, no sideways scroll (${scheme}, 360px)`, async ({ browser }) => {
    const db = new FakeDb();
    db.tables.friendships!.push({ id: db.uuid(), requester: DANA, addressee: ELI, status: 'accepted', created_at: new Date().toISOString() });
    const c = await connect(browser, db, PEOPLE[0]!);
    await c.page.setViewportSize({ width: 360, height: 800 });
    await c.page.emulateMedia({ colorScheme: scheme });
    for (const path of ['/friends', '/friends/feed', '/friends/board', '/friends/compare', '/friends/compare/eli', '/friends/challenges', '/friends/chat', '/friends/chat/eli', '/friends/goals']) {
      await c.page.goto(path);
      await ready(c.page);
      await expect(c.page.getByRole('heading', { level: 1 })).toBeVisible();
      await c.page.waitForTimeout(400);
      expect(await hasHorizontalScroll(c.page), `${path}: sideways scroll`).toBe(false);
      const { violations } = await new AxeBuilder({ page: c.page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${path}: ${v.id}: ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
      expect(serious).toEqual([]);
    }
    await c.context.close();
  });
}

test('visitors without an account are asked to sign in, not shown an error', async ({ page }) => {
  await loadLocalFonts(page);
  await page.goto('/friends');
  await ready(page);
  await expect(page.getByText('צריך חשבון כדי ללמוד עם חברים')).toBeVisible();
  await expect(page.getByRole('link', { name: 'הרשמה' })).toBeVisible();
});
