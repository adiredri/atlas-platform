import { useState, type FormEvent } from 'react';
import { BookOpen, Code2, EyeOff, Reply, Send, Sparkles, Target, Trash2 } from 'lucide-react';
import { AppLink, Button, IsoNode, UserText, cn, useToast } from '@/ui';
import { supabase } from '@/platform/client';
import { askTutor, tutorEnabled, TutorError } from '@/platform/tutor';
import { deleteMessage, errorText } from './api';
import { buildMeta, cleanBody, extractCards, MAX_BODY, MAX_QUOTE } from './lib/chat';
import { useQuery } from './hooks';
import { useModuleNames, useProblems } from './names';
import type { MessageMeta, MessageRow, Person } from './types';
import { Avatar } from './Frame';

const time = (iso: string) => new Intl.DateTimeFormat('he-IL', { hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

/** A lesson or a problem inside a message, as a small card that opens it. Titles come from the content when it has loaded. */
export function LinkCard({ kind, id }: { kind: 'lesson' | 'problem'; id: string }) {
  const lessons = useModuleNames();
  const { problems } = useProblems();
  const p = kind === 'problem' ? problems.find((x) => x.id === id) : undefined;
  const title = kind === 'lesson' ? (lessons.get(id) ?? id) : p ? `${p.number}. ${p.title}` : id;
  return (
    <AppLink to={kind === 'lesson' ? `/lesson/${id}` : `/arena/${id}`} className="inline-flex max-w-full items-center gap-2 rounded-md border border-bd bg-s2 px-2.5 py-1.5 text-sm no-underline hover:bg-s1">
      {kind === 'lesson' ? <BookOpen className="size-4 shrink-0 text-pri-ink" aria-hidden="true" /> : <Target className="size-4 shrink-0 text-pri-ink" aria-hidden="true" />}
      <span className="min-w-0 truncate">
        <span className="text-t2">{kind === 'lesson' ? 'שיעור' : 'שאלה'}: </span>
        <IsoNode>{title}</IsoNode>
      </span>
    </AppLink>
  );
}

function useTutorOn(): boolean {
  const q = useQuery('tutor-on', () => tutorEnabled());
  return q.status === 'ready' && q.value;
}

/** One message. Text only: the body is never interpreted as HTML or Markdown, so a message cannot inject anything. */
export function Bubble({ m, mine, author, onReply, onDeleted, tutorContext }: { m: MessageRow; mine: boolean; author: Person | undefined; onReply?: () => void; onDeleted: () => void; tutorContext?: { kind: 'lesson' | 'problem'; id: string } }) {
  const { show } = useToast();
  const [shown, setShown] = useState(!m.meta.spoiler);
  const [answer, setAnswer] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const tutorOn = useTutorOn();
  const cards = [...(m.meta.card ? [m.meta.card] : []), ...extractCards(m.body)].filter((c, i, all) => all.findIndex((x) => x.kind === c.kind && x.id === c.id) === i).slice(0, 3);
  const ask = async () => {
    setAsking(true);
    setAnswer('');
    try {
      await askTutor(
        { mode: 'explain', question: m.body.slice(0, 1500), context: { kind: tutorContext?.kind ?? 'free', ...(tutorContext ? { id: tutorContext.id } : {}), ...(m.meta.quote ? { code: m.meta.quote.text } : {}) } },
        { getToken: async () => (await supabase.auth.getSession()).data.session?.access_token ?? null },
        { onText: setAnswer },
      );
    } catch (e) {
      setAnswer(e instanceof TutorError ? e.message_he : 'המורה לא זמין כרגע.');
    } finally {
      setAsking(false);
    }
  };
  return (
    <article className={cn('grid min-w-0 gap-1.5 rounded-lg border p-3', mine ? 'border-pri bg-pri-s' : 'border-bd bg-s1')} aria-label={`הודעה מ${mine ? 'אני' : (author?.display_name ?? 'חבר')}`}>
      <header className="flex items-center gap-2 text-xs text-t2">
        <Avatar person={author} size="sm" />
        <b className="text-sm text-t1">{mine ? 'אני' : <IsoNode>{author?.display_name ?? 'חבר'}</IsoNode>}</b>
        <time dateTime={m.created_at}>{time(m.created_at)}</time>
      </header>
      {shown ? (
        <p className="m-0 whitespace-pre-wrap break-words text-base">
          <UserText>{m.body}</UserText>
        </p>
      ) : (
        <Button size="sm" variant="secondary" icon={<EyeOff className="size-4" aria-hidden="true" />} onClick={() => setShown(true)}>
          ספוילר: לחצו כדי להציג
        </Button>
      )}
      {shown && m.meta.quote && (
        <blockquote dir="ltr" className="m-0 overflow-x-auto rounded-md border border-bd bg-code-bg p-2 text-start font-mono text-sm text-code-t" tabIndex={0}>
          <code className="whitespace-pre-wrap">{m.meta.quote.text}</code>
        </blockquote>
      )}
      {cards.length > 0 && <div className="flex flex-wrap gap-2">{cards.map((c) => <LinkCard key={`${c.kind}:${c.id}`} {...c} />)}</div>}
      {answer !== null && (
        <p role="status" className="m-0 whitespace-pre-wrap rounded-md border border-bd bg-s2 p-2.5 text-sm">
          <b>המורה, רק בשבילך: </b>
          {answer || '...'}
        </p>
      )}
      <div className="flex flex-wrap gap-1">
        {onReply && (
          <Button size="sm" variant="quiet" icon={<Reply className="size-4" aria-hidden="true" />} onClick={onReply}>
            תגובה
          </Button>
        )}
        {tutorOn && !mine && (
          <Button size="sm" variant="quiet" loading={asking} icon={<Sparkles className="size-4" aria-hidden="true" />} onClick={() => void ask()}>
            שאל את המורה על זה
          </Button>
        )}
        {mine && (
          <Button
            size="sm"
            variant="quiet"
            icon={<Trash2 className="size-4" aria-hidden="true" />}
            onClick={() =>
              void deleteMessage(m.id).then(onDeleted, (e) => show({ title: errorText(e) }))
            }
          >
            מחיקה
          </Button>
        )}
      </div>
    </article>
  );
}

/** The box that writes a message. `allowSpoiler` and `allowQuote` are for the discussion under a lesson or a problem. */
export function Composer({ onSend, placeholder, allowSpoiler = false, allowQuote = false, replyingTo, onCancelReply }: { onSend: (body: string, meta: MessageMeta) => Promise<void>; placeholder: string; allowSpoiler?: boolean; allowQuote?: boolean; replyingTo?: string | null; onCancelReply?: () => void }) {
  const [text, setText] = useState('');
  const [spoiler, setSpoiler] = useState(false);
  const [quote, setQuote] = useState('');
  const [quoting, setQuoting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const body = cleanBody(text);
  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!body || busy) return;
    setBusy(true);
    setError(null);
    try {
      const card = extractCards(body, 1)[0] ?? null;
      await onSend(body, buildMeta({ spoiler, quote: quoting ? quote : undefined, card }));
      setText('');
      setQuote('');
      setQuoting(false);
      setSpoiler(false);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={(e) => void submit(e)} className="grid gap-2">
      {replyingTo && (
        <p className="m-0 flex items-center justify-between gap-2 rounded-md bg-s2 px-2.5 py-1.5 text-sm text-t2">
          <span>מגיב ל{replyingTo}</span>
          <Button size="sm" variant="quiet" onClick={onCancelReply}>
            ביטול
          </Button>
        </p>
      )}
      <label className="sr-only" htmlFor="composer-text">
        הודעה
      </label>
      <textarea
        id="composer-text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void submit();
        }}
        placeholder={placeholder}
        rows={3}
        maxLength={MAX_BODY}
        className="min-h-24 w-full resize-y rounded-md border border-bd bg-s2 p-3 text-base text-t1 placeholder:text-t3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pri"
      />
      {quoting && (
        <>
          <label className="text-sm font-semibold" htmlFor="composer-quote">
            שורת קוד לציטוט
          </label>
          <textarea
            id="composer-quote"
            dir="ltr"
            value={quote}
            onChange={(e) => setQuote(e.target.value)}
            rows={2}
            maxLength={MAX_QUOTE}
            className="w-full resize-y rounded-md border border-bd bg-code-bg p-2.5 text-start font-mono text-sm text-code-t focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pri"
          />
        </>
      )}
      {error && (
        <p role="alert" className="m-0 text-sm font-semibold text-bad-ink">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" loading={busy} disabled={!body} icon={<Send className="size-4" aria-hidden="true" />}>
          שליחה
        </Button>
        {allowQuote && (
          <Button size="sm" variant="secondary" aria-pressed={quoting} icon={<Code2 className="size-4" aria-hidden="true" />} onClick={() => setQuoting((v) => !v)}>
            ציטוט קוד
          </Button>
        )}
        {allowSpoiler && (
          <label className="inline-flex min-h-touch items-center gap-2 text-sm lg:min-h-ctl-sm">
            <input type="checkbox" checked={spoiler} onChange={(e) => setSpoiler(e.target.checked)} className="size-4" />
            ספוילר (פתרון)
          </label>
        )}
        <span className="ms-auto text-xs text-t2">{body.length}/{MAX_BODY}</span>
      </div>
    </form>
  );
}
