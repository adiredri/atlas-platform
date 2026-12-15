import { useEffect, useRef, type MouseEvent } from 'react';
import { useNavigate } from 'react-router';

/**
 * Renders one chunk of build-sanitised lesson HTML. The HTML comes from tools/course_ci (nh3 allow-list),
 * never from a user. Links the build writes as site paths (`/term/scd2`) navigate inside the app;
 * external links (GitHub code refs pinned to a commit) open in a new tab. Clicks are delegated to real <a> elements, so keyboard use works.
 */
export function LessonHtml({ html, className }: { html: string; className?: string }) {
  const navigate = useNavigate();
  const box = useRef<HTMLDivElement>(null);
  // a code block that scrolls sideways must be reachable by keyboard (WCAG 2.1.1)
  useEffect(() => {
    box.current?.querySelectorAll('pre').forEach((pre) => {
      pre.tabIndex = 0;
      pre.setAttribute('role', 'region');
      pre.setAttribute('aria-label', 'קטע קוד');
    });
  }, [html]);
  function onClick(e: MouseEvent<HTMLDivElement>) {
    const a = (e.target as HTMLElement).closest('a');
    const href = a?.getAttribute('href');
    if (!a || !href || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    if (href.startsWith('/') && !href.startsWith('//')) {
      e.preventDefault();
      navigate(href);
    } else if (/^https?:\/\//.test(href)) {
      e.preventDefault();
      window.open(href, '_blank', 'noopener,noreferrer');
    }
  }
  return <div ref={box} className={className} dir="rtl" onClick={onClick} dangerouslySetInnerHTML={{ __html: html }} />;
}
