import { Bell } from 'lucide-react';
import { AppLink, IconButton, Popover, isInternalPath } from '@/ui';
import { useAuth } from '@/platform/auth/store';
import { useNotifications, type NotificationExtras } from './useNotifications';
import type { NotificationRow } from '@/platform/types';

/** The sentence for one notification. `who` is the actor's display name when it is known. */
export function notificationText(r: NotificationRow, who?: string): string {
  const w = who ? ` (${who})` : '';
  switch (r.kind) {
    case 'friend_request':
      return who ? `בקשת חברות חדשה מ-${who}` : 'בקשת חברות חדשה';
    case 'friend_accepted':
      return who ? `בקשת החברות ל-${who} אושרה` : 'בקשת החברות שלך אושרה';
    case 'challenge':
      return who ? `אתגר חדש מ-${who}` : 'אתגר חדש מחבר';
    case 'challenge_result':
      return `תוצאות האתגר מוכנות${w}`;
    case 'reply':
      return who ? `תגובה חדשה מ-${who}` : 'תגובה חדשה';
    case 'kudos':
      return who ? `קיבלת כל הכבוד מ-${who}` : 'קיבלת כל הכבוד';
    case 'goal':
      return `עדכון ביעד משותף${w}`;
    case 'gap_added':
      return 'מה שחסר לך נוסף לאתר';
    case 'gap_update':
      return 'עדכון על פריט במחברת שלך';
  }
}

/** Where a notification leads. The social kinds open the page they are about; a reply opens the lesson, the problem or the chat. */
export function notificationTarget(r: NotificationRow, extras: NotificationExtras): string | null {
  const str = (k: string) => (typeof r.ref[k] === 'string' ? (r.ref[k] as string) : null);
  switch (r.kind) {
    case 'gap_added': {
      const ref = str('resolved_ref');
      return ref && isInternalPath(ref) ? ref : '/me/notebook';
    }
    case 'gap_update':
      return '/me/notebook';
    case 'friend_request':
    case 'friend_accepted':
      return '/friends';
    case 'challenge':
    case 'challenge_result': {
      const id = str('challenge_id');
      return id && /^[0-9a-f-]{36}$/i.test(id) ? `/friends/challenges/${id}` : '/friends/challenges';
    }
    case 'kudos':
      return '/friends/feed';
    case 'goal':
      return '/friends/goals';
    case 'reply': {
      const t = extras.threads[str('thread_id') ?? ''];
      if (t?.kind === 'content' && t.ref_id && /^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(t.ref_id)) return t.ref_kind === 'lesson' ? `/lesson/${t.ref_id}` : `/arena/${t.ref_id}`;
      const actor = r.actor_id ? extras.actors[r.actor_id] : undefined;
      return actor ? `/friends/chat/${actor.username}` : '/friends/chat';
    }
  }
}

const when = (iso: string) => new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

/** The top-bar notifications slot; empty for visitors. */
export default function NotificationsBell() {
  const { status } = useAuth();
  const { rows, extras, unread, markAllRead } = useNotifications();
  if (status !== 'authed') return null;
  return (
    <Popover
      label="התראות"
      trigger={
        <IconButton label={unread ? `התראות, ${unread} חדשות` : 'התראות'} className="relative" onClick={() => unread && void markAllRead()}>
          <Bell />
          {unread > 0 && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -top-0.5 -end-0.5 grid min-w-4.5 place-items-center rounded-full bg-bad px-1 text-xs font-bold leading-4.5 text-on-brand"
            >
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </IconButton>
      }
    >
      {rows.length === 0 ? (
        <p className="m-0 p-3 text-sm text-t2">אין התראות חדשות.</p>
      ) : (
        <ul className="m-0 grid max-h-80 w-72 list-none gap-0.5 overflow-auto p-1">
          {rows.map((r) => {
            const to = notificationTarget(r, extras);
            const body = (
              <>
                <span className={r.read_at ? 'text-t2' : 'font-semibold text-t1'}>{notificationText(r, r.actor_id ? extras.actors[r.actor_id]?.name : undefined)}</span>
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
