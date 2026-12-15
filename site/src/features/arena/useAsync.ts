import { useEffect, useState } from 'react';

export type Async<T> = { status: 'loading' } | { status: 'failed' } | { status: 'ready'; value: T };

/**
 * Runs `load` whenever `key` changes and exposes the result as a value, never by setting state in the effect body:
 * a result that belongs to an older key counts as "loading".
 */
export function useAsync<T>(key: string, load: () => Promise<T>): Async<T> {
  const [settled, setSettled] = useState<{ key: string; value?: T; failed?: boolean } | null>(null);
  useEffect(() => {
    let live = true;
    load().then(
      (value) => live && setSettled({ key, value }),
      () => live && setSettled({ key, failed: true }),
    );
    return () => {
      live = false;
    };
    // `load` is expected to be a function of `key`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (!settled || settled.key !== key) return { status: 'loading' };
  if (settled.failed) return { status: 'failed' };
  return { status: 'ready', value: settled.value as T };
}
