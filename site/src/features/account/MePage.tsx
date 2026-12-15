import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { Cloud, CloudOff } from 'lucide-react';
import { AppLink, Button, Callout, EmptyState, Ltr, Skeleton, StatTile, UserText, useToast } from '@/ui';
import { logout, useAuth } from '@/platform/auth/store';
import { supabase } from '@/platform/client';
import { useLocalProgress, usePendingCount } from '@/platform/progress/store';
import type { Privacy, ProfileDetails, ProgressSummary } from '@/platform/types';
import { Field } from './fields';

const PRIVACY: Array<{ value: Privacy; label: string; hint: string }> = [
  { value: 'none', label: 'פרטי', hint: 'רק אני רואה את ההתקדמות שלי.' },
  { value: 'summary', label: 'חברים רואים סיכום', hint: 'רצף, נקודות ומספרים כלליים. בלי פירוט שיעורים ושגיאות.' },
  { value: 'all', label: 'חברים רואים הכול', hint: 'כולל שיעורים, תרגילים ונקודות חולשה, כדי לאתגר ולעזור.' },
];

const textOrNull = (s: string) => (s.trim() ? s.trim() : null);

function Anonymous() {
  const local = useLocalProgress();
  return (
    <div className="mx-auto grid max-w-2xl gap-5 py-6">
      <h1 className="sr-only">החשבון שלי</h1>
      <EmptyState
        icon={<CloudOff />}
        title="אתה לא מחובר"
        hint="ההתקדמות נשמרת כרגע רק במכשיר הזה. כשתיכנס או תירשם, היא תעבור לחשבון ותהיה זמינה בכל מכשיר."
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <AppLink to="/login">
              <Button tabIndex={-1}>התחברות</Button>
            </AppLink>
            <AppLink to="/signup">
              <Button variant="secondary" tabIndex={-1}>
                הרשמה
              </Button>
            </AppLink>
          </div>
        }
      />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <StatTile value={Object.keys(local.lessons).length} label="שיעורים שהושלמו" />
        <StatTile value={local.streak} label="ימים ברצף" />
        <StatTile value={local.minutes} label="דקות למידה" />
      </div>
    </div>
  );
}

