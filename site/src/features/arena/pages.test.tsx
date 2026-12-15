import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DeviceProvider, LinkProvider, ToastProvider } from '@/ui';
import type { DatasetSpec, SqlResult } from '@/engines';

const run = vi.fn<(sql: string) => Promise<SqlResult>>();
vi.mock('./engineHost', () => ({
  getEngine: () => ({ ready: async () => {}, load: async () => {}, reset: async () => {}, run }),
  onEngineProgress: () => () => {},
  prefetchEngine: () => {},
  progressLabel: () => 'טוען',
}));
vi.mock('./content', async (orig) => {
  const real = await orig<Record<string, unknown>>();
  return { ...real, loadArenaProblems: vi.fn(), loadProblemDataset: vi.fn(), loadTermNames: vi.fn() };
});

import * as content from './content';
import ArenaPage from './ArenaPage';
import ProblemPage from './ProblemPage';
import { getRecord, resetProgressForTests } from './progress';
import { normalizeProblem } from './problem';
import { RAW_17, RAW_18 } from './fixtures';

const dataset: DatasetSpec = {
  name: 'payments',
  tables: { payments: { columns: [{ name: 'agent_id', type: 'TEXT' }], rows: [['AGT001'], ['AGT002']] } },
};
const ok = (rows: SqlResult['rows'], columns = ['agent_id', 'net_paid']): SqlResult => ({ columns, rows, error_he: null, error_raw: null, ms: 1, truncated: false, rowCount: rows.length });

function Wrap({ children, path = '/' }: { children: ReactNode; path?: string }) {
  return (
    <MemoryRouter initialEntries={[path]}>
      <LinkProvider render={({ to, ...rest }) => <a href={to} {...rest} />}>
        <DeviceProvider device="desktop">
          <ToastProvider>{children}</ToastProvider>
        </DeviceProvider>
      </LinkProvider>
    </MemoryRouter>
  );
}

beforeEach(() => {
  localStorage.clear();
  resetProgressForTests();
  run.mockReset();
  vi.mocked(content.loadArenaProblems).mockResolvedValue([normalizeProblem(RAW_17), normalizeProblem(RAW_18)]);
  vi.mocked(content.loadProblemDataset).mockResolvedValue(dataset);
  vi.mocked(content.loadTermNames).mockResolvedValue({ 'window-function': 'פונקציית חלון', deduplication: 'הסרת כפילויות', join: 'צירוף טבלאות' });
});

/** Radix tabs switch on pointer-down, not on click. */
function selectTab(name: string | RegExp) {
  fireEvent.mouseDown(screen.getByRole('tab', { name }));
}

async function openProblem() {
  render(
    <Wrap>
      <ProblemPage params={{ id: 'sql-017' }} />
    </Wrap>,
  );
  await screen.findByRole('heading', { level: 1 });
  await waitFor(() => expect(screen.getByRole('button', { name: 'בדוק תשובה' })).toBeEnabled());
}

