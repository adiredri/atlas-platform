import { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { AppLink, IsoNode, highlight, type CodeLang } from '@/ui';
import { TOKEN_CLASS } from '@/ui/highlight';
import { content } from './content';
import type { Term } from './types';
import './prose.css';

const LANGS: Record<string, CodeLang> = { sql: 'sql', python: 'python', py: 'python' };

/**
 * After the HTML is in the page: colour the code, make tables scroll inside a frame instead of
 * widening the page, and open GitHub links in a new tab. Pure DOM work on already-sanitised HTML.
 */
export function enhance(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>('pre').forEach((pre) => {
    // a code block that can scroll sideways must be reachable from the keyboard
    pre.tabIndex = 0;
    pre.setAttribute('role', 'region');
    pre.setAttribute('aria-label', 'קטע קוד');
  });
  root.querySelectorAll<HTMLElement>('pre > code').forEach((code) => {
    if (code.dataset.hl) return;
    const lang = LANGS[(/language-([a-z0-9+-]+)/.exec(code.className) ?? [])[1] ?? ''] ?? 'text';
    const text = code.textContent ?? '';
    code.dataset.hl = '1';
    if (lang === 'text') return;
    code.textContent = '';
    for (const t of highlight(text, lang)) {
      if (t.kind === 'plain') code.append(t.text);
      else {
        const s = document.createElement('span');
        s.className = TOKEN_CLASS[t.kind];
        s.textContent = t.text;
        code.append(s);
      }
    }
  });
  root.querySelectorAll<HTMLElement>('table').forEach((tb) => {
    if (tb.parentElement?.classList.contains('table-wrap')) return;
    const w = document.createElement('div');
    w.className = 'table-wrap';
    w.tabIndex = 0;
    tb.replaceWith(w);
    w.append(tb);
  });
  root.querySelectorAll<HTMLAnchorElement>('a[href^="https://"]').forEach((a) => {
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
  });
}

interface Open {
  id: string;
  top: number;
  start: number;
  width: number;
}

/** A small definition card for a term, opened by tapping or hovering a term link in the text. */
function TermPopup({ open, onClose }: { open: Open; onClose: () => void }) {
  const [loaded, setLoaded] = useState<{ id: string; term: Term | null } | null>(null);
  const term = loaded && loaded.id === open.id ? loaded.term : undefined;
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let live = true;
    content.term(open.id).then((t) => live && setLoaded({ id: open.id, term: t }), () => live && setLoaded({ id: open.id, term: null }));
    return () => {
      live = false;
    };
  }, [open.id]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    const away = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (!ref.current?.contains(t) && !t?.closest('a.term')) onClose();
    };
    const scroll = () => onClose();
    document.addEventListener('keydown', key);
    document.addEventListener('pointerdown', away);
    window.addEventListener('scroll', scroll, { passive: true });
    return () => {
      document.removeEventListener('keydown', key);
      document.removeEventListener('pointerdown', away);
      window.removeEventListener('scroll', scroll);
    };
  }, [onClose]);
  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={term ? `הגדרה: ${term.en}` : 'הגדרה'}
      className="fixed z-30 animate-pop rounded-lg border border-bd bg-s1 p-3.5 text-sm shadow-2"
      style={{ top: open.top, insetInlineStart: open.start, width: open.width }}
    >
      <button type="button" onClick={onClose} aria-label="סגור" className="absolute end-1.5 top-1.5 grid size-7 place-items-center rounded-sm text-t2 hover:bg-s2">
        <X className="size-4" aria-hidden="true" />
      </button>
      {term === undefined && <p className="text-t2">טוען הגדרה…</p>}
      {term === null && <p className="text-t2">ההגדרה עדיין לא נכתבה.</p>}
      {term && (
        <div className="grid gap-1.5 pe-6">
          <b className="text-base">
            <IsoNode>{term.he}</IsoNode>{' '}
            <bdi className="font-latin font-normal text-t2" dir="ltr">
              {term.en}
            </bdi>
          </b>
          <p>
            <IsoNode>{term.short}</IsoNode>
          </p>
          <AppLink to={`/term/${term.id}`} className="font-semibold text-pri-ink">
            פתח במילון
          </AppLink>
        </div>
      )}
    </div>
  );
}

/** Where to put the card: under the link, kept inside the viewport (start = the side reading begins from). */
export function placeCard(rect: { top: number; bottom: number; left: number; right: number }, vw: number, vh: number, rtl = true) {
  const margin = 12;
  const width = Math.min(300, vw - 2 * margin);
  const edge = rtl ? vw - rect.right : rect.left;
  const start = Math.max(margin, Math.min(edge, vw - width - margin));
  const top = Math.min(rect.bottom + 8, Math.max(margin, vh - 200));
  return { top, start, width };
}

export function Prose({ html, className }: { html: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const markup = useMemo(() => ({ __html: html }), [html]);
  const [open, setOpen] = useState<Open | null>(null);

  useEffect(() => {
    if (ref.current) enhance(ref.current);
  }, [html]);

  const show = (a: HTMLAnchorElement) => {
    const id = a.dataset.term;
    if (!id) return;
    const r = a.getBoundingClientRect();
    setOpen({ id, ...placeCard(r, window.innerWidth, window.innerHeight, document.dir !== 'ltr') });
  };

  return (
    <>
      <div
        ref={ref}
        className={`atlas-prose ${className ?? ''}`}
        dangerouslySetInnerHTML={markup}
        onClick={(e) => {
          const a = (e.target as Element).closest<HTMLAnchorElement>('a.term');
          if (!a) return;
          e.preventDefault();
          show(a);
        }}
        onKeyDown={(e) => {
          const a = (e.target as Element).closest<HTMLAnchorElement>('a.term');
          if (a && e.key === ' ') {
            e.preventDefault();
            show(a);
          }
        }}
      />
      {open && <TermPopup open={open} onClose={() => setOpen(null)} />}
    </>
  );
}

/** Splits a section's HTML into the paragraphs of the "explain simpler" layer and the rest (see AUTHORING.md section 2). */
export function splitSimpler(html: string): { before: string; simpler: string | null; after: string } {
  const re = /<p><strong>תסביר יותר פשוט\.<\/strong>[\s\S]*?<\/p>/;
  const m = re.exec(html);
  if (!m) return { before: html, simpler: null, after: '' };
  return { before: html.slice(0, m.index), simpler: m[0], after: html.slice(m.index + m[0].length) };
}