export default function MePage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const pending = usePendingCount();
  const [details, setDetails] = useState<ProfileDetails | null>(null);
  const [summary, setSummary] = useState<ProgressSummary | null>(null);
  const [nameEdit, setNameEdit] = useState<string | null>(null);
  const displayName = nameEdit ?? auth.profile?.display_name ?? '';
  const setDisplayName = setNameEdit;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!auth.userId) return;
    let live = true;
    void (async () => {
      const [d, s] = await Promise.all([
        supabase.from('profile_details').select('*').eq('user_id', auth.userId!).maybeSingle(),
        supabase.from('progress_summary').select('*').eq('user_id', auth.userId!).maybeSingle(),
      ]);
      if (!live) return;
      setDetails((d.data as ProfileDetails | null) ?? null);
      setSummary((s.data as ProgressSummary | null) ?? null);
    })();
    return () => {
      live = false;
    };
  }, [auth.userId]);

  if (auth.status === 'loading') return <Skeleton className="mx-auto my-6 h-64 max-w-2xl" />;
  if (auth.status === 'anon') return <Anonymous />;

  const set = <K extends keyof ProfileDetails>(k: K, v: ProfileDetails[K]) => setDetails((d) => (d ? { ...d, [k]: v } : d));

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!details || !auth.userId) return;
    setBusy(true);
    setError(null);
    const [p, d] = await Promise.all([
      supabase.from('profiles').update({ display_name: displayName.trim().slice(0, 40) || auth.profile?.username }).eq('id', auth.userId),
      supabase
        .from('profile_details')
        .update({
          bio: details.bio.slice(0, 280),
          role_current: textOrNull(details.role_current ?? ''),
          role_target: textOrNull(details.role_target ?? ''),
          weekly_goal_minutes: details.weekly_goal_minutes,
          weekly_goal_lessons: details.weekly_goal_lessons,
          privacy: details.privacy,
        })
        .eq('user_id', auth.userId),
    ]);
    setBusy(false);
    if (p.error || d.error) return setError('השמירה נכשלה. בדוק את הערכים ונסה שוב.');
    toast.show({ title: 'הפרופיל נשמר' });
  }

  return (
    <div className="mx-auto grid max-w-2xl gap-6 py-6">
      <header className="grid gap-1">
        <h1 className="m-0 text-2xl font-bold text-t1">
          <UserText>{auth.profile?.display_name ?? ''}</UserText>
        </h1>
        <p className="m-0 flex items-center gap-2 text-sm text-t2">
          <Ltr mono>@{auth.profile?.username}</Ltr>
          <span aria-hidden="true">·</span>
          {pending ? (
            <span className="inline-flex items-center gap-1">
              <CloudOff className="size-4" aria-hidden="true" />
              {pending} פעולות ממתינות לסנכרון
            </span>
          ) : (
            <span className="inline-flex items-center gap-1">
              <Cloud className="size-4" aria-hidden="true" />
              ההתקדמות מסונכרנת
            </span>
          )}
        </p>
      </header>

      <section aria-label="סיכום התקדמות" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile value={summary?.lessons_completed ?? 0} label="שיעורים" />
        <StatTile value={summary?.problems_solved ?? 0} label="תרגילים נפתרו" />
        <StatTile value={summary?.streak_current ?? 0} label="ימים ברצף" hint={summary ? `שיא: ${summary.streak_best}` : undefined} />
        <StatTile value={summary?.points_total ?? 0} label="נקודות" />
      </section>

      <nav aria-label="חברים" className="grid gap-2 rounded-xl border border-bd bg-s1 p-4">
        <h2 className="m-0 text-lg font-semibold text-t1">חברים (אופציונלי)</h2>
        <p className="m-0 text-sm text-t2">החשבון הוא קודם כול הזיכרון האישי שלך. אם תרצו, אפשר להוסיף חברים, להשוות קצב, לשלוח אתגרים ולדבר על שיעור.</p>
        <p className="m-0 flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold">
          <AppLink to="/friends">החברים שלי</AppLink>
          <AppLink to="/friends/compare">ראש בראש</AppLink>
          <AppLink to="/friends/challenges">אתגרים</AppLink>
          <AppLink to="/friends/chat">צ׳אט</AppLink>
        </p>
      </nav>

      {!details ? (
        <Skeleton className="h-64" />
      ) : (
        <form onSubmit={save} className="grid gap-4 rounded-xl border border-bd bg-s1 p-5" noValidate>
          <h2 className="m-0 text-lg font-semibold text-t1">פרופיל והגדרות</h2>
          <Field label="שם לתצוגה" maxLength={40} value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
          <Field label="קצת עליי (לא חובה)" maxLength={280} value={details.bio} onChange={(e) => set('bio', e.target.value)} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="התפקיד היום" maxLength={60} value={details.role_current ?? ''} onChange={(e) => set('role_current', e.target.value)} />
            <Field label="לאן אני מכוון" maxLength={60} value={details.role_target ?? ''} onChange={(e) => set('role_target', e.target.value)} />
            <Field
              label="יעד שבועי: דקות"
              latin
              inputMode="numeric"
              value={String(details.weekly_goal_minutes)}
              onChange={(e) => set('weekly_goal_minutes', Math.min(Math.max(parseInt(e.target.value, 10) || 0, 0), 3000))}
            />
            <Field
              label="יעד שבועי: שיעורים"
              latin
              inputMode="numeric"
              value={String(details.weekly_goal_lessons)}
              onChange={(e) => set('weekly_goal_lessons', Math.min(Math.max(parseInt(e.target.value, 10) || 0, 0), 100))}
            />
          </div>
          <fieldset className="m-0 grid gap-2 border-0 p-0">
            <legend className="mb-1 p-0 text-sm font-semibold text-t1">מי רואה את ההתקדמות שלי</legend>
            {PRIVACY.map((o) => (
              <label key={o.value} className="flex items-start gap-2.5 rounded-md border border-bd p-3 text-sm has-checked:border-pri has-checked:bg-pri-s">
                <input
                  type="radio"
                  name="privacy"
                  className="mt-1 size-4 accent-(--pri)"
                  checked={details.privacy === o.value}
                  onChange={() => set('privacy', o.value)}
                />
                <span className="grid gap-0.5">
                  <b className="font-semibold text-t1">{o.label}</b>
                  <span className="text-t2">{o.hint}</span>
                </span>
              </label>
            ))}
          </fieldset>
          {error && <Callout kind="trap" title="לא נשמר">{error}</Callout>}
          <Button type="submit" loading={busy}>
            שמירה
          </Button>
        </form>
      )}

      <Button variant="danger" onClick={() => void logout().then(() => navigate('/'))}>
        התנתקות
      </Button>
    </div>
  );
}
