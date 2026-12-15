import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { hasHorizontalScroll, ready, SCHEMES, useLocalFonts, watchViolations } from './helpers';

/*
  The progress pages and the interview room, against the real content build (roles, the question bank and the lesson index
  come from course/roles, course/interview and the lessons). Anonymous visitors: what needs an account is shown as a hint.
*/

async function seriousViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  return violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
}

const PAGES: Array<[string, RegExp]> = [
  ['/', /ממשיכים/],
  ['/progress', /ההתקדמות שלי/],
  ['/progress/review', /חזרות מרווחות/],
  ['/progress/weak', /נקודות חולשה/],
  ['/progress/journal', /יומן טעויות/],
  ['/progress/notes', /סימניות והערות/],
  ['/interview', /חדר ראיונות/],
  ['/interview/bank', /בנק שאלות/],
  ['/interview/mock', /ראיון מדומה/],
  ['/interview/stories', /הפרויקט כסיפור/],
];

for (const size of [{ w: 360, h: 800 }, { w: 1280, h: 900 }]) {
  for (const scheme of SCHEMES) {
    test.describe(`progress and interview ${size.w}px ${scheme}`, () => {
      test.use({ viewport: { width: size.w, height: size.h }, colorScheme: scheme });
      test.beforeEach(async ({ page }) => useLocalFonts(page));
      for (const [path, title] of PAGES) {
        test(`${path}: heading, no sideways scroll, no serious a11y issues`, async ({ page }) => {
          const problems = watchViolations(page);
          await page.goto(path);
          await ready(page);
          await expect(page.getByRole('heading', { level: 1 })).toContainText(title);
          // wait for the content-driven parts (skeletons are replaced)
          await page.waitForTimeout(300);
          expect(await hasHorizontalScroll(page)).toBe(false);
          expect(await seriousViolations(page)).toEqual([]);
          expect(problems.filter((m) => !m.includes('fonts.googleapis.com'))).toEqual([]);
        });
      }
    });
  }
}

test.describe('progress page', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test.beforeEach(async ({ page }) => useLocalFonts(page));

  test('shows the three meters, a sign-in hint, and the role changes the readiness', async ({ page }) => {
    await page.goto('/progress');
    await ready(page);
    await expect(page.getByRole('note')).toContainText('התחברו');
    await expect(page.getByRole('progressbar', { name: /קריאות הפרויקט/ })).toBeVisible();
    await expect(page.getByRole('progressbar', { name: /שליטה ממוצעת/ })).toBeVisible();
    const radios = page.getByRole('radiogroup', { name: 'התפקיד שאני מכוון אליו' }).getByRole('radio');
    expect(await radios.count()).toBeGreaterThanOrEqual(7);
    await radios.filter({ hasText: 'Head of Data' }).first().click();
    await expect(page.getByRole('progressbar', { name: /מוכנות לתפקיד Head of Data/ })).toBeVisible();
    // the choice sticks on the interview page too
    await page.goto('/interview');
    await ready(page);
    await expect(page.getByRole('radio', { name: 'Head of Data', checked: true })).toBeVisible();
  });

  test('"continue where I left off" points at the lesson that was stopped in the middle, on home and on progress', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('atlas.lessons.v1', JSON.stringify({ v: 1, beginner: false, lessons: { 'm05-l3': { reached: 4 } } }));
      localStorage.setItem('atlas.resume.v1', JSON.stringify({ lesson: 'm05-l3', lessonAt: '2026-12-15T10:00:00.000Z', problem: null, problemAt: null }));
    });
    for (const path of ['/', '/progress']) {
      await page.goto(path);
      await ready(page);
      const card = page.getByRole('region', { name: 'המשך מאיפה שעצרת' }).or(page.locator('main'));
      await expect(card.getByText('עצרת בחלק 4 מתוך 10').first()).toBeVisible();
      await expect(card.getByRole('link', { name: 'המשך שיעור' }).first()).toHaveAttribute('href', '/lesson/m05-l3');
    }
  });

  test('a quiz answer in a lesson becomes a progress event with its skill', async ({ page }) => {
    await page.goto('/lesson/m05-l3');
    await ready(page);
    const group = page.getByRole('radiogroup', { name: 'שאלה 1' });
    await group.scrollIntoViewIfNeeded();
    await group.getByRole('radio').first().click();
    await expect
      .poll(async () =>
        page.evaluate(() => {
          const q = JSON.parse(localStorage.getItem('atlas.progress.queue.v1') ?? '[]') as Array<{ kind: string; ref_id: string; payload: Record<string, unknown> }>;
          const e = q.find((x) => x.kind === 'quiz_answer');
          return e ? { ref: e.ref_id, lesson: e.payload.lesson, hasSkill: typeof e.payload.skill === 'string' } : null;
        }),
      )
      .toEqual({ ref: 'm05-l3:q1', lesson: 'm05-l3', hasSkill: true });
  });
});

