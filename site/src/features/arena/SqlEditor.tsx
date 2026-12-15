import { useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { CodePanel } from '@/ui';
import { highlight, TOKEN_CLASS, type CodeLang } from '@/ui/highlight';
import { cn } from '@/ui/cn';

/** Characters that are slow to type on a phone keyboard, in the order SQL needs them. */
export const SYMBOLS = ['*', ',', '(', ')', "'", '=', '.', ';', '<', '>', '%', '_', '||'] as const;

/** The same row for Python: brackets, quotes, colon, and a one-tap indent. `text` is what gets typed. */
export const PYTHON_SYMBOLS: ReadonlyArray<{ label: string; text: string }> = [
  { label: '⇥', text: '    ' },
  { label: ':', text: ':' },
  { label: '(', text: '(' },
  { label: ')', text: ')' },
  { label: '[', text: '[' },
  { label: ']', text: ']' },
  { label: '{', text: '{' },
  { label: '}', text: '}' },
  { label: '=', text: '=' },
  { label: '"', text: '"' },
  { label: "'", text: "'" },
  { label: '.', text: '.' },
  { label: ',', text: ',' },
  { label: '_', text: '_' },
  { label: '#', text: '#' },
];
const SQL_SYMBOL_ROW = SYMBOLS.map((s) => ({ label: s, text: s }));

/** What Enter should type in Python: a new line with the current indent, one level deeper after a colon. */
export function pythonNewline(value: string, caret: number): string {
  const lineStart = caret === 0 ? 0 : value.lastIndexOf('\n', caret - 1) + 1;
  const before = value.slice(lineStart, caret);
  const indent = /^[ \t]*/.exec(before)?.[0] ?? '';
  return '\n' + indent + (/:\s*(#.*)?$/.test(before.trimEnd()) && before.trim() !== '' ? '    ' : '');
}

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
export function SymbolRow({
  editor,
  onChange,
  className,
  symbols = SQL_SYMBOL_ROW,
}: {
  editor: RefObject<HTMLTextAreaElement | null>;
  onChange: (v: string) => void;
  className?: string;
  symbols?: ReadonlyArray<{ label: string; text: string }>;
}) {
  return (
    <div
      dir="ltr"
      role="toolbar"
      aria-label="סימנים מהירים"
      className={cn('flex gap-1.5 overflow-x-auto border-t border-code-line bg-code-bg px-2 py-1.5 [scrollbar-width:none]', className)}
    >
      {symbols.map((s) => (
        <button
          key={s.label}
          type="button"
          // keeps the editor focused: the pointer-down default is what moves focus
          onPointerDown={(e) => e.preventDefault()}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor.current && insertAtCaret(editor.current, s.text, onChange)}
          aria-label={s.text.trim() === '' ? 'הזחה' : undefined}
          className="min-h-touch min-w-touch shrink-0 rounded-md border border-code-line bg-transparent font-mono text-base text-code-t hover:bg-code-line"
        >
          {s.label}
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
  language,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  onRun?: () => void;
  editorRef: RefObject<HTMLTextAreaElement | null>;
  onFocusChange: (focused: boolean) => void;
  language: CodeLang;
  label: string;
}) {
  const tokens = highlight(value, language);
  const lines = value.split('\n').length;
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      onRun?.();
    } else if (e.key === 'Escape') {
      // Tab types an indent in Python, so Escape is the way out of the editor for keyboard users
      e.currentTarget.blur();
    } else if (language === 'python' && e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      insertAtCaret(e.currentTarget, '    ', onChange);
    } else if (language === 'python' && e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
      e.preventDefault();
      insertAtCaret(e.currentTarget, pythonNewline(e.currentTarget.value, e.currentTarget.selectionStart ?? 0), onChange);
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
        aria-label={label}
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
  /** `python` also changes the symbol row and makes Tab and Enter indent. Default `sql`. */
  language?: 'sql' | 'python';
  editorRef?: RefObject<HTMLTextAreaElement | null>;
  className?: string;
}

/**
 * The SQL editor used by the arena and by lesson playgrounds: CodePanel's chrome, our textarea, and on phone a
 * symbol row that rides above the keyboard.
 */
export function SqlEditor({ filename, value, onChange, onRun, running, actions, children, symbols = true, language = 'sql', editorRef, className }: SqlEditorProps) {
  const symbolList = language === 'python' ? PYTHON_SYMBOLS : SQL_SYMBOL_ROW;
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
          <SqlTextArea value={v} onChange={oc} onRun={onRun} editorRef={ref} onFocusChange={setFocused} language={language} label={language === 'python' ? 'עורך Python' : 'עורך SQL'} />
        )}
      >
        {symbols && !floating && <SymbolRow editor={ref} onChange={onChange} symbols={symbolList} />}
        {children}
      </CodePanel>
      {floating && (
        <div className="fixed inset-x-0 z-50" style={{ bottom: inset }}>
          <SymbolRow editor={ref} onChange={onChange} symbols={symbolList} />
        </div>
      )}
    </>
  );
}
