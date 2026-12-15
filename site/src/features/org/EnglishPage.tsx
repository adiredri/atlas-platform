import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { Badge, Button, Callout, IsoNode, Ltr, QuizOption, SegmentedControl, TabPanel, Tabs, type QuizState } from '@/ui';
import { buildRoleplayPrompt, LEVEL_LABEL, type RoleplayLevel } from '@/platform/tutor/scenarios/roleplay';
import { Frame, Section } from './OrgFrame';
import { useEnglish } from './data';
import { levelForScore } from './lib';
import { SpeakButton } from './speech';
import type { EnglishLevelCheck, FalseFriendsFile, LevelQuestion, PronunciationFile, ScenariosFile } from './types';

const LEVEL_KEY = 'atlas.english.level.v1';
const LETTERS = ['א', 'ב', 'ג', 'ד'];

function savedLevel(): RoleplayLevel | undefined {
  try {
    const v = localStorage.getItem(LEVEL_KEY);
    return v === 'simple' || v === 'normal' || v === 'advanced' ? v : undefined;
  } catch {
    return undefined;
  }
}

export default function EnglishPage() {
  const [tab, setTab] = useState('level');
  const check = useEnglish<EnglishLevelCheck>('level-check');
  return (
    <Frame title="אנגלית עסקית" lead="אנגלית לפגישות ולעבודה: מבחן רמה קצר, הגייה של מונחים מקצועיים, חברים מטעים ותרגול שיחה. הביטויים של כל פגישה נמצאים בדף הפגישה." state={check}>
      {(lc) => (
        <Tabs
          label="חלקי האנגלית"
          value={tab}
          onValueChange={setTab}
          items={[
            { value: 'level', label: 'מבחן רמה' },
            { value: 'pron', label: 'הגייה' },
            { value: 'friends', label: 'חברים מטעים' },
            { value: 'scenarios', label: 'תרגול שיחה' },
          ]}
        >
          <TabPanel value="level" className="pt-4"><LevelCheck lc={lc} /></TabPanel>
          <TabPanel value="pron" className="pt-4">{tab === 'pron' && <Pronunciation />}</TabPanel>
          <TabPanel value="friends" className="pt-4">{tab === 'friends' && <FalseFriends />}</TabPanel>
          <TabPanel value="scenarios" className="pt-4">{tab === 'scenarios' && <Scenarios />}</TabPanel>
        </Tabs>
      )}
    </Frame>
  );
}

function LevelCheck({ lc }: { lc: EnglishLevelCheck }) {
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [level, setLevel] = useState<RoleplayLevel | undefined>(savedLevel);
  const closed = lc.questions.filter((q) => q.options && q.skill !== 'writing');
  const writing = lc.questions.filter((q) => q.skill === 'writing');
  const done = closed.every((q) => answers[q.id] !== undefined);
  const right = closed.filter((q) => q.options?.[answers[q.id] ?? -1]?.correct).length;

  const finish = () => {
    const l = levelForScore(right);
    setLevel(l);
    try {
      localStorage.setItem(LEVEL_KEY, l);
    } catch {
      /* private mode: the result is still shown */
    }
  };

  return (
    <div className="grid min-w-0 max-w-page gap-5">
      <p className="text-md"><IsoNode>{lc.intro_he}</IsoNode></p>
      {level && (
        <Callout kind="tip" title={`הרמה שלך: ${LEVEL_LABEL[level]}`}>
          <IsoNode>{`${lc.levels[level]} תשובות נכונות. תרחישי התרגול ייפתחו ברמה הזו.`}</IsoNode>
        </Callout>
      )}
      {closed.map((q, i) => (
        <Question key={q.id} q={q} n={i + 1} chosen={answers[q.id]} onPick={(k) => setAnswers((a) => ({ ...a, [q.id]: k }))} />
      ))}
      <Section id="writing" title="כתיבה" hint="שתי משימות כתיבה. הן לא נספרות בציון, ואפשר לבדוק את עצמכם מול המחוון.">
        {writing.map((q) => (
          <WritingTask key={q.id} q={q} />
        ))}
      </Section>
      <div className="flex flex-wrap items-center gap-3">
        <Button disabled={!done} onClick={finish}>חשב את הרמה שלי</Button>
        <p role="status" className="text-sm text-t2">{done ? `${right} מתוך ${closed.length} נכונות` : `נותרו ${closed.filter((q) => answers[q.id] === undefined).length} שאלות`}</p>
      </div>
    </div>
  );
}

