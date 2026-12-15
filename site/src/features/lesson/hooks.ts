import { useEffect, useState } from 'react';

export type Async<T> = { status: 'loading' } | { status: 'error' } | { status: 'ready'; data: T };

/**
 * Runs a promise-returning function when `key` changes and reports loading, error or data.
 * The result is stored with the key it belongs to, so a stale result is never shown for a new key.
 */
export function useAsync<T>(fn: () => Promise<T>, key: string): Async<T> {
  const [res, setRes] = useState<{ key: string; value: Async<T> } | null>(null);
  useEffect(() => {
    let live = true;
    fn().then(
      (data) => live && setRes({ key, value: { status: 'ready', data } }),
      () => live && setRes({ key, value: { status: 'error' } }),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return res && res.key === key ? res.value : { status: 'loading' };
}
