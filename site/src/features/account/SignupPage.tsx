import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { Check, Copy } from 'lucide-react';
import { AppLink, Button, Callout, Ltr, useToast } from '@/ui';
import { ApiError } from '@/platform/api';
import { signup } from '@/platform/auth/store';
import { formatInviteCode, normalizeUsername, passwordError, usernameError } from '@/platform/validators';
import { AuthCard, Field } from './fields';

/** Shown once after signup: the recovery code replaces "forgot password by email", so it must be saved now. */
export function RecoveryCodeScreen({ code, title = 'הקוד לשחזור הסיסמה' }: { code: string; title?: string }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      toast.show({ title: 'הקוד הועתק' });
    } catch {
      toast.show({ title: 'לא הצלחנו להעתיק', description: 'סמן את הקוד והעתק ידנית.' });
    }
  }

  return (
    <AuthCard title={title} lead="אין אימייל באתר, אז זה הדרך היחידה לאפס סיסמה בעצמך.">
      <div className="grid gap-3">
        <output
          aria-label="קוד שחזור"
          className="block select-all rounded-lg border border-bd bg-s2 p-4 text-center text-xl font-bold tracking-wider text-t1"
        >
          <Ltr mono>{code}</Ltr>
        </output>
        <Button variant="secondary" icon={copied ? <Check className="size-4" /> : <Copy className="size-4" />} onClick={copy}>
          {copied ? 'הועתק' : 'העתקת הקוד'}
        </Button>
        <Callout kind="trap" title="הקוד מוצג פעם אחת בלבד">
          שמור אותו במנהל סיסמאות או בהערה פרטית. מי שיש לו את הקוד יכול לאפס את הסיסמה שלך.
        </Callout>
        <label className="flex items-start gap-2.5 text-sm text-t1">
          <input type="checkbox" className="mt-1 size-5 accent-(--pri)" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
          שמרתי את הקוד במקום בטוח
        </label>
        <Button disabled={!saved} onClick={() => navigate('/')}>
          המשך לאתר
        </Button>
      </div>
    </AuthCard>
  );
}

export default function SignupPage() {
  const [form, setForm] = useState({ username: '', display_name: '', password: '', invite: '' });
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const username = normalizeUsername(form.username);
  const invite = formatInviteCode(form.invite);
  const errors = {
    username: touched ? usernameError(form.username) : null,
    password: touched ? passwordError(form.password, username) : null,
    invite: touched && !invite ? 'קוד הזמנה: 12 תווים, למשל ABCD-EFGH-JKMN.' : null,
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (usernameError(form.username) || passwordError(form.password, username) || !invite) return;
    setBusy(true);
    setError(null);
    try {
      setCode(await signup({ username, password: form.password, invite_code: invite, display_name: form.display_name.trim() || undefined }));
    } catch (err) {
      setError(err instanceof ApiError ? err.messageHe : 'משהו השתבש. נסה שוב.');
    } finally {
      setBusy(false);
    }
  }

  if (code) return <RecoveryCodeScreen code={code} title="החשבון נוצר" />;

  return (
    <AuthCard title="הרשמה" lead="צריך קוד הזמנה מעדיר. בלי אימייל ובלי אימות.">
      <form onSubmit={submit} className="grid gap-4" noValidate>
        <Field label="קוד הזמנה" latin autoComplete="off" value={form.invite} onChange={set('invite')} error={errors.invite} placeholder="XXXX-XXXX-XXXX" />
        <Field
          label="שם משתמש"
          latin
          autoComplete="username"
          value={form.username}
          onChange={set('username')}
          error={errors.username}
          hint="3 עד 20 תווים: אותיות קטנות באנגלית, ספרות וקו תחתון. לא ניתן לשנות אחר כך."
        />
        <Field label="שם לתצוגה (לא חובה)" autoComplete="nickname" maxLength={40} value={form.display_name} onChange={set('display_name')} />
        <Field
          label="סיסמה"
          latin
          type="password"
          autoComplete="new-password"
          value={form.password}
          onChange={set('password')}
          error={errors.password}
          hint="לפחות 8 תווים."
        />
        {error && <Callout kind="trap" title="ההרשמה לא הושלמה">{error}</Callout>}
        <Button type="submit" loading={busy}>
          יצירת חשבון
        </Button>
      </form>
      <span className="text-sm text-t2">
        כבר יש לך חשבון? <AppLink to="/login">התחברות</AppLink>
      </span>
    </AuthCard>
  );
}
