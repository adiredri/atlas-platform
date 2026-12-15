import { Fragment, type ReactNode } from 'react';
import { IsoNode, Ltr } from '@/ui';

/**
 * Problem text is plain strings from the content files. This renders it as text, never as HTML:
 * blank lines make paragraphs and `backticks` make inline code (always left-to-right).
 */
export function RichText({ text, className }: { text: string; className?: string }) {
  const paragraphs = text.trim().split(/\n\s*\n/);
  return (
    <div className={className}>
      {paragraphs.map((p, i) => (
        <p key={i} className="mb-2 last:mb-0">
          {inline(p.replace(/\s*\n\s*/g, ' '))}
        </p>
      ))}
    </div>
  );
}

export function inline(s: string): ReactNode {
  const parts = s.split(/(`[^`]+`)/g);
  return parts.map((part, i) =>
    part.startsWith('`') && part.endsWith('`') && part.length > 2 ? (
      <Ltr key={i} mono className="rounded-sm bg-s2 px-1 text-sm">
        {part.slice(1, -1)}
      </Ltr>
    ) : (
      <Fragment key={i}>
        <IsoNode>{part}</IsoNode>
      </Fragment>
    ),
  );
}
