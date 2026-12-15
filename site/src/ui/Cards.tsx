import type { ElementType, ReactNode } from 'react';
import { Check, Lock, Trophy } from 'lucide-react';
import { cn } from './cn';
import { Badge, Chip, DOMAIN_BG, DOMAIN_LABEL, type Domain } from './Chip';
import { ProgressBar } from './Status';
import { IsoNode, Ltr } from './bidi';
import { AppLink } from './link';

interface CardShellProps {
  /** a site path such as `/lesson/m05-l3`; renders as a link */
  to?: string;
  onClick?: () => void;
  /** a thin domain-colour strip along the top edge */
  strip?: Domain;
  className?: string;
  children: ReactNode;
  disabled?: boolean;
  'aria-label'?: string;
}

/**
 * Base for every card: surface, hairline, radius 12, one single click area (the whole card),
 * a 2px lift with level-1 depth on hover.
 */
export function CardShell({ to, onClick, strip, className, children, disabled, ...aria }: CardShellProps) {
  const Tag: ElementType = to ? AppLink : onClick ? 'button' : 'div';
  const interactive = Boolean(to || onClick);
  return (
    <Tag
      {...(to ? { to } : {})}
      {...(onClick && !to ? { type: 'button', onClick } : {})}
      {...(disabled ? { 'aria-disabled': true } : {})}
      {...aria}
      className={cn(
        'relative flex min-w-0 flex-col gap-2 rounded-lg border border-bd bg-s1 p-3.5 text-start text-t1 no-underline lg:p-4',
        interactive && 'motion-state cursor-pointer transition-[transform,box-shadow] hover:-translate-y-(--lift) hover:shadow-1',
        disabled && 'opacity-60',
        className,
      )}
    >
      {strip && <span aria-hidden="true" className={cn('absolute inset-x-3.5 top-0 h-0.75 rounded-b-sm', DOMAIN_BG[strip])} />}
      {children}
    </Tag>
  );
}

