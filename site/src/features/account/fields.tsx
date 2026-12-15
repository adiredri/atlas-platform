import { useId, type InputHTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/ui';

const INPUT =
  'h-touch w-full rounded-md border border-bd bg-s2 px-3 text-base text-t1 placeholder:text-t3 lg:h-ctl ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pri disabled:opacity-45';

/** A labelled text field. Latin-only fields (username, codes) pass `latin` so typing and display run left to right. */
export function Field({
  label,
  hint,
  error,
  latin = false,
  className,
  ...rest
}: { label: string; hint?: ReactNode; error?: string | null; latin?: boolean } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  const describedBy = [hint ? `${id}-hint` : '', error ? `${id}-err` : ''].filter(Boolean).join(' ') || undefined;
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold text-t1">
        {label}
      </label>
      <input
        id={id}
        dir={latin ? 'ltr' : undefined}
        autoCapitalize={latin ? 'none' : undefined}
        autoCorrect={latin ? 'off' : undefined}
        spellCheck={latin ? false : undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={cn(INPUT, latin && 'text-start', error && 'border-bad', className)}
        {...rest}
      />
      {hint && (
        <p id={`${id}-hint`} className="m-0 text-xs text-t2">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-err`} role="alert" className="m-0 text-xs font-semibold text-bad-ink">
          {error}
        </p>
      )}
    </div>
  );
}

/** The centred card used by login, signup and recovery. */
export function AuthCard({ title, lead, children }: { title: string; lead?: ReactNode; children: ReactNode }) {
  return (
    <div className="mx-auto grid w-full max-w-md gap-5 py-6">
      <header className="grid gap-1.5">
        <h1 className="m-0 text-2xl font-bold text-t1">{title}</h1>
        {lead && <p className="m-0 text-t2">{lead}</p>}
      </header>
      <div className="grid gap-4 rounded-xl border border-bd bg-s1 p-5 shadow-1">{children}</div>
    </div>
  );
}
