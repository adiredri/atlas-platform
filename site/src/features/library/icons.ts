import { useEffect, useState } from 'react';
import type { ToolIcon } from '@/ui';

export type IconMap = Record<string, ToolIcon>;

let pending: Promise<IconMap> | undefined;

/** The Simple Icons marks the glossary uses (about 80), as a lazy chunk. See scripts/gen-library-icons.mjs. */
export function loadIcons(): Promise<IconMap> {
  pending ??= import('./icons.data.json').then((m) => m.default as IconMap).catch(() => ({}));
  return pending;
}

/** Empty until the chunk arrives; cards show a monogram meanwhile. */
export function useIcons(): IconMap {
  const [icons, setIcons] = useState<IconMap>({});
  useEffect(() => {
    let live = true;
    void loadIcons().then((m) => live && setIcons(m));
    return () => {
      live = false;
    };
  }, []);
  return icons;
}
