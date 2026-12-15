import { useRef, type KeyboardEvent } from 'react';
import { ChevronDown } from 'lucide-react';
import { Badge, IsoNode, cn } from '@/ui';
import { Avatar } from './Avatar';
import type { ChildMap } from './lib';
import type { Division, Person, RoleCard } from './types';
import './org-chart.css';

export interface OrgTreeProps {
  layout: 'chart' | 'list';
  kidsOf: ChildMap;
  /** the people in on-screen order, for the arrow keys */
  order: string[];
  roles: Map<string, RoleCard>;
  divisions: Map<string, Division>;
  expanded: ReadonlySet<string>;
  onToggle: (id: string) => void;
  selectedId: string | null;
  onSelect: (id: string) => void;
  focusId: string;
  setFocusId: (id: string) => void;
  /** people who match the filter; others shown only as the path to a match are dimmed */
  match: ReadonlySet<string> | null;
  show: ReadonlySet<string> | null;
}

/**
 * The org tree as an ARIA tree: one tab stop, arrows move (Down/Up between rows, the "forward" arrow opens or
 * steps into a branch, the "back" arrow closes or steps out; forward is Left because the page is RTL), Enter or Space
 * opens the person's card. The chevron is a mouse and touch shortcut for the same thing.
 */
export function OrgTree(props: OrgTreeProps) {
  const root = useRef<HTMLUListElement>(null);
  const { kidsOf: children, order, expanded, onToggle, onSelect, focusId, setFocusId, show } = props;

  const focusOn = (id: string | undefined) => {
    if (!id) return;
    setFocusId(id);
    root.current?.querySelector<HTMLElement>(`[data-org-id="${id}"]`)?.focus();
  };

  const onKey = (e: KeyboardEvent<HTMLElement>, p: Person, kids: Person[]) => {
    if (e.target !== e.currentTarget) return;
    const i = order.indexOf(p.id);
    const open = expanded.has(p.id) && kids.length > 0;
    const rtl = getComputedStyle(e.currentTarget).direction === 'rtl';
    const forward = rtl ? 'ArrowLeft' : 'ArrowRight';
    const back = rtl ? 'ArrowRight' : 'ArrowLeft';
    let handled = true;
    if (e.key === 'ArrowDown') focusOn(order[i + 1]);
    else if (e.key === 'ArrowUp') focusOn(order[i - 1]);
    else if (e.key === 'Home') focusOn(order[0]);
    else if (e.key === 'End') focusOn(order[order.length - 1]);
    else if (e.key === forward) {
      if (kids.length === 0) handled = false;
      else if (!open) onToggle(p.id);
      else focusOn(kids[0]?.id);
    } else if (e.key === back) {
      if (open) onToggle(p.id);
      else if (p.reports_to) focusOn(p.reports_to);
      else handled = false;
    } else if (e.key === 'Enter' || e.key === ' ') onSelect(p.id);
    else handled = false;
    if (handled) e.preventDefault();
  };

  const level = (parent: string | null, depth: number) => {
    const people = (children.get(parent) ?? []).filter((p) => !show || show.has(p.id));
    return people.map((p, idx) => {
      const kids = (children.get(p.id) ?? []).filter((k) => !show || show.has(k.id));
      const open = expanded.has(p.id) && kids.length > 0;
      const role = props.roles.get(p.role);
      const division = role ? props.divisions.get(role.division) : undefined;
      const dim = props.match && !props.match.has(p.id);
      const labelId = `org-label-${p.id}`;
      return (
        <li
          key={p.id}
          role="treeitem"
          data-org-id={p.id}
          aria-level={depth}
          aria-setsize={people.length}
          aria-posinset={idx + 1}
          aria-expanded={kids.length > 0 ? open : undefined}
          aria-selected={props.selectedId === p.id}
          aria-labelledby={props.layout === 'list' && division ? `${labelId} ${labelId}-role ${labelId}-div` : `${labelId} ${labelId}-role`}
          tabIndex={focusId === p.id ? 0 : -1}
          onFocus={(e) => e.target === e.currentTarget && setFocusId(p.id)}
          onKeyDown={(e) => onKey(e, p, kids)}
        >
          <div
            onClick={() => onSelect(p.id)}
            className={cn(
              'org-card motion-state relative flex cursor-pointer rounded-lg border bg-s1 text-start transition-[transform,box-shadow] hover:-translate-y-(--lift) hover:shadow-1',
              props.layout === 'chart' ? 'w-36 flex-col items-center gap-1.5 p-2.5 text-center' : 'w-full items-center gap-3 p-2.5',
              props.selectedId === p.id ? 'border-pri bg-pri-s' : 'border-bd',
              dim && 'opacity-60',
            )}
          >
            <Avatar person={p} division={role?.division ?? 'exec'} size={props.layout === 'chart' ? 'md' : 'sm'} />
            <span className="grid min-w-0 gap-0.5">
              <span id={labelId} className="text-sm font-semibold leading-snug">
                <IsoNode>{p.name_he}</IsoNode>
                {p.learner && <span className="ms-1.5 text-xs font-normal text-pri-ink">(זה אתה)</span>}
              </span>
              <span id={`${labelId}-role`} className="text-xs text-t2"><IsoNode>{role?.he ?? p.role}</IsoNode></span>
              {props.layout === 'list' && division && <span id={`${labelId}-div`} className="text-xs text-t2"><IsoNode>{division.he}</IsoNode></span>}
            </span>
            {kids.length > 0 && (
              <span
                aria-hidden="true"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggle(p.id);
                }}
                className={cn('flex items-center gap-1 rounded-full border border-bd bg-s2 px-2 py-0.5 text-xs text-t2 hover:text-t1', props.layout === 'list' ? 'ms-auto' : 'mt-0.5')}
              >
                <Badge className="border-0 bg-transparent px-0 py-0">{kids.length}</Badge>
                <ChevronDown className={cn('size-3.5 transition-transform', open && 'rotate-180')} />
              </span>
            )}
          </div>
          {open && <ul role="group">{level(p.id, depth + 1)}</ul>}
        </li>
      );
    });
  };

  return (
    <ul ref={root} role="tree" aria-label="מבנה הארגון" aria-orientation="vertical" className={cn('org-tree', props.layout === 'chart' ? 'org-chart' : 'org-list')}>
      {level(null, 1)}
    </ul>
  );
}

