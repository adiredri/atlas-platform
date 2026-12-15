import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { AppLink, Button, Callout } from '@/ui';
import { ApiError } from '@/platform/api';
import { login } from '@/platform/auth/store';
import { normalizeUsername } from '@/platform/validators';
import { AuthCard, Field } from './fields';

export default function LoginPage() {
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!username.trim() || !password) return setError('יש למלא שם משתמש וסיסמה.');
    setBusy(true);
    setError(null);
    try {
      await login(normalizeUsername(username), password);
      navigate('/');
    } catch (err) {
      setError(err instanceof ApiError ? err.messageHe : 'משהו השתבש. נסה שוב.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard title="התחברות" lead="ההתקדמות שלך נשמרת בכל מכשיר.">
      <form onSubmit={submit} className="grid gap-4" noValidate>
        <Field label="שם משתמש" latin autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} />
        <Field label="סיסמה" latin type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        {error && <Callout kind="trap" title="לא הצלחנו להתחבר">{error}</Callout>}
        <Button type="submit" loading={busy}>
          התחברות
        </Button>
      </form>
      <div className="grid gap-1 text-sm text-t2">
        <span>
          אין לך חשבון? <AppLink to="/signup">הרשמה עם קוד הזמנה</AppLink>
        </span>
        <span>
          שכחת סיסמה? <AppLink to="/recover">שחזור עם קוד השחזור</AppLink>
        </span>
      </div>
    </AuthCard>
  );
}
