import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { SCHEMES, VIEWPORTS, freezeSticky, hasHorizontalScroll, ready, useLocalFonts, watchViolations } from './helpers';

/* The project hub (WS-G). Screenshots are named hub-visual so `update-visual` regenerates them on the CI runner. */

const SHOTS: Array<[string, string]> = [
  ['home', '/hub'],
  ['architecture', '/hub/architecture'],
  ['tables', '/hub/tables'],
  ['table', '/hub/table/agent-commission-summary'],
  ['lineage', '/hub/lineage?t=gold.agent_commission_summary'],
  ['job', '/hub/job/commissions_pipeline'],
];
const ALL = [
  '/hub',
  '/hub/story',
  '/hub/architecture',
  '/hub/day',
  '/hub/tables',
  '/hub/table/agent-commission-summary',
  '/hub/table/serving-dim-agent',
  '/hub/table/payment-events',
  '/hub/lineage',
  '/hub/jobs',
  '/hub/job/commissions_pipeline',
  '/hub/job/commissions_ldp',
  '/hub/adrs',
  '/hub/history',
];

async function serious(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  return violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
}

for (const vp of VIEWPORTS) {
  for (const scheme of SCHEMES) {
    test.describe(`hub ${vp.name}px ${scheme}`, () => {
      test.use({ viewport: { width: vp.width, height: vp.height }, colorScheme: scheme });

      for (const [name, path] of SHOTS) {
        test(`looks right: ${name}`, async ({ page }) => {
          const problems = watchViolations(page);
          await useLocalFonts(page);
          await page.goto(path);
          await ready(page);
          await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
          await page.getByRole('status', { name: 'טוען' }).waitFor({ state: 'detached' });
          await freezeSticky(page, { hideFixed: true });
          await expect(page).toHaveScreenshot(`hub-${name}-${vp.name}-${scheme}.png`, { fullPage: true });
          expect(problems).toEqual([]);
        });
      }

      // every page: no sideways scroll on a phone, no serious accessibility issue
      if (vp.width !== 768) {
        for (const path of ALL) {
          test(`no overflow and no serious a11y issue: ${path}`, async ({ page }) => {
            await useLocalFonts(page);
            await page.goto(path);
            await ready(page);
            await page.getByRole('status', { name: 'טוען' }).waitFor({ state: 'detached' });
            if (vp.width === 360) expect(await hasHorizontalScroll(page)).toBe(false);
            expect(await serious(page)).toEqual([]);
          });
        }
      }
    });
  }
}

test.describe('hub behaviour', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('lineage follows the chosen table and the link opens it', async ({ page }) => {
    await useLocalFonts(page);
    await page.goto('/hub/lineage');
    await ready(page);
    await page.getByRole('combobox').selectOption('silver.dim_agent');
    await expect(page).toHaveURL(/t=silver\.dim_agent/);
    await expect(page.getByRole('group', { name: /גרף שושלת של silver\.dim_agent/ })).toBeVisible();
  });

  test('table search narrows the catalog and keeps the query in the address', async ({ page }) => {
    await useLocalFonts(page);
    await page.goto('/hub/tables');
    await ready(page);
    await page.getByRole('searchbox', { name: 'חיפוש טבלה או עמודה' }).fill('chargeback');
    await expect(page).toHaveURL(/q=chargeback/);
    await expect(page.getByRole('status').filter({ hasText: 'מתוך' })).toContainText('טבלאות');
    await page.getByRole('link', { name: /silver\.fact_chargebacks/ }).first().click();
    await expect(page).toHaveURL(/\/hub\/table\/fact-chargebacks/);
  });

  test('choosing a task in the job graph shows its details', async ({ page }) => {
    await useLocalFonts(page);
    await page.goto('/hub/job/commissions_pipeline');
    await ready(page);
    await page.getByRole('button', { name: /^dq_gate/ }).click();
    await expect(page.getByRole('region', { name: 'משימה dq_gate' })).toBeVisible();
  });

  test('an ADR link scrolls to that decision', async ({ page }) => {
    await useLocalFonts(page);
    await page.goto('/hub/adrs#adr-0012');
    await ready(page);
    await expect(page.locator('#adr-0012')).toBeInViewport();
  });

  test('an unknown table shows a way back', async ({ page }) => {
    await page.goto('/hub/table/nope');
    await expect(page.getByText('אין טבלה כזאת')).toBeVisible();
  });
});