function Title({ children }: { children: ReactNode }) {
  return <h3 className="line-clamp-2 text-md font-semibold leading-snug"><IsoNode>{children}</IsoNode></h3>;
}
function Desc({ children }: { children: ReactNode }) {
  return <p className="line-clamp-3 text-sm text-t2"><IsoNode>{children}</IsoNode></p>;
}
function Foot({ children }: { children: ReactNode }) {
  return <div className="mt-auto flex items-center justify-between gap-2 pt-1 text-sm text-t2">{children}</div>;
}
function Meta({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-1.5">{children}</div>;
}

/* ───────────────────────── LessonCard ───────────────────────── */

export type LessonStatus = 'new' | 'inprogress' | 'done' | 'locked';

export interface LessonCardProps {
  title: string;
  summary?: string;
  domain: Domain;
  level: 1 | 2 | 3 | 4 | 5;
  minutes: number;
  status?: LessonStatus;
  /** 0-100, shown for in-progress lessons */
  progress?: number;
  /** for locked lessons: what to finish first */
  lockedReason?: string;
  to?: string;
  className?: string;
}

export function LessonCard({ title, summary, domain, level, minutes, status = 'new', progress = 0, lockedReason, to, className }: LessonCardProps) {
  const locked = status === 'locked';
  return (
    <CardShell to={locked ? undefined : to} strip={domain} disabled={locked} className={className}>
      <Meta>
        <Chip domain={domain}>{DOMAIN_LABEL[domain]}</Chip>
        <Chip tone="level">רמה {level}</Chip>
        <Chip>{minutes} דק׳</Chip>
        {status === 'done' && (
          <Chip tone="ok" dot>
            הושלם
          </Chip>
        )}
        {status === 'new' && <Badge tone="brand">חדש</Badge>}
      </Meta>
      <Title>{title}</Title>
      {summary && <Desc>{summary}</Desc>}
      <Foot>
        {locked ? (
          <span className="inline-flex items-center gap-1.5">
            <Lock className="size-4" aria-hidden="true" />
            <IsoNode>{lockedReason ?? 'נעול עד שתסיים את הקודם'}</IsoNode>
          </span>
        ) : status === 'inprogress' ? (
          <span className="flex w-full items-center gap-3">
            <ProgressBar value={progress} label={`התקדמות בשיעור: ${progress}%`} className="flex-1" />
            <span className="text-xs [direction:ltr]">{progress}%</span>
          </span>
        ) : status === 'done' ? (
          <span className="inline-flex items-center gap-1.5 text-ok-ink">
            <Check className="size-4" aria-hidden="true" />
            בדוק שוב כשתרצה
          </span>
        ) : (
          <span className="font-semibold text-pri-ink">התחל שיעור</span>
        )}
      </Foot>
    </CardShell>
  );
}

/* ───────────────────────── TermCard ───────────────────────── */

export interface TermCardProps {
  he: string;
  en: string;
  short: string;
  domain: Domain;
  to?: string;
  className?: string;
}

export function TermCard({ he, en, short, domain, to, className }: TermCardProps) {
  return (
    <CardShell to={to} className={className}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-md font-semibold leading-snug"><IsoNode>{he}</IsoNode></h3>
          <Ltr as="div" className="block font-latin text-sm text-t2">
            {en}
          </Ltr>
        </div>
        <Chip domain={domain}>{DOMAIN_LABEL[domain]}</Chip>
      </div>
      <Desc>{short}</Desc>
    </CardShell>
  );
}

/* ───────────────────────── ToolCard ───────────────────────── */

export interface ToolIcon {
  /** SVG path data from Simple Icons (24x24 viewBox) */
  path: string;
  /** brand colour without the #, e.g. "E25A1C" */
  hex: string;
}

/** A 40x40 logo tile: the real mark when we have one, otherwise a neutral monogram. */
export function ToolLogo({ name, icon, className }: { name: string; icon?: ToolIcon; className?: string }) {
  return (
    <span aria-hidden="true" className={cn('grid size-logo shrink-0 place-items-center rounded-md bg-s2', className)}>
      {icon ? (
        <svg viewBox="0 0 24 24" className="size-6" fill={`#${icon.hex}`}>
          <path d={icon.path} />
        </svg>
      ) : (
        <span className="font-latin text-lg font-semibold text-t2">{name.slice(0, 1).toUpperCase()}</span>
      )}
    </span>
  );
}

export interface ToolCardProps {
  name: string;
  he: string;
  icon?: ToolIcon;
  inProject?: boolean;
  popularity?: string;
  to?: string;
  className?: string;
}

export function ToolCard({ name, he, icon, inProject, popularity, to, className }: ToolCardProps) {
  return (
    <CardShell to={to} className={className}>
      <div className="flex items-center gap-3">
        <ToolLogo name={name} icon={icon} />
        <div className="min-w-0">
          <Ltr as="h3" className="block truncate font-latin text-md font-semibold">
            {name}
          </Ltr>
          <div className="truncate text-sm text-t2"><IsoNode>{he}</IsoNode></div>
        </div>
      </div>
      <Meta>
        {inProject && <Badge tone="ok">בפרויקט</Badge>}
        {popularity && <Badge>{popularity}</Badge>}
      </Meta>
    </CardShell>
  );
}

/* ───────────────────────── ProblemCard ───────────────────────── */

export type Difficulty = 'easy' | 'medium' | 'hard';
const DIFF: Record<Difficulty, { label: string; tone: 'ok' | 'warn' | 'bad' }> = {
  easy: { label: 'קל', tone: 'ok' },
  medium: { label: 'בינוני', tone: 'warn' },
  hard: { label: 'קשה', tone: 'bad' },
};

export interface ProblemCardProps {
  title: string;
  difficulty: Difficulty;
  lang: 'SQL' | 'Python' | 'Design';
  topic: string;
  /** share of learners who solve it, 0-100 */
  successRate?: number;
  interview?: boolean;
  solved?: boolean;
  to?: string;
  className?: string;
}

export function ProblemCard({ title, difficulty, lang, topic, successRate, interview, solved, to, className }: ProblemCardProps) {
  const d = DIFF[difficulty];
  return (
    <CardShell to={to} className={className}>
      <Meta>
        <Chip tone={d.tone} dot>
          {d.label}
        </Chip>
        <Chip>
          <Ltr>{lang}</Ltr>
        </Chip>
        <Chip>{topic}</Chip>
        {interview && <Badge tone="vio">שאלת ראיון</Badge>}
      </Meta>
      <Title>{title}</Title>
      <Foot>
        <span>{successRate != null ? `${successRate}% פותרים` : 'עוד אין נתונים'}</span>
        {solved && (
          <span className="inline-flex items-center gap-1 text-ok-ink">
            <Check className="size-4" aria-hidden="true" />
            נפתר
          </span>
        )}
      </Foot>
    </CardShell>
  );
}

/* ───────────────────────── TableCard ───────────────────────── */

export type Layer = 'bronze' | 'silver' | 'gold' | 'serving';
const LAYER_LABEL: Record<Layer, string> = { bronze: 'Bronze', silver: 'Silver', gold: 'Gold', serving: 'Serving' };

export interface TableCardProps {
  name: string;
  layer: Layer;
  columns: number;
  keyCols: string;
  writer: string;
  to?: string;
  className?: string;
}

export function TableCard({ name, layer, columns, keyCols, writer, to, className }: TableCardProps) {
  return (
    <CardShell to={to} className={className}>
      <Meta>
        <Badge tone={layer === 'gold' ? 'warn' : layer === 'serving' ? 'ok' : 'neutral'}>
          <Ltr>{LAYER_LABEL[layer]}</Ltr>
        </Badge>
        <Chip>{columns} עמודות</Chip>
      </Meta>
      <Ltr as="h3" mono className="block truncate text-sm font-semibold text-t1">
        {name}
      </Ltr>
      <dl className="grid grid-cols-[max-content_1fr] gap-x-3 gap-y-0.5 text-sm text-t2">
        <dt>מפתח</dt>
        <dd className="m-0">
          <Ltr mono>{keyCols}</Ltr>
        </dd>
        <dt>נכתבת על ידי</dt>
        <dd className="m-0">
          <Ltr mono>{writer}</Ltr>
        </dd>
      </dl>
    </CardShell>
  );
}

/* ───────────────────────── StatTile & AchievementCard ───────────────────────── */

export function StatTile({ value, label, hint, className }: { value: string | number; label: string; hint?: string; className?: string }) {
  return (
    <div className={cn('flex flex-col gap-1 rounded-lg border border-bd bg-s1 p-3.5 lg:p-4', className)}>
      <b className="text-2xl font-semibold leading-none [direction:ltr] [text-align:start] rtl:text-end">{value}</b>
      <span className="text-sm text-t2">{label}</span>
      {hint && <span className="text-xs text-t2">{hint}</span>}
    </div>
  );
}

/** The only card with a gradient border. */
export function AchievementCard({
  title,
  description,
  unlocked = true,
  className,
}: {
  title: string;
  description: string;
  unlocked?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex items-center gap-3 rounded-lg p-3.5',
        unlocked
          ? 'border-[length:var(--bw-strong)] border-transparent [background:linear-gradient(var(--s1),var(--s1))_padding-box,var(--grad)_border-box]'
          : 'border border-dashed border-bd bg-s1',
        className,
      )}
    >
      <span aria-hidden="true" className={cn('grid size-logo shrink-0 place-items-center rounded-md', unlocked ? 'bg-grad text-on-brand' : 'bg-s2 text-t2')}>
        {unlocked ? <Trophy className="size-5" /> : <Lock className="size-5" />}
      </span>
      <div className="min-w-0">
        <h3 className="text-base font-semibold"><IsoNode>{title}</IsoNode></h3>
        <p className="text-sm text-t2"><IsoNode>{unlocked ? description : 'עוד נעול'}</IsoNode></p>
      </div>
    </div>
  );
}

/** Same shape as a card, shown while a list is loading. */
export function CardSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-2 rounded-lg border border-bd bg-s1 p-3.5 lg:p-4">
      <div className="h-5 w-1/2 animate-shimmer rounded-full bg-[linear-gradient(90deg,var(--s2)_25%,var(--bd)_50%,var(--s2)_75%)] [background-size:200%_100%]" />
      <div className="h-4 w-4/5 animate-shimmer rounded-sm bg-[linear-gradient(90deg,var(--s2)_25%,var(--bd)_50%,var(--s2)_75%)] [background-size:200%_100%]" />
      <div className="h-3 animate-shimmer rounded-sm bg-[linear-gradient(90deg,var(--s2)_25%,var(--bd)_50%,var(--s2)_75%)] [background-size:200%_100%]" />
      <div className="h-3 w-2/3 animate-shimmer rounded-sm bg-[linear-gradient(90deg,var(--s2)_25%,var(--bd)_50%,var(--s2)_75%)] [background-size:200%_100%]" />
    </div>
  );
}
