import { useState } from 'react';
import { siApachekafka, siApachespark, siDatabricks } from 'simple-icons';
import { Database, FileText, House, Map as MapIcon, Moon, Sun } from 'lucide-react';
import {
  AchievementCard,
  AppShell,
  Badge,
  Breadcrumbs,
  Button,
  Callout,
  CardSkeleton,
  Chip,
  CodePanel,
  CommandPalette,
  EmptyState,
  IconButton,
  LessonCard,
  Ltr,
  Menu,
  Modal,
  Popover,
  ProblemCard,
  ProgressBar,
  ProgressRing,
  QuizOption,
  ResultPanel,
  SegmentedControl,
  Sheet,
  Skeleton,
  SkeletonBlock,
  Spinner,
  StatTile,
  StatusDot,
  Stepper,
  TableCard,
  TabPanel,
  Tabs,
  TermCard,
  ToastView,
  ToolCard,
  useDevice,
  useToast,
  type Device,
  type QuizState,
  type SearchProvider,
} from '@/ui';
import { SIDEBAR_ITEMS, TAB_ITEMS } from '@/app/areas';
import { Block, Label, Row } from './Block';
import { Frame } from './Frame';

const SEARCH: SearchProvider = {
  id: 'demo',
  group: 'מונחים',
  search: (q) =>
    [
      { id: 'a', title: 'תזמור', subtitle: 'orchestration', to: '/term/orchestration', icon: <FileText /> },
      { id: 'b', title: 'Delta Lake', subtitle: 'פורמט טבלאות', to: '/term/delta-lake', icon: <Database /> },
      { id: 'c', title: 'SCD2', subtitle: 'היסטוריית שינויים', to: '/term/scd2', icon: <FileText /> },
    ].filter((r) => !q || (r.title + r.subtitle).toLowerCase().includes(q.toLowerCase())),
};

const SQL = `WITH latest AS (
  SELECT *, ROW_NUMBER() OVER (PARTITION BY payment_id
         ORDER BY updated_at DESC) AS rn
  FROM fact_payments_raw)  -- dedup first
SELECT agent_id, SUM(net_payment_amount) AS net_paid
FROM latest WHERE rn = 1 AND payment_status = 'PAID'
GROUP BY agent_id;`;

const cols = ['agent_id', 'net_paid'];
const rows = [
  ['A-1042', 1200],
  ['A-7', 680],
  ['A-311', 610],
];

function ShellPreview({ device }: { device: Device }) {
  return (
    <div className={device === 'phone' ? 'h-130' : 'h-110'}>
      <AppShell
        embedded
        sidebarItems={SIDEBAR_ITEMS}
        tabItems={TAB_ITEMS}
        activeId="path"
        onSearch={() => {}}
        scrolled
        topActions={
          <IconButton label="ערכת נושא">
            <Sun />
          </IconButton>
        }
      >
        <div className="grid gap-3">
          <Breadcrumbs items={[{ label: 'מסלול', to: '/path' }, { label: 'אחסון', to: '/path' }, { label: 'מודול 5' }]} />
          <div className="text-2xl font-display tracking-display">
            ממשיכים מ<em className="bg-grad bg-clip-text pe-1 text-transparent not-italic">איפה שעצרת</em>
          </div>
          <Stepper current={4} labels={['שאלה', 'הסבר', 'דוגמה', 'קוד', 'אינטראקציה', 'חידון', 'באג', 'ארכיטקט', 'תרגיל', 'סיכום']} />
          <div className="grid gap-3 sm:grid-cols-2">
            <LessonCard title="SCD2 בפרויקט" domain="storage" level={3} minutes={15} status="inprogress" progress={40} />
            <LessonCard title="Merge ו-upsert" domain="processing" level={3} minutes={18} status="new" />
          </div>
        </div>
      </AppShell>
    </div>
  );
}

function QuizDemo() {
  const [pick, setPick] = useState<string | null>(null);
  const opts = [
    ['א', 'כי צריך לשמור גם את הדרגה של הסוכן בזמן שהעמלה חושבה', true, 'נכון: SCD2 שומר היסטוריה, ולכן אפשר לשחזר את החישוב.'],
    ['ב', 'כי SCD1 איטי יותר', false, 'לא קשור לביצועים: SCD1 דורס את הערך הישן.'],
    ['ג', 'כי Delta לא תומך ב-UPDATE', false, 'Delta Lake תומך ב-UPDATE וב-MERGE.'],
  ] as const;
  return (
    <div role="radiogroup" aria-label="שאלה לדוגמה" className="grid max-w-prose gap-2">
      {opts.map(([letter, text, correct, why]) => {
        const state: QuizState = pick == null ? 'idle' : pick === letter ? (correct ? 'correct' : 'wrong') : correct ? 'correct' : 'idle';
        return (
          <QuizOption key={letter} letter={letter} state={state} explanation={pick ? why : undefined} onSelect={() => setPick(letter)} disabled={pick != null}>
            {text}
          </QuizOption>
        );
      })}
    </div>
  );
}

