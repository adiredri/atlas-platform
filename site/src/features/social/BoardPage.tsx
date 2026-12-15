import { Award, Medal, Trophy } from 'lucide-react';
import { Badge, Button, EmptyState, SkeletonBlock } from '@/ui';
import { mondayOf } from '@/features/progress/lib/summary';
import { loadWeek } from './api';
import { Avatar, Panel, Section, SocialPage } from './Frame';
import { useFriends, useQuery } from './hooks';
import { buildBoard } from './lib/leaderboard';
import { displayName } from './lib/friends';

export default function BoardPage() {
  const f = useFriends();
  const week = mondayOf(new Date());
  const ids = f.me ? [f.me, ...f.lists.friends.filter((id) => f.visibility.has(id))] : [];
  const hidden = f.lists.friends.length - (ids.length - 1);
  const q = useQuery(`board:${ids.join(',')}:${week}:${f.status}`, () => (f.status === 'ready' ? loadWeek(ids, week) : new Promise<never>(() => undefined)));
  const board = q.status === 'ready' && f.me ? buildBoard(q.value, ids, f.me) : [];
  return (
    <SocialPage title="דירוג שבועי" lead="רק בין חברים, ורק לשבוע הנוכחי: מי שהצטרף מאוחר יכול לנצח בשבוע אחד. הדירוג מתאפס מדי שבוע.">
      {f.status !== 'ready' || q.status === 'loading' ? (
        <SkeletonBlock lines={5} />
      ) : q.status === 'failed' ? (
        <EmptyState icon={<Trophy />} title="לא הצלחנו לטעון את הדירוג" action={<Button onClick={q.reload}>נסה שוב</Button>} />
      ) : (
        <Section id="board" title="השבוע" hint="נקודות: שיעור שהושלם 10, שאלה שנפתרה 5 / 10 / 20 לפי קושי, חזרה בזמן 2. שוויון בנקודות מתחלק לפי דקות לימוד.">
          <ol className="m-0 grid list-none gap-2 p-0" aria-label="דירוג שבועי">
            {board.map((r) => {
              const person = f.people.get(r.user_id);
              return (
                <li key={r.user_id}>
                  <Panel className={r.me ? 'border-pri' : ''}>
                    <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3">
                      <span className="grid size-9 place-items-center rounded-full bg-s2 text-base font-bold">
                        <span className="sr-only">מקום {r.rank}</span>
                        <span aria-hidden="true" className="grid place-items-center">
                          {r.rank === 1 ? <Medal className="size-5 text-warn" /> : r.rank}
                        </span>
                      </span>
                      <span className="flex min-w-0 items-center gap-2">
                        <Avatar person={person} />
                        <b className="truncate">{r.me ? 'אני' : displayName(person)}</b>
                        {r.me && <Badge tone="brand">אני</Badge>}
                      </span>
                      <span className="text-end">
                        <b className="text-lg">{r.points}</b>
                        <span className="block text-xs text-t2">נקודות</span>
                      </span>
                    </div>
                    <p className="m-0 text-sm text-t2">
                      {r.lessons} שיעורים · {r.problems} שאלות · {r.minutes} דקות
                    </p>
                  </Panel>
                </li>
              );
            })}
          </ol>
          {board.length < 2 && <EmptyState icon={<Award />} title="הדירוג מתחיל כשיש חבר" hint="הוסיפו חבר, וגם הוא יופיע כאן." />}
          {hidden > 0 && <p className="text-sm text-t2">{hidden === 1 ? 'חבר אחד בחר' : `${hidden} חברים בחרו`} פרטיות ״פרטי״, ולכן {hidden === 1 ? 'הוא לא מופיע' : 'הם לא מופיעים'} בדירוג.</p>}
        </Section>
      )}
    </SocialPage>
  );
}
