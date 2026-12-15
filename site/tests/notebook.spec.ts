import { expect, test, type Page } from '@playwright/test';
import { ready, useLocalFonts } from './helpers';

/*
  The gaps notebook (WS-Q): writing a note from any page, from selected text and from a failed search, the notebook page,
  and the sync with a mocked backend (the real RLS rules are tested in backend/supabase/tests/database/rls.test.sql).
*/

test.beforeEach(async ({ page }) => {
  await useLocalFonts(page);
});

async function openComposer(page: Page) {
  await page.getByRole('button', { name: 'חסר לי כאן' }).click();
  const dlg = page.getByRole('dialog', { name: 'חסר לי כאן' });
  await expect(dlg).toBeVisible();
  return dlg;
}

test('"חסר לי כאן" is on every page and attaches the page automatically', async ({ page }) => {
  await page.goto('/accessibility');
  await ready(page);
  const dlg = await openComposer(page);
  await expect(dlg.getByText('/accessibility')).toBeVisible();
  await expect(dlg.getByText('הצהרת נגישות', { exact: true }).first()).toBeVisible();
});

test('a draft is saved on the device, listed in the notebook, edited and deleted', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  const dlg = await openComposer(page);
  await dlg.getByRole('radio', { name: 'הסבר לא ברור' }).click();
  await dlg.getByLabel('פירוט').fill('ההסבר על lineage לא ברור לי');
  await dlg.getByRole('button', { name: 'שמור כטיוטה' }).click();
  await expect(page.getByText('נשמר כטיוטה').first()).toBeVisible();

  await page.goto('/me/notebook');
  await ready(page);
  const card = page.getByRole('listitem').filter({ hasText: 'ההסבר על lineage לא ברור לי' });
  await expect(card).toBeVisible();
  await expect(card.getByText('טיוטה', { exact: true })).toBeVisible();
  await expect(card.getByText('הסבר לא ברור', { exact: true })).toBeVisible();
  await expect(page.getByText('אתה לא מחובר')).toBeVisible();

  await card.getByRole('button', { name: 'ערוך' }).click();
  // while editing, the text lives in a textarea, so the card is found by it
  const editing = page.getByRole('listitem').filter({ has: page.getByLabel('עריכת הטיוטה') });
  await editing.getByLabel('עריכת הטיוטה').fill('נערך: lineage');
  await editing.getByRole('button', { name: 'שמור' }).click();
  await expect(page.getByText('נערך: lineage')).toBeVisible();

  // survives a reload (local first)
  await page.reload();
  await ready(page);
  await expect(page.getByText('נערך: lineage')).toBeVisible();

  await page.getByRole('listitem').filter({ hasText: 'נערך: lineage' }).getByRole('button', { name: 'מחק' }).click();
  await expect(page.getByText('המחברת ריקה')).toBeVisible();
});

test('the text limit and an empty note are explained, not silently accepted', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  const dlg = await openComposer(page);
  await dlg.getByRole('button', { name: 'שלח' }).click();
  await expect(dlg.getByRole('alert')).toContainText('כתוב כמה מילים');
  await dlg.getByLabel('פירוט').fill('x'.repeat(1200));
  await expect(dlg.getByText('1000/1000')).toBeVisible();
});

test('selected text gets an "add to notebook" action and travels with the note as its quote', async ({ page }) => {
  await page.goto('/accessibility');
  await ready(page);
  await page.evaluate(() => {
    const p = [...document.querySelectorAll('#main-content p')].find((el) => el.textContent?.includes('אטלס הדאטה הוא אתר לימוד אישי'))!;
    const r = document.createRange();
    r.selectNodeContents(p);
    const sel = window.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(r);
    document.dispatchEvent(new Event('selectionchange'));
  });
  const pill = page.getByRole('button', { name: 'הוסף למחברת' });
  await expect(pill).toBeVisible();
  await pill.click();
  const dlg = page.getByRole('dialog', { name: 'חסר לי כאן' });
  await expect(dlg.getByText('אטלס הדאטה הוא אתר לימוד אישי')).toBeVisible();
  await dlg.getByLabel('פירוט').fill('למה דווקא AA?');
  await dlg.getByRole('button', { name: 'שמור כטיוטה' }).click();
  await page.goto('/me/notebook');
  await expect(page.getByRole('listitem').filter({ hasText: 'למה דווקא AA?' }).getByText('אטלס הדאטה הוא אתר לימוד אישי')).toBeVisible();
});