export default function UiGallery() {
  const [mode, setMode] = useState<'light' | 'dark'>('light');
  const realDevice = useDevice();
  const [device, setDevice] = useState<Device>(realDevice);
  const [tab, setTab] = useState('explain');
  const [seg, setSeg] = useState('sql');
  const [palette, setPalette] = useState(false);
  const [modal, setModal] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [code, setCode] = useState(SQL);
  const [running, setRunning] = useState(false);
  const [ran, setRan] = useState(true);
  const toast = useToast();
  const [shown, setShown] = useState(false);

  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-2xl font-display tracking-display">גלריית הרכיבים</h1>
        <p className="mt-1 max-w-prose text-t2">
          כל תבנית שחוזרת באתר, בכל מצב שלה, עם הטוקנים של האתר עצמו. אפשר להחליף בין יום ולילה ובין מחשב וטלפון.
        </p>
      </div>
      <Row className="sticky top-14 z-20 rounded-lg border border-bd bg-glass p-2 backdrop-blur-xl">
        <SegmentedControl
          label="מצב תצוגה"
          value={mode}
          onValueChange={(v) => setMode(v as 'light' | 'dark')}
          items={[
            { value: 'light', label: <span className="inline-flex items-center gap-1.5"><Sun className="size-4" aria-hidden="true" />יום</span> },
            { value: 'dark', label: <span className="inline-flex items-center gap-1.5"><Moon className="size-4" aria-hidden="true" />לילה</span> },
          ]}
        />
        <SegmentedControl
          label="סוג מכשיר"
          value={device}
          onValueChange={(v) => setDevice(v as Device)}
          items={[
            { value: 'desktop', label: 'מחשב' },
            { value: 'phone', label: 'טלפון' },
          ]}
        />
        <span className="text-xs text-t2">תצוגה מקדימה של האתר עצמו</span>
      </Row>

      <Frame mode={mode} device={device} className="p-3 lg:p-4">
        <div className="grid gap-3.5">
          <Block
            id="shell"
            n={1}
            title="מעטפת וניווט"
            names="AppShell · Sidebar · TopBar · TabBar · Breadcrumbs · Stepper"
            spec={[
              ['מחשב', 'סרגל צד ברוחב 240 עם 8 אזורים, סרגל עליון מזכוכית מט עם חיפוש.'],
              ['טלפון', 'סרגל עליון עם חיפוש ולמטה 5 לשוניות: בית, מסלול, זירה, מילון, אני. הסרגל מתחשב בשטח הבטוח של האייפון.'],
              ['מצבים', 'פריט פעיל: רקע כחול רך וטקסט כחול. מעבר עכבר: רקע אפור. הסרגל העליון מקבל קו תחתון רק אחרי גלילה.'],
              ['מקלדת', <><kbd>/</kbd> או <kbd>⌘K</kbd> פותחים חיפוש, והקישור הראשון בעמוד הוא "דלג לתוכן".</>],
              ['מבנה השיעור', 'פס של 10 מקטעים, אחד לכל חלק במבנה הקבוע. מה שהושלם בכחול, הנוכחי בגרדיאנט.'],
            ]}
          >
            <ShellPreview device={device} />
          </Block>

          <Block
            id="cards"
            n={2}
            title="כרטיסים"
            names="LessonCard · TermCard · ToolCard · ProblemCard · TableCard · StatTile · AchievementCard"
            spec={[
              ['בסיס משותף', 'משטח s1, קו bd, רדיוס 12. כל הכרטיס לחיץ (אזור לחיצה אחד). במעבר עכבר מתרומם 2 פיקסלים עם צל רמה 1.'],
              ['אנטומיה', 'פס צבע תחום (לא חובה) › שורת תגים › כותרת (עד 2 שורות) › תיאור (עד 3 שורות) › תחתית.'],
              ['שיעור', 'מצבים: חדש, בתהליך, הושלם, נעול (מעומעם, עם מה שצריך לסיים קודם).'],
              ['הישג', 'הכרטיס היחיד עם מסגרת גרדיאנט.'],
              ['טעינה וריק', 'כל רשימה מראה שלד באותה צורה, ומצב ריק עם איור, משפט ופעולה.'],
            ]}
          >
            <div className={device === 'phone' ? 'grid gap-3' : 'grid grid-cols-2 gap-3 xl:grid-cols-3'}>
              <LessonCard title="SCD2 בפרויקט: מי היה הסוכן אז" summary="איך הטבלה dim_agent שומרת היסטוריה, ולמה זה משנה לחישוב עמלה." domain="storage" level={3} minutes={15} status="new" to="/lesson/m05-l3" />
              <LessonCard title="Merge ו-upsert" summary="כותבים רק מה שהשתנה." domain="processing" level={3} minutes={18} status="inprogress" progress={55} to="/lesson/m06-l1" />
              <LessonCard title="מהו Lakehouse" summary="ההבדל בין מחסן נתונים לאגם." domain="foundations" level={1} minutes={10} status="done" to="/lesson/m00-l1" />
              <LessonCard title="Streaming עם Kafka" domain="ingestion" level={4} minutes={20} status="locked" lockedReason="קודם לסיים: מודול 5" />
              <TermCard he="תזמור" en="orchestration" short="קביעת הסדר, התזמון והטיפול בכשלים של משימות נתונים." domain="processing" to="/term/orchestration" />
              <ToolCard name="Apache Kafka" he="פלטפורמת אירועים" icon={siApachekafka} popularity="פופולרי מאוד" to="/tool/kafka" />
              <ToolCard name="Databricks" he="פלטפורמת Lakehouse" icon={siDatabricks} inProject to="/tool/databricks" />
              <ToolCard name="Apache Spark" he="מנוע עיבוד מבוזר" icon={siApachespark} inProject popularity="תקן" to="/tool/spark" />
              <ToolCard name="Great Expectations" he="בדיקות איכות נתונים" />
              <ProblemCard title="חישוב עמלה נטו לפי סוכן" difficulty="easy" lang="SQL" topic="צירופים" successRate={82} solved to="/problem/sql-001" />
              <ProblemCard title="מציאת תשלומים כפולים" difficulty="medium" lang="SQL" topic="חלונות" successRate={47} interview to="/problem/sql-042" />
              <ProblemCard title="SCD2 כניסה לפי תאריך" difficulty="hard" lang="Python" topic="מודלים" successRate={19} interview to="/problem/py-007" />
              <TableCard name="bronze.payments_raw" layer="bronze" columns={14} keyCols="payment_id" writer="ingest_payments" to="/table/payments-raw" />
              <TableCard name="silver.fact_payments" layer="silver" columns={18} keyCols="payment_id" writer="silver_payments" to="/table/fact-payments" />
              <TableCard name="gold.agent_commissions" layer="gold" columns={11} keyCols="agent_id, month" writer="gold_commissions" to="/table/agent-commissions" />
              <TableCard name="serving.v_agent_month" layer="serving" columns={9} keyCols="agent_id, month" writer="serving_views" to="/table/v-agent-month" />
              <StatTile value="12/84" label="שיעורים שהושלמו" hint="עוד 72 לסיום" />
              <StatTile value={5} label="ימים ברצף" />
              <AchievementCard title="גיבור ה-SCD2" description="סיימת את מודול האחסון" />
              <AchievementCard title="מאה בעיות" description="פתרת מאה בעיות בזירה" unlocked={false} />
              <CardSkeleton />
            </div>
          </Block>

          <Block
            id="buttons"
            n={3}
            title="כפתורים ותגים"
            names="Button · Chip · Badge · StatusDot"
            spec={[
              ['סוגים', 'ראשי (פעולה אחת בכל מסך), משני, שקט, מסוכן, ומותג (רק להישג ולסיום מודול).'],
              ['גדלים', '36 במחשב, 44 בטלפון. קטן: 32, רק בתוך רשימות צפופות במחשב.'],
              ['מצבים', 'רגיל, מעבר עכבר, לחוץ (מתכווץ ל-97%), פוקוס (טבעת כחולה, בלילה זוהרת), טוען (הכפתור שומר על הרוחב), מושבת.'],
              ['תגים', 'גלולה. סטטוס תמיד עם נקודה ומילה, לא רק צבע.'],
            ]}
          >
            <Row>
              <Button>התחל שיעור</Button>
              <Button variant="secondary">שמור לאחר כך</Button>
              <Button variant="quiet">דלג</Button>
              <Button variant="danger">אפס התקדמות</Button>
              <Button variant="brand">פתחת הישג!</Button>
            </Row>
            <Row>
              <Button loading>הרץ</Button>
              <Button disabled>נעול</Button>
              <Button size="sm" variant="secondary">קטן</Button>
              <Button size="sm" loading variant="secondary">טוען</Button>
              <span className="inline-flex items-center gap-2 text-sm text-t2"><Spinner />טוען</span>
            </Row>
            <Row>
              <Chip tone="level">רמה 3</Chip>
              <Chip>15 דק׳</Chip>
              <Chip tone="ok" dot>הושלם</Chip>
              <Chip tone="warn" dot>בתהליך</Chip>
              <Chip tone="bad" dot>נכשל</Chip>
              <Chip domain="storage">אחסון</Chip>
              <Chip domain="generation">יצירת נתונים</Chip>
              <Badge>Delta Lake</Badge>
              <Badge tone="ok">בפרויקט</Badge>
              <Badge tone="brand">חדש</Badge>
              <Badge tone="vio">שאלת ראיון</Badge>
              <span className="inline-flex items-center gap-1.5 text-sm"><StatusDot tone="ok" />פעיל</span>
            </Row>
          </Block>

          <Block
            id="tabs"
            n={4}
            title="טאבים ובורר מקטעים"
            names="Tabs · SegmentedControl"
            spec={[
              ['טאבים', 'לניווט בין חלקים של אותו תוכן. קו תחתון שגולש לטאב הנבחר ב-200 מילישניות. בטלפון גוללים אותם לצד.'],
              ['בורר מקטעים', 'לבחירה בין 2 עד 4 תצוגות של אותו דבר (SQL, PySpark, pandas). גלולה לבנה שמחליקה.'],
              ['מקלדת', 'חיצים בין האפשרויות, Home ו-End לקצוות. בעברית החץ השמאלי מתקדם, כי הכיוון הפוך.'],
            ]}
          >
            <Tabs
              label="חלקי השיעור"
              value={tab}
              onValueChange={setTab}
              items={[
                { value: 'explain', label: 'הסבר' },
                { value: 'code', label: 'קוד' },
                { value: 'exercise', label: 'תרגיל' },
                { value: 'interview', label: 'בראיון' },
              ]}
            >
              <TabPanel value={tab} className="pt-3 text-sm text-t2">
                תוכן הלשונית “{tab}”.
              </TabPanel>
            </Tabs>
            <SegmentedControl
              className="w-fit"
              label="שפה"
              value={seg}
              onValueChange={setSeg}
              items={[
                { value: 'sql', label: 'SQL' },
                { value: 'pyspark', label: 'PySpark' },
                { value: 'pandas', label: 'pandas' },
              ]}
            />
          </Block>

          <Block
            id="menus"
            n={5}
            title="תפריט צף ופלטת פקודות"
            names="Menu · Popover · CommandPalette"
            spec={[
              ['מראה', 'זכוכית מט, רדיוס 12, צל רמה 2, נפתח מהקצה של הכפתור בכיוון הקריאה, הופעה של 160 מילישניות.'],
              ['מיקום', 'נפתח מעל הכול ומתהפך למעלה אם אין מקום למטה. בטלפון תפריט ארוך הופך לגיליון תחתון.'],
              ['פלטת פקודות', <>אותו מראה במרכז המסך, נפתחת ב-<kbd>⌘K</kbd>: חיפוש אחד על הכול, עם תוצאות מקובצות. Features מוסיפים ספק חיפוש ב-manifest.</>],
              ['מקלדת', 'חיצים, Enter לבחירה, Esc לסגירה, והפוקוס חוזר לכפתור.'],
            ]}
          >
            <Row>
              <Menu
                label="פעולות על השיעור"
                trigger={<Button variant="secondary">פעולות על השיעור ▾</Button>}
                entries={[
                  { type: 'item', label: 'סמן כהושלם', shortcut: 'M', onSelect: () => toast.show({ title: 'השיעור סומן כהושלם' }) },
                  { type: 'item', label: 'שאל את המורה', shortcut: '?', onSelect: () => {} },
                  { type: 'item', label: 'פתח את הקוד ב-GitHub', onSelect: () => {} },
                  { type: 'separator' },
                  { type: 'item', label: 'הסבר יותר פשוט', onSelect: () => {} },
                ]}
              />
              <Popover label="הגדרת מונח" trigger={<Button variant="quiet">מהו SCD2?</Button>}>
                <b className="block">SCD2</b>
                <span className="text-t2">טבלת מימד ששומרת שורה לכל גרסה של הסוכן, עם טווח תאריכים.</span>
              </Popover>
              <Button variant="secondary" onClick={() => setPalette(true)}>פתח חיפוש</Button>
            </Row>
            <CommandPalette open={palette} onOpenChange={setPalette} providers={[SEARCH]} onSelect={() => {}} />
          </Block>

          <Block
            id="modal"
            n={6}
            title="חלון וגיליון תחתון"
            names="Modal · Sheet"
            spec={[
              ['מחשב', 'חלון במרכז, רוחב עד 640, רדיוס 16, רקע מעומעם מאחור.'],
              ['טלפון', 'גיליון שעולה מלמטה, רדיוס 20, ידית גרירה. שני גבהים: חצי מסך ומסך מלא. החלקה למטה סוגרת.'],
              ['נגישות', 'הפוקוס ננעל בתוך החלון, Esc סוגר, והפוקוס חוזר למה שפתח אותו.'],
            ]}
          >
            <Row>
              <Button onClick={() => setModal(true)}>פתח ערך במילון</Button>
              <Button variant="secondary" onClick={() => setSheet(true)}>פתח גיליון תחתון</Button>
            </Row>
            <Modal open={modal} onOpenChange={setModal} title="Apache Kafka" description="פלטפורמת אירועים מבוזרת · קליטה · סטרימינג">
              <p className="text-sm">יומן אירועים שמערכות כותבות אליו וקוראות ממנו בזמן אמת. בפרויקט התשלומים מגיעים כאירועי JSON, ו-<Ltr>Kafka</Ltr> הוא הדרך הנפוצה להעביר אותם בעולם האמיתי.</p>
            </Modal>
            <Sheet open={sheet} onOpenChange={setSheet} title="גיליון תחתון" description="גוררים את הידית למעלה או למטה.">
              <p className="text-sm text-t2">שני גבהים: חצי מסך ומסך מלא.</p>
            </Sheet>
          </Block>

          <Block
            id="quiz"
            n={7}
            title="אפשרות בחידון ותיבות הסבר"
            names="QuizOption · Callout"
            spec={[
              ['אפשרות', 'שורה שלמה לחיצה בגובה 44 לפחות עם אות בריבוע. מצבים: רגיל, נבחר, נכון (ירוק עם וי), שגוי (אדום, רעידה קצרה, והסבר למה).'],
              ['תיבות', 'ארבעה סוגים קבועים בכל השיעורים: טיפ, מלכודת, בראיון ומהפרויקט. פס צבע בצד שבו מתחילים לקרוא, ותמיד עם כותרת במילה.'],
            ]}
          >
            <div className="grid max-w-prose gap-2">
              <QuizOption letter="א" state="idle">רגיל</QuizOption>
              <QuizOption letter="ב" state="selected">נבחר</QuizOption>
              <QuizOption letter="ג" state="correct" explanation="נכון: כך משחזרים את החישוב.">נכון</QuizOption>
              <QuizOption letter="ד" state="wrong" explanation="לא מדויק: SCD1 דורס את הערך הישן.">שגוי</QuizOption>
            </div>
            <Label>אינטראקטיבי: נסה לבחור</Label>
            <QuizDemo />
            <div className="grid gap-2">
              <Callout kind="tip">אפשר לבדוק את השאילתה על 10 שורות לפני שמריצים על כל הטבלה.</Callout>
              <Callout kind="trap">השוואה עם <code>!=</code> מפספסת ערכי NULL. משתמשים ב-<code>IS DISTINCT FROM</code>.</Callout>
              <Callout kind="interview">ישאלו אותך למה SCD2 ולא SCD1. התשובה: כי צריך לדעת באיזו דרגה היה הסוכן כשהעמלה חושבה, ולא רק מה הדרגה שלו היום.</Callout>
              <Callout kind="repo"><code>utils/delta_helpers.py</code>, הפונקציה <code>scd2_merge</code>.</Callout>
            </div>
          </Block>

          <Block
            id="code"
            n={8}
            title="עורך קוד ותוצאה"
            names="CodePanel · ResultTable"
            spec={[
              ['מבנה', 'כותרת עם שם קובץ ופעולות › עורך עם מספרי שורות › אזור תוצאה: טבלה, הודעת שגיאה בעברית, או משוב מהבודק.'],
              ['צבע', 'תמיד כהה, גם ביום, כמו עורך אמיתי. מילות מפתח כחול, פונקציות סגול, מחרוזות ירוק, מספרים כתום, הערות אפור.'],
              ['כיוון', 'העורך והתוצאה תמיד משמאל לימין, וההודעות בעברית מימין לשמאל.'],
              ['מקלדת', <><kbd>Ctrl+Enter</kbd> מריץ, <kbd>Esc</kbd> יוצא מהעורך (כדי ש-Tab לא ייתקע בתוכו).</>],
              ['מנועים', 'זה רכיב ממשק בלבד. מנוע ה-SQL וה-Python מגיעים מ-WS-C, ואפשר להחליף את תיבת העריכה ב-CodeMirror דרך renderEditor.'],
            ]}
          >
            <CodePanel
              filename="solution.sql"
              value={code}
              onChange={setCode}
              running={running}
              onRun={() => {
                setRunning(true);
                window.setTimeout(() => {
                  setRunning(false);
                  setRan(true);
                }, 600);
              }}
            >
              {ran && <ResultPanel columns={cols} rows={rows} check={{ ok: true, messageHe: 'נכון! 3 מתוך 3 בדיקות עברו' }} />}
            </CodePanel>
            <Label>מצבי תוצאה</Label>
            <div className="grid gap-2 lg:grid-cols-2">
              <ResultPanel errorHe="העמודה payment_amount לא קיימת בטבלה. אולי התכוונת ל-net_payment_amount?" raw="[UNRESOLVED_COLUMN] payment_amount" className="rounded-lg border border-bd" />
              <ResultPanel columns={cols} rows={[]} className="rounded-lg border border-bd" />
              <ResultPanel columns={cols} rows={rows} totalRows={120} check={{ ok: false, messageHe: 'חסרה שורה אחת: בדוק סינון של סטטוס' }} className="rounded-lg border border-bd" />
              <ResultPanel loading className="rounded-lg border border-bd" />
            </div>
          </Block>

          <Block
            id="status"
            n={9}
            title="התקדמות, טעינה, מצב ריק והודעה קופצת"
            names="ProgressRing · ProgressBar · Skeleton · EmptyState · Toast"
            spec={[
              ['טבעת', 'התקדמות במודול או במסלול. הגרדיאנט היחיד בתוך האפליקציה. המספר תמיד כתוב גם בטקסט.'],
              ['שלד טעינה', 'באותה צורה כמו התוכן שיגיע, עם הבהוב עדין. אחרי 10 שניות מופיעה הודעה עם "נסה שוב".'],
              ['מצב ריק', 'איור קטן, משפט שמסביר למה ריק, ופעולה אחת שפותרת את זה.'],
              ['הודעה קופצת', 'למטה במרכז, נעלמת אחרי 4 שניות, אפשר לבטל, ומוקראת לקורא מסך. לא לשגיאות שדורשות פעולה.'],
            ]}
          >
            <Row className="items-start gap-6">
              <ProgressRing value={0} label="0%" />
              <ProgressRing value={62} />
              <ProgressRing value={100} />
              <div className="grid min-w-44 flex-1 gap-2">
                <ProgressBar value={20} />
                <ProgressBar value={65} />
                <ProgressBar value={100} />
              </div>
            </Row>
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="grid gap-2">
                <Skeleton className="h-3.5 w-3/5" />
                <Skeleton />
                <Skeleton className="w-4/5" />
                <SkeletonBlock lines={3} retryAfterMs={0} />
              </div>
              <EmptyState icon={<House />} title="לא נמצאו מונחים" hint="נסה באנגלית, או חפש לפי תחום" action={<Button size="sm" variant="secondary">נקה סינון</Button>} />
            </div>
            <Row>
              <ToastView title="השיעור סומן כהושלם" description="נשארו 72 שיעורים" onClose={() => {}} />
              <Button variant="secondary" size="sm" onClick={() => toast.show({ title: 'נשמר', description: 'ההתקדמות עודכנה' })}>
                הצג הודעה
              </Button>
              <Button variant="quiet" size="sm" onClick={() => setShown((s) => !s)}>
                {shown ? 'הסתר' : 'הצג'} מפת דרכים
              </Button>
            </Row>
            {shown && <Breadcrumbs items={[{ label: 'מסלול', to: '/path' }, { label: 'מודול 5' }]} />}
            <Row>
              <IconButton label="מסלול"><MapIcon /></IconButton>
            </Row>
          </Block>
        </div>
      </Frame>
    </div>
  );
}
