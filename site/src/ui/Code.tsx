import { useId, type KeyboardEvent, type ReactNode } from 'react';
import { Check, Play, X } from 'lucide-react';
import { cn } from './cn';
import { Button } from './Button';
import { IsoNode } from './bidi';
import { highlight, TOKEN_CLASS, type CodeLang } from './highlight';

/**
 * The code editor panel: always dark and always left-to-right, even in light mode and inside Hebrew pages.
 * Header (file name and actions) above, editor in the middle, result area (a ResultPanel) below.
 *
 * This is the UI only. It edits with a plain text area over a highlighted layer; the engines workstream
 * can pass `renderEditor` to swap in CodeMirror 6 without changing anything around it.
 * Ctrl/⌘+Enter runs. Esc leaves the editor so Tab never traps keyboard users.
 */
export function CodePanel({
  filename,
  value,
  onChange,
  lang = 'sql',
  readOnly,
  onRun,
  running,
  runLabel = 'Run',
  actions,
  renderEditor,
  children,
  className,
}: {
  filename: string;
  value: string;
  onChange?: (v: string) => void;
  lang?: CodeLang;
  readOnly?: boolean;
  onRun?: () => void;
  running?: boolean;
  runLabel?: string;
  actions?: ReactNode;
  renderEditor?: (props: { value: string; onChange: (v: string) => void; lang: CodeLang }) => ReactNode;
  /** the result area, usually a <ResultPanel> */
  children?: ReactNode;
  className?: string;
}) {
  const lines = value.split('\n');
  const tokens = highlight(value, lang);
  const labelId = useId();

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      onRun?.();
    } else if (e.key === 'Escape') {
      e.currentTarget.blur();
    }
  };

  return (
    <section dir="ltr" aria-label={`עורך קוד: ${filename}`} className={cn('overflow-hidden rounded-lg border border-bd bg-code-bg text-code-t text-start', className)}>
      <header className="flex items-center gap-2 border-b border-code-line px-2.5 py-2 text-xs">
        <span aria-hidden="true" className="flex gap-1.25">
          <i className="size-2.5 rounded-full bg-code-dot" />
          <i className="size-2.5 rounded-full bg-code-dot" />
          <i className="size-2.5 rounded-full bg-code-dot" />
        </span>
        <span id={labelId} className="font-mono text-code-mut">
          {filename}
        </span>
        <span className="ms-auto flex items-center gap-2">
          {actions}
          {onRun && (
            <Button size="sm" loading={running} onClick={onRun} icon={<Play className="size-3.5" aria-hidden="true" />} aria-keyshortcuts="Control+Enter Meta+Enter">
              {runLabel}
            </Button>
          )}
        </span>
      </header>
      <div
        // a scrollable region needs a keyboard stop when it holds nothing focusable (a read-only listing)
        {...(readOnly || !onChange ? { tabIndex: 0, role: 'group', 'aria-labelledby': labelId } : {})}
        className="flex max-h-sheet-half overflow-auto font-mono text-sm leading-[1.6]"
      >
        <ol aria-hidden="true" className="m-0 shrink-0 list-none select-none py-3 ps-3 pe-2 text-end text-code-mut">
          {lines.map((_, i) => (
            <li key={i}>{i + 1}</li>
          ))}
        </ol>
        {renderEditor ? (
          renderEditor({ value, onChange: onChange ?? (() => {}), lang })
        ) : (
          <div className="grid min-w-0 flex-1 py-3 pe-3">
            <pre aria-hidden="true" className="pointer-events-none m-0 [grid-area:1/1] whitespace-pre bg-transparent font-[inherit] leading-[inherit]">
              {tokens.map((t, i) => (
                <span key={i} className={TOKEN_CLASS[t.kind]}>
                  {t.text}
                </span>
              ))}
              {'\n'}
            </pre>
            {readOnly || !onChange ? (
              <span className="sr-only">{value}</span>
            ) : (
              <textarea
                aria-labelledby={labelId}
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                wrap="off"
                value={value}
                onChange={(e) => onChange(e.target.value)}
                onKeyDown={onKey}
                rows={lines.length}
                className="m-0 block min-w-0 resize-none overflow-hidden whitespace-pre border-0 bg-transparent p-0 font-[inherit] leading-[inherit] text-transparent caret-code-t outline-none [grid-area:1/1] focus-visible:shadow-none"
              />
            )}
          </div>
        )}
      </div>
      {children}
    </section>
  );
}

export type Cell = string | number | boolean | null;

export interface ResultPanelProps {
  columns?: string[];
  rows?: Cell[][];
  /** a short explanation in Hebrew; the raw engine message goes in `raw` */
  errorHe?: string;
  raw?: string;
  /** feedback from the checker */
  check?: { ok: boolean; messageHe: string };
  /** how many rows exist when `rows` is only the first page */
  totalRows?: number;
  loading?: boolean;
  className?: string;
}

/**
 * The result area under the editor: a table, a Hebrew error with the raw message folded away,
 * an empty-result note, or the checker's verdict. The table is left-to-right, the messages right-to-left.
 */
export function ResultPanel({ columns, rows, errorHe, raw, check, totalRows, loading, className }: ResultPanelProps) {
  return (
    <div className={cn('border-t border-code-line bg-s1 p-3 text-sm text-t1', className)} dir="rtl">
      {loading && (
        <p role="status" className="text-t2">
          מריץ…
        </p>
      )}
      {errorHe && (
        <div role="alert" className="grid gap-1.5 rounded-md border border-bad bg-bad-s p-2.5">
          <p className="font-semibold text-bad-ink"><IsoNode>{errorHe}</IsoNode></p>
          {raw && (
            <details>
              <summary className="cursor-pointer text-xs text-t2">הודעת השגיאה המקורית</summary>
              <pre className="mt-1 overflow-x-auto text-xs text-t1">{raw}</pre>
            </details>
          )}
        </div>
      )}
      {!errorHe && columns && rows && rows.length === 0 && <p className="text-t2">השאילתה רצה ולא החזירה שורות.</p>}
      {!errorHe && columns && rows && rows.length > 0 && (
        <div className="overflow-x-auto" dir="ltr">
          <table className="w-full border-collapse font-mono text-xs">
            <thead>
              <tr>
                {columns.map((c) => (
                  <th key={c} scope="col" className="border-b border-bd px-2 py-1 text-start font-semibold text-t2 whitespace-nowrap">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  {r.map((v, j) => (
                    <td key={j} className="border-b border-bd px-2 py-1 text-start whitespace-nowrap">
                      {v === null ? <span className="text-t2 italic">NULL</span> : String(v)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {totalRows != null && totalRows > rows.length && (
            <p dir="rtl" className="mt-1.5 text-xs text-t2">
              מוצגות {rows.length} השורות הראשונות מתוך {totalRows}.
            </p>
          )}
        </div>
      )}
      {check && (
        <p
          role="status"
          className={cn('mt-2 flex items-center gap-1.5 font-semibold', check.ok ? 'text-ok-ink' : 'text-bad-ink')}
        >
          {check.ok ? <Check className="size-4" aria-hidden="true" /> : <X className="size-4" aria-hidden="true" />}
          <IsoNode>{check.messageHe}</IsoNode>
        </p>
      )}
    </div>
  );
}
