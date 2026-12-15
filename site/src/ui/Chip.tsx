import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from './cn';
import { IsoNode } from './bidi';

export type Tone = 'neutral' | 'level' | 'ok' | 'warn' | 'bad';
export type Domain = 'foundations' | 'generation' | 'ingestion' | 'storage' | 'processing' | 'serving' | 'cross';

export const DOMAIN_LABEL: Record<Domain, string> = {
  foundations: 'יסודות',
  generation: 'יצירת נתונים',
  ingestion: 'קליטה',
  storage: 'אחסון',
  processing: 'עיבוד',
  serving: 'הגשה',
  cross: 'נושאים חוצים',
};

export const DOMAIN_BG: Record<Domain, string> = {
  foundations: 'bg-dom-foundations',
  generation: 'bg-dom-generation',
  ingestion: 'bg-dom-ingestion',
  storage: 'bg-dom-storage',
  processing: 'bg-dom-processing',
  serving: 'bg-dom-serving',
  cross: 'bg-dom-cross',
};

const TONE: Record<Tone, string> = {
  neutral: 'border-bd bg-s2 text-t2',
  level: 'border-transparent bg-pri-s text-pri-ink',
  ok: 'border-transparent bg-ok-s text-ok-ink',
  warn: 'border-transparent bg-warn-s text-warn',
  bad: 'border-transparent bg-bad-s text-bad-ink',
};

/** The coloured dot used by status chips and domain chips. Always paired with a word, never colour alone. */
export function StatusDot({ className, tone }: { className?: string; tone?: Tone }) {
  const color = tone === 'ok' ? 'bg-ok' : tone === 'warn' ? 'bg-warn' : tone === 'bad' ? 'bg-bad' : 'bg-current';
  return <span aria-hidden="true" data-status-dot="" data-tone={tone} className={cn('inline-block size-dot shrink-0 rounded-full', color, className)} />;
}

export interface ChipProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: Tone;
  /** a status chip: shows a dot and, by convention, a word */
  dot?: boolean;
  /** a domain chip: soft tint with the domain colour as the dot, so text keeps AA contrast on every domain */
  domain?: Domain;
  icon?: ReactNode;
}

/** A pill-shaped label (12.5px). Status always carries a dot and a word. */
export function Chip({ tone = 'neutral', dot, domain, icon, className, children, ...rest }: ChipProps) {
  return (
    <span
      data-chip=""
      data-tone={tone}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap',
        domain ? 'border-bd bg-s2 text-t1' : TONE[tone],
        className,
      )}
      {...rest}
    >
      {domain ? <span aria-hidden="true" className={cn('inline-block size-dot rounded-full', DOMAIN_BG[domain])} /> : dot ? <StatusDot tone={tone} /> : null}
      {icon}
      <IsoNode>{children}</IsoNode>
    </span>
  );
}

/** A smaller, squarer tag (radius 8): a layer name, "in the project", a popularity mark. */
export function Badge({ tone = 'neutral', className, children, ...rest }: HTMLAttributes<HTMLSpanElement> & { tone?: Tone | 'brand' | 'vio' }) {
  const t =
    tone === 'brand'
      ? 'bg-pri text-on-pri border-transparent'
      : tone === 'vio'
        ? 'bg-s2 text-vio border-transparent'
        : TONE[tone];
  return (
    <span className={cn('inline-flex items-center rounded-sm border px-2 py-0.5 text-xs font-semibold', t, className)} {...rest}>
      <IsoNode>{children}</IsoNode>
    </span>
  );
}
