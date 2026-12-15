import { useEffect, useState } from 'react';
import type { HubData } from './types';

let cache: Promise<HubData> | undefined;

/** Loads data/hub.json once, as its own chunk: the rest of the site never pays for it. */
export function loadHub(): Promise<HubData> {
  cache ??= import('./data/hub.json').then((m) => m.default as unknown as HubData);
  return cache;
}

export type HubState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; data: HubData };

export function useHub(): HubState {
  const [state, setState] = useState<HubState>({ status: 'loading' });
  useEffect(() => {
    let live = true;
    loadHub().then(
      (data) => live && setState({ status: 'ready', data }),
      () => live && setState({ status: 'error' }),
    );
    return () => {
      live = false;
    };
  }, []);
  return state;
}
