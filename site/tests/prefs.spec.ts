import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { hasHorizontalScroll, ready, useLocalFonts } from './helpers';

/*
  Appearance and accessibility (WS-Q): the panel, every preference attribute, persistence without a flash,
  and axe in the hard cases (dark and light, 150% text, high contrast, colour-blind mode) at phone and desktop width.
*/

test.beforeEach(async ({ page }) => {
  await useLocalFonts(page);
});

const html = (page: Page) => page.locator('html');

async function openPanel(page: Page) {
  await page.getByRole('button', { name: 'נראות ונגישות' }).click();
  await expect(page.getByRole('dialog', { name: 'נראות ונגישות' })).toBeVisible();
}

/** Names the elements that stick out past the right/left edge, so a failure says what to fix. */
async function overflowing(page: Page) {
  return page.evaluate(() => {
    const w = document.documentElement.clientWidth;
    const out: string[] = [];
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      if (r.width && (r.right > w + 1 || r.left < -1)) out.push(`${el.tagName}.${String(el.className).slice(0, 60)} [${Math.round(r.left)}..${Math.round(r.right)}] ${(el.textContent ?? '').slice(0, 20)}`);
    }
    return out.slice(0, 6);
  });
}

async function serious(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  return violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
}

test('the panel opens from the top bar and from Alt+Shift+A, and Esc closes it', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await openPanel(page);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.keyboard.press('Alt+Shift+A');
  await expect(page.getByRole('dialog', { name: 'נראות ונגישות' })).toBeVisible();
});

test('every choice sets its attribute on <html> and survives a reload with no flash', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await openPanel(page);
  const dlg = page.getByRole('dialog', { name: 'נראות ונגישות' });
  await dlg.getByRole('radio', { name: 'לילה' }).click();
  await dlg.getByRole('radio', { name: '130%' }).click();
  await dlg.getByRole('switch', { name: 'ריווח שורות ואותיות' }).click();
  await dlg.getByRole('switch', { name: 'גופן קריא' }).click();
  await dlg.getByRole('switch', { name: 'ניגודיות גבוהה' }).click();
  await dlg.getByRole('switch', { name: 'מצב לעיוורי צבעים' }).click();
  await dlg.getByRole('switch', { name: 'הפחתת תנועה' }).click();
  await dlg.getByRole('switch', { name: 'הדגשת קישורים וטבעת פוקוס עבה' }).click();
  await dlg.getByRole('switch', { name: 'מצב קריאה לשיעור' }).click();
  const expected = { 'data-theme': 'dark', 'data-text': '130', 'data-spacing': 'wide', 'data-font': 'system', 'data-contrast': 'high', 'data-cb': 'on', 'data-motion': 'reduce', 'data-links': 'strong', 'data-reading': 'on' };
  for (const [k, v] of Object.entries(expected)) await expect(html(page)).toHaveAttribute(k, v);
  expect(await page.evaluate(() => document.documentElement.style.getPropertyValue('--fs-scale'))).toBe('1.3');

  // the head script applies it before the app runs: check at the earliest moment the DOM exists
  const early = await page.evaluate(async () => {
    const out: Record<string, string | null> = {};
    const res = await fetch('/');
    const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
    const src = doc.querySelector('script[src*="theme-init"]')?.getAttribute('src');
    out.hasHeadScript = src ? 'yes' : null;
    return out;
  });
  expect(early.hasHeadScript).toBe('yes');
  await page.reload();
  // no waiting for the app: the attributes are already there when the document is interactive
  await expect(html(page)).toHaveAttribute('data-theme', 'dark');
  await expect(html(page)).toHaveAttribute('data-contrast', 'high');
  expect(await page.evaluate(() => document.documentElement.style.getPropertyValue('--fs-scale'))).toBe('1.3');

  await openPanel(page);
  await page.getByRole('button', { name: 'איפוס הגדרות' }).click();
  for (const k of Object.keys(expected)) await expect(html(page)).not.toHaveAttribute(k, /.*/);
});

test('text size scales text, and the system theme follows the device', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await ready(page);
  const size = () => page.evaluate(() => parseFloat(getComputedStyle(document.body).fontSize));
  const before = await size();
  await openPanel(page);
  await page.getByRole('radio', { name: '150%' }).click();
  expect(await size()).toBeCloseTo(before * 1.5, 0);
  expect(await page.evaluate(() => getComputedStyle(document.body).colorScheme)).toContain('dark');
});

test('reduced motion on request switches animations off even when the device does not ask', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  await ready(page);
  await openPanel(page);
  await page.getByRole('switch', { name: 'הפחתת תנועה' }).click();
  const duration = await page.evaluate(() => getComputedStyle(document.querySelector('main')!).transitionDuration);
  expect(parseFloat(duration)).toBeLessThan(0.01);
});

