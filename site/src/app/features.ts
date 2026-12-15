import type { ComponentType } from 'react';
import type { SearchProvider } from '@/ui';
import type { RouteDef } from './router';

/**
 * Every feature folder owns a `manifest.ts` that default-exports this shape. The shell discovers
 * manifests with import.meta.glob, so adding a feature never means editing a central routes file.
 */
export interface FeatureManifest {
  id: string;
  routes: RouteDef[];
  /** things this feature adds to the ⌘K palette */
  search?: SearchProvider[];
  /** parts of the shell a feature may fill; the account workstream fills the first two */
  slots?: Partial<ShellSlots>;
  /** called (debounced) when a palette search found nothing, so a feature can keep a list of missing terms */
  onSearchMiss?: (query: string) => void;
  /** mounted once next to the page, on every page: global dialogs, floating buttons, keyboard handlers. Any number of features may add one. */
  overlay?: ComponentType;
}

/** Reserved places in the top bar. A feature supplies the component; the shell only reserves the room. */
export interface ShellSlots {
  accountMenu: ComponentType;
  notifications: ComponentType;
  /** the theme switch and the accessibility panel button (WS-Q); the shell has a plain theme menu until then */
  appearance: ComponentType;
}

export interface Registry {
  routes: RouteDef[];
  providers: SearchProvider[];
  slots: Partial<ShellSlots>;
  searchMissHandlers: Array<(query: string) => void>;
  overlays: ComponentType[];
}

/** Merges manifests and fails loudly on two features claiming the same route or the same slot. */
export function buildRegistry(manifests: FeatureManifest[]): Registry {
  const routes: RouteDef[] = [];
  const providers: SearchProvider[] = [];
  const searchMissHandlers: Array<(query: string) => void> = [];
  const overlays: ComponentType[] = [];
  const slots: Partial<ShellSlots> = {};
  const seen = new Map<string, string>();
  const slotOwner = new Map<string, string>();
  for (const m of manifests) {
    for (const r of m.routes) {
      if (!r.path.startsWith('/')) throw new Error(`Feature "${m.id}" has a route "${r.path}" that does not start with "/".`);
      const owner = seen.get(r.path);
      if (owner) throw new Error(`Route ${r.path} is claimed by both "${owner}" and "${m.id}".`);
      seen.set(r.path, m.id);
      routes.push(r);
    }
    providers.push(...(m.search ?? []));
    if (m.onSearchMiss) searchMissHandlers.push(m.onSearchMiss);
    if (m.overlay) overlays.push(m.overlay);
    for (const [k, v] of Object.entries(m.slots ?? {}) as Array<[keyof ShellSlots, ComponentType]>) {
      const prior = slotOwner.get(k);
      if (prior) throw new Error(`Slot "${k}" is claimed by both "${prior}" and "${m.id}".`);
      slotOwner.set(k, m.id);
      slots[k] = v;
    }
  }
  return { routes, providers, slots, searchMissHandlers, overlays };
}

const modules = import.meta.glob<{ default: FeatureManifest }>('../features/*/manifest.ts', { eager: true });

export const registry: Registry = buildRegistry(Object.values(modules).map((m) => m.default));
