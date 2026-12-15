import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ready, useLocalFonts, watchViolations } from './helpers';

// The golden lesson m05-l3 from course/examples, built by tools/course_ci (npm's pretest:e2e does that into .cache),
// served in place of /content. It proves the contract end to end: manifest.json -> path chunk -> rendered page.
const FIXTURE = join(process.cwd(), '.cache', 'content-examples');

test.beforeEach(async ({ page }) => {
  await useLocalFonts(page);
  await page.route('**/content/**', (route) => {
    const file = join(FIXTURE, new URL(route.request().url()).pathname.replace(/^\/content\//, ''));
    return existsSync(file)
      ? route.fulfill({ contentType: 'application/json', body: readFileSync(file) })
      : route.fulfill({ status: 404, body: 'not found' });
  });
});

test('renders the golden lesson from the built content, with its headings and pinned code links', async ({ page }) => {
  const problems = watchViolations(page);
  await page.goto('/lab/content');
  await ready(page);
  await expect(page.getByTestId('lesson-title')).toHaveText('איך דימנשן זוכר את העבר');
  await expect(page.getByRole('heading', { name: 'פתיחה מהשטח' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'מצא את הבאג' })).toBeVisible();
  // the manifest counts show up as tiles
  await expect(page.getByTestId('content-lab')).toContainText('שיעורים');
  // code refs are GitHub links pinned to a commit, opened in a new tab
  const ref = page.locator('ul a', { hasText: /delta_helpers\.py:\d+/ }).first();
  await expect(ref).toHaveAttribute('href', /github\.com\/adiredri\/insurance-agent-commissions\/blob\/[0-9a-f]{7,40}\//);
  await expect(ref).toHaveAttribute('target', '_blank');
  expect(problems).toEqual([]);
});

test('term links in the lesson navigate inside the app without a reload', async ({ page }) => {
  await page.goto('/lab/content');
  await ready(page);
  await page.evaluate(() => ((window as unknown as { __kept: boolean }).__kept = true));
  await page.locator('a.term[href="/term/scd2"]').first().click();
  await expect(page).toHaveURL(/\/term\/scd2$/);
  expect(await page.evaluate(() => (window as unknown as { __kept?: boolean }).__kept)).toBe(true);
});

test('an unknown lesson id says so instead of failing', async ({ page }) => {
  await page.goto('/lab/content?lesson=m99-l9');
  await ready(page);
  await expect(page.getByText('אין עדיין שיעור כזה')).toBeVisible();
});

test('a missing manifest shows the empty state', async ({ page }) => {
  await page.route('**/content/manifest.json', (r) => r.fulfill({ status: 404, body: '' }));
  await page.goto('/lab/content');
  await expect(page.getByText('התוכן לא נטען')).toBeVisible();
});

for (const w of [360, 1280]) {
  test(`no serious accessibility issues at ${w}px, and no sideways scroll`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: 800 });
    await page.goto('/lab/content');
    await ready(page);
    await expect(page.getByTestId('lesson')).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes.slice(0, 4).map((n) => n.target.join(' ') + ' ' + (n.any[0]?.message ?? '')).join(' | ')}`)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
  });
}