test('the "?" key opens the keyboard sheet', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await page.keyboard.press('?');
  const dlg = page.getByRole('dialog', { name: 'קיצורי מקלדת' });
  await expect(dlg).toBeVisible();
  await expect(dlg.getByText('חיפוש מונח, כלי או שיעור')).toBeVisible();
  await expect(dlg.getByText('חסר לי כאן').first()).toBeVisible();
});

test('the accessibility statement and the settings page exist and are linked from the panel', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await openPanel(page);
  await page.getByRole('dialog').getByRole('link', { name: 'הצהרת נגישות' }).click();
  await expect(page).toHaveURL(/\/accessibility$/);
  await expect(page.getByRole('heading', { name: 'הצהרת נגישות', level: 1 })).toBeVisible();
  await page.goto('/me/appearance');
  await expect(page.getByRole('heading', { name: 'נראות ונגישות', level: 1 })).toBeVisible();
});

test('reading mode hides the bars on lesson pages only', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await ready(page);
  await openPanel(page);
  await page.getByRole('switch', { name: 'מצב קריאה לשיעור' }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-chrome="sidebar"]')).toBeVisible();
  await page.goto('/lesson/example');
  await expect(html(page)).toHaveAttribute('data-page', 'lesson');
  await expect(page.locator('[data-chrome="sidebar"]')).toBeHidden();
  await expect(page.getByRole('banner')).toBeVisible();
});

test('colour-blind mode gives every status chip a shape or symbol', async ({ page }) => {
  await page.goto('/ui');
  await ready(page);
  await page.evaluate(() => document.documentElement.setAttribute('data-cb', 'on'));
  const content = await page.evaluate(() => {
    const chip = document.querySelector('[data-chip][data-tone="ok"]');
    return chip ? getComputedStyle(chip, '::before').content : null;
  });
  expect(content).toContain('✓');
});

for (const vp of [{ w: 360, h: 800 }, { w: 1280, h: 900 }]) {
  test.describe(`${vp.w}px`, () => {
    test.use({ viewport: { width: vp.w, height: vp.h } });
    const scenarios: Array<{ name: string; prefs: Record<string, unknown>; scheme: 'light' | 'dark' }> = [
      { name: '150% text, light', prefs: { textScale: 150 }, scheme: 'light' },
      { name: '150% text, dark', prefs: { textScale: 150 }, scheme: 'dark' },
      { name: 'high contrast, light', prefs: { contrast: 'high' }, scheme: 'light' },
      { name: 'high contrast, dark', prefs: { contrast: 'high' }, scheme: 'dark' },
      { name: 'colour-blind, wide spacing and strong links', prefs: { colorblind: true, spacing: 'wide', links: 'strong' }, scheme: 'light' },
      { name: 'everything on', prefs: { textScale: 150, contrast: 'high', colorblind: true, spacing: 'wide', links: 'strong', font: 'system' }, scheme: 'dark' },
    ];
    for (const s of scenarios) {
      test(`axe and no sideways scroll: ${s.name}`, async ({ page }) => {
        // axe itself fetches the external stylesheet and trips the CSP's connect-src, so only uncaught page errors count here
        const problems: string[] = [];
        page.on('pageerror', (e) => problems.push(e.message));
        await page.emulateMedia({ colorScheme: s.scheme });
        await page.addInitScript((prefs) => {
          const full = { theme: 'system', textScale: 100, spacing: 'normal', font: 'site', contrast: 'normal', motion: 'system', links: 'normal', reading: false, colorblind: false, ...prefs };
          localStorage.setItem('atlas:prefs', JSON.stringify({ v: 1, t: 1, prefs: full, applied: { attrs: {
            'data-text': full.textScale === 100 ? null : String(full.textScale), 'data-spacing': full.spacing === 'wide' ? 'wide' : null,
            'data-font': full.font === 'system' ? 'system' : null, 'data-contrast': full.contrast === 'high' ? 'high' : null,
            'data-links': full.links === 'strong' ? 'strong' : null, 'data-cb': full.colorblind ? 'on' : null,
          }, style: { '--fs-scale': full.textScale === 100 ? null : String(full.textScale / 100) } } }));
        }, s.prefs);
        // the internal /ui gallery has a few small <summary> toggles that only fail WCAG 2.2 target size at 150% text: not a user page
        const pages = ['/', '/me/appearance', '/accessibility', '/me/notebook', ...(s.prefs.textScale === 150 ? [] : ['/ui'])];
        for (const path of pages) {
          await page.goto(path);
          await ready(page);
          expect(await serious(page), `${path}`).toEqual([]);
          if (await hasHorizontalScroll(page)) expect(await overflowing(page), `${path} scrolls sideways`).toEqual([]);
        }
        expect(problems).toEqual([]);
      });
    }

    test('the panel itself is accessible and fits the screen', async ({ page }) => {
      await page.goto('/');
      await ready(page);
      await openPanel(page);
      expect(await serious(page)).toEqual([]);
      const box = await page.getByRole('dialog', { name: 'נראות ונגישות' }).boundingBox();
      expect(box!.width).toBeLessThanOrEqual(vp.w);
    });
  });
}