test('a search that finds nothing becomes a candidate you can turn into a note', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await ready(page);
  await page.keyboard.press('/');
  await page.getByRole('combobox').fill('qqzzxx');
  await page.waitForTimeout(1800);
  await page.keyboard.press('Escape');
  await page.goto('/me/notebook');
  await ready(page);
  const cand = page.getByRole('region', { name: 'חיפושים שלא מצאו כלום' });
  await expect(cand.getByText('qqzzxx')).toBeVisible();
  await cand.getByRole('button', { name: 'הוסף למחברת' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'חיפשתי "qqzzxx" ולא מצאתי.' })).toBeVisible();
  await expect(cand).toHaveCount(0);
});

test('the admin inbox refuses everyone who is not signed in as admin', async ({ page }) => {
  await page.goto('/admin/gaps');
  await ready(page);
  await expect(page.getByText('אין הרשאה')).toBeVisible();
});

// ----- signed in, with a mocked backend ---------------------------------------------------------------------------------

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const USER_ID = '11111111-1111-4111-8111-111111111111';
const token = () => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER_ID, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`;
const session = () => ({ access_token: token(), refresh_token: 'r', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'bearer' });

async function signedInBackend(page: Page, opts: { admin?: boolean } = {}) {
  const rows: Array<Record<string, unknown>> = [];
  const inbox: Array<Record<string, unknown>> = [
    { id: 'aaaaaaaa-0000-4000-8000-000000000001', user_id: USER_ID, username: 'dana', display_name: 'דנה', kind: 'term', text: 'מה זה watermark?', page_ref: '/lesson/m05-l3', quote: null, priority: 'high', status: 'sent', admin_note: null, resolved_ref: null, dup_of: null, created_at: '2026-12-15T09:00:00Z', sent_at: '2026-12-15T09:00:00Z' },
    { id: 'aaaaaaaa-0000-4000-8000-000000000002', user_id: USER_ID, username: 'ron', display_name: 'רון', kind: 'term', text: 'watermark?', page_ref: null, quote: null, priority: 'medium', status: 'sent', admin_note: null, resolved_ref: null, dup_of: null, created_at: '2026-12-15T09:30:00Z', sent_at: '2026-12-15T09:30:00Z' },
  ];
  const adminCalls: Array<Record<string, unknown>> = [];
  await page.route('**/functions/v1/login', (route) => route.fulfill({ json: { session: session() } }));
  await page.route('**/auth/v1/user', (route) => route.fulfill({ json: { id: USER_ID, aud: 'authenticated', role: 'authenticated', email: 'x@users.data-atlas.invalid', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } }));
  await page.route('**/rest/v1/profiles*', (route) => route.fulfill({ json: { id: USER_ID, username: 'dana', display_name: 'דנה', avatar: 'a01' } }));
  await page.route('**/rest/v1/notifications*', (route) => route.fulfill({ json: [] }));
  await page.route('**/rest/v1/progress_summary*', (route) => route.fulfill({ json: null }));
  await page.route('**/rest/v1/user_preferences*', (route) => route.fulfill({ json: route.request().method() === 'GET' ? null : { updated_at: new Date().toISOString() } }));
  await page.route('**/rest/v1/admins*', (route) => route.fulfill({ json: opts.admin ? { user_id: USER_ID } : null }));
  await page.route('**/rest/v1/gap_notes*', async (route) => {
    const req = route.request();
    if (req.method() === 'POST') {
      rows.push({ user_id: USER_ID, admin_note: null, resolved_ref: null, created_at: new Date().toISOString(), sent_at: null, ...req.postDataJSON() });
      return route.fulfill({ status: 201, body: '' });
    }
    if (req.method() === 'GET') return route.fulfill({ json: rows });
    return route.fulfill({ status: 204, body: '' });
  });
  await page.route('**/functions/v1/gap-admin', async (route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>;
    adminCalls.push(body);
    if (body.action === 'list') return route.fulfill({ json: { items: inbox } });
    return route.fulfill({ json: { changed: 2 } });
  });
  await page.route('**/realtime/**', (route) => route.abort());
  return { rows, adminCalls };
}

async function login(page: Page) {
  await page.goto('/login');
  await ready(page);
  await page.getByLabel('שם משתמש').fill('dana');
  await page.getByLabel('סיסמה', { exact: true }).fill('correct horse 1');
  await page.locator('#main-content').getByRole('button', { name: 'התחברות', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
}

test('signed in: a note written before login is uploaded, and the server copy takes over', async ({ page }) => {
  const be = await signedInBackend(page);
  await page.goto('/');
  await ready(page);
  const dlg = await openComposer(page);
  await dlg.getByLabel('פירוט').fill('מה זה compaction?');
  await dlg.getByRole('button', { name: 'שלח' }).click();
  await login(page);
  await expect.poll(() => be.rows.length).toBe(1);
  expect(be.rows[0]).toMatchObject({ kind: 'term', text: 'מה זה compaction?', status: 'sent' });
  await page.goto('/me/notebook');
  await ready(page);
  const card = page.getByRole('listitem').filter({ hasText: 'מה זה compaction?' });
  await expect(card.getByText('נשלח', { exact: true })).toBeVisible();
  await expect(card.getByText('ממתין לסנכרון')).toHaveCount(0);
});

test('signed in as admin: the inbox groups similar items and a decision reaches the server', async ({ page }) => {
  const be = await signedInBackend(page, { admin: true });
  await login(page);
  await page.goto('/me/notebook');
  await page.getByRole('link', { name: 'תיבת מנהל' }).click();
  await expect(page.getByRole('heading', { name: 'תיבת נכנסים: מחברת חסרים' })).toBeVisible();
  // the two watermark questions are suggested as one group
  await expect(page.getByText('2 פניות')).toBeVisible();
  await expect(page.getByText('פניות דומות (הצעה לאיחוד)')).toBeVisible();
  await page.getByText('פניות דומות (הצעה לאיחוד)').click(); // opens the <details>
  await page.getByRole('button', { name: 'אשר איחוד' }).click();
  await expect.poll(() => be.adminCalls.some((c) => c.action === 'merge')).toBe(true);

  await page.getByRole('button', { name: 'הפוך לרשומה' }).click();
  const dlg = page.getByRole('dialog', { name: 'הפוך לרשומה' });
  await dlg.getByLabel('שם באנגלית').fill('Watermark');
  await dlg.getByLabel('שם בעברית').fill('סימן מים');
  await expect(dlg.getByText('id: watermark')).toBeVisible();
  await expect(dlg.getByText('status: stub')).toBeVisible();
  await dlg.getByRole('button', { name: 'סמן כנוסף עם קישור' }).click();
  const decide = page.getByRole('dialog', { name: 'נוסף לאתר' });
  await expect(decide.getByLabel(/קישור למה שנוצר/)).toHaveValue('/term/watermark');
  await decide.getByRole('button', { name: 'סמן כנוסף' }).click();
  await expect.poll(() => be.adminCalls.find((c) => c.action === 'set_status')).toMatchObject({ status: 'added', ref: '/term/watermark' });

  await page.getByRole('button', { name: /ייצוא ל/ }).click();
  await expect(page.getByLabel('הבלוק לייצוא')).toHaveValue(/# מחברת חסרים: סבב עדכון/);
});

for (const vp of [{ w: 360, h: 800 }, { w: 1280, h: 900 }]) {
  test(`the notebook page and the composer have no sideways scroll at ${vp.w}px`, async ({ page }) => {
    await page.setViewportSize({ width: vp.w, height: vp.h });
    await page.goto('/me/notebook');
    await ready(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
    const dlg = await openComposer(page);
    const box = await dlg.boundingBox();
    expect(box!.width).toBeLessThanOrEqual(vp.w);
  });
}
