import { useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { CodePanel } from '@/ui';
import { highlight } from '@/ui/highlight';
import { TOKEN_CLASS } from '@/ui/highlight';
import { cn } from '@/ui/cn';

/** Characters that are slow to type on a phone keyboard, in the order SQL needs them. */
export const SYMBOLS = ['*', ',', '(', ')', "'", '=', '.', ';', '<', '>', '%', '_', '||'] as const;

/** Types `text` at the caret of a textarea (replacing the selection) and tells React about it. */
export function insertAtCaret(el: HTMLTextAreaElement, text: string, onChange: (v: string) => void): void {
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? start;
  const next = el.value.slice(0, start) + text + el.value.slice(end);
  onChange(next);
  // the caret goes after the inserted text; for a pair like "()" it goes between them
  const caret = start + text.length;
  requestAnimationFrame(() => {
    el.focus();
    el.setSelectionRange(caret, caret);
  });
}

/**
 * The symbol row above the keyboard (spec #arena, phone). The buttons never take focus from the editor,
 * so the on-screen keyboard stays open while you tap them.
 */
export function SymbolRow({ editor, onChange, className }: { editor: RefObject<HTMLTextAreaElement | null>; onChange: (v: string) => void; className?: string }) {
  return (
    <div
      dir="ltr"
      role="toolbar"
      aria-label="סימנים מהירים"
      className={cn('flex gap-1.5 overflow-x-auto border-t border-code-line bg-code-bg px-2 py-1.5 [scrollbar-width:none]', className)}
    >
      {SYMBOLS.map((s) => (
        <button
          key={s}
          type="button"
          // keeps the editor focused: the pointer-down default is what moves focus
          onPointerDown={(e) => e.preventDefault()}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor.current && insertAtCaret(editor.current, s, onChange)}
          className="min-h-touch min-w-touch shrink-0 rounded-md border border-code-line bg-transparent font-mono text-base text-code-t hover:bg-code-line"
        >
          {s}
        </button>
      ))}
    </div>
  );
}

function subscribeViewport(cb: () => void): () => void {
  const vv = window.visualViewport;
  vv?.addEventListener('resize', cb);
  vv?.addEventListener('scroll', cb);
  return () => {
    vv?.removeEventListener('resize', cb);
    vv?.removeEventListener('scroll', cb);
  };
}
function keyboardInsetNow(): number {
  const vv = window.visualViewport;
  return vv ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0;
}

/** How far the on-screen keyboard covers the bottom of the layout viewport (0 when it is closed or on desktop). */
export function useKeyboardInset(active: boolean): number {
  const inset = useSyncExternalStore(subscribeViewport, keyboardInsetNow, () => 0);
  return active ? inset : 0;
}

/** The editing surface: a plain textarea over a highlighted copy, like CodePanel's default, with a ref we can type into. */
function SqlTextArea({
  value,
  onChange,
  onRun,
  editorRef,
  onFocusChange,
}: {
  value: string;
  onChange: (v: string) => void;
  onRun?: () => void;
  editorRef: RefObject<HTMLTextAreaElement | null>;
  onFocusChange: (focused: boolean) => void;
}) {
  const tokens = highlight(value, 'sql');
  const lines = value.split('\n').length;
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      onRun?.();
    } else if (e.key === 'Escape') {
      e.currentTarget.blur();
    }
  };
  return (
    <div className="grid min-w-0 flex-1 py-3 pe-3">
      <pre aria-hidden="true" className="pointer-events-none m-0 [grid-area:1/1] whitespace-pre bg-transparent font-[inherit] leading-[inherit]">
        {tokens.map((t, i) => (
          <span key={i} className={TOKEN_CLASS[t.kind]}>
            {t.text}
          </span>
        ))}
        {'\n'}
      </pre>
      <textarea
        ref={editorRef}
        aria-label="עורך SQL"
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        autoComplete="off"
        wrap="off"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKey}
        onFocus={() => onFocusChange(true)}
        onBlur={() => onFocusChange(false)}
        rows={lines}
        className="m-0 block min-w-0 resize-none overflow-hidden whitespace-pre border-0 bg-transparent p-0 font-[inherit] leading-[inherit] text-transparent caret-code-t outline-none [grid-area:1/1] focus-visible:shadow-none"
      />
    </div>
  );
}

export interface SqlEditorProps {
  filename: string;
  value: string;
  onChange: (v: string) => void;
  onRun: () => void;
  running?: boolean;
  actions?: ReactNode;
  /** the result area */
  children?: ReactNode;
  /** show the symbol row (phone, or always) */
  symbols?: boolean;
  editorRef?: RefObject<HTMLTextAreaElement | null>;
  className?: string;
}

/**
 * The SQL editor used by the arena and by lesson playgrounds: CodePanel's chrome, our textarea, and on phone a
 * symbol row that rides above the keyboard.
 */
export function SqlEditor({ filename, value, onChange, onRun, running, actions, children, symbols = true, editorRef, className }: SqlEditorProps) {
  const own = useRef<HTMLTextAreaElement | null>(null);
  const ref = editorRef ?? own;
  const [focused, setFocused] = useState(false);
  const inset = useKeyboardInset(focused && symbols);
  const floating = focused && symbols && inset > 0;
  return (
    <>
      <CodePanel
        filename={filename}
        value={value}
        onChange={onChange}
        onRun={onRun}
        running={running}
        runLabel="הרץ"
        actions={actions}
        className={className}
        renderEditor={({ value: v, onChange: oc }) => (
          <SqlTextArea value={v} onChange={oc} onRun={onRun} editorRef={ref} onFocusChange={setFocused} />
        )}
      >
        {symbols && !floating && <SymbolRow editor={ref} onChange={onChange} />}
        {children}
      </CodePanel>
      {floating && (
        <div className="fixed inset-x-0 z-50" style={{ bottom: inset }}>
          <SymbolRow editor={ref} onChange={onChange} />
        </div>
      )}
    </>
  );
}
