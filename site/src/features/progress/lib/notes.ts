import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/platform/client';
import { useAuth } from '@/platform/auth/store';

export type RefKind = 'lesson' | 'problem' | 'term' | 'paragraph';
export interface Bookmark {
  id: number;
  ref_kind: RefKind;
  ref_id: string;
  anchor: string | null;
  created_at: string;
}
export interface Note {
  id: number;
  ref_kind: RefKind;
  ref_id: string;
  anchor: string | null;
  body: string;
  updated_at: string;
}

export const MAX_NOTE = 5000;
export const REF_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/;

/** Where an item lives on the site. Paragraphs are anchored inside a lesson, so they open the lesson. */
export function hrefOf(kind: RefKind, id: string): string {
  return kind === 'problem' ? `/arena/${id}` : kind === 'term' ? `/term/${id}` : `/lesson/${id}`;
}
export const KIND_HE: Record<RefKind, string> = { lesson: 'שיעור', problem: 'בעיה', term: 'מושג', paragraph: 'פסקה' };

/** Why a note cannot be saved, or null. */
export function noteProblem(body: string, refId: string): string | null {
  if (!REF_ID.test(refId)) return 'מזהה לא תקין';
  const t = body.trim();
  if (!t) return 'כתבו משהו';
  if (t.length > MAX_NOTE) return `ההערה ארוכה מדי (עד ${MAX_NOTE} תווים)`;
  return null;
}

const fail = (e: unknown) => {
  throw e instanceof Error ? e : new Error('request failed');
};

/** The learner's own bookmarks and notes (row level security keeps them private). */
export function useNotes(filter?: { kind: RefKind; id: string }) {
  const auth = useAuth();
  const userId = auth.status === 'authed' ? auth.userId : null;
  const [state, setState] = useState<{ bookmarks: Bookmark[]; notes: Note[]; status: 'loading' | 'ready' | 'error' }>({ bookmarks: [], notes: [], status: 'loading' });
  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => setTick((n) => n + 1), []);
  const kind = filter?.kind;
  const id = filter?.id;

  useEffect(() => {
    if (!userId) return;
    let live = true;
    const b = supabase.from('bookmarks').select('id, ref_kind, ref_id, anchor, created_at').order('created_at', { ascending: false }).limit(300);
    const n = supabase.from('notes').select('id, ref_kind, ref_id, anchor, body, updated_at').order('updated_at', { ascending: false }).limit(300);
    const [bq, nq] = kind && id ? [b.eq('ref_kind', kind).eq('ref_id', id), n.eq('ref_kind', kind).eq('ref_id', id)] : [b, n];
    void Promise.all([Promise.resolve(bq), Promise.resolve(nq)]).then(([br, nr]) => {
      if (!live) return;
      if (br.error || nr.error) setState((s) => ({ ...s, status: 'error' }));
      else setState({ bookmarks: (br.data ?? []) as Bookmark[], notes: (nr.data ?? []) as Note[], status: 'ready' });
    });
    return () => {
      live = false;
    };
  }, [userId, tick, kind, id]);

  return {
    signedIn: Boolean(userId),
    ...state,
    refresh,
    async toggleBookmark(k: RefKind, ref: string, existing?: Bookmark) {
      const r = existing ? await supabase.from('bookmarks').delete().eq('id', existing.id) : await supabase.from('bookmarks').insert({ ref_kind: k, ref_id: ref });
      if (r.error) fail(r.error);
      refresh();
    },
    async addNote(k: RefKind, ref: string, body: string) {
      const r = await supabase.from('notes').insert({ ref_kind: k, ref_id: ref, body: body.trim() });
      if (r.error) fail(r.error);
      refresh();
    },
    async editNote(noteId: number, body: string) {
      const r = await supabase.from('notes').update({ body: body.trim() }).eq('id', noteId);
      if (r.error) fail(r.error);
      refresh();
    },
    async removeNote(noteId: number) {
      const r = await supabase.from('notes').delete().eq('id', noteId);
      if (r.error) fail(r.error);
      refresh();
    },
  };
}
