import { Fragment, useCallback, type ElementType, type ReactNode } from 'react';
import { cn } from './cn';
import { firstStrongDir, isoSegments } from './bidi-core';

/** Isolates one Latin run (a tool name, a file name, a term) inside Hebrew text. */
export function Ltr({
  children,
  mono = false,
  className,
  as: Tag = 'bdi',
}: {
  children: ReactNode;
  mono?: boolean;
  className?: string;
  as?: ElementType;
}) {
  return (
    <Tag dir="ltr" className={cn('[unicode-bidi:isolate] [overflow-wrap:anywhere]', mono && 'font-mono', className)}>
      {children}
    </Tag>
  );
}

/** Renders text typed or written by a person (a note, a search query) with the direction its first strong letter implies. */
export function UserText({ children, className }: { children: string; className?: string }) {
  return (
    <span dir={firstStrongDir(children)} className={cn('[unicode-bidi:plaintext]', className)}>
      {children}
    </span>
  );
}

/** Returns a function that turns a string into nodes with every Latin run isolated in <bdi>. */
export function useIso() {
  return useCallback((text: string): ReactNode => {
    const segs = isoSegments(text);
    if (segs.length === 1 && !segs[0]?.latin) return text;
    return segs.map((s, i) => (s.latin ? <bdi key={i}>{s.text}</bdi> : <Fragment key={i}>{s.text}</Fragment>));
  }, []);
}

/** Component form of useIso for plain strings: <Iso>הטבלה Delta Lake מהירה</Iso>. */
export function Iso({ children }: { children: string }) {
  const iso = useIso();
  return <>{iso(children)}</>;
}

/**
 * Wraps text children so every Latin run is isolated. Strings are processed; elements (icons, <code>, <Ltr>) pass through.
 * UI components use this around user-facing Hebrew text, so a title like "SCD2: מי היה הסוכן" keeps its punctuation in place.
 */
export function IsoNode({ children }: { children?: ReactNode }) {
  const iso = useIso();
  if (typeof children === 'string') return <>{iso(children)}</>;
  if (Array.isArray(children)) return <>{children.map((c, i) => (typeof c === 'string' ? <Fragment key={i}>{iso(c)}</Fragment> : c))}</>;
  return <>{children}</>;
}