test.describe('interview room', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test.beforeEach(async ({ page }) => useLocalFonts(page));

  test('overview lists the rounds of a role and the bank filters by round', async ({ page }) => {
    await page.goto('/interview');
    await ready(page);
    await expect(page.getByRole('heading', { level: 2, name: /סבבים שמראיינים/ })).toBeVisible();
    await page.getByRole('link', { name: /שאלות לתרגול/ }).first().click();
    await ready(page);
    await expect(page.getByRole('heading', { level: 2, name: /\d+ שאלות/ })).toBeVisible();
    expect(new URL(page.url()).searchParams.get('round')).toBeTruthy();
  });

  test('practising a question: answer, model answer, rubric, saved as a review', async ({ page }) => {
    await page.goto('/interview/q/iq-pipe-01');
    await ready(page);
    await expect(page.getByRole('heading', { level: 2 }).first()).toContainText('idempotent');
    await page.getByLabel('התשובה שלי').fill('הרצה חוזרת נותנת אותה תוצאה');
    await page.getByRole('button', { name: 'הצג תשובה לדוגמה' }).click();
    await expect(page.getByText('תשובה לדוגמה').first()).toBeVisible();
    const boxes = page.getByRole('checkbox');
    await boxes.nth(0).check();
    await boxes.nth(1).check();
    await boxes.nth(2).check();
    await page.getByRole('button', { name: 'שמור את התוצאה' }).click();
    await expect(page.getByRole('status')).toContainText('שמרנו');
    const events = await page.evaluate(() => (JSON.parse(localStorage.getItem('atlas.progress.queue.v1') ?? '[]') as Array<{ kind: string; ref_id: string; payload: { correct: boolean } }>).filter((e) => e.kind === 'srs_review'));
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ ref_id: 'iq-pipe-01', payload: { correct: true } });
    // the draft survives a reload
    await page.reload();
    await ready(page);
    await expect(page.getByLabel('התשובה שלי')).toHaveValue('הרצה חוזרת נותנת אותה תוצאה');
  });

  test('a mock interview runs three stages with a clock and ends with a summary', async ({ page }) => {
    await page.goto('/interview/mock');
    await ready(page);
    await page.getByRole('button', { name: 'התחל ראיון' }).click();
    await expect(page.getByRole('timer')).toContainText(/נשארו|הזמן/);
    for (let i = 0; i < 20; i++) {
      await page.getByRole('button', { name: 'הצג תשובה לדוגמה' }).click();
      await page.getByRole('checkbox').first().check();
      const last = page.getByRole('button', { name: 'לסיום הראיון' });
      if (await last.isVisible()) {
        await last.click();
        break;
      }
      await page.getByRole('button', { name: 'לשאלה הבאה' }).click();
    }
    await expect(page.getByRole('heading', { name: 'סיימתם את הראיון' })).toBeVisible();
    await expect(page.getByText(/ציון עצמי/)).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('atlas.mock.v1'))).toBe('1');
    expect(await page.evaluate(() => localStorage.getItem('atlas.mock.run.v1'))).toBeNull();
  });

  test('a closed tab resumes the mock interview where it stopped', async ({ page }) => {
    await page.goto('/interview/mock');
    await ready(page);
    await page.getByRole('button', { name: 'התחל ראיון' }).click();
    await page.getByRole('button', { name: 'הצג תשובה לדוגמה' }).click();
    await page.getByRole('button', { name: 'לשאלה הבאה' }).click();
    await expect(page.getByText(/שאלה 2 מתוך/)).toBeVisible();
    await page.reload();
    await ready(page);
    await expect(page.getByText(/שאלה 2 מתוך/)).toBeVisible();
  });

  test('the stories page has the pitch, four stories and the limits', async ({ page }) => {
    await page.goto('/interview/stories');
    await ready(page);
    await expect(page.getByRole('heading', { level: 2, name: /הפיץ/ })).toBeVisible();
    expect(await page.getByRole('heading', { level: 3 }).count()).toBeGreaterThanOrEqual(4);
    await expect(page.getByRole('heading', { level: 2, name: /מה אפשר להודות/ })).toBeVisible();
  });
});
