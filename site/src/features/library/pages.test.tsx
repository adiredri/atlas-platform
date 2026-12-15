import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DeviceProvider, LinkProvider } from '@/ui';

vi.mock('./data', () => ({
  loadGlossary: vi.fn(),
  loadDomains: vi.fn(),
  loadTerm: vi.fn(),
  loadEntry: vi.fn(),
  loadLessonTitles: vi.fn(),
}));
vi.mock('./icons', () => ({ useIcons: () => ({}), loadIcons: async () => ({}) }));

import * as data from './data';
import LibraryPage from './LibraryPage';
import TermPage from './TermPage';
import type { GlossaryDomain, GlossaryTerm } from './types';

const DOMAINS: GlossaryDomain[] = [
  { id: 'storage', he: 'אחסון', en: 'Storage', stage: 'storage' },
  { id: 'orchestration', he: 'תזמור', en: 'Orchestration', stage: 'cross' },
];
const base: Pick<GlossaryTerm, 'icon' | 'aliases' | 'short' | 'long' | 'lessons' | 'see' | 'status'> = { icon: null, aliases: [], short: '', long: null, lessons: [], see: [], status: 'ready' };
const TERMS: GlossaryTerm[] = [
  { ...base, id: 'scd2', en: 'SCD Type 2', he: 'ממד משתנה לאט', kind: 'term', domains: ['storage'], tier: 1, short: 'כל שינוי יוצר שורה חדשה', in_project: true, has_long: true, lessons: ['m05-l3'], see: ['orchestration'] },
  { ...base, id: 'orchestration', en: 'Orchestration', he: 'תזמור', kind: 'term', domains: ['orchestration'], tier: 1, short: 'ניהול סדר הרצה', aliases: ['תזמון'] },
  { ...base, id: 'delta-lake', en: 'Delta Lake', he: 'פורמט טבלאות', kind: 'tool', domains: ['storage'], tier: 1, short: 'שכבת טבלאות מעל Parquet' },
];

function Wrap({ children, path = '/library' }: { children: ReactNode; path?: string }) {
  return (
    <MemoryRouter initialEntries={[path]}>
      <LinkProvider render={({ to, ...rest }) => <a href={to} {...rest} />}>
        <DeviceProvider device="desktop">{children}</DeviceProvider>
      </LinkProvider>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.mocked(data.loadGlossary).mockResolvedValue(TERMS);
  vi.mocked(data.loadDomains).mockResolvedValue(DOMAINS);
  vi.mocked(data.loadLessonTitles).mockResolvedValue(new Map([['m05-l3', 'איך דימנשן זוכר את העבר']]));
  vi.mocked(data.loadTerm).mockImplementation(async (id) => TERMS.find((t) => t.id === id));
  vi.mocked(data.loadEntry).mockResolvedValue({ id: 'scd2', html: '<h2>מה זה</h2><p>הסבר מורחב</p>' });
});

describe('LibraryPage', () => {
  it('lists every entry and filters by search, kind and letter', async () => {
    render(<Wrap><LibraryPage /></Wrap>);
    expect(await screen.findByText('3 ערכים')).toBeInTheDocument();
    expect(screen.getAllByRole('link')).toHaveLength(3);

    fireEvent.change(screen.getByRole('searchbox', { name: 'חיפוש במילון' }), { target: { value: 'תזמון' } });
    await waitFor(() => expect(screen.getByText('1 מתוך 3 ערכים')).toBeInTheDocument());
    expect(screen.getByRole('link', { name: /תזמור/ })).toHaveAttribute('href', '/term/orchestration');

    fireEvent.change(screen.getByRole('searchbox', { name: 'חיפוש במילון' }), { target: { value: '' } });
    fireEvent.click(within(screen.getByRole('group', { name: 'סוג ערך' })).getByRole('button', { name: 'כלי' }));
    await waitFor(() => expect(screen.getByText('1 מתוך 3 ערכים')).toBeInTheDocument());
    expect(screen.getByRole('link', { name: /Delta Lake/ })).toBeInTheDocument();
  });

  it('dims letters that have no entries and filters on the Hebrew letter', async () => {
    render(<Wrap><LibraryPage /></Wrap>);
    await screen.findByText('3 ערכים');
    const strip = screen.getByRole('group', { name: 'אותיות בעברית' });
    expect(within(strip).getByRole('button', { name: /^ב,/ })).toBeDisabled();
    fireEvent.click(within(strip).getByRole('button', { name: /^ת,/ }));
    await waitFor(() => expect(screen.getByText('1 מתוך 3 ערכים')).toBeInTheDocument());
  });

  it('says so, and offers to clear the filters, when nothing matches', async () => {
    render(<Wrap path="/library?q=zzzz"><LibraryPage /></Wrap>);
    expect(await screen.findByText('לא נמצא ערך שמתאים')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'נקה סינון' }));
    expect(await screen.findByText('3 ערכים')).toBeInTheDocument();
  });
});

describe('TermPage', () => {
  it('shows the definition, the extended entry, related entries and the lessons that teach it', async () => {
    render(<Wrap path="/term/scd2"><TermPage params={{ id: 'scd2' }} /></Wrap>);
    expect(await screen.findByRole('heading', { level: 1, name: /ממד משתנה לאט/ })).toBeInTheDocument();
    expect(await screen.findByText('הסבר מורחב')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'תזמור' })).toHaveAttribute('href', '/term/orchestration');
    expect(await screen.findByRole('link', { name: 'איך דימנשן זוכר את העבר' })).toHaveAttribute('href', '/lesson/m05-l3');
  });

  it('shows a friendly message for an entry that does not exist', async () => {
    render(<Wrap path="/term/nope"><TermPage params={{ id: 'nope' }} /></Wrap>);
    expect(await screen.findByText('הערך הזה לא נמצא במילון')).toBeInTheDocument();
  });
});
