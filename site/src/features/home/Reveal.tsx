import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/ui';

/** Fades and lifts its content in once, when it scrolls into view. Used on the home page only; off with reduced motion. */
export function Reveal({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [seen, setSeen] = useState(reduce || typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    if (seen || !ref.current) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setSeen(true);
          io.disconnect();
        }
      },
      { rootMargin: '0% 0% -10% 0%' },
    );
    io.observe(ref.current);
    return () => io.disconnect();
  }, [seen]);
  return (
    <div ref={ref} className={cn(seen ? 'animate-reveal' : 'opacity-0', className)}>
      {children}
    </div>
  );
}
