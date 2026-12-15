import { useEffect, useRef, useState } from 'react';
import { ArrowRight, MessageCircle } from 'lucide-react';
import { AppLink, Badge, Button, EmptyState, SkeletonBlock } from '@/ui';
import type { Params } from '@/app/router';
import { loadDirectSummaries, loadMessages, markRead, openDirectThread, sendMessage } from './api';
import { Avatar, Panel, PersonLine, SocialPage } from './Frame';
import { Bubble, Composer } from './Messages';
import { useFriends, useQuery, useRealtime, type Friends } from './hooks';
import { dayLabel } from './lib/chat';
import { displayName } from './lib/friends';
import type { MessageRow } from './types';

/** `/friends/chat`: my conversations. `/friends/chat/:username`: one conversation, in real time. */
export default function ChatPage({ params }: { params: Params }) {
  const f = useFriends();
  const username = params.username?.toLowerCase();
  const friend = username ? [...f.people.values()].find((p) => p.username === username && f.lists.friends.includes(p.id)) : undefined;
  return (
    <SocialPage title="צ׳אט" lead="שיחה אחד על אחד עם חבר, בזמן אמת. טקסט בלבד, עם קישורים לשיעורים ולשאלות שנפתחים ככרטיס. בלי קבצים ובלי קבוצות.">
      {f.status === 'loading' ? <SkeletonBlock lines={5} /> : !username ? <List f={f} /> : friend ? <Conversation f={f} friendId={friend.id} /> : <EmptyState icon={<MessageCircle />} title="אפשר לדבר רק עם חבר" hint="החבר הזה לא ברשימה שלך." action={<AppLink to="/friends/chat" className="text-sm font-semibold">לשיחות</AppLink>} />}
    </SocialPage>
  );
}

function List({ f }: { f: Friends }) {
  const [tick, setTick] = useState(0);
  useRealtime('messages', () => setTick((n) => n + 1), undefined, f.signedIn);
  const q = useQuery(`directs:${f.me ?? ''}`, () => loadDirectSummaries(f.me ?? ''), tick);
  if (f.lists.friends.length === 0) return <EmptyState icon={<MessageCircle />} title="עוד אין עם מי לדבר" hint="אחרי שחבר מאשר בקשה, אפשר לפתוח איתו שיחה כאן." action={<AppLink to="/friends" className="text-sm font-semibold">להוספת חבר</AppLink>} />;
  const byFriend = new Map((q.status === 'ready' ? q.value : []).map((d) => [d.friendId, d]));
  const order = [...f.lists.friends].sort((a, b) => Date.parse(byFriend.get(b)?.last?.created_at ?? '') - Date.parse(byFriend.get(a)?.last?.created_at ?? '') || 0);
  return (
    <ul className="m-0 grid list-none gap-2 p-0" aria-label="שיחות">
      {order.map((id) => {
        const p = f.people.get(id);
        const d = byFriend.get(id);
        return (
          <li key={id}>
            <AppLink to={`/friends/chat/${p?.username ?? ''}`} className="block no-underline">
              <Panel>
                <div className="flex items-center justify-between gap-2">
                  <PersonLine person={p} />
                  {d && d.unread > 0 && <Badge tone="brand">{d.unread} חדשות</Badge>}
                </div>
                {d?.last ? <p className="m-0 truncate text-sm text-t2">{d.last.sender_id === f.me ? 'אני: ' : ''}{d.last.body}</p> : <p className="m-0 text-sm text-t2">עוד לא כתבתם. אפשר להתחיל.</p>}
              </Panel>
            </AppLink>
          </li>
        );
      })}
    </ul>
  );
}

function Conversation({ f, friendId }: { f: Friends; friendId: string }) {
  const me = f.me ?? '';
  const friend = f.people.get(friendId);
  const [tick, setTick] = useState(0);
  const threadQ = useQuery(`direct:${me}:${friendId}`, () => openDirectThread(friendId));
  const threadId = threadQ.status === 'ready' ? threadQ.value : null;
  const msgQ = useQuery(`direct-messages:${threadId ?? 'none'}`, () => (threadId ? loadMessages(threadId, 150) : Promise.resolve<MessageRow[]>([])), tick);
  useRealtime('messages', () => setTick((n) => n + 1), threadId ? `thread_id=eq.${threadId}` : undefined, Boolean(threadId));
  const messages = msgQ.status === 'ready' ? msgQ.value : [];
  const last = messages[messages.length - 1];
  const end = useRef<HTMLDivElement>(null);

  // the conversation is read as soon as it is on screen, and again when something new arrives while it is open
  useEffect(() => {
    if (threadId && me) void markRead(threadId, me).catch(() => undefined);
  }, [threadId, me, last?.id]);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [last?.id]);

  if (threadQ.status === 'loading' || (threadId && msgQ.status === 'loading')) return <SkeletonBlock lines={5} />;
  if (threadQ.status === 'failed' || msgQ.status === 'failed' || !threadId) return <EmptyState icon={<MessageCircle />} title="לא הצלחנו לפתוח את השיחה" action={<Button onClick={() => { threadQ.reload(); setTick((n) => n + 1); }}>נסה שוב</Button>} />;
  const send = async (body: string, meta: Parameters<typeof sendMessage>[0]['meta']) => {
    await sendMessage({ threadId, body, ...(meta ? { meta } : {}) });
    setTick((n) => n + 1);
  };
  const now = new Date();
  return (
    <div className="grid min-w-0 gap-3">
      <div className="flex items-center justify-between gap-2">
        <AppLink to="/friends/chat" className="inline-flex items-center gap-1 text-sm no-underline">
          <ArrowRight className="size-4" aria-hidden="true" />
          כל השיחות
        </AppLink>
        <span className="flex items-center gap-2">
          <Avatar person={friend} size="sm" />
          <b>{displayName(friend)}</b>
        </span>
      </div>
      <div role="log" aria-live="polite" aria-label={`השיחה עם ${displayName(friend)}`} className="grid max-h-[60vh] min-h-40 content-start gap-2 overflow-y-auto rounded-lg border border-bd bg-s2 p-2.5" tabIndex={0}>
        {messages.length === 0 && <p className="m-0 p-2 text-sm text-t2">עוד לא כתבתם. כתבו הודעה ראשונה. אפשר להדביק קישור לשיעור או לשאלה (למשל /lesson/m05-l3), והוא יופיע ככרטיס.</p>}
        {messages.map((m, i) => {
          const day = dayLabel(m.created_at, now);
          const prev = messages[i - 1];
          return (
            <div key={m.id} className="grid gap-2">
              {(!prev || dayLabel(prev.created_at, now) !== day) && <p className="m-0 text-center text-xs text-t2">{day}</p>}
              <Bubble m={m} mine={m.sender_id === me} author={m.sender_id === me ? undefined : friend} onDeleted={() => setTick((n) => n + 1)} />
            </div>
          );
        })}
        <div ref={end} />
      </div>
      <Composer onSend={send} placeholder={`הודעה ל${displayName(friend)}`} />
    </div>
  );
}
