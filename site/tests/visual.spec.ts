import { expect, test } from '@playwright/test';
import { SCHEMES, VIEWPORTS, freezeSticky, hasHorizontalScroll, ready, useLocalFonts, watchViolations } from './helpers';

const BLOCKS = ['shell', 'cards', 'buttons', 'tabs', 'menus', 'modal', 'quiz', 'code', 'status'] as const;

for (const vp of VIEWPORTS) {
  for (const scheme of SCHEMES) {
    test.describe(`${vp.name}px ${scheme}`, () => {
      test.use({ viewport: { width: vp.width, height: vp.height }, colorScheme: scheme });

      test('home page (shell)', async ({ page }) => {
        const problems = watchViolations(page);
        await useLocalFonts(page);
        await page.goto('/');
        await ready(page);
        await freezeSticky(page);
        await expect(page).toHaveScreenshot(`home-${vp.name}-${scheme}.png`, { fullPage: true });
        if (vp.width === 360) expect(await hasHorizontalScroll(page)).toBe(false);
        expect(problems).toEqual([]);
      });

      test('#ui gallery blocks', async ({ page }) => {
        const problems = watchViolations(page);
        await useLocalFonts(page);
        await page.goto('/ui');
        await ready(page);
        await freezeSticky(page, { hideFixed: true });
        // the gallery frame has its own theme toggle; follow the scheme under test
        if (scheme === 'dark') await page.getByRole('radio', { name: 'לילה' }).click();
        if (vp.width === 360) expect(await hasHorizontalScroll(page)).toBe(false);
        for (const id of BLOCKS) {
          await expect(page.getByTestId(`block-${id}`)).toHaveScreenshot(`ui-${id}-${vp.name}-${scheme}.png`);
        }
        expect(problems).toEqual([]);
      });
    });
  }
}
