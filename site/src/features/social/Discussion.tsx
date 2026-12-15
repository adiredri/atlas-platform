import { useState } from 'react';
import { MessagesSquare } from 'lucide-react';
import { AppLink, Button, SkeletonBlock } from '@/ui';
import { useAuth } from '@/platform/auth/store';
import { ensureContentThread, findContentThread, loadMessages, sendMessage } from './api';
import { Bubble, Composer } from './Messages';
import { useFriends, usePeople, useQuery, useRealtime } from './hooks';
import { threadTree } from './lib/chat';
import type { MessageRow } from './types';

/**
 * The friends-only thread under a lesson or a problem. Closed by default and loaded only when opened, so a page costs no request
 * until someone asks for the discussion. You see your own messages and your friends' messages, and nobody else's (RLS).
 */
export default function Discussion({ refKind, refId }: { refKind: 'lesson' | 'problem'; refId: string }) {
  const auth = useAuth();
  const [open, setOpen] = useState(false);
  const regionId = `discussion-${refKind}-${refId}`;
  return (
    <section aria-label="דיון עם חברים" className="grid gap-3">
      <Button variant="secondary" aria-expanded={open} aria-controls={regionId} icon={<MessagesSquare className="size-4" aria-hidden="true" />} onClick={() => setOpen((v) => !v)} className="justify-self-start">
        {open ? 'סגירת הדיון' : 'דיון עם חברים'}
      </Button>
      <div id={regionId} hidden={!open}>
        {open &&
          (auth.status === 'authed' ? (
            <Thread refKind={refKind} refId={refId} me={auth.userId ?? ''} />
          ) : (
            <p className="m-0 text-sm text-t2">
              <AppLink to="/login">התחברו</AppLink> כדי לדבר על {refKind === 'lesson' ? 'השיעור' : 'השאלה'} עם חברים.
            </p>
          ))}
      </div>
    </section>
  );
}

function Thread({ refKind, refId, me }: { refKind: 'lesson' | 'problem'; refId: string; me: string }) {
  const f = useFriends();
  const [tick, setTick] = useState(0);
  const threadQ = useQuery(`thread:${refKind}:${refId}`, () => findContentThread(refKind, refId), tick);
  const threadId = threadQ.status === 'ready' ? (threadQ.value?.id ?? null) : null;
  const msgQ = useQuery(`messages:${threadId ?? 'none'}`, () => (threadId ? loadMessages(threadId) : Promise.resolve<MessageRow[]>([])), tick);
  useRealtime('messages', () => setTick((n) => n + 1), threadId ? `thread_id=eq.${threadId}` : undefined, Boolean(threadId));
  const [replyTo, setReplyTo] = useState<MessageRow | null>(null);
  const messages = msgQ.status === 'ready' ? msgQ.value : [];
  const people = usePeople(messages.map((m) => m.sender_id));

  if (threadQ.status === 'loading' || msgQ.status === 'loading') return <SkeletonBlock lines={3} />;
  if (threadQ.status === 'failed' || msgQ.status === 'failed') return <Button variant="secondary" onClick={() => setTick((n) => n + 1)}>לא הצלחנו לטעון את הדיון. נסו שוב</Button>;
  const tree = threadTree(messages);
  const send = async (body: string, meta: Parameters<typeof sendMessage>[0]['meta']) => {
    const id = threadId ?? (await ensureContentThread(refKind, refId));
    await sendMessage({ threadId: id, body, parentId: replyTo?.id ?? null, ...(meta ? { meta } : {}) });
    setReplyTo(null);
    setTick((n) => n + 1);
  };
  const ctx = { kind: refKind, id: refId } as const;
  return (
    <div className="grid gap-3">
      {f.lists.friends.length === 0 && <p className="m-0 text-sm text-t2">עוד אין לך חברים, אז רק אתה רואה את מה שכתבת כאן. <AppLink to="/friends">להוספת חבר</AppLink></p>}
      {tree.length === 0 ? (
        <p className="m-0 text-sm text-t2">עוד לא כתבו כאן. שאלה, הסבר או טיפ שעזר לך: מה שתכתבו יראו רק החברים שלך.</p>
      ) : (
        <ul className="m-0 grid list-none gap-2 p-0">
          {tree.map((n) => (
            <li key={n.message.id} className="grid gap-2">
              <Bubble m={n.message} mine={n.message.sender_id === me} author={people.get(n.message.sender_id)} onReply={() => setReplyTo(n.message)} onDeleted={() => setTick((t) => t + 1)} tutorContext={ctx} />
              {n.replies.length > 0 && (
                <ul className="m-0 ms-4 grid list-none gap-2 border-s-2 border-bd ps-3">
                  {n.replies.map((r) => (
                    <li key={r.id}>
                      <Bubble m={r} mine={r.sender_id === me} author={people.get(r.sender_id)} onReply={() => setReplyTo(n.message)} onDeleted={() => setTick((t) => t + 1)} tutorContext={ctx} />
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
      <Composer
        onSend={send}
        placeholder={refKind === 'lesson' ? 'שאלה או הערה על השיעור' : 'שאלה, רמז או הערה על התרגיל'}
        allowSpoiler
        allowQuote
        replyingTo={replyTo ? `ההודעה של ${replyTo.sender_id === me ? 'אני' : (people.get(replyTo.sender_id)?.display_name ?? 'חבר')}` : null}
        onCancelReply={() => setReplyTo(null)}
      />
    </div>
  );
}
