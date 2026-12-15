import type { ReactNode } from 'react';
import { cn } from '@/ui';

/** One numbered section of the gallery: a label with the component names, the live examples, and a folded spec. */
export function Block({
  id,
  n,
  title,
  names,
  spec,
  children,
}: {
  id: string;
  n: number;
  title: string;
  names: string;
  spec: Array<[string, ReactNode]>;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={`${id}-h`} data-testid={`block-${id}`} className="grid gap-3 rounded-lg border border-bd bg-s1 p-3.5">
      <h2 id={`${id}-h`} className="flex flex-wrap items-center gap-2 text-xs font-semibold tracking-label text-t2">
        {n}. {title}
        <span dir="ltr" className="font-mono font-regular">
          {names}
        </span>
      </h2>
      {children}
      <details className="border-t border-dashed border-bd pt-2">
        <summary className="cursor-pointer text-sm font-semibold text-pri-ink">מפרט</summary>
        <dl className="mt-2 grid gap-x-3 gap-y-1 text-sm sm:grid-cols-[var(--spacing-spec)_minmax(0,1fr)]">
          {spec.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="font-semibold text-t2">{k}</dt>
              <dd className="m-0 mb-1.5 sm:mb-0">{v}</dd>
            </div>
          ))}
        </dl>
      </details>
    </section>
  );
}

export function Row({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('flex flex-wrap items-center gap-2.5', className)}>{children}</div>;
}

export function Label({ children }: { children: ReactNode }) {
  return <div className="mb-1.5 text-xs text-t2">{children}</div>;
}
