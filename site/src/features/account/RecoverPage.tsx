import { useState, type FormEvent } from 'react';
import { AppLink, Button, Callout } from '@/ui';
import { ApiError } from '@/platform/api';
import { recover } from '@/platform/auth/store';
import { formatRecoveryCode, normalizeUsername, passwordError } from '@/platform/validators';
import { AuthCard, Field } from './fields';
import { RecoveryCodeScreen } from './SignupPage';

export default function RecoverPage() {
  const [form, setForm] = useState({ username: '', code: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newCode, setNewCode] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    const username = normalizeUsername(form.username);
    const code = formatRecoveryCode(form.code);
    if (!username) return setError('חסר שם משתמש.');
    if (!code) return setError('קוד שחזור: 20 תווים (אפשר עם מקפים ורווחים).');
    const pErr = passwordError(form.password, username);
    if (pErr) return setError(pErr);
    setBusy(true);
    setError(null);
    try {
      setNewCode(await recover(username, code, form.password));
    } catch (err) {
      setError(err instanceof ApiError ? err.messageHe : 'משהו השתבש. נסה שוב.');
    } finally {
      setBusy(false);
    }
  }

  if (newCode) {
    return (
      <div className="grid gap-4">
        <Callout kind="tip" title="הסיסמה עודכנה">
          הקוד הישן בוטל. זה הקוד החדש שלך, ועכשיו אפשר להתחבר.
        </Callout>
        <RecoveryCodeScreen code={newCode} title="קוד שחזור חדש" />
      </div>
    );
  }

  return (
    <AuthCard title="שחזור סיסמה" lead="הקלד את קוד השחזור שקיבלת בהרשמה. אם אבד גם הוא, עדיר יכול לאפס לך סיסמה.">
      <form onSubmit={submit} className="grid gap-4" noValidate>
        <Field label="שם משתמש" latin autoComplete="username" value={form.username} onChange={set('username')} />
        <Field label="קוד שחזור" latin autoComplete="off" value={form.code} onChange={set('code')} placeholder="XXXXX-XXXXX-XXXXX-XXXXX" />
        <Field label="סיסמה חדשה" latin type="password" autoComplete="new-password" value={form.password} onChange={set('password')} />
        {error && <Callout kind="trap" title="השחזור לא הצליח">{error}</Callout>}
        <Button type="submit" loading={busy}>
          עדכון סיסמה
        </Button>
      </form>
      <AppLink to="/login" className="text-sm">
        חזרה להתחברות
      </AppLink>
    </AuthCard>
  );
}
