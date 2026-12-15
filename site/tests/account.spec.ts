import { expect, test, type Page } from '@playwright/test';
import { ready, useLocalFonts } from './helpers';

/*
  The account flows against a mocked backend: the Edge Functions and the Supabase REST/Auth endpoints are answered by
  the test, so the run is fast and needs no network. The real functions are exercised by backend/supabase/tests/functions/e2e.test.ts.
*/

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const USER_ID = '11111111-1111-4111-8111-111111111111';
const token = () => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER_ID, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`;
const session = () => ({ access_token: token(), refresh_token: 'r-token', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'bearer' });
const CODE = 'ABCDE-FGHJK-MNPQR-STVWX';

async function mockBackend(page: Page, calls: { events: unknown[][] } = { events: [] }) {
  await page.route('**/functions/v1/signup', async (route) => {
    const body = route.request().postDataJSON();
    if (body.invite_code !== 'ABCD-EFGH-JKMN') {
      return route.fulfill({ status: 403, json: { error: { code: 'invalid_invite', message_he: 'קוד ההזמנה אינו תקף.' } } });
    }
    return route.fulfill({ json: { session: session(), recovery_code: CODE, user: { id: USER_ID, username: body.username } } });
  });
  await page.route('**/functions/v1/login', async (route) => {
    const body = route.request().postDataJSON();
    if (body.password !== 'correct horse 1') {
      return route.fulfill({ status: 401, json: { error: { code: 'invalid_credentials', message_he: 'שם משתמש או סיסמה שגויים.' } } });
    }
    return route.fulfill({ json: { session: session() } });
  });
  await page.route('**/auth/v1/user', (route) =>
    route.fulfill({ json: { id: USER_ID, aud: 'authenticated', role: 'authenticated', email: 'x@users.data-atlas.invalid', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } }),
  );
  await page.route('**/auth/v1/logout*', (route) => route.fulfill({ status: 204, body: '' }));
  await page.route('**/rest/v1/profiles*', (route) => route.fulfill({ json: { id: USER_ID, username: 'dana', display_name: 'דנה', avatar: 'sprout' } }));
  await page.route('**/rest/v1/profile_details*', (route) =>
    route.fulfill({ json: { user_id: USER_ID, bio: '', role_current: null, role_target: null, weekly_goal_minutes: 120, weekly_goal_lessons: 3, privacy: 'summary', study_day: null, study_time: null, timezone: 'Asia/Jerusalem' } }),
  );
  await page.route('**/rest/v1/progress_summary*', (route) => route.fulfill({ json: null }));
  await page.route('**/rest/v1/notifications*', (route) => route.fulfill({ json: [] }));
  await page.route('**/rest/v1/rpc/record_events', async (route) => {
    const events = route.request().postDataJSON().p_events as unknown[];
    calls.events.push(events);
    return route.fulfill({ json: { inserted: events.length, duplicates: 0, rejected: [] } });
  });
  await page.route('**/realtime/**', (route) => route.abort());
}

test.beforeEach(async ({ page }) => {
  await useLocalFonts(page);
});

test('signup shows the recovery code once, and the code can be copied', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await mockBackend(page);
  await page.goto('/signup');
  await ready(page);
  await page.getByLabel('קוד הזמנה').fill('abcd efgh jkmn');
  await page.getByLabel('שם משתמש').fill('dana');
  await page.getByLabel('סיסמה', { exact: true }).fill('correct horse 1');
  await page.getByRole('button', { name: 'יצירת חשבון' }).click();
  await expect(page.getByRole('heading', { name: 'החשבון נוצר' })).toBeVisible();
  await expect(page.getByLabel('קוד שחזור')).toContainText(CODE);
  const next = page.getByRole('button', { name: 'המשך לאתר' });
  await expect(next).toBeDisabled();
  await page.getByRole('button', { name: 'העתקת הקוד' }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(CODE);
  await page.getByLabel('שמרתי את הקוד במקום בטוח').check();
  await next.click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('button', { name: /החשבון של/ })).toBeVisible();
});

test('signup explains a bad invite code in Hebrew and keeps the form', async ({ page }) => {
  await mockBackend(page);
  await page.goto('/signup');
  await ready(page);
  await page.getByLabel('קוד הזמנה').fill('AAAA-BBBB-CCCC');
  await page.getByLabel('שם משתמש').fill('dana');
  await page.getByLabel('סיסמה', { exact: true }).fill('correct horse 1');
  await page.getByRole('button', { name: 'יצירת חשבון' }).click();
  await expect(page.getByText('קוד ההזמנה אינו תקף.')).toBeVisible();
  await expect(page.getByLabel('שם משתמש')).toHaveValue('dana');
});

test('signup validates on the device before calling the server', async ({ page }) => {
  await mockBackend(page);
  await page.goto('/signup');
  await ready(page);
  await page.getByLabel('שם משתמש').fill('A');
  await page.getByLabel('סיסמה', { exact: true }).fill('123');
  await page.getByRole('button', { name: 'יצירת חשבון' }).click();
  await expect(page.getByText('שם משתמש: 3 עד 20 תווים', { exact: false }).first()).toBeVisible();
  await expect(page.getByText('סיסמה: לפחות 8 תווים.')).toBeVisible();
});

test('login, then progress made before login is merged into the account', async ({ page }) => {
  const calls = { events: [] as unknown[][] };
  await mockBackend(page, calls);
  // an anonymous visitor finished a lesson before signing in
  await page.addInitScript(() => {
    localStorage.setItem(
      'atlas.progress.queue.v1',
      JSON.stringify([{ client_event_id: '7d9f3a52-0000-4000-8000-000000000001', kind: 'lesson_completed', ref_id: 'foundations-01', payload: {}, occurred_at: new Date().toISOString(), owner: null }]),
    );
  });
  await page.goto('/login');
  await ready(page);
  await page.getByLabel('שם משתמש').fill('dana');
  await page.getByLabel('סיסמה', { exact: true }).fill('wrong password');
  await page.locator('#main-content').getByRole('button', { name: 'התחברות', exact: true }).click();
  await expect(page.getByText('שם משתמש או סיסמה שגויים.')).toBeVisible();
  await page.getByLabel('סיסמה', { exact: true }).fill('correct horse 1');
  await page.locator('#main-content').getByRole('button', { name: 'התחברות', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect.poll(() => calls.events.flat().length).toBe(1);
  expect(JSON.stringify(calls.events)).toContain('foundations-01');
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('atlas.progress.queue.v1') ?? '[]').length)).toBe(0);
});

test('the profile page shows privacy choices and logging out returns to a visitor', async ({ page }) => {
  await mockBackend(page);
  await page.goto('/login');
  await ready(page);
  await page.getByLabel('שם משתמש').fill('dana');
  await page.getByLabel('סיסמה', { exact: true }).fill('correct horse 1');
  await page.locator('#main-content').getByRole('button', { name: 'התחברות', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto('/me');
  await expect(page.getByRole('heading', { name: 'דנה' })).toBeVisible();
  await expect(page.getByRole('radio', { name: /חברים רואים סיכום/ })).toBeChecked();
  await page.getByRole('button', { name: 'התנתקות' }).last().click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('header').getByRole('button', { name: 'התחברות' })).toBeVisible();
});
