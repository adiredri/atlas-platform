import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Search } from 'lucide-react';
import { AppLink, Chip, EmptyState, IsoNode, SkeletonBlock, normalize } from '@/ui';
import { AreaPage, INTERVIEW_NAV, Panel, Section } from '@/features/progress/Frame';
import { useIndex, useInterviewMeta, useQuestions, useRoleChoice, useRoles } from '@/features/progress/hooks';
import { RolePicker } from '@/features/progress/parts';
import { LEVEL_LABEL } from './QuestionView';

/** The question bank with filters: round, level, "only my role", and a text search. Lesson interview questions follow below. */
export default function BankPage() {
  const [params, setParams] = useSearchParams();
  const bank = useQuestions();
  const meta = useInterviewMeta();
  const roles = useRoles();
  const index = useIndex();
  const [roleId, setRoleId] = useRoleChoice();
  const [text, setText] = useState('');
  const round = params.get('round') ?? '';
  const level = Number(params.get('level') ?? 0);
  const mine = params.get('mine') !== '0';
  const set = (k: string, v: string) =>
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        if (v) n.set(k, v);
        else n.delete(k);
        return n;
      },
      { replace: true },
    );

  const list = useMemo(() => {
    if (bank.status !== 'ready') return [];
    const q = normalize(text);
    const depth = new Map((meta.status === 'ready' ? meta.data.rounds : []).map((r) => [r.id, r.depth[roleId] ?? 0]));
    return bank.data
      .filter((x) => (!round || x.round === round) && (!level || x.level === level))
      .filter((x) => !mine || (depth.size === 0 ? true : (depth.get(x.round) ?? 0) > 0) && (!x.roles || x.roles.includes(roleId)))
      .filter((x) => !q || normalize(`${x.q} ${x.model_answer}`).includes(q))
      .sort((a, b) => a.level - b.level || a.id.localeCompare(b.id));
  }, [bank, meta, roleId, round, level, mine, text]);

  const rounds = meta.status === 'ready' ? meta.data.rounds : [];
  const lessonQs = useMemo(() => {
    if (index.status !== 'ready') return [];
    const q = normalize(text);
    return index.data.lessons.filter((l) => l.interview_q && (!q || normalize(`${l.interview_q} ${l.title_he}`).includes(q)));
  }, [index, text]);

  let body;
  if (bank.status === 'error') body = <EmptyState icon={<Search />} title="לא הצלחנו לטעון את הבנק" hint="בדקו את החיבור ונסו שוב." />;
  else if (bank.status === 'loading') body = <SkeletonBlock lines={6} />;
  else
    body = (
      <>
        <Section id="bank" title={`${list.length} שאלות`}>
          {list.length === 0 ? (
            <p className="text-sm text-t2">אין שאלות שמתאימות לסינון. נסו להסיר מסנן.</p>
          ) : (
            <ul className="m-0 grid list-none grid-cols-[minmax(0,1fr)] gap-2 p-0">
              {list.map((x) => (
                <li key={x.id}>
                  <AppLink to={`/interview/q/${x.id}`} className="grid gap-1.5 rounded-lg border border-bd bg-s1 p-3.5 text-t1 no-underline hover:shadow-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <Chip>{rounds.find((r) => r.id === x.round)?.he ?? x.round}</Chip>
                      <Chip tone="level">{LEVEL_LABEL[x.level]}</Chip>
                    </span>
                    <span className="text-base font-semibold leading-snug">
                      <IsoNode>{x.q}</IsoNode>
                    </span>
                  </AppLink>
                </li>
              ))}
            </ul>
          )}
        </Section>
        {lessonQs.length > 0 && (
          <Section id="lessons" title={`שאלות מתוך השיעורים (${lessonQs.length})`} hint="בסוף כל שיעור יש שאלה בסגנון ראיון, עם תשובה ומחוון. כל השיעורים שסיימתם נכנסים גם לחזרות.">
            <ul className="m-0 grid list-none grid-cols-[minmax(0,1fr)] gap-2 p-0 lg:grid-cols-2">
              {lessonQs.slice(0, 40).map((l) => (
                <li key={l.id}>
                  <AppLink to={`/lesson/${l.id}`} className="grid h-full gap-1 rounded-lg border border-bd bg-s1 p-3 text-t1 no-underline hover:shadow-1">
                    <span className="text-xs text-t2">
                      <IsoNode>{l.title_he}</IsoNode>
                    </span>
                    <span className="text-sm font-semibold">
                      <IsoNode>{l.interview_q}</IsoNode>
                    </span>
                  </AppLink>
                </li>
              ))}
            </ul>
          </Section>
        )}
      </>
    );

  return (
    <AreaPage title="בנק שאלות" lead="סננו לפי סבב, רמה ותפקיד, פתחו שאלה וענו לפני שאתם מציצים בתשובה." nav={INTERVIEW_NAV} navLabel="דפי חדר הראיונות">
      <Panel>
        {roles.status === 'ready' && <RolePicker roles={roles.data.roles} value={roleId} onChange={setRoleId} />}
        <div className="grid grid-cols-[minmax(0,1fr)] gap-2 lg:grid-cols-4">
          <label className="grid gap-1 text-sm font-semibold">
            סבב
            <select value={round} onChange={(e) => set('round', e.target.value)} className="h-touch rounded-md border border-bd bg-s2 px-2 text-base font-normal lg:h-ctl">
              <option value="">כל הסבבים</option>
              {rounds.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.he}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            רמה
            <select value={level || ''} onChange={(e) => set('level', e.target.value)} className="h-touch rounded-md border border-bd bg-s2 px-2 text-base font-normal lg:h-ctl">
              <option value="">כל הרמות</option>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {LEVEL_LABEL[n]}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-semibold lg:col-span-2">
            חיפוש
            <input value={text} onChange={(e) => setText(e.target.value)} className="h-touch rounded-md border border-bd bg-s2 px-3 text-base font-normal lg:h-ctl" placeholder="מילה מהשאלה או מהתשובה" />
          </label>
        </div>
        <label className="flex min-h-touch items-center gap-2 text-sm lg:min-h-0">
          <input type="checkbox" className="size-4" checked={mine} onChange={(e) => set('mine', e.target.checked ? '' : '0')} />
          רק סבבים ושאלות שרלוונטיים לתפקיד שבחרתי
        </label>
      </Panel>
      {body}
    </AreaPage>
  );
}
