import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { SCHEMES, useLocalFonts, ready } from './helpers';

const PAGES = ['/', '/ui', '/path', '/login', '/nope', '/library', '/term/as-of-join'];

async function seriousViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  return violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
}

for (const size of [{ w: 360, h: 800 }, { w: 1280, h: 900 }]) {
  for (const scheme of SCHEMES) {
    test.describe(`axe ${size.w}px ${scheme}`, () => {
      test.use({ viewport: { width: size.w, height: size.h }, colorScheme: scheme });
      for (const path of PAGES) {
        test(`no serious or critical issues on ${path}`, async ({ page }) => {
          await useLocalFonts(page);
          await page.goto(path);
          await ready(page);
          expect(await seriousViolations(page)).toEqual([]);
        });
      }
      test('no serious issues in the gallery with night frame', async ({ page }) => {
        await useLocalFonts(page);
        await page.goto('/ui');
        await ready(page);
        await page.getByRole('radio', { name: scheme === 'dark' ? 'לילה' : 'יום' }).click();
        await page.getByRole('radio', { name: size.w < 1024 ? 'טלפון' : 'מחשב' }).click();
        expect(await seriousViolations(page)).toEqual([]);
      });
    });
  }
}