describe('ProblemPage', () => {
  it('shows the problem, its tables and the topic names in Hebrew', async () => {
    await openProblem();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('תשלומים נטו אחרי הסרת כפילויות');
    expect(screen.getByText('הסרת כפילויות', { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'הטבלאות' })).toBeInTheDocument();
    expect(screen.getByText('שאלת ראיון')).toBeInTheDocument();
  });

  it('says so when the problem does not exist', async () => {
    render(
      <Wrap>
        <ProblemPage params={{ id: 'sql-999' }} />
      </Wrap>,
    );
    expect(await screen.findByText('השאלה לא נמצאה')).toBeInTheDocument();
  });

  it('runs the query and shows the table', async () => {
    run.mockResolvedValue(ok([['AGT001', 1200]]));
    await openProblem();
    fireEvent.click(screen.getByRole('button', { name: 'הרץ' }));
    expect(await screen.findByText('AGT001', { selector: 'td' })).toBeInTheDocument();
    expect(run).toHaveBeenCalledWith('SELECT 1;');
  });

  it('explains a known wrong answer, then marks the problem solved on the right one', async () => {
    await openProblem();
    run.mockResolvedValueOnce(ok([['AGT001', 2400]]));
    fireEvent.click(screen.getByRole('button', { name: 'בדוק תשובה' }));
    expect(await screen.findByText('נספר פעמיים.')).toBeInTheDocument();
    expect(getRecord('sql-017')).toMatchObject({ attempts: 1, passed: false });

    run.mockResolvedValueOnce(ok([['AGT001', 1200]]));
    fireEvent.click(screen.getByRole('button', { name: 'בדוק תשובה' }));
    await waitFor(() => expect(getRecord('sql-017')?.passed).toBe(true));
    expect(await screen.findByText('נפתר', { selector: 'b' })).toBeInTheDocument();
    expect(getRecord('sql-017')?.assisted).toBe(false);
  });

  it('does not count a query that failed to run as an attempt', async () => {
    await openProblem();
    run.mockResolvedValueOnce({ ...ok([]), columns: [], error_he: 'שגיאת תחביר', error_raw: 'near x' });
    fireEvent.click(screen.getByRole('button', { name: 'בדוק תשובה' }));
    expect(await screen.findByText('שגיאת תחביר')).toBeInTheDocument();
    expect(getRecord('sql-017')).toBeUndefined();
  });

  it('records a hint once and a pass after the solution as "assisted"', async () => {
    await openProblem();
    selectTab('רמזים');
    fireEvent.click(screen.getByRole('button', { name: 'הצג רמז ראשון' }));
    expect(screen.getByText('רמז ראשון')).toBeInTheDocument();
    expect(getRecord('sql-017')?.hints).toBe(1);

    selectTab(/פתרון/);
    fireEvent.click(screen.getByRole('button', { name: 'הצג פתרון' }));
    fireEvent.click(screen.getByRole('button', { name: 'כן, הצג את הפתרון' }));
    expect(await screen.findByText(/בוחר גרסה אחת לכל תשלום/)).toBeInTheDocument();

    run.mockResolvedValueOnce(ok([['AGT001', 1200]]));
    fireEvent.click(screen.getByRole('button', { name: 'בדוק תשובה' }));
    await waitFor(() => expect(getRecord('sql-017')?.passed).toBe(true));
    expect(getRecord('sql-017')?.assisted).toBe(true);
  });

  it('interview mode: no hints, and solving ends the interview with a summary', async () => {
    await openProblem();
    fireEvent.click(screen.getByRole('button', { name: 'התחל ראיון' }));
    expect(screen.getByRole('timer')).toBeInTheDocument();
    selectTab('רמזים');
    expect(screen.queryByRole('button', { name: 'הצג רמז ראשון' })).toBeNull();
    expect(screen.getByText(/אין רמזים/)).toBeInTheDocument();

    run.mockResolvedValueOnce(ok([['AGT001', 1200]]));
    fireEvent.click(screen.getByRole('button', { name: 'בדוק תשובה' }));
    expect(await screen.findByText('עברת את הראיון')).toBeInTheDocument();
    expect(getRecord('sql-017')?.interview?.passed).toBe(true);
  });

  it('interview mode: giving up reports it and opens the hints again', async () => {
    await openProblem();
    fireEvent.click(screen.getByRole('button', { name: 'התחל ראיון' }));
    fireEvent.click(screen.getByRole('button', { name: 'סיים וותר' }));
    expect(await screen.findByText('סיימת בלי פתרון נכון')).toBeInTheDocument();
    expect(getRecord('sql-017')?.interview?.passed).toBe(false);
    selectTab('רמזים');
    expect(screen.getByRole('button', { name: 'הצג רמז ראשון' })).toBeInTheDocument();
  });

  it('restores an unsaved draft when you come back', async () => {
    localStorage.setItem('atlas.arena.code.v1', JSON.stringify({ 'sql-017': 'SELECT 42;' }));
    await openProblem();
    expect((screen.getByRole('textbox', { name: 'עורך SQL' }) as HTMLTextAreaElement).value).toBe('SELECT 42;');
    fireEvent.click(screen.getByRole('button', { name: 'אפס' }));
    expect((screen.getByRole('textbox', { name: 'עורך SQL' }) as HTMLTextAreaElement).value).toBe('SELECT 1;');
  });

  it('links to the next problem', async () => {
    await openProblem();
    expect(screen.getByRole('link', { name: /שאלה 18/ })).toHaveAttribute('href', '/arena/sql-018');
  });
});

describe('ArenaPage', () => {
  async function openList(path = '/arena') {
    render(
      <Wrap path={path}>
        <ArenaPage />
      </Wrap>,
    );
    await screen.findByRole('heading', { level: 1 });
  }

  it('lists the problems with a solved counter', async () => {
    await openList();
    expect(screen.getByText('נפתרו 0 מתוך 2')).toBeInTheDocument();
    const cards = screen.getAllByRole('listitem').filter((li) => li.querySelector('a[href^="/arena/"]'));
    expect(cards).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'התחילו משאלה 1' })).toHaveAttribute('href', '/arena/sql-017');
  });

  it('filters by difficulty and shows an empty state with a way back', async () => {
    await openList('/arena?d=hard');
    expect(screen.getByText('אין שאלות שמתאימות לסינון')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'נקה סינון' }));
    expect(await screen.findByText('2 שאלות')).toBeInTheDocument();
  });

  it('filters by topic chip', async () => {
    await openList();
    const group = screen.getByRole('group', { name: 'נושאים' });
    fireEvent.click(within(group).getByRole('button', { name: /צירוף טבלאות/ }));
    expect(screen.getByText('1 מתוך 2 שאלות')).toBeInTheDocument();
  });

  it('marks solved problems and can show only the open ones', async () => {
    const { recordAttempt } = await import('./progress');
    recordAttempt('sql-017', { difficulty: 'medium' }, true, 1000, false);
    await openList('/arena?s=open');
    expect(screen.getByText('1 מתוך 2 שאלות')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'המשיכו משאלה 18' })).toBeInTheDocument();
  });

  it('shows a retry when the content does not load', async () => {
    vi.mocked(content.loadArenaProblems).mockRejectedValueOnce(new Error('x'));
    render(
      <Wrap>
        <ArenaPage />
      </Wrap>,
    );
    expect(await screen.findByText('לא הצלחנו לטעון את השאלות')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'נסה שוב' }));
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
  });
});
