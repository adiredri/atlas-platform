import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { ready, useLocalFonts } from './helpers';

/*
  The arena runs real SQL in the browser (sql.js) on real problems. It needs the two generated folders
  that the site build does not make by itself: public/content (python -m tools.course_ci build) and
  public/engines (src/engines/scripts/prepare-assets.mjs). CI makes them first; on a laptop without
  them the suite is skipped instead of failing for a reason unrelated to the change.
*/
const HAVE = existsSync(join(process.cwd(), 'public/content/manifest.json')) && existsSync(join(process.cwd(), 'public/engines/manifest.json'));
test.skip(!HAVE, 'content or engine assets are not built');

const EDITOR = 'עורך SQL';
const SOLUTION_003 = "SELECT agent_id, first_name FROM agents WHERE agent_status = 'Active' AND license_state = 'NY';";

test.beforeEach(async ({ page }) => {
  await useLocalFonts(page);
});

test('the list shows the problems and filters by difficulty', async ({ page }) => {
  await page.goto('/arena');
  await ready(page);
  await expect(page.getByRole('heading', { name: /זירת ה-SQL/ })).toBeVisible();
  await expect(page.getByText('1. רשימת הסוכנים')).toBeVisible();
  await page.getByRole('radio', { name: 'קשה' }).click();
  await expect(page).toHaveURL(/d=hard/);
  await expect(page.getByText('1. רשימת הסוכנים')).toBeHidden();
});

test('a right answer is accepted, a wrong one gets a hint about what went wrong', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/arena/sql-007');
  await expect(page.getByLabel(EDITOR)).toBeVisible({ timeout: 20_000 });
  await page.getByLabel(EDITOR).fill('SELECT agent_id, first_name FROM agents WHERE email = NULL;');
  await page.getByRole('button', { name: /בדוק תשובה/ }).click();
  await expect(page.getByText(/IS NULL/).first()).toBeVisible({ timeout: 20_000 });
  await page.getByLabel(EDITOR).fill('SELECT agent_id, first_name FROM agents WHERE email IS NULL;');
  await page.getByRole('button', { name: /בדוק תשובה/ }).click();
  await expect(page.getByText(/התוצאה תואמת/)).toBeVisible({ timeout: 20_000 });
});

test('phone: the symbol row types into the editor and nothing scrolls sideways', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/arena/sql-003');
  await ready(page);
  await page.getByRole('radio', { name: 'העורך' }).click();
  const editor = page.getByLabel(EDITOR);
  await expect(editor).toBeVisible({ timeout: 20_000 });
  await editor.fill('');
  await editor.focus();
  await page.getByRole('button', { name: '*', exact: true }).click();
  await expect(editor).toHaveValue('*');
  await editor.fill(SOLUTION_003);
  await page.getByRole('button', { name: /בדוק תשובה/ }).click();
  await expect(page.getByText(/התוצאה תואמת/)).toBeVisible({ timeout: 20_000 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
