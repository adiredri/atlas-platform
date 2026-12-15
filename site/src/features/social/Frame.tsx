import type { ReactNode } from 'react';
import { UserRound } from 'lucide-react';
import { AppLink, Button, EmptyState, IsoNode, SkeletonBlock, cn } from '@/ui';
import { useAuth } from '@/platform/auth/store';
import { AreaPage, Panel, Section, type NavLinkDef } from '@/features/progress/Frame';
import type { Person } from './types';
import { displayName } from './lib/friends';

export { Panel, Section };

export const SOCIAL_NAV: NavLinkDef[] = [
  { to: '/friends', label: 'חברים' },
  { to: '/friends/feed', label: 'פיד וכל הכבוד' },
  { to: '/friends/board', label: 'דירוג שבועי' },
  { to: '/friends/compare', label: 'ראש בראש' },
  { to: '/friends/challenges', label: 'אתגרים' },
  { to: '/friends/chat', label: 'צ׳אט' },
  { to: '/friends/goals', label: 'יעדים משותפים' },
];

/** The shared frame of the social pages: title, the row of links between them, and the sign-in gate. */
export function SocialPage({ title, lead, children, needsAccount = true }: { title: string; lead?: string; children: ReactNode; needsAccount?: boolean }) {
  const auth = useAuth();
  return (
    <AreaPage title={title} {...(lead ? { lead } : {})} nav={SOCIAL_NAV} navLabel="חברים ולמידה משותפת">
      {needsAccount && auth.status === 'loading' ? (
        <SkeletonBlock lines={4} />
      ) : needsAccount && auth.status === 'anon' ? (
        <EmptyState
          icon={<UserRound />}
          title="צריך חשבון כדי ללמוד עם חברים"
          hint="חברים הם אופציה: האתר עובד מצוין גם לבד. אם תרצו להשוות קצב, לשלוח אתגרים ולדבר על שיעור, התחברו או פתחו חשבון עם קוד הזמנה."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <AppLink to="/login" className="no-underline">
                <Button tabIndex={-1}>התחברות</Button>
              </AppLink>
              <AppLink to="/signup" className="no-underline">
                <Button variant="secondary" tabIndex={-1}>
                  הרשמה
                </Button>
              </AppLink>
            </div>
          }
        />
      ) : (
        children
      )}
    </AreaPage>
  );
}

const TONES = ['bg-pri-s text-pri-ink', 'bg-ok-s text-ok-ink', 'bg-warn-s text-warn', 'bg-bad-s text-bad-ink'] as const;
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

/** A round initial. Decorative: the name always sits next to it. */
export function Avatar({ person, size = 'md' }: { person: Pick<Person, 'id' | 'display_name' | 'username'> | undefined; size?: 'sm' | 'md' | 'lg' }) {
  const name = displayName(person);
  const letter = [...name.trim()][0]?.toUpperCase() ?? '?';
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-grid shrink-0 place-items-center rounded-full font-bold',
        size === 'sm' ? 'size-7 text-xs' : size === 'lg' ? 'size-12 text-lg' : 'size-9 text-sm',
        TONES[hash(person?.id ?? name) % TONES.length],
      )}
    >
      {letter}
    </span>
  );
}

/** Avatar, display name and @username on one line. */
export function PersonLine({ person, trailing }: { person: Person | undefined; trailing?: ReactNode }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <Avatar person={person} />
      <span className="grid min-w-0">
        <b className="truncate text-base text-t1">
          <IsoNode>{displayName(person)}</IsoNode>
        </b>
        {person && (
          <span dir="ltr" className="truncate text-start text-xs text-t2">
            @{person.username}
          </span>
        )}
      </span>
      {trailing}
    </span>
  );
}