function Question({ q, n, chosen, onPick }: { q: LevelQuestion; n: number; chosen: number | undefined; onPick: (i: number) => void }) {
  const state = (i: number): QuizState => {
    if (chosen === undefined) return 'idle';
    const right = q.options?.[i]?.correct === true;
    return i === chosen ? (right ? 'correct' : 'wrong') : right ? 'correct' : 'idle';
  };
  return (
    <fieldset className="grid gap-2 border-0 p-0">
      <legend className="mb-1 text-md font-semibold [overflow-wrap:anywhere]"><span className="text-t2">{n}. </span><IsoNode>{q.q}</IsoNode></legend>
      {q.passage && <blockquote className="m-0 rounded-md border border-bd bg-s2 p-3 text-sm" dir="ltr"><Ltr>{q.passage}</Ltr></blockquote>}
      {q.say && (
        <p className="flex items-center gap-2 text-sm text-t2">
          <SpeakButton text={q.say} label="השמעת הקטע" />
          <span>הקטע נשמע מהדפדפן.</span>
          {chosen !== undefined && <Ltr className="text-t1">{q.say}</Ltr>}
        </p>
      )}
      <div role="radiogroup" aria-label={`שאלה ${n}`} className="grid gap-2">
        {q.options?.map((o, i) => (
          <QuizOption key={o.text} letter={LETTERS[i] ?? String(i + 1)} state={state(i)} disabled={chosen !== undefined} explanation={chosen !== undefined && (i === chosen || o.correct) ? o.explain : undefined} onSelect={() => onPick(i)}>
            {o.text}
          </QuizOption>
        ))}
      </div>
    </fieldset>
  );
}

function WritingTask({ q }: { q: LevelQuestion }) {
  const [text, setText] = useState('');
  return (
    <div className="grid gap-2 rounded-lg border border-bd bg-s1 p-3">
      <p className="font-semibold"><IsoNode>{q.q}</IsoNode></p>
      <label className="grid gap-1 text-sm">
        <span className="sr-only">התשובה שלך באנגלית</span>
        <textarea dir="ltr" value={text} onChange={(e) => setText(e.target.value)} rows={4} className="w-full rounded-md border border-bd bg-s1 p-2 text-sm text-t1" />
      </label>
      <details>
        <summary className="cursor-pointer text-sm font-semibold">מחוון לבדיקה עצמית</summary>
        <ul className="m-0 mt-1.5 grid list-disc gap-1 ps-5 text-sm">
          {q.rubric?.map((r) => (
            <li key={r}><IsoNode>{r}</IsoNode></li>
          ))}
        </ul>
      </details>
    </div>
  );
}

