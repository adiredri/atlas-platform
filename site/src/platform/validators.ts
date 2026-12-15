// Client-side mirrors of the server rules (backend/supabase/functions/_shared/rules.ts). The server is the authority;
// these only give instant feedback. Messages are Hebrew; every Latin run is isolated by the UI that renders them.

export const USERNAME_RE = /^[a-z0-9_]{3,20}$/;

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function usernameError(raw: string): string | null {
  const u = normalizeUsername(raw);
  if (!u) return 'חסר שם משתמש.';
  if (!USERNAME_RE.test(u)) return 'שם משתמש: 3 עד 20 תווים, אותיות קטנות באנגלית, ספרות וקו תחתון.';
  return null;
}

export function passwordError(p: string, username = ''): string | null {
  if (p.length < 8) return 'סיסמה: לפחות 8 תווים.';
  if (new TextEncoder().encode(p).length > 72) return 'הסיסמה ארוכה מדי (עד 72 בייטים).';
  if (username && p.toLowerCase() === normalizeUsername(username)) return 'הסיסמה לא יכולה להיות זהה לשם המשתמש.';
  return null;
}

/** Accepts codes typed with spaces, dashes, any case; returns the grouped form or null when the length is wrong. */
export function formatCode(raw: string, length: number, group: number): string | null {
  const clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (clean.length !== length) return null;
  return clean.match(new RegExp(`.{1,${group}}`, 'g'))!.join('-');
}
export const formatInviteCode = (raw: string) => formatCode(raw, 12, 4);
export const formatRecoveryCode = (raw: string) => formatCode(raw, 20, 5);
