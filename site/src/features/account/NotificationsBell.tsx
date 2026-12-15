import { Bell } from 'lucide-react';
import { AppLink, IconButton, Popover, isInternalPath } from '@/ui';
import { useAuth } from '@/platform/auth/store';
import { useNotifications } from './useNotifications';
import type { NotificationRow } from '@/platform/types';

const TEXT: Record<NotificationRow['kind'], string> = {
  friend_request: 'בקשת חברות חדשה',
  friend_accepted: 'בקשת החברות שלך אושרה',
  challenge: 'אתגר חדש מחבר',
  challenge_result: 'תוצאות האתגר מוכנות',
  reply: 'תגובה חדשה',
  kudos: 'קיבלת כל הכבוד',
  goal: 'עדכון ביעד משותף',
  gap_added: 'מה שחסר לך נוסף לאתר',
  gap_update: 'עדכון על פריט במחברת שלך',
};

/** Where a notification leads: the new entry for an added gap, the notebook for a decision, nowhere for the rest. */
function target(r: NotificationRow): string | null {
  if (r.kind === 'gap_added') {
    const ref = typeof r.ref.resolved_ref === 'string' ? r.ref.resolved_ref : null;
    return ref && isInternalPath(ref) ? ref : '/me/notebook';
  }
  return r.kind === 'gap_update' ? '/me/notebook' : null;
}

const when = (iso: string) => new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

/** The top-bar notifications slot; empty for visitors. */
export default function NotificationsBell() {
  const { status } = useAuth();
  const { rows, unread, markAllRead } = useNotifications();
  if (status !== 'authed') return null;
  return (
    <Popover
      label="התראות"
      trigger={
        <span className="relative inline-flex">
          <IconButton label={unread ? `התראות, ${unread} חדשות` : 'התראות'} onClick={() => unread && void markAllRead()}>
            <Bell />
          </IconButton>
          {unread > 0 && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -top-0.5 -end-0.5 grid min-w-4.5 place-items-center rounded-full bg-bad px-1 text-xs font-bold leading-4.5 text-on-brand"
            >
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </span>
      }
    >
      {rows.length === 0 ? (
        <p className="m-0 p-3 text-sm text-t2">אין התראות חדשות.</p>
      ) : (
        <ul className="m-0 grid max-h-80 w-72 list-none gap-0.5 overflow-auto p-1">
          {rows.map((r) => {
            const to = target(r);
            const body = (
              <>
                <span className={r.read_at ? 'text-t2' : 'font-semibold text-t1'}>{TEXT[r.kind]}</span>
                <span className="text-xs text-t2">{when(r.created_at)}</span>
              </>
            );
            return (
              <li key={r.id} className="rounded-sm text-sm">
                {to ? (
                  <AppLink to={to} className="grid gap-0.5 rounded-sm p-2.5 no-underline hover:bg-s2">
                    {body}
                  </AppLink>
                ) : (
                  <div className="grid gap-0.5 p-2.5">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Popover>
  );
}