function Pronunciation() {
  const state = useEnglish<PronunciationFile>('pronunciation');
  return (
    <Frameless state={state}>
      {(p) => (
        <div className="grid min-w-0 max-w-page gap-3">
          <p className="text-md"><IsoNode>{p.intro_he}</IsoNode></p>
          <ul className="m-0 grid list-none gap-2 p-0 sm:grid-cols-2">
            {p.items.map((it) => (
              <li key={it.id} className="flex items-start justify-between gap-2 rounded-md border border-bd bg-s1 p-2.5">
                <span className="grid gap-0.5 text-sm">
                  <Ltr className="font-semibold">{it.word}</Ltr>
                  <span><IsoNode>{it.say_he}</IsoNode></span>
                  <span className="text-t2"><IsoNode>{it.note}</IsoNode></span>
                </span>
                <SpeakButton text={it.word} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </Frameless>
  );
}

function FalseFriends() {
  const state = useEnglish<FalseFriendsFile>('false-friends');
  return (
    <Frameless state={state}>
      {(f) => (
        <div className="grid min-w-0 max-w-page gap-3">
          <p className="text-md"><IsoNode>{f.intro_he}</IsoNode></p>
          <ul className="m-0 grid list-none gap-2 p-0">
            {f.items.map((it) => (
              <li key={it.id} className="grid gap-1 rounded-md border border-bd bg-s1 p-3 text-sm">
                <p className="flex flex-wrap items-center gap-2"><Ltr className="text-md font-semibold">{it.en}</Ltr><Badge tone="warn">{`לא: ${it.trap}`}</Badge><SpeakButton text={it.en} /></p>
                <p><IsoNode>{`משמעות: ${it.meaning}`}</IsoNode></p>
                <p className="flex items-center gap-2 text-t2"><Ltr>{it.example}</Ltr><SpeakButton text={it.example} label="השמעת המשפט" /></p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Frameless>
  );
}

function Scenarios() {
  const state = useEnglish<ScenariosFile>('scenarios');
  const [level, setLevel] = useState<RoleplayLevel>(savedLevel() ?? 'normal');
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(id);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      setCopied(null);
    }
  };
  return (
    <Frameless state={state}>
      {(s) => (
        <div className="grid min-w-0 max-w-page gap-4">
          <p className="text-md"><IsoNode>{s.intro_he}</IsoNode></p>
          <SegmentedControl
            label="רמת קושי"
            value={level}
            onValueChange={(v) => setLevel(v as RoleplayLevel)}
            items={(['simple', 'normal', 'advanced'] as const).map((l) => ({ value: l, label: LEVEL_LABEL[l] }))}
          />
          <ul className="m-0 grid list-none gap-3 p-0">
            {s.items.map((sc) => (
              <li key={sc.id} className="grid gap-2 rounded-lg border border-bd bg-s1 p-4 text-sm">
                <h3 className="text-md font-semibold"><IsoNode>{sc.title_he}</IsoNode></h3>
                <p><IsoNode>{sc.setup_he}</IsoNode></p>
                <p className="text-t2">פותח השיחה: <Ltr>{sc.opener}</Ltr> <SpeakButton text={sc.opener} label="השמעת משפט הפתיחה" /></p>
                <ul className="m-0 grid list-disc gap-1 ps-5">
                  {sc.goals.map((g) => (
                    <li key={g}><IsoNode>{g}</IsoNode></li>
                  ))}
                </ul>
                <div>
                  <Button size="sm" variant="secondary" icon={copied === sc.id ? <Check /> : <Copy />} onClick={() => copy(sc.id, buildRoleplayPrompt(sc, level))}>
                    {copied === sc.id ? 'ההנחיה הועתקה' : 'העתקת הנחיה לתרגול'}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          <p className="text-sm text-t2">ההנחיה מוכנה להדבקה בשיחה חדשה עם Claude. המאמן שבתוך האתר יתחבר לאותם תרחישים בשלב מאוחר יותר.</p>
        </div>
      )}
    </Frameless>
  );
}

/** Loading and error states for a tab body (the page frame is already on screen). */
function Frameless<T>({ state, children }: { state: ReturnType<typeof useEnglish<T & { id: string }>>; children: (d: T) => React.ReactNode }) {
  if (state.status === 'loading') return <p className="text-sm text-t2" role="status">טוענים…</p>;
  if (state.status === 'error') return <p className="text-sm text-bad-ink">לא הצלחנו לטעון את התוכן. רעננו את הדף.</p>;
  return <>{children(state.data)}</>;
}
