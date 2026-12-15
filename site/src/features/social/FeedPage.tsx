import { useState } from 'react';
import { Activity, HandHeart, Medal } from 'lucide-react';
import { AppLink, Button, EmptyState, SkeletonBlock, useToast } from '@/ui';
import { giveKudos, loadFeed, takeBackKudos, errorText, loadWeek, type Feed } from './api';
import { PersonLine, Panel, Section, SocialPage } from './Frame';
import { useFriends, useQuery, type Friends } from './hooks';
import { buildBoard } from './lib/leaderboard';
import { mondayOf } from '@/features/progress/lib/summary';
import { useModuleNames } from './names';
import type { FeedRow } from './types';

const when = (iso: string) => new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

/** One sentence per milestone. `names` turns a module or lesson id into its Hebrew title when the content is loaded. */
export function feedText(r: FeedRow, names: Map<string, string>): string {
  const label = (id: string | null) => (id ? (names.get(id) ?? id) : '');
  switch (r.kind) {
    case 'lesson_completed':
      return `סיים את השיעור ${label(r.ref_id)}`;
    case 'module_completed':
      return `סיים את כל המודול ${label(r.ref_id)}`;
    case 'problem_solved': {
      const d = r.meta.difficulty;
      const level = d === 'hard' ? ' קשה' : d === 'medium' ? ' בינונית' : d === 'easy' ? ' קלה' : '';
      return `פתר שאלה${level} בזירה (${r.ref_id ?? ''})`;
    }
    case 'streak_milestone':
      return `הגיע לרצף של ${String(r.meta.days ?? '')} ימים`;
  }
}

export function feedLink(r: FeedRow): string | null {
  if (r.kind === 'lesson_completed' && r.ref_id) return `/lesson/${r.ref_id}`;
  if (r.kind === 'problem_solved' && r.ref_id) return `/arena/${r.ref_id}`;
  return null;
}

export default function FeedPage() {
  const f = useFriends();
  const visible = f.lists.friends.filter((id) => f.visibility.has(id));
  const q = useQuery(`feed:${visible.join(',')}:${f.status}`, () => (f.status === 'ready' ? loadFeed(visible) : new Promise<Feed>(() => undefined)));
  const names = useModuleNames();
  return (
    <SocialPage title="פיד וכל הכבוד" lead="מה חברים עשו לאחרונה. כל הכבוד בלחיצה אחת, והחבר מקבל התראה.">
      {f.status !== 'ready' || q.status === 'loading' ? (
        <SkeletonBlock lines={5} />
      ) : q.status === 'failed' ? (
        <EmptyState icon={<Activity />} title="לא הצלחנו לטעון את הפיד" action={<Button onClick={q.reload}>נסה שוב</Button>} />
      ) : (
        <>
          <WeekGlance f={f} />
          <Section id="feed" title="פעילות אחרונה">
            {q.value.rows.length === 0 ? (
              <EmptyState icon={<Activity />} title="עוד אין פעילות להציג" hint={f.lists.friends.length === 0 ? 'כשיהיו לך חברים, הישגים שלהם יופיעו כאן.' : 'חברים שבחרו פרטיות ״פרטי״ לא מופיעים כאן.'} action={f.lists.friends.length === 0 ? <AppLink to="/friends" className="text-sm font-semibold">להוספת חבר</AppLink> : undefined} />
            ) : (
              <ul className="m-0 grid list-none gap-2 p-0">
                {q.value.rows.map((r) => (
                  <FeedItem key={r.id} row={r} f={f} feed={q.value} names={names} onChanged={q.reload} />
                ))}
              </ul>
            )}
          </Section>
        </>
      )}
    </SocialPage>
  );
}

function FeedItem({ row, f, feed, names, onChanged }: { row: FeedRow; f: Friends; feed: Feed; names: Map<string, string>; onChanged: () => void }) {
  const { show } = useToast();
  const [busy, setBusy] = useState(false);
  const person = f.people.get(row.user_id);
  const given = feed.given.has(row.id);
  const link = feedLink(row);
  const toggle = async () => {
    setBusy(true);
    try {
      await (given ? takeBackKudos(row.id, f.me ?? '') : giveKudos(row.id, row.user_id));
      onChanged();
    } catch (e) {
      show({ title: errorText(e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <li>
      <Panel>
        <PersonLine person={person} />
        <p className="m-0 text-base">
          {link ? <AppLink to={link}>{feedText(row, names)}</AppLink> : feedText(row, names)}
        </p>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-t2">{when(row.created_at)}</span>
          <Button size="sm" variant={given ? 'secondary' : 'quiet'} aria-pressed={given} loading={busy} icon={<HandHeart className="size-4" aria-hidden="true" />} onClick={() => void toggle()}>
            {given ? 'נתת כל הכבוד' : 'כל הכבוד'}
          </Button>
        </div>
      </Panel>
    </li>
  );
}

/** The top of the weekly board, in one line: where I stand this week, with a link to the full board. */
function WeekGlance({ f }: { f: Friends }) {
  const week = mondayOf(new Date());
  const ids = [f.me ?? '', ...f.lists.friends.filter((id) => f.visibility.has(id))];
  const q = useQuery(`glance:${ids.join(',')}:${week}`, () => loadWeek(ids, week));
  if (q.status !== 'ready' || !f.me || ids.length < 2) return null;
  const board = buildBoard(q.value, ids, f.me);
  const mine = board.find((b) => b.me);
  if (!mine) return null;
  return (
    <Panel className="flex-wrap items-center sm:grid-cols-[minmax(0,1fr)_auto]">
      <span className="flex items-center gap-2 text-base">
        <Medal className="size-5 text-pri-ink" aria-hidden="true" />
        השבוע אתה במקום <b>{mine.rank}</b> מתוך {board.length} חברים, עם {mine.points} נקודות.
      </span>
      <AppLink to="/friends/board" className="text-sm font-semibold">
        לדירוג המלא
      </AppLink>
    </Panel>
  );
}
